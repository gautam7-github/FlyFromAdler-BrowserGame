// Match Event Report — deterministic score ledger & decision log.
// Pure data in / pure data out: DOM-free, no randomness, no clock reads.
// All retained records are plain objects so the report stays structuredClone-safe.
import type { Action, Stats, Wake } from '../types'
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
  type MatchReportCapKey,
  type ScoreEvent,
  type ScoreReason,
} from './types'

export interface ScoreEventInput {
  at: number
  simTime: number
  callsign?: string
  flightId?: string
  reason: ScoreReason
  label: string
  delta: number
  safetyDelta?: number
  decisionId?: string
}

export interface DecisionInput {
  at: number
  simTime: number
  callsign: string
  flightId?: string
  action: Action
  argument?: string | number
  outcome: DecisionOutcome
  resultMessage?: string
  scoreDelta?: number
}

export interface FlightLineInput {
  flightId: string
  callsign: string
  type: string
  wake: Wake
  kind: 'arrival' | 'departure'
  spawnedAt: number
  scoreDelta?: number
  gainTotal?: number
  lossTotal?: number
  movements?: number
  penalties?: number
  delayS?: number
  rotS?: number
  decisionCount?: number
  status?: FlightReportStatus
}

export interface FlightClosePatch {
  status: FlightReportStatus
  /** Simulation seconds when the line closed; defaults to keeping existing value. */
  closedAt?: number | null
  scoreDelta?: number
  gainTotal?: number
  lossTotal?: number
  movements?: number
  penalties?: number
  delayS?: number
  rotS?: number
  decisionCount?: number
}

export function emptyBottleneckCounts(): Record<BottleneckKind, number> {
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

/** Fresh, empty report. Safe to structuredClone and JSON round-trip. */
export function createMatchReport(): MatchReport {
  return {
    version: MATCH_REPORT_VERSION,
    events: [],
    decisions: [],
    flights: [],
    flow: [],
    bottleneckCounts: emptyBottleneckCounts(),
    totals: {
      score: 0,
      gainTotal: 0,
      lossTotal: 0,
      safetyDelta: 0,
      eventCount: 0,
      decisionCount: 0,
      flightCount: 0,
      movementCount: 0,
      penaltyCount: 0,
    },
  }
}

function trimToCap<T>(items: T[], cap: number): void {
  if (items.length > cap) items.splice(0, items.length - cap)
}

/** Deterministic id derived from tick + per-tick occurrence index (no randomness). */
function nextId(prefix: 'evt' | 'dec', at: number, existing: ReadonlyArray<{ id: string; at: number }>): string {
  let seq = 0
  for (const item of existing) {
    if (item.at === at) seq += 1
  }
  const id = `${prefix}-${at}-${seq}`
  // Guarantee uniqueness even if the oldest same-tick record was trimmed in between.
  if (existing.some(i => i.id === id)) {
    let bump = seq + 1
    while (existing.some(i => i.id === `${prefix}-${at}-${bump}`)) bump += 1
    return `${prefix}-${at}-${bump}`
  }
  return id
}

/** Record a signed score delta as a ScoreEvent and update run totals. */
export function recordScore(report: MatchReport, input: ScoreEventInput): ScoreEvent {
  const event: ScoreEvent = {
    id: nextId('evt', input.at, report.events),
    at: input.at,
    simTime: input.simTime,
    reason: input.reason,
    label: input.label,
    delta: input.delta,
  }
  if (input.callsign !== undefined) event.callsign = input.callsign
  if (input.flightId !== undefined) event.flightId = input.flightId
  if (input.safetyDelta !== undefined) event.safetyDelta = input.safetyDelta
  if (input.decisionId !== undefined) event.decisionId = input.decisionId

  report.events.push(event)
  trimToCap(report.events, MATCH_REPORT_CAPS.events)

  const totals = report.totals
  totals.score += event.delta
  if (event.delta >= 0) totals.gainTotal += event.delta
  else {
    totals.lossTotal += -event.delta
    totals.penaltyCount += 1
  }
  if (event.safetyDelta !== undefined) totals.safetyDelta += event.safetyDelta
  totals.eventCount += 1
  return event
}

/** Record a controller decision (accepted / rejected / pending / auto). */
export function recordDecision(report: MatchReport, input: DecisionInput): DecisionRecord {
  const record: DecisionRecord = {
    id: nextId('dec', input.at, report.decisions),
    at: input.at,
    simTime: input.simTime,
    callsign: input.callsign,
    action: input.action,
    outcome: input.outcome,
  }
  if (input.flightId !== undefined) record.flightId = input.flightId
  if (input.argument !== undefined) record.argument = input.argument
  if (input.resultMessage !== undefined) record.resultMessage = input.resultMessage
  if (input.scoreDelta !== undefined) record.scoreDelta = input.scoreDelta

  report.decisions.push(record)
  trimToCap(report.decisions, MATCH_REPORT_CAPS.decisions)
  report.totals.decisionCount += 1
  return record
}

function createFlightLine(input: FlightLineInput): FlightScoreLine {
  return {
    flightId: input.flightId,
    callsign: input.callsign,
    type: input.type,
    wake: input.wake,
    kind: input.kind,
    spawnedAt: input.spawnedAt,
    closedAt: null,
    status: input.status ?? 'active',
    scoreDelta: input.scoreDelta ?? 0,
    gainTotal: input.gainTotal ?? 0,
    lossTotal: input.lossTotal ?? 0,
    movements: input.movements ?? 0,
    penalties: input.penalties ?? 0,
    delayS: input.delayS ?? 0,
    rotS: input.rotS ?? 0,
    decisionCount: input.decisionCount ?? 0,
  }
}

function syncFlightTotals(report: MatchReport): void {
  let movementCount = 0
  for (const line of report.flights) movementCount += line.movements
  report.totals.flightCount = report.flights.length
  report.totals.movementCount = movementCount
}

/** Create or merge a per-flight score line. Never deletes existing lines. */
export function upsertFlight(report: MatchReport, input: FlightLineInput): FlightScoreLine {
  const existing = report.flights.find(line => line.flightId === input.flightId)
  if (existing) {
    existing.callsign = input.callsign
    existing.type = input.type
    existing.wake = input.wake
    existing.kind = input.kind
    if (input.status !== undefined) existing.status = input.status
    if (input.scoreDelta !== undefined) existing.scoreDelta = input.scoreDelta
    if (input.gainTotal !== undefined) existing.gainTotal = input.gainTotal
    if (input.lossTotal !== undefined) existing.lossTotal = input.lossTotal
    if (input.movements !== undefined) existing.movements = input.movements
    if (input.penalties !== undefined) existing.penalties = input.penalties
    if (input.delayS !== undefined) existing.delayS = input.delayS
    if (input.rotS !== undefined) existing.rotS = input.rotS
    if (input.decisionCount !== undefined) existing.decisionCount = input.decisionCount
    syncFlightTotals(report)
    return existing
  }
  const line = createFlightLine(input)
  report.flights.push(line)
  trimToCap(report.flights, MATCH_REPORT_CAPS.flights)
  syncFlightTotals(report)
  return line
}

/**
 * Close (or update) a flight line. Idempotent: closing an already-closed line
 * with the same status/closedAt makes no duplicate record.
 */
export function closeFlight(report: MatchReport, flightId: string, patch: FlightClosePatch): FlightScoreLine | undefined {
  const line = report.flights.find(f => f.flightId === flightId)
  if (!line) return undefined
  line.status = patch.status
  if (patch.closedAt !== undefined) line.closedAt = patch.closedAt
  if (patch.scoreDelta !== undefined) line.scoreDelta = patch.scoreDelta
  if (patch.gainTotal !== undefined) line.gainTotal = patch.gainTotal
  if (patch.lossTotal !== undefined) line.lossTotal = patch.lossTotal
  if (patch.movements !== undefined) line.movements = patch.movements
  if (patch.penalties !== undefined) line.penalties = patch.penalties
  if (patch.delayS !== undefined) line.delayS = patch.delayS
  if (patch.rotS !== undefined) line.rotS = patch.rotS
  if (patch.decisionCount !== undefined) line.decisionCount = patch.decisionCount
  syncFlightTotals(report)
  return line
}

/** Append a bounded flow sample. */
export function recordFlowSample(report: MatchReport, sample: FlowSample): FlowSample {
  report.flow.push(sample)
  trimToCap(report.flow, MATCH_REPORT_CAPS.flow)
  return sample
}

/**
 * Rewind support: drop every event/decision/flow sample recorded after `tick`
 * and subtract their score/safety contributions from run totals.
 * Flight lines are reconciled by snapshots (they carry sim-second timestamps).
 */
export function truncateTo(report: MatchReport, tick: number): MatchReport {
  const keptEvents: ScoreEvent[] = []
  for (const event of report.events) {
    if (event.at <= tick) keptEvents.push(event)
    else {
      const totals = report.totals
      totals.score -= event.delta
      if (event.delta >= 0) totals.gainTotal -= event.delta
      else {
        totals.lossTotal -= -event.delta
        totals.penaltyCount = Math.max(0, totals.penaltyCount - 1)
      }
      if (event.safetyDelta !== undefined) totals.safetyDelta -= event.safetyDelta
      totals.eventCount = Math.max(0, totals.eventCount - 1)
    }
  }
  report.events = keptEvents

  const keptDecisions: DecisionRecord[] = []
  for (const decision of report.decisions) {
    if (decision.at <= tick) keptDecisions.push(decision)
    else report.totals.decisionCount = Math.max(0, report.totals.decisionCount - 1)
  }
  report.decisions = keptDecisions

  report.flow = report.flow.filter(sample => sample.at <= tick)
  if (report.flow.some(s => s.bottleneck !== undefined)) {
    const counts = emptyBottleneckCounts()
    for (const sample of report.flow) {
      if (sample.bottleneck) counts[sample.bottleneck] += 1
    }
    report.bottleneckCounts = counts
  }
  return report
}

/** Repair derived totals from retained records (useful after deserializing legacy saves). */
export function recomputeTotals(report: MatchReport): MatchReport {
  const totals = report.totals
  let score = 0
  let gainTotal = 0
  let lossTotal = 0
  let safetyDelta = 0
  let penaltyCount = 0
  for (const event of report.events) {
    score += event.delta
    if (event.delta >= 0) gainTotal += event.delta
    else {
      lossTotal += -event.delta
      penaltyCount += 1
    }
    if (event.safetyDelta !== undefined) safetyDelta += event.safetyDelta
  }
  totals.score = score
  totals.gainTotal = gainTotal
  totals.lossTotal = lossTotal
  totals.safetyDelta = safetyDelta
  totals.penaltyCount = penaltyCount
  totals.eventCount = report.events.length
  totals.decisionCount = report.decisions.length
  syncFlightTotals(report)
  return report
}

/** Ensure `stats.report` exists (safe for legacy saves and test fixtures). */
export function ensureReport(stats: Stats): MatchReport {
  if (!stats.report) stats.report = createMatchReport()
  return stats.report
}

/**
 * Stable per-leg identifier for flight score lines.
 * Arrivals that recycle into departures at the gate keep the same `a.id`,
 * so departure legs receive a deterministic `#dep` suffix after turnaround.
 */
export function flightReportId(a: { id: string; kind: 'arrival' | 'departure'; turnaroundEnd?: number }): string {
  return a.kind === 'departure' && a.turnaroundEnd ? `${a.id}#dep` : a.id
}

/** Map live `penalty()` text strings to canonical `ScoreReason` classifications. */
export function classifyPenaltyReason(text: string): ScoreReason {
  const t = text.toLowerCase()
  if (t.includes('runway incursion')) return 'runwayIncursion'
  if (t.includes('collision')) return 'collision'
  if (t.includes('wake violation')) return 'wakeViolation'
  if (t.includes('loss of separation')) return 'lossOfSeparation'
  if (t.includes('diverted on fuel')) return 'fuelDiverted'
  if (t.includes('departure delay')) return 'departureDelay'
  if (t.includes('go-around')) return 'goAround'
  if (t.includes('line-up over')) return 'lineUpExcess'
  if (t.includes('runway excursion')) return 'runwayExcursion'
  if (t.includes('late departure handoff')) return 'lateHandoff'
  return 'other'
}

/** Pure reverse scan for the most recent accepted decision on a flight leg (no closure state). */
export function latestAcceptedDecisionId(report: MatchReport, flightId: string): string | undefined {
  for (let i = report.decisions.length - 1; i >= 0; i--) {
    const d = report.decisions[i]
    if (d.flightId === flightId && d.outcome === 'accepted') return d.id
  }
  return undefined
}

export interface FlightRef {
  id: string
  callsign: string
  type: string
  wake: Wake
  kind: 'arrival' | 'departure'
  spawned: number
  turnaroundEnd?: number
}

/**
 * Atomically record a `ScoreEvent` and update the owning flight leg's running totals.
 * Auto-links the most recent accepted decision for that flight leg when omitted.
 */
export function recordFlightScore(
  report: MatchReport,
  flight: FlightRef,
  input: Omit<ScoreEventInput, 'callsign' | 'flightId'>,
): ScoreEvent {
  const fId = flightReportId(flight)
  const decisionId = input.decisionId ?? latestAcceptedDecisionId(report, fId)
  const event = recordScore(report, {
    ...input,
    callsign: flight.callsign,
    flightId: fId,
    ...(decisionId !== undefined ? { decisionId } : {}),
  })
  let line = report.flights.find(f => f.flightId === fId)
  if (!line) {
    line = upsertFlight(report, {
      flightId: fId,
      callsign: flight.callsign,
      type: flight.type,
      wake: flight.wake,
      kind: flight.kind,
      spawnedAt: flight.turnaroundEnd && flight.kind === 'departure' ? flight.turnaroundEnd : flight.spawned,
      status: 'active',
    })
  }
  line.scoreDelta += event.delta
  if (event.delta >= 0) line.gainTotal += event.delta
  else {
    line.lossTotal += -event.delta
    line.penalties += 1
  }
  return event
}

/** Increment the decision counter on a flight leg (creating the line if needed). */
export function incrementFlightDecision(report: MatchReport, flight: FlightRef): void {
  const fId = flightReportId(flight)
  let line = report.flights.find(f => f.flightId === fId)
  if (!line) {
    line = upsertFlight(report, {
      flightId: fId,
      callsign: flight.callsign,
      type: flight.type,
      wake: flight.wake,
      kind: flight.kind,
      spawnedAt: flight.turnaroundEnd && flight.kind === 'departure' ? flight.turnaroundEnd : flight.spawned,
      status: 'active',
    })
  }
  line.decisionCount += 1
}

/** Validate a deserialized MatchReport object (safe for legacy saves). */
export function isValidMatchReport(raw: unknown): raw is MatchReport {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return false
  const r = raw as Record<string, unknown>
  if (r.version !== MATCH_REPORT_VERSION) return false
  if (!Array.isArray(r.events) || !Array.isArray(r.decisions) || !Array.isArray(r.flights) || !Array.isArray(r.flow)) {
    return false
  }
  if (!r.bottleneckCounts || typeof r.bottleneckCounts !== 'object' || !r.totals || typeof r.totals !== 'object') {
    return false
  }
  return true
}

/** True when every record list is within its retention cap. */
export function isWithinCaps(report: MatchReport): boolean {
  const keys: MatchReportCapKey[] = ['events', 'decisions', 'flights', 'flow']
  for (const key of keys) {
    if ((report[key] as unknown[]).length > MATCH_REPORT_CAPS[key]) return false
  }
  return true
}
