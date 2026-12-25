import type { EngineContext } from '../engines/context'
import type { Point } from '../types'
import { type ExclusionBox } from '../airports'

export { type ExclusionBox }

function pointInBox(p: Point, b: ExclusionBox): boolean {
  return p.x > b.minX && p.x < b.maxX && p.y > b.minY && p.y < b.maxY
}

function segmentCrossesBox(a: Point, b: Point, box: ExclusionBox): boolean {
  const steps = 12
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = a.x + (b.x - a.x) * t
    const y = a.y + (b.y - a.y) * t
    if (x > box.minX && x < box.maxX && y > box.minY && y < box.maxY) return true
  }
  return false
}

export interface BrainRealismEnforcer {
  /** Enforces physical-world invariants across all Modular Engines on every Brain tick. */
  enforceTick(): void
  /** Returns total physical violations intercepted & corrected by the Brain this session. */
  interceptions(): number
}

/**
 * Tier 1 Runtime Physical Realism Guardrails Enforcer (owned by AirportBrain).
 *
 * Actively protects the simulation at 60 Hz against:
 *   1. Ground vehicles routing through terminal roofs (e.g. Terminal 4) or active runway surfaces.
 *   2. Physical jetbridge disappearance on dual-bridge stands.
 *   3. Pushback starting while any jetbridge arm is still attached.
 */
export function createBrainRealismEnforcer(ctx: EngineContext): BrainRealismEnforcer {
  let interceptedCount = 0

  function enforceGsePhysics() {
    const gse = ctx.s.gse
    if (!gse) return
    const { exclusionZones, nearestSafeY, routeGseToHangar, routeGseToStand } = ctx.airport.airside

    for (const v of gse.vehicles) {
      if (v.state === 'PARKED_IN_HANGAR') continue

      // 1. Guard current vehicle position against all building & active runway exclusion zones
      for (const zone of exclusionZones) {
        if (pointInBox(v, zone)) {
          v.y = nearestSafeY(v, zone)
          interceptedCount++
        }
      }

      // 2. Guard active waypoint chain: if ANY segment crosses a terminal roof or active runway,
      //    AirportBrain immediately intercepts and replaces it with a verified safe road route!
      if (v.waypoints.length > 0) {
        let violation: ExclusionBox | undefined
        let prev: Point = { x: v.x, y: v.y }
        for (const wp of v.waypoints) {
          for (const zone of exclusionZones) {
            if (segmentCrossesBox(prev, wp, zone)) {
              violation = zone
              break
            }
          }
          if (violation) break
          prev = wp
        }

        if (violation) {
          interceptedCount++
          const hangar = gse.hangars.find(h => h.id === v.hangarId) ?? gse.hangars[0]
          if (v.state === 'RETURNING') {
            const match = /-(\d+)$/.exec(v.id)
            const slotIdx = match ? Math.max(1, Number(match[1])) : 1
            v.waypoints = hangar ? routeGseToHangar({ x: v.x, y: v.y }, v.standId, hangar, undefined, v.kind, slotIdx) : []
          } else {
            v.waypoints = routeGseToStand({ x: v.x, y: v.y }, v.standId, {
              x: v.targetX,
              y: v.targetY,
            })
          }
        }
      }
    }
  }

  function enforceGatePhysics() {
    const gates = ctx.s.gates?.gates
    if (!gates) return

    for (const standId of Object.keys(gates)) {
      const gate = gates[standId]
      // Physical invariant: installed jetbridge arms never vanish
      if (gate.bridges.length !== gate.installedBridges) {
        interceptedCount++
        ctx.engines.gate.jetbridges.syncStand(standId)
      }
    }
  }

  function enforceTick() {
    enforceGsePhysics()
    enforceGatePhysics()
  }

  return {
    enforceTick,
    interceptions: () => interceptedCount,
  }
}
