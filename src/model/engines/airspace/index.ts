import type { ArrivalsEngine, DeparturesEngine, EngineContext } from '../context'
import { createArrivalsEngine } from '../arrivals-engine'
import { createDeparturesEngine } from '../departures-engine'

/**
 * Tier 2 Modular Domain Engine: AirspaceEngine
 *
 * Controls Tier 3 Submodular Engines:
 *   - arrivals   (Director handoffs, ILS/glideslope, 160-to-4 DME, eTBS, go-arounds)
 *   - departures (Line-up, takeoff roll, SID climb, wake timers)
 */
export interface AirspaceEngine {
  readonly arrivals: ArrivalsEngine
  readonly departures: DeparturesEngine
}

export function createAirspaceEngine(ctx: EngineContext): AirspaceEngine {
  const arrivals = createArrivalsEngine(ctx)
  const departures = createDeparturesEngine(ctx)

  return {
    arrivals,
    departures,
  }
}
