import type {
  Action,
  Aircraft,
  Authority,
  GraphEdge,
  GraphNode,
  Options,
  Phase,
  Point,
  Radio,
  ReplayFrame,
  Result,
  RoutePreview,
  Runway,
  SimState,
  Wake,
  Weather,
} from '../types'
import { wakeDistance } from '../flight/physics'
import { graphIndex } from '../surface/rails'
import { wakeHold, type WakeEvent } from '../flight/safety'
import type { OpsFlight } from '../ops/operations'
import type { Course } from '../ops/planning'
import type { AirportDataset, AirportModule, PhraseologyProfile } from '../airports'
import type { BrainEventBus } from '../brain/event-bus'
import type { createPlaneBrainRegistry } from '../brain/plane-brain'
import type { BrainRealismEnforcer } from '../brain/realism-enforcer'
import type { BrainPhysicsWorld } from '../brain/physics-world'

export const DT = 1 / 60
export const arrivalGate = 12.5 * 1852
export const firstArrivalAt = 8

export const asWake = (a: Aircraft) => (a.type === 'B752' ? 'H' : a.wake)
export const heavy = (w: Wake) => w === 'H' || w === 'J'
export const inbound = (a: Aircraft) =>
  a.state === 'APPROACH' || a.state === 'FINAL' || a.state === 'FLARE'
export const occupying = (a: Aircraft) =>
  a.state === 'LINE_UP' ||
  a.state === 'TAKEOFF_ROLL' ||
  a.state === 'RTO' ||
  a.state === 'ROLLOUT' ||
  a.state === 'VACATING' ||
  a.state === 'CROSSING_RWY' ||
  (a.state === 'FLARE' && a.distance <= 0)
export const crossing = (a: Aircraft) => a.state === 'HOLD_SHORT' && !!a.crossRunway
export const pretty = (id: string) =>
  id.replace(/^0/, '').replace(/L$/, ' Left').replace(/R$/, ' Right')
export const mask = (s: string) =>
  s.toUpperCase().replace(/[^A-Z0-9]/g, '').padEnd(8, '0').slice(0, 8)

export const phrase: Record<Action, string> = {
  assign: 'assign runway',
  pushback: 'pushback approved',
  taxi: 'taxi',
  hold: 'hold position',
  land: 'cleared to land',
  lineup: 'line up and wait',
  takeoff: 'cleared for takeoff',
  immediate: 'cleared for immediate takeoff',
  cross: 'cross runway',
  goaround: 'go around',
  abort: 'stop immediately',
  expedite: 'expedite vacate',
  handoff: 'contact ground',
  speed: 'maintain 160 knots until 4 DME',
  altitude: 'maintain altitude',
  landafter: 'land after preceding aircraft',
  extend: 'extend approach',
  heading: 'turn heading',
  minimum: 'reduce to minimum approach speed',
  intersection: 'use intersection',
  sayagain: 'say again',
  correct: 'negative, I say again',
  conditionalLineup: 'line up and wait',
  conditionalCross: 'cross',
  lahso: 'cleared to land and hold short',
  visual: 'maintain visual separation',
  traffic: 'report traffic in sight',
  release: 'request departure release',
  reverse: 'hold position, reverse tow approved with tug and escort',
}

export type RailPlan = {
  progressive?: boolean
  destination: string
  nodeId: string
  runway: string
  via: string[]
  limit: string
  edges: string[]
  start: number
}

export type Flight = OpsFlight & {
  fms?: Course
  assigned?: boolean
  amendment?: string
  route: string[]
  reservedStand: string
  reservedHold: string
  routeDestination: string
  returning: boolean
  parkedArrival: boolean
  pendingRoute?: RailPlan
  turnUntil: number
  metered?: number
  incursionReported?: boolean
  missedLevel?: number
  blastSince?: number
  lineupReadyAt?: number
  nextHandoffCall?: number
  escortLead?: number
  travel: number
  offset: number
  ready: boolean
  argument?: string | number
  nextDelay: number
  warned: boolean
  late: boolean
  entered: number
  rolled: number
  rotate: number
  attempts: number
  seq: number
  rejoin: number
  offsetTime: number
  moveAt: number
  trackTarget: number
  gaLeg?: 'initial' | 'crosswind' | 'downwind' | 'return' | 'manual'
  exitAlong: number
  towWaitAt?: number
  plannedExit: boolean
  requestedExit?: string
  exitIntentReported?: string
  clearedAfter: boolean
  minFuel: boolean
  speedOverride: number
  waitUntil: number
}

export type State = Omit<SimState, 'aircraft'> & {
  aircraft: Flight[]
  ticks: number
  rng: number
  serial: number
  issuedIds: Set<string>
  arrivals: number
  departures: number
  nextArrival: number
  inboundDemand?: [string, string]
  radioSerial: number
  calls: Radio[]
  pendingMargin: boolean
  wakes: WakeEvent[]
  reverse: boolean
  maintenance: boolean
  startClock: number
  lastPairs: Record<string, number>
  baseWind: number
  baseDir: number
  rvrOverride?: number[]
  publishedWeather?: Weather
  atisAt?: number
  targetDir: number
  targetWind: number
  targetCeiling: number
  targetVisibility: number
  targetPressure: number
  nextWeather: number
  front: boolean
  gradeCap: boolean
  standBuffers?: Record<string, number>
  transcript: Radio[]
  stormAt: number
  stateChange: number
  lastLanding: number
  normalRate: number
}

export type Snap = { state: State; count: number; frames: ReplayFrame[]; at: number }
export type APIOptions = { benchmark?: boolean }

export const ok = (message: string): Result => ({ ok: true, message })
export const fail = (message: string): Result => ({ ok: false, message })
export const apair = (a: Aircraft, b: Aircraft) => a.id + '-' + b.id
export const lastWake = (s: State, r: Runway, a: Flight) =>
  wakeHold(s.wakes, s.runways, r, asWake(a), a.offset, s.time)

export type SurfaceIndex = ReturnType<typeof graphIndex>

export interface CommsEngine {
  emit(row: Radio): void
  log(from: string, text: string, level?: Radio['level'], peer?: boolean): void
  interphone(a: Flight, text: string): void
  cockpit(a: Flight): { ok: boolean; reason?: string }
  pilotAwareness(): void
  tickRadio(): void
}

export interface WeatherEngine {
  run(id: string): Runway
  runIfAssigned(id: string): Runway | undefined
  runwayChoices(id: string): string[]
  refreshWeather(change?: boolean): void
  evolve(): void
  configureWeather(p: Partial<Weather>): Result
  changeConfiguration(): Result
  setRunwayMode(runwayId: string, mode: Runway['active']): Result
  setRunwayDirection(runwayId: string, targetId: string): Result
}

export interface AirportOpsEngine {
  stage(a: Flight, value: Aircraft['rampStage'], duration?: number): void
  mechanical(a: Flight, value: Aircraft['mechanical'], duration?: number): void
  nextTurn(a: Flight): void
  bankReady(): number
  startTurn(a: Flight, preflight?: boolean): void
  tickRamp(a: Flight): void
  markReleasedStand(id: string): void
  standFree(id: string, own: Flight): boolean
  setupStand(a: Flight, r: Runway): boolean
}

export interface SurfaceEngine {
  resetAuthority(a: Flight, preserveFillet?: boolean): void
  atNode(a: Flight, node: GraphNode, heading?: number): void
  onRunway(a: Flight, r: Runway, progress: number): void
  releaseToAir(a: Flight): void
  pushEdge(a: Flight): GraphEdge | undefined
  entryEdge(a: Flight): GraphEdge | undefined
  crossingEdge(a: Flight): GraphEdge | undefined
  protectedRail(a: Flight, edge: GraphEdge): string[]
  protectedIls(r: Runway, a: Flight): boolean
  arrivalExit(a: Flight, r: Runway, station: number, fast?: boolean, name?: string, preferLast?: boolean): ReturnType<typeof import('../surface/exit-availability').availableExit>
  canUseExit(a: Flight, r: Runway, name: string): boolean
  exitEdge(r: Runway, id: string): GraphEdge | undefined
  flightPath(id: string): Point[]
  assignment(a: Flight, argument: string): { phrase: string; reason: string; kind: string; points: Point[] }
  previewAssignment(id: string, runway: string): { phrase: string; reason: string; kind: string; points: Point[] } | null
  assignRunway(a: Flight, argument: string): void
  plan(a: Flight, arg?: string, startAt?: string, previous?: string): RailPlan | null
  previewRoute(id: string, arg?: string): RoutePreview | null
  beginRail(a: Flight, edges: string[], authority: Exclude<Authority, null>, phase: Phase, start?: number): void
  issueTaxi(a: Flight, p: RailPlan): void
  refreshGrid(): void
  neighbours(a: Flight): Flight[]
  railStep(a: Flight): void
  reverseVeto(a: Flight, distM?: number): string
  requestReverseTow(a: Flight, distM?: number): Result
  cancelReverseTow(a: Flight): void
  reverseTowStep(a: Flight): void
  setFollowMe(id: string, enabled: boolean): Result
}

export interface ArrivalsEngine {
  setupFinal(a: Flight, r: Runway, d: number): void
  setupArrivalFix(a: Flight): void
  openForArrival(distance: number, incoming?: Flight, admittedWake?: Wake): boolean
  goAround(a: Flight, why: string): void
  approach(a: Flight, r?: Runway): void
  rollout(a: Flight, r: Runway, t: number): void
  tickFeed(): void
  setArrivalsEnabled(enabled: boolean): Result
}

export interface DeparturesEngine {
  sid(a: Flight): string
  assignDeparture(a: Flight, r: Runway): void
  departureFlow(a: Flight): string
  validTakeoffDistance(a: Flight, r: Runway, offset?: number, margin?: number): boolean
  startRoll(a: Flight): void
  align(a: Flight, r: Runway, t: number): void
  takeoff(a: Flight, r: Runway): void
  climb(a: Flight, r: Runway, t: number): void
}

export interface SafetyEngine {
  alert(text: string, seconds?: number): void
  penalty(a: Flight, text: string, cost: number, loss: number, cap?: boolean): void
  status(): void
  queueHead(a: Flight): boolean
  physical(r: Runway, id: string): boolean
  blocking(r: Runway, a: Flight, includeClimb?: boolean): Flight | undefined
  intersect(r: Runway, b: Flight): boolean
  nearCrossing(a: Flight, r: Runway): boolean
  reservedForDeparture(b: Flight, r: Runway): boolean
  landAfter(a: Flight, r: Runway): boolean
  conditionalTarget(a: Flight, kind: 'lineup' | 'cross'): Aircraft['conditional']
  tickConditional(a: Flight): void
  lahsoPoint(a: Flight, r: Runway): number | undefined
  visualPair(a: Flight, b: Flight): boolean
  visualTarget(a: Flight): Flight | undefined
  meter(): void
  safety(): void
  score(): void
}

export interface SessionEngine {
  rand(): number
  choice<T>(all: T[]): T
  setPhase(a: Flight, phase: Phase): void
  place(a: Flight, r: Runway, t: number, d?: number): void
  fleet(): [string, string]
  selectRunway(a: Flight): Runway
  spawn(arr: boolean, initialDistance?: number, forced?: [string, string]): Flight
  schedule(arr: boolean): number
  actions(id: string): Action[]
  veto(a: Flight, act: Action, arg?: number | string): string
  cancel(id: string): Result
  command(id: string, act: Action, arg?: string | number): Result
  execute(a: Flight): void
  handoff(a: Flight): void
  movement(a: Flight): void
  record(apply: () => Result): Result
  tick(): void
  step(seconds: number): void
  recover(): boolean
  rewind(): boolean
  exportSave(): import('../types').SavedSession
  loadSave(saved: import('../types').SavedSession): boolean
  exportTelemetry(): unknown
  initScenario(): void
}

export interface GseEngine {
  preAssignStand(a: Flight): string
  dispatchTug(a: Flight): boolean
  dispatchRole?(a: Flight, standId: string, role: string): boolean
  tugReady(flightId: string): boolean
  releaseTug(flightId: string): void
  tick(): void
  reset(): void
}

export interface LandsideEngine {
  tick(): void
}

export interface GateEngineFacade {
  readonly allocation: {
    standFree(id: string, own?: Flight): boolean
    markReleasedStand(id: string): void
    setupStand(a: Flight, r: Runway): boolean
    preAssignStand(a: Flight): string
  }
  readonly jetbridges: {
    syncStand(standId: string, aircraft?: Flight): void
    tick(): void
  }
  readonly turnaround: {
    stage(a: Flight, value: Aircraft['rampStage'], duration?: number): void
    mechanical(a: Flight, value: Aircraft['mechanical'], duration?: number): void
    nextTurn(a: Flight): void
    bankReady(): number
    startTurn(a: Flight, preflight?: boolean): void
    tickRamp(a: Flight): void
  }
  initGates(): void
  tick(): void
}

export interface EngineRegistry {
  comms: CommsEngine
  weather: WeatherEngine
  airportOps: AirportOpsEngine
  gate: GateEngineFacade
  surface: SurfaceEngine
  arrivals: ArrivalsEngine
  departures: DeparturesEngine
  safety: SafetyEngine
  session: SessionEngine
  gse: GseEngine
  landside: LandsideEngine
}

export interface ProcedureProfile {
  readonly id: PhraseologyProfile
  readonly allowConditionalClearances: boolean
  readonly allowIntersectionDep: boolean
  readonly allowLahso: boolean
  readonly allowVisualParallel: boolean
  readonly missedAltFt: number
  readonly holdFloorFt: number
  readonly climbTurnS: number
  readonly aimMovementsPerHr: number
  readonly aimImcMovementsPerHr: number
  readonly peakSingleGateNm: number
  readonly vmcMinVisM: number
  readonly vmcMinCeilFt: number
  readonly metricWordWind: boolean
  readonly rwyBeforeAction: boolean
}

export function buildProcedureProfile(phraseology: PhraseologyProfile): ProcedureProfile {
  if (phraseology === 'FAA') {
    return {
      id: 'FAA',
      allowConditionalClearances: false,
      allowIntersectionDep: false,
      allowLahso: true,
      allowVisualParallel: true,
      missedAltFt: 4000,
      holdFloorFt: 3500,
      climbTurnS: 17,
      aimMovementsPerHr: 80,
      aimImcMovementsPerHr: 55,
      peakSingleGateNm: 8.4,
      vmcMinVisM: 8046,
      vmcMinCeilFt: 3500,
      metricWordWind: false,
      rwyBeforeAction: true,
    }
  }
  return {
    id: phraseology,
    allowConditionalClearances: true,
    allowIntersectionDep: true,
    allowLahso: false,
    allowVisualParallel: false,
    missedAltFt: 3000,
    holdFloorFt: 3000,
    climbTurnS: 65,
    aimMovementsPerHr: 50,
    aimImcMovementsPerHr: 50,
    peakSingleGateNm: 8.8,
    vmcMinVisM: 5000,
    vmcMinCeilFt: 1500,
    metricWordWind: true,
    rwyBeforeAction: false,
  }
}

export interface EngineContext {
  s: State
  readonly o: Options
  readonly peak: boolean
  readonly procedures: ProcedureProfile
  readonly airport: AirportModule
  readonly data: AirportDataset
  readonly elev: number
  readonly bench: boolean
  readonly fixture: boolean
  readonly rewindable: boolean
  readonly surface: SurfaceIndex
  readonly knownTaxiways: Set<string>
  readonly snapshots: Snap[]
  readonly frames: ReplayFrame[]
  readonly telemetry: unknown[]
  readonly journal: { tick: number; apply: () => Result }[]
  readonly bus: BrainEventBus
  planeBrains?: ReturnType<typeof createPlaneBrainRegistry>
  realism?: BrainRealismEnforcer
  physics?: BrainPhysicsWorld
  accumulator: number
  engines: EngineRegistry
}

export { wakeDistance }
