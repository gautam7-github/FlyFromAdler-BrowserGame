import type { Runway, SimState } from '../types'
import { getAirport } from '../airports'
import { DEG, makeRunways } from './physics'

const runwayPairCache = new Map<string, Runway[]>()

function getAllRunwayEnds(airport: SimState['airport'], maintenance: boolean): Runway[] {
  const hash = (getAirport(airport).data as { layoutHash?: string }).layoutHash ?? ''
  const key = `${airport}:${hash}:${maintenance ? 1 : 0}`
  let list = runwayPairCache.get(key)
  if (!list) {
    list = [
      ...makeRunways(airport, true, maintenance),
      ...makeRunways(airport, false, maintenance),
    ]
    runwayPairCache.set(key, list)
  }
  return list
}

/**
 * Resolve either an active runway end in `s.runways` or its reciprocal end on the
 * same physical strip, populated with live wind components and strip status/wake.
 */
export function resolveRunwayEnd(
  s: Pick<SimState, 'airport' | 'runways' | 'weather' | 'variation'> & { maintenance?: boolean },
  id: string,
): Runway | undefined {
  if (!id) return undefined
  const active = s.runways.find(r => r.id === id)
  if (active) return active
  const base = getAllRunwayEnds(s.airport, !!s.maintenance).find(r => r.id === id)
  if (!base) return undefined
  const r: Runway = { ...base }
  const primary = s.runways.find(x => x.reciprocal === id)
  if (primary) {
    r.wake = primary.wake
    r.status = primary.status
    r.active = primary.active
  }
  const d = (s.weather.windDir + s.variation) * DEG - r.heading
  r.headwind = s.weather.windSpeed * Math.cos(d)
  r.crosswind = s.weather.windSpeed * Math.sin(d)
  return r
}
