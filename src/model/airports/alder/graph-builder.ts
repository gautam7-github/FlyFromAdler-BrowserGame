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
import { ALDER_ARRIVAL_FIXES, ALDER_SIDS } from './procedures'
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
 * Deterministically builds Alder Island International's validated v2 midfield surface graph:
 * - Symmetric 3800 m x 60 m parallel runways (08L/26R north, 08R/26L south)
 * - 30-degree rapid-exit taxiways (A1–A8 north, D1–D8 south) + 110 m Code 4F hold-short setbacks
 * - One-way outer/inner collector pairs TWY A (WB), B (EB), C (WB), D (EB) at 100 m CL-to-CL
 * - Dual midfield alleys L1/L2, L3/L4, L5/L6 at 120 m CL-to-CL (zero runway crossings)
 * - 88 primary stands (incl. 10 MARS parents + 20 Code C child bays) + 6 helipads (HLI00–HLI05)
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
  const holdSetback = G.holdSetbackM // 110 m > 107.5 m Annex 14 Code 4F precision setback

  // ── 1. Parallel Runways (3800 m x 60 m each: 08L/26R North, 08R/26L South) ─
  const nLen = G.northStrip.endX - G.northStrip.startX
  const sLen = G.southStrip.endX - G.southStrip.startX
  const nW = G.northStrip.width
  const sW = G.southStrip.width
  const nY = G.northStrip.y
  const sY = G.southStrip.y

  // Symmetric exit stations: end (1400), bypass (1580), 26-heavy (2650), 08-narrow (3150),
  // 26-narrow (3450), 08-heavy (3950), bypass (5020), end (5200).
  const rwyXs = [1400, 1580, 2650, 3150, 3450, 3950, 5020, 5200]
  const northIds = ['08L:THR', '08L:BYP', '26R:R1', '08L:R1', '26R:R2', '08L:R2', '26R:BYP', '26R:THR']
  northIds.forEach((id, i) => {
    const isThr = i === 0 || i === northIds.length - 1
    addNode({
      id,
      kind: isThr ? 'RWY_THRESHOLD' : 'RWY_EXIT',
      ...p(rwyXs[i], nY),
      ...(i === 0 ? { runway: '08L' } : i === northIds.length - 1 ? { runway: '26R' } : {}),
    })
  })
  for (let i = 0; i < northIds.length - 1; i++) {
    addEdge(northIds[i], northIds[i + 1], 'RUNWAY', '08L', 80, 160, { runway: '08L' })
    addEdge(northIds[i + 1], northIds[i], 'RUNWAY', '26R', 80, 160, { runway: '26R' })
  }

  const southIds = ['08R:THR', '08R:BYP', '26L:R1', '08R:R1', '26L:R2', '08R:R2', '26L:BYP', '26L:THR']
  southIds.forEach((id, i) => {
    const isThr = i === 0 || i === southIds.length - 1
    addNode({
      id,
      kind: isThr ? 'RWY_THRESHOLD' : 'RWY_EXIT',
      ...p(rwyXs[i], sY),
      ...(i === 0 ? { runway: '08R' } : i === southIds.length - 1 ? { runway: '26L' } : {}),
    })
  })
  for (let i = 0; i < southIds.length - 1; i++) {
    addEdge(southIds[i], southIds[i + 1], 'RUNWAY', '08R', 80, 160, { runway: '08R' })
    addEdge(southIds[i + 1], southIds[i], 'RUNWAY', '26L', 80, 160, { runway: '26L' })
  }

  // ── 2. One-Way Parallel Taxiway Pairs (TWY A/B, C/D) + Dual Alleys L1–L6 ──
  // 30-degree RET join stations on TWY A (y=3860) and TWY D (y=1840):
  // |deltaY| = 240 m => 240 / tan(30°) = 415.7 m -> round to 416 m.
  const retJoinXs = [2234, 3034, 3566, 4366, 2061, 2861, 3739, 4539, 1440, 1620, 4980, 5160]
  const pierXs = [
    1520,   // Charter & Heli HLI00–HLI05 taxilane
    2107.5, // Pier A west taxilane
    2422.5, // Pier A east taxilane
    3337.5, // Pier B west taxilane (Code C)
    3687,   // Pier B east taxilane (Code E MARS +43 m push + Code C children +24.5 m push)
    4553,   // Pier C west taxilane (Code E +43 m push)
    4977,   // Pier C east taxilane (Code E/F +43 m push)
    5680,   // East Remote R02–R09 bypass spine (spurs to x=5760)
    6097,   // East Cargo F01–F04 taxilane (+43 m push)
  ]
  const alleyXs = [2780, 2900, 4060, 4180, 5280, 5400] // L1/L2, L3/L4, L5/L6 (120 m pairs)
  const collectorXs = Array.from(
    new Set([G.westLinkX, ...rwyXs, ...retJoinXs, ...alleyXs, ...pierXs, G.eastLinkX]),
  ).sort((a, b) => a - b)

  const idAt = (row: string, gx: number) => `${row}:${String(gx).replace('.', '_')}`

  for (const gx of collectorXs) {
    addNode({ id: idAt('A', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.n1Y), stopTurn: true })
    addNode({ id: idAt('B', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.n2Y), stopTurn: true })
    addNode({ id: idAt('C', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.s2Y), stopTurn: true })
    addNode({ id: idAt('D', gx), kind: 'TAXI_JUNCTION', ...p(gx, G.s1Y), stopTurn: true })
  }
  // Strict one-way circulation on parallel pairs:
  //   TWY A (outer north): WESTBOUND   |   TWY B (inner north): EASTBOUND
  //   TWY C (inner south): WESTBOUND   |   TWY D (outer south): EASTBOUND
  for (let i = 0; i < collectorXs.length - 1; i++) {
    const x0 = collectorXs[i]
    const x1 = collectorXs[i + 1]
    addEdge(idAt('A', x1), idAt('A', x0), 'TAXIWAY', 'A', 80, 25)
    addEdge(idAt('B', x0), idAt('B', x1), 'TAXIWAY', 'B', 80, 25)
    addEdge(idAt('C', x1), idAt('C', x0), 'TAXIWAY', 'C', 80, 25)
    addEdge(idAt('D', x0), idAt('D', x1), 'TAXIWAY', 'D', 80, 25)
  }

  // Bidirectional outer ring links (WEST / EAST) guarantee full network reachability.
  for (const [gx, name] of [
    [G.westLinkX, 'WEST'],
    [G.eastLinkX, 'EAST'],
  ] as const) {
    addPair(idAt('A', gx), idAt('B', gx), 'TAXIWAY', name, 80, 18)
    addPair(idAt('B', gx), idAt('C', gx), 'TAXIWAY', name, 80, 18)
    addPair(idAt('C', gx), idAt('D', gx), 'TAXIWAY', name, 80, 18)
  }

  // Dual midfield one-way alleys: L1/L3/L5 northbound (D->C->B->A), L2/L4/L6 southbound (A->B->C->D).
  const alleyDefs = [
    { gx: 2780, name: 'L1', dir: 'N' },
    { gx: 2900, name: 'L2', dir: 'S' },
    { gx: 4060, name: 'L3', dir: 'N' },
    { gx: 4180, name: 'L4', dir: 'S' },
    { gx: 5280, name: 'L5', dir: 'N' },
    { gx: 5400, name: 'L6', dir: 'S' },
  ] as const
  for (const { gx, name, dir } of alleyDefs) {
    if (dir === 'N') {
      addEdge(idAt('D', gx), idAt('C', gx), 'TAXIWAY', name, 80, 18)
      addEdge(idAt('C', gx), idAt('B', gx), 'TAXIWAY', name, 80, 18)
      addEdge(idAt('B', gx), idAt('A', gx), 'TAXIWAY', name, 80, 18)
    } else {
      addEdge(idAt('A', gx), idAt('B', gx), 'TAXIWAY', name, 80, 18)
      addEdge(idAt('B', gx), idAt('C', gx), 'TAXIWAY', name, 80, 18)
      addEdge(idAt('C', gx), idAt('D', gx), 'TAXIWAY', name, 80, 18)
    }
  }

  // Short A<->B and C<->D crossovers at bypass ends & RET collector joins so vacates transfer smoothly.
  for (const gx of [1400, 1580, 2234, 3034, 3566, 4366, 5020, 5200]) {
    addPair(idAt('A', gx), idAt('B', gx), 'TAXIWAY', gx <= 1580 ? 'AW' : gx >= 5020 ? 'AE' : 'AC', 80, 15)
    addPair(idAt('C', gx), idAt('D', gx), 'TAXIWAY', gx <= 1580 ? 'DW' : gx >= 5020 ? 'DE' : 'DC', 80, 15)
  }

  // ── 3. Runway Holds (110 m Code 4F setback) & 30° RETs (A1–A8 / D1–D8) ────
  const addHoldEntry = (rwyId: string, holdName: string, gx: number, rwyNodeId: string, isNorth: boolean) => {
    const holdY = isNorth ? nY - holdSetback : sY + holdSetback
    const colRow = isNorth ? 'A' : 'D'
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

  const addExit = (
    rwyNodeId: string,
    rwyId: string,
    exitName: string,
    clearX: number,
    joinX: number,
    isNorth: boolean,
    speedKt: number,
    joinRow?: 'A' | 'B' | 'C' | 'D',
  ) => {
    const colRow = joinRow ?? (isNorth ? 'A' : 'D')
    const clearY = isNorth ? nY - 190 : sY + 190
    const clearId = `${rwyId}:${exitName}:clear`
    addNode({
      id: clearId,
      kind: 'HOLD_AFTER_VACATE',
      ...p(clearX, clearY),
      runway: rwyId,
      stopTurn: true,
    })
    addEdge(rwyNodeId, clearId, 'RWY_EXIT', exitName, 80, speedKt, { runway: rwyId })
    addEdge(clearId, idAt(colRow, joinX), 'TAXIWAY', exitName, 80, Math.min(25, speedKt))
  }

  // North 08L/26R holds (end + departure bypass) & 30° RETs A1–A8.
  // Eastbound 08L RETs (A5/A6) feed eastbound TWY B directly (30° merge, no 150° reversal).
  // End exits offset ±40 m from HOLD_SHORT links so vacates never collide head-on with departures.
  addHoldEntry('08L', 'A1', 1400, '08L:THR', true)
  addHoldEntry('08L', 'A2', 1580, '08L:BYP', true)
  // Remote winter de-icing pad inside westDeice (clear of 08L RSA & Pier A)
  addNode({ id: 'DEICE_PAD', kind: 'TAXI_JUNCTION', ...p(1400, 3440), label: 'DEICE', stopTurn: true })
  addPair(idAt('B', 1400), 'DEICE_PAD', 'TAXIWAY', 'DEICE', 80, 12)
  addHoldEntry('26R', 'A7', 5020, '26R:BYP', true)
  addHoldEntry('26R', 'A8', 5200, '26R:THR', true)
  addExit('08L:R1', '08L', 'A5', 3479, 3739, true, 45, 'B')
  addExit('08L:R2', '08L', 'A6', 4279, 4539, true, 40, 'B')
  addExit('26R:BYP', '08L', 'A7', 4980, 4980, true, 15, 'A')
  addExit('26R:THR', '08L', 'A8', 5160, 5160, true, 15, 'A')
  addExit('26R:R2', '26R', 'A4', 3121, 3034, true, 45, 'A')
  addExit('26R:R1', '26R', 'A3', 2321, 2234, true, 40, 'A')
  addExit('08L:BYP', '26R', 'A2', 1620, 1620, true, 15, 'A')
  addExit('08L:THR', '26R', 'A1', 1440, 1440, true, 15, 'A')

  // South 08R/26L symmetric holds & 30° RETs D1–D8.
  // Westbound 26L RETs (D3/D4) feed westbound TWY C directly (30° merge, no 150° reversal).
  addHoldEntry('08R', 'D1', 1400, '08R:THR', false)
  addHoldEntry('08R', 'D2', 1580, '08R:BYP', false)
  addHoldEntry('26L', 'D7', 5020, '26L:BYP', false)
  addHoldEntry('26L', 'D8', 5200, '26L:THR', false)
  addExit('08R:R1', '08R', 'D5', 3479, 3566, false, 45, 'D')
  addExit('08R:R2', '08R', 'D6', 4279, 4366, false, 40, 'D')
  addExit('26L:BYP', '08R', 'D7', 4980, 4980, false, 15, 'D')
  addExit('26L:THR', '08R', 'D8', 5160, 5160, false, 15, 'D')
  addExit('26L:R2', '26L', 'D4', 3121, 2861, false, 45, 'C')
  addExit('26L:R1', '26L', 'D3', 2321, 2061, false, 40, 'C')
  addExit('08R:BYP', '26L', 'D2', 1620, 1620, false, 15, 'D')
  addExit('08R:THR', '26L', 'D1', 1440, 1440, false, 15, 'D')

  // ── 4. Active Stands (88 primary + 20 MARS children + HLI00–HLI05) ─────────
  const liveStands = ALDER_AUTHORED_STANDS.filter(s => s.enabledInGreybox)

  const addTaxilaneSpine = (spineName: string, gx: number, ys: number[], maxSpan: number) => {
    const uniqueYs = Array.from(new Set([G.s2Y, ...ys, G.n2Y])).sort((a, b) => a - b)
    const ids = uniqueYs.map(y => (y === G.n2Y ? idAt('B', gx) : y === G.s2Y ? idAt('C', gx) : `${spineName}:${y}`))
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
      if (isWide) ys.push(s.gridY - 43)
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
        // Off-spine bidirectional spur so occupying any remote bay never traps neighbors on the spine.
        addPair(`${spineName}:${s.gridY}`, s.id, 'TAXILANE', spineName, maxSpan, 10)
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
        ...(s.bridges !== undefined ? { bridges: s.bridges } : {}),
        ...(s.marsGroup ? { marsGroup: s.marsGroup } : {}),
        ...(s.marsConflictIds ? { marsConflictIds: [...s.marsConflictIds] } : {}),
      })

      const pushDir = s.heading > 0 ? -1 : 1
      const isWide = s.maxCode === 'E' || s.maxCode === 'F'

      if (!isWide) {
        const cPt = p(s.gridX + pushDir * 24.5, s.gridY)
        const targetId = `${spineName}:${s.gridY - 24.5}`
        addEdge(s.id, targetId, 'PUSHBACK_ARC', `PUSH_${s.id}`, 36, 3.1, { control: cPt })
        addEdge(`${spineName}:${s.gridY}`, s.id, 'TAXILANE', spineName, 36, 10)
      } else {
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
        const wideTarget = `${spineName}:${s.gridY - 43}`
        const wideSpan = s.maxCode === 'F' ? 80 : 65
        addEdge(s.id, wideTarget, 'PUSHBACK_ARC', `PUSH_${s.id}_W`, wideSpan, 3.0, {
          control: p(gx, s.gridY),
        })
        addEdge(`${spineName}:${s.gridY}`, s.id, 'TAXILANE', spineName, wideSpan, 10)
      }
    }
  }

  byZoneSpine(liveStands.filter(s => s.zone === 'PIER_A' && s.heading > 0), 'LA_W', 2107.5, 36)
  byZoneSpine(liveStands.filter(s => s.zone === 'PIER_A' && s.heading < 0), 'LA_E', 2422.5, 36)
  byZoneSpine(liveStands.filter(s => s.zone === 'PIER_B' && s.heading > 0), 'LB_W', 3337.5, 36)
  byZoneSpine(liveStands.filter(s => s.zone === 'PIER_B' && s.heading < 0), 'LB_E', 3687, 65)
  byZoneSpine(liveStands.filter(s => s.zone === 'PIER_C' && s.heading > 0), 'LC_W', 4553, 65)
  byZoneSpine(liveStands.filter(s => s.zone === 'PIER_C' && s.heading < 0), 'LC_E', 4977, 80)
  byZoneSpine(liveStands.filter(s => s.zone === 'REMOTE' && s.helipad), 'LR_W', 1520, 36)
  byZoneSpine(liveStands.filter(s => s.zone === 'REMOTE' && !s.helipad), 'LR_E', 5680, 36)
  byZoneSpine(liveStands.filter(s => s.zone === 'CARGO'), 'LF_E', 6097, 80)

  // ── 5. Runway End Metadata ────────────────────────────────────────────────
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
        [
          { id: 'A1', point: p(1400, nY - holdSetback), offset: 0 },
          { id: 'A2', point: p(1580, nY - holdSetback), offset: 180 },
        ],
        [
          { id: 'A5', point: p(3150, nY), offset: 3150 - 1400, rapid: true },
          { id: 'A6', point: p(3950, nY), offset: 3950 - 1400, rapid: true },
          { id: 'A7', point: p(5020, nY), offset: 5020 - 1400, rapid: false },
          { id: 'A8', point: p(5200, nY), offset: nLen, rapid: false },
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
        [
          { id: 'A8', point: p(5200, nY - holdSetback), offset: 0 },
          { id: 'A7', point: p(5020, nY - holdSetback), offset: 180 },
        ],
        [
          { id: 'A4', point: p(3450, nY), offset: 5200 - 3450, rapid: true },
          { id: 'A3', point: p(2650, nY), offset: 5200 - 2650, rapid: true },
          { id: 'A2', point: p(1580, nY), offset: 5200 - 1580, rapid: false },
          { id: 'A1', point: p(1400, nY), offset: nLen, rapid: false },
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
        [
          { id: 'D1', point: p(1400, sY + holdSetback), offset: 0 },
          { id: 'D2', point: p(1580, sY + holdSetback), offset: 180 },
        ],
        [
          { id: 'D5', point: p(3150, sY), offset: 3150 - 1400, rapid: true },
          { id: 'D6', point: p(3950, sY), offset: 3950 - 1400, rapid: true },
          { id: 'D7', point: p(5020, sY), offset: 5020 - 1400, rapid: false },
          { id: 'D8', point: p(5200, sY), offset: sLen, rapid: false },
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
        [
          { id: 'D8', point: p(5200, sY + holdSetback), offset: 0 },
          { id: 'D7', point: p(5020, sY + holdSetback), offset: 180 },
        ],
        [
          { id: 'D4', point: p(3450, sY), offset: 5200 - 3450, rapid: true },
          { id: 'D3', point: p(2650, sY), offset: 5200 - 2650, rapid: true },
          { id: 'D2', point: p(1580, sY), offset: 5200 - 1580, rapid: false },
          { id: 'D1', point: p(1400, sY), offset: sLen, rapid: false },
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
    name: 'Alder Island International Airport',
    elevationFt: ALDER_ELEVATION_FT,
    variation: ALDER_VARIATION_DEG,
    arp: { ...ALDER_ARP },
    schemaVersion: ALDER_SCHEMA_VERSION,
    layoutHash,
    strips,
    graph: { nodes, edges },
    sids: ALDER_SIDS,
    star: { arrivalFixes: ALDER_ARRIVAL_FIXES },
  }
}
