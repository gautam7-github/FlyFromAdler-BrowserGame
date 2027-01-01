import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation, initRapierPhysics } from '../../src/model'
import { createDefaultMeceEngineRegistry } from '../../src/model/engines/mece-domains'
import { createDefaultOrchestratorRegistry } from '../../src/model/engines/orchestrators'
import { createBrainEventBus } from '../../src/model/brain/event-bus'
import { evaluateVdgsStage } from '../../src/model/engines/03-gate-turnaround/vdgs-marshalling-sub'
import {
  computeLoadsheet,
  createInitialIgomState,
  igomPushbackBlockReason,
  isCargoFlight,
  resolveIgomTier,
  updateIgomTurnState,
} from '../../src/model/engines/03-gate-turnaround/turnaround-igom-sub'
import {
  createInitialDeiceState,
  deiceTakeoffBlockReason,
  HOT_DEFAULT_S,
  stepDeicingSubEngine,
  TYPE_I_DURATION_S,
  TYPE_IV_DURATION_S,
} from '../../src/model/engines/08-airfield-integrity/winter-deicing-sub'
import { createInitialFlightDeckState, updateFlightDeckFlow } from '../../src/model/engines/01-airspace/flight-deck-flow-sub'
import type { Aircraft } from '../../src/model/types'
import { KT } from '../../src/model/flight/physics'
import { ADLER_EXCLUSION_ZONES, ADLER_ROUTE_CATALOGUE } from '../../src/model/airports/adler'
import { densityForTraffic, trafficForDensity, TRAFFIC_DENSITY_LEVELS } from '../../src/controller/core'

describe('13-Domain MECE Architecture, 6 Orchestrators & IGOM Operations', () => {
  it('registers all 13 MECE domains in causal order with 53 stratified sub-engines (12/11/18/12)', () => {
    const reg = createDefaultMeceEngineRegistry()
    const stats = reg.stats()
    expect(stats.domainCount).toBe(13)
    expect(stats.subEngineCount).toBe(53)
    expect(stats.byRate).toEqual({ 60: 12, 4: 11, 1: 18, EVENT: 12 })
    expect(reg.domains.map(d => d.causalOrder)).toEqual([...Array(13).keys()].map(i => i + 1))
  })

  it('flushes Fact Events through 6 zero-mutation orchestrators into typed Command Intents', () => {
    const bus = createBrainEventBus()
    const orch = createDefaultOrchestratorRegistry()
    expect(orch.orchestrators.length).toBe(6)

    const emitted: string[] = []
    bus.on('CMD_DISPATCH_GSE', p => emitted.push(`GSE:${p.role}`))
    bus.on('CMD_DISPATCH_ARFF', p => emitted.push(`ARFF:${p.tenders}`))
    bus.on('CMD_SET_AGL_STOPBAR', p => emitted.push(`STOPBAR:${p.runway}`))
    bus.on('CMD_ROUTE_DEICE', p => emitted.push(`DEICE:${p.aircraftId}`))

    const sim = createSimulation({ airport: 'ADLER', seed: 'ORCH001', mode: 'sandbox' })
    const before = JSON.stringify(sim.state)
    bus.queueFact('ON_BLOCK_BEACON_OFF', { aircraftId: 'A1', standId: 'A04', time: 10 })
    bus.queueFact('EMERGENCY_DECLARED', { aircraftId: 'A2', kind: 'ENGINE_FIRE', runway: '26R' })
    bus.queueFact('HOT_EXPIRING', { aircraftId: 'A3', secondsLeft: 30 })

    const count = orch.flush(bus, sim.state)
    expect(count).toBeGreaterThanOrEqual(5)
    expect(emitted).toContain('GSE:BAGGAGE')
    expect(emitted).toContain('GSE:FUEL')
    expect(emitted).toContain('ARFF:4')
    expect(emitted).toContain('STOPBAR:26R')
    expect(emitted).toContain('DEICE:A3')
    // Zero-Mutation Rule: orchestrators never mutate SimState directly.
    expect(JSON.stringify(sim.state)).toBe(before)
  })

  it('evaluates 6-stage Safedock VDGS with Marshaller fallback on FAULT_OBST', () => {
    const gate = { standId: 'A04', remoteOps: false, installedBridges: 1 as const }
    const ac = { type: 'A320', state: 'TAXI_IN' as const, distance: 0, gs: 5, beacon: true, rampStage: undefined as never }
    expect(evaluateVdgsStage(gate, ac, false, 95).stage).toBe('STAND_READY')
    expect(evaluateVdgsStage(gate, ac, false, 60).stage).toBe('CAPTURE')
    expect(evaluateVdgsStage(gate, ac, false, 30).stage).toBe('AZIMUTH')
    expect(evaluateVdgsStage(gate, ac, false, 8).stage).toBe('CLOSING_RATE')
    expect(evaluateVdgsStage(gate, ac, false, 0.5).stage).toBe('STOP_OK')
    const fault = evaluateVdgsStage(gate, ac, true, 30)
    expect(fault.stage).toBe('FAULT_OBST')
    expect(fault.marshallerFallback).toBe(true)
  })

  it('tracks IGOM duration tiers, tail-stand (A321), heli/cargo rules, and strict pushback veto', () => {
    // Route-aware policy: unknown origin falls back by size; livery no longer changes the baseline.
    expect(resolveIgomTier({ type: 'A320', wake: 'M', livery: 'EZS', stand: 'A01' }).tier).toBe('NARROW_BASE')
    expect(resolveIgomTier({ type: 'A320', wake: 'M', livery: 'BAW', stand: 'A01' }).tier).toBe('NARROW_BASE')
    expect(resolveIgomTier({ type: 'B738', wake: 'M', livery: 'BAW', stand: 'A02' }).targetDurationS).toBe(2700)
    expect(resolveIgomTier({ type: 'A388', wake: 'J', livery: 'BAW', stand: 'C11' }).targetDurationS).toBe(7200)
    expect(resolveIgomTier({ type: 'H135', wake: 'L', livery: 'ALD', stand: 'HLI00' }).tier).toBe('HELI')
    expect(resolveIgomTier({ type: 'B748', wake: 'H', livery: 'FRT', stand: 'F01' }).tier).toBe('CARGO')
    expect(isCargoFlight('', 'B748', 'FRT')).toBe(true)
    const domesticTurn = resolveIgomTier({ type: 'A320', wake: 'M', livery: 'NLD', stand: 'A01' }, 1, {
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'EGLW',
    })
    const closeTurn = resolveIgomTier({ type: 'A320', wake: 'M', livery: 'NLD', stand: 'A01' }, 1, {
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'EHAM',
    })
    const farTurn = resolveIgomTier({ type: 'A320', wake: 'M', livery: 'NLD', stand: 'A01' }, 1, {
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'KJFK',
    })
    expect(domesticTurn.routeClass).toBe('DOMESTIC')
    expect(closeTurn.routeClass).toBe('INTL_CLOSE')
    expect(farTurn.routeClass).toBe('INTL_FAR')
    expect(domesticTurn.targetDurationS).toBeLessThan(closeTurn.targetDurationS)
    expect(closeTurn.targetDurationS).toBeLessThan(farTurn.targetDurationS)
    expect(computeLoadsheet('C172', 'L').towKg).toBeLessThan(2000)

    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'IGOM001', mode: 'sandbox' })
    const a: Aircraft = { ...sim.state.aircraft[0], type: 'A321', stand: 'A04', state: 'PARKED_AT_STAND', rampStage: 'GROUND_SERVICING', beacon: false }
    a.igom = createInitialIgomState(a)
    expect(a.igom.tailStandRequired).toBe(true)
    updateIgomTurnState(a, 100, true, 1, false)
    expect(a.igom.tailStandPlaced).toBe(true)
    expect(a.igom.chocksPlaced).toBe(true)
    // In strict mode, servicing blocks pushback (AAA/loadsheet/slides/DOOR/ERA).
    expect(igomPushbackBlockReason(a, 100, true)).toBeTruthy()
    expect(igomPushbackBlockReason(a, 100, false)).toBeNull()

    // BOARDING_LOAD keeps DOOR synoptic OPEN; EDCT flow.slot must not block pushback when TSAT is unset.
    a.rampStage = 'BOARDING_AND_LOAD'
    a.flow = { required: true, slot: 900 }
    updateIgomTurnState(a, 100, true, 1, false)
    expect(a.igom.doorSynoptic).toBe('OPEN')
    a.rampStage = 'READY_FOR_PUSHBACK'
    updateIgomTurnState(a, 100, true, 1, false)
    expect(igomPushbackBlockReason(a, 100, true)).toBeNull()
    a.flightDeck = { ...createInitialFlightDeckState(), tsat: 200 }
    expect(igomPushbackBlockReason(a, 100, true)).toContain('TSAT')

    // Cargo DEPLANING must never mark paxOnboardFuelSafe = true.
    const cargo: Aircraft = { ...sim.state.aircraft[0], type: 'B748', livery: 'FRT', stand: 'F01', state: 'PARKED_AT_STAND', rampStage: 'DEBOARDING', beacon: false }
    cargo.igom = createInitialIgomState(cargo)
    updateIgomTurnState(cargo, 100, true, 1, false)
    expect(cargo.igom.paxOnboardFuelSafe).toBe(false)

    // Opening-bank READY_FOR_PUSHBACK departures in ranked/hardcore must NOT be blocked by AAA bag match.
    const ranked = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'RANK001', mode: 'shift', difficulty: 'ranked' })
    ranked.step(2)
    const readyDep = ranked.state.aircraft.find(ac => ac.state === 'PARKED_AT_STAND' && ac.rampStage === 'READY_FOR_PUSHBACK')
    expect(readyDep).toBeDefined()
    expect(igomPushbackBlockReason(readyDep!, ranked.state.time, true)).toBeNull()
  })

  it('runs winter DEICE_PAD TYPE_I -> TYPE_IV sequence, vetoes missing/expired slots, and re-queues HOT expiry', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'DEICE01', mode: 'sandbox' })
    const dep = { ...sim.state.aircraft[0], id: 'D1', kind: 'departure' as const, state: 'TAXI_OUT' as const, z: 0 }
    const deice = createInitialDeiceState()
    const coldWx = { temperature: -2, surface: 'CONTAMINATED' as const, visibility: 2500 }

    // Active icing with missing slot must block takeoff immediately (no window before 1 Hz tick).
    deice.active = true
    expect(deiceTakeoffBlockReason(deice, dep, 0)).toContain('De-icing required')

    // Enqueue with explicit padPos proximity check.
    const farPad = { x: dep.x + 500, y: dep.y }
    stepDeicingSubEngine(deice, coldWx, [dep], 0, 1, 'DEICE_PAD', farPad)
    expect(deice.slots.D1.stage).toBe('QUEUED')

    // Once at pad, spray progresses TYPE_I -> TYPE_IV -> DONE.
    stepDeicingSubEngine(deice, coldWx, [dep], 1, 1, 'DEICE_PAD', { x: dep.x, y: dep.y })
    expect(deice.slots.D1.stage).toBe('TYPE_I')
    expect(deiceTakeoffBlockReason(deice, dep, 10)).toContain('TYPE_I')

    stepDeicingSubEngine(deice, coldWx, [dep], TYPE_I_DURATION_S + 2, TYPE_I_DURATION_S + 1, 'DEICE_PAD', { x: dep.x, y: dep.y })
    expect(deice.slots.D1.stage).toBe('TYPE_IV')

    stepDeicingSubEngine(deice, coldWx, [dep], TYPE_I_DURATION_S + TYPE_IV_DURATION_S + 3, TYPE_IV_DURATION_S + 2, 'DEICE_PAD', { x: dep.x, y: dep.y })
    expect(deice.slots.D1.stage).toBe('DONE')
    expect(deiceTakeoffBlockReason(deice, dep, TYPE_I_DURATION_S + TYPE_IV_DURATION_S + 5)).toBeNull()

    // Expire dynamic OAT/precip HOT (35 min at -2°C contaminated) -> veto fires and next step re-queues aircraft.
    expect(deice.slots.D1.hotMinutes).toBe(35)
    expect(deice.slots.D1.hotExpiresAt).toBeGreaterThan(TYPE_I_DURATION_S + TYPE_IV_DURATION_S + HOT_DEFAULT_S)
    const expiredAt = deice.slots.D1.hotExpiresAt! + 10
    expect(deiceTakeoffBlockReason(deice, dep, expiredAt)).toContain('HOT expired')
    stepDeicingSubEngine(deice, coldWx, [dep], expiredAt, 1, 'DEICE_PAD', farPad)
    expect(deice.queue).toContain('D1')
    expect(deice.slots.D1.stage).toBe('QUEUED')
    stepDeicingSubEngine(deice, coldWx, [dep], expiredAt + 1, 1, 'DEICE_PAD', { x: dep.x, y: dep.y })
    expect(deice.slots.D1.stage).toBe('TYPE_I')

    // Clearing weather resets stale slots/queue and drains glycol runoff.
    const prevGlycol = deice.glycolRunoffPct
    stepDeicingSubEngine(deice, { temperature: 12, surface: 'DRY', visibility: 9999 }, [dep], expiredAt + 10, 10)
    expect(deice.active).toBe(false)
    expect(deice.queue).toEqual([])
    expect(Object.keys(deice.slots)).toEqual([])
    expect(deice.glycolRunoffPct).toBeLessThan(prevGlycol)

    // Departures already at HOLD_SHORT when icing starts must be enqueued (no soft-lock).
    const holdDep = { ...dep, id: 'D_HOLD', state: 'HOLD_SHORT' as const }
    stepDeicingSubEngine(deice, coldWx, [holdDep], expiredAt + 20, 1, 'DEICE_PAD', farPad)
    expect(deice.slots.D_HOLD).toBeDefined()
    expect(deice.slots.D_HOLD.stage).toBe('QUEUED')
  })

  it('keeps WEST_DEICE_PAD exclusion zone clear of ADLER_WEST_SVC and ADLER_NORTH_SVC', () => {
    const pad = ADLER_EXCLUSION_ZONES.find(z => z.id === 'WEST_DEICE_PAD')
    expect(pad).toBeDefined()
    // Grid ADLER_WEST_SVC x=1160 -> world x=-3040; ADLER_NORTH_SVC y=3540 -> world y=740
    expect(pad!.minX).toBeGreaterThan(-3040)
    expect(pad!.maxY).toBeLessThan(740)
  })

  it('records flight-deck roll callouts in m/s order and guards single-engine SETO', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'FDFLOW1', mode: 'sandbox' })
    const dep = { ...sim.state.aircraft[0], type: 'A320', state: 'TAKEOFF_ROLL' as const, ias: 90 * KT, v1: 132 * KT, vr: 144 * KT, z: 0 }
    updateFlightDeckFlow(dep, 50)
    expect(dep.flightDeck?.callouts).toEqual(['80KT'])
    expect(dep.flightDeck?.taxiLight).toBe(false)

    dep.ias = 135 * KT
    updateFlightDeckFlow(dep, 55)
    expect(dep.flightDeck?.callouts).toEqual(['80KT', 'V1'])

    dep.ias = 150 * KT
    updateFlightDeckFlow(dep, 60)
    expect(dep.flightDeck?.callouts).toEqual(['80KT', 'V1', 'VR'])

    const ga = { ...sim.state.aircraft[0], type: 'C172', state: 'TAXI_OUT' as const, z: 0 }
    updateFlightDeckFlow(ga, 10)
    expect(ga.flightDeck?.setoActive).toBe(false)
  })

  it('maps Traffic Density presets (Light/Medium/Heavy/Ultra) cleanly onto Options.traffic [0..2]', () => {
    expect(TRAFFIC_DENSITY_LEVELS.map(l => [l.id, l.value])).toEqual([
      ['light', 0.6],
      ['medium', 1.0],
      ['heavy', 1.5],
      ['ultra', 2.0],
    ])
    expect(trafficForDensity('light')).toBe(0.6)
    expect(trafficForDensity('medium')).toBe(1.0)
    expect(trafficForDensity('heavy')).toBe(1.5)
    expect(trafficForDensity('ultra')).toBe(2.0)
    expect(densityForTraffic(0)).toBe('light')
    expect(densityForTraffic(1.0)).toBe('medium')
    expect(densityForTraffic(1.25)).toBe('heavy')
    expect(densityForTraffic(2.0)).toBe('ultra')
  })

  it('produces identical SimState hashes across repeated seeded runs with Rapier2D ready', async () => {
    await initRapierPhysics()
    const run = () => {
      const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'DETMECE1', mode: 'sandbox', traffic: 2.0 })
      sim.step(10)
      return JSON.stringify(sim.state.aircraft.map(a => ({ id: a.id, x: a.x, y: a.y, z: a.z, p: a.igom?.phase })))
    }
    expect(run()).toBe(run())
  })
})
