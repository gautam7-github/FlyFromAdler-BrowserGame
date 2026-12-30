import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import type { Flight } from '../../src/model/engines/context'
import { FT, NM } from '../../src/model/flight/physics'

function stepUntil(sim: ReturnType<typeof createSimulation>, pred: () => boolean, maxSec = 320, dt = 0.25) {
  for (let t = 0; t < maxSec; t += dt) {
    if (pred()) return true
    sim.step(dt)
  }
  return pred()
}

describe('Go-around return, containment, and rejoin', () => {
  it('keeps a CEDAR RWY 27 go-around inside 15 NM and rejoins APPROACH without teleporting', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'CEDAR',
      mode: 'sandbox',
      seed: 'CEDAR-GA-01',
      weather: { windDir: 270, windSpeed: 8 },
    })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.z > 0)! as Flight
    expect(arr.runway).toBe('27')
    // Clear all other traffic so only the missed-approach aircraft flies.
    sim.state.aircraft.splice(0, sim.state.aircraft.length, arr)
    sim.setArrivalsEnabled?.(false)

    expect(sim.command(arr.id, 'goaround').ok).toBe(true)
    expect(stepUntil(sim, () => arr.state === 'GO_AROUND', 25)).toBe(true)
    expect(arr.missedLevel).toBeDefined()

    let maxRangeNm = 0
    let maxStepM = 0
    let prevX = arr.x
    let prevY = arr.y
    let rejoined = false
    for (let t = 0; t < 320; t += 0.25) {
      sim.step(0.25)
      const stepM = Math.hypot(arr.x - prevX, arr.y - prevY)
      maxStepM = Math.max(maxStepM, stepM)
      prevX = arr.x
      prevY = arr.y
      maxRangeNm = Math.max(maxRangeNm, Math.hypot(arr.x, arr.y) / NM)
      if (arr.state === 'APPROACH' || arr.state === 'FINAL') {
        rejoined = true
        break
      }
    }

    expect(rejoined).toBe(true)
    expect(maxRangeNm).toBeLessThan(15)
    expect(maxStepM).toBeLessThan(120)
    expect(arr.missedLevel).toBeUndefined()
    expect(arr.fms).toBeDefined()
    expect(sim.state.arrivalQueues?.['27']?.some(e => e.aircraftId === arr.id)).toBe(true)
    expect(stepUntil(sim, () => arr.state === 'FINAL', 360, 0.5)).toBe(true)
  })

  it('does not overwrite a manual ATC heading during CEDAR RWY 27 go-around past 110 s and 220 s', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'CEDAR',
      mode: 'sandbox',
      seed: 'CEDAR-GA-HDG',
      weather: { windDir: 270, windSpeed: 8 },
    })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.z > 0)! as Flight
    sim.state.aircraft.splice(0, sim.state.aircraft.length, arr)
    sim.setArrivalsEnabled?.(false)

    expect(sim.command(arr.id, 'goaround').ok).toBe(true)
    expect(stepUntil(sim, () => arr.state === 'GO_AROUND' && arr.z >= 1000 * FT && !arr.mechanical, 45)).toBe(true)
    // Delay auto-rejoin to isolate manual heading retention across t=110s and t=220s.
    arr.rejoin = 999
    expect(sim.command(arr.id, 'heading', 300).ok).toBe(true)
    expect(stepUntil(sim, () => arr.assignedHeading === 300 && !arr.pending, 25)).toBe(true)

    const targetRad = (300 * Math.PI) / 180
    sim.step(130)
    // Pull toward field only once inside the 14 NM safety fence, otherwise keep heading 300.
    const distNm = Math.hypot(arr.x, arr.y) / NM
    const diff = Math.abs(Math.atan2(Math.sin(arr.track - targetRad), Math.cos(arr.track - targetRad)))
    if (distNm < 14) {
      expect(diff).toBeLessThan(0.15)
    }
    sim.step(120)
    const after220Age = sim.state.time - arr.since
    expect(after220Age).toBeGreaterThan(220)
    // Confirm the legacy bug (forcing trackTarget = 0 deg North past t = 220 s) never happens.
    expect(Math.hypot(arr.x, arr.y) / NM).toBeLessThan(15.5)
    const trackDeg = ((arr.track * 180) / Math.PI + 360) % 360
    expect(Math.abs(trackDeg - 0) > 10 && Math.abs(trackDeg - 360) > 10 || Math.hypot(arr.x, arr.y) / NM > 13.5).toBe(true)
  })

  it('rejoins a priority go-around even when outer arrival traffic keeps openForArrival false', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'CEDAR',
      mode: 'sandbox',
      seed: 'CEDAR-GA-BUSY',
      weather: { windDir: 270, windSpeed: 8 },
    })
    const arrivals = sim.state.aircraft.filter(a => a.kind === 'arrival' && a.z > 0)
    const gaFlight = arrivals[0] as Flight
    expect(gaFlight).toBeDefined()
    sim.setArrivalsEnabled?.(false)

    // Keep an active blocker on approach at 10.5 NM so openForArrival(12 NM) stays false.
    const blocker = arrivals[1] ?? sim.state.aircraft.find(a => a.id !== gaFlight.id)!
    sim.state.aircraft.splice(0, sim.state.aircraft.length, gaFlight, blocker)
    Object.assign(blocker, {
      kind: 'arrival',
      runway: '27',
      state: 'APPROACH',
      distance: 10.5 * NM,
      z: 3500 * FT,
      fms: undefined,
      pending: null,
    })

    expect(sim.command(gaFlight.id, 'goaround').ok).toBe(true)
    expect(stepUntil(sim, () => gaFlight.state === 'GO_AROUND', 25)).toBe(true)
    const deadline = gaFlight.rejoin + 65

    // Pin blocker at 10.5 NM every second so openForArrival(12 NM) never turns true naturally.
    let rejoined = false
    while (sim.state.time < deadline) {
      blocker.distance = 10.5 * NM
      blocker.state = 'APPROACH'
      blocker.fms = undefined
      sim.step(0.5)
      if (gaFlight.state === 'APPROACH' || gaFlight.state === 'FINAL') {
        rejoined = true
        break
      }
    }

    expect(rejoined).toBe(true)
    expect(gaFlight.fms).toBeDefined()
    expect(gaFlight.missedLevel).toBeUndefined()
    expect(sim.state.arrivalQueues?.['27']?.some(e => e.aircraftId === gaFlight.id)).toBe(true)
  })
})
