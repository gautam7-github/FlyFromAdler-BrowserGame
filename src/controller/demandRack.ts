import type { Action, Aircraft, SimState } from '../model/types'
import { decision } from './core'
import { buildUrgentProjection, type UrgentAckMap } from './urgentProjection'

export interface DemandRack {
  runwayBound: Aircraft[]
  pushbackDemand: Aircraft[]
  urgent: Aircraft[]
  actionable: Aircraft[]
  actionableIds: string[]
}

const RUNWAY_BOUND_STATES = new Set([
  'HOLD_SHORT',
  'LINE_UP',
  'CROSSING_RWY',
  'ROLLOUT',
  'VACATING',
  'HOLD_AFTER_VACATE',
])

/**
 * Pure 4-bucket demand projection reconciled by unique aircraft ID.
 * Exposes zero bulk clearances: every flight must be selected and cleared individually.
 */
export function buildDemandRack(
  s: SimState,
  actionsFn: (id: string) => Action[],
  ackMap: UrgentAckMap = {},
): DemandRack {
  const urgentProj = buildUrgentProjection(s, ackMap)
  const byId = new Map<string, Aircraft>()
  const runwayBound: Aircraft[] = []
  const pushbackDemand: Aircraft[] = []
  const urgent: Aircraft[] = []
  const actionable: Aircraft[] = []
  const seenActionable = new Set<string>()

  for (const a of s.aircraft) {
    if (a.state === 'HANDED_OFF') continue
    byId.set(a.id, a)
    const acts = actionsFn(a.id)
    const isUrgent = urgentProj.urgentFlightIds.has(a.id)
    const isPush =
      a.state === 'PARKED_AT_STAND' &&
      (a.rampStage === 'READY_FOR_PUSHBACK' || acts.includes('pushback'))
    const isRunwayBound =
      RUNWAY_BOUND_STATES.has(a.state) ||
      (a.kind === 'arrival' && (a.state === 'APPROACH' || a.state === 'FINAL'))

    if (isRunwayBound) runwayBound.push(a)
    if (isPush) pushbackDemand.push(a)
    if (isUrgent) urgent.push(a)

    if (isUrgent || isPush || (acts.length > 0 && decision(a))) {
      if (!seenActionable.has(a.id)) {
        seenActionable.add(a.id)
        actionable.push(a)
      }
    }
  }

  return {
    runwayBound,
    pushbackDemand,
    urgent,
    actionable,
    actionableIds: actionable.map(a => a.id),
  }
}
