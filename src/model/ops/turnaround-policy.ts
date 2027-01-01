import type { Aircraft, GraphNode, IgomTurnState, Wake } from '../types'
import type { AirportRouteCatalogue } from '../airports/types'
import { isHeliType } from '../airports/shared/aircraft-rules'
import {
  fuelDelaySeconds,
  serviceOverhead,
  standService,
  type StandService,
  type TurnTask,
} from '../surface/ramp'
import { estimateBagAndUldCounts, estimateFuelTargetL } from '../surface/turnaround-jobs'

export type TurnaroundRouteClass = 'DOMESTIC' | 'INTL_CLOSE' | 'INTL_FAR' | 'CARGO'
export type TurnaroundSizeClass = 'HELI' | 'LIGHT' | 'REGIONAL' | 'NARROW' | 'WIDE' | 'SUPER'
export type TurnaroundFuelDelay = 'FUEL_DELAY' | 'FUEL_SPILL'
export type TurnaroundPolicySource = 'CARGO_CUE' | 'CARGO_PORT' | 'CATALOGUE' | 'FALLBACK'

export const EMPTY_ROUTE_CATALOGUE_DATA: AirportRouteCatalogue = {
  domesticPorts: [],
  intlClosePorts: [],
  intlFarPorts: [],
  cargoPorts: [],
}

/** Route x size baseline block minutes (contact single-bridge, before stand/fuel overlay). */
export const TURNAROUND_BASELINE_MINUTES: Record<TurnaroundRouteClass, Record<TurnaroundSizeClass, number>> = {
  DOMESTIC: { HELI: 15, LIGHT: 20, REGIONAL: 30, NARROW: 35, WIDE: 55, SUPER: 75 },
  INTL_CLOSE: { HELI: 20, LIGHT: 25, REGIONAL: 40, NARROW: 45, WIDE: 70, SUPER: 95 },
  INTL_FAR: { HELI: 30, LIGHT: 35, REGIONAL: 55, NARROW: 60, WIDE: 90, SUPER: 120 },
  CARGO: { HELI: 20, LIGHT: 30, REGIONAL: 50, NARROW: 60, WIDE: 105, SUPER: 135 },
}

/** Variable-core stage shares in percent: deboard/unload, service, board/load, dispatch. */
export const TURNAROUND_STAGE_SHARES: Record<TurnaroundRouteClass, readonly [number, number, number, number]> = {
  DOMESTIC: [24, 34, 32, 10],
  INTL_CLOSE: [22, 38, 30, 10],
  INTL_FAR: [20, 42, 28, 10],
  CARGO: [20, 55, 25, 0],
}

const LIGHT_TYPES = new Set(['C172', 'C510', 'C56X'])
const REGIONAL_TYPES = new Set(['AT76', 'DH8D', 'CRJ9', 'E75L', 'E190', 'E170', 'E195', 'CRJ7', 'CRJ2'])
const SUPER_TYPES = new Set(['A388', 'A380'])

export interface TurnaroundPolicyInput {
  catalogue?: AirportRouteCatalogue
  /** Inbound origin port for a turnaround, or route origin for a pre-computed plan. */
  origin?: string
  type: string
  wake?: Wake
  livery?: string
  registration?: string
  standId?: string
  standNode?: GraphNode
  /** Optional explicit stand profile; otherwise derived from standNode + aircraft via standService(). */
  serviceProfile?: StandService
  rate?: number
  fuelDelay?: TurnaroundFuelDelay | null
  /** Explicit cargo override (e.g. persisted IGOM cargo state); operational cues still count when omitted. */
  knownCargo?: boolean
}

export interface TurnaroundPolicy {
  routeClass: TurnaroundRouteClass
  sizeClass: TurnaroundSizeClass
  tier: IgomTurnState['tier']
  isCargo: boolean
  originPort: string
  source: TurnaroundPolicySource
  /** Route x size baseline at rate, before stand/equipment/fuel overlays. */
  nominalBlockSec: number
  /** Exact sum of final tasks after rate/stand/equipment/fuel overlays. */
  targetDurationS: number
  fuelTargetL: number
  bagCount: number
  uldCount: number
  tasks: TurnTask[]
  fuelDelay: TurnaroundFuelDelay | null
}

/** Cargo operation cues: F-stand prefix, FRT livery, or F-suffixed aircraft type. */
export function hasCargoCue(standId: string, type: string, livery = ''): boolean {
  const stand = (standId ?? '').toUpperCase()
  const carrier = (livery ?? '').toUpperCase()
  const acType = (type ?? '').toUpperCase()
  return stand.startsWith('F') || carrier === 'FRT' || acType.endsWith('F')
}

export function classifySizeClass(type: string, wake: Wake = 'M'): TurnaroundSizeClass {
  const t = (type ?? '').toUpperCase()
  if (isHeliType(t)) return 'HELI'
  if (LIGHT_TYPES.has(t)) return 'LIGHT'
  if (REGIONAL_TYPES.has(t)) return 'REGIONAL'
  if (wake === 'J' || SUPER_TYPES.has(t)) return 'SUPER'
  if (wake === 'H') return 'WIDE'
  return 'NARROW'
}

function normalizePort(port?: string): string {
  return (port ?? '').trim().toUpperCase()
}

function portList(catalogue: AirportRouteCatalogue | undefined, key: keyof AirportRouteCatalogue): string[] {
  const raw = catalogue?.[key]
  if (!Array.isArray(raw)) return []
  return raw.map(value => normalizePort(String(value)))
}

export function baselineTurnaroundMinutes(routeClass: TurnaroundRouteClass, sizeClass: TurnaroundSizeClass): number {
  return TURNAROUND_BASELINE_MINUTES[routeClass][sizeClass]
}

export function baselineTurnaroundSec(routeClass: TurnaroundRouteClass, sizeClass: TurnaroundSizeClass, rate = 1): number {
  const safeRate = Number.isFinite(rate) && rate > 0 ? Math.max(1, rate) : 1
  return Math.round((baselineTurnaroundMinutes(routeClass, sizeClass) * 60) / safeRate)
}

function fallbackRouteForSize(sizeClass: TurnaroundSizeClass): TurnaroundRouteClass {
  if (sizeClass === 'WIDE' || sizeClass === 'SUPER') return 'INTL_FAR'
  if (sizeClass === 'NARROW') return 'INTL_CLOSE'
  return 'DOMESTIC'
}

function tierForPolicy(routeClass: TurnaroundRouteClass, sizeClass: TurnaroundSizeClass): IgomTurnState['tier'] {
  if (sizeClass === 'HELI') return 'HELI'
  if (routeClass === 'CARGO') return 'CARGO'
  if (sizeClass === 'WIDE' || sizeClass === 'SUPER') return 'WIDE_LONG'
  if (routeClass === 'DOMESTIC') return 'ULCC'
  if (routeClass === 'INTL_CLOSE') return 'NARROW_BASE'
  return 'HUB_MEDIUM'
}

function allocateShares(total: number, sharePercent: readonly number[]): number[] {
  const raw = sharePercent.map(percent => (total * percent) / 100)
  const out = raw.map(value => Math.floor(value))
  let remainder = total - out.reduce((sum, value) => sum + value, 0)
  const order = raw
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index)
  let i = 0
  while (remainder > 0 && order.length) {
    out[order[i % order.length].index] += 1
    remainder -= 1
    i += 1
  }
  return out
}

/**
 * Pure deterministic route- and size-aware turnaround policy.
 * Consumes no RNG, wall-clock time, DOM state, or external data.
 */
export function resolveTurnaroundPolicy(input: TurnaroundPolicyInput): TurnaroundPolicy {
  const rate = Number.isFinite(input.rate) && (input.rate ?? 0) > 0 ? Math.max(1, input.rate as number) : 1
  const type = (input.type ?? '').toUpperCase()
  const wake: Wake = input.wake ?? 'M'
  const livery = (input.livery ?? '').toUpperCase()
  const standbyId = input.standId ?? input.standNode?.id ?? ''
  const sizeClass = classifySizeClass(type, wake)
  const originPort = normalizePort(input.origin)
  const catalogue = input.catalogue ?? EMPTY_ROUTE_CATALOGUE_DATA
  const cargoPorts = portList(catalogue, 'cargoPorts')
  const domesticPorts = portList(catalogue, 'domesticPorts')
  const closePorts = portList(catalogue, 'intlClosePorts')
  const farPorts = portList(catalogue, 'intlFarPorts')

  const cargoCue = input.knownCargo !== undefined ? input.knownCargo : hasCargoCue(standbyId, type, livery)
  const cargoPort = !!originPort && cargoPorts.includes(originPort)
  let routeClass: TurnaroundRouteClass
  let source: TurnaroundPolicySource
  if (cargoCue) {
    routeClass = 'CARGO'
    source = 'CARGO_CUE'
  } else if (cargoPort) {
    routeClass = 'CARGO'
    source = 'CARGO_PORT'
  } else if (originPort && domesticPorts.includes(originPort)) {
    routeClass = 'DOMESTIC'
    source = 'CATALOGUE'
  } else if (originPort && closePorts.includes(originPort)) {
    routeClass = 'INTL_CLOSE'
    source = 'CATALOGUE'
  } else if (originPort && farPorts.includes(originPort)) {
    routeClass = 'INTL_FAR'
    source = 'CATALOGUE'
  } else {
    routeClass = fallbackRouteForSize(sizeClass)
    source = 'FALLBACK'
  }

  const nominalBlockSec = baselineTurnaroundSec(routeClass, sizeClass, rate)
  const isCargo = routeClass === 'CARGO'
  const isHeli = sizeClass === 'HELI'
  const profile =
    input.serviceProfile ??
    standService(input.standNode, { type, wake, livery, igom: { isCargo } } as Aircraft)
  const subject = { registration: input.registration ?? '' } as Pick<Aircraft, 'registration'>
  const timing = serviceOverhead(subject, profile, rate)

  const shutdown = Math.max(1, Math.round(25 / rate))
  const walk = isHeli || isCargo ? 0 : Math.max(1, Math.round(timing.walk))
  const retract = isHeli || isCargo ? 0 : Math.max(1, Math.round(timing.retract))
  const secure = Math.max(1, Math.round(timing.secure))
  const fixed = shutdown + walk + retract + secure
  const core = Math.max(4, nominalBlockSec - fixed)
  const [rawDeboard, rawService, rawBoard, rawDispatch] = allocateShares(
    core,
    TURNAROUND_STAGE_SHARES[routeClass]
  )

  const dualFactor = profile.bridges === 2 ? 0.7 : 1
  const remoteExtraHalf = profile.remote && profile.buses > 0 ? timing.extra / 2 : 0
  const deboard = Math.max(1, Math.round(rawDeboard * dualFactor + remoteExtraHalf))
  const service = Math.max(1, rawService)
  const board = Math.max(1, Math.round(rawBoard * dualFactor + remoteExtraHalf))
  const dispatch = rawDispatch > 0 ? Math.max(1, rawDispatch) : 0
  const fuelDelay = input.fuelDelay ?? null
  const fuelDelaySec = fuelDelay ? Math.max(1, Math.round(fuelDelaySeconds(subject, fuelDelay, rate))) : 0

  const heliDeboard = Math.max(1, Math.round(deboard * 0.6))
  const heliBoard = Math.max(1, Math.round(board * 0.6))
  const heliService = Math.max(1, core - heliDeboard - heliBoard)
  const tasks: TurnTask[] = isHeli
    ? [
        { stage: 'PARKING_SHUTDOWN', seconds: shutdown },
        { stage: 'DEBOARDING', seconds: heliDeboard },
        { stage: 'GROUND_SERVICING', seconds: heliService },
        ...(fuelDelay ? [{ stage: fuelDelay, seconds: fuelDelaySec } as TurnTask] : []),
        { stage: 'SERVICE_CLEAR', seconds: secure },
        { stage: 'BOARDING_AND_LOAD', seconds: heliBoard },
      ]
    : isCargo
      ? [
          { stage: 'PARKING_SHUTDOWN', seconds: shutdown },
          { stage: 'GROUND_SERVICING', seconds: deboard + service + board },
          ...(fuelDelay ? [{ stage: fuelDelay, seconds: fuelDelaySec } as TurnTask] : []),
          { stage: 'SERVICE_CLEAR', seconds: secure },
          ...(dispatch > 0 ? [{ stage: 'DISPATCH_WAIT', seconds: dispatch } as TurnTask] : []),
        ]
      : [
          { stage: 'PARKING_SHUTDOWN', seconds: shutdown },
          { stage: profile.remote ? 'STAIRS_APPROACHING' : 'BRIDGE_EXTENDING', seconds: walk },
          { stage: profile.remote ? 'PAX_BUS_ARRIVAL' : 'DEBOARDING', seconds: deboard },
          { stage: 'GROUND_SERVICING', seconds: service },
          ...(fuelDelay ? [{ stage: fuelDelay, seconds: fuelDelaySec } as TurnTask] : []),
          { stage: 'SERVICE_CLEAR', seconds: secure },
          ...(dispatch > 0 ? [{ stage: 'DISPATCH_WAIT', seconds: dispatch } as TurnTask] : []),
          { stage: profile.remote ? 'PAX_BUS_DEPARTURE' : 'BOARDING_AND_LOAD', seconds: board },
          { stage: profile.remote ? 'STAIRS_CLEAR' : 'BRIDGE_RETRACTING', seconds: retract },
        ]

  const targetDurationS = tasks.reduce((sum, task) => sum + task.seconds, 0)
  const fuelTargetL = estimateFuelTargetL(type, wake, routeClass)
  const { bags, ulds } = estimateBagAndUldCounts(type, wake, isCargo)
  return {
    routeClass,
    sizeClass,
    tier: tierForPolicy(routeClass, sizeClass),
    isCargo,
    originPort,
    source,
    nominalBlockSec,
    targetDurationS,
    fuelTargetL,
    bagCount: bags,
    uldCount: ulds,
    tasks,
    fuelDelay,
  }
}

/** Validates an airport route catalogue for format, within-list duplicates, and cross-category overlap. */
export function validateRouteCatalogue(catalogue: AirportRouteCatalogue | undefined): string[] {
  const errors: string[] = []
  if (!catalogue || typeof catalogue !== 'object') return ['routeCatalogue is missing or invalid.']
  const keys: (keyof AirportRouteCatalogue)[] = ['domesticPorts', 'intlClosePorts', 'intlFarPorts', 'cargoPorts']
  const seen = new Map<string, keyof AirportRouteCatalogue>()
  for (const key of keys) {
    const list = catalogue[key]
    if (!Array.isArray(list)) {
      errors.push(`routeCatalogue.${key} must be an array of 4-character uppercase port codes.`)
      continue
    }
    for (const value of list) {
      if (typeof value !== 'string') {
        errors.push(`routeCatalogue.${key} contains a non-string port entry.`)
        continue
      }
      if (!/^[A-Z0-9]{4}$/.test(value)) {
        errors.push(`routeCatalogue.${key}: port "${value}" must be a 4-character uppercase code.`)
      }
      const previous = seen.get(value)
      if (previous === key) {
        errors.push(`routeCatalogue.${key}: duplicate port "${value}".`)
      } else if (previous) {
        errors.push(`routeCatalogue: port "${value}" appears in both ${previous} and ${key}.`)
      } else {
        seen.set(value, key)
      }
    }
  }
  return errors
}
