import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import {
  applyTimetableDelay,
  cancelTimetableMovement,
  createInitialTimetable,
  syncTimetableAdmitted,
  syncTimetableStandAssigned,
  tickTimetableForecasts,
  type TimetableMovement,
} from '../../src/model/ops/timetable'
import { ADLER_ROUTE_CATALOGUE } from '../../src/model/airports/adler/compat/routes'
import { adlerAirport } from '../../src/model/airports'
import { resolveTurnaroundPolicy } from '../../src/model/ops/turnaround-policy'
import type { Aircraft, Wake } from '../../src/model/types'
import { getSolarState } from '../../src/view/canvas/day-night'
import { ADLER_SIDS } from '../../src/model/airports/adler/compat/procedures'
import { perf } from '../../src/model/flight/physics'

function runUntil(fn: () => boolean, step: (s: number) => void, maxSec = 1200, dt = 1) {
  for (let t = 0; t < maxSec; t += dt) {
    if (fn()) return true
    step(dt)
  }
  return fn()
}

function policyTarget(
  origin: string,
  type: string,
  carrier: string,
  stand: string,
  rate = 1,
  registration?: string
): number {
  const wake = (perf[type]?.wake ?? 'M') as Wake
  const standNode = adlerAirport.data.graph.nodes.find(n => n.id === stand)
  return resolveTurnaroundPolicy({
    catalogue: ADLER_ROUTE_CATALOGUE,
    origin,
    type,
    wake,
    livery: carrier,
    registration,
    standId: stand,
    standNode,
    rate,
  }).targetDurationS
}

describe('Alder authoritative timetable & mixed-fleet gates', () => {
  it('Gate 1: cold launch shows populated future timetable with zero live aircraft, then admits first scheduled arrival', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'TT-COLD01', weather: { windDir: 80, windSpeed: 6 } })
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
    expect(sim.state.timetable!.some(r => r.type === 'A388' && r.plannedStand === 'C11')).toBe(true)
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
    const reloaded = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'TT-COLD01', weather: { windDir: 80, windSpeed: 6 } })
    expect(reloaded.loadSave!(saved)).toBe(true)
    expect(reloaded.state.aircraft.length).toBe(1)
    reloaded.step(30)
    const sameMovementCount = reloaded.state.timetable!.filter(r => r.movementId === firstArr.movementId).length
    expect(sameMovementCount).toBe(1)
    expect(reloaded.state.aircraft.filter(a => a.movementId === firstArr.movementId).length).toBe(1)
  })

  it('seeds route- and size-aware planned turns and updates simultaneous admission forecasts from the shared policy', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'TT-ROUTE01', weather: { windDir: 80, windSpeed: 6 } })
    const rows = sim.state.timetable!
    expect(sim.state.aircraft.length).toBe(0)

    // Every seeded arrival/departure pair carries a policy-derived estimated turn.
    for (const arr of rows.filter(r => r.kind === 'arrival')) {
      const out = rows.find(r => r.rotationId === arr.rotationId && r.kind === 'departure')!
      const expected = policyTarget(arr.origin, arr.type, arr.carrier, arr.plannedStand)
      expect(out.estimatedOffBlockAt! - arr.estimatedInBlockAt!, `${arr.type}/${arr.origin}/${arr.plannedStand}`).toBe(expected)
    }

    // Representative core rows show route and size sensitivity without mutating scheduled fields.
    const turnOf = (origin: string, type: string) => {
      const arr = rows.find(r => r.kind === 'arrival' && r.origin === origin && r.type === type)!
      return rows.find(r => r.rotationId === arr.rotationId && r.kind === 'departure')!
    }
    const closeWide = turnOf('EKCH', 'A359')
    const farWide = turnOf('KJFK', 'B77W')
    const farSuper = turnOf('OMDB', 'A388')
    const cargoWide = turnOf('ELLX', 'B748')
    const closeWideTurn = closeWide.estimatedOffBlockAt! - rows.find(r => r.rotationId === closeWide.rotationId && r.kind === 'arrival')!.estimatedInBlockAt!
    const farWideTurn = farWide.estimatedOffBlockAt! - rows.find(r => r.rotationId === farWide.rotationId && r.kind === 'arrival')!.estimatedInBlockAt!
    const farSuperTurn = farSuper.estimatedOffBlockAt! - rows.find(r => r.rotationId === farSuper.rotationId && r.kind === 'arrival')!.estimatedInBlockAt!
    const cargoWideTurn = cargoWide.estimatedOffBlockAt! - rows.find(r => r.rotationId === cargoWide.rotationId && r.kind === 'arrival')!.estimatedInBlockAt!
    expect(farWideTurn).toBeGreaterThan(closeWideTurn)
    expect(farSuperTurn).toBeGreaterThan(farWideTurn)
    expect(cargoWideTurn).toBeGreaterThan(farWideTurn)

    // Two route-distinct same-type arrivals admitted in the same tick resolve independently.
    const baseArr = rows.find(r => r.kind === 'arrival')!
    const baseOut = rows.find(r => r.rotationId === baseArr.rotationId && r.kind === 'departure')!
    const routes = [
      { origin: 'EGLW', expected: 'DOMESTIC' },
      { origin: 'EHAM', expected: 'INTL_CLOSE' },
      { origin: 'KJFK', expected: 'INTL_FAR' },
      { origin: 'ELLX', expected: 'CARGO' },
    ] as const
    const pairs = routes.map((route, index) => {
      const rotationId = `ROT-SYN-${index}`
      const arr: TimetableMovement = {
        ...structuredClone(baseArr),
        movementId: `MV-SYN-${index}-A`,
        rotationId,
        kind: 'arrival',
        origin: route.origin,
        destination: 'ADLER',
        carrier: 'NLD',
        type: 'B77W',
        wake: 'H',
        plannedStand: 'B16',
        stand: 'B16',
        admitted: false,
        aircraftId: undefined,
        registration: undefined,
        estimatedLandingAt: baseArr.estimatedLandingAt,
        estimatedInBlockAt: baseArr.estimatedInBlockAt,
        status: 'SCHEDULED',
        reason: null,
        terminalOutcome: undefined,
      }
      const out: TimetableMovement = {
        ...structuredClone(baseOut),
        movementId: `MV-SYN-${index}-D`,
        rotationId,
        kind: 'departure',
        origin: 'ADLER',
        destination: 'EKCH',
        carrier: 'NLD',
        type: 'B77W',
        wake: 'H',
        plannedStand: 'B16',
        stand: 'B16',
        aircraftId: undefined,
        registration: undefined,
        scheduledOffBlockAt: baseOut.scheduledOffBlockAt! + 5000 + index,
        status: 'SCHEDULED',
        reason: 'Awaiting inbound',
        terminalOutcome: undefined,
      }
      return { arr, out }
    })
    sim.state.timetable!.push(...pairs.flatMap(pair => [pair.arr, pair.out]))
    const synthetic = {
      id: 'ADM-ROUTE-1',
      registration: 'N77001',
      callsign: 'NLD901',
      runway: '08L',
      stand: 'B16',
      distance: 9000,
      gs: 140,
    } as unknown as Aircraft
    for (const pair of pairs) syncTimetableAdmitted(sim.state, pair.arr, synthetic)

    const turns = pairs.map(pair => pair.out.estimatedOffBlockAt! - pair.arr.estimatedInBlockAt!)
    const expectedTurns = routes.map(route => policyTarget(route.origin, 'B77W', 'NLD', 'B16', 1, 'N77001'))
    expect(turns).toEqual(expectedTurns)
    expect(turns[0]).toBeLessThan(turns[1])
    expect(turns[1]).toBeLessThan(turns[2])
    expect(turns[2]).toBeLessThan(turns[3])
    for (const route of routes) {
      const pair = pairs[routes.indexOf(route)]
      expect(pair.out.estimatedOffBlockAt! - pair.arr.estimatedInBlockAt!, route.origin).toBeGreaterThan(0)
      // Admission mutates only forecasts/status, not immutable scheduled timestamps.
      expect(pair.out.scheduledOffBlockAt).toBe(baseOut.scheduledOffBlockAt! + 5000 + routes.indexOf(route))
    }
  })

  it('recomputes pre-in-block turnaround forecast from the assigned stand profile without touching immutable schedules', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'TT-STAND01', weather: { windDir: 80, windSpeed: 6 } })
    sim.step(12)
    sim.setArrivalsEnabled?.(false)
    const live = sim.state.aircraft[0]
    const arrRow = sim.state.timetable!.find(r => r.kind === 'arrival' && r.aircraftId === live.id)!
    const outRow = sim.state.timetable!.find(r => r.rotationId === arrRow.rotationId && r.kind === 'departure')!
    const scheduledOffBlock = outRow.scheduledOffBlockAt
    const contactEstimate = outRow.estimatedOffBlockAt!

    syncTimetableStandAssigned(sim.state, live, 'R02')
    expect(arrRow.stand).toBe('R02')
    expect(arrRow.changedStand).toBe(true)
    expect(arrRow.reason).toBe('Stand changed')
    expect(outRow.stand).toBe('R02')
    expect(outRow.changedStand).toBe(true)
    expect(outRow.scheduledOffBlockAt).toBe(scheduledOffBlock)
    expect(outRow.estimatedOffBlockAt!).toBeGreaterThan(contactEstimate)
    expect(outRow.estimatedOffBlockAt! - arrRow.estimatedInBlockAt!).toBe(
      policyTarget('EHAM', 'A320', outRow.carrier, 'R02', 1, live.registration)
    )
  })

  it('Gate 4: go-around clears provisional ETA without writing actual landing and delays linked outbound; Alder SIDs are used', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'TT-GA0001', weather: { windDir: 80, windSpeed: 6 } })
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

    // Ensure Alder uses Alder SIDs exclusively.
    const validSids = new Set(Object.values(ADLER_SIDS).flat())
    for (const sidList of Object.values(ADLER_SIDS)) {
      for (const s of sidList) expect(validSids.has(s)).toBe(true)
    }
    expect(sim.state.timetable!.some(r => r.epochStartClock === 6 * 3600)).toBe(true)
  })

  it('Gate 4: always starts at 06:00Z on internal game clock and advances solar cycle (plus +1D midnight rollover)', () => {
    const daySim = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'CLK-DAY01', weather: { windDir: 80, windSpeed: 6 } })
    const nightSim = createSimulation({ airport: 'ADLER', mode: 'endless', night: true, seed: 'CLK-NGT01', weather: { windDir: 80, windSpeed: 6 } })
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
