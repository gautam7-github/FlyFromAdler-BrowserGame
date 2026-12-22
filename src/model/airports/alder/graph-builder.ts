import type { GraphEdge, GraphNode, Point } from '../../types'
import type { AirportDataset, RunwayEndSpec } from '../types'
import {
  ALDER_ARP,
  ALDER_ELEVATION_FT,
  ALDER_GRID,
  ALDER_SCHEMA_VERSION,
  ALDER_VARIATION_DEG,
  alderToWorld,
  fnv1aHex,
} from './layout'
import { ALDER_SIDS } from './procedures'
import { ALDER_AUTHORED_STANDS, type AlderStandAuthored } from './stands'

function bezierArcLength(a: Point, c: Point, b: Point): number {
  const speed = (t: number) =>
    2 * Math.hypot((1 - t) * (c.x - a.x) + t * (b.x - c.x), (1 - t) * (c.y - a.y) + t * (b.y - c.y))
  let total = speed(0) + speed(1)
  for (let i = 1; i < 128; i++) total += (i % 2 ? 4 : 2) * speed(i / 128)
  return total / 384
}

const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)
const round2 = (n: number) => Math.round(n * 100) / 100

/**
 * Deterministically builds Alder Estuary International's validated surface graph & strips.
 * Every taxi route between North 08L/26R, South 08R/26L, and all active stands uses the
 * infield collector ring (N1/N2/S1/S2 + West/East Links + Feeders) — zero runway crossings.
 */
export function buildAlderDataset(): AirportDataset {
  const nodes: GraphNode[] = []
  const nodeMap = new Map<string, GraphNode>()
  const edges: GraphEdge[] = []
  let edgeSeq = 0

  const addNode = (node: GraphNode): GraphNode => {
    const existing = nodeMap.get(node.id)
    if (existing) return existing
    nodes.push(node)
    nodeMap.set(node.id, node)
    return node
  }

  const addEdge = (
    source: string,
    target: string,
    kind: GraphEdge['kind'],
    name: string,
    maxSpan: number,
    speedKt: number,
    opts?: { control?: Point; runway?: string; id?: string },
  ) => {
    const a = nodeMap.get(source)!
    const b = nodeMap.get(target)!
    const length = round2(opts?.control ? bezierArcLength(a, opts.control, b) : dist(a, b))
    edges.push({
      id: opts?.id ?? `AE${String(++edgeSeq).padStart(4, '0')}`,
      source,
      target,
      kind,
      name,
      length,
      maxSpan,
      speedKt,
      oneWay: true,
      ...(opts?.control ? { control: opts.control } : {}),
      ...(opts?.runway ? { runway: opts.runway } : {}),
    })
  }

  const addPair = (
    a: string,
    b: string,
    kind: GraphEdge['kind'],
    name: string,
    maxSpan: number,
    speedKt: number,
    runway?: string,
  ) => {
    addEdge(a, b, kind, name, maxSpan, speedKt, runway ? { runway } : undefined)
    addEdge(b, a, kind, name, maxSpan, speedKt, runway ? { runway } : undefined)
  }

  const G = ALDER_GRID
  const p = (gx: number, gy: number) => alderToWorld(gx, gy)

  // ── 1. Runways (08L/26R North, 08R/26L South) ─────────────────────────────
  const nLen = G.northStrip.endX - G.northStrip.startX
  const sLen = G.southStrip.endX - G.southStrip.startX
  const nW = G.northStrip.width
  const sW = G.southStrip.width
  const nY = G.northStrip.y
  const sY = G.southStrip.y

  // Runway centreline nodes (eastbound +X order)
  const northXs = [G.northStrip.startX, 2300, 3100, 4130, 4650, G.northStrip.endX]
  const northIds = ['08L:THR', '08L:E1', '08L:E2', '08L:E3', '08L:E4', '26R:THR']
  northIds.forEach((id, i) => {
    const isThr = i === 0 || i === northIds.length - 1
    addNode({
      id,
      kind: isThr ? 'RWY_THRESHOLD' : 'RWY_EXIT',
      ...p(northXs[i], nY),
      ...(i === 0 ? { runway: '08L' } : i === northIds.length - 1 ? { runway: '26R' } : {}),
    })
  })
  for (let i = 0; i < northIds.length - 1; i++) {
    addEdge(northIds[i], northIds[i + 1], 'RUNWAY', '08L', 80, 160, { runway: '08L' })
    addEdge(northIds[i + 1], northIds[i], 'RUNWAY', '26R', 80, 160, { runway: '26R' })
  }

  const southXs = [G.southStrip.startX, 2740, 3700, 4600, G.southStrip.endX]
  const southIds = ['08R:THR', '08R:E1', '08R:E2', '08R:E3', '26L:THR']
  southIds.forEach((id, i) => {
    const isThr = i === 0 || i === southIds.length - 1
    addNode({
      id,
      kind: isThr ? 'RWY_THRESHOLD' : 'RWY_EXIT',
      ...p(southXs[i], sY),
      ...(i === 0 ? { runway: '08R' } : i === southIds.length - 1 ? { runway: '26L' } : {}),
    })
  })
  for (let i = 0; i < southIds.length - 1; i++) {
    addEdge(southIds[i], southIds[i + 1], 'RUNWAY', '08R', 80, 160, { runway: '08R' })
    addEdge(southIds[i + 1], southIds[i], 'RUNWAY', '26L', 80, 160, { runway: '26L' })
  }

  // ── 2. Dual Collector Rings (N1, N2, S1, S2) + West/East Links + Feeders ──
  const pierXs = [
    2111.5, // Pier A west taxilane
    2418.5, // Pier A east taxilane
    3328,   // Pier B west outer taxilane (widebody push target)
    3662,   // Pier B east outer taxilane (widebody push target)
    4578,   // Pier C west outer taxilane (Code F superheavy push target)
    1520,   // West Remote R01 taxilane
    5682,   // East Cargo F01 taxilane (widebody push target)
  ]
  const collectorXs = Array.from(
    new Set([
      G.westLinkX,
      ...northXs,
      ...southXs,
      ...G.feedersX,
      ...pierXs,
      G.eastLinkX,
    ]),
  ).sort((a, b) => a - b)

  const idAt = (row: string, gx: number) => `${row}:${String(gx).replace('.', '_')}`

  for (const gx of collectorXs) {
    addNode({ id: idAt('N1', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.n1Y), stopTurn: true })
    addNode({ id: idAt('N2', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.n2Y), stopTurn: true })
    addNode({ id: idAt('S2', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.s2Y), stopTurn: true })
    addNode({ id: idAt('S1', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.s1Y), stopTurn: true })
  }
  for (let i = 0; i < collectorXs.length - 1; i++) {
    const x0 = collectorXs[i]
    const x1 = collectorXs[i + 1]
    addPair(idAt('N1', x0), idAt('N1', x1), 'TAXIWAY', 'N1', 80, 20)
    addPair(idAt('N2', x0), idAt('N2', x1), 'TAXIWAY', 'N2', 80, 20)
    addPair(idAt('S2', x0), idAt('S2', x1), 'TAXIWAY', 'S2', 80, 20)
    addPair(idAt('S1', x0), idAt('S1', x1), 'TAXIWAY', 'S1', 80, 20)
  }

  // Vertical collector interconnects on West Link, East Link, and the 3 Apron Feeders
  const verticalCrossXs = [G.westLinkX, ...G.feedersX, G.eastLinkX]
  for (const gx of verticalCrossXs) {
    const name = gx === G.westLinkX ? 'WEST' : gx === G.eastLinkX ? 'EAST' : `F${G.feedersX.indexOf(gx) + 1}`
    addPair(idAt('N1', gx), idAt('N2', gx), 'TAXIWAY', name, 80, 18)
    addPair(idAt('N2', gx), idAt('S2', gx), 'TAXIWAY', name, 80, 18)
    addPair(idAt('S2', gx), idAt('S1', gx), 'TAXIWAY', name, 80, 18)
  }

  // ── 3. Runway Holds, Entries & Exits (tail clearance >= 220 m > 110 m!) ────
  const addHoldEntry = (rwyId: string, holdName: string, gx: number, rwyNodeId: string, isNorth: boolean) => {
    const holdY = isNorth ? nY - 160 : sY + 150
    const colRow = isNorth ? 'N1' : 'S1'
    const heading = isNorth ? 0 : Math.PI
    const holdId = `${rwyId}:${holdName}`
    addNode({
      id: holdId,
      kind: 'HOLD_SHORT',
      ...p(gx, holdY),
      heading,
      runway: rwyId,
      hold: holdName,
      label: holdName,
      stopTurn: true,
    })
    addPair(idAt(colRow, gx), holdId, 'TAXIWAY', holdName, 80, 15)
    addEdge(holdId, rwyNodeId, 'RWY_ENTRY', holdName, 80, 15, { runway: rwyId })
  }

  // North strip threshold holds & rapid/late exits (each exit lands on a dedicated HOLD_AFTER_VACATE :clear node)
  const addExit = (rwyNodeId: string, rwyId: string, exitName: string, gx: number, isNorth: boolean) => {
    const colRow = isNorth ? 'N1' : 'S1'
    const clearY = isNorth ? nY - 190 : sY + 190
    const clearId = `${rwyId}:${exitName}:clear`
    addNode({
      id: clearId,
      kind: 'HOLD_AFTER_VACATE',
      ...p(gx, clearY),
      runway: rwyId,
      stopTurn: true,
    })
    addEdge(rwyNodeId, clearId, 'RWY_EXIT', exitName, 80, 25, { runway: rwyId })
    addEdge(clearId, idAt(colRow, gx), 'TAXIWAY', exitName, 80, 15)
  }

  addHoldEntry('08L', 'W1', G.northStrip.startX, '08L:THR', true)
  addHoldEntry('26R', 'E1', G.northStrip.endX, '26R:THR', true)
  addExit('08L:E1', '26R', 'X1', 2300, true)
  addExit('08L:E2', '08L', 'X2', 3100, true)
  addExit('08L:E3', '08L', 'X3', 4130, true)
  addExit('08L:E3', '26R', 'X3R', 4130, true)
  addExit('08L:E4', '08L', 'X4', 4650, true)
  addExit('26R:THR', '08L', 'X5', G.northStrip.endX, true)
  addExit('08L:THR', '26R', 'X0', G.northStrip.startX, true)

  // South strip threshold holds & exits
  addHoldEntry('08R', 'SW1', G.southStrip.startX, '08R:THR', false)
  addHoldEntry('26L', 'SE1', G.southStrip.endX, '26L:THR', false)
  addExit('08R:E1', '26L', 'SX1', 2740, false)
  addExit('08R:E2', '08R', 'SX2', 3700, false)
  addExit('08R:E2', '26L', 'SX2R', 3700, false)
  addExit('08R:E3', '08R', 'SX3', 4600, false)
  addExit('26L:THR', '08R', 'SX4', G.southStrip.endX, false)
  addExit('08R:THR', '26L', 'SX0', G.southStrip.startX, false)

  // ── 4. Enabled Greybox Stands (Pier A + B01–B03/B10–B12 + R01 + F01) ──────
  const enabledStands = ALDER_AUTHORED_STANDS.filter(s => s.enabledInGreybox)

  const addTaxilaneSpine = (spineName: string, gx: number, ys: number[], maxSpan: number) => {
    const uniqueYs = Array.from(new Set([G.s2Y, ...ys, G.n2Y])).sort((a, b) => a - b)
    const ids = uniqueYs.map(y => (y === G.n2Y ? idAt('N2', gx) : y === G.s2Y ? idAt('S2', gx) : `${spineName}:${y}`))
    for (let i = 0; i < uniqueYs.length; i++) {
      if (uniqueYs[i] !== G.n2Y && uniqueYs[i] !== G.s2Y) {
        addNode({ id: ids[i], kind: 'TAXILANE', ...p(gx, uniqueYs[i]), stopTurn: true })
      }
    }
    for (let i = 0; i < ids.length - 1; i++) {
      addPair(ids[i], ids[i + 1], 'TAXILANE', spineName, maxSpan, 10)
    }
  }

  const byZoneSpine = (stands: AlderStandAuthored[], spineName: string, gx: number, maxSpan: number) => {
    const ys: number[] = []
    for (const s of stands) {
      if (s.kind === 'REMOTE_BAY') {
        ys.push(s.gridY - 40, s.gridY, s.gridY + 40)
        continue
      }
      const isWide = s.maxCode === 'E' || s.maxCode === 'F'
      ys.push(s.gridY - 24.5, s.gridY)
      if (isWide) ys.push(s.gridY - 38)
    }
    addTaxilaneSpine(spineName, gx, ys, maxSpan)

    for (const s of stands) {
      if (s.kind === 'REMOTE_BAY') {
        addNode({
          id: s.id,
          kind: 'REMOTE_BAY',
          ...p(s.gridX, s.gridY),
          heading: s.heading,
          terminal: s.terminal,
          terminalKind: s.terminalKind,
          standSize: s.sizeClass,
          ...(s.helipad ? { helipad: true } : {}),
          maxCode: s.maxCode,
          remoteOps: true,
          powerOut: true,
        })
        addEdge(`${spineName}:${s.gridY - 40}`, s.id, 'TAXILANE', spineName, maxSpan, 10)
        addEdge(s.id, `${spineName}:${s.gridY + 40}`, 'TAXILANE', spineName, maxSpan, 10)
        continue
      }

      addNode({
        id: s.id,
        kind: 'STAND',
        ...p(s.gridX, s.gridY),
        heading: s.heading,
        terminal: s.terminal,
        terminalKind: s.terminalKind,
        standSize: s.sizeClass,
        ...(s.helipad ? { helipad: true } : {}),
        maxCode: s.maxCode,
        ...(s.bridges ? { bridges: s.bridges } : {}),
      })

      const pushDir = s.heading > 0 ? -1 : 1 // facing East => push West (-1); facing West => push East (+1)
      const isWide = s.maxCode === 'E' || s.maxCode === 'F'

      if (!isWide) {
        // Code C: 25 s pushback arc (~39.8 m -> 3.09 kt), exact nose-in aligned.
        const cPt = p(s.gridX + pushDir * 24.5, s.gridY)
        const targetId = `${spineName}:${s.gridY - 24.5}`
        addEdge(s.id, targetId, 'PUSHBACK_ARC', `PUSH_${s.id}`, 36, 3.1, { control: cPt })
        addEdge(`${spineName}:${s.gridY}`, s.id, 'TAXILANE', spineName, 36, 10)
      } else {
        // Code E: dedicated narrow (25 s, 39.8 m) AND heavy (40 s, 61.7 m) pushback arcs.
        const narrowX = s.gridX + pushDir * 24.5
        const narrowNode = addNode({
          id: `${spineName}:${s.id}:N`,
          kind: 'TAXILANE',
          ...p(narrowX, s.gridY - 24.5),
          stopTurn: true,
        })
        const mainNarrow = `${spineName}:${s.gridY - 24.5}`
        addPair(narrowNode.id, mainNarrow, 'TAXILANE', spineName, 52, 10)
        addEdge(s.id, narrowNode.id, 'PUSHBACK_ARC', `PUSH_${s.id}_N`, 52, 3.1, {
          control: p(narrowX, s.gridY),
        })
        const wideTarget = `${spineName}:${s.gridY - 38}`
        const wideSpan = s.maxCode === 'F' ? 80 : 65
        addEdge(s.id, wideTarget, 'PUSHBACK_ARC', `PUSH_${s.id}_W`, wideSpan, 3.0, {
          control: p(gx, s.gridY),
        })
        addEdge(`${spineName}:${s.gridY}`, s.id, 'TAXILANE', spineName, wideSpan, 10)
      }
    }
  }

  byZoneSpine(enabledStands.filter(s => s.zone === 'PIER_A' && s.heading > 0), 'LA_W', 2111.5, 36)
  byZoneSpine(enabledStands.filter(s => s.zone === 'PIER_A' && s.heading < 0), 'LA_E', 2418.5, 36)
  byZoneSpine(enabledStands.filter(s => s.zone === 'PIER_B' && s.heading > 0), 'LB_W', 3328, 65)
  byZoneSpine(enabledStands.filter(s => s.zone === 'PIER_B' && s.heading < 0), 'LB_E', 3662, 65)
  byZoneSpine(enabledStands.filter(s => s.zone === 'PIER_C' && s.heading > 0), 'LC_W', 4578, 80)
  byZoneSpine(enabledStands.filter(s => s.zone === 'REMOTE'), 'LR_W', 1520, 36)
  byZoneSpine(enabledStands.filter(s => s.zone === 'CARGO'), 'LF_E', 5682, 80)

  // ── 5. Runway End Metadata (holds, exits, displaced thresholds, ILS) ──────
  const makeRunwayEnd = (
    id: string,
    reciprocal: string,
    trueDeg: number,
    length: number,
    width: number,
    startG: Point,
    endG: Point,
    holds: { id: string; point: Point; offset: number }[],
    exits: { id: string; point: Point; offset: number; rapid: boolean }[],
  ): RunwayEndSpec => {
    const h = (trueDeg * Math.PI) / 180
    const startW = p(startG.x, startG.y)
    const gate = {
      x: startW.x - Math.sin(h) * (12.5 * 1852),
      y: startW.y - Math.cos(h) * (12.5 * 1852),
    }
    return {
      id,
      reciprocal,
      trueDeg,
      length,
      width,
      displaced: 0,
      tora: length,
      lda: length,
      start: startW,
      end: p(endG.x, endG.y),
      threshold: startW,
      gate,
      holds,
      exits,
      ils: { glide: 3.0, category: 'I' },
    }
  }

  const strips: RunwayEndSpec[][] = [
    [
      makeRunwayEnd(
        '08L',
        '26R',
        90,
        nLen,
        nW,
        { x: G.northStrip.startX, y: nY },
        { x: G.northStrip.endX, y: nY },
        [{ id: 'W1', point: p(G.northStrip.startX, nY - 160), offset: 0 }],
        [
          { id: 'X2', point: p(3100, nY), offset: 3100 - G.northStrip.startX, rapid: true },
          { id: 'X3', point: p(4130, nY), offset: 4130 - G.northStrip.startX, rapid: true },
          { id: 'X4', point: p(4650, nY), offset: 4650 - G.northStrip.startX, rapid: false },
          { id: 'X5', point: p(G.northStrip.endX, nY), offset: nLen, rapid: false },
        ],
      ),
      makeRunwayEnd(
        '26R',
        '08L',
        270,
        nLen,
        nW,
        { x: G.northStrip.endX, y: nY },
        { x: G.northStrip.startX, y: nY },
        [{ id: 'E1', point: p(G.northStrip.endX, nY - 160), offset: 0 }],
        [
          { id: 'X3R', point: p(4130, nY), offset: G.northStrip.endX - 4130, rapid: true },
          { id: 'X1', point: p(2300, nY), offset: G.northStrip.endX - 2300, rapid: true },
          { id: 'X0', point: p(G.northStrip.startX, nY), offset: nLen, rapid: false },
        ],
      ),
    ],
    [
      makeRunwayEnd(
        '08R',
        '26L',
        90,
        sLen,
        sW,
        { x: G.southStrip.startX, y: sY },
        { x: G.southStrip.endX, y: sY },
        [{ id: 'SW1', point: p(G.southStrip.startX, sY + 150), offset: 0 }],
        [
          { id: 'SX2', point: p(3700, sY), offset: 3700 - G.southStrip.startX, rapid: true },
          { id: 'SX3', point: p(4600, sY), offset: 4600 - G.southStrip.startX, rapid: true },
          { id: 'SX4', point: p(G.southStrip.endX, sY), offset: sLen, rapid: false },
        ],
      ),
      makeRunwayEnd(
        '26L',
        '08R',
        270,
        sLen,
        sW,
        { x: G.southStrip.endX, y: sY },
        { x: G.southStrip.startX, y: sY },
        [{ id: 'SE1', point: p(G.southStrip.endX, sY + 150), offset: 0 }],
        [
          { id: 'SX2R', point: p(3700, sY), offset: G.southStrip.endX - 3700, rapid: true },
          { id: 'SX1', point: p(2740, sY), offset: G.southStrip.endX - 2740, rapid: true },
          { id: 'SX0', point: p(G.southStrip.startX, sY), offset: sLen, rapid: false },
        ],
      ),
    ],
  ]

  const layoutHash = fnv1aHex(
    JSON.stringify({
      schema: ALDER_SCHEMA_VERSION,
      n: nodes.map(n => [n.id, n.x, n.y, n.kind]),
      e: edges.map(e => [e.id, e.source, e.target, e.length]),
    }),
  )

  return {
    id: 'ALDER',
    name: 'Alder Estuary International',
    elevationFt: ALDER_ELEVATION_FT,
    variation: ALDER_VARIATION_DEG,
    arp: { ...ALDER_ARP },
    schemaVersion: ALDER_SCHEMA_VERSION,
    layoutHash,
    strips,
    graph: { nodes, edges },
    sids: ALDER_SIDS,
  }
}
