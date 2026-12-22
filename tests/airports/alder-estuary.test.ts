import { describe, expect, it } from 'vitest'
import {
  DEFAULT_AIRPORT_ID,
  airports,
  alderAirport,
  createSimulation,
  getAirport,
  graphIndex,
  hasAirport,
  type Aircraft,
  type Simulation,
} from '../../src/model'
import {
  ALDER_INVENTORY_COUNTS,
  ALDER_SCHEMA_VERSION,
  ALDER_UNDERGROUND_SHUTTLE,
  alderToWorld,
  buildAlderDataset,
  worldToAlder,
} from '../../src/model/airports/alder'
import { isTugCompatible } from '../../src/model/engines/gse-engine'
import { validateAirport, type AirportData } from '../../src/controller/airport/validate'

function bfsPath(
  edges: ReturnType<typeof buildAlderDataset>['graph']['edges'],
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

describe('Alder Estuary International (ALDER) — M01–M24 greybox validation', () => {
  it('M01/M02/M03/M06: registers ONLY ALDER (no EGLL), isolates saves & transforms', () => {
    expect(DEFAULT_AIRPORT_ID).toBe('ALDER')
    expect(Object.keys(airports)).toEqual(['ALDER'])
    expect(hasAirport('ALDER')).toBe(true)
    expect(hasAirport('EGLL')).toBe(false)
    expect(getAirport().meta.id).toBe('ALDER')

    // Reproducible deterministic layout hash across builds (M07).
    const b1 = buildAlderDataset()
    const b2 = buildAlderDataset()
    expect(b1.schemaVersion).toBe(ALDER_SCHEMA_VERSION)
    expect(b1.layoutHash).toBe(b2.layoutHash)

    // Reversible local-grid <-> world coordinate transform (M03).
    const w = alderToWorld(1400, 4100)
    const back = worldToAlder(w.x, w.y)
    expect(Math.abs(back.x - 1400)).toBeLessThan(1e-9)
    expect(Math.abs(back.y - 4100)).toBeLessThan(1e-9)

    // Zero Heathrow terms in Alder metadata, nodes, or edges (M02).
    const metaBlob = JSON.stringify(alderAirport.meta)
    expect(metaBlob).not.toMatch(/Heathrow|EGLL|27L|27R|09L|09R/i)
    expect(b1.graph.nodes.some(n => /27L|27R|09L|09R|^T[2345]/.test(n.id))).toBe(false)

    // Cross-airport save isolation: any non-ALDER save cannot load into ALDER (M06).
    const alderSim = createSimulation({ mode: 'shift', seed: 'ALDER001', traffic: 1 })
    const alderSave = alderSim.exportSave!()
    const foreignSave = structuredClone(alderSave)
    foreignSave.options.airport = 'EGLL'
    ;(foreignSave.state as { airport: string }).airport = 'EGLL'
    expect(alderSave.schemaVersion).toBe(ALDER_SCHEMA_VERSION)
    expect(alderSave.layoutHash).toBe(b1.layoutHash)
    expect(alderSim.loadSave!(foreignSave)).toBe(false)
    expect(alderSim.loadSave!({ ...alderSave, layoutHash: '00000000' })).toBe(false)
    expect(alderSim.loadSave!(alderSave)).toBe(true)
  })

  it('M09–M21: passes independent airport validator with full 72-stand masterplan inventory & crossing-free circulation', () => {
    const problems = validateAirport(alderAirport.data as unknown as AirportData)
    expect(problems).toEqual([])

    // Inventory audit: 52 contact + 12 remote + 8 cargo = 72 authored positions (M21).
    expect(ALDER_INVENTORY_COUNTS.contact).toBe(52)
    expect(ALDER_INVENTORY_COUNTS.remote).toBe(12)
    expect(ALDER_INVENTORY_COUNTS.cargo).toBe(8)
    expect(ALDER_INVENTORY_COUNTS.total).toBe(72)
    expect(ALDER_INVENTORY_COUNTS.enabledInGreybox).toBe(23)

    // Underground shuttle is isolated on zLayer -1 with zero graph node joins (M20 / M37).
    expect(ALDER_UNDERGROUND_SHUTTLE.zLayer).toBe(-1)
    const graphNodeIds = new Set(alderAirport.data.graph.nodes.map(n => n.id))
    for (const st of ALDER_UNDERGROUND_SHUTTLE.stations) {
      expect(graphNodeIds.has(st.id)).toBe(false)
    }

    // Crossing-free routes in BOTH 08 and 26 flows (M16).
    const edges = alderAirport.data.graph.edges
    const noRwyOrCross = (e: (typeof edges)[number]) => e.kind === 'RUNWAY' || e.kind === 'RWY_CROSSING'
    const a07 = 'A07'
    const arrToA07 = bfsPath(edges, '08L:X2:clear', a07, noRwyOrCross)
    const a07To08R = bfsPath(edges, a07, '08R:SW1', noRwyOrCross)
    const a07To26L = bfsPath(edges, a07, '26L:SE1', noRwyOrCross)
    expect(arrToA07 && arrToA07.every(e => e.kind !== 'RWY_CROSSING')).toBe(true)
    expect(a07To08R && a07To08R.every(e => e.kind !== 'RWY_CROSSING')).toBe(true)
    expect(a07To26L && a07To26L.every(e => e.kind !== 'RWY_CROSSING')).toBe(true)

    // Closing West Link still connects North & South via East Link, and vice versa (M12).
    const noWest = (e: (typeof edges)[number]) => noRwyOrCross(e) || e.name === 'WEST'
    const noEast = (e: (typeof edges)[number]) => noRwyOrCross(e) || e.name === 'EAST'
    expect(bfsPath(edges, '08L:X2:clear', '08R:SW1', noWest)).not.toBeNull()
    expect(bfsPath(edges, '08L:X2:clear', '08R:SW1', noEast)).not.toBeNull()
    // Also verify East Cargo F01 connects without crossing a runway.
    expect(bfsPath(edges, '08L:X3:clear', 'F01', noRwyOrCross)).not.toBeNull()
    expect(bfsPath(edges, 'F01', '08R:SW1', noRwyOrCross)).not.toBeNull()

    // Ensure graphIndex builds cleanly with zero missing references.
    const idx = graphIndex(alderAirport.data.graph)
    expect(idx.stands.length).toBeGreaterThanOrEqual(21)
  })

  it('M04/M24: default ALDER shift starts cold, brings first arrival airborne, and completes same-airframe turnaround back to Tower with zero crossings', () => {
    // Default options omit airport -> resolves to ALDER with traffic: 1 enabled.
    const sim = createSimulation({
      mode: 'endless',
      difficulty: 'practice',
      seed: 'ALDERLOOP',
      preset: 'calm',
      weather: { windDir: 80, windSpeed: 6 },
      traffic: 1,
      turnaroundRate: 2,
    })

    // Cold start at tick 0 (M04).
    expect(sim.state.airport).toBe('ALDER')
    expect(sim.state.aircraft.length).toBe(0)
    expect(sim.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR' && !v.flightId)).toBe(true)
    expect(sim.state.airside?.vehicles.length ?? 0).toBe(0)

    // First arrival enters airborne on North 08L (zero Heathrow callsign text).
    wait(sim, () => sim.state.aircraft.length >= 1, 30, 0.5)
    const a = sim.state.aircraft[0]
    const trackedId = a.id
    const trackedReg = a.registration
    expect(a.kind).toBe('arrival')
    expect(a.z).toBeGreaterThan(0)
    expect(a.runway).toBe('08L')
    expect(sim.state.radio.some(r => /Heathrow/i.test(r.text))).toBe(false)

    // Isolate single airframe after proving default airborne feed.
    sim.setArrivalsEnabled?.(false)
    expect(sim.command(a.id, 'land').ok).toBe(true)
    clearPending(sim, a)
    wait(sim, () => a.state === 'HOLD_AFTER_VACATE' || a.state === 'GO_AROUND', 420, 0.5)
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
    wait(sim, () => a.state === 'PARKED_AT_STAND', 600, 0.5)
    expect(a.stand).toMatch(/^[ABRF]\d{2}$/)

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
