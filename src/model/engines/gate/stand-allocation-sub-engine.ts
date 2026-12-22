import type { EngineContext, Flight } from '../context'
import type { Runway } from '../../types'

/**
 * Tier 3 Submodular Engine: StandAllocationSubEngine (owned by GateEngine).
 *
 * Encapsulates Heathrow stand availability, release buffers, terminal affinity,
 * and ICAO wingspan compatibility by delegating core allocation primitives
 * through a clean sub-engine boundary.
 */
export function createStandAllocationSubEngine(ctx: EngineContext) {
  function standFree(id: string, own?: Flight): boolean {
    if (own) return ctx.engines.airportOps.standFree(id, own)
    const until = ctx.s.standBuffers?.[id]
    if (until && until > ctx.s.time) return false
    return !ctx.s.aircraft.some(
      a =>
        a.state !== 'HANDED_OFF' &&
        (a.stand === id || a.reservedStand === id || a.nodeId === id || a.routeDestination === id)
    )
  }

  function markReleasedStand(id: string): void {
    ctx.engines.airportOps.markReleasedStand(id)
    ctx.bus.emit('STAND_RELEASED', { standId: id, aircraftId: '' })
  }

  function setupStand(a: Flight, r: Runway): boolean {
    const ok = ctx.engines.airportOps.setupStand(a, r)
    if (ok && a.stand) {
      ctx.bus.emit('AIRCRAFT_PARKED', { aircraftId: a.id, standId: a.stand })
    }
    return ok
  }

  function preAssignStand(a: Flight): string {
    return ctx.engines.gse.preAssignStand(a)
  }

  return {
    standFree,
    markReleasedStand,
    setupStand,
    preAssignStand,
  }
}
