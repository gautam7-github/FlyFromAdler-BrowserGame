import type { EngineContext, Flight } from '../context'
import type { Aircraft } from '../../types'

/**
 * Tier 3 Submodular Engine: TurnaroundSubEngine (owned by GateEngine).
 *
 * Orchestrates turnaround ramp stages (chocks, jetbridge docking, deboarding,
 * ground servicing, boarding, bridge retraction, pushback readiness) and emits
 * lifecycle transitions onto the AirportBrain event bus.
 */
export function createTurnaroundSubEngine(ctx: EngineContext) {
  function stage(a: Flight, value: Aircraft['rampStage'], duration = 0) {
    const prev = a.rampStage
    ctx.engines.airportOps.stage(a, value, duration)
    if (prev !== value && a.stand) {
      ctx.bus.emit('TURNAROUND_STAGE_CHANGED', {
        aircraftId: a.id,
        standId: a.stand,
        stage: value,
      })
    }
  }

  function mechanical(a: Flight, value: Aircraft['mechanical'], duration = 0) {
    ctx.engines.airportOps.mechanical(a, value, duration)
  }

  function nextTurn(a: Flight) {
    ctx.engines.airportOps.nextTurn(a)
  }

  function bankReady() {
    return ctx.engines.airportOps.bankReady()
  }

  function startTurn(a: Flight, preflight = false) {
    ctx.engines.airportOps.startTurn(a, preflight)
    if (a.stand) {
      ctx.bus.emit('AIRCRAFT_PARKED', { aircraftId: a.id, standId: a.stand })
    }
  }

  function tickRamp(a: Flight) {
    ctx.engines.airportOps.tickRamp(a)
  }

  return {
    stage,
    mechanical,
    nextTurn,
    bankReady,
    startTurn,
    tickRamp,
  }
}
