import type { EngineContext, GseEngine, SurfaceEngine } from '../context'
import { createSurfaceEngine } from '../surface-engine'
import { createGseEngine } from '../gse-engine'
import { authorizeAirside } from '../../surface/airside'
import { fail, ok } from '../context'
import type { Result } from '../../types'

/**
 * Tier 2 Modular Domain Engine: SurfaceDomainEngine
 *
 * Controls Tier 3 Submodular Engines:
 *   - railRouting      (Taxiway graph pathfinding, hold-shorts, crossings, deadlock recovery)
 *   - gseDispatch      (4 GSE hangars, conserved baggage & fuel trucks on service roads)
 *   - airsideEmergency (HFRS ARFF emergency vehicles & runway inspections)
 */
export interface SurfaceDomainEngine {
  readonly railRouting: SurfaceEngine
  readonly gseDispatch: GseEngine
  readonly airsideEmergency: {
    authorizeCrossing(vehicleId: string): Result
  }
}

export function createSurfaceDomainEngine(ctx: EngineContext): SurfaceDomainEngine {
  const railRouting = createSurfaceEngine(ctx)
  const gseDispatch = createGseEngine(ctx)

  const airsideEmergency = {
    authorizeCrossing(vehicleId: string): Result {
      if (ctx.s.ended || !ctx.s.airside) return fail('No pending vehicle crossing.')
      const reason = authorizeAirside(ctx.s.airside, ctx.s, vehicleId, ctx.engines.comms.log)
      ctx.engines.safety.status()
      return reason ? fail(reason) : ok('Vehicle crossing cleared.')
    },
  }

  return {
    railRouting,
    gseDispatch,
    airsideEmergency,
  }
}
