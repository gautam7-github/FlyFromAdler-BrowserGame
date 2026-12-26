import type { EngineContext, Flight } from '../context'
import type { GateRecord, GateSystemState, JetbridgeArm, RampStage } from '../../types'
import { standService } from '../../surface/ramp'
import { evaluateVdgsStage } from '../03-gate-turnaround/vdgs-marshalling-sub'

const DOCKED_STAGES = new Set<RampStage>([
  'DEBOARDING',
  'GROUND_SERVICING',
  'FUEL_DELAY',
  'FUEL_SPILL',
  'DISPATCH_WAIT',
  'SERVICE_CLEAR',
  'BOARDING_AND_LOAD',
])

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v)

/**
 * Tier 3 Submodular Engine: JetbridgeSubEngine (owned by GateEngine).
 *
 * Models every physically installed jetbridge arm (L1 / L2) independently on
 * every contact stand via a deterministic finite-state machine:
 *   RETRACTED -> EXTENDING -> DOCKED -> RETRACTING -> RETRACTED
 *
 * Physical invariant:
 *   `gate.bridges.length === gate.installedBridges` ALWAYS.
 *   When a narrowbody (wake M/L) parks at a dual-bridge stand, Arm 0 (L1) docks
 *   while Arm 1 (L2) stays physically present in RETRACTED (extension = 0).
 *   When a widebody (wake H/J) parks at a dual-bridge stand, BOTH Arm 0 (L1)
 *   and Arm 1 (L2) extend and dock with a realistic 15% stagger on L2.
 */
export function createJetbridgeSubEngine(ctx: EngineContext) {
  function ensureGateSystem(): GateSystemState {
    if (!ctx.s.gates) {
      ctx.s.gates = { gates: {} }
    }
    return ctx.s.gates
  }

  function buildInitialBridges(installed: 0 | 1 | 2): JetbridgeArm[] {
    const arms: JetbridgeArm[] = []
    for (let i = 0; i < installed; i++) {
      arms.push({
        armIndex: i as 0 | 1,
        door: i === 0 ? 'L1' : 'L2',
        state: 'RETRACTED',
        extension: 0,
        active: false,
      })
    }
    return arms
  }

  function initAllGates() {
    const sys = ensureGateSystem()
    sys.gates = {}
    for (const node of ctx.surface.servedStands) {
      const remoteOps = node.kind === 'REMOTE_BAY' && node.remoteOps === true
      const isMarsChild = !!node.marsGroup && node.maxCode === 'C'
      const installed: 0 | 1 | 2 = remoteOps || isMarsChild || node.bridges === 0 ? 0 : node.bridges === 2 ? 2 : 1
      sys.gates[node.id] = {
        standId: node.id,
        terminal: node.terminal ?? (remoteOps ? 'Remote Apron' : 'Apron'),
        maxCode: node.maxCode ?? 'C',
        remoteOps,
        installedBridges: installed,
        status: 'AVAILABLE',
        bridges: buildInitialBridges(installed),
        vdgsState: 'OFF',
      }
    }
  }

  function syncStand(standId: string, aircraft?: Flight) {
    const sys = ensureGateSystem()
    const gate: GateRecord | undefined = sys.gates[standId]
    if (!gate) return

    const node = ctx.surface.nodes.get(standId)

    // Ensure physical bridge count NEVER mutates regardless of aircraft type
    if (gate.bridges.length !== gate.installedBridges) {
      gate.bridges = buildInitialBridges(gate.installedBridges)
    }

    if (!aircraft || aircraft.state === 'HANDED_OFF') {
      // No aircraft parked at this stand — all physical bridges remain retracted
      for (const arm of gate.bridges) {
        arm.active = false
        arm.state = 'RETRACTED'
        arm.extension = 0
      }
      return
    }

    const parked = aircraft.state === 'PARKED_AT_STAND'
    if (!parked || gate.remoteOps || gate.installedBridges === 0) {
      for (const arm of gate.bridges) {
        arm.active = false
        arm.state = 'RETRACTED'
        arm.extension = 0
      }
      return
    }

    // Strategy: widebodies use up to 2 bridges (L1 + L2); narrowbodies use only Arm 0 (L1)
    const requiredCount = standService(node, aircraft).bridges
    const stage = aircraft.rampStage
    const progress =
      aircraft.rampUntil > aircraft.rampSince
        ? clamp01((ctx.s.time - aircraft.rampSince) / (aircraft.rampUntil - aircraft.rampSince))
        : 1

    const needsDual = requiredCount === 2

    for (const arm of gate.bridges) {
      const assigned = arm.armIndex < requiredCount
      arm.active = assigned

      if (!assigned) {
        // Crucial invariant: unused physical bridge stays parked/retracted, NEVER vanishes
        arm.state = 'RETRACTED'
        arm.extension = 0
        continue
      }

      // Subtle realistic 15% stagger on L2 arm for dual-bridge docking (widebodies & A321/B752)
      const stagger = needsDual && arm.armIndex === 1 ? 0.15 : 0

      if (stage && DOCKED_STAGES.has(stage)) {
        arm.state = 'DOCKED'
        arm.extension = 1
      } else if (stage === 'BRIDGE_EXTENDING') {
        const ext = stagger > 0 ? clamp01((progress - stagger) / (1 - stagger)) : progress
        arm.extension = ext
        arm.state = ext >= 0.999 ? 'DOCKED' : 'EXTENDING'
      } else if (stage === 'BRIDGE_RETRACTING') {
        // L2 retracts slightly ahead of L1
        const ret =
          stagger > 0
            ? clamp01(1 - progress / (1 - stagger))
            : clamp01(1 - progress)
        arm.extension = ret
        arm.state = ret <= 0.001 ? 'RETRACTED' : 'RETRACTING'
      } else {
        arm.state = 'RETRACTED'
        arm.extension = 0
      }
    }
  }

  function allRetracted(standId: string): boolean {
    const gate = ctx.s.gates?.gates[standId]
    if (!gate) return true
    return gate.bridges.every(arm => arm.state === 'RETRACTED' && arm.extension <= 0.001)
  }

  function activeBridgeCount(standId: string): 0 | 1 | 2 {
    const gate = ctx.s.gates?.gates[standId]
    if (!gate) return 0
    const active = gate.bridges.filter(arm => arm.active).length
    return (active >= 2 ? 2 : active === 1 ? 1 : 0) as 0 | 1 | 2
  }

  function tick() {
    const sys = ensureGateSystem()
    if (!Object.keys(sys.gates).length) initAllGates()

    // Map each stand to its current claiming/occupying aircraft in a single O(N) pass
    const occupyingByStand = new Map<string, Flight>()
    const reservedByStand = new Map<string, Flight>()
    const inboundByStand = new Map<string, Flight>()

    for (const a of ctx.s.aircraft) {
      if (a.state === 'HANDED_OFF') continue
      if (a.stand && (a.state === 'PARKED_AT_STAND' || a.state === 'PUSHING_BACK')) {
        occupyingByStand.set(a.stand, a)
      } else if (a.reservedStand) {
        reservedByStand.set(a.reservedStand, a)
      } else if (a.routeDestination && sys.gates[a.routeDestination]) {
        inboundByStand.set(a.routeDestination, a)
      }
    }

    for (const standId of Object.keys(sys.gates)) {
      const gate = sys.gates[standId]
      const occupant = occupyingByStand.get(standId)
      const reserver = reservedByStand.get(standId)
      const inbound = inboundByStand.get(standId)

      const prevRetracted = gate.bridges.every(b => b.state === 'RETRACTED')

      if (occupant) {
        gate.occupiedBy = occupant.id
        gate.reservedBy = undefined
        const vdgs = evaluateVdgsStage(gate, occupant, false, 0)
        gate.vdgsStage = vdgs.stage
        gate.vdgsExpectedType = vdgs.expectedType
        gate.vdgsMarshallerFallback = vdgs.marshallerFallback
        if (occupant.state === 'PUSHING_BACK') {
          gate.status = 'PUSHBACK'
          gate.vdgsState = 'OFF'
          gate.vdgsStage = 'OFF'
        } else if (occupant.rampStage === 'READY_FOR_PUSHBACK') {
          gate.status = 'READY'
          gate.vdgsState = 'OK'
        } else {
          gate.status = 'TURNAROUND'
          gate.vdgsState = vdgs.legacyState
        }
        syncStand(standId, occupant)

        const nowRetracted = gate.bridges.every(b => b.state === 'RETRACTED')
        if (!prevRetracted && nowRetracted) {
          ctx.bus.emit('BRIDGE_RETRACTED', { standId, aircraftId: occupant.id })
        }
      } else if (inbound) {
        gate.occupiedBy = undefined
        gate.reservedBy = inbound.id
        gate.status = 'OCCUPIED'
        const standNode = ctx.surface.nodes.get(standId)
        const distM = standNode ? Math.hypot(inbound.x - standNode.x, inbound.y - standNode.y) : 90
        const eraObstructed =
          !!standNode &&
          !!ctx.s.gse?.vehicles.some(
            v =>
              v.state !== 'PARKED_IN_HANGAR' &&
              v.flightId !== inbound.id &&
              Math.hypot(v.x - standNode.x, v.y - standNode.y) < 22
          )
        const vdgs = evaluateVdgsStage(gate, inbound, eraObstructed, distM)
        gate.vdgsState = vdgs.legacyState
        gate.vdgsStage = vdgs.stage
        gate.vdgsExpectedType = vdgs.expectedType
        gate.vdgsMarshallerFallback = vdgs.marshallerFallback
        syncStand(standId, undefined)
      } else if (reserver) {
        gate.occupiedBy = undefined
        gate.reservedBy = reserver.id
        gate.status = 'RESERVED'
        gate.vdgsState = 'OFF'
        gate.vdgsStage = 'OFF'
        gate.vdgsExpectedType = reserver.type
        gate.vdgsMarshallerFallback = false
        syncStand(standId, undefined)
      } else {
        gate.occupiedBy = undefined
        gate.reservedBy = undefined
        gate.status = 'AVAILABLE'
        gate.vdgsState = 'OFF'
        gate.vdgsStage = 'OFF'
        gate.vdgsExpectedType = ''
        gate.vdgsMarshallerFallback = false
        syncStand(standId, undefined)
      }
    }
  }

  return {
    initAllGates,
    syncStand,
    allRetracted,
    activeBridgeCount,
    tick,
  }
}
