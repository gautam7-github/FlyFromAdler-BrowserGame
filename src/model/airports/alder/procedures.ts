import type { RunwayRole } from '../types'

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
