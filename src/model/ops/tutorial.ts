import { FT } from '../flight/physics'
import type { Action, Options, RampStage, SimState } from '../types'
import type { TurnTask } from '../surface/ramp'

export const TUTORIAL_STAND_ID = 'B07'
export const TUTORIAL_RUNWAY_ARR = '26R'
export const TUTORIAL_START_NM = 4.5
export const TUTORIAL_TOTAL_STEPS = 9

export const TUTORIAL_OPTIONS: Options = {
  airport: 'ADLER',
  mode: 'shift',
  difficulty: 'practice',
  duration: 60,
  preset: 'calm',
  seed: 'TUTOR001',
  traffic: 0,
  trafficDensity: 'light',
  turnaroundRate: 1,
  tutorial: true,
}

/**
 * Conserved tutorial turnaround (~105 sim-s): preserves every real ramp phase
 * (shutdown, jetbridge extend, deboard, servicing, service clear, boarding, retract)
 * while letting a first-run player watch the full turnaround quickly.
 */
export const TUTORIAL_TURNAROUND_PLAN: readonly TurnTask[] = [
  { stage: 'PARKING_SHUTDOWN', seconds: 5 },
  { stage: 'BRIDGE_EXTENDING', seconds: 12 },
  { stage: 'DEBOARDING', seconds: 18 },
  { stage: 'GROUND_SERVICING', seconds: 35 },
  { stage: 'SERVICE_CLEAR', seconds: 8 },
  { stage: 'BOARDING_AND_LOAD', seconds: 18 },
  { stage: 'BRIDGE_RETRACTING', seconds: 9 },
]

export function tutorialTurnaroundPlan(): TurnTask[] {
  return TUTORIAL_TURNAROUND_PLAN.map(task => ({ ...task }))
}

export function tutorialGseRateMultiplier(isTutorial: boolean): number {
  return isTutorial ? 4 : 1
}

export type TutorialStepId =
  | 'CLEAR_LAND'
  | 'WRONG_RWY'
  | 'PENDING_TX'
  | 'LANDING_AUTO'
  | 'GO_AROUND'
  | 'CONTACT_GND'
  | 'TAXI_IN'
  | 'TAXI_IN_AUTO'
  | 'TURNAROUND'
  | 'PUSHBACK'
  | 'PUSHBACK_AUTO'
  | 'TAXI_OUT'
  | 'TAXI_OUT_AUTO'
  | 'CONTACT_TWR'
  | 'LINE_UP'
  | 'LINE_UP_AUTO'
  | 'TAKEOFF'
  | 'TAKEOFF_AUTO'
  | 'HANDOFF_DEP'
  | 'COMPLETE'
  | 'FAILED'

export interface TutorialView {
  id: TutorialStepId
  step: number
  total: number
  title: string
  instruction: string
  targetId?: string
  callsign?: string
  action?: Action
  actionArg?: string
  actionLabel?: string
  autoSpeed: number
  waiting: boolean
  complete?: boolean
  failed?: boolean
  recovery?: 'REASSIGN' | 'REJOIN'
}

const RAMP_DESCRIPTIONS: Partial<Record<Exclude<RampStage, null>, string>> = {
  PARKING_SHUTDOWN: 'Chocks in and engines shutting down.',
  BRIDGE_EXTENDING: 'Jetbridge extending to door L1.',
  DEBOARDING: 'Passengers deboarding.',
  GROUND_SERVICING: 'Baggage and fuel servicing at stand.',
  SERVICE_CLEAR: 'Ground vehicles clearing stand.',
  BOARDING_AND_LOAD: 'Outbound passengers boarding.',
  BRIDGE_RETRACTING: 'Jetbridge retracting before pushback.',
}

function isInbound(state: SimState['aircraft'][number]['state'], kind: string): boolean {
  return kind === 'arrival' && (state === 'APPROACH' || state === 'FINAL' || state === 'FLARE')
}

function derivePendingStep(a: SimState['aircraft'][number]): number {
  if (isInbound(a.state, a.kind) || a.state === 'ROLLOUT' || a.state === 'VACATING') return 1
  if (a.state === 'HOLD_AFTER_VACATE' && a.groundContactDue) return 2
  if (a.state === 'HOLD_AFTER_VACATE' || a.state === 'TAXI_IN' || (a.state === 'HOLD_POSITION' && a.kind === 'arrival')) return 3
  if (a.state === 'PARKED_AT_STAND') return a.rampStage === 'READY_FOR_PUSHBACK' ? 5 : 4
  if (a.state === 'PUSHING_BACK') return 5
  if (a.state === 'READY_TO_TAXI' || a.state === 'TAXI_OUT' || (a.state === 'HOLD_POSITION' && a.kind === 'departure')) return 6
  if (a.state === 'HOLD_SHORT') return a.towerContactDue ? 7 : 8
  if (a.state === 'LINE_UP' || a.state === 'TAKEOFF_ROLL' || a.state === 'RTO') return 8
  if (a.state === 'CLIMB_OUT') return a.z / FT >= 1000 ? 9 : 8
  return 1
}

export function deriveTutorialStep(
  s: Pick<SimState, 'aircraft' | 'stats'>,
  actions: readonly Action[] = [],
): TutorialView {
  const total = TUTORIAL_TOTAL_STEPS
  const a = s.aircraft.find(x => x.state !== 'HANDED_OFF') ?? s.aircraft[0]

  if (!a) {
    if (s.stats.arrivals >= 1 && s.stats.departures >= 1) {
      return {
        id: 'COMPLETE',
        step: total,
        total,
        title: 'Tutorial complete',
        instruction: 'One flight landed, turned around, departed, and handed off to Departure.',
        autoSpeed: 1,
        waiting: false,
        complete: true,
      }
    }
    return {
      id: 'FAILED',
      step: 0,
      total,
      title: 'Tutorial interrupted',
      instruction: 'Restart to fly the full arrival, turnaround, and departure loop.',
      autoSpeed: 1,
      waiting: false,
      failed: true,
    }
  }

  const base = { total, targetId: a.id, callsign: a.callsign }
  const can = (act: Action) => actions.includes(act)

  if (a.pending) {
    return {
      ...base,
      id: 'PENDING_TX',
      step: derivePendingStep(a),
      title: 'Radio readback',
      instruction: `Waiting for ${a.callsign} to read back your clearance.`,
      autoSpeed: 8,
      waiting: false,
    }
  }

  if (a.state === 'GO_AROUND') {
    return {
      ...base,
      id: 'GO_AROUND',
      step: 1,
      title: 'Go-around',
      instruction: `${a.callsign} missed landing clearance and is climbing around. Pace rejoin or restart.`,
      autoSpeed: 1,
      waiting: true,
      recovery: 'REJOIN',
    }
  }

  if (isInbound(a.state, a.kind)) {
    if (a.runway !== TUTORIAL_RUNWAY_ARR && !a.cleared) {
      return {
        ...base,
        id: 'WRONG_RWY',
        step: 1,
        title: 'Wrong runway assigned',
        instruction: `Reassign ${a.callsign} to Runway ${TUTORIAL_RUNWAY_ARR} for the calm westerly arrival.`,
        action: can('assign') ? 'assign' : undefined,
        actionArg: TUTORIAL_RUNWAY_ARR,
        actionLabel: `Assign ${TUTORIAL_RUNWAY_ARR}`,
        autoSpeed: 1,
        waiting: true,
        recovery: 'REASSIGN',
      }
    }
    if (!a.cleared) {
      return {
        ...base,
        id: 'CLEAR_LAND',
        step: 1,
        title: 'Clear to land',
        instruction: `${a.callsign} is on final for ${a.runway || TUTORIAL_RUNWAY_ARR}. Use Clear to land (C) in the selected strip.`,
        action: can('land') ? 'land' : undefined,
        actionLabel: 'Clear to land',
        autoSpeed: 1,
        waiting: true,
      }
    }
    const nmLeft = a.distance / 1852
    return {
      ...base,
      id: 'LANDING_AUTO',
      step: 1,
      title: 'Final approach',
      instruction: `Watch ${a.callsign} land on ${a.runway || TUTORIAL_RUNWAY_ARR} and vacate.`,
      autoSpeed: nmLeft > 1 ? 24 : 8,
      waiting: false,
    }
  }

  if (a.state === 'ROLLOUT' || a.state === 'VACATING') {
    return {
      ...base,
      id: 'LANDING_AUTO',
      step: 1,
      title: 'Vacating runway',
      instruction: `${a.callsign} is braking and clearing ${a.runway || TUTORIAL_RUNWAY_ARR}.`,
      autoSpeed: 16,
      waiting: false,
    }
  }

  if (a.state === 'HOLD_AFTER_VACATE' && a.groundContactDue) {
    return {
      ...base,
      id: 'CONTACT_GND',
      step: 2,
      title: 'Hand off to Ground',
      instruction: `${a.callsign} is clear of the runway. Transfer it to Ground (H).`,
      action: can('handoff') ? 'handoff' : undefined,
      actionLabel: 'Contact Ground',
      autoSpeed: 1,
      waiting: true,
    }
  }

  if (a.state === 'HOLD_AFTER_VACATE' || (a.state === 'HOLD_POSITION' && a.kind === 'arrival')) {
    const stand = a.stand || TUTORIAL_STAND_ID
    return {
      ...base,
      id: 'TAXI_IN',
      step: 3,
      title: 'Taxi to stand',
      instruction: `Clear ${a.callsign} to taxi to stand ${stand} (T).`,
      action: can('taxi') ? 'taxi' : undefined,
      actionLabel: `Taxi to ${stand}`,
      autoSpeed: 1,
      waiting: true,
    }
  }

  if (a.state === 'TAXI_IN') {
    return {
      ...base,
      id: 'TAXI_IN_AUTO',
      step: 3,
      title: 'Taxiing in',
      instruction: `${a.callsign} is rolling to stand ${a.stand || TUTORIAL_STAND_ID}.`,
      autoSpeed: 24,
      waiting: false,
    }
  }

  if (a.state === 'PARKED_AT_STAND') {
    if (a.rampStage === 'READY_FOR_PUSHBACK') {
      return {
        ...base,
        id: 'PUSHBACK',
        step: 5,
        title: 'Approve pushback',
        instruction: `Turnaround is complete. Approve pushback for ${a.callsign} (P).`,
        action: can('pushback') ? 'pushback' : undefined,
        actionLabel: 'Approve pushback',
        autoSpeed: 1,
        waiting: true,
      }
    }
    const desc = (a.rampStage && RAMP_DESCRIPTIONS[a.rampStage]) || 'Ground crews servicing the aircraft.'
    return {
      ...base,
      id: 'TURNAROUND',
      step: 4,
      title: 'Turnaround',
      instruction: desc,
      autoSpeed: 14,
      waiting: false,
    }
  }

  if (a.state === 'PUSHING_BACK') {
    return {
      ...base,
      id: 'PUSHBACK_AUTO',
      step: 5,
      title: 'Pushback and start',
      instruction: `Tug is pushing ${a.callsign} back and engines are starting.`,
      autoSpeed: 20,
      waiting: false,
    }
  }

  if (a.state === 'READY_TO_TAXI' || (a.state === 'HOLD_POSITION' && a.kind === 'departure')) {
    return {
      ...base,
      id: 'TAXI_OUT',
      step: 6,
      title: 'Taxi to departure runway',
      instruction: `Clear ${a.callsign} to taxi to Runway ${a.runway || '26L'} holding point (T).`,
      action: can('taxi') ? 'taxi' : undefined,
      actionLabel: `Taxi to ${a.runway || '26L'}`,
      autoSpeed: 1,
      waiting: true,
    }
  }

  if (a.state === 'TAXI_OUT') {
    return {
      ...base,
      id: 'TAXI_OUT_AUTO',
      step: 6,
      title: 'Taxiing out',
      instruction: `${a.callsign} is taxiing to ${a.runway || '26L'} holding point.`,
      autoSpeed: 30,
      waiting: false,
    }
  }

  if (a.state === 'HOLD_SHORT') {
    if (a.towerContactDue) {
      return {
        ...base,
        id: 'CONTACT_TWR',
        step: 7,
        title: 'Hand off to Tower',
        instruction: `${a.callsign} is holding short of ${a.runway || '26L'}. Transfer it to Tower (H).`,
        action: can('handoff') ? 'handoff' : undefined,
        actionLabel: 'Contact Tower',
        autoSpeed: 1,
        waiting: true,
      }
    }
    return {
      ...base,
      id: 'LINE_UP',
      step: 8,
      title: 'Line up and wait',
      instruction: `Check ${a.runway || '26L'} is clear, then line up and wait (L).`,
      action: can('lineup') ? 'lineup' : undefined,
      actionLabel: 'Line up & wait',
      autoSpeed: 1,
      waiting: true,
    }
  }

  if (a.state === 'LINE_UP') {
    if (a.cleared) {
      return {
        ...base,
        id: 'TAKEOFF_AUTO',
        step: 8,
        title: 'Starting takeoff',
        instruction: `${a.callsign} is spooling up on ${a.runway || '26L'}.`,
        autoSpeed: 8,
        waiting: false,
      }
    }
    if (!can('takeoff')) {
      return {
        ...base,
        id: 'LINE_UP_AUTO',
        step: 8,
        title: 'Entering runway',
        instruction: `${a.callsign} is lining up on ${a.runway || '26L'}.`,
        autoSpeed: 10,
        waiting: false,
      }
    }
    return {
      ...base,
      id: 'TAKEOFF',
      step: 8,
      title: 'Clear for takeoff',
      instruction: `Clear ${a.callsign} for takeoff on ${a.runway || '26L'} (K).`,
      action: can('takeoff') ? 'takeoff' : undefined,
      actionLabel: 'Takeoff',
      autoSpeed: 1,
      waiting: true,
    }
  }

  if (a.state === 'TAKEOFF_ROLL') {
    return {
      ...base,
      id: 'TAKEOFF_AUTO',
      step: 8,
      title: 'Takeoff roll',
      instruction: `${a.callsign} is accelerating down ${a.runway || '26L'}.`,
      autoSpeed: 8,
      waiting: false,
    }
  }

  if (a.state === 'RTO') {
    return {
      ...base,
      id: 'TAKEOFF_AUTO',
      step: 8,
      title: 'Rejected takeoff',
      instruction: `${a.callsign} is decelerating after rejecting takeoff on ${a.runway || '26L'}.`,
      autoSpeed: 4,
      waiting: false,
    }
  }

  if (a.state === 'CLIMB_OUT') {
    const altFt = a.z / FT
    if (altFt >= 1000) {
      return {
        ...base,
        id: 'HANDOFF_DEP',
        step: 9,
        title: 'Hand off to Departure',
        instruction: `${a.callsign} passed 1,000 ft. Hand it off to Departure (H).`,
        action: can('handoff') ? 'handoff' : undefined,
        actionLabel: 'Contact Departure',
        autoSpeed: 1,
        waiting: true,
      }
    }
    return {
      ...base,
      id: 'TAKEOFF_AUTO',
      step: 8,
      title: 'Climbing out',
      instruction: `${a.callsign} is climbing to 1,000 ft for Departure handoff.`,
      autoSpeed: 10,
      waiting: false,
    }
  }

  return {
    ...base,
    id: 'LANDING_AUTO',
    step: 1,
    title: 'In progress',
    instruction: `Monitor ${a.callsign}.`,
    autoSpeed: 4,
    waiting: false,
  }
}
