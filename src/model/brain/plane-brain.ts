import { KT, perf, wakeDistance, wakeTime } from '../flight/physics'
import { isDualBridgeType } from '../data/aircraft-doors'
import { isHeliType, preferredStandSizeFor } from '../airports/shared/aircraft-rules'
import { aircraftTurnEnvelope } from '../surface/taxi-turn-fillet'
import type { Action, Aircraft, ArrivalQueueEntry, Phase, Runway, Wake, Weather } from '../types'
import { formatTcasBadge } from './tcas'

export type PlaneCategory =
  | 'ROTORCRAFT'
  | 'LIGHT_GA'
  | 'TURBOPROP'
  | 'REGIONAL_JET'
  | 'NARROWBODY'
  | 'WIDEBODY'
  | 'SUPERHEAVY'

export interface PlaneGuidebook {
  icaoType: string
  category: PlaneCategory
  wake: Wake
  wingspanM: number
  lengthM: number
  requiredRunwayM: number
  preferredStandSize: 'HELI' | 'SMALL' | 'MEDIUM' | 'LARGE'
  preferredTerminal: 'CHARTER' | 'COMMERCIAL'
  dualBridgeCapable: boolean
  vappKt: number
  v1Kt: number
  vrKt: number
  v2Kt: number
  minAirborneKt: number
  maxAirborneKt: number
  climbFpm: number
  maxTaxiKt: number
  maxFollowMeTaxiKt: number
  maxCrosswindKt: number
  minTurnRadiusM: number
  requiresPushback: boolean
  canReverseWithTug: boolean
  lvpMinVisibilityM: number
  wakeSummary: string
  surfaceRules: readonly string[]
}

export interface InstructionFeasibility {
  feasible: boolean
  reason?: string
  adjustedArg?: number
  readbackHint: string
}

export interface PlaneBrain {
  readonly id: string
  readonly callsign: string
  readonly guidebook: PlaneGuidebook
  checklist(phase: Phase): readonly string[]
  evaluate(
    action: Action,
    arg: string | number | undefined,
    ctx: { aircraft: Aircraft; weather?: Weather; runway?: Runway },
  ): InstructionFeasibility
  tcasSummary(aircraft: Aircraft): string
  queueSummary(entry?: ArrivalQueueEntry): string
}

function classifyCategory(icaoType: string, wake: Wake): PlaneCategory {
  const t = icaoType.toUpperCase()
  if (isHeliType(t)) return 'ROTORCRAFT'
  if (wake === 'J') return 'SUPERHEAVY'
  if (wake === 'H') return 'WIDEBODY'
  if (t === 'C172' || t === 'C510' || t === 'C56X') return 'LIGHT_GA'
  if (t === 'AT76' || t === 'DH8D') return 'TURBOPROP'
  if (t === 'CRJ9' || t === 'E75L' || t === 'E190') return 'REGIONAL_JET'
  return 'NARROWBODY'
}

function airborneBounds(category: PlaneCategory, vappKt: number): { min: number; max: number } {
  switch (category) {
    case 'ROTORCRAFT':
      return { min: 35, max: 145 }
    case 'LIGHT_GA':
      return { min: Math.max(55, Math.round(vappKt * 0.9)), max: 185 }
    case 'TURBOPROP':
      return { min: Math.max(95, Math.round(vappKt * 0.92)), max: 230 }
    default:
      return { min: Math.max(115, Math.round(vappKt * 0.92)), max: 260 }
  }
}

/** Pure deterministic Pilot Operating Handbook (POH) generated from fleet performance & rules. */
export function buildPlaneGuidebook(icaoType: string, fallbackWake: Wake = 'M'): PlaneGuidebook {
  const type = icaoType.toUpperCase()
  const p = perf[type] ?? perf.A320
  const wake = (p?.wake ?? fallbackWake) as Wake
  const isHeavy = wake === 'H' || wake === 'J'
  const category = classifyCategory(type, wake)
  const vappKt = Math.round(p.vapp / KT)
  const v1Kt = Math.round(p.v1 / KT)
  const vrKt = Math.round(p.vr / KT)
  const v2Kt = Math.round(p.v2 / KT)
  const bounds = airborneBounds(category, vappKt)
  const preferredStandSize = preferredStandSizeFor(type, isHeavy)
  const preferredTerminal = category === 'ROTORCRAFT' || category === 'LIGHT_GA' ? 'CHARTER' : 'COMMERCIAL'
  const env = aircraftTurnEnvelope({ type, length: p.length, wake })
  const maxTaxiKt = category === 'ROTORCRAFT' ? 12 : isHeavy ? 18 : 22
  const behindHeavy = wakeDistance('H', wake)
  const depHeavySec = wakeTime('H', wake)

  return {
    icaoType: type,
    category,
    wake,
    wingspanM: p.span,
    lengthM: p.length,
    requiredRunwayM: p.required,
    preferredStandSize,
    preferredTerminal,
    dualBridgeCapable: category !== 'ROTORCRAFT' && isDualBridgeType(type),
    vappKt,
    v1Kt,
    vrKt,
    v2Kt,
    minAirborneKt: bounds.min,
    maxAirborneKt: bounds.max,
    climbFpm: Math.round((p.climb * 60) / 0.3048),
    maxTaxiKt,
    maxFollowMeTaxiKt: 12,
    maxCrosswindKt: p.limit,
    minTurnRadiusM: Math.round(env.minRadius),
    requiresPushback: category !== 'ROTORCRAFT' && type !== 'C172',
    canReverseWithTug: category !== 'ROTORCRAFT',
    lvpMinVisibilityM: category === 'ROTORCRAFT' ? 800 : 350,
    wakeSummary: `Behind Heavy: ${behindHeavy} NM arr${depHeavySec ? ` / ${depHeavySec}s dep` : ''}`,
    surfaceRules: [
      `Hold short of active runways until explicit Tower clearance`,
      `Verify readback on runway, hold, cross, and altitude clearances`,
      category === 'ROTORCRAFT'
        ? `Power-out capable — Charter & Heli pad preferred`
        : `Follow-me escort cap 12 kt (10 kt LVP); min turn radius ${Math.round(env.minRadius)} m`,
      preferredTerminal === 'CHARTER'
        ? `Route to Charter & Heli terminal (R-pads)`
        : `Route to Commercial Pier (${preferredStandSize} preferred)`,
    ],
  }
}

/** Concise phase-specific pilot checklist straight from the aircraft's guidebook. */
export function getPhaseChecklist(book: PlaneGuidebook, phase: Phase): readonly string[] {
  switch (phase) {
    case 'APPROACH':
    case 'SPAWNED':
      return [
        `Target ${book.vappKt} kt final (${book.minAirborneKt}–${book.maxAirborneKt} kt envelope)`,
        `Max crosswind ${book.maxCrosswindKt} kt · Rwy ≥ ${book.requiredRunwayM} m`,
      ]
    case 'FINAL':
    case 'FLARE':
      return [
        `Landing config set · Vapp ${book.vappKt} kt`,
        `Expect explicit landing clearance or go-around`,
      ]
    case 'GO_AROUND':
      return [
        `Climb ${book.climbFpm} fpm · hold assigned heading`,
        `Request re-sequence & runway verification`,
      ]
    case 'ROLLOUT':
    case 'VACATING':
    case 'HOLD_AFTER_VACATE':
      return [
        `Vacate clear of runway strip (tail clear before GND)`,
        `Preferred stand: ${book.preferredStandSize} (${book.preferredTerminal})`,
      ]
    case 'TAXI_IN':
    case 'TAXI_OUT':
      return [
        `Max taxi ${book.maxTaxiKt} kt (${book.maxFollowMeTaxiKt} kt w/ Follow-Me)`,
        `Min fillet radius ${book.minTurnRadiusM} m · obey hold bars`,
      ]
    case 'PARKED_AT_STAND':
      return [
        book.requiresPushback ? 'Await tug connection before pushback' : 'Power-out ready once ramp clear',
        book.dualBridgeCapable ? 'Dual jetbridge (L1+L2) supported' : 'Single-door / remote stairs ops',
      ]
    case 'PUSHING_BACK':
    case 'READY_TO_TAXI':
      return [
        `Brakes set after disconnect · await taxi route`,
        `Assigned runway requires ≥ ${book.requiredRunwayM} m`,
      ]
    case 'HOLD_SHORT':
      return [
        `Verify stop bar & runway end before entering`,
        `Tower release required to cross or line up`,
      ]
    case 'LINE_UP':
    case 'TAKEOFF_ROLL':
      return [
        `V1 ${book.v1Kt} · VR ${book.vrKt} · V2 ${book.v2Kt} kt`,
        `Release Follow-Me prior to entering active runway`,
      ]
    case 'CLIMB_OUT':
      return [
        `Climb ${book.climbFpm} fpm · maintain V2+ (${book.v2Kt} kt+)`,
        `Contact Departure on handoff`,
      ]
    default:
      return [`${book.wakeSummary}`, `Envelope ${book.minAirborneKt}–${book.maxAirborneKt} kt`]
  }
}

/** Deterministic guidebook feasibility check for any ATC instruction before/during readback. */
export function evaluatePlaneInstruction(
  book: PlaneGuidebook,
  action: Action,
  arg: string | number | undefined,
  ctx: { aircraft: Aircraft; weather?: Weather; runway?: Runway },
): InstructionFeasibility {
  const { weather, runway } = ctx
  if (action === 'speed' && arg !== undefined) {
    const req = Math.round(Number(arg))
    if (!Number.isFinite(req)) {
      return { feasible: false, reason: 'Invalid airspeed value.', readbackHint: 'Unable speed' }
    }
    if (req < book.minAirborneKt) {
      return {
        feasible: false,
        reason: `${book.icaoType} minimum safe speed is ${book.minAirborneKt} kt.`,
        adjustedArg: book.minAirborneKt,
        readbackHint: `Unable ${req} kt, minimum ${book.minAirborneKt} kt`,
      }
    }
    if (req > book.maxAirborneKt) {
      return {
        feasible: false,
        reason: `${book.icaoType} max terminal speed is ${book.maxAirborneKt} kt.`,
        adjustedArg: book.maxAirborneKt,
        readbackHint: `Unable ${req} kt, max ${book.maxAirborneKt} kt`,
      }
    }
    return { feasible: true, adjustedArg: req, readbackHint: `Speed ${req} kt` }
  }
  if (action === 'land' && runway && weather) {
    const xw = Math.abs(runway.crosswind)
    if (xw > book.maxCrosswindKt) {
      return {
        feasible: false,
        reason: `Crosswind ${Math.round(xw)} kt exceeds ${book.icaoType} limit (${book.maxCrosswindKt} kt).`,
        readbackHint: `Unable crosswind ${Math.round(xw)} kt`,
      }
    }
    if (runway.lda < book.requiredRunwayM) {
      return {
        feasible: false,
        reason: `LDA ${runway.lda} m below ${book.icaoType} minimum (${book.requiredRunwayM} m).`,
        readbackHint: `Unable runway length`,
      }
    }
    if (weather.visibility < book.lvpMinVisibilityM) {
      return {
        feasible: false,
        reason: `Visibility ${weather.visibility} m below ${book.icaoType} minimum (${book.lvpMinVisibilityM} m).`,
        readbackHint: `Unable below minima`,
      }
    }
  }
  if (action === 'pushback' && !book.requiresPushback) {
    return {
      feasible: false,
      reason: `${book.icaoType} is power-out capable — clear taxi instead of pushback.`,
      readbackHint: `Power-out ready`,
    }
  }
  return { feasible: true, readbackHint: `Wilco ${action}` }
}

/** Instantiate a small deterministic Plane Brain attached to a single airframe. */
export function createPlaneBrain(aircraft: Aircraft): PlaneBrain {
  const guidebook = buildPlaneGuidebook(aircraft.type, aircraft.wake)
  return {
    id: aircraft.id,
    callsign: aircraft.callsign,
    guidebook,
    checklist: phase => getPhaseChecklist(guidebook, phase),
    evaluate: (action, arg, ctx) => evaluatePlaneInstruction(guidebook, action, arg, ctx),
    tcasSummary: ac => formatTcasBadge(ac.tcas),
    queueSummary: entry => (entry ? `#${entry.rank} ${entry.runway}${entry.spacingNm > 0 ? ` · ${entry.spacingNm.toFixed(1)} NM` : ''}` : ''),
  }
}

/** Registry owned by AirportBrain so every active aircraft maintains its own PlaneBrain without leaks. */
export function createPlaneBrainRegistry() {
  const brains = new Map<string, PlaneBrain>()
  return {
    get(aircraft: Aircraft): PlaneBrain {
      let brain = brains.get(aircraft.id)
      if (!brain || brain.guidebook.icaoType !== aircraft.type.toUpperCase()) {
        brain = createPlaneBrain(aircraft)
        brains.set(aircraft.id, brain)
      }
      return brain
    },
    sync(active: Aircraft[]) {
      const keep = new Set<string>()
      for (const a of active) {
        if (a.state === 'HANDED_OFF') continue
        keep.add(a.id)
        if (!brains.has(a.id)) brains.set(a.id, createPlaneBrain(a))
      }
      for (const id of brains.keys()) {
        if (!keep.has(id)) brains.delete(id)
      }
    },
    size: () => brains.size,
  }
}
