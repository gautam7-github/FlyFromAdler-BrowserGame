// Match Event Report — deterministic O(n) flow & congestion sampler.
// Pure over SimState: DOM-free, zero randomness, zero allocations beyond one sample.
import type { SimState } from '../types'
import { computeCongestion, type CongestionResult } from './congestion'
import { ensureReport, recordFlowSample } from './score-ledger'
import type { BottleneckKind, FlowSample } from './types'

export interface SampleFlowOutput {
  sample: FlowSample
  congestion: CongestionResult
}

const TAXI_PHASES = new Set(['TAXI_IN', 'TAXI_OUT', 'VACATING', 'HOLD_AFTER_VACATE', 'HOLD_POSITION', 'CROSSING_RWY'])
const FINAL_PHASES = new Set(['APPROACH', 'FINAL', 'FLARE'])
const DEP_WAIT_PHASES = new Set(['HOLD_SHORT', 'READY_TO_TAXI', 'PUSHING_BACK'])
const RWY_ACTIVE_PHASES = new Set(['LINE_UP', 'TAKEOFF_ROLL', 'ROLLOUT', 'RTO', 'CROSSING_RWY'])

/** Compute one flow sample and bottleneck attribution directly from `SimState`. */
export function sampleFlow(state: SimState, capacityAim = 50, tick?: number): SampleFlowOutput {
  let arrivalsQueueDepth = 0
  if (state.arrivalQueues) {
    for (const key in state.arrivalQueues) arrivalsQueueDepth += state.arrivalQueues[key].length
  }

  let departuresWaiting = 0
  let holdShortCount = 0
  let taxiingCount = 0
  let finalCount = 0
  const occupiedRwyIds = new Set<string>()
  const occupiedStandIds = new Set<string>()

  for (let i = 0; i < state.aircraft.length; i++) {
    const a = state.aircraft[i]
    if (a.state === 'HANDED_OFF') continue
    if (DEP_WAIT_PHASES.has(a.state) && a.kind === 'departure') departuresWaiting += 1
    if (a.state === 'HOLD_SHORT') holdShortCount += 1
    if (TAXI_PHASES.has(a.state)) taxiingCount += 1
    if (FINAL_PHASES.has(a.state)) finalCount += 1
    if (RWY_ACTIVE_PHASES.has(a.state)) {
      const rid = a.state === 'CROSSING_RWY' ? a.crossRunway : a.runway
      if (rid) occupiedRwyIds.add(rid)
    }
    if (a.stand && (a.state === 'PARKED_AT_STAND' || a.state === 'PUSHING_BACK')) {
      occupiedStandIds.add(a.stand)
    }
  }

  let openRunways = 0
  let occupiedRunways = 0
  let maxCrosswind = 0
  for (let i = 0; i < state.runways.length; i++) {
    const r = state.runways[i]
    if (r.active === 'CLOSED') continue
    openRunways += 1
    if (r.status === 'OCCUPIED' || r.status === 'LUAW' || occupiedRwyIds.has(r.id) || occupiedRwyIds.has(r.reciprocal)) {
      occupiedRunways += 1
    }
    const xw = Math.abs(r.crosswind || 0)
    if (xw > maxCrosswind) maxCrosswind = xw
  }

  let totalStands = 0
  let occupiedStands = occupiedStandIds.size
  if (state.gates?.gates) {
    const keys = Object.keys(state.gates.gates)
    totalStands = keys.length
    if (occupiedStands === 0) {
      for (let i = 0; i < keys.length; i++) {
        const g = state.gates.gates[keys[i]]
        if (g.status === 'OCCUPIED' || g.status === 'TURNAROUND' || g.status === 'READY' || g.status === 'PUSHBACK') {
          occupiedStands += 1
        }
      }
    }
  }
  if (totalStands < occupiedStands) totalStands = occupiedStands

  const lvp = Boolean(
    typeof (state.weather as { lvp?: boolean }).lvp === 'boolean'
      ? (state.weather as { lvp?: boolean }).lvp
      : state.weather.visibility < 550 || state.weather.ceiling < 200,
  )
  const congestion = computeCongestion({
    openRunways,
    occupiedRunways,
    arrivalsQueueDepth,
    finalCount,
    departuresWaiting,
    holdShortCount,
    taxiingCount,
    occupiedStands,
    totalStands,
    movementsPerHour: state.stats.rate,
    capacityAim,
    avgDelayS: state.stats.avgDelay,
    lvp,
    crosswindKt: maxCrosswind,
  })

  const sample: FlowSample = {
    at: tick ?? Math.round(state.time * 60),
    simTime: state.time,
    congestionIndex: congestion.congestionIndex,
    movementsPerHour: state.stats.rate,
    arrivalsQueueDepth,
    departuresWaiting,
    holdShortCount,
    taxiingCount,
    finalCount,
    occupiedRunways,
    occupiedStands,
    totalStands,
    avgDelayS: state.stats.avgDelay,
    lvp,
    bottleneck: congestion.bottleneck,
  }

  return { sample, congestion }
}

/** Sample flow and append to `state.stats.report`, updating `bottleneckCounts`. */
export function recordFlowTick(state: SimState, capacityAim = 50, tick?: number): BottleneckKind {
  const report = ensureReport(state.stats)
  const { sample, congestion } = sampleFlow(state, capacityAim, tick)
  recordFlowSample(report, sample)
  report.bottleneckCounts[congestion.bottleneck] += 1
  return congestion.bottleneck
}
