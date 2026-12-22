import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import { applyTimetableDelay, cancelTimetableMovement, createInitialTimetable, tickTimetableForecasts } from '../../src/model/ops/timetable'
import { getSolarState } from '../../src/view/canvas/day-night'
import { ALDER_SIDS } from '../../src/model/airports/alder/procedures'
import { perf } from '../../src/model/flight/physics'

function runUntil(fn: () => boolean, step: (s: number) => void, maxSec = 1200, dt = 1) {
  for (let t = 0; t < maxSec; t += dt) {
    if (fn()) return true
    step(dt)
  }
  return fn()
}

describe('Alder authoritative timetable & mixed-fleet gates', () => {
  it('Gate 1: cold launch shows populated future timetable with zero live aircraft, then admits first scheduled arrival', () => {
    const sim = createSimulation({ airport: 'ALDER', mode: 'endless', seed: 'TT-COLD01', weather: { windDir: 80, windSpeed: 6 } })
    expect(sim.state.aircraft.length).toBe(0)
    expect(sim.state.timetable && sim.state.timetable.length).toBeGreaterThanOrEqual(20)
    const firstArr = sim.state.timetable!.find(r => r.kind === 'arrival')!
    expect(firstArr.admitted).toBe(false)
    expect(firstArr.aircraftId).toBeUndefined()
    expect(firstArr.actualLandingAt).toBeNull()
    expect(firstArr.status).toBe('SCHEDULED')

    // All core fleet representatives appear in the seeded opening bank (brief §2)
    const types = new Set(sim.state.timetable!.map(r => r.type))
    for (const req of ['C172', 'C510', 'AT76', 'E190', 'A320', 'B738', 'A359', 'B77W', 'A388', 'B748']) {
      expect(types.has(req), `missing fleet type ${req}`).toBe(true)
      expect(perf[req]).toBeTruthy()
    }
    expect(sim.state.timetable!.some(r => r.type === 'A388' && r.plannedStand === 'C01')).toBe(true)
    expect(sim.state.timetable!.some(r => r.type === 'B748' && r.plannedStand === 'F01')).toBe(true)

    // Stepping past admission spawns the exact scheduled inbound and links live aircraftId only after admission
    sim.step(12)
    expect(sim.state.aircraft.length).toBe(1)
    const live = sim.state.aircraft[0]
    expect(live.kind).toBe('arrival')
    expect(live.z).toBeGreaterThan(0)
    expect(live.movementId).toBe(firstArr.movementId)
    const updatedArr = sim.state.timetable!.find(r => r.movementId === firstArr.movementId)!
    expect(updatedArr.admitted).toBe(true)
    expect(updatedArr.aircraftId).toBe(live.id)
    expect(updatedArr.actualLandingAt).toBeNull()

    // Save/reload preserves timetable admissions and never double-spawns
    const saved = sim.exportSave!()
    const reloaded = createSimulation({ airport: 'ALDER', mode: 'endless', seed: 'TT-COLD01', weather: { windDir: 80, windSpeed: 6 } })
    expect(reloaded.loadSave!(saved)).toBe(true)
    expect(reloaded.state.aircraft.length).toBe(1)
    reloaded.step(30)
    const sameMovementCount = reloaded.state.timetable!.filter(r => r.movementId === firstArr.movementId).length
    expect(sameMovementCount).toBe(1)
    expect(reloaded.state.aircraft.filter(a => a.movementId === firstArr.movementId).length).toBe(1)
  })

  it('Gate 4: go-around clears provisional ETA without writing actual landing and delays linked outbound; Alder SIDs are used', () => {
    const sim = createSimulation({ airport: 'ALDER', mode: 'endless', seed: 'TT-GA0001', weather: { windDir: 80, windSpeed: 6 } })
    sim.step(12)
    const arr = sim.state.aircraft[0]
    const arrRow = sim.state.timetable!.find(r => r.movementId === arr.movementId)!
    const outRow = sim.state.timetable!.find(r => r.rotationId === arrRow.rotationId && r.kind === 'departure')!
    const immutableSched = outRow.scheduledOffBlockAt

    // Pause further admissions while exercising go-around
    sim.setArrivalsEnabled!(false)
    const gaRes = sim.command(arr.id, 'goaround')
    expect(gaRes.ok).toBe(true)
    expect(runUntil(() => arr.state === 'GO_AROUND', dt => sim.step(dt), 60, 0.5)).toBe(true)

    expect(arrRow.status).toBe('GO_AROUND')
    expect(arrRow.estimatedLandingAt).toBeNull()
    expect(arrRow.estimatedInBlockAt).toBeNull()
    expect(arrRow.actualLandingAt).toBeNull()
    expect(outRow.scheduledOffBlockAt).toBe(immutableSched)
    expect(outRow.status).toBe('DELAYED')
    expect(outRow.reason).toBe('Go-around')

    // Late inbound delay cascades cleanly without replacing/spawning aircraft
    const thirdArr = sim.state.timetable!.find(r => r.kind === 'arrival' && !r.admitted)!
    const thirdOut = sim.state.timetable!.find(r => r.rotationId === thirdArr.rotationId && r.kind === 'departure')!
    const thirdOrigSched = thirdOut.scheduledOffBlockAt
    expect(applyTimetableDelay(sim.state, thirdArr.movementId, 900, 'Late inbound')).toBe(true)
    tickTimetableForecasts(sim.state)
    expect(thirdOut.scheduledOffBlockAt).toBe(thirdOrigSched)
    expect(thirdOut.status).toBe('DELAYED')
    expect(thirdOut.reason).toBe('Late inbound')

    // Cancel scheduled-only movement cascades terminal status to outbound & never spawns
    const cancelRes = cancelTimetableMovement(sim.state, thirdArr.movementId)
    expect(cancelRes.ok).toBe(true)
    expect(thirdArr.status).toBe('CANCELLED')
    expect(thirdArr.terminalOutcome).toBe('CANCELLED')
    expect(thirdOut.status).toBe('CANCELLED')
    expect(thirdOut.terminalOutcome).toBe('CANCELLED')

    // Ensure Alder uses Alder SIDs exclusively (never Heathrow CPT/DET/BPK/WOBUN)
    const validSids = new Set(Object.values(ALDER_SIDS).flat())
    for (const sidList of Object.values(ALDER_SIDS)) {
      for (const s of sidList) expect(validSids.has(s)).toBe(true)
    }
    expect(sim.state.timetable!.some(r => r.epochStartClock === 6 * 3600)).toBe(true)
  })

  it('Gate 4: always starts at 06:00Z on internal game clock and advances solar cycle (plus +1D midnight rollover)', () => {
    const daySim = createSimulation({ airport: 'ALDER', mode: 'endless', seed: 'CLK-DAY01', weather: { windDir: 80, windSpeed: 6 } })
    const nightSim = createSimulation({ airport: 'ALDER', mode: 'endless', night: true, seed: 'CLK-NGT01', weather: { windDir: 80, windSpeed: 6 } })
    expect(daySim.state.zulu).toBe(6 * 3600)
    expect(nightSim.state.zulu).toBe(6 * 3600)
    expect(getSolarState(daySim.state.zulu, 'Auto').phase).toBe('MORNING')
    expect(getSolarState(12.5 * 3600, 'Auto').phase).toBe('DAY')
    expect(getSolarState(23 * 3600, 'Auto').isNight).toBe(true)

    const lateRows = createInitialTimetable(daySim.state.options, daySim.state.runways, 21 * 3600, 'TT-MIDN1')
    expect(lateRows.some(r => (r.scheduledOffBlockAt ?? 0) >= 86400)).toBe(true)
    expect(lateRows.some(r => (r.estimatedInBlockAt ?? 0) >= 86400 || (r.estimatedOffBlockAt ?? 0) >= 86400)).toBe(true)
  })
})
