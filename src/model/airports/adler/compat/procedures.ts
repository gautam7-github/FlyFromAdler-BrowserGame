import type { RunwayRole } from '../../types'
import { adlerAirport, adlerTemplatePack } from '../pack'

export interface ArrivalFixSpec {
  id: string
  /** True bearing from ARP in degrees (0 = N, 90 = E). */
  bearingDeg: number
  /** Distance from ARP in nautical miles (inside 15 NM radar scope). */
  distanceNm: number
  /** Initial check-in altitude in feet AMSL (at or above night joining floor). */
  altitudeFt: number
  /** World coordinates in metres relative to ARP (0, 0). */
  x: number
  y: number
}

/** 4 fictional ADLER terminal arrival fixes at 14 NM, loaded from procedures.json. */
export const ADLER_ARRIVAL_FIXES: readonly ArrivalFixSpec[] =
  (adlerTemplatePack.procedures?.arrivalFixes ?? []) as ArrivalFixSpec[]

/** Fictional Alder Estuary departure routes with custom SID names, loaded from procedures.json. */
export const ADLER_SIDS: Record<string, string[]> = adlerTemplatePack.procedures?.sids ?? {}

/**
 * Default Alder flow: North 08L arrivals / South 08R departures.
 * Reversed 26 flow: North 26R arrivals / South 26L departures.
 * Maintenance closes the north strip and runs south strip mixed mode.
 */
export function resolveAdlerRunwayRoles(reversed: boolean, maintenance: boolean): RunwayRole[] {
  return adlerAirport.resolveRunwayRoles(reversed, maintenance)
}
