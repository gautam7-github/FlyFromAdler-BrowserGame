import { isHeliType } from '../model/airports/shared/aircraft-rules'
import { NM } from '../model/flight/physics'
import type { Aircraft, Runway, SimState } from '../model/types'

export interface GuardResult {
  allowed: boolean
  reason: string
}

export interface PresetStep {
  runwayId: string
  mode: Runway['active']
}

const COMPASS_POINTS = [
  'North',
  'Northeast',
  'East',
  'Southeast',
  'South',
  'Southwest',
  'West',
  'Northwest',
] as const

const inbound = (a: Aircraft) =>
  a.state === 'APPROACH' || a.state === 'FINAL' || a.state === 'FLARE'

const occupying = (a: Aircraft) =>
  a.state === 'LINE_UP' ||
  a.state === 'TAKEOFF_ROLL' ||
  a.state === 'RTO' ||
  a.state === 'ROLLOUT' ||
  a.state === 'VACATING' ||
  a.state === 'CROSSING_RWY' ||
  (a.state === 'FLARE' && a.distance <= 0)

const crossing = (a: Aircraft) => a.state === 'HOLD_SHORT' && !!a.crossRunway

const physical = (r: Runway, id: string) => r.id === id || r.reciprocal === id

/** Heading-neutral compass direction name (works for E/W, N/S, and diagonal runways). */
export function bearingLabel(headingRad: number): string {
  const deg = (((headingRad * 180) / Math.PI) % 360 + 360) % 360
  const idx = Math.round(deg / 45) % 8
  return `${COMPASS_POINTS[idx]}bound`
}

/** Return both ends of a physical strip paired with their compass headings. */
export function stripEnds(r: Runway): Array<{ id: string; headingRad: number; label: string }> {
  const oppHeading = r.heading + Math.PI
  const first = { id: r.id, headingRad: r.heading, label: bearingLabel(r.heading) }
  const second = { id: r.reciprocal, headingRad: oppHeading, label: bearingLabel(oppHeading) }
  return [first, second].sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0))
}

/** Dynamic human label for any runway index (avoids hardcoded Northern/Southern assumptions). */
export function stripDisplayName(r: Runway, index: number): string {
  const pair = stripEnds(r).map(e => e.id).join(' / ')
  return `Runway ${index + 1} · ${pair}`
}

/** Max permitted tailwind component matching weather-engine.ts. */
export function maxTailwindKt(surface: SimState['weather']['surface']): number {
  return surface === 'DRY' ? 15 : 10
}

/** Read-only pre-flight check mirroring weather-engine.ts `setRunwayMode()`. */
export function evaluateModeGuard(
  s: Pick<SimState, 'ended' | 'runways' | 'aircraft'>,
  runway: Runway,
  mode: Runway['active'],
): GuardResult {
  if (s.ended) return { allowed: false, reason: 'Shift ended.' }
  if (runway.active === mode) return { allowed: true, reason: '' }
  if (mode === 'MIX' && s.runways.some(x => x.id !== runway.id && x.active === 'MIX')) {
    return {
      allowed: false,
      reason: 'Only one parallel runway may run Mixed at a time.',
    }
  }
  const nextStrips = s.runways.map(x => (x.id === runway.id ? { ...x, active: mode } : x))
  if (!nextStrips.some(x => x.active !== 'CLOSED')) {
    return { allowed: false, reason: 'At least one runway must stay open.' }
  }
  if (
    (mode === 'CLOSED' || mode === 'DEP') &&
    !nextStrips.some(x => x.active === 'ARR' || x.active === 'MIX') &&
    s.aircraft.some(a => inbound(a) && !isHeliType(a.type))
  ) {
    return { allowed: false, reason: 'Keep one arrival runway open while inbound flights are active.' }
  }
  if (
    (mode === 'CLOSED' || mode === 'ARR') &&
    !nextStrips.some(x => x.active === 'DEP' || x.active === 'MIX') &&
    s.aircraft.some(a => a.kind === 'departure' && a.z === 0 && a.state !== 'HANDED_OFF')
  ) {
    return { allowed: false, reason: 'Keep one departure runway open while departures are active.' }
  }
  if (mode === 'CLOSED') {
    const busy = s.aircraft.some(
      a =>
        physical(runway, a.state === 'CROSSING_RWY' ? a.crossRunway : a.runway) &&
        (occupying(a) || (inbound(a) && a.distance < 3 * NM)),
    )
    if (busy) {
      return {
        allowed: false,
        reason: `Clear traffic off ${runway.id} (and final inside 3 NM) first.`,
      }
    }
  }
  return { allowed: true, reason: '' }
}

/** Read-only pre-flight check mirroring weather-engine.ts `setRunwayDirection()`. */
export function evaluateDirectionGuard(
  s: Pick<SimState, 'ended' | 'aircraft' | 'weather'>,
  runway: Runway,
  targetId: string,
): GuardResult {
  if (s.ended) return { allowed: false, reason: 'Shift ended.' }
  if (runway.id === targetId) return { allowed: true, reason: '' }
  if (runway.reciprocal !== targetId) {
    return { allowed: false, reason: `${targetId} is not the opposite end of ${runway.id}.` }
  }
  const busyCount = s.aircraft.filter(
    a =>
      physical(runway, a.state === 'CROSSING_RWY' || a.pending === 'cross' || crossing(a) ? a.crossRunway : a.runway) &&
      (occupying(a) ||
        a.pending !== null ||
        crossing(a) ||
        a.state === 'PUSHING_BACK' ||
        (inbound(a) && !isHeliType(a.type) && a.distance < 6 * NM)),
  ).length
  if (busyCount > 0) {
    return {
      allowed: false,
      reason: `Clear ${busyCount} active flight${busyCount === 1 ? '' : 's'} on ${runway.id} (or < 6 NM final) first.`,
    }
  }
  const oppHeadwind = -runway.headwind
  const limit = maxTailwindKt(s.weather.surface)
  if (oppHeadwind < -limit) {
    return {
      allowed: false,
      reason: `Tailwind ${Math.round(-oppHeadwind)} kt on ${targetId} exceeds ${limit} kt limit.`,
    }
  }
  return { allowed: true, reason: '' }
}

/** Read-only pre-flight check mirroring weather-engine.ts `changeConfiguration()`. */
export function evaluateSwapGuard(
  s: Pick<SimState, 'ended' | 'aircraft' | 'runways' | 'weather'>,
): GuardResult {
  if (s.ended) return { allowed: false, reason: 'Shift ended.' }
  const blocking = s.aircraft.filter(
    a =>
      occupying(a) ||
      a.pending !== null ||
      crossing(a) ||
      a.state === 'PUSHING_BACK' ||
      (inbound(a) && !isHeliType(a.type) && a.distance < 6 * NM),
  ).length
  if (blocking > 0) {
    return {
      allowed: false,
      reason: `Clear ${blocking} active flight${blocking === 1 ? '' : 's'} (and final < 6 NM) before swapping direction.`,
    }
  }
  const limit = maxTailwindKt(s.weather.surface)
  const windBlocked = s.runways.find(r => -r.headwind < -limit)
  if (windBlocked) {
    return {
      allowed: false,
      reason: `Tailwind ${Math.round(windBlocked.headwind)} kt on ${windBlocked.reciprocal} exceeds ${limit} kt limit.`,
    }
  }
  return { allowed: true, reason: '' }
}

/**
 * Plan a legal step sequence switching a 2+ runway airport into segregated ARR / DEP
 * without ever tripping dual-MIX or temporarily losing all ARR or DEP capacity.
 */
export function planSegregatedPreset(runways: readonly Runway[]): PresetStep[] {
  if (runways.length < 2) return []
  const r0 = runways[0]
  const r1 = runways[1]
  if (r0.active === 'ARR' && r1.active === 'DEP') return []
  // Handle capacity-preserving transitions when both runways currently carry opposite or mixed roles.
  if (r0.active === 'MIX' && r1.active === 'ARR') {
    return [
      { runwayId: r1.id, mode: 'DEP' },
      { runwayId: r0.id, mode: 'ARR' },
    ]
  }
  if (r0.active === 'DEP' && r1.active === 'ARR') {
    return [
      { runwayId: r0.id, mode: 'MIX' },
      { runwayId: r1.id, mode: 'DEP' },
      { runwayId: r0.id, mode: 'ARR' },
    ]
  }
  const targets: PresetStep[] = [
    { runwayId: r0.id, mode: 'ARR' },
    { runwayId: r1.id, mode: 'DEP' },
  ]
  const current = new Map(runways.map(r => [r.id, r.active]))
  const needed = targets.filter(t => current.get(t.runwayId) !== t.mode)
  if (needed.length <= 1) return needed
  return [...needed].sort((a, b) => {
    const aClosed = current.get(a.runwayId) === 'CLOSED' ? 0 : 1
    const bClosed = current.get(b.runwayId) === 'CLOSED' ? 0 : 1
    return aClosed - bClosed
  })
}

/** Human-readable active status label for runway cards. */
export function runwayStatusLabel(r: Runway): { text: string; tone: 'ok' | 'warn' | 'danger' } {
  if (r.active === 'CLOSED' || r.status === 'CLOSED') {
    return { text: 'Closed', tone: 'danger' }
  }
  if (r.status === 'FREE') {
    return { text: 'Clear', tone: 'ok' }
  }
  if (r.status === 'LUAW') {
    return { text: 'LUAW', tone: 'warn' }
  }
  return {
    text: r.status.toLowerCase().replaceAll('_', ' ').replace(/^./, ch => ch.toUpperCase()),
    tone: 'warn',
  }
}
