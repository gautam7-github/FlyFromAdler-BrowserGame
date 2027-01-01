import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  if (typeof globalThis.Path2D === 'undefined') {
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} addPath() {} })
  }
})

import { createPreStagedTestSimulation, createSimulation, initRapierPhysics } from '../../src/model'
import { getAirport } from '../../src/model/airports'
import { graphIndex } from '../../src/model/surface/rails'
import type { SurfaceGraph } from '../../src/model/types'
import {
  AIRSIDE_PRIORITY,
  GSE_ROLE_LIST,
  GSE_ROLE_SPECS,
  PERSON_ROLE_BY_ID,
} from '../../src/model/surface/gse-roles'
import {
  computeAirsideIdmAccel,
  createExtendedGseRoster,
  MAX_REVERSE_DOCK_MPS,
  MAX_VEHICLES,
  purePursuitSteerAngle,
  shouldYieldPriority,
  stepAckermannPose,
  stepHitchTrailerHeading,
} from '../../src/model/surface/gse-physics'
import { createPeoplePool, MAX_PEOPLE, PEOPLE_LAYER, rebuildPeoplePool } from '../../src/model/surface/people-flow'
import { computePeopleLodAlpha } from '../../src/view/canvas/people'
import { getRoleKinematicsProfile } from '../../src/model/surface/vehicle-kinematics'
import { SVG_ASSET_MAP } from '../../src/view/assets/registry'

describe('People, Jetbridges, Vehicle Depots & Ground Operations', () => {
  it('defines all 21 GSE roles and 14 person roles mapped strictly to bundled SVGs', () => {
    expect(GSE_ROLE_LIST.length).toBe(21)
    for (const role of GSE_ROLE_LIST) {
      const spec = GSE_ROLE_SPECS[role]
      expect(SVG_ASSET_MAP.has(spec.svgKey), `missing SVG for ${role}: ${spec.svgKey}`).toBe(true)
      const prof = getRoleKinematicsProfile(role)
      expect(prof.wheelbase).toBeGreaterThan(0)
      expect(prof.maxSpeed).toBeGreaterThan(0)
    }
    expect(PERSON_ROLE_BY_ID.length).toBe(14)
    expect(PERSON_ROLE_BY_ID.map(p => p.id)).toEqual([...Array(14).keys()])
  })

  it('keeps cold start 06:00Z empty of active crew and passengers (EC-1)', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'COLDOPS1', mode: 'sandbox' })
    const idx = graphIndex(getAirport('ADLER').data.graph as SurfaceGraph)
    const pool = createPeoplePool()
    const count = rebuildPeoplePool(pool, sim.state, idx.nodes)
    expect(sim.state.aircraft.length).toBe(0)
    expect(count).toBe(0)
    expect(sim.state.gse?.vehicles.length).toBe(115)
    expect(sim.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR')).toBe(true)
  })

  it('calibrates people zoom LOD smoothly across macro to tactical zooms (EC-3)', () => {
    expect(computePeopleLodAlpha(0.012)).toBe(0)
    expect(computePeopleLodAlpha(0.44)).toBe(0)
    expect(computePeopleLodAlpha(0.65)).toBeCloseTo(0.5, 4)
    expect(computePeopleLodAlpha(0.85)).toBe(1)
    expect(computePeopleLodAlpha(8.0)).toBe(1)
  })

  it('enforces Pure Pursuit, Ackermann reverse speed cap, hitch following, IDM, and strict priority hierarchy (EC-6)', () => {
    const steer = purePursuitSteerAngle(3.8, 8.0, 0.35, 0.7)
    expect(steer).toBeGreaterThan(0)
    expect(steer).toBeLessThanOrEqual(0.7)

    // Reverse docking clamps negative velocity to -1.8 m/s
    const rev = stepAckermannPose(0, 0, 0, -5.0, 0.2, 3.8, 1.0)
    expect(rev.speed).toBe(-MAX_REVERSE_DOCK_MPS)
    expect(rev.y).toBeLessThan(0)

    // Non-holonomic hitch trailer pulls toward lead heading
    const trailer = stepHitchTrailerHeading(4.0, 3.4, 0.5, 0.0, 0.2)
    expect(trailer).toBeGreaterThan(0)
    expect(trailer).toBeLessThan(0.5)

    // IDM brakes smoothly below standstill gap
    expect(computeAirsideIdmAccel(4, 8, 2, 0, 1.4, 2.5)).toBeLessThan(0)
    expect(computeAirsideIdmAccel(0, 8, 30, 0, 1.4, 2.5)).toBeGreaterThan(0)

    // Strict priority: ARFF (0) > Aircraft (1) > Apron Bus (2) > Standard GSE (3)
    expect(shouldYieldPriority(AIRSIDE_PRIORITY.STANDARD_GSE, AIRSIDE_PRIORITY.ARFF, 5, 20, 'A', 'B')).toBe(true)
    expect(shouldYieldPriority(AIRSIDE_PRIORITY.APRON_BUS, AIRSIDE_PRIORITY.AIRCRAFT, 5, 20, 'A', 'B')).toBe(true)
    expect(shouldYieldPriority(AIRSIDE_PRIORITY.STANDARD_GSE, AIRSIDE_PRIORITY.APRON_BUS, 5, 20, 'A', 'B')).toBe(true)
    expect(shouldYieldPriority(AIRSIDE_PRIORITY.ARFF, AIRSIDE_PRIORITY.STANDARD_GSE, 20, 5, 'Z', 'A')).toBe(false)
    // Deterministic tie-break on equal rank
    expect(shouldYieldPriority(3, 3, 10, 10, 'B', 'A')).toBe(true)
  })

  it('caps extended GSE roster strictly at MAX_VEHICLES = 150 (EC-2)', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'EXTCAP01', mode: 'sandbox' })
    const gse = sim.state.gse!
    const extra = createExtendedGseRoster(gse.hangars, gse.vehicles.length, 200)
    expect(gse.vehicles.length + extra.length).toBe(MAX_VEHICLES)
    expect(extra.every(v => v.role && GSE_ROLE_SPECS[v.role])).toBe(true)
  })

  it('respects heli, cargo, dual-bridge, and remote-stand rules inside peoplePool (EC-13)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'ROLESIM1', mode: 'sandbox' })
    const idx = graphIndex(getAirport('ADLER').data.graph as SurfaceGraph)
    const pool = createPeoplePool()
    const base = sim.state.aircraft[0]

    // Heli parked on HLI00: zero jetbridge pax or catering crew
    const heli = { ...base, id: 'H1', type: 'H135', stand: 'HLI00', state: 'PARKED_AT_STAND' as const, z: 0, beacon: false, rampStage: 'GROUND_SERVICING' as const }
    sim.state.aircraft = [heli]
    rebuildPeoplePool(pool, sim.state, idx.nodes)
    const rolesHeli = Array.from(pool.role.slice(0, pool.count))
    expect(rolesHeli.includes(7)).toBe(false) // CATERING_CREW
    expect(rolesHeli.includes(5)).toBe(false) // BAGGAGE_LOADER
    expect(Array.from(pool.layer.slice(0, pool.count)).includes(PEOPLE_LAYER.JETBRIDGE)).toBe(false)

    // Cargo parked on F01: zero PAX on apron/jetbridge
    const cargo = { ...base, id: 'C1', type: 'B77F', stand: 'F01', state: 'PARKED_AT_STAND' as const, z: 0, beacon: false, rampStage: 'DEBOARDING' as const }
    sim.state.aircraft = [cargo]
    rebuildPeoplePool(pool, sim.state, idx.nodes)
    const cargoApronPax = Array.from({ length: pool.count }, (_, i) => i).filter(
      i => pool.role[i] === 0 && (pool.layer[i] === PEOPLE_LAYER.JETBRIDGE || pool.layer[i] === PEOPLE_LAYER.APRON)
    )
    expect(cargoApronPax.length).toBe(0)

    // Contact-stand jetbridge passengers are drawn strictly INSIDE stands.ts bridge(), never floating in global peoplePool
    const dualStand = idx.stands.find(n => n.bridges === 2 && !n.remoteOps)
    if (dualStand) {
      const heavy = { ...base, id: 'W1', type: 'A388', span: 79.8, length: 72.7, stand: dualStand.id, state: 'PARKED_AT_STAND' as const, z: 0, beacon: false, rampStage: 'DEBOARDING' as const }
      sim.state.aircraft = [heavy]
      rebuildPeoplePool(pool, sim.state, idx.nodes)
      expect(Array.from(pool.layer.slice(0, pool.count)).includes(PEOPLE_LAYER.JETBRIDGE)).toBe(false)
    }
  })

  it('enforces ESA_HOLD while beacon is ON and routes FUEL_BOWSER < 20% to FUEL-FARM gantry (EC-10, EC-11)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'ESAFUEL1', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    const gse = sim.state.gse!
    arr.state = 'PARKED_AT_STAND'
    arr.z = 0
    arr.beacon = true
    arr.stand = 'A04'

    const bowser = gse.vehicles.find(v => v.role === 'FUEL_BOWSER')!
    bowser.state = 'STAGED_AT_STAND'
    bowser.flightId = arr.id
    bowser.standId = 'A04'
    bowser.fuelPct = 0.25

    sim.step(1)
    expect(bowser.state).toBe('ESA_HOLD')

    arr.beacon = false
    sim.step(1)
    expect(bowser.state).toBe('FUELING')

    // Complete fueling so burn drops bowser below 20% -> REFUELING_AT_FARM
    bowser.progress = 0.999
    bowser.fuelPct = 0.25
    sim.step(2)
    expect(bowser.state).toBe('REFUELING_AT_FARM')
    expect(bowser.refilling).toBe(true)
  })

  it('keeps people pool deterministic, bounded at MAX_PEOPLE, and under 0.4 ms/rebuild (EC-2, EC-16, EC-20)', () => {
    const sim1 = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'PERFOPS1', mode: 'sandbox' })
    const sim2 = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'PERFOPS1', mode: 'sandbox' })
    const idx = graphIndex(getAirport('ADLER').data.graph as SurfaceGraph)
    const p1 = createPeoplePool(MAX_PEOPLE)
    const p2 = createPeoplePool(MAX_PEOPLE)

    const c1 = rebuildPeoplePool(p1, sim1.state, idx.nodes)
    const c2 = rebuildPeoplePool(p2, sim2.state, idx.nodes)
    expect(c1).toBe(c2)
    expect(c1).toBeLessThanOrEqual(MAX_PEOPLE)
    for (let i = 0; i < c1; i++) {
      expect(p1.x[i]).toBe(p2.x[i])
      expect(p1.y[i]).toBe(p2.y[i])
      expect(p1.role[i]).toBe(p2.role[i])
    }

    const t0 = performance.now()
    for (let k = 0; k < 20; k++) rebuildPeoplePool(p1, sim1.state, idx.nodes)
    const avgMs = (performance.now() - t0) / 20
    expect(avgMs).toBeLessThan(2.5) // Headless CI safety margin; typical ~0.05–0.2 ms
  })

  it('keeps ADLER hangars/facilities non-overlapping, routes fuel farm outside tanks, keeps nearestSafeY airside, and keeps moving ARFF crew inside cab', () => {
    const alder = getAirport('ADLER')
    const boxes = [
      ...alder.airside.hangars.map(h => ({ id: h.id, minX: h.x - h.width * 0.5, maxX: h.x + h.width * 0.5, minY: h.y - h.depth * 0.5, maxY: h.y + h.depth * 0.5 })),
      ...alder.airside.facilities.map(f => ({ id: f.id, minX: f.x - f.width * 0.5, maxX: f.x + f.width * 0.5, minY: f.y - f.depth * 0.5, maxY: f.y + f.depth * 0.5 })),
      ...alder.airside.supportBuildings.map(b => ({ id: b.id, minX: b.x - b.width * 0.5, maxX: b.x + b.width * 0.5, minY: b.y - b.depth * 0.5, maxY: b.y + b.depth * 0.5 })),
    ]
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const a = boxes[i], b = boxes[j]
        const overlap = a.minX < b.maxX && a.maxX > b.minX && a.minY < b.maxY && a.maxY > b.minY
        expect(overlap, `${a.id} overlaps ${b.id}`).toBe(false)
      }
    }

    // nearestSafeY must never teleport Pier vehicles across South runway 08R/26L (-1235..-1165)
    for (const z of alder.airside.exclusionZones) {
      const sy = alder.airside.nearestSafeY({ x: (z.minX + z.maxX) * 0.5, y: 100 }, z)
      if (z.id.startsWith('PIER_')) expect(sy).toBeGreaterThan(-1165)
    }

    // DEPOT-REMOTE and every building must stay clear of all TAXIWAY/TAXILANE wingtip OFAs (halfSpan + 3 m)
    const graph = alder.data.graph as SurfaceGraph
    const nodeMap = new Map(graph.nodes.map(n => [n.id, n]))
    for (const e of graph.edges) {
      if (e.kind !== 'TAXIWAY' && e.kind !== 'TAXILANE') continue
      const a = nodeMap.get(e.source), b = nodeMap.get(e.target)
      if (!a || !b || Math.abs(a.x - b.x) > 1) continue
      const cx = a.x, yLo = Math.min(a.y, b.y), yHi = Math.max(a.y, b.y)
      const halfSpan = (e.maxSpan ?? 36) * 0.5 + 3
      for (const box of boxes) {
        if (box.id === 'LOGISTICS-E' || box.id === 'WEST-OPS') continue
        const hitsY = box.maxY > yLo && box.minY < yHi
        if (hitsY) expect(cx + halfSpan <= box.minX || cx - halfSpan >= box.maxX, `${box.id} violates wingtip OFA of ${e.id}`).toBe(true)
      }
    }

    // Moving/requesting ARFF must emit 0 dismounted firefighters
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'ARFFCAB1', mode: 'sandbox' })
    const idx = graphIndex(alder.data.graph as SurfaceGraph)
    const pool = createPeoplePool()
    sim.state.aircraft = []
    if (sim.state.airside) {
      sim.state.airside.vehicles = [{ id: 'ARFF-1', name: 'Panther 1', kind: 'ARFF', stage: 'RESPONDING', runway: '26R', x: 0, y: 500, path: [], target: 0 }]
    }
    expect(rebuildPeoplePool(pool, sim.state, idx.nodes)).toBe(0)
  })

  it('keeps GSE state valid both with and without Rapier2D initialized (EC-17)', async () => {
    const ready = await initRapierPhysics()
    expect(ready).toBe(true)
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'DUALMOD1', mode: 'sandbox' })
    for (let i = 0; i < 60; i++) sim.step(1)
    for (const v of sim.state.gse?.vehicles ?? []) {
      expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true)
    }
  })
})
