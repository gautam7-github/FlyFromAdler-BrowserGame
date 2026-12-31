// Pure, DOM-free, deterministic HUD metrics selector for Tier 1/2 displays.
// Reads strictly existing SimState fields; never invents rates or mutates state.
import { getAirport } from '../model/airports'
import { isHeliType } from '../model/airports/shared/aircraft-rules'
import { sampleFlow } from '../model/report/flow-sampler'
import type { BottleneckKind } from '../model/report/types'
import type { Runway, SimState } from '../model/types'

export interface HudMovements {
  total: number
  arrivals: number
  departures: number
  crossings: number
  rateMvh: number
  aimRateMvh: number
  rateDeltaMvh: number | null
  avgRotS: number
  avgDelayS: number
  goArounds: number
}

export interface HudScore {
  net: number
  gainTotal: number
  lossTotal: number
  safetyPct: number
  grade: SimState['stats']['grade']
  lastDelta: number | null
}

export interface HudQueues {
  arrQueued: number
  arrUnassigned: number
  arrFinal: number
  nextInboundInS: number | null
  depWaiting: number
  holdShort: number
  taxiing: number
  readyPushback: number
  readbackChecks: number
  vhfBusy: boolean
  vhfWaiting: number
}

export interface HudStands {
  occupied: number
  total: number
  reserved: number
  turning: number
  ready: number
  pushing: number
  available: number
  nextTurnReadyInS: number | null
}

export interface HudRunwaySummary {
  id: string
  active: Runway['active']
  status: Runway['status']
  wakeS: number
  headwindKt: number
  crosswindKt: number
  arrQueue: number
  holdShort: number
}

export interface HudMetrics {
  airportId: string
  towerFreq: string
  localUtcOffsetH: number
  movements: HudMovements
  score: HudScore
  queues: HudQueues
  stands: HudStands
  runways: HudRunwaySummary[]
  openRunways: number
  occupiedRunways: number
  maxCrosswindKt: number
  flow: {
    congestionIndex: number
    bottleneck: BottleneckKind
    avgDelayS: number
    delayTrendS: number | null
  }
}

const TAXI_STATES = new Set([
  'TAXI_IN',
  'TAXI_OUT',
  'VACATING',
  'HOLD_AFTER_VACATE',
  'HOLD_POSITION',
  'CROSSING_RWY',
])
const FINAL_STATES = new Set(['APPROACH', 'FINAL', 'FLARE'])
const DEP_WAIT_STATES = new Set(['HOLD_SHORT', 'READY_TO_TAXI', 'PUSHING_BACK'])

export function isUkPhraseology(s: SimState): boolean {
  try {
    const meta = getAirport(s.airport).meta
    return meta.phraseology === 'UK_CAP413' || meta.phraseology === 'ICAO'
  } catch {
    return s.airport === 'ADLER'
  }
}

export function deriveHudMetrics(s: SimState): HudMetrics {
  let metaTowerFreq = ''
  let localUtcOffsetH = 0
  let phraseology: 'UK_CAP413' | 'FAA' | 'ICAO' = 'ICAO'
  try {
    const meta = getAirport(s.airport).meta
    metaTowerFreq = meta.towerFreq ?? ''
    localUtcOffsetH = meta.localUtcOffsetH ?? 0
    phraseology = meta.phraseology
  } catch {
    // Fallback cleanly for synthetic test states whose airport ID is unregistered
  }

  const uk = phraseology === 'UK_CAP413' || phraseology === 'ICAO'
  const aimRateMvh = uk ? 50 : s.weather.vmc ? 80 : 55
  const flowOut = sampleFlow(s, aimRateMvh)
  const report = s.stats.report
  const flowList = report?.flow ?? []

  // Delta vs earliest flow sample at least 60 s earlier; null when insufficient history.
  let rateDeltaMvh: number | null = null
  let delayTrendS: number | null = null
  if (flowList.length >= 2) {
    const latest = flowList[flowList.length - 1]
    const cutoff = latest.simTime - 60
    let baseline = flowList[0]
    for (let i = flowList.length - 2; i >= 0; i--) {
      if (flowList[i].simTime <= cutoff) {
        baseline = flowList[i]
        break
      }
    }
    if (latest.simTime - baseline.simTime >= 10) {
      rateDeltaMvh = Math.round(latest.movementsPerHour - baseline.movementsPerHour)
      delayTrendS = Math.round(latest.avgDelayS - baseline.avgDelayS)
    }
  }

  let arrQueued = 0
  if (s.arrivalQueues) {
    for (const k in s.arrivalQueues) arrQueued += s.arrivalQueues[k].length
  }

  let arrUnassigned = 0
  let arrFinal = 0
  let depWaiting = 0
  let holdShort = 0
  let taxiing = 0
  let readyPushback = 0
  let readbackChecks = 0
  let vhfWaiting = 0
  let nextTurnReadyInS: number | null = null

  const arrQueueByRwy = new Map<string, number>()
  const holdShortByRwy = new Map<string, number>()
  if (s.arrivalQueues) {
    for (const [rwyId, list] of Object.entries(s.arrivalQueues)) {
      arrQueueByRwy.set(rwyId, list.length)
    }
  }

  for (let i = 0; i < s.aircraft.length; i++) {
    const a = s.aircraft[i]
    if (a.state === 'HANDED_OFF') continue
    if (a.radioStage === 'READBACK_CHECK') readbackChecks += 1
    if (a.radioStage === 'QUEUED') vhfWaiting += 1
    if (a.kind === 'arrival' && !isHeliType(a.type) && !a.runway && FINAL_STATES.has(a.state)) {
      arrUnassigned += 1
    }
    if (FINAL_STATES.has(a.state)) arrFinal += 1
    if (a.kind === 'departure' && DEP_WAIT_STATES.has(a.state)) depWaiting += 1
    if (a.state === 'HOLD_SHORT') {
      holdShort += 1
      const key = a.crossRunway || a.runway
      if (key) holdShortByRwy.set(key, (holdShortByRwy.get(key) ?? 0) + 1)
    }
    if (TAXI_STATES.has(a.state)) taxiing += 1
    if (a.state === 'PARKED_AT_STAND' && a.rampStage === 'READY_FOR_PUSHBACK') readyPushback += 1
    if (a.state === 'PARKED_AT_STAND' && a.turnaroundEnd > s.time && a.rampStage !== 'READY_FOR_PUSHBACK') {
      const rem = Math.max(0, Math.ceil(a.turnaroundEnd - s.time))
      if (nextTurnReadyInS === null || rem < nextTurnReadyInS) nextTurnReadyInS = rem
    }
  }

  let occupied = 0
  let reserved = 0
  let turning = 0
  let ready = 0
  let pushing = 0
  let available = 0
  let totalStands = 0
  if (s.gates?.gates) {
    const gates = Object.values(s.gates.gates)
    totalStands = gates.length
    for (let i = 0; i < gates.length; i++) {
      const st = gates[i].status
      if (st === 'AVAILABLE') available += 1
      else if (st === 'RESERVED') reserved += 1
      else {
        occupied += 1
        if (st === 'TURNAROUND') turning += 1
        else if (st === 'READY') ready += 1
        else if (st === 'PUSHBACK') pushing += 1
      }
    }
  }

  let openRunways = 0
  let occupiedRunways = 0
  let maxCrosswindKt = 0
  const runways: HudRunwaySummary[] = s.runways.map(r => {
    const xw = Math.round(Math.abs(r.crosswind || 0))
    if (xw > maxCrosswindKt) maxCrosswindKt = xw
    if (r.active !== 'CLOSED') {
      openRunways += 1
      if (r.status === 'OCCUPIED' || r.status === 'LUAW') occupiedRunways += 1
    }
    return {
      id: r.id,
      active: r.active,
      status: r.status,
      wakeS: Math.max(0, Math.ceil(r.wake || 0)),
      headwindKt: Math.round(r.headwind || 0),
      crosswindKt: xw,
      arrQueue: arrQueueByRwy.get(r.id) ?? 0,
      holdShort: holdShortByRwy.get(r.id) ?? 0,
    }
  })

  // Net score split derived strictly from MatchReport events when present
  let gainTotal = 0
  let lossTotal = 0
  let lastDelta: number | null = null
  if (report?.events?.length) {
    for (let i = 0; i < report.events.length; i++) {
      const d = report.events[i].delta
      if (d > 0) gainTotal += d
      else if (d < 0) lossTotal += Math.abs(d)
    }
    lastDelta = report.events[report.events.length - 1].delta
  } else if (s.stats.score !== 0) {
    if (s.stats.score > 0) gainTotal = s.stats.score
    else lossTotal = Math.abs(s.stats.score)
  }

  const nextInboundInS =
    s.arrivalFeed && s.arrivalFeed.nextAt !== null && Number.isFinite(s.arrivalFeed.nextAt)
      ? Math.max(0, Math.ceil(s.arrivalFeed.nextAt - s.time))
      : null

  return {
    airportId: s.airport,
    towerFreq: metaTowerFreq,
    localUtcOffsetH,
    movements: {
      total: s.stats.movements,
      arrivals: s.stats.arrivals,
      departures: s.stats.departures,
      crossings: s.stats.crossings,
      rateMvh: Math.round(s.stats.rate || 0),
      aimRateMvh,
      rateDeltaMvh,
      avgRotS: Math.round(s.stats.avgRot || 0),
      avgDelayS: Math.round(s.stats.avgDelay || 0),
      goArounds: s.stats.goArounds,
    },
    score: {
      net: Math.round(s.stats.score || 0),
      gainTotal: Math.round(gainTotal),
      lossTotal: Math.round(lossTotal),
      safetyPct: Math.round(s.stats.safety || 0),
      grade: s.stats.grade,
      lastDelta,
    },
    queues: {
      arrQueued,
      arrUnassigned,
      arrFinal,
      nextInboundInS,
      depWaiting,
      holdShort,
      taxiing,
      readyPushback,
      readbackChecks,
      vhfBusy: s.vhfBusyUntil > s.time,
      vhfWaiting,
    },
    stands: {
      occupied,
      total: totalStands,
      reserved,
      turning,
      ready,
      pushing,
      available,
      nextTurnReadyInS,
    },
    runways,
    openRunways,
    occupiedRunways,
    maxCrosswindKt,
    flow: {
      congestionIndex: flowOut.congestion.congestionIndex,
      bottleneck: flowOut.congestion.bottleneck,
      avgDelayS: Math.round(s.stats.avgDelay || 0),
      delayTrendS,
    },
  }
}

export function formatSigned(n: number): string {
  const v = Math.round(n)
  if (v > 0) return `+${v}`
  if (v < 0) return `−${Math.abs(v)}`
  return '0'
}

export function formatDeltaMvh(delta: number | null): string {
  if (delta === null || !Number.isFinite(delta)) return '—'
  if (delta > 0) return `+${Math.round(delta)}`
  if (delta < 0) return `−${Math.abs(Math.round(delta))}`
  return '0'
}

export function formatSecondsOrDash(sec: number | null): string {
  if (sec === null || !Number.isFinite(sec)) return '—'
  return `${Math.max(0, Math.round(sec))}s`
}
