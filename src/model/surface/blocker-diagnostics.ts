import type { Aircraft, GraphEdge, GraphNode, SimState } from '../types'
import { delta, range } from '../flight/physics'
import { blastBehind } from './surface-control'

export type BlockerReason =
  | 'NONE'
  | 'LVP_HOLD'
  | 'HOLD_SHORT'
  | 'CROSSING_BLOCK'
  | 'PENDING_AUTHORITY'
  | 'RECOVERY_TOW'
  | 'TURN_WAIT'
  | 'MECHANICAL'
  | 'GSE_SERVICING'
  | 'BLAST_WAIT'
  | 'LEAD_GAP'
  | 'STOPPED_NO_AUTHORITY'

export interface BlockerDiagnostic {
  actorId: string
  reason: BlockerReason
  blockerId?: string
  edgeId?: string
  nodeId?: string
  limitNodeId?: string
  sinceTime: number
  summary: string
  resolution: string
}

export interface SurfaceLookup {
  nodes: ReadonlyMap<string, GraphNode>
  edges: ReadonlyMap<string, GraphEdge>
}

const sepDist = (a: Aircraft, b: Aircraft) =>
  Math.max((a.span + b.span) * 0.5 + 3, (a.length + b.length) * 0.5 + 5)

const followDist = (a: Aircraft, b: Aircraft) => {
  const tailBuffer = b.wake === 'J' ? 24 : b.wake === 'H' ? 18 : 11
  return (a.length + b.length) * 0.5 + tailBuffer
}

function findLeadBlocker(a: Aircraft, state: SimState): { blocker: Aircraft; gapM: number } | null {
  let closest: { blocker: Aircraft; gapM: number } | null = null
  for (const b of state.aircraft) {
    if (b.id === a.id || b.z > 0 || b.state === 'HANDED_OFF' || b.state === 'GO_AROUND') continue
    const d = range(a, b)
    const maxCheck = sepDist(a, b) + 32
    if (d > maxCheck) continue
    const dx = b.x - a.x
    const dy = b.y - a.y
    const ahead = dx * Math.sin(a.track) + dy * Math.cos(a.track)
    if (ahead <= 0.5) continue
    const aligned = Math.cos(a.track - b.heading) > 0.57
    const req = aligned ? followDist(a, b) : sepDist(a, b)
    if (d > req + 14) continue
    const lat = Math.sqrt(Math.max(0, d * d - ahead * ahead))
    if (lat >= req + 4) continue
    const gapM = Math.max(0, Math.round(d - req))
    if (!closest || d < range(a, closest.blocker)) {
      closest = { blocker: b, gapM }
    }
  }
  return closest
}

/**
 * Pure read-only wait-for diagnostic explaining why a surface aircraft is stationary:
 * who is blocking it, where, and what operational action can resolve it.
 * Does not mutate simulation state or reservations.
 */
export function diagnoseSurfaceBlocker(
  state: SimState,
  aircraftId: string,
  surface?: SurfaceLookup,
): BlockerDiagnostic | null {
  const a = state.aircraft.find(x => x.id === aircraftId)
  if (!a) return null

  const base = {
    actorId: a.id,
    edgeId: a.edgeId || undefined,
    nodeId: a.nodeId || undefined,
    limitNodeId: a.clearanceLimitNodeId || undefined,
    sinceTime: a.since,
  }

  if (a.z > 0 || a.gs > 0.5) {
    return {
      ...base,
      reason: 'NONE',
      summary: a.z > 0 ? 'Airborne' : 'Moving on surface',
      resolution: 'No surface blocker.',
    }
  }

  if (a.recoveryTow?.engaged || a.recoveryTow?.mode === 'ATC_REVERSE') {
    const blocker = state.aircraft.find(x => x.id === a.recoveryTow?.blockerId)
    const label = blocker?.callsign ?? a.recoveryTow.blockerId
    return {
      ...base,
      reason: 'RECOVERY_TOW',
      blockerId: a.recoveryTow.blockerId,
      summary:
        a.recoveryTow.mode === 'ATC_REVERSE'
          ? 'Reversing with tug and rear escort'
          : `Recovery tug reversing clear of ${label}`,
      resolution: 'Await tug disconnect once clear of the conflict pocket.',
    }
  }

  if (a.lvpHold) {
    return {
      ...base,
      reason: 'LVP_HOLD',
      nodeId: a.lvpHold,
      summary: `Holding at CAT II/III bar (${a.lvpHold}) for runway ${a.crossRunway || a.runway}`,
      resolution: 'Maintain LVP hold until runway is clear and Tower issues crossing or line-up clearance.',
    }
  }

  if (a.state === 'PARKED_AT_STAND') {
    const activeGse = state.gse?.vehicles.find(
      v =>
        v.flightId === a.id &&
        (v.state === 'DEBOARDING_BAGS' || v.state === 'LOADING_BAGS' || v.state === 'FUELING'),
    )
    if (activeGse) {
      return {
        ...base,
        reason: 'GSE_SERVICING',
        blockerId: activeGse.id,
        summary: `Parked at ${a.stand || a.nodeId}; ${activeGse.id} is ${activeGse.state.toLowerCase().replaceAll('_', ' ')}`,
        resolution: `Wait for ${activeGse.id} to finish and disconnect before pushback.`,
      }
    }
  }

  if (a.pending) {
    return {
      ...base,
      reason: 'PENDING_AUTHORITY',
      summary: `Awaiting crew/readback completion for pending "${a.pending}" instruction`,
      resolution: 'Allow radio readback and brake-release delay to finish.',
    }
  }

  if (a.mechanical && a.mechanical !== 'STABILISING' && a.mechanical !== 'TOGA') {
    return {
      ...base,
      reason: 'MECHANICAL',
      summary: `Holding for ${a.mechanical.toLowerCase().replaceAll('_', ' ')}`,
      resolution: 'Wait for mechanical release timer to complete.',
    }
  }

  if (a.state === 'HOLD_SHORT') {
    const rwy = a.crossRunway || a.runway
    const edge = a.edgeId && surface ? surface.edges.get(a.edgeId) : undefined
    const node = a.nodeId && surface ? surface.nodes.get(a.nodeId) : undefined
    const loc = node?.hold || a.hold || a.nodeId || edge?.name || rwy
    if (a.crossRunway) {
      const crossingOccupant = state.airside?.vehicles.find(
        v => v.stage === 'CROSSING' && v.runway === a.crossRunway,
      )
      if (crossingOccupant) {
        return {
          ...base,
          reason: 'CROSSING_BLOCK',
          blockerId: crossingOccupant.id,
          summary: `Holding short runway ${rwy} at ${loc}; ${crossingOccupant.name} crossing`,
          resolution: `Issue crossing clearance after ${crossingOccupant.name} reports vacated.`,
        }
      }
    }
    return {
      ...base,
      reason: 'HOLD_SHORT',
      summary: `Holding short runway ${rwy} at ${loc}${a.towerContactDue ? ' (awaiting Ground → Tower handoff)' : ''}`,
      resolution: a.crossRunway
        ? `Verify runway ${rwy} is clear and issue cross clearance.`
        : a.towerContactDue
          ? `Hand off ${a.callsign} from Ground to Tower before issuing line-up or takeoff clearance.`
          : `Verify runway ${rwy} is clear and issue line up or takeoff clearance.`,
    }
  }

  const lead = findLeadBlocker(a, state)
  if (lead) {
    const b = lead.blocker
    const headingDiffDeg = Math.round((Math.abs(delta(a.track - b.heading)) * 180) / Math.PI)
    const relation = headingDiffDeg < 55 ? 'ahead' : headingDiffDeg > 125 ? 'opposing' : 'crossing'
    return {
      ...base,
      reason: 'LEAD_GAP',
      blockerId: b.id,
      edgeId: a.edgeId || b.edgeId || undefined,
      summary: `Stopped behind ${relation} ${b.callsign} (${lead.gapM} m margin${b.edgeId ? ` on ${b.edgeId}` : ''})`,
      resolution:
        relation === 'ahead'
          ? `Clear ${b.callsign} onward so headway re-opens.`
          : `Hold or clear ${b.callsign}; if deadlocked nose-to-nose/crossing, recovery tug engages after 6 s.`,
    }
  }

  if (a.span < 24 && state.aircraft.some(b => b.id !== a.id && blastBehind(b, a))) {
    const heavyLead = state.aircraft.find(b => b.id !== a.id && blastBehind(b, a))
    return {
      ...base,
      reason: 'BLAST_WAIT',
      blockerId: heavyLead?.id,
      summary: `Holding for jet blast behind ${heavyLead?.callsign ?? 'heavy traffic'}`,
      resolution: 'Wait for heavy aircraft to clear ahead before resuming taxi.',
    }
  }

  if (a.authority && a.parkingBrake) {
    if (a.clearanceLimitNodeId && a.nodeId === a.clearanceLimitNodeId) {
      return {
        ...base,
        reason: 'STOPPED_NO_AUTHORITY',
        summary: `Reached clearance limit ${a.clearanceLimitNodeId}`,
        resolution: 'Issue onward taxi clearance or hold instruction.',
      }
    }
    return {
      ...base,
      reason: 'TURN_WAIT',
      summary: `Paused on turn or speed limit${a.edgeId ? ` at ${a.edgeId}` : ''}`,
      resolution: 'Aircraft resumes automatically once nosewheel turn completes.',
    }
  }

  if (!a.authority) {
    return {
      ...base,
      reason: 'STOPPED_NO_AUTHORITY',
      summary: `No active movement authority (${a.state})`,
      resolution:
        a.state === 'HOLD_AFTER_VACATE'
          ? 'Hand off to Ground or issue taxi-in clearance.'
          : 'Issue pushback, taxi, or crossing clearance.',
    }
  }

  return {
    ...base,
    reason: 'NONE',
    summary: 'Ready to move',
    resolution: 'No surface blocker detected.',
  }
}
