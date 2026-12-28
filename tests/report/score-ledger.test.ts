import { describe, expect, it } from 'vitest'
import {
  closeFlight,
  createMatchReport,
  emptyBottleneckCounts,
  isWithinCaps,
  recomputeTotals,
  recordDecision,
  recordFlowSample,
  recordScore,
  truncateTo,
  upsertFlight,
} from '../../src/model/report/score-ledger'
import { MATCH_REPORT_CAPS, MATCH_REPORT_VERSION, type FlowSample, type MatchReport } from '../../src/model/report/types'

function sample(index: number, at = index): FlowSample {
  return {
    at,
    simTime: at * 0.25,
    congestionIndex: index % 101,
    movementsPerHour: 12,
    arrivalsQueueDepth: 1,
    departuresWaiting: 2,
    holdShortCount: 1,
    taxiingCount: 3,
    finalCount: 1,
    occupiedRunways: 1,
    occupiedStands: 4,
    totalStands: 32,
    avgDelayS: 12,
    lvp: false,
  }
}

describe('score ledger', () => {
  it('creates an empty, versioned, clone-safe report', () => {
    const report = createMatchReport()
    expect(report.version).toBe(MATCH_REPORT_VERSION)
    expect(report.events).toEqual([])
    expect(report.decisions).toEqual([])
    expect(report.flights).toEqual([])
    expect(report.flow).toEqual([])
    expect(report.bottleneckCounts).toEqual(emptyBottleneckCounts())
    expect(report.totals).toEqual({
      score: 0,
      gainTotal: 0,
      lossTotal: 0,
      safetyDelta: 0,
      eventCount: 0,
      decisionCount: 0,
      flightCount: 0,
      movementCount: 0,
      penaltyCount: 0,
    })
    const clone = structuredClone(report)
    expect(clone).toEqual(report)
    expect(clone).not.toBe(report)
    expect(isWithinCaps(report)).toBe(true)
  })

  it('records scores in deterministic order with deterministic ids', () => {
    const report = createMatchReport()
    const a = recordScore(report, { at: 10, simTime: 40, callsign: 'ALR1', flightId: 'ALR1', reason: 'movement', label: 'Movement cleared', delta: 100 })
    const b = recordScore(report, { at: 10, simTime: 40, callsign: 'ALR2', reason: 'lateHandoff', label: 'Late handoff', delta: -25, safetyDelta: -2 })
    const c = recordScore(report, { at: 20, simTime: 80, reason: 'rapidExit', label: 'Rapid exit bonus', delta: 15 })
    expect([a.id, b.id, c.id]).toEqual(['evt-10-0', 'evt-10-1', 'evt-20-0'])
    expect(report.events.map(e => e.id)).toEqual(['evt-10-0', 'evt-10-1', 'evt-20-0'])
    expect(report.totals.score).toBe(90)
    expect(report.totals.gainTotal).toBe(115)
    expect(report.totals.lossTotal).toBe(25)
    expect(report.totals.safetyDelta).toBe(-2)
    expect(report.totals.eventCount).toBe(3)
    expect(report.totals.penaltyCount).toBe(1)
    expect(recomputeTotals(structuredClone(report)).totals).toEqual(report.totals)
  })

  it('records decisions with deterministic ids and bounded totals', () => {
    const report = createMatchReport()
    const d1 = recordDecision(report, { at: 5, simTime: 20, callsign: 'ALR1', action: 'takeoff', argument: '28L', outcome: 'accepted', resultMessage: 'Cleared for takeoff', scoreDelta: 100 })
    const d2 = recordDecision(report, { at: 5, simTime: 20, callsign: 'ALR2', action: 'cross', outcome: 'rejected', resultMessage: 'Vetoed: runway occupied' })
    expect(d1.id).toBe('dec-5-0')
    expect(d2.id).toBe('dec-5-1')
    expect(d1.argument).toBe('28L')
    expect(d2.outcome).toBe('rejected')
    expect(report.totals.decisionCount).toBe(2)
    expect(report.decisions).toHaveLength(2)
  })

  it('upserts and closes flight lines without deleting airframes, idempotently', () => {
    const report = createMatchReport()
    const line = upsertFlight(report, { flightId: 'ALR9', callsign: 'ALR9', type: 'A320', wake: 'M', kind: 'departure', spawnedAt: 30 })
    expect(line.status).toBe('active')
    expect(line.closedAt).toBeNull()
    expect(report.totals.flightCount).toBe(1)

    const updated = upsertFlight(report, { flightId: 'ALR9', callsign: 'ALR9', type: 'A320', wake: 'M', kind: 'departure', spawnedAt: 30, scoreDelta: 100, gainTotal: 100, movements: 1 })
    expect(updated).toBe(line)
    expect(report.flights).toHaveLength(1)
    expect(report.totals.movementCount).toBe(1)

    upsertFlight(report, { flightId: 'ALR10', callsign: 'ALR10', type: 'B738', wake: 'M', kind: 'arrival', spawnedAt: 40 })
    closeFlight(report, 'ALR9', { status: 'departed', closedAt: 120 })
    const firstClose = structuredClone(report.flights[0])
    closeFlight(report, 'ALR9', { status: 'departed', closedAt: 120 })
    expect(report.flights).toHaveLength(2)
    expect(report.flights[0]).toEqual(firstClose)
    expect(closeFlight(report, 'MISSING', { status: 'arrived' })).toBeUndefined()
  })

  it('enforces bounded retention caps, dropping oldest records', () => {
    const report = createMatchReport()
    for (let i = 0; i < MATCH_REPORT_CAPS.events + 25; i++) {
      recordScore(report, { at: i, simTime: i, reason: 'movement', label: 'Movement cleared', delta: 1 })
    }
    expect(report.events.length).toBe(MATCH_REPORT_CAPS.events)
    expect(report.events[0].at).toBe(25)
    expect(report.events[report.events.length - 1].at).toBe(MATCH_REPORT_CAPS.events + 24)
    // Run-long totals survive trimming.
    expect(report.totals.score).toBe(MATCH_REPORT_CAPS.events + 25)
    expect(report.totals.eventCount).toBe(MATCH_REPORT_CAPS.events + 25)

    for (let i = 0; i < MATCH_REPORT_CAPS.decisions + 5; i++) {
      recordDecision(report, { at: i, simTime: i, callsign: 'ALR1', action: 'taxi', outcome: 'accepted' })
    }
    expect(report.decisions.length).toBe(MATCH_REPORT_CAPS.decisions)

    for (let i = 0; i < MATCH_REPORT_CAPS.flow + 12; i++) recordFlowSample(report, sample(i))
    expect(report.flow.length).toBe(MATCH_REPORT_CAPS.flow)

    const flights = Math.min(MATCH_REPORT_CAPS.flights + 7, 520)
    for (let i = 0; i < flights; i++) {
      upsertFlight(report, { flightId: `F${i}`, callsign: `F${i}`, type: 'A320', wake: 'M', kind: 'arrival', spawnedAt: i })
    }
    expect(report.flights.length).toBeLessThanOrEqual(MATCH_REPORT_CAPS.flights)
    expect(isWithinCaps(report)).toBe(true)
  })

  it('truncates events, decisions and flow after a tick and rolls back totals', () => {
    const report = createMatchReport()
    recordScore(report, { at: 10, simTime: 40, reason: 'movement', label: 'Movement cleared', delta: 100 })
    recordScore(report, { at: 20, simTime: 80, reason: 'lateHandoff', label: 'Late handoff', delta: -25, safetyDelta: -3 })
    recordScore(report, { at: 30, simTime: 120, reason: 'rapidExit', label: 'Rapid exit bonus', delta: 15 })
    recordDecision(report, { at: 10, simTime: 40, callsign: 'ALR1', action: 'taxi', outcome: 'accepted' })
    recordDecision(report, { at: 25, simTime: 100, callsign: 'ALR1', action: 'takeoff', outcome: 'accepted' })
    recordFlowSample(report, sample(1, 10))
    recordFlowSample(report, sample(2, 20))
    recordFlowSample(report, sample(3, 30))

    const before = structuredClone(report)
    truncateTo(report, 20)
    expect(report.events.map(e => e.at)).toEqual([10, 20])
    expect(report.decisions.map(d => d.at)).toEqual([10])
    expect(report.flow.map(f => f.at)).toEqual([10, 20])
    expect(report.totals.score).toBe(75)
    expect(report.totals.gainTotal).toBe(100)
    expect(report.totals.lossTotal).toBe(25)
    expect(report.totals.safetyDelta).toBe(-3)
    expect(report.totals.eventCount).toBe(2)
    expect(report.totals.decisionCount).toBe(1)
    expect(report.totals).toEqual(recomputeTotals(structuredClone(report)).totals)

    truncateTo(report, 5)
    expect(report.events).toEqual([])
    expect(report.totals.score).toBe(0)
    expect(report.totals.eventCount).toBe(0)
    // Earlier snapshot is untouched (clone-safety).
    expect(before.events).toHaveLength(3)
    expect(before.totals.score).toBe(90)
  })

  it('replays identically from the same inputs', () => {
    const run = (): MatchReport => {
      const report = createMatchReport()
      const input: Array<['score' | 'decision' | 'flow', number]> = [
        ['score', 1],
        ['decision', 1],
        ['flow', 1],
        ['score', 2],
        ['flow', 2],
        ['decision', 2],
      ]
      for (const [kind, at] of input) {
        if (kind === 'score') recordScore(report, { at, simTime: at, reason: at % 2 === 0 ? 'movement' : 'lateHandoff', label: 'x', delta: at % 2 === 0 ? 100 : -10 })
        else if (kind === 'decision') recordDecision(report, { at, simTime: at, callsign: 'ALR1', action: 'hold', outcome: 'accepted' })
        else recordFlowSample(report, sample(at, at))
      }
      upsertFlight(report, { flightId: 'ALR1', callsign: 'ALR1', type: 'A320', wake: 'M', kind: 'departure', spawnedAt: 0, movements: 1, scoreDelta: 90 })
      closeFlight(report, 'ALR1', { status: 'departed', closedAt: 5 })
      return report
    }
    const a = run()
    const b = run()
    expect(b).toEqual(a)
    expect(JSON.stringify(b)).toBe(JSON.stringify(a))
    expect(structuredClone(a)).toEqual(a)
    expect(a.totals.score).toBe(90)
  })
})
