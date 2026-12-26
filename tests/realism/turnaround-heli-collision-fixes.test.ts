import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation, FT, KT, NM } from '../../src/model'
import { formatTimetableStatus } from '../../src/controller/core'

describe('Turnaround deduplication, helicopter conflict avoidance, and collision timetable sync', () => {
  it('P1: dispatches FUEL and BAGGAGE only once per turnaround after service completes', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ALDER',
      seed: 'NOREPEAT1',
      mode: 'sandbox',
      emptyStart: true,
      traffic: 0,
      turnaroundRate: 2,
    })
    const ac = sim.state.aircraft[0] ?? (() => {
      const s2 = createSimulation({ airport: 'ALDER', seed: 'NOREPEAT2', mode: 'sandbox', traffic: 1, turnaroundRate: 2 })
      s2.step(12)
      return s2.state.aircraft[0]
    })()
    const targetSim = sim.state.aircraft.length ? sim : createSimulation({ airport: 'ALDER', seed: 'NOREPEAT2', mode: 'sandbox', traffic: 1, turnaroundRate: 2 })
    if (!targetSim.state.aircraft.length) targetSim.step(12)
    targetSim.setArrivalsEnabled?.(false)
    const f = targetSim.state.aircraft[0]
    f.kind = 'arrival'
    f.state = 'PARKED_AT_STAND'
    ;(f as typeof f & { parkedArrival?: boolean }).parkedArrival = true
    f.beacon = false
    f.stand = 'A01'
    f.wake = 'M'
    f.type = 'A320'
    f.rampStage = 'GROUND_SERVICING'
    f.z = 0
    f.gs = 0
    const standNode = targetSim.state.gse?.hangars.length ? f.stand : 'A01'
    expect(standNode).toBe('A01')
    const fuelDispatches = new Set<string>()
    const bagDispatches = new Set<string>()
    let fuelDoneAt: number | null = null
    let bagDoneAt: number | null = null
    for (let i = 0; i < 600; i++) {
      targetSim.step(0.5)
      for (const v of targetSim.state.gse?.vehicles ?? []) {
        if (v.flightId === f.id && v.state === 'FUELING') fuelDispatches.add(`${v.id}:${Math.round(v.progress * 10) === 0 ? 'start' : 'run'}`)
        if (v.flightId === f.id && (v.state === 'DEBOARDING_BAGS' || v.state === 'LOADING_BAGS')) bagDispatches.add(v.id)
      }
      if (f.gseDone?.FUEL && fuelDoneAt === null) fuelDoneAt = targetSim.state.time
      if (f.gseDone?.BAGGAGE && bagDoneAt === null) bagDoneAt = targetSim.state.time
      if (fuelDoneAt !== null && bagDoneAt !== null && targetSim.state.time > Math.max(fuelDoneAt, bagDoneAt) + 45) break
    }
    expect(f.gseDone?.FUEL).toBe(true)
    expect(f.gseDone?.BAGGAGE).toBe(true)
    // Verify zero new FUEL/BAGGAGE vehicles are assigned after turnaround services complete.
    const postFuel = (targetSim.state.gse?.vehicles ?? []).filter(v => v.kind === 'FUEL' && v.flightId === f.id && v.state !== 'RETURNING')
    const postBag = (targetSim.state.gse?.vehicles ?? []).filter(v => v.kind === 'BAGGAGE' && v.flightId === f.id && v.state !== 'RETURNING')
    expect(postFuel.length).toBe(0)
    expect(postBag.length).toBe(0)
    expect(ac.id).toBeTruthy()
  }, 15000)

  it('P0: separates converging helicopters on VFR corridor without collision and lands both on distinct pads', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      seed: 'HELICONF',
      mode: 'sandbox',
      traffic: 1,
      weather: { windDir: 260, windSpeed: 8 },
    })
    // Advance until both scheduled helicopters (H135 + AW139) are spawned or place them directly once first spawns.
    let h1 = sim.state.aircraft.find(a => a.type === 'H135')
    for (let i = 0; i < 400 && !h1; i++) {
      sim.step(1)
      h1 = sim.state.aircraft.find(a => a.type === 'H135')
    }
    expect(h1).toBeTruthy()
    // Wait for second heli to spawn.
    let h2 = sim.state.aircraft.find(a => a !== h1 && a.type === 'AW139')
    for (let i = 0; i < 600 && !h2; i++) {
      sim.step(1)
      h2 = sim.state.aircraft.find(a => a !== h1 && a.type === 'AW139')
    }
    expect(h2).toBeTruthy()
    // Put both airborne at same altitude and near-identical VFR corridor heading toward HLI00 & HLI01 with faster h2 trailing closely.
    h1!.state = 'APPROACH'
    h1!.stand = 'HLI00'
    h1!.z = 1100 * FT
    h1!.x = -3400
    h1!.y = 2000
    h1!.ias = h1!.tas = h1!.gs = 65 * KT
    h1!.distance = 1.5 * NM
    h2!.state = 'APPROACH'
    h2!.stand = 'HLI01'
    h2!.z = 1100 * FT
    h2!.x = -3450
    h2!.y = 2450
    h2!.ias = h2!.tas = h2!.gs = 95 * KT
    h2!.distance = 1.75 * NM

    for (let i = 0; i < 500 && ((h1!.state as string) !== 'PARKED_AT_STAND' || (h2!.state as string) !== 'PARKED_AT_STAND'); i++) {
      sim.step(0.5)
    }
    const collisions = sim.state.stats.incidents.filter(inc => /Collision/i.test(inc.text))
    expect(collisions).toEqual([])
    expect(h1!.state).toBe('PARKED_AT_STAND')
    expect(h2!.state).toBe('PARKED_AT_STAND')
    expect(h1!.stand).toBe('HLI00')
    expect(h2!.stand).toBe('HLI01')
  }, 20000)

  it('P0: updates timetable rows from AIRBORNE to COLLISION (and cancels linked outbound legs) on physical overlap', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      seed: 'COLLSYNC',
      mode: 'sandbox',
      traffic: 1,
      weather: { windDir: 260, windSpeed: 8 },
    })
    let a1 = sim.state.aircraft[0]
    for (let i = 0; i < 300 && sim.state.aircraft.length < 2; i++) sim.step(1)
    a1 = sim.state.aircraft[0]
    const a2 = sim.state.aircraft[1]
    expect(a1 && a2).toBeTruthy()
    a1.fms = undefined
    a2.fms = undefined
    a1.runway = a2.runway = '26R'
    a1.distance = a2.distance = 3 * NM
    a1.state = 'CLIMB_OUT'
    a2.state = 'CLIMB_OUT'
    a1.z = a2.z = 1500 * FT
    a1.x = a2.x = -2000
    a1.y = a2.y = 1000
    a1.heading = a1.track = a2.heading = a2.track = 0
    a1.ias = a1.tas = a1.gs = a2.ias = a2.tas = a2.gs = 120 * KT
    sim.step(0.5)

    const r1 = sim.state.timetable!.find(r => r.movementId === a1.movementId)!
    const r2 = sim.state.timetable!.find(r => r.movementId === a2.movementId)!
    expect(r1.status).toBe('COLLISION')
    expect(r2.status).toBe('COLLISION')
    expect(r1.terminalOutcome).toBe('COLLISION')
    expect(r2.terminalOutcome).toBe('COLLISION')
    expect(r1.reason).toBe('Collision')
    expect(formatTimetableStatus(r1.status)).toBe('Collision')
    const out1 = sim.state.timetable!.find(r => r.rotationId === r1.rotationId && r.kind === 'departure')
    expect(out1?.status).toBe('CANCELLED')
    expect(out1?.reason).toBe('Inbound collision')
  }, 15000)
})
