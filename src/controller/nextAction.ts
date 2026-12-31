// Pure, deterministic 1-click strip next-action resolver.
// Aligns with Game.tsx primaryActions(), commands keycaps, runwayVeto, heli isolation,
// and safety confirmation gates (never auto-fires vetoed runways or close-in go-arounds).
import { isHeliType } from '../model/airports/shared/aircraft-rules'
import { NM } from '../model/flight/physics'
import { resolveRunwayEnd } from '../model/flight/runway-lookup'
import { runwayVeto } from '../model/ops/planning'
import type { Action, Aircraft, SimState } from '../model/types'
import { commands } from './core'
import type { AviationIconName } from '../view/ui/aviationIcons'

export interface StripQuickAction {
  action: Action | 'pick_runway'
  label: string
  keycap: string
  icon: AviationIconName
  arg?: string | number
  tone: 'primary' | 'caution' | 'neutral'
  needsConfirm: boolean
  disabled?: boolean
  disabledReason?: string
}

const CONFIRM_GOAROUND_NM = 1.5 * NM

const SHORT_LABEL: Partial<Record<Action, string>> = {
  correct: 'Fix RB',
  sayagain: 'Say again',
  abort: 'Abort',
  goaround: 'Go around',
  release: 'Release',
  pushback: 'Push',
  taxi: 'Taxi',
  cross: 'Cross',
  land: 'Land',
  lineup: 'Line up',
  takeoff: 'Takeoff',
  handoff: 'Handoff',
  hold: 'Hold',
  expedite: 'Expedite',
  immediate: 'Immediate',
  landafter: 'Land after',
  assign: 'RWY',
}

const ACTION_ICON: Partial<Record<Action, AviationIconName>> = {
  correct: 'alertTri',
  sayagain: 'repeat',
  abort: 'closedRwy',
  goaround: 'goaround',
  release: 'sidRoute',
  pushback: 'pushback',
  taxi: 'taxi',
  cross: 'runway',
  land: 'landing',
  lineup: 'runway',
  takeoff: 'takeoff',
  handoff: 'handoff',
  hold: 'holdOval',
  expedite: 'fast',
  immediate: 'takeoff',
  landafter: 'landing',
  assign: 'runway',
}

export function resolveStripNextAction(
  s: SimState,
  a: Aircraft,
  actions: readonly Action[],
  routeDest?: string,
  includeMonitoring = false,
): StripQuickAction | null {
  if (!actions.length || a.state === 'HANDED_OFF') return null

  if (a.pending) {
    return {
      action: a.pending,
      label: 'Queued',
      keycap: '',
      icon: 'mic',
      tone: 'neutral',
      needsConfirm: false,
      disabled: true,
      disabledReason: `Command queued: ${a.pending}`,
    }
  }

  // Readback mismatch always wins (Tier 0)
  if (a.radioStage === 'READBACK_CHECK') {
    const act: Action | undefined = actions.includes('correct')
      ? 'correct'
      : actions.includes('sayagain')
        ? 'sayagain'
        : undefined
    if (!act) return null
    return {
      action: act,
      label: SHORT_LABEL[act] ?? commands[act][1],
      keycap: commands[act][0],
      icon: ACTION_ICON[act] ?? 'alertTri',
      tone: 'caution',
      needsConfirm: false,
    }
  }

  // Unassigned fixed-wing arrival: never auto-guess a runway — open picker instead
  const heli = isHeliType(a.type)
  if (!heli && a.kind === 'arrival' && !a.runway && actions.includes('assign')) {
    return {
      action: 'pick_runway',
      label: 'RWY',
      keycap: 'RWY',
      icon: 'runway',
      tone: 'neutral',
      needsConfirm: false,
    }
  }

  // Restrict default inline strip CTAs to actionable phases unless caller opts into monitoring
  const actionable =
    Boolean(a.emergency) ||
    a.rampStage === 'READY_FOR_PUSHBACK' ||
    a.state === 'HOLD_SHORT' ||
    a.state === 'READY_TO_TAXI' ||
    a.state === 'HOLD_AFTER_VACATE' ||
    a.state === 'FINAL' ||
    a.state === 'LINE_UP' ||
    (a.kind === 'departure' && a.state === 'CLIMB_OUT') ||
    actions.includes('handoff') ||
    actions.includes('pushback') ||
    actions.includes('cross') ||
    actions.includes('land') ||
    actions.includes('lineup') ||
    actions.includes('takeoff') ||
    actions.includes('release')
  if (!includeMonitoring && !actionable) return null

  // Priority order mirrors Game.tsx primaryActions(), elevating handoff when contact due
  const contactDue = Boolean(
    (a as { groundContactDue?: boolean }).groundContactDue ||
      (a as { towerContactDue?: boolean }).towerContactDue,
  )
  const priority: Action[] = contactDue
    ? [
        'handoff',
        'release',
        'pushback',
        'taxi',
        'cross',
        'land',
        'lineup',
        'takeoff',
        'expedite',
        'goaround',
        'abort',
      ]
    : [
        'release',
        'pushback',
        'taxi',
        'cross',
        'land',
        'lineup',
        'takeoff',
        'handoff',
        'expedite',
        'landafter',
        'goaround',
        'abort',
      ]

  const chosen = priority.find(act => actions.includes(act))
  if (!chosen) return null

  // Safety check: never 1-click fire a runway command that fails runwayVeto
  if (
    !heli &&
    a.runway &&
    (chosen === 'land' ||
      chosen === 'landafter' ||
      chosen === 'lineup' ||
      chosen === 'takeoff' ||
      chosen === 'immediate')
  ) {
    const rwy = resolveRunwayEnd(s, a.runway)
    if (rwy) {
      const veto = runwayVeto(a, rwy, rwy, s.weather)
      if (veto) {
        return {
          action: chosen,
          label: SHORT_LABEL[chosen] ?? commands[chosen][1],
          keycap: commands[chosen][0],
          icon: 'alertTri',
          tone: 'caution',
          needsConfirm: false,
          disabled: true,
          disabledReason: veto,
        }
      }
    }
  }

  // Close-in go-around or abort requires existing confirmation toast
  const closeFinalGoAround =
    chosen === 'goaround' &&
    a.cleared &&
    (a.distance < CONFIRM_GOAROUND_NM || a.state === 'FLARE' || a.state === 'ROLLOUT')
  const needsConfirm = closeFinalGoAround || chosen === 'abort'

  return {
    action: chosen,
    label: SHORT_LABEL[chosen] ?? commands[chosen][1],
    keycap: commands[chosen][0],
    icon: ACTION_ICON[chosen] ?? 'check',
    arg: chosen === 'taxi' && routeDest ? routeDest : undefined,
    tone: chosen === 'abort' || chosen === 'goaround' ? 'caution' : 'primary',
    needsConfirm,
  }
}
