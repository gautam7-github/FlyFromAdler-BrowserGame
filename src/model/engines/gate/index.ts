import type { EngineContext, GateEngineFacade } from '../context'
import { createJetbridgeSubEngine } from './jetbridge-sub-engine'
import { createStandAllocationSubEngine } from './stand-allocation-sub-engine'
import { createTurnaroundSubEngine } from './turnaround-sub-engine'

/**
 * Tier 2 Modular Domain Engine: GateEngine
 *
 * Owns and orchestrates three Tier 3 Submodular Engines:
 *   1. StandAllocationSubEngine (stand fit, affinity, reservations, release buffers)
 *   2. JetbridgeSubEngine       (per-arm L1/L2 FSM; physical bridges never vanish)
 *   3. TurnaroundSubEngine      (ramp stages, VDGS state, pushback readiness)
 */
export function createGateEngine(ctx: EngineContext): GateEngineFacade {
  const allocation = createStandAllocationSubEngine(ctx)
  const jetbridges = createJetbridgeSubEngine(ctx)
  const turnaround = createTurnaroundSubEngine(ctx)

  return {
    allocation,
    jetbridges,
    turnaround,
    initGates() {
      jetbridges.initAllGates()
      jetbridges.tick()
    },
    tick() {
      jetbridges.tick()
    },
  }
}
