import type { RunwayRole } from '../types'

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

const NM_M = 1852
const DEG_RAD = Math.PI / 180

function makeFix(id: string, bearingDeg: number, distanceNm: number, altitudeFt: number): ArrivalFixSpec {
  const rad = bearingDeg * DEG_RAD
  const d = distanceNm * NM_M
  return {
    id,
    bearingDeg,
    distanceNm,
    altitudeFt,
    x: Math.round(Math.sin(rad) * d),
    y: Math.round(Math.cos(rad) * d),
  }
}

/**
 * 4 fictional ALDER terminal arrival fixes at 14 NM, each 50° clear of
 * extended 08/26 jet centerlines and comfortably inside the 15 NM radar scope.
 */
export const ALDER_ARRIVAL_FIXES: readonly ArrivalFixSpec[] = [
  makeFix('NORMO', 320, 14, 4500),
  makeFix('TIDEW', 40, 14, 4000),
  makeFix('SHORE', 140, 14, 4000),
  makeFix('REEFS', 220, 14, 4500),
]

/** Fictional Alder Estuary departure routes — zero Heathrow SID names. */
export const ALDER_SIDS: Record<string, string[]> = {
  '08L': ['ESTRY1A', 'TIDAL1A', 'REEDY1A', 'GULLS1A'],
  '08R': ['ESTRY1B', 'MARSH1B', 'SHORE1B', 'BEACN1B'],
  '26R': ['MARSH2A', 'SHORE2A', 'BEACN2A', 'TIDAL2A'],
  '26L': ['REEDY2B', 'ESTRY2B', 'GULLS2B', 'MARSH2B'],
}

/**
 * Default Alder flow: North 08L arrivals / South 08R departures.
 * Reversed 26 flow: North 26R arrivals / South 26L departures.
 * Maintenance closes the north strip and runs south strip mixed mode.
 */
export function resolveAlderRunwayRoles(reversed: boolean, maintenance: boolean): RunwayRole[] {
  if (maintenance) return ['CLOSED', 'MIX']
  return reversed ? ['ARR', 'DEP'] : ['ARR', 'DEP']
}
