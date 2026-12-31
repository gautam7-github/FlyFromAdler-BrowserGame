import type { Action, Aircraft, SimState } from '../../model/types'
import { runwayVeto } from '../../model/ops/planning'
import { computeMinApproachKt, getVectorLockState } from '../../model/flight/envelope'
import { resolveRunwayEnd } from '../../model/flight/runway-lookup'
import { NM } from '../../model/flight/physics'
import { commands, ft, kt, runwayName } from '../../controller/core'
import type { ContextMenuItem } from './AlderContextMenu'

export interface AircraftMenuCallbacks {
  onIssue: (action: Action, arg?: string | number) => void
  onCancel: () => void
  onAssignStand?: (standId: string) => void
  onSetExitMode?: (mode: 'auto' | 'early' | 'full') => void
  onFollowMe: (enabled: boolean) => void
  onLocate: () => void
  onInspect: () => void
  onOpenApproachTab: () => void
  onOpenStatusTab: () => void
  onOpenComposer: () => void
  onOpenLog: () => void
  onConfirmGoAround?: () => void
}

/**
 * Pure menu-tree builder mapping legal SimState actions into nested context submenus.
 * Exposes zero actions outside `actions`; keeps Go around safety confirm inside 1.5 NM.
 */
export function buildAircraftContextMenu(
  s: SimState,
  flight: Aircraft,
  actions: readonly Action[],
  choices: readonly string[],
  standChoices: readonly string[],
  cb: AircraftMenuCallbacks,
): ContextMenuItem[] {
  const w = s.weather
  const items: ContextMenuItem[] = []
  const activeRwy = runwayName(flight)
  const canCancel =
    flight.radioStage === 'QUEUED' || flight.radioStage === 'ATC_TX' || !!flight.conditional?.ready
  const curRwy = activeRwy ? resolveRunwayEnd(s, activeRwy) : undefined

  const primary = actions.find(
    a =>
      a !== 'assign' &&
      a !== 'speed' &&
      a !== 'altitude' &&
      a !== 'heading' &&
      a !== 'minimum' &&
      a !== 'extend' &&
      a !== 'goaround' &&
      a !== 'abort' &&
      a !== 'reverse',
  )
  if (primary) {
    items.push({
      id: `primary:${primary}`,
      label: commands[primary][1],
      hint: commands[primary][0] || undefined,
      emphasis: true,
      onSelect: () => cb.onIssue(primary),
    })
  }

  // Clearance submenu (all legal actions right now)
  const clearanceSub: ContextMenuItem[] = actions
    .filter(a => a !== 'goaround' && a !== 'abort' && a !== 'assign')
    .map(a => ({
      id: `clr:${a}`,
      label: commands[a][1],
      hint: commands[a][0] || undefined,
      onSelect: () => cb.onIssue(a),
    }))
  if (canCancel) {
    clearanceSub.push({
      id: 'clr:cancel',
      label: 'Cancel call',
      danger: true,
      dividerAbove: clearanceSub.length > 0,
      onSelect: cb.onCancel,
    })
  }
  if (clearanceSub.length > 0) {
    items.push({
      id: 'sub:clearance',
      label: 'Clearance',
      submenu: clearanceSub,
    })
  }

  // Runway submenu (with HW/XW/Q + disabled veto reason + Opposite nested group)
  if (choices.length > 0 && (actions.includes('assign') || !flight.runway)) {
    const primaryIds = s.runways.filter(r => r.active !== 'CLOSED').map(r => r.id)
    const makeRwyItem = (id: string): ContextMenuItem => {
      const rw = resolveRunwayEnd(s, id)
      const veto = rw ? runwayVeto(flight, rw, curRwy, w) : ''
      const hw = rw ? Math.round(rw.headwind) : 0
      const xw = rw ? Math.round(Math.abs(rw.crosswind)) : 0
      const q = s.arrivalQueues?.[id]?.length ?? 0
      return {
        id: `rwy:${id}`,
        label: `RWY ${id}${rw ? ` (${rw.active})` : ''}`,
        detail: `${hw >= 0 ? `HW ${hw}` : `TW ${Math.abs(hw)}`} · XW ${xw} · Q${q}`,
        checked: flight.runway === id,
        disabled: !!veto,
        disabledReason: veto || undefined,
        onSelect: () => cb.onIssue('assign', id),
      }
    }
    const preferred = choices.filter(id => primaryIds.includes(id))
    const opposite = choices.filter(id => !primaryIds.includes(id))
    const rwySub: ContextMenuItem[] = preferred.map(makeRwyItem)
    if (opposite.length > 0) {
      rwySub.push({
        id: 'rwy:opposite',
        label: 'Opposite ends',
        dividerAbove: rwySub.length > 0,
        submenu: opposite.map(makeRwyItem),
      })
    }
    items.push({
      id: 'sub:runway',
      label: flight.runway ? `Runway (${flight.runway})` : 'Assign runway',
      submenu: rwySub,
    })
  }

  // Quick vector presets submenu (airborne only)
  if (flight.z > 0) {
    const vecSub: ContextMenuItem[] = []
    if (actions.includes('minimum')) {
      const minKt = computeMinApproachKt(flight, w)
      vecSub.push({
        id: 'vec:min',
        label: `Min speed (${minKt} kt)`,
        hint: 'M',
        onSelect: () => cb.onIssue('minimum'),
      })
    }
    if (actions.includes('extend')) {
      vecSub.push({
        id: 'vec:ext',
        label: 'Extend orbit',
        hint: 'D',
        onSelect: () => cb.onIssue('extend'),
      })
    }
    if (actions.includes('speed')) {
      vecSub.push({
        id: 'vec:spd',
        label: 'Speed presets',
        dividerAbove: vecSub.length > 0,
        submenu: [140, 160, 180, 210].map(v => ({
          id: `spd:${v}`,
          label: `${v} kt`,
          checked: Math.round(flight.speedTarget || kt(flight.ias)) === v,
          onSelect: () => cb.onIssue('speed', v),
        })),
      })
    }
    if (actions.includes('altitude')) {
      const curAlt = Math.round(ft(flight.z) / 500) * 500
      const floorFt = getVectorLockState(flight).altFloorFt
      const downFt = Math.max(floorFt, curAlt - 500)
      const upFt = Math.min(12000, Math.max(floorFt, curAlt + 500))
      const presets = [
        { id: 'alt:dn', label: `Descend 500 ft (${downFt.toLocaleString()} ft)`, val: downFt, disabled: curAlt <= floorFt },
        { id: 'alt:up', label: `Climb 500 ft (${upFt.toLocaleString()} ft)`, val: upFt, disabled: curAlt >= 12000 },
        { id: 'alt:3000', label: '3,000 ft', val: 3000, disabled: 3000 < floorFt },
        { id: 'alt:4000', label: '4,000 ft', val: 4000, disabled: 4000 < floorFt },
      ]
      vecSub.push({
        id: 'vec:alt',
        label: 'Altitude presets',
        submenu: presets.map(p => ({
          id: p.id,
          label: p.label,
          disabled: p.disabled,
          onSelect: () => cb.onIssue('altitude', p.val),
        })),
      })
    }
    if (actions.includes('heading')) {
      const wrap = (d: number) => (((d % 360) + 360) % 360) || 360
      const magHdg = wrap(Math.round((flight.heading * 180) / Math.PI - s.variation))
      const curHdg = Math.round(flight.assignedHeading || magHdg) || 360
      vecSub.push({
        id: 'vec:hdg',
        label: 'Heading turns',
        submenu: [
          { id: 'hdg:l15', label: `Left 15° (${String(wrap(curHdg - 15)).padStart(3, '0')}°)`, val: wrap(curHdg - 15) },
          { id: 'hdg:r15', label: `Right 15° (${String(wrap(curHdg + 15)).padStart(3, '0')}°)`, val: wrap(curHdg + 15) },
          { id: 'hdg:l30', label: `Left 30° (${String(wrap(curHdg - 30)).padStart(3, '0')}°)`, val: wrap(curHdg - 30) },
          { id: 'hdg:r30', label: `Right 30° (${String(wrap(curHdg + 30)).padStart(3, '0')}°)`, val: wrap(curHdg + 30) },
        ].map(p => ({
          id: p.id,
          label: p.label,
          onSelect: () => cb.onIssue('heading', p.val),
        })),
      })
    }
    if (vecSub.length > 0) {
      items.push({ id: 'sub:vectors', label: 'Speed / Alt / Hdg', submenu: vecSub })
    }
  }

  // Ground & Stand submenu
  const gndSub: ContextMenuItem[] = []
  if (cb.onAssignStand && standChoices.length > 0) {
    gndSub.push({
      id: 'gnd:stand',
      label: `Stand (${flight.stand || 'TBD'})`,
      submenu: standChoices.slice(0, 12).map(id => ({
        id: `stand:${id}`,
        label: id,
        checked: flight.stand === id,
        onSelect: () => cb.onAssignStand?.(id),
      })),
    })
  }
  if (cb.onSetExitMode && flight.kind === 'arrival') {
    const mode = flight.exitMode ?? 'auto'
    gndSub.push({
      id: 'gnd:exit',
      label: 'Exit preference',
      submenu: (
        [
          ['auto', 'Auto vacate'],
          ['early', 'Early exit'],
          ['full', 'Full length'],
        ] as const
      ).map(([val, lbl]) => ({
        id: `exit:${val}`,
        label: lbl,
        checked: mode === val,
        onSelect: () => cb.onSetExitMode?.(val),
      })),
    })
  }
  if (flight.z === 0 || flight.kind === 'arrival') {
    gndSub.push({
      id: 'gnd:followme',
      label: flight.followMe ? 'Dismiss follow-me' : 'Assign follow-me',
      checked: !!flight.followMe,
      onSelect: () => cb.onFollowMe(!flight.followMe),
    })
  }
  if (actions.includes('reverse')) {
    gndSub.push({
      id: 'gnd:reverse',
      label: 'Reverse with tug & escort',
      onSelect: () => cb.onIssue('reverse'),
    })
  }
  if (gndSub.length > 0) {
    items.push({ id: 'sub:ground', label: 'Ground & Stand', submenu: gndSub })
  }

  // Inspect submenu
  items.push({
    id: 'sub:inspect',
    label: 'Inspect',
    dividerAbove: true,
    submenu: [
      ...(flight.kind === 'arrival' && flight.z > 0 && flight.runway
        ? [{ id: 'ins:approach', label: 'Open Approach deck', onSelect: cb.onOpenApproachTab }]
        : []),
      { id: 'ins:status', label: 'Open Status & Pilot', onSelect: cb.onOpenStatusTab },
      { id: 'ins:locate', label: 'Locate on map', onSelect: cb.onLocate },
      { id: 'ins:entity', label: 'Entity details', onSelect: cb.onInspect },
      { id: 'ins:cli', label: 'Command line', hint: '/', onSelect: cb.onOpenComposer },
      { id: 'ins:log', label: 'Radio log', onSelect: cb.onOpenLog },
    ],
  })

  // Safety actions quarantined at bottom (preserves 1.5 NM confirm guard)
  if (actions.includes('goaround')) {
    const insideShortFinal = flight.z > 0 && flight.distance > 0 && flight.distance <= 1.5 * NM
    items.push({
      id: 'safe:ga',
      label: insideShortFinal ? 'Go around (confirm)…' : 'Go around',
      hint: 'G',
      danger: true,
      dividerAbove: true,
      onSelect: () => {
        if (insideShortFinal && cb.onConfirmGoAround) cb.onConfirmGoAround()
        else cb.onIssue('goaround')
      },
    })
  }
  if (actions.includes('abort')) {
    items.push({
      id: 'safe:abort',
      label: 'Abort takeoff',
      hint: 'A',
      danger: true,
      dividerAbove: !actions.includes('goaround'),
      onSelect: () => cb.onIssue('abort'),
    })
  }

  return items
}

export interface FieldMenuCallbacks {
  paused: boolean
  hard: boolean
  isGuided: boolean
  onView: (view: 'airport' | 'radar' | 'weather') => void
  onResetView: () => void
  onOpenRequests: () => void
  onOpenTimetable: () => void
  onOpenRadio: () => void
  onOpenMatch: () => void
  onOpenRunwaySettings: () => void
  onTogglePause: () => void
  onToggleLayout: () => void
}

export function buildFieldContextMenu(s: SimState, cb: FieldMenuCallbacks): ContextMenuItem[] {
  return [
    {
      id: 'fld:view',
      label: 'View',
      submenu: [
        { id: 'view:field', label: 'Field', onSelect: () => cb.onView('airport') },
        { id: 'view:radar', label: 'Radar', hint: '1', onSelect: () => cb.onView('radar') },
        { id: 'view:wx', label: 'Weather', onSelect: () => cb.onView('weather') },
        { id: 'view:reset', label: 'Reset camera', dividerAbove: true, onSelect: cb.onResetView },
      ],
    },
    {
      id: 'fld:runways',
      label: 'Runways',
      submenu: [
        ...s.runways.map(r => ({
          id: `frwy:${r.id}`,
          label: `${r.id} / ${r.reciprocal}`,
          detail: `${r.active} · ${r.status}`,
          onSelect: cb.onOpenRunwaySettings,
        })),
        {
          id: 'frwy:settings',
          label: 'Manage runways…',
          dividerAbove: true,
          onSelect: cb.onOpenRunwaySettings,
        },
      ],
    },
    {
      id: 'fld:traffic',
      label: 'Traffic',
      submenu: [
        { id: 'trf:req', label: 'Open Requests', onSelect: cb.onOpenRequests },
        { id: 'trf:tt', label: 'Timetable', onSelect: cb.onOpenTimetable },
        { id: 'trf:radio', label: 'Radio log', onSelect: cb.onOpenRadio },
        { id: 'trf:score', label: 'Score & flow', onSelect: cb.onOpenMatch },
      ],
    },
    {
      id: 'fld:pause',
      label: cb.paused ? 'Resume traffic' : 'Pause traffic',
      hint: 'Space',
      dividerAbove: true,
      disabled: cb.hard,
      disabledReason: cb.hard ? 'Pause is locked in Hardcore mode' : undefined,
      onSelect: cb.onTogglePause,
    },
    {
      id: 'fld:layout',
      label: cb.isGuided ? 'Switch to Expert layout' : 'Switch to Guided layout',
      onSelect: cb.onToggleLayout,
    },
  ]
}
