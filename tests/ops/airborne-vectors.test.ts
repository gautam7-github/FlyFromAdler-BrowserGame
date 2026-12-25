import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import { parseCommand } from '../../src/controller/core'
import { checkAltitudeFeasibility, checkSpeedFeasibility, feasibleSpeedRange } from '../../src/model/flight/envelope'
import { FT, KT, NM } from '../../src/model/flight/physics'

function stepUntil(sim: ReturnType<typeof createSimulation>, pred: () => boolean, maxSec = 60, dt = 0.5) {
  for (let t = 0; t < maxSec; t += dt) {
    if (pred()) return true
    sim.step(dt)
  }
  return pred()
}

describe('Airborne airspeed & altitude clearances with pilot feasibility', () => {
  it('parses SPD, ALT, CLB, DES, and FL commands cleanly across GA and jet ranges', () => {
    const sim = createSimulation({ airport: 'ALDER', mode: 'sandbox', seed: 'VEC-CLI01', weather: { windDir: 80, windSpeed: 6 } })
    sim.step(12)
    const a = sim.state.aircraft[0]

    expect(parseCommand(`${a.callsign} SPD 75`, sim.state.aircraft)).toEqual({ id: a.id, action: 'speed', arg: 75 })
    expect(parseCommand(`${a.callsign} SPD 220`, sim.state.aircraft)).toEqual({ id: a.id, action: 'speed', arg: 220 })
    expect(parseCommand(`${a.callsign} ALT 4500`, sim.state.aircraft)).toEqual({ id: a.id, action: 'altitude', arg: 4500 })
    expect(parseCommand(`${a.callsign} CLB 6000`, sim.state.aircraft)).toEqual({ id: a.id, action: 'altitude', arg: 6000 })
    expect(parseCommand(`${a.callsign} DES 2500`, sim.state.aircraft)).toEqual({ id: a.id, action: 'altitude', arg: 2500 })
    expect(parseCommand(`${a.callsign} FL040`, sim.state.aircraft)).toEqual({ id: a.id, action: 'altitude', arg: 4000 })
  })

  it('executes feasible airspeed and altitude requests on approach and says Unable when infeasible', () => {
    const sim = createSimulation({ airport: 'ALDER', mode: 'sandbox', seed: 'VEC-APP01', weather: { windDir: 80, windSpeed: 6 } })
    sim.step(12)
    sim.setArrivalsEnabled!(false)
    const a = sim.state.aircraft[0] // A320 at ~12.5 NM
    const env = feasibleSpeedRange(a.type)
    expect(a.distance).toBeGreaterThan(10 * NM)
    expect(sim.actions(a.id)).toContain('speed')
    expect(sim.actions(a.id)).toContain('altitude')

    // Infeasible speed below minimum safe speed -> VHF "Unable" response, no state mutation
    const lowRes = sim.command(a.id, 'speed', 80)
    expect(lowRes.ok).toBe(true)
    expect(lowRes.message).toContain('Await pilot response')
    expect(stepUntil(sim, () => !a.pending, 25)).toBe(true)
    expect(a.speedTarget).not.toBe(80)
    expect(sim.state.radio.some(r => /unable/i.test(r.text))).toBe(true)

    // Feasible airspeed change -> pilot executes and IAS moves toward requested target
    const targetKt = Math.max(env.minKt + 15, 165)
    const iasBefore = a.ias
    expect(sim.command(a.id, 'speed', targetKt).ok).toBe(true)
    expect(stepUntil(sim, () => a.speedTarget === targetKt, 25)).toBe(true)
    sim.step(20)
    expect(Math.abs(a.ias / KT - targetKt)).toBeLessThan(Math.abs(iasBefore / KT - targetKt))

    // Infeasible altitude above tower ceiling -> VHF "Unable" response
    const highRes = sim.command(a.id, 'altitude', 12000)
    expect(highRes.ok).toBe(true)
    expect(highRes.message).toContain('Await pilot response')
    expect(stepUntil(sim, () => !a.pending, 25)).toBe(true)
    expect(a.assignedAltitude).toBeUndefined()

    // Feasible altitude request -> aircraft actually climbs smoothly toward target altitude
    const startFt = a.z / FT
    const targetAlt = Math.max(5000, Math.ceil(startFt / 500) * 500 + 1000)
    expect(sim.command(a.id, 'altitude', targetAlt).ok).toBe(true)
    expect(stepUntil(sim, () => a.assignedAltitude === targetAlt, 25)).toBe(true)
    const afterCmdFt = a.z / FT
    sim.step(25)
    expect(a.z / FT).toBeGreaterThan(afterCmdFt + 200)
  })

  it('supports airspeed & altitude on go-around / climb-out and enforces per-type envelopes (C172 vs A320)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', mode: 'sandbox', seed: 'VEC-GA001', weather: { windDir: 80, windSpeed: 6 } })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    expect(sim.command(arr.id, 'goaround').ok).toBe(true)
    expect(stepUntil(sim, () => arr.state === 'GO_AROUND' && arr.z >= 500 * FT, 45)).toBe(true)
    expect(sim.actions(arr.id)).toContain('speed')
    expect(sim.actions(arr.id)).toContain('altitude')

    expect(sim.command(arr.id, 'altitude', 5000).ok).toBe(true)
    expect(stepUntil(sim, () => arr.assignedAltitude === 5000, 25)).toBe(true)
    expect(sim.command(arr.id, 'speed', 210).ok).toBe(true)
    expect(stepUntil(sim, () => arr.speedTarget === 210, 25)).toBe(true)
    sim.step(20)
    expect(arr.z / FT).toBeGreaterThan(900)
    expect(arr.ias / KT).toBeGreaterThan(175)

    // Verify per-aircraft envelope distinction for C172 vs A320
    const fakeC172 = { ...arr, type: 'C172', state: 'APPROACH' as const, distance: 8 * NM, z: 2400 * FT }
    expect(checkSpeedFeasibility(fakeC172, 75)).toBe('')
    expect(checkSpeedFeasibility(fakeC172, 190)).toContain('Unable')
    expect(checkAltitudeFeasibility({ ...fakeC172, distance: 2 * NM }, 3000)).toContain('4 DME')
  })
})
