// Match Event Report & Flow Analytics — pure data contracts.
// Deterministic, DOM-free and structuredClone/JSON-safe: plain objects, arrays,
// numbers, strings, booleans and null only (no functions, Maps, Sets or classes).
import type { Action, Wake } from '../types'

/** Human-facing classification for every score delta (positive or negative). */
export type ScoreReason =
  | 'movement'
  | 'priorityMovement'
  | 'rapidExit'
  | 'crossing'
  | 'timelyHandoff'
  | 'lateHandoff'
  | 'departureDelay'
  | 'goAround'
  | 'fuelDiverted'
  | 'lineUpExcess'
  | 'runwayExcursion'
  | 'runwayIncursion'
  | 'collision'
  | 'wakeViolation'
  | 'lossOfSeparation'
  | 'other'

/** Deterministic bottleneck classification per flow sample. */
export type BottleneckKind = 'RUNWAY' | 'STANDS' | 'TAXI' | 'ARRIVAL_STACK' | 'WEATHER_LVP' | 'TURNAROUND' | 'BALANCED'

/** Outcome of a controller action as seen by the decision log. */
export type DecisionOutcome = 'accepted' | 'rejected' | 'pending' | 'auto'

/** Terminal (or active) lifecycle state of a flight score line. */
export type FlightReportStatus = 'arrived' | 'departed' | 'diverted' | 'handedOff' | 'active'

export interface ScoreEvent {
  /** Deterministic id derived from tick + sequence (never random/clock based). */
  id: string
  /** Simulation tick index when the event was recorded. */
  at: number
  /** Simulation clock in seconds when the event was recorded. */
  simTime: number
  callsign?: string
  flightId?: string
  reason: ScoreReason
  /** Human-readable label, e.g. "Movement cleared" or "Collision". */
  label: string
  /** Signed score delta: gains are positive, penalties negative. */
  delta: number
  /** Optional signed safety-score delta correlated with this event. */
  safetyDelta?: number
  /** Optional id of the DecisionRecord that caused this score change. */
  decisionId?: string
}

export interface DecisionRecord {
  id: string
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

export interface FlightScoreLine {
  flightId: string
  callsign: string
  type: string
  wake: Wake
  kind: 'arrival' | 'departure'
  /** Simulation seconds when the airframe spawn / line was opened. */
  spawnedAt: number
  /** Simulation seconds when the line was closed; null while active. */
  closedAt: number | null
  status: FlightReportStatus
  scoreDelta: number
  gainTotal: number
  lossTotal: number
  movements: number
  penalties: number
  delayS: number
  rotS: number
  decisionCount: number
}

export interface FlowSample {
  at: number
  simTime: number
  /** Normalized 0–100 congestion index (see congestion.ts). */
  congestionIndex: number
  movementsPerHour: number
  arrivalsQueueDepth: number
  departuresWaiting: number
  holdShortCount: number
  taxiingCount: number
  finalCount: number
  occupiedRunways: number
  occupiedStands: number
  totalStands: number
  avgDelayS: number
  lvp: boolean
  /** Bottleneck classification recorded with this sample (used to rebuild counts on rewind). */
  bottleneck?: BottleneckKind
}

export interface MatchReportTotals {
  score: number
  gainTotal: number
  lossTotal: number
  safetyDelta: number
  eventCount: number
  decisionCount: number
  flightCount: number
  movementCount: number
  penaltyCount: number
}

export interface MatchReport {
  version: 1
  events: ScoreEvent[]
  decisions: DecisionRecord[]
  flights: FlightScoreLine[]
  flow: FlowSample[]
  /** Run-long count per bottleneck classification (all keys always present). */
  bottleneckCounts: Record<BottleneckKind, number>
  totals: MatchReportTotals
}

export const MATCH_REPORT_VERSION = 1 as const

/** Bounded retention caps shared by the ledger and flow sampler. */
export const MATCH_REPORT_CAPS = {
  events: 600,
  decisions: 400,
  flights: 500,
  flow: 480,
} as const

export type MatchReportCapKey = keyof typeof MATCH_REPORT_CAPS
