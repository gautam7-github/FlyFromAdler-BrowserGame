import { describe, expect, it } from 'vitest'
import { createSimulation, type Aircraft, type Simulation } from '../../src/model'
import { isTugCompatible } from '../../src/model/engines/gse-engine'

function wait(sim: Simulation, cond: () => boolean, maxS: number, stepS = 0.25) {
  const limit = Math.ceil(maxS / stepS)
  for (let i = 0; i < limit && !cond(); i++) {
    sim.step(stepS)
  }
  expect(cond(), `Timed out at t=${sim.state.time.toFixed(1)}s`).toBe(true)
}

function clearPending(sim: Simulation, a: Aircraft, maxS = 20) {
  wait(sim, () => !a.pending, maxS, 0.1)
}

describe('Playable end-to-end Ground loop (cold start → same aircraft back to Tower)', () => {
  it('completes Tower → tail-clear Ground → stand → real tug dispatch/connect/push/clear → departure hold → Tower handoff on one airframe', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      mode: 'endless',
      difficulty: 'practice',
      duration: 60,
      seed: 'GNDLOOP1',
      preset: 'calm',
      traffic: 1,
      turnaroundRate: 2,
    })

    // 1. Default shift starts cold (zero aircraft, zero active GSE jobs).
    expect(sim.state.aircraft.length).toBe(0)
    expect(sim.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR')).toBe(true)

    // 2. First arrival enters airborne.
    wait(sim, () => sim.state.aircraft.length >= 1, 30, 0.5)
    const a = sim.state.aircraft[0]
    const trackedId = a.id
    const trackedReg = a.registration
    const trackedCallsign = a.callsign
    expect(a.kind).toBe('arrival')
    expect(a.z).toBeGreaterThan(0)
    // Pause further arrivals after proving the default feed so this fixture isolates the single airframe end-to-end.
    sim.setArrivalsEnabled?.(false)

    // Assign arrival runway, clear landing and let it vacate until tail is physically clear of the runway.
    expect(sim.command(a.id, 'assign', '26R').ok).toBe(true)
    clearPending(sim, a)
    expect(sim.command(a.id, 'land').ok).toBe(true)
    clearPending(sim, a)
    wait(sim, () => a.state === 'HOLD_AFTER_VACATE' || a.state === 'GO_AROUND', 840, 0.5)
    expect(a.state).toBe('HOLD_AFTER_VACATE')
    expect(a.groundContactDue).toBe(true)
    expect(a.frequency).toBe('TWR')

    // 3. Tower hands arrival to Ground only once tail is clear.
    expect(sim.actions(a.id)).toContain('handoff')
    expect(sim.command(a.id, 'handoff').ok).toBe(true)
    clearPending(sim, a)
    expect(a.frequency).toBe('GND')
    expect(a.groundContactDue).toBe(false)

    // 4. Ground taxis the arrival to a compatible stand.
    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    clearPending(sim, a)
    wait(sim, () => a.state === 'PARKED_AT_STAND', 600, 0.5)
    expect(a.stand).not.toBe('')

    // Wait for turnaround to reach READY_FOR_PUSHBACK (widebody turnarounds take ~3,000 s at 2x rate).
    wait(sim, () => a.rampStage === 'READY_FOR_PUSHBACK', 4200, 1)
    expect(a.frequency).toBe('GND')
    // Same physical airframe rotates to its outbound flight callsign during turnaround.
    const outboundCallsign = a.callsign
    expect(a.id).toBe(trackedId)
    expect(a.registration).toBe(trackedReg)
    expect(outboundCallsign).toBeTruthy()

    // 5. Real tug dispatches from hangar, arrives, connects, pushes, and clears.
    expect(sim.command(a.id, 'pushback').ok).toBe(true)
    clearPending(sim, a)
    wait(
      sim,
      () =>
        !!sim.state.gse?.vehicles.some(
          v => v.kind === 'TUG' && v.flightId === a.id && v.state === 'DISPATCHED',
        ) || a.rampStage === 'TUG_CONNECT',
      10,
      0.1,
    )
    const tug = sim.state.gse!.vehicles.find(v => v.kind === 'TUG' && v.flightId === a.id)!
    expect(tug).toBeDefined()
    expect(isTugCompatible(tug.tugClass, a.wake)).toBe(true)

    let sawConnected = false
    let sawTowing = false
    for (let i = 0; i < 4000 && a.state !== 'READY_TO_TAXI'; i++) {
      if (tug.state === 'TUG_CONNECTED') sawConnected = true
      if (tug.state === 'TOWING') sawTowing = true
      if (a.rampStage === 'TUG_APPROACH' && tug.state === 'DISPATCHED') {
        // Aircraft must NOT push before real tug reaches nose.
        expect(a.gs).toBe(0)
      }
      sim.step(0.1)
    }
    expect(sim.state.ended).toBe(false)
    expect(a.state).toBe('READY_TO_TAXI')
    expect(sawConnected).toBe(true)
    expect(sawTowing).toBe(true)
    expect(['RETURNING', 'PARKED_IN_HANGAR']).toContain(tug.state)

    // Tug returns physically to its hangar bay.
    wait(sim, () => tug.state === 'PARKED_IN_HANGAR', 300, 0.5)

    // 6. Ground taxis the same aircraft to the departure hold (crossing any intermediate runway if needed).
    expect(a.frequency).toBe('GND')
    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    clearPending(sim, a)
    for (let i = 0; i < 2400 && !(a.state === 'HOLD_SHORT' && !a.crossRunway); i++) {
      if (a.state === 'HOLD_SHORT' && a.crossRunway && !a.pending) {
        expect(sim.command(a.id, 'cross').ok).toBe(true)
      }
      if (a.state === 'HOLD_AFTER_VACATE' && !a.pending) {
        expect(sim.command(a.id, 'taxi').ok).toBe(true)
      }
      if (a.state === 'READY_TO_TAXI' && !a.pending) {
        expect(sim.command(a.id, 'taxi').ok).toBe(true)
      }
      sim.step(0.5)
    }
    expect(a.state).toBe('HOLD_SHORT')
    expect(a.crossRunway).toBe('')
    expect(a.id).toBe(trackedId)
    expect(a.registration).toBe(trackedReg)
    expect(a.callsign).toBe(outboundCallsign)

    // 7. Ground hands the SAME aircraft back to Tower at the departure hold.
    expect(a.frequency).toBe('GND')
    expect(a.towerContactDue).toBe(true)
    expect(sim.actions(a.id)).toEqual(['handoff'])
    expect(sim.command(a.id, 'handoff').ok).toBe(true)
    clearPending(sim, a)
    expect(a.frequency).toBe('TWR')
    expect(a.towerContactDue).toBe(false)
    expect(a.id).toBe(trackedId)
    expect(a.registration).toBe(trackedReg)
    expect(a.callsign).toBe(outboundCallsign)
    expect(sim.actions(a.id)).toContain('lineup')
    expect(trackedCallsign).toBeTruthy()
  }, 60000)
})
