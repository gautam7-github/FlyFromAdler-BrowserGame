import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AIRPORT_ID,
  airports,
  adlerAirport,
  createSimulation,
  getAirport,
  graphIndex,
  hasAirport,
  type Aircraft,
  type Simulation,
} from '../../src/model'
import {
  ADLER_INVENTORY_COUNTS,
  ADLER_SCHEMA_VERSION,
  ADLER_UNDERGROUND_SHUTTLE,
  adlerToWorld,
  buildAdlerDataset,
  worldToAdler,
} from '../../src/model/airports/adler'
import { isTugCompatible } from '../../src/model/engines/gse-engine'
import { validateAirport, type AirportData } from '../../src/controller/airport/validate'

function bfsPath(
  edges: ReturnType<typeof buildAdlerDataset>['graph']['edges'],
  start: string,
  goal: string,
  blockedEdge: (e: (typeof edges)[number]) => boolean,
): typeof edges | null {
  const out = new Map<string, typeof edges>()
  for (const e of edges) {
    if (blockedEdge(e)) continue
    const list = out.get(e.source) ?? []
    list.push(e)
    out.set(e.source, list)
  }
  const seen = new Set([start])
  const prev = new Map<string, { from: string; edge: (typeof edges)[number] }>()
  const q = [start]
  while (q.length) {
    const cur = q.shift()!
    if (cur === goal) {
      const path: typeof edges = []
      let k = goal
      while (k !== start) {
        const p = prev.get(k)!
        path.push(p.edge)
        k = p.from
      }
      return path.reverse()
    }
    for (const e of out.get(cur) ?? []) {
      if (seen.has(e.target)) continue
      seen.add(e.target)
      prev.set(e.target, { from: cur, edge: e })
      q.push(e.target)
    }
  }
  return null
}

function wait(sim: Simulation, cond: () => boolean, maxS: number, stepS = 0.5) {
  const limit = Math.ceil(maxS / stepS)
  for (let i = 0; i < limit && !cond(); i++) sim.step(stepS)
  expect(cond(), `Timed out at t=${sim.state.time.toFixed(1)}s`).toBe(true)
}

function clearPending(sim: Simulation, a: Aircraft) {
  wait(sim, () => !a.pending, 25, 0.1)
}

describe('Alder Estuary International (ADLER) — M01–M24 greybox validation', () => {
  it('M01/M02/M03/M06: registers ADLER (plus CEDAR), isolates saves & transforms', () => {
    expect(DEFAULT_AIRPORT_ID).toBe('ADLER')
    expect(Object.keys(airports)).toEqual(['ADLER', 'CEDAR'])
    expect(hasAirport('ADLER')).toBe(true)
    expect(hasAirport('CEDAR')).toBe(true)
    expect(hasAirport('ZZZZ')).toBe(false)
    expect(getAirport().meta.id).toBe('ADLER')

    // Reproducible deterministic layout hash across builds (M07).
    const b1 = buildAdlerDataset()
    const b2 = buildAdlerDataset()
    expect(b1.schemaVersion).toBe(ADLER_SCHEMA_VERSION)
    expect(b1.layoutHash).toBe(b2.layoutHash)

    // Reversible local-grid <-> world coordinate transform (M03).
    const w = adlerToWorld(1400, 4100)
    const back = worldToAdler(w.x, w.y)
    expect(Math.abs(back.x - 1400)).toBeLessThan(1e-9)
    expect(Math.abs(back.y - 4100)).toBeLessThan(1e-9)

    // Zero legacy foreign identifiers in Alder metadata, nodes, or edges (M02).
    const metaBlob = JSON.stringify(adlerAirport.meta)
    expect(metaBlob).not.toMatch(/27L|27R|09L|09R/i)
    expect(b1.graph.nodes.some(n => /27L|27R|09L|09R|^T[2345]/.test(n.id))).toBe(false)

    // Cross-airport save isolation: any non-ADLER save cannot load into ADLER (M06).
    const adlerSim = createSimulation({ mode: 'shift', seed: 'ADLER001', traffic: 1 })
    const adlerSave = adlerSim.exportSave!()
    const foreignSave = structuredClone(adlerSave)
    foreignSave.options.airport = 'ZZZZ'
    ;(foreignSave.state as { airport: string }).airport = 'ZZZZ'
    expect(adlerSave.schemaVersion).toBe(ADLER_SCHEMA_VERSION)
    expect(adlerSave.layoutHash).toBe(b1.layoutHash)
    expect(adlerSim.loadSave!(foreignSave)).toBe(false)
    expect(adlerSim.loadSave!({ ...adlerSave, schemaVersion: 'alder-v1.0.0' })).toBe(false)
    expect(adlerSim.loadSave!({ ...adlerSave, layoutHash: '00000000' })).toBe(false)
    expect(adlerSim.loadSave!(adlerSave)).toBe(true)
  })

  it('M09–M21: passes independent airport validator with 88 midfield stands + 10 MARS + HLI00–HLI05 helipads & crossing-free 30° RET circulation', () => {
    const problems = validateAirport(adlerAirport.data as unknown as AirportData, {
      facilities: adlerAirport.airside.facilities,
    })
    expect(problems).toEqual([])

    // Inventory audit: 76 contact + 8 east remote + 4 cargo = 88 primary spec stands (+ 6 HLI00–HLI05 helipads = 94; + 20 MARS child bays = 114).
    expect(ADLER_INVENTORY_COUNTS.contact).toBe(76)
    expect(ADLER_INVENTORY_COUNTS.eastRemote).toBe(8)
    expect(ADLER_INVENTORY_COUNTS.cargo).toBe(4)
    expect(ADLER_INVENTORY_COUNTS.helipads).toBe(6)
    expect(ADLER_INVENTORY_COUNTS.remote).toBe(14)
    expect(ADLER_INVENTORY_COUNTS.marsParents).toBe(10)
    expect(ADLER_INVENTORY_COUNTS.marsChildren).toBe(20)
    expect(ADLER_INVENTORY_COUNTS.totalPrimary).toBe(94)
    expect(ADLER_INVENTORY_COUNTS.total).toBe(114)
    expect(ADLER_INVENTORY_COUNTS.enabledInGreybox).toBe(94)

    // Both runways are symmetric 3800 x 60 m for full heavy wet/tailwind margin.
    for (const [r] of adlerAirport.data.strips) {
      expect(r.length).toBe(3800)
      expect(r.width).toBe(60)
      expect(r.tora - 70).toBeGreaterThanOrEqual(3518)
    }

    // Two ARFF stations exist, both strictly outside 150 m RSA / ILS areas.
    const rffs = adlerAirport.airside.facilities.filter(f => f.kind === 'FIRE_GARAGE')
    expect(rffs.map(f => f.id)).toEqual(['ADLER-RFFS-N', 'ADLER-RFFS-S'])

    // Underground shuttle is isolated on zLayer -1 with zero graph node joins (M20 / M37).
    expect(ADLER_UNDERGROUND_SHUTTLE.zLayer).toBe(-1)
    const graphNodeIds = new Set(adlerAirport.data.graph.nodes.map(n => n.id))
    for (const st of ADLER_UNDERGROUND_SHUTTLE.stations) {
      expect(graphNodeIds.has(st.id)).toBe(false)
    }

    // Crossing-free routes in BOTH 08 and 26 flows via 30° RETs + TWY A/B/C/D + dual alleys L1–L6.
    const edges = adlerAirport.data.graph.edges
    const noRwyOrCross = (e: (typeof edges)[number]) => e.kind === 'RUNWAY' || e.kind === 'RWY_CROSSING'
    const a07 = 'A07'
    const arrToA07 = bfsPath(edges, '08L:A5:clear', a07, noRwyOrCross)
    const a07To08R = bfsPath(edges, a07, '08R:D1', noRwyOrCross)
    const a07To26L = bfsPath(edges, a07, '26L:D8', noRwyOrCross)
    expect(arrToA07 && arrToA07.every(e => e.kind !== 'RWY_CROSSING')).toBe(true)
    expect(a07To08R && a07To08R.every(e => e.kind !== 'RWY_CROSSING')).toBe(true)
    expect(a07To26L && a07To26L.every(e => e.kind !== 'RWY_CROSSING')).toBe(true)

    // Closing West Link still connects North & South via East Link / L1–L6, and vice versa.
    const noWest = (e: (typeof edges)[number]) => noRwyOrCross(e) || e.name === 'WEST'
    const noEast = (e: (typeof edges)[number]) => noRwyOrCross(e) || e.name === 'EAST'
    expect(bfsPath(edges, '08L:A5:clear', '08R:D1', noWest)).not.toBeNull()
    expect(bfsPath(edges, '08L:A5:clear', '08R:D1', noEast)).not.toBeNull()
    expect(bfsPath(edges, '08L:A6:clear', 'F01', noRwyOrCross)).not.toBeNull()
    expect(bfsPath(edges, 'F01', '08R:D1', noRwyOrCross)).not.toBeNull()

    // Verify MARS conflict symmetry on all 10 Pier B East MARS groups (B15–B24 <-> A/B child bays).
    const nodeById = new Map(adlerAirport.data.graph.nodes.map(n => [n.id, n]))
    for (let i = 15; i <= 24; i++) {
      const parentId = `B${i}`
      const parent = nodeById.get(parentId)!
      expect(parent.marsConflictIds).toEqual([`${parentId}A`, `${parentId}B`])
      expect(nodeById.get(`${parentId}A`)?.marsConflictIds).toEqual([parentId])
      expect(nodeById.get(`${parentId}B`)?.marsConflictIds).toEqual([parentId])
    }

    // Ensure graphIndex builds cleanly with all active stands + MARS nodes (76 contact + 20 MARS children + 4 cargo = 100).
    const idx = graphIndex(adlerAirport.data.graph)
    expect(idx.stands.length).toBe(100)
  })

  it('M04/M24: default ADLER shift starts cold, brings first arrival airborne, and completes same-airframe turnaround back to Tower with zero crossings', () => {
    // Default options omit airport -> resolves to ADLER with traffic: 1 enabled.
    const sim = createSimulation({
      mode: 'endless',
      difficulty: 'practice',
      seed: 'ADLERLOOP',
      preset: 'calm',
      weather: { windDir: 80, windSpeed: 6 },
      traffic: 1,
      turnaroundRate: 2,
    })

    // Cold start at tick 0 (M04).
    expect(sim.state.airport).toBe('ADLER')
    expect(sim.state.aircraft.length).toBe(0)
    expect(sim.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR' && !v.flightId)).toBe(true)
    expect(sim.state.airside?.vehicles.length ?? 0).toBe(0)

    // First arrival enters terminal airspace at an arrival fix awaiting runway assignment.
    wait(sim, () => sim.state.aircraft.length >= 1, 30, 0.5)
    const a = sim.state.aircraft[0]
    const trackedId = a.id
    const trackedReg = a.registration
    expect(a.kind).toBe('arrival')
    expect(a.z).toBeGreaterThan(0)
    expect(a.runway).toBe('')
    expect(a.arrivalFix).toBeTruthy()
    expect(sim.state.radio.every(r => typeof r.text === 'string' && r.text.length > 0)).toBe(true)

    // Isolate single airframe after proving default airborne feed.
    sim.setArrivalsEnabled?.(false)
    expect(sim.command(a.id, 'land').ok).toBe(false)
    expect(sim.command(a.id, 'assign', '08L').ok).toBe(true)
    clearPending(sim, a)
    expect(a.runway).toBe('08L')
    expect(sim.command(a.id, 'land').ok).toBe(true)
    clearPending(sim, a)
    wait(sim, () => a.state === 'HOLD_AFTER_VACATE' || a.state === 'GO_AROUND', 600, 0.5)
    expect(a.state).toBe('HOLD_AFTER_VACATE')
    expect(a.groundContactDue).toBe(true)
    expect(a.frequency).toBe('TWR')

    // Tower -> Ground handoff after tail clear.
    expect(sim.command(a.id, 'handoff').ok).toBe(true)
    clearPending(sim, a)
    expect(a.frequency).toBe('GND')

    // Ground -> Stand (crossing-free!).
    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    clearPending(sim, a)
    wait(sim, () => a.state === 'PARKED_AT_STAND', 900, 0.5)
    expect(a.stand).toMatch(/^[ABRF]\d{2}$/)

    // The live turn uses the same route-aware policy reflected in IGOM and timetable forecasts.
    expect(a.igom?.routeClass).toBe('INTL_CLOSE')
    expect(a.igom?.sizeClass).toBe('NARROW')
    const turnPlan = (a as unknown as Aircraft & { turnPlan: { stage: string; seconds: number }[] }).turnPlan
    const planRemaining = turnPlan.reduce((sum, task) => sum + task.seconds, 0)
    const activeStageFull = a.rampUntil > 0 ? a.rampUntil - a.rampSince : 0
    const planTotal = planRemaining + activeStageFull
    expect(planTotal).toBeGreaterThan(0)
    expect(a.igom?.targetDurationS).toBeCloseTo(planTotal, 3)
    expect(a.turnaroundEnd - a.rampSince).toBeCloseTo(planTotal, 1)
    const arrRow = sim.state.timetable!.find(r => r.kind === 'arrival' && r.aircraftId === a.id)!
    const outRow = sim.state.timetable!.find(r => r.rotationId === arrRow.rotationId && r.kind === 'departure')!
    const scheduledOffBlock = outRow.scheduledOffBlockAt
    const forecastOffset = () => outRow.estimatedOffBlockAt! - (outRow.epochStartClock + sim.state.time)
    expect(Math.abs(forecastOffset() - (a.turnaroundEnd - sim.state.time))).toBeLessThanOrEqual(1)
    sim.step(6)
    expect(outRow.scheduledOffBlockAt).toBe(scheduledOffBlock)
    expect(Math.abs(forecastOffset() - (a.turnaroundEnd - sim.state.time))).toBeLessThanOrEqual(1)
    expect(a.igom?.targetDurationS).toBeCloseTo(planTotal, 3)

    // Turnaround -> READY_FOR_PUSHBACK.
    wait(sim, () => a.rampStage === 'READY_FOR_PUSHBACK', 4200, 1)
    const outboundCallsign = a.callsign

    // Real compatible tug dispatches, connects, pushes, and clears.
    expect(sim.command(a.id, 'pushback').ok).toBe(true)
    clearPending(sim, a)
    wait(
      sim,
      () => !!sim.state.gse?.vehicles.some(v => v.kind === 'TUG' && v.flightId === a.id),
      15,
      0.1,
    )
    const tug = sim.state.gse!.vehicles.find(v => v.kind === 'TUG' && v.flightId === a.id)!
    expect(isTugCompatible(tug.tugClass, a.wake)).toBe(true)
    wait(sim, () => a.state === 'READY_TO_TAXI', 400, 0.25)

    // Ground -> South 08R departure hold (NO runway crossings!).
    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    clearPending(sim, a)
    wait(sim, () => a.state === 'HOLD_SHORT', 600, 0.5)
    expect(a.crossRunway).toBe('')
    expect(a.runway).toBe('08R')
    expect(a.towerContactDue).toBe(true)
    expect(a.frequency).toBe('GND')

    // Ground -> Tower handoff preserving exact same airframe identity.
    expect(sim.actions(a.id)).toEqual(['handoff'])
    expect(sim.command(a.id, 'handoff').ok).toBe(true)
    clearPending(sim, a)
    expect(a.frequency).toBe('TWR')
    expect(a.id).toBe(trackedId)
    expect(a.registration).toBe(trackedReg)
    expect(a.callsign).toBe(outboundCallsign)
    expect(sim.actions(a.id)).toContain('lineup')
  }, 60000)
})
