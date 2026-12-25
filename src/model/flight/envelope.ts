import type { Aircraft, Weather } from '../types'
import { DEG, FT, G, KT, NM, perf } from './physics'

export interface SpeedEnvelope {
  minKt: number
  maxKt: number
}

/**
 * Computes the safe low-altitude (<= 10,000 ft) indicated airspeed envelope
 * for a given airframe based on `perf[type]` approach speed and aircraft class.
 */
export function feasibleSpeedRange(type: string): SpeedEnvelope {
  const p = perf[type]
  const vappKt = p ? p.vapp * (3600 / NM) : 135
  const minKt = Math.max(55, Math.round(vappKt - (type === 'C172' ? 8 : 10)))
  const maxKt =
    type === 'C172'
      ? 130
      : type === 'AT76' || type === 'DH8D'
        ? 210
        : type === 'C510'
          ? 220
          : 250
  return { minKt, maxKt }
}

/** Returns empty string if the requested airspeed is feasible, else a pilot "Unable, ..." message. */
export function checkSpeedFeasibility(a: Aircraft, requestedKt: number): string {
  if (a.z <= 0 || a.state === 'FLARE') return 'Unable, aircraft not airborne in maneuvering phase.'
  if (!Number.isFinite(requestedKt) || requestedKt <= 0) return 'Unable, specify a valid airspeed in knots.'
  if ((a.state === 'APPROACH' || a.state === 'FINAL') && a.distance < 4 * NM) {
    return 'Unable, inside 4 DME — stabilized for landing.'
  }
  if ((a.state === 'CLIMB_OUT' || a.state === 'GO_AROUND') && a.z < 400 * FT) {
    return 'Unable, below 400 feet in initial climb.'
  }
  const { minKt, maxKt } = feasibleSpeedRange(a.type)
  if (requestedKt < minKt) {
    return `Unable, ${Math.round(requestedKt)} kt is below minimum safe speed (${minKt} kt) for ${a.type}.`
  }
  if (requestedKt > maxKt) {
    return `Unable, ${Math.round(requestedKt)} kt exceeds ${maxKt} kt limit for ${a.type}.`
  }
  return ''
}

/** Returns empty string if the requested altitude (feet AMSL) is feasible, else a pilot "Unable, ..." message. */
export function checkAltitudeFeasibility(a: Aircraft, requestedFt: number): string {
  if (a.z <= 0 || a.state === 'FLARE') return 'Unable, aircraft not airborne in maneuvering phase.'
  if (!Number.isFinite(requestedFt) || requestedFt <= 0) return 'Unable, specify a valid altitude in feet.'
  if (requestedFt > 10000) {
    return `Unable, ${Math.round(requestedFt)} ft exceeds tower airspace ceiling (10,000 ft).`
  }
  if (a.state === 'APPROACH' || a.state === 'FINAL') {
    if (a.distance < 4 * NM) {
      return 'Unable, inside 4 DME — established on final glideslope.'
    }
    if (a.cleared && a.distance < 6 * NM) {
      return 'Unable, cleared to land on glideslope.'
    }
    if (requestedFt < 1500) {
      return `Unable, ${Math.round(requestedFt)} ft is below minimum approach altitude (1,500 ft).`
    }
    return ''
  }
  // CLIMB_OUT / GO_AROUND
  if (requestedFt < 1000) {
    return `Unable, ${Math.round(requestedFt)} ft is below minimum safe altitude (1,000 ft).`
  }
  if (a.z < 1200 * FT && requestedFt < Math.round(a.z / FT) - 200) {
    return 'Unable, maintaining initial climb safety.'
  }
  return ''
}

export interface VectorLockState {
  speedLocked: boolean
  altLocked: boolean
  altFloorFt: number
  speedReason: string
  altReason: string
}

/** Shared single-source-of-truth UI & ATC lock state matching checkSpeed/checkAltitudeFeasibility. */
export function getVectorLockState(a: Aircraft): VectorLockState {
  const onApproach = a.state === 'APPROACH' || a.state === 'FINAL'
  const altFloorFt = onApproach ? 1500 : 1000
  if (a.z <= 0 || a.state === 'FLARE') {
    return { speedLocked: true, altLocked: true, altFloorFt, speedReason: 'On ground', altReason: 'On ground' }
  }
  if (onApproach && a.distance < 4 * NM) {
    return {
      speedLocked: true,
      altLocked: true,
      altFloorFt,
      speedReason: 'Stabilized < 4 DME',
      altReason: 'GS locked (< 4 DME)',
    }
  }
  if (onApproach && a.cleared && a.distance < 6 * NM) {
    return {
      speedLocked: false,
      altLocked: true,
      altFloorFt,
      speedReason: '',
      altReason: 'GS locked (cleared)',
    }
  }
  if ((a.state === 'CLIMB_OUT' || a.state === 'GO_AROUND') && a.z < 400 * FT) {
    return {
      speedLocked: true,
      altLocked: false,
      altFloorFt,
      speedReason: 'Below 400 ft',
      altReason: '',
    }
  }
  return { speedLocked: false, altLocked: false, altFloorFt, speedReason: '', altReason: '' }
}

/** Exact minimum safe approach speed target (kt) matching arrivals-engine.ts. */
export function computeMinApproachKt(a: Aircraft, weather: Pick<Weather, 'gust' | 'windSpeed'>): number {
  const p = perf[a.type]
  const base = p ? p.vapp : 135 * (NM / 3600)
  const v = base + Math.max(0, weather.gust - weather.windSpeed) * KT * 0.5 + (a.approachMargin ?? 0) * KT
  return Math.round(v / KT)
}

/** Exact 360° holding/extend orbit track distance (NM) matching session-engine.ts. */
export function computeExtendNm(a: Aircraft): number {
  const radius = Math.max(a.gs, 220 * KT) ** 2 / (G * Math.tan(25 * DEG))
  return Math.round(((2 * Math.PI * radius) / NM) * 10) / 10
}

export type FuelTier = 'normal' | 'low' | 'min' | 'mayday'

/** Operational fuel urgency tiers aligned with Minimum fuel (< 600 s) & MAYDAY fuel (< 180 s). */
export function getFuelTier(fuelSec: number): FuelTier {
  if (fuelSec < 180) return 'mayday'
  if (fuelSec < 600) return 'min'
  if (fuelSec < 1200) return 'low'
  return 'normal'
}
