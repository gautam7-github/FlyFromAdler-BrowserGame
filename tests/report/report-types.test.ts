import { describe, expect, expectTypeOf, it } from 'vitest'
import type { Action, Stats, Wake } from '../../src/model/types'
import {
  MATCH_REPORT_CAPS,
  MATCH_REPORT_VERSION,
  type BottleneckKind,
  type DecisionOutcome,
  type DecisionRecord,
  type FlightReportStatus,
  type FlightScoreLine,
  type FlowSample,
  type MatchReport,
  type MatchReportTotals,
  type ScoreEvent,
  type ScoreReason,
} from '../../src/model/report/types'

const SCORE_REASONS: ScoreReason[] = [
  'movement',
  'priorityMovement',
  'rapidExit',
  'crossing',
  'timelyHandoff',
  'lateHandoff',
  'departureDelay',
  'goAround',
  'fuelDiverted',
  'lineUpExcess',
  'runwayExcursion',
  'runwayIncursion',
  'collision',
  'wakeViolation',
  'lossOfSeparation',
  'other',
]

const BOTTLENECK_KINDS: BottleneckKind[] = [
  'RUNWAY',
  'STANDS',
  'TAXI',
  'ARRIVAL_STACK',
  'WEATHER_LVP',
  'TURNAROUND',
  'BALANCED',
]

function emptyBottlenecks(): Record<BottleneckKind, number> {
  return {
    RUNWAY: 0,
    STANDS: 0,
    TAXI: 0,
    ARRIVAL_STACK: 0,
    WEATHER_LVP: 0,
    TURNAROUND: 0,
    BALANCED: 0,
  }
}

function emptyTotals(): MatchReportTotals {
  return {
    score: 0,
    gainTotal: 0,
    lossTotal: 0,
    safetyDelta: 0,
    eventCount: 0,
    decisionCount: 0,
    flightCount: 0,
    movementCount: 0,
    penaltyCount: 0,
  }
}

function sampleReport(): MatchReport {
  const event: ScoreEvent = {
    id: 'evt-1',
    at: 120,
    simTime: 60,
    callsign: 'ALR101',
    flightId: 'ALR101',
    reason: 'movement',
    label: 'Movement cleared',
    delta: 100,
    decisionId: 'dec-1',
  }
  const penalty: ScoreEvent = {
    id: 'evt-2',
    at: 240,
    simTime: 120,
    callsign: 'ALR202',
    flightId: 'ALR202',
    reason: 'lossOfSeparation',
    label: 'Loss of separation',
    delta: -300,
    safetyDelta: -10,
  }
  const decision: DecisionRecord = {
    id: 'dec-1',
    at: 120,
    simTime: 60,
    callsign: 'ALR101',
    flightId: 'ALR101',
    action: 'takeoff',
    argument: '28L',
    outcome: 'accepted',
    resultMessage: 'Cleared for takeoff',
    scoreDelta: 100,
  }
  const flight: FlightScoreLine = {
    flightId: 'ALR101',
    callsign: 'ALR101',
    type: 'A320',
    wake: 'M',
    kind: 'departure',
    spawnedAt: 0,
    closedAt: 120,
    status: 'departed',
    scoreDelta: 100,
    gainTotal: 100,
    lossTotal: 0,
    movements: 1,
    penalties: 0,
    delayS: 0,
    rotS: 12.5,
    decisionCount: 1,
  }
  const sample: FlowSample = {
    at: 60,
    simTime: 15,
    congestionIndex: 22.5,
    movementsPerHour: 30,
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
  const bottlenecks = emptyBottlenecks()
  bottlenecks.BALANCED = 1
  const totals: MatchReportTotals = {
    score: -200,
    gainTotal: 100,
    lossTotal: 300,
    safetyDelta: -10,
    eventCount: 2,
    decisionCount: 1,
    flightCount: 1,
    movementCount: 1,
    penaltyCount: 1,
  }
  return {
    version: MATCH_REPORT_VERSION,
    events: [event, penalty],
    decisions: [decision],
    flights: [flight],
    flow: [sample],
    bottleneckCounts: bottlenecks,
    totals,
  }
}

describe('match-report contracts', () => {
  it('exposes the bounded, typed contract surface', () => {
    expectTypeOf<MatchReport['version']>().toEqualTypeOf<1>()
    expectTypeOf<ScoreEvent['reason']>().toEqualTypeOf<ScoreReason>()
    expectTypeOf<ScoreEvent['decisionId']>().toEqualTypeOf<string | undefined>()
    expectTypeOf<DecisionRecord['action']>().toEqualTypeOf<Action>()
    expectTypeOf<DecisionRecord['outcome']>().toEqualTypeOf<DecisionOutcome>()
    expectTypeOf<DecisionRecord['argument']>().toEqualTypeOf<string | number | undefined>()
    expectTypeOf<FlightScoreLine['wake']>().toEqualTypeOf<Wake>()
    expectTypeOf<FlightScoreLine['status']>().toEqualTypeOf<FlightReportStatus>()
    expectTypeOf<FlightScoreLine['closedAt']>().toEqualTypeOf<number | null>()
    expectTypeOf<FlowSample['lvp']>().toEqualTypeOf<boolean>()
    expectTypeOf<MatchReport['bottleneckCounts']>().toEqualTypeOf<Record<BottleneckKind, number>>()
    expectTypeOf<Stats['report']>().toEqualTypeOf<MatchReport | undefined>()

    expect(SCORE_REASONS).toHaveLength(16)
    expect(new Set(SCORE_REASONS).size).toBe(SCORE_REASONS.length)
    expect(BOTTLENECK_KINDS.every(k => k in emptyBottlenecks())).toBe(true)
  })

  it('keeps legacy Stats objects without a report valid', () => {
    const legacy: Stats = {
      score: 0,
      safety: 100,
      movements: 0,
      rate: 0,
      avgRot: 0,
      goArounds: 0,
      avgDelay: 0,
      grade: 'S',
      arrivals: 0,
      departures: 0,
      crossings: 0,
      history: [],
      incidents: [],
      separations: [],
    }
    expect(legacy.report).toBeUndefined()
    const withReport: Stats = { ...legacy, report: sampleReport() }
    expect(withReport.report?.version).toBe(1)
  })

  it('round-trips a full report through structuredClone without sharing references', () => {
    const report = sampleReport()
    const clone = structuredClone(report)
    expect(clone).toEqual(report)
    expect(clone).not.toBe(report)
    expect(clone.events).not.toBe(report.events)
    expect(clone.events[0]).not.toBe(report.events[0])
    expect(clone.decisions[0]).not.toBe(report.decisions[0])
    expect(clone.flights[0]).not.toBe(report.flights[0])
    expect(clone.flow[0]).not.toBe(report.flow[0])
    expect(clone.bottleneckCounts).not.toBe(report.bottleneckCounts)
    expect(clone.totals).not.toBe(report.totals)
    // JSON round-trip stays lossless for persistence.
    expect(JSON.parse(JSON.stringify(report))).toEqual(report)
  })

  it('constructs and clones a ScoreEvent for every ScoreReason', () => {
    for (const [index, reason] of SCORE_REASONS.entries()) {
      const event: ScoreEvent = {
        id: `evt-${index}`,
        at: index,
        simTime: index * 0.5,
        reason,
        label: reason,
        delta: index % 2 === 0 ? 10 : -10,
      }
      expect(structuredClone(event)).toEqual(event)
    }
  })

  it('defines positive, bounded retention caps', () => {
    expect(MATCH_REPORT_VERSION).toBe(1)
    for (const cap of Object.values(MATCH_REPORT_CAPS)) {
      expect(Number.isInteger(cap)).toBe(true)
      expect(cap).toBeGreaterThan(0)
      expect(cap).toBeLessThanOrEqual(1000)
    }
    expect(structuredClone(sampleReport().bottleneckCounts)).toEqual(emptyBottlenecksWithBalanced())
  })
})

function emptyBottlenecksWithBalanced(): Record<BottleneckKind, number> {
  const counts = emptyBottlenecks()
  counts.BALANCED = 1
  return counts
}
