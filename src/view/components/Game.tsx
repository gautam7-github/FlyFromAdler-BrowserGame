import { AddStripPicker, WorkspaceStripStack, type WorkspaceStripItem, type WorkspaceStripKind } from './WorkspaceStrips'
import React, { useEffect, useRef, useState } from 'react'
import type { Simulation, Aircraft, Action, Point, SimState } from '../../model/types'
import { isHeliType } from '../../model/airports/adler/compat/fleet'
import { Scope } from '../canvas/Scope'
import type { View } from '../canvas/map'
import { Dialog, Icon, WindRose, atisWord, type ActiveModal, type Panel } from './Chrome'
import { readUrlState, writeUrlState } from '../../controller/urlState'
import {
  AUTOSAVE_INTERVAL_MS,
  saveShiftSecure,
  commands,
  byKey,
  keyAction,
  parseCommand,
  wind,
  kt,
  save,
  restore,
  time,
  urgent,
  runwayName,
  completeCommand,
  type Preferences,
} from '../../controller/core'
import { recordPhysics } from '../../controller/telemetry/frameBudget'
import { airports as layouts } from '../../model/flight/physics'
import { sound, clickTone } from '../../controller/audio/audio'
import { DOCK_HEIGHTS, LEFT_WIDTH_STD, LEFT_WIDTH_WIDE, STRIP_WIDTH_STD, STRIP_WIDTH_WIDE, type DeskScope, type DockSize, type MobileWorkspaceTab } from '../ui/tokens'
import { AlderToolbar } from '../ui/AlderToolbar'
import { TabGroup } from '../ui/primitives'
import { AlderLeftRail } from '../ui/AlderLeftRail'
import { AlderLeftPane, type LeftDeskTab } from '../ui/AlderLeftPane'
import { AlderStripRail } from '../ui/AlderStripRail'
import { AlderTimetableGrid } from '../ui/AlderTimetableGrid'
import { AlderRadioConsole } from '../ui/AlderRadioConsole'
import { AlderRadarConsole } from '../ui/AlderRadarConsole'
import { AlderActionConsole } from '../ui/AlderActionConsole'
import { AdlerMatchPanel } from '../ui/AdlerMatchPanel'
import { AlderFindPalette } from '../ui/AlderFindPalette'
import { EntityInspectorDialog, LegendDialog, RunwayInspectorDialog } from '../ui/AlderInspectors'
import { UrgentAlertLane } from '../ui/UrgentAlertLane'
import { DemandRack } from '../ui/DemandRack'
import { MobileContextSheet, type MobileSheetMode, type MobileSheetTab } from '../ui/MobileContextSheet'
import { QuickGuideDialog } from '../ui/QuickGuideDialog'
import { AlderContextMenu, type ContextMenuItem } from '../ui/AlderContextMenu'
import { buildAircraftContextMenu, buildFieldContextMenu } from '../ui/flightContextMenu'
import {
  acknowledgeUrgent,
  buildUrgentProjection,
  pruneUrgentAckMap,
  type UrgentAckMap,
} from '../../controller/urgentProjection'
import { deriveHudMetrics, formatDeltaMvh, formatSecondsOrDash, formatSigned } from '../../controller/hudMetrics'
import { resolveStripNextAction, type StripQuickAction } from '../../controller/nextAction'
import { buildDemandRack } from '../../controller/demandRack'
import type { EphemeralReceipt } from '../../controller/receiptState'
import { ADLER_CAMERA_PRESETS } from '../../model/airports/adler/visuals/fixtures'
import { getAirport } from '../../model/airports/registry'
import { createFlightTraceEngine } from '../../model/engines/flight-trace-engine'
import { deriveTutorialStep } from '../../model/ops/tutorial'
import { getVectorLockState } from '../../model/flight/envelope'
import { ABBREVIATION_TIPS, explainAlert, explainWeatherMode } from '../../controller/aviationGlossary'

type Props = {
  sim: Simulation
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  modal: ActiveModal
  openModal: (m: ActiveModal) => void
  open: (p: Panel) => void
  notify: (msg: string) => void
  end: () => void
  onRestartTutorial?: () => void
  onExitTutorial?: () => void
}

export interface SavedSnapshot {
  time: number
  movements: number
  radioLen: number
}

export function isShiftDirty(s: SimState, baseline: SavedSnapshot | null): boolean {
  if (s.ended) return false
  if (!baseline) return s.time > 0 || s.stats.movements > 0
  return (
    Math.abs(s.time - baseline.time) > 0.05 ||
    s.stats.movements !== baseline.movements ||
    s.radio.length !== baseline.radioLen
  )
}

export function shouldInterceptReloadKey(e: {
  key: string
  code?: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
}): boolean {
  if (e.repeat || e.altKey || e.shiftKey) return false
  const k = e.key.toLowerCase()
  if ((e.metaKey && !e.ctrlKey) || (e.ctrlKey && !e.metaKey)) return k === 'r'
  return !e.metaKey && !e.ctrlKey && (k === 'f5' || e.code === 'F5')
}

export function shouldInterceptSaveKey(e: {
  key: string
  ctrlKey?: boolean
  metaKey?: boolean
  altKey?: boolean
  shiftKey?: boolean
  repeat?: boolean
}): boolean {
  if (e.repeat || e.altKey || e.shiftKey) return false
  if ((e.metaKey && !e.ctrlKey) || (e.ctrlKey && !e.metaKey)) {
    return e.key.toLowerCase() === 's'
  }
  return false
}

const INTERACTIVE_ROLE_SELECTOR =
  'button, a[href], summary, input, select, textarea, [role="button"], [role="tab"], [role="menuitem"], [role="switch"], [role="slider"], [role="checkbox"], [role="radio"], [role="option"]'

export function shouldTogglePauseOnSpace(
  e: {
    code?: string
    key: string
    ctrlKey?: boolean
    metaKey?: boolean
    altKey?: boolean
    repeat?: boolean
    target: unknown
  },
  hasModal: boolean,
): boolean {
  if (hasModal || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return false
  if (e.code !== 'Space' && e.key !== ' ') return false
  const t = e.target as {
    tagName?: string
    role?: string
    getAttribute?: (name: string) => string | null
    closest?: (selector: string) => unknown
    isContentEditable?: boolean
  } | null
  if (t?.isContentEditable) return false
  if (typeof t?.closest === 'function' && t.closest(INTERACTIVE_ROLE_SELECTOR)) return false
  const tag = t?.tagName?.toUpperCase()
  if (tag && ['BUTTON', 'A', 'SUMMARY', 'INPUT', 'SELECT', 'TEXTAREA'].includes(tag)) return false
  const role = (t?.getAttribute?.('role') ?? t?.role ?? '').toLowerCase()
  if (['button', 'tab', 'menuitem', 'switch', 'slider', 'checkbox', 'radio', 'option'].includes(role)) {
    return false
  }
  return true
}

export function primaryActions(actions: Action[]): Action[] {
  const order: Action[] = [
    'correct',
    'sayagain',
    'abort',
    'goaround',
    'release',
    'pushback',
    'taxi',
    'cross',
    'land',
    'lineup',
    'takeoff',
    'hold',
    'handoff',
    'expedite',
    'immediate',
    'landafter',
  ]
  return actions
    .filter(a => a !== 'assign')
    .sort((a, b) => (order.includes(a) ? order.indexOf(a) : 100) - (order.includes(b) ? order.indexOf(b) : 100))
    .slice(0, 3)
}

type Bot = { getState: () => Simulation['state']; command: Simulation['command']; actions: Simulation['actions'] }
declare global {
  interface Window {
    __ATC_SIM__?: Bot
  }
}

function full(notify: Props['notify']) {
  try {
    if (document.fullscreenElement) void document.exitFullscreen()
    else void document.documentElement.requestFullscreen().catch(() => notify('Fullscreen unavailable in this view.'))
  } catch {
    notify('Fullscreen unavailable in this view.')
  }
}

const prompts: [Action, string][] = [
  ['assign', 'Select the inbound arrival, assign a runway, then clear it to land.'],
  ['pushback', 'Pick a parked departure and approve pushback from the stand.'],
  ['taxi', 'Once the tug clears, click the highlighted destination or press T to taxi.'],
  ['lineup', 'Check final is clear, line them up with L, then clear for takeoff with K.'],
]

type CameraState = { preset: number; change: number; focus?: string; zoom?: number; center?: Point; scale?: number }

export function Game(props: Props) {
  const { sim, prefs, setPrefs, modal, openModal, open, notify, end, onRestartTutorial, onExitTutorial } = props
  const s = sim.state
  const w = s.weather
  const hard = s.options.difficulty === 'hardcore'
  const isTutorial = !!s.options.tutorial
  const isWideInit = typeof innerWidth === 'number' ? innerWidth >= 1024 : true
  const initialUrl = useRef(typeof location !== 'undefined' ? readUrlState(location.search) : {}).current
  const modalKind = modal?.kind ?? null

  const [selected, select] = useState(() => (s.options.tutorial ? s.aircraft.find(a => a.state !== 'HANDED_OFF')?.id ?? '' : ''))
  const [tutorialSkipped, setTutorialSkipped] = useState(false)
  const [autoPace, setAutoPace] = useState(true)
  const [rejoinPace, setRejoinPace] = useState(false)
  const [view, setViewState] = useState<View>(() => initialUrl.view ?? 'airport')
  const [camera, setCamera] = useState<CameraState>({ preset: 0, change: 0 })
  const [desk, setDeskState] = useState<DeskScope>(() => initialUrl.desk ?? 'BOTH')
  const [speed, setSpeed] = useState(1)
  const [paused, pause] = useState(false)
  const [guide, setGuide] = useState(() => (prefs.tutorial && s.options.traffic > 0 ? 0 : prompts.length))

  const hasLeftContentInit =
    Object.values(s.arrivalQueues ?? {}).some(list => list.length > 0) ||
    s.aircraft.some(a => !isHeliType(a.type) && a.kind === 'arrival' && (a.state === 'APPROACH' || a.state === 'FINAL') && !a.runway)
  const savedLayout = restore<{ leftW?: number; rightW?: number; bottomH?: number; railOpen?: boolean; leftMenuOpen?: boolean }>('layout.v5', {})
  const defaultLeftW = typeof innerWidth === 'number' && innerWidth >= 1440 ? LEFT_WIDTH_WIDE : LEFT_WIDTH_STD
  const defaultRightW = typeof innerWidth === 'number' && innerWidth >= 1440 ? STRIP_WIDTH_WIDE : STRIP_WIDTH_STD
  const [railOpen, setRailOpen] = useState(() => savedLayout.railOpen ?? true)
  const [leftMenuOpen, setLeftMenuOpen] = useState(() => savedLayout.leftMenuOpen ?? hasLeftContentInit)
  const [leftW, setLeftW] = useState(() => Math.min(480, Math.max(LEFT_WIDTH_STD, savedLayout.leftW ?? defaultLeftW)))
  const [rightW, setRightW] = useState(() => Math.min(560, Math.max(260, savedLayout.rightW ?? defaultRightW)))
  const [bottomH, setBottomH] = useState(() => Math.min(500, Math.max(140, savedLayout.bottomH ?? DOCK_HEIGHTS.md)))
  const [stripsOpen, setStripsOpen] = useState(() => (typeof innerWidth === 'number' ? innerWidth >= 900 : true))
  const [dockSize, setDockSize] = useState<DockSize>(() => 'hidden')
  const [dockTab, setDockTabState] = useState<'control' | 'radio' | 'timetable' | 'match'>(() =>
    initialUrl.dock === 'radio' || initialUrl.dock === 'match'
      ? initialUrl.dock
      : 'timetable',
  )
  const [detailTab, setDetailTabState] = useState<'approach' | 'vectors' | 'console'>(() => initialUrl.dtab ?? 'vectors')
  const [detailTabNonce, setDetailTabNonce] = useState(0)
  const [radarOpen, setRadarOpen] = useState(() => isWideInit)
  const [mobileTab, setMobileTabState] = useState<MobileWorkspaceTab>(() => initialUrl.mtab ?? 'field')
  const [mobileSheetMode, setMobileSheetMode] = useState<MobileSheetMode>('peek')
  const [mobileSheetTab, setMobileSheetTab] = useState<MobileSheetTab>('field')
  const [requestsOpen, setRequestsOpen] = useState(false)
  const [quickGuideOpen, setQuickGuideOpen] = useState(false)
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; label: string; items: ContextMenuItem[] } | null>(null)
  const [toolbeltMoreOpen, setToolbeltMoreOpen] = useState(false)
  const [confirmTarget, setConfirmTarget] = useState<{ id: string; action: 'goaround' | 'abort' } | null>(null)
  const [focusMovementId, setFocusMovementId] = useState('')
  const [focusNonce, setFocusNonce] = useState(0)
  const [urgentAckMap, setUrgentAckMap] = useState<UrgentAckMap>({})
  const [ephemeralReceipts, setEphemeralReceipts] = useState<Record<string, EphemeralReceipt>>({})
  const [inspectorRect, setInspectorRect] = useState<{ width: number; height: number } | null>(null)
  const [hoveredId, setHoveredId] = useState('')
  const [controlOpen, setControlOpen] = useState(true)
  const [leftDeskTab, setLeftDeskTab] = useState<LeftDeskTab>('queue')
  const [timetableOpen, setTimetableOpen] = useState(false)
  const [vpWidth, setVpWidth] = useState(() => (typeof window !== 'undefined' ? window.innerWidth : 1280))
  const [vpHeight, setVpHeight] = useState(() => (typeof window !== 'undefined' ? window.innerHeight : 800))
  const isGuided = (prefs.layoutMode ?? 'guided') === 'guided'

  useEffect(() => {
    const onResize = () => {
      const w = window.innerWidth
      setVpWidth(w)
      setVpHeight(window.innerHeight)
      if (w >= 900) {
        setMobileTabState('field')
        setMobileSheetMode('peek')
        setMobileSheetTab('field')
      }
    }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const prevGuidedRef = useRef(isGuided)
  useEffect(() => {
    if (prevGuidedRef.current && !isGuided && window.innerWidth >= 900) {
      setControlOpen(true)
      setStripsOpen(true)
      setRadarOpen(window.innerWidth >= 1024)
    }
    prevGuidedRef.current = isGuided
  }, [isGuided])

  const applyLayoutPrefs = (next: Preferences) => {
    const prevMode = prefs.layoutMode ?? 'guided'
    const nextMode = next.layoutMode ?? 'guided'
    setPrefs(next)
    if (prevMode !== nextMode && nextMode === 'expert' && typeof window !== 'undefined' && window.innerWidth >= 900) {
      setControlOpen(true)
      setStripsOpen(true)
      setRadarOpen(window.innerWidth >= 1024)
    }
  }

  const syncGameUrl = (patch: Parameters<typeof writeUrlState>[0]) => {
    if (typeof window !== 'undefined') writeUrlState(patch)
  }
  const setView = (v: View) => {
    setViewState(v)
    syncGameUrl({ view: v })
  }
  const setDesk = (d: DeskScope) => {
    setDeskState(d)
    syncGameUrl({ desk: d })
  }
  const setDockTab = (tab: 'control' | 'radio' | 'timetable' | 'match') => {
    setDockTabState(tab)
    syncGameUrl({ dock: tab })
  }
  const setDetailTab = (tab: 'approach' | 'vectors' | 'console') => {
    setDetailTabState(tab)
    syncGameUrl({ dtab: tab })
  }
  const setMobileTab = (tab: MobileWorkspaceTab) => {
    setMobileTabState(tab)
    syncGameUrl({ mtab: tab })
  }
  const traceEngine = useRef<ReturnType<typeof createFlightTraceEngine> | null>(null)
  if (!traceEngine.current) traceEngine.current = createFlightTraceEngine()
  traceEngine.current.sync(s.aircraft, s.time)
  const activeTraceIds = new Set(s.aircraft.filter(a => a.state !== 'HANDED_OFF').map(a => a.id))
  const traces = traceEngine.current.all().filter(tr => activeTraceIds.has(tr.id))

  useEffect(() => {
    save('layout.v5', { leftW, rightW, bottomH, railOpen, leftMenuOpen })
  }, [leftW, rightW, bottomH, railOpen, leftMenuOpen])

  const clampLeftW = (v: number) => {
    const maxW = Math.max(220, vpWidth - (railOpen ? 48 : 0) - rightW - 260)
    return Math.round(Math.min(480, maxW, Math.max(220, v)))
  }
  const clampRightW = (v: number) => {
    const maxW = Math.max(260, vpWidth - (railOpen ? 48 : 0) - (leftMenuOpen || radarOpen ? leftW : 0) - 260)
    return Math.round(Math.min(560, maxW, Math.max(260, v)))
  }
  const clampBottomH = (v: number) => {
    const maxH = Math.max(180, vpHeight - 220)
    return Math.round(Math.min(500, maxH, Math.max(140, v)))
  }

  function startDragLeft(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const startX = e.clientX
    const startW = leftW
    const move = (ev: PointerEvent) => setLeftW(clampLeftW(startW + (ev.clientX - startX)))
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  function startDragRight(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const startX = e.clientX
    const startW = rightW
    const move = (ev: PointerEvent) => setRightW(clampRightW(startW - (ev.clientX - startX)))
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  function startDragBottom(e: React.PointerEvent<HTMLButtonElement>) {
    e.preventDefault()
    const target = e.currentTarget
    target.setPointerCapture(e.pointerId)
    const startY = e.clientY
    const startH = bottomH
    const move = (ev: PointerEvent) => setBottomH(clampBottomH(startH - (ev.clientY - startY)))
    const up = () => {
      target.removeEventListener('pointermove', move)
      target.removeEventListener('pointerup', up)
      target.removeEventListener('pointercancel', up)
    }
    target.addEventListener('pointermove', move)
    target.addEventListener('pointerup', up)
    target.addEventListener('pointercancel', up)
  }

  const [pin, setPin] = useState(false)
  const [wx, weatherOpen] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [channel, tuneState] = useState<'TWR' | 'ALL' | 'RAMP'>(() => initialUrl.ch ?? 'TWR')
  const tune = (ch: 'TWR' | 'ALL' | 'RAMP') => {
    tuneState(ch)
    syncGameUrl({ ch })
  }
  const [parked, setParked] = useState(false)
  const [hoverRwy, hover] = useState('')
  const [intent, intend] = useState<Action>()
  const [cli, type] = useState('')
  const [cliTargetId, setCliTargetId] = useState('')
  const [direction, dir] = useState(220)
  const [speedReq, setSpeedReq] = useState(160)
  const [altReq, setAltReq] = useState(3000)
  const [keyboard, setKeyboard] = useState(false)
  const [composer, showComposer] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const [lastSavedZulu, setLastSavedZulu] = useState<number | null>(null)
  const [savingReload, setSavingReload] = useState(false)
  const [reloadSaveError, setReloadSaveError] = useState('')
  const lastSavedSnapRef = useRef<SavedSnapshot>({
    time: sim.state.time,
    movements: sim.state.stats.movements,
    radioLen: sim.state.radio.length,
  })
  const allowUnloadRef = useRef(false)

  useEffect(() => {
    if (modalKind === 'error' || modalKind === 'debrief') showComposer(false)
  }, [modalKind])

  const [workspaceStrips, setWorkspaceStrips] = useState<WorkspaceStripItem[]>(() =>
    restore<WorkspaceStripItem[]>('workspace.strips', []),
  )
  function updateStrips(next: WorkspaceStripItem[]) {
    setWorkspaceStrips(next)
    save('workspace.strips', next)
  }
  function addWorkspaceStrip(kind: WorkspaceStripKind) {
    updateStrips([...workspaceStrips, { id: kind + '-' + Date.now(), kind, note: kind === 'note' ? '' : undefined }])
  }
  function removeWorkspaceStrip(id: string) {
    updateStrips(workspaceStrips.filter(x => x.id !== id))
  }
  function moveWorkspaceStrip(id: string, dirStep: -1 | 1) {
    const i = workspaceStrips.findIndex(x => x.id === id)
    const j = i + dirStep
    if (i < 0 || j < 0 || j >= workspaceStrips.length) return
    const copy = workspaceStrips.slice()
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
    updateStrips(copy)
  }
  function updateStripNote(id: string, note: string) {
    updateStrips(workspaceStrips.map(x => (x.id === id ? { ...x, note } : x)))
  }

  const saveChainRef = useRef<Promise<{ ok: boolean; encrypted: boolean }>>(Promise.resolve({ ok: true, encrypted: false }))
  const handleSave = (reason: 'manual' | 'auto' = 'manual'): Promise<{ ok: boolean; encrypted: boolean }> => {
    const runSave = async (): Promise<{ ok: boolean; encrypted: boolean }> => {
      const snap: SavedSnapshot = {
        time: sim.state.time,
        movements: sim.state.stats.movements,
        radioLen: sim.state.radio.length,
      }
      const savedZulu = sim.state.zulu
      const { record, encrypted, error } = await saveShiftSecure(sim, reason)
      if (!record) {
        if (reason === 'manual') notify(error ?? 'Could not save shift.')
        return { ok: false, encrypted: false }
      }
      lastSavedSnapRef.current = snap
      setLastSavedAt(record.savedAt)
      setLastSavedZulu(savedZulu)
      notify(
        reason === 'auto'
          ? 'Autosaved shift ' + time(savedZulu % 86400, true) + 'Z'
          : 'Shift saved ' + time(savedZulu % 86400, true) + 'Z',
      )
      return { ok: true, encrypted }
    }
    const next = saveChainRef.current.then(runSave, runSave)
    saveChainRef.current = next
    return next
  }

  const saveAndReload = async () => {
    setSavingReload(true)
    setReloadSaveError('')
    const res = await handleSave('manual')
    if (!res.ok) {
      setSavingReload(false)
      setReloadSaveError('Could not save shift. Keep this tab open and try again.')
      return
    }
    allowUnloadRef.current = true
    window.location.reload()
  }

  const saveAndStay = async () => {
    setSavingReload(true)
    setReloadSaveError('')
    const res = await handleSave('manual')
    setSavingReload(false)
    if (!res.ok) {
      setReloadSaveError('Could not save shift. Keep this tab open and try again.')
      return
    }
    openModal(null)
  }

  const reloadWithoutSaving = () => {
    allowUnloadRef.current = true
    window.location.reload()
  }

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (allowUnloadRef.current || sim.state.ended) return
      if (!isShiftDirty(sim.state, lastSavedSnapRef.current)) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [sim])

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!sim.state.ended) void handleSave('auto')
    }, AUTOSAVE_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [sim])

  const [, update] = useState(0)
  const refresh = () => update(n => n + 1)
  const input = useRef<HTMLInputElement>(null)
  const last = useRef(s.radio.at(-1))

  const help = !isTutorial && guide < prompts.length
  const tutorialTargetAc = isTutorial ? s.aircraft.find(a => a.state !== 'HANDED_OFF') ?? s.aircraft[0] : undefined
  const tutorialView =
    isTutorial && !tutorialSkipped
      ? deriveTutorialStep(s, tutorialTargetAc ? sim.actions(tutorialTargetAc.id) : [])
      : null
  const flight = s.aircraft.find(a => a.id === selected)
  const actions = flight ? sim.actions(flight.id) : []
  const checking = s.aircraft.filter(a => a.radioStage === 'READBACK_CHECK').sort((a, b) => a.radioUntil - b.radioUntil)
  const feed = s.arrivalFeed
  const firstInbound = s.aircraft.find(a => a.kind === 'arrival' && a.z > 0)
  const awaitingFirst = !firstInbound && !s.aircraft.length && (feed?.admitted ?? 0) === 0
  const expected =
    flight?.radioStage === 'READBACK_CHECK'
      ? s.radio.findLast(m => m.from === 'TOWER' && m.aircraftId === flight.id && m.time <= flight.radioSince)?.text
      : undefined
  const transmitting = flight?.radioStage
    ? flight
    : s.aircraft.find(a => a.radioStage === 'ATC_TX' || a.radioStage === 'PILOT_READBACK')

  const route = flight && actions.includes('taxi') ? sim.previewRoute(flight.id) : null
  const choices = flight ? sim.runwayChoices(selected) : []
  const proposal = flight && hoverRwy && !flight.pending ? sim.previewAssignment(selected, hoverRwy) : null
  const rw = s.runways.find(r => r.id === flight?.runway) ?? s.runways.find(r => r.active !== 'CLOSED')
  const graph = layouts[s.airport].graph
  const navigation = React.useMemo(
    () => ({
      taxiways: [...new Set(graph.edges.filter(e => e.kind === 'TAXIWAY' || e.kind === 'TAXILANE').map(e => e.name))],
      stands: graph.nodes.filter(n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY').map(n => n.id),
    }),
    [graph],
  )
  const dock = primaryActions(actions)
  const course = flight ? sim.flightPath(selected) : []
  const waitingAirframes = s.aircraft.filter(a => a.radioStage === 'QUEUED').length
  const ready = new Set(urgent(s, id => sim.actions(id)).map(a => a.id))
  const target = help
    ? urgent(s, id => sim.actions(id)).find(
        a => sim.actions(a.id).includes(prompts[guide][0]) && (guide !== 2 || a.kind === 'departure'),
      )
    : undefined

  const isAppPanel =
    modalKind === 'settings' ||
    modalKind === 'history' ||
    modalKind === 'weather' ||
    modalKind === 'end' ||
    modalKind === 'reload' ||
    modalKind === 'debrief' ||
    modalKind === 'error'
  const tutorialAutoSpeed =
    tutorialView && autoPace && s.slowUntil <= s.time
      ? tutorialView.recovery === 'REJOIN' && rejoinPace
        ? 20
        : tutorialView.autoSpeed
      : 1
  const effSpeed = tutorialView && autoPace && s.slowUntil <= s.time ? tutorialAutoSpeed : speed
  const frozen = paused || (isAppPanel && !hard) || modalKind === 'end' || modalKind === 'debrief' || modalKind === 'error'
  const live = useRef({ frozen, effSpeed, prefs, end, hard })
  live.current = { frozen, effSpeed, prefs, end, hard }

  useEffect(() => {
    let frame = 0
    let previous = performance.now()
    let lastUi = 0
    function advance(now: number) {
      const active = live.current
      const dt = Math.min(0.3, Math.max(0, (now - previous) / 1000))
      previous = now
      if (!active.frozen && !sim.state.ended) {
        try {
          const t = performance.now()
          const stepS = Math.min(0.6, dt * active.effSpeed)
          sim.step(stepS)
          recordPhysics(performance.now() - t)
        } catch {
          open('error')
          return
        }
        if (sim.state.ended) {
          active.end()
          return
        }
        const item = sim.state.radio.at(-1)
        if (item && item !== last.current) {
          const all = sim.state.radio
          const idx = last.current ? all.lastIndexOf(last.current) : -1
          const fresh = (idx < 0 ? [item] : all.slice(idx + 1)).filter(m => m.channel !== 'INTPH')
          for (const msg of fresh) sound(sim.state, active.prefs, msg)
          last.current = item
        }
      }
      if (now - lastUi > (active.frozen ? 600 : 110)) {
        refresh()
        lastUi = now
      }
      frame = requestAnimationFrame(advance)
    }
    const hide = () => {
      if (document.hidden && !live.current.hard) pause(true)
      previous = performance.now()
    }
    document.addEventListener('visibilitychange', hide)
    frame = requestAnimationFrame(advance)
    if (sim.state.options.mode === 'sandbox' || import.meta.env.DEV) {
      window.__ATC_SIM__ = { getState: () => structuredClone(sim.state), command: sim.command, actions: sim.actions }
    }
    return () => {
      cancelAnimationFrame(frame)
      delete window.__ATC_SIM__
      document.removeEventListener('visibilitychange', hide)
    }
  }, [sim])

  useEffect(() => {
    if (!isTutorial && guide === prompts.length && prefs.tutorial && s.options.traffic > 0) {
      setPrefs({ ...prefs, tutorial: false })
    }
  }, [guide, isTutorial])

  function issue(id: string, action: Action, arg?: string | number) {
    const a = s.aircraft.find(q => q.id === id)
    if (a?.pending === action) return false
    const result = sim.command(id, action, arg)
    if (result.ok) {
      clickTone(prefs)
      intend(undefined)
      hover('')
      setEphemeralReceipts(prev => {
        if (!prev[id]) return prev
        const next = { ...prev }
        delete next[id]
        return next
      })
    } else {
      setEphemeralReceipts(prev => ({
        ...prev,
        [id]: { state: 'Rejected', detail: result.message, at: s.time },
      }))
    }
    if (!result.ok) notify(result.message)
    else if (paused) notify('Queued. Unpause to hear readback.')
    if (result.ok && help && action === prompts[guide][0]) setGuide(guide + 1)
    refresh()
    return result.ok
  }

  function run(action: Action) {
    if (!flight) {
      notify('Pick a flight strip or aircraft on the scope first.')
      return
    }
    issue(
      flight.id,
      action,
      action === 'heading'
        ? direction
        : action === 'speed'
          ? speedReq
          : action === 'altitude'
            ? altReq
            : action === 'taxi'
              ? route?.destination
              : undefined,
    )
  }

  function runInlineCommand(raw: string) {
    const parsed = parseCommand(raw, s.aircraft, flight)
    if ('error' in parsed) {
      notify(parsed.error)
      return false
    }
    choose(parsed.id)
    return issue(parsed.id, parsed.action, parsed.arg)
  }

  function show(preset: number, v: View, focus?: string) {
    setView(v)
    setCamera(({ change }) => ({ preset, change: change + 1, focus }))
    if (typeof innerWidth === 'number' && innerWidth < 900) setMobileTab('field')
  }

  function focusArea(center: Point, scale: number) {
    setView('airport')
    setCamera(({ change }) => ({ preset: 0, change: change + 1, center, scale }))
    if (typeof innerWidth === 'number' && innerWidth < 900) setMobileTab('field')
  }

  function zoom(factor: number) {
    setCamera(({ change, preset }) => ({ change: change + 1, preset, zoom: factor }))
  }

  function choose(id: string) {
    intend(undefined)
    hover('')
    select(id)
    const a = s.aircraft.find(q => q.id === id)
    if (a) {
      dir(Math.round(a.assignedHeading) || 220)
      setSpeedReq(a.speedTarget > 0 ? Math.round(a.speedTarget) : Math.max(60, kt(a.ias) || 160))
      setAltReq(a.assignedAltitude ?? Math.max(1000, Math.round((Math.round(a.z * 3.28084) || 3000) / 500) * 500))
      setStripsOpen(true)
      if (typeof innerWidth === 'number' && innerWidth < 900) {
        if (isGuided) {
          setMobileTab('field')
          setMobileSheetTab('flight')
          setMobileSheetMode('half')
        } else {
          setMobileTab('strips')
        }
      }
    } else if (typeof innerWidth === 'number' && innerWidth < 900 && isGuided) {
      setMobileSheetMode('peek')
      setMobileSheetTab('field')
    }
  }

  function setPausedState(nextPaused: boolean) {
    if (hard) {
      notify('Pause is locked in Hardcore mode.')
      return
    }
    pause(nextPaused)
  }

  function togglePause() {
    if (hard) {
      notify('Pause is locked in Hardcore mode.')
      return
    }
    pause(x => !x)
  }

  function next() {
    const list = urgent(s, id => sim.actions(id))
    if (!list.length) {
      notify('No aircraft waiting for a clearance.')
      return
    }
    choose(list[(list.findIndex(a => a.id === selected) + 1) % list.length].id)
  }

  const cliFirstWord = cli.trim().toUpperCase().split(/\s+/)[0] ?? ''
  const cliHasCallsign = !!cliFirstWord && s.aircraft.some(a => a.callsign === cliFirstWord)
  const boundCliFlight =
    !cliHasCallsign && cli.trim() && cliTargetId
      ? s.aircraft.find(a => a.id === cliTargetId)
      : undefined

  function updateCliDraft(next: string) {
    type(next)
    const trimmed = next.trim().toUpperCase()
    if (!trimmed) {
      setCliTargetId('')
      return
    }
    const first = trimmed.split(/\s+/)[0] ?? ''
    if (s.aircraft.some(a => a.callsign === first)) {
      setCliTargetId('')
    } else if (!cliTargetId && flight) {
      setCliTargetId(flight.id)
    }
  }

  function submit() {
    if (!cliHasCallsign && cli.trim() && cliTargetId && !s.aircraft.some(a => a.id === cliTargetId)) {
      notify('Bound command target is no longer active. Clear or retarget your draft.')
      return
    }
    const fallbackTarget = boundCliFlight ?? flight
    const parsed = parseCommand(cli, s.aircraft, fallbackTarget)
    if ('error' in parsed) {
      notify(parsed.error)
      return
    }
    choose(parsed.id)
    if (issue(parsed.id, parsed.action, parsed.arg)) {
      type('')
      setCliTargetId('')
      input.current?.blur()
    }
  }

  function radioFocus() {
    setKeyboard(true)
    showComposer(true)
    requestAnimationFrame(() => input.current?.focus())
  }

  function openComposer() {
    setKeyboard(false)
    showComposer(true)
  }

  function doSurface(id: string) {
    const result = sim.surfaceClear?.(id)
    if (result) notify(result.message)
    refresh()
  }

  function doRewind() {
    if (sim.rewind()) {
      if (help) setGuide(0)
      setEphemeralReceipts({})
      notify('Rewound to ' + time(sim.state.time) + '.')
      choose('')
      refresh()
    }
  }

  function resetLayout() {
    const wide = vpWidth >= 1024
    setRailOpen(true)
    setLeftMenuOpen(true)
    setLeftW(vpWidth >= 1440 ? LEFT_WIDTH_WIDE : LEFT_WIDTH_STD)
    setRightW(vpWidth >= 1440 ? STRIP_WIDTH_WIDE : STRIP_WIDTH_STD)
    setBottomH(DOCK_HEIGHTS.md)
    setStripsOpen(vpWidth >= 900)
    setControlOpen(true)
    setDockTab('timetable')
    setDockSize('hidden')
    setTimetableOpen(false)
    setRadarOpen(wide)
    setMobileTab('field')
    setMobileSheetMode('peek')
    setMobileSheetTab('field')
    weatherOpen(false)
    show(0, 'airport')
  }

  function toggleRadarPanel() {
    setRadarOpen(v => !v)
  }

  const handler = useRef<(e: KeyboardEvent) => void>(() => {})
  handler.current = e => {
    if (shouldInterceptSaveKey(e)) {
      e.preventDefault()
      if (!savingReload) void handleSave('manual')
      return
    }
    if (shouldInterceptReloadKey(e) && !sim.state.ended && isShiftDirty(sim.state, lastSavedSnapRef.current)) {
      e.preventDefault()
      e.stopPropagation()
      setReloadSaveError('')
      openModal({ kind: 'reload' })
      return
    }
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      openModal(modalKind === 'find' ? null : { kind: 'find' })
      return
    }
    if (shouldTogglePauseOnSpace(e, !!modal)) {
      e.preventDefault()
      e.stopPropagation()
      togglePause()
      return
    }
    if (modal || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement || e.target instanceof HTMLTextAreaElement) {
      if (e.key === 'Escape') {
        ;(e.target as HTMLElement).blur()
        if (composer) showComposer(false)
      }
      return
    }
    const k = e.key.toUpperCase()
    if (k === 'TAB' && !e.shiftKey && !(e.target instanceof HTMLButtonElement)) {
      e.preventDefault()
      next()
    } else if (k === 'ESCAPE') {
      if (composer) showComposer(false)
      else choose('')
    } else if (k === '/') {
      e.preventDefault()
      radioFocus()
    } else if (k === 'R') {
      e.preventDefault()
      if (!isGuided) toggleRadarPanel()
      else notify('Radar console is available in Expert layout.')
    } else if (k === 'V') setPrefs({ ...prefs, vector: (prefs.vector + 30) % 90 })
    else if (['1', '2', '3'].includes(k)) show(+k, k === '1' ? 'radar' : 'airport')
    else if (byKey[k] || k === 'Q') {
      e.preventDefault()
      run(keyAction(k, actions))
    }
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => handler.current(e)
    window.addEventListener('keydown', key, true)
    return () => window.removeEventListener('keydown', key, true)
  }, [])

  const suggestion = completeCommand(
    cli,
    s.aircraft,
    flight,
    sim.actions,
    sim.runwayChoices,
    navigation.taxiways,
    navigation.stands,
  )
  const canGoBack = s.options.mode === 'sandbox' || s.options.difficulty === 'practice'
  const alert = s.time < s.alertUntil ? s.alert : ''
  const activeCount = s.aircraft.filter(a => a.state !== 'HANDED_OFF').length
  const airsideCount = (s.airside?.vehicles ?? []).filter(v => v.stage === 'REQUEST').length
  const hasLeftPane = isGuided ? false : leftMenuOpen || radarOpen
  const hasRightPane = isGuided ? false : stripsOpen
  const isMobileVp = vpWidth < 900
  const dockShown = dockSize !== 'hidden'
  const showControlDeck = !isGuided && !isMobileVp && controlOpen
  const showRow3 = dockShown || showControlDeck || (!isGuided && leftMenuOpen && radarOpen)
  const railOffset = isGuided || !railOpen ? 0 : 48
  const urgentProjection = buildUrgentProjection(s, urgentAckMap)
  const hudMetrics = deriveHudMetrics(s)
  const demandRack = buildDemandRack(s, id => sim.actions(id), urgentAckMap)
  const mobileSheetHeightPx =
    !isMobileVp
      ? 0
      : mobileSheetMode === 'peek'
        ? 48
        : mobileSheetMode === 'half'
          ? 290
          : 440
  const sidePanelOpen = isGuided && !isMobileVp && (requestsOpen || !!flight)
  const scopeSafeInsets = {
    top: urgentProjection.activeCount > 0 ? 72 : 12,
    right: 12,
    bottom: (isMobileVp ? mobileSheetHeightPx : isGuided ? 56 : 12) + 8,
    left: sidePanelOpen ? Math.max(336, inspectorRect?.width ?? 348) + 16 : 12,
  }

  const openAircraftContextMenu = (id: string, x: number, y: number) => {
    const targetAc = s.aircraft.find(a => a.id === id)
    if (!targetAc) return
    choose(id)
    const items = buildAircraftContextMenu(
      s,
      targetAc,
      sim.actions(id),
      sim.runwayChoices(id),
      sim.standChoices?.(id) ?? [],
      {
        onIssue: (action, arg) => {
          issue(id, action, arg)
        },
        onCancel: () => {
          const r = sim.cancel(id)
          if (!r.ok) {
            setEphemeralReceipts(prev => ({
              ...prev,
              [id]: { state: 'Rejected', detail: r.message, at: s.time },
            }))
            notify(r.message)
          } else {
            setEphemeralReceipts(prev => ({
              ...prev,
              [id]: { state: 'Cancelled', detail: r.message || 'Clearance cancelled', at: s.time },
            }))
          }
          refresh()
        },
        onAssignStand: sim.assignStand
          ? standId => {
              const r = sim.assignStand!(id, standId)
              notify(r.message)
              refresh()
            }
          : undefined,
        onSetExitMode: sim.setExitPreference
          ? mode => {
              const r = sim.setExitPreference!(id, mode)
              notify(r.message)
              refresh()
            }
          : undefined,
        onFollowMe: enabled => {
          const r = sim.setFollowMe?.(id, enabled)
          if (r) notify(r.message)
          refresh()
        },
        onLocate: () => show(0, 'airport', id),
        onInspect: () => {
          choose(id)
          openModal({ kind: 'entity' })
        },
        onOpenApproachTab: () => {
          setDetailTab('approach')
          setDetailTabNonce(n => n + 1)
        },
        onOpenStatusTab: () => openModal({ kind: 'entity' }),
        onOpenComposer: openComposer,
        onOpenLog: () => openLeftDeskTab('radio'),
        onConfirmGoAround: () => setConfirmTarget({ id, action: 'goaround' }),
      },
    )
    setCtxMenu({ x, y, label: `${targetAc.callsign} actions`, items })
  }

  const openFieldContextMenu = (x: number, y: number) => {
    const items = buildFieldContextMenu(s, {
      paused,
      hard,
      isGuided,
      onView: v => show(v === 'airport' ? 0 : 1, v),
      onResetView: () => show(0, 'airport'),
      onOpenRequests: () => {
        choose('')
        setRequestsOpen(true)
      },
      onOpenTimetable: () => setTimetableOpen(v => !v),
      onOpenRadio: () => openLeftDeskTab('radio'),
      onOpenMatch: () => openLeftDeskTab('match'),
      onOpenRunwaySettings: () => openModal({ kind: 'settings', tab: 'runways' }),
      onTogglePause: togglePause,
      onToggleLayout: () => setPrefs({ ...prefs, layoutMode: isGuided ? 'expert' : 'guided' }),
    })
    setCtxMenu({ x, y, label: 'Airfield actions', items })
  }
  const renderActionConsole = (opts?: {
    pinned?: boolean
    dockMode?: boolean
    onRectChange?: (rect: { width: number; height: number } | null) => void
    onBackToRequests?: () => void
    onClose?: () => void
    onCollapse?: () => void
    onOpenFlightMenu?: (anchorEl: HTMLElement | null) => void
  }) => {
    if (!flight) return null
    return (
      <AlderActionConsole
        pinned={opts?.pinned}
        dockMode={opts?.dockMode}
        onCollapse={opts?.onCollapse}
        s={s}
        flight={flight}
        actions={actions}
        dock={dock}
        choices={choices}
        route={route}
        proposal={proposal}
        hoverRwy={hoverRwy}
        setHoverRwy={hover}
        intend={intend}
        direction={direction}
        setDirection={dir}
        speedReq={speedReq}
        setSpeedReq={setSpeedReq}
        altReq={altReq}
        setAltReq={setAltReq}
        paused={paused}
        expected={expected}
        ephemeralReceipt={ephemeralReceipts[flight.id]}
        onRectChange={opts?.onRectChange}
        onBackToRequests={opts?.onBackToRequests}
        onOpenFlightMenu={opts?.onOpenFlightMenu}
        onLocate={() => show(0, 'airport', flight.id)}
        onClose={opts?.onClose ?? (() => choose(''))}
        onInspect={() => openModal({ kind: 'entity' })}
        onRun={run}
        onIssue={(action, arg) => issue(flight.id, action, arg)}
        onCancel={() => {
          const cancelled = flight.pending
          const r = sim.cancel(flight.id)
          if (!r.ok) {
            setEphemeralReceipts(prev => ({
              ...prev,
              [flight.id]: { state: 'Rejected', detail: r.message, at: s.time },
            }))
            notify(r.message)
          } else {
            setEphemeralReceipts(prev => ({
              ...prev,
              [flight.id]: { state: 'Cancelled', detail: r.message || 'Clearance cancelled', at: s.time },
            }))
            if (guide > 0 && cancelled === prompts[guide - 1][0]) setGuide(guide - 1)
          }
          refresh()
        }}
        onFollowMe={enabled => {
          const r = sim.setFollowMe?.(flight.id, enabled)
          if (r) notify(r.message)
          refresh()
        }}
        standChoices={sim.standChoices?.(flight.id) ?? []}
        onAssignStand={standId => {
          const r = sim.assignStand?.(flight.id, standId)
          if (r) notify(r.message)
          refresh()
        }}
        onSetExitMode={mode => {
          const r = sim.setExitPreference?.(flight.id, mode)
          if (r) notify(r.message)
          refresh()
        }}
        detailTab={detailTab}
        setDetailTab={setDetailTab}
        detailTabNonce={detailTabNonce}
        onOpenComposer={openComposer}
        onOpenCli={() => {
          setLeftDeskTab('radio')
          setLeftMenuOpen(true)
        }}
        desk={desk}
      />
    )
  }
  const tutorialRotationNote = (() => {
    if (!tutorialTargetAc?.movementId || !s.timetable?.length) return ''
    const arrRow = s.timetable.find(m => m.movementId === tutorialTargetAc.movementId)
    if (!arrRow?.rotationId) return ''
    const depRow = s.timetable.find(
      m => m.rotationId === arrRow.rotationId && m.movementId !== arrRow.movementId,
    )
    if (!depRow) return ''
    const nextCs = depRow.callsign || depRow.flightNumber
    return nextCs && nextCs !== tutorialTargetAc.callsign
      ? ` Turnaround rotates to ${nextCs}.`
      : ''
  })()

  useEffect(() => {
    setUrgentAckMap(prev => pruneUrgentAckMap(prev, urgentProjection.items))
  }, [s.time, urgentProjection.items.length])

  const openLeftDeskTab = (tab: LeftDeskTab) => {
    if (leftMenuOpen && leftDeskTab === tab && tab !== 'queue') {
      setLeftDeskTab('queue')
      return
    }
    setLeftDeskTab(tab)
    if (isMobileVp) setTimetableOpen(false)
    setLeftMenuOpen(true)
  }

  const toggleTimetable = () => {
    setTimetableOpen(v => {
      const next = !v
      if (isMobileVp && next) setLeftMenuOpen(true)
      return next
    })
  }

  const effectiveRightW = hasRightPane
    ? vpWidth < 1180
      ? Math.min(rightW, 276)
      : rightW
    : 0

  const effectiveLeftW = hasLeftPane
    ? vpWidth < 1180
      ? Math.min(leftW, 248)
      : leftW
    : 0

  const timetableDrawerOpen = !isMobileVp && timetableOpen

  useEffect(() => {
    if (!timetableDrawerOpen) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !modal) {
        setTimetableOpen(false)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [timetableDrawerOpen, modal])

  const timetableNode = (
    <AlderTimetableGrid
      s={s}
      selectedFlightId={selected}
      focusMovementId={focusMovementId}
      focusNonce={focusNonce}
      onSelectFlight={choose}
      onLocateFlight={id => show(0, 'airport', id)}
      onCancelMovement={
        sim.cancelTimetableMovement
          ? mvId => {
              const res = sim.cancelTimetableMovement!(mvId)
              notify(res.message)
              refresh()
            }
          : undefined
      }
    />
  )

  const effectiveDockH = showRow3
    ? showControlDeck
      ? Math.max(bottomH, 276)
      : bottomH
    : 0

  const shellStyle = {
    '--v3-rail-w': `${railOffset}px`,
    '--v3-left-w': `${effectiveLeftW}px`,
    '--v3-dock-h': `${effectiveDockH}px`,
    '--v3-strip-w': `${effectiveRightW}px`,
    '--v3-mobile-sheet-h': `${mobileSheetHeightPx}px`,
  } as React.CSSProperties

  const quickNextAction = flight
    ? flight.readbackError && flight.radioStage === 'READBACK_CHECK'
      ? (actions.includes('correct') ? 'correct' : actions.includes('sayagain') ? 'sayagain' : undefined)
      : dock.find(a => a !== 'speed' && a !== 'altitude' && a !== 'heading' && a !== 'goaround' && a !== 'minimum' && a !== 'extend')
    : undefined
  const quickUnassignedRwys =
    flight && !isHeliType(flight.type) && flight.kind === 'arrival' && !flight.runway && !flight.pending
      ? choices.filter(r => s.runways.some(rw => rw.id === r && rw.active !== 'CLOSED')).slice(0, 2)
      : []

  const getQuickAction = (a: Aircraft): StripQuickAction | null => {
    const acts = sim.actions(a.id)
    const dest = a.kind === 'arrival' ? a.stand : a.runway
    return resolveStripNextAction(s, a, acts, dest)
  }

  const handleQuickAction = (a: Aircraft, spec: StripQuickAction) => {
    if (spec.disabled) return
    if (spec.action === 'pick_runway') {
      choose(a.id)
      setControlOpen(true)
      return
    }
    if (spec.needsConfirm) {
      choose(a.id)
      setConfirmTarget({
        id: a.id,
        action: spec.action === 'abort' ? 'abort' : 'goaround',
      })
      return
    }
    issue(a.id, spec.action, spec.arg)
  }

  const focusUrgentLane = () => {
    const lane = typeof document !== 'undefined' ? document.querySelector('.v3-urgent-lane') : null
    if (lane && 'scrollIntoView' in lane) lane.scrollIntoView({ block: 'nearest' })
    const firstId = urgentProjection.items.find(i => i.flightId)?.flightId
    if (firstId) choose(firstId)
  }

  const leftQueueBadge =
    Object.values(s.arrivalQueues ?? {}).reduce((sum, list) => sum + list.length, 0) +
    s.aircraft.filter(a => !isHeliType(a.type) && a.kind === 'arrival' && (a.state === 'APPROACH' || a.state === 'FINAL') && !a.runway).length

  return (
    <div
      className={
        'play alder-v3' +
        (isGuided ? ' layout-guided' : ' layout-expert') +
        (!railOpen || isGuided ? ' rail-hidden' : '') +
        (!leftMenuOpen || isGuided ? ' left-menu-hidden' : '') +
        (!hasLeftPane ? ' left-hidden' : '') +
        (!stripsOpen || isGuided ? ' strips-folded' : '') +
        (!flight ? ' control-hidden' : '') +
        (!hasRightPane ? ' right-hidden' : '') +
        (showControlDeck ? ' control-deck-open' : '') +
        (!dockShown ? ' dock-hidden' : '') +
        (!radarOpen || isGuided ? ' radar-hidden' : '')
      }
      data-tab={mobileTab}
      data-layout={isGuided ? 'guided' : 'expert'}
      data-has-selection={flight ? 'true' : 'false'}
      style={shellStyle}
    >
      <div className="v3-skip-links">
        <a href="#v3-field-region">Skip to field</a>
        <a href="#v3-strips-region">Skip to strips</a>
      </div>

      <AlderToolbar
        s={s}
        desk={desk}
        setDesk={setDesk}
        view={view}
        showView={v => show(v === 'airport' ? 0 : 1, v)}
        paused={paused}
        onPlay={() => setPausedState(false)}
        onPause={() => setPausedState(true)}
        togglePause={togglePause}
        speed={effSpeed}
        setSpeed={n => {
          setAutoPace(false)
          setSpeed(n)
        }}
        canRewind={canGoBack}
        onRewind={doRewind}
        onOpen={open}
        onFind={() => openModal({ kind: 'find' })}
        onSave={() => handleSave('manual')}
        lastSavedAt={lastSavedAt}
        onAirportInfo={() => openModal({ kind: 'airport' })}
        onRunwayInfo={() => openModal({ kind: 'runways' })}
        onOpenRunways={() => openModal({ kind: 'settings', tab: 'runways' })}
        onLegend={() => openModal({ kind: 'legend' })}
        onResetLayout={resetLayout}
        cameraPresets={getAirport(s.airport)?.visuals.cameraPresets ?? ADLER_CAMERA_PRESETS}
        onCameraView={(preset, v) => show(preset, v)}
        onFocusArea={focusArea}
        prefs={prefs}
        setPrefs={applyLayoutPrefs}
        airsideCount={airsideCount}
        onSurfaceClear={sim.surfaceClear ? doSurface : undefined}
        onFull={() => full(notify)}
        railOpen={railOpen}
        onToggleRail={() => setRailOpen(v => !v)}
        hudMetrics={hudMetrics}
        urgentCount={urgentProjection.activeCount}
        onFocusUrgent={focusUrgentLane}
        timetableOpen={timetableOpen}
        onOpenTimetable={toggleTimetable}
        onOpenScoreFlow={() => openLeftDeskTab('match')}
        onOpenLeftPanel={openLeftDeskTab}
      />

      <AlderLeftRail
        wx={wx}
        toggleWx={() => weatherOpen(v => !v)}
        prefs={prefs}
        setPrefs={setPrefs}
        leftMenuOpen={leftMenuOpen}
        toggleLeftMenu={() => setLeftMenuOpen(v => !v)}
        stripsOpen={stripsOpen}
        toggleStrips={() => setStripsOpen(v => !v)}
        dockSize={dockSize}
        toggleDock={toggleTimetable}
        radarOpen={radarOpen}
        toggleRadar={toggleRadarPanel}
        onOpenLegend={() => openModal({ kind: 'legend' })}
        panelsBadge={leftQueueBadge}
      />

      <aside
        className="v3-left-desk"
        aria-label="Queue and panels"
        style={leftMenuOpen ? undefined : { display: 'none' }}
      >
        <AlderLeftPane
          s={s}
          selected={selected}
          activeTab={leftDeskTab}
          onTabChange={setLeftDeskTab}
          timetableOpen={timetableOpen}
          onToggleTimetable={toggleTimetable}
          onSelect={choose}
          onLocate={id => show(0, 'airport', id)}
          addingStrip={pickerOpen}
          onToggleAddStrip={() => setPickerOpen(v => !v)}
          picker={<AddStripPicker onAdd={addWorkspaceStrip} onClose={() => setPickerOpen(false)} />}
          hasExtraStrips={workspaceStrips.length > 0}
          onCollapse={() => setLeftMenuOpen(false)}
          timetableSlot={isMobileVp ? timetableNode : undefined}
          radioSlot={
            <AlderRadioConsole
              docked
              s={s}
              selected={selected}
              flight={flight}
              channel={channel}
              setChannel={tune}
              transmitting={transmitting}
              waitingCount={waitingAirframes}
              prefs={prefs}
              setPrefs={setPrefs}
              onSelectFlight={choose}
              onNotify={notify}
              onOpenCli={radioFocus}
            />
          }
          scoreSlot={<AdlerMatchPanel s={s} />}
          extraStrips={
            <WorkspaceStripStack
              items={workspaceStrips}
              s={s}
              flight={flight}
              choose={choose}
              onRemove={removeWorkspaceStrip}
              onMove={moveWorkspaceStrip}
              onUpdateNote={updateStripNote}
              onCommand={runInlineCommand}
            />
          }
        />
      </aside>

      {radarOpen && (
        <AlderRadarConsole
          sim={sim}
          prefs={prefs}
          selected={selected}
          hoveredId={hoveredId}
          onHoverFlight={setHoveredId}
          traces={traces}
          onSelectFlight={choose}
          onCollapse={() => setRadarOpen(false)}
        />
      )}

      {!isMobileVp && (
        <aside
          className="v3-tt-drawer"
          aria-label="Timetable drawer"
          aria-hidden={!timetableDrawerOpen}
          data-open={timetableDrawerOpen ? 'true' : 'false'}
        >
          <header className="v3-tt-drawer-head">
            <span className="ws-card-title">
              <Icon name="clock" size={13} />
              <strong>Timetable</strong>
            </span>
            <button
              type="button"
              className="v3-toolbar-icon-btn"
              aria-label="Close timetable drawer"
              title="Close timetable (Esc)"
              onClick={() => setTimetableOpen(false)}
            >
              <Icon name="close" size={13} />
            </button>
          </header>
          <div className="v3-tt-drawer-body">{timetableNode}</div>
        </aside>
      )}

      <main id="v3-field-region" className="v3-field" aria-label="Airport field">
        <Scope
          sim={sim}
          prefs={prefs}
          selected={selected}
          view={view}
          onSelect={choose}
          camera={camera}
          route={proposal ? null : route}
          course={course}
          proposal={proposal?.points}
          onTaxi={(arg?: string) => (arg ? issue(selected, 'taxi', arg) : run('taxi'))}
          onAssign={(r: string) => issue(selected, 'assign', r)}
          previewAction={intent}
          onFlightContextMenu={openAircraftContextMenu}
          onFieldContextMenu={openFieldContextMenu}
          safeInsets={scopeSafeInsets}
          traces={traces}
          hoveredId={hoveredId}
          onHoverFlight={setHoveredId}
        />

        {!isGuided && !isMobileVp && !railOpen && (!leftMenuOpen || !radarOpen) && (
          <button
            type="button"
            className="v3-pane-reopen is-left"
            aria-label="Reopen left queue and radar panels"
            onClick={() => {
              setLeftMenuOpen(true)
              setRadarOpen(true)
            }}
          >
            <Icon name="landing" size={13} />
            <span>Panels{leftQueueBadge > 0 ? ` (${leftQueueBadge})` : ''}</span>
          </button>
        )}

        {!isGuided && !isMobileVp && (
          <div className="v3-field-top-right">
            {!stripsOpen && (
              <button
                type="button"
                className={'v3-pane-reopen' + (urgentProjection.activeCount > 0 ? ' has-urgent' : '')}
                aria-label="Reopen flight strips"
                onClick={() => setStripsOpen(true)}
              >
                <Icon name="strips" size={13} />
                <span>Strips{ready.size > 0 ? ` (${ready.size})` : ''}</span>
                {urgentProjection.activeCount > 0 && <span className="v3-reopen-dot" aria-hidden="true" />}
              </button>
            )}
            <button
              type="button"
              className="v3-mode-switch-chip"
              aria-label="Switch to Guided layout"
              onClick={() => applyLayoutPrefs({ ...prefs, layoutMode: 'guided' })}
            >
              Guided
            </button>
          </div>
        )}

        <div className="v3-field-top-stack">
          <UrgentAlertLane
            projection={urgentProjection}
            onLocate={id => show(0, 'airport', id)}
            onSelect={choose}
            onAcknowledge={item => setUrgentAckMap(prev => acknowledgeUrgent(prev, item))}
            onSurfaceClear={sim.surfaceClear ? doSurface : undefined}
          />

          {tutorialView && (
            <div className="v3-top-notice v3-tutorial-banner" role="region" aria-label="Guided tutorial">
              <div className="v3-tutorial-copy">
                <div className="v3-tutorial-head">
                  {!tutorialView.complete && !tutorialView.failed && (
                    <span className="v3-tutorial-step">
                      {tutorialView.step}/{tutorialView.total}
                    </span>
                  )}
                  <strong>{tutorialView.title}</strong>
                  {effSpeed > 1 && !paused && !tutorialView.waiting && (
                    <span className="v3-tutorial-chip">{effSpeed}×</span>
                  )}
                </div>
                <span className="v3-tutorial-msg">
                  {tutorialView.instruction}
                  {tutorialRotationNote}
                  {paused && !tutorialView.waiting && !tutorialView.complete && !tutorialView.failed
                    ? ' Paused — press Space or Play.'
                    : ''}
                </span>
              </div>
              <div className="v3-tutorial-actions">
                {tutorialView.complete ? (
                  <>
                    {onExitTutorial && (
                      <button type="button" className="v3-tutorial-primary" onClick={onExitTutorial}>
                        Start normal shift
                      </button>
                    )}
                    {onRestartTutorial && (
                      <button type="button" onClick={onRestartTutorial}>
                        Replay tutorial
                      </button>
                    )}
                  </>
                ) : tutorialView.failed ? (
                  onRestartTutorial && (
                    <button type="button" className="v3-tutorial-primary" onClick={onRestartTutorial}>
                      Restart tutorial
                    </button>
                  )
                ) : (
                  <>
                    {tutorialView.targetId && selected !== tutorialView.targetId && (
                      <button type="button" onClick={() => choose(tutorialView.targetId!)}>
                        Select {tutorialView.callsign}
                      </button>
                    )}
                    {tutorialView.recovery === 'REJOIN' && (
                      <button
                        type="button"
                        className="v3-tutorial-primary"
                        onClick={() => {
                          setRejoinPace(true)
                          setAutoPace(true)
                          if (!hard) pause(false)
                        }}
                      >
                        Auto-pace rejoin
                      </button>
                    )}
                    {onRestartTutorial && (
                      <button type="button" onClick={onRestartTutorial}>
                        Restart
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setTutorialSkipped(true)
                        setAutoPace(false)
                      }}
                    >
                      Skip
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {help && target && !awaitingFirst && (
            <div key={guide} className="v3-top-notice">
              <span>
                <strong>Guide {guide + 1}/{prompts.length}:</strong> {prompts[guide][1]}
              </span>
              <button type="button" onClick={() => choose(target.id)}>
                Select {target.callsign}
              </button>
              <button type="button" onClick={() => setGuide(prompts.length)}>
                Skip
              </button>
            </div>
          )}

          {(alert || s.changeRequired || (view === 'weather' && !awaitingFirst)) && (() => {
            const alertHint = alert ? explainAlert(alert) : null
            return (
              <div
                role={alert ? 'alert' : 'status'}
                title={alertHint ?? undefined}
                className={'v3-top-notice' + (alert ? ' urgent' : s.changeRequired ? ' warn' : '')}
              >
                <span>
                  <strong>
                    {alert ||
                      (s.changeRequired
                        ? s.changeIn > 0
                          ? 'Runway change in ' + time(s.changeIn)
                          : 'Runway change pending'
                        : w.surface + ' ' + (w.lvp ? 'Low visibility' : w.vmc ? 'Visual conditions' : 'Instrument conditions'))}
                  </strong>
                  {alertHint && (
                    <span style={{ display: 'block', fontSize: 11.5, fontWeight: 500 }}>
                      {alertHint}
                    </span>
                  )}
                </span>
                {s.changeRequired && (
                  <button type="button" onClick={() => open('weather')}>
                    Review
                  </button>
                )}
              </div>
            )
          })()}
        </div>

        {isGuided && !isMobileVp && (requestsOpen || !!flight) && (
          <aside
            className="v3-guided-side"
            aria-label={flight ? `Controls for ${flight.callsign}` : 'Requests'}
          >
            {flight ? (
              renderActionConsole({
                pinned: true,
                onRectChange: setInspectorRect,
                onBackToRequests: () => {
                  choose('')
                  setRequestsOpen(true)
                },
                onOpenFlightMenu: el => {
                  const rect = el?.getBoundingClientRect()
                  openAircraftContextMenu(flight.id, rect ? rect.left : 320, rect ? rect.bottom + 4 : 80)
                },
                onClose: () => {
                  choose('')
                  setRequestsOpen(false)
                },
              })
            ) : (
              <DemandRack
                rack={demandRack}
                selectedId={selected}
                hoveredId={hoveredId}
                onHoverFlight={setHoveredId}
                onSelect={id => {
                  choose(id)
                  setRequestsOpen(false)
                }}
                onFlightContextMenu={openAircraftContextMenu}
                onClose={() => setRequestsOpen(false)}
              />
            )}
          </aside>
        )}

        {confirmTarget && (() => {
          const targetAc = s.aircraft.find(a => a.id === confirmTarget.id)
          if (!targetAc) return null
          const isAbort = confirmTarget.action === 'abort'
          return (
            <div
              className="v3-ga-confirm-toast"
              role="alertdialog"
              aria-label={isAbort ? 'Confirm abort takeoff' : 'Confirm go-around'}
            >
              <span>
                {isAbort ? (
                  <>
                    Confirm abort takeoff for <strong>{targetAc.callsign}</strong>?
                  </>
                ) : (
                  <>
                    Confirm go-around for <strong>{targetAc.callsign}</strong> inside 1.5 NM?
                  </>
                )}
              </span>
              <button
                type="button"
                className="v3-btn caution"
                onClick={() => {
                  issue(confirmTarget.id, confirmTarget.action)
                  setConfirmTarget(null)
                }}
              >
                Confirm
              </button>
              <button type="button" className="v3-btn" onClick={() => setConfirmTarget(null)}>
                Cancel
              </button>
            </div>
          )
        })()}

        {ctxMenu && (
          <AlderContextMenu
            x={ctxMenu.x}
            y={ctxMenu.y}
            label={ctxMenu.label}
            items={ctxMenu.items}
            onClose={() => setCtxMenu(null)}
          />
        )}

        {isGuided ? (
          <nav className="v3-guided-toolbelt" aria-label="Guided workspace controls">
            <button
              type="button"
              className="v3-toolbelt-btn"
              aria-pressed={requestsOpen}
              onClick={() => {
                if (flight) choose('')
                setRequestsOpen(v => !v)
              }}
            >
              <span>Requests</span>
              <strong className="v3-num">{demandRack.actionableIds.length}</strong>
            </button>
            <button
              type="button"
              className="v3-toolbelt-btn"
              aria-pressed={timetableOpen}
              onClick={toggleTimetable}
            >
              Schedule
            </button>
            <button
              type="button"
              className="v3-toolbelt-btn"
              aria-pressed={leftMenuOpen && leftDeskTab === 'radio'}
              onClick={() => openLeftDeskTab('radio')}
            >
              Radio
            </button>
            <div className="v3-toolbelt-more-wrap">
              <button
                type="button"
                className="v3-toolbelt-btn"
                aria-expanded={toolbeltMoreOpen}
                aria-haspopup="menu"
                onClick={() => setToolbeltMoreOpen(v => !v)}
              >
                <span>More ▾</span>
              </button>
              {toolbeltMoreOpen && (
                <div className="v3-toolbelt-dropdown" role="menu" aria-label="More workspace options">
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolbeltMoreOpen(false)
                      openModal({ kind: 'airport' })
                    }}
                  >
                    Airfield
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolbeltMoreOpen(false)
                      openLeftDeskTab('match')
                    }}
                  >
                    Review
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setToolbeltMoreOpen(false)
                      setQuickGuideOpen(true)
                    }}
                  >
                    Help
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    aria-label="Switch to Expert layout"
                    onClick={() => {
                      setToolbeltMoreOpen(false)
                      applyLayoutPrefs({ ...prefs, layoutMode: 'expert' })
                    }}
                  >
                    Expert
                  </button>
                </div>
              )}
            </div>
          </nav>
        ) : null}

        {wx && (
          <section className="v3-field-card v3-wx-card">
            <header>
              <button type="button" onClick={() => open('weather')}>
                <Icon name="weather" size={13} /> Weather
              </button>
              <div className="v3-toolbar-grow" />
              <button type="button" aria-label="Close weather card" onClick={() => weatherOpen(false)}>
                <Icon name="minus" size={12} />
              </button>
            </header>
            <button type="button" className="v3-wx-body" onClick={() => open('weather')}>
              <div className="v3-wx-row">
                <WindRose dir={w.windDir} />
                <div>
                  <strong className="v3-num">{wind(w)}</strong>
                  <div style={{ fontSize: 11, color: '#58616C', display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                    <span title={explainWeatherMode(w.lvp, w.vmc)}>{w.lvp ? 'LVP' : w.vmc ? 'VMC' : 'IMC'}</span>
                    <span>{Math.round(w.visibility)} m</span>
                    <span title={ABBREVIATION_TIPS.FT}>{Math.round(w.ceiling)} ft</span>
                  </div>
                </div>
              </div>
              <div className="v3-wx-mono" style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
                <span title={ABBREVIATION_TIPS.ATIS}>ATIS {atisWord(w.atis)}</span>
                <span>{s.config}</span>
                <span title={ABBREVIATION_TIPS.QNH}>QNH {Math.round(w.pressure)}</span>
                {rw && (
                  <span title={`${ABBREVIATION_TIPS.HW} ${ABBREVIATION_TIPS.XW} (${ABBREVIATION_TIPS.KT})`}>
                    HW {Math.round(rw.headwind)} XW {Math.round(Math.abs(rw.crosswind))} KT
                  </span>
                )}
              </div>
            </button>
          </section>
        )}

        {composer && (
          <section className="v3-composer" aria-label="Command composer">
            <header>
              <button type="button" aria-pressed={!keyboard} onClick={openComposer}>
                Clearance
              </button>
              <button type="button" aria-pressed={keyboard} onClick={radioFocus}>
                Command <kbd>/</kbd>
              </button>
              <div className="v3-toolbar-grow" />
              <button
                type="button"
                className="v3-toolbar-icon-btn"
                aria-label="Close command composer"
                onClick={() => showComposer(false)}
              >
                <Icon name="close" size={12} />
              </button>
            </header>
            {keyboard ? (
              <form
                onSubmit={e => {
                  e.preventDefault()
                  submit()
                }}
              >
                <span>&gt;</span>
                <div className="v3-cli-wrap">
                  <input
                    ref={input}
                    value={cli}
                    aria-label="Radio command"
                    autoComplete="off"
                    spellCheck="false"
                    placeholder={flight ? `${flight.callsign} command` : 'Callsign and command'}
                    onKeyDown={e => {
                      if (e.key === 'Tab' && suggestion) {
                        e.preventDefault()
                        updateCliDraft(suggestion + ' ')
                      }
                    }}
                    onChange={e => updateCliDraft(e.target.value.toUpperCase())}
                  />
                </div>
                {boundCliFlight && (
                  <span className="v3-cli-bound-chip" role="status">
                    <span>Sending to {boundCliFlight.callsign}</span>
                    {flight && flight.id !== boundCliFlight.id && (
                      <button
                        type="button"
                        className="v3-btn"
                        onClick={() => setCliTargetId(flight.id)}
                      >
                        Retarget
                      </button>
                    )}
                  </span>
                )}
                <button type="submit" className="v3-btn">
                  Send
                </button>
              </form>
            ) : (
              <Composer
                key={[flight?.id, flight?.state, flight?.pending, flight?.runway, flight?.crossRunway, route?.destination].join(':')}
                aircraft={s.aircraft}
                flight={flight}
                choices={choices}
                actions={actions}
                direction={direction}
                dir={dir}
                speedReq={speedReq}
                setSpeedReq={setSpeedReq}
                altReq={altReq}
                setAltReq={setAltReq}
                destination={route?.destination}
                choose={choose}
                send={(action, arg) => {
                  if (flight && issue(flight.id, action, arg)) showComposer(false)
                }}
              />
            )}
          </section>
        )}

        {flight && !composer && !(tutorialView && !tutorialView.complete && !tutorialView.failed) && (quickUnassignedRwys.length > 0 || quickNextAction) && (
          <div className="v3-map-quick-chip" role="region" aria-label={`Quick action for ${flight.callsign}`}>
            <strong className="v3-num">{flight.callsign}</strong>
            {quickUnassignedRwys.length > 0 ? (
              <>
                <span className="v3-map-quick-state">Needs RWY</span>
                {quickUnassignedRwys.map(r => (
                  <button
                    key={r}
                    type="button"
                    className="v3-btn primary v3-map-quick-btn"
                    onClick={() => issue(flight.id, 'assign', r)}
                  >
                    {r}
                  </button>
                ))}
              </>
            ) : quickNextAction ? (
              <button
                type="button"
                className={'v3-btn v3-map-quick-btn ' + (quickNextAction === 'abort' ? 'caution' : 'primary')}
                onClick={() => run(quickNextAction)}
              >
                {commands[quickNextAction][0] && <kbd>{commands[quickNextAction][0]}</kbd>}
                <span>{commands[quickNextAction][1]}</span>
              </button>
            ) : null}
          </div>
        )}

        <div className="v3-camera-bar" role="group" aria-label="Camera controls">
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(1 / 1.5)}>
            <Icon name="minus" size={14} />
          </button>
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.5)}>
            <Icon name="plus" size={14} />
          </button>
        </div>
      </main>

      <aside className="v3-right-desk" aria-label="Flight strips">
        <AlderStripRail
          s={s}
          selected={selected}
          desk={desk}
          ready={ready}
          parked={parked}
          toggleRamp={() => setParked(v => !v)}
          pin={pin}
          togglePin={() => setPin(v => !v)}
          choose={choose}
          onLocate={id => show(0, 'airport', id)}
          onNext={next}
          onInspect={id => {
            choose(id)
            openModal({ kind: 'entity' })
          }}
          onCollapse={() => setStripsOpen(false)}
          onFlightContextMenu={openAircraftContextMenu}
          feed={feed}
          paused={paused}
          hard={hard}
          hoveredId={hoveredId}
          onHoverFlight={setHoveredId}
          getQuickAction={getQuickAction}
          onQuickAction={handleQuickAction}
          hasDedicatedControlPanel={!isGuided && !isMobileVp}
        />
      </aside>

      <section
        className={'v3-dock v3-dock-host' + (!showControlDeck ? ' is-bar-only' : '')}
        aria-label="Flight control panel and shift metrics"
      >
        {/* Dedicated fixed-height Flight Control Panel — exclusively selected aircraft controls */}
        {showControlDeck && (
          <div className="v3-control-deck" aria-label="Flight control panel">
            {flight ? (
              renderActionConsole({
                dockMode: true,
                onCollapse: () => setControlOpen(false),
              })
            ) : (
              <div className="v3-control-standby" role="status">
                <Icon name="clearShield" size={14} />
                <span>Select a flight or strip to open its 4-tab controls.</span>
                <div className="v3-toolbar-grow" />
                <button
                  type="button"
                  className="v3-toolbar-icon-btn"
                  aria-label="Collapse flight control panel"
                  title="Collapse flight control panel"
                  onClick={() => setControlOpen(false)}
                >
                  <Icon name="close" size={12} />
                </button>
              </div>
            )}
          </div>
        )}

        {/* Slim read-only KPI bar (totals beside rates) — Timetable/Radio/Score live in Left Desk */}
        <div className="v3-kpi-strip" role="region" aria-label="Shift metrics">
          <div className="v3-kpi-cells v3-num">
            <span>
              <Icon name="taxi" size={12} /> <b>{hudMetrics.movements.total}</b> mv ({hudMetrics.movements.rateMvh} mv/h)
            </span>
            <span>
              <Icon name="scoreFlow" size={12} /> <b>{formatSigned(hudMetrics.score.net)}</b>
            </span>
            <span className="v3-hide-narrow">
              <Icon name="standGate" size={12} />{' '}
              <b>
                {hudMetrics.stands.total > 0
                  ? `${hudMetrics.stands.occupied}/${hudMetrics.stands.total}`
                  : '—'}
              </b>
            </span>
          </div>
          <div className="v3-toolbar-grow" />
          <div className="v3-kpi-aux-btns">
            {!isGuided && !isMobileVp && !controlOpen && (
              <button
                type="button"
                className="v3-kpi-btn"
                onClick={() => setControlOpen(true)}
              >
                <Icon name="clearShield" size={12} />
                <span>Controls</span>
              </button>
            )}
            <button
              type="button"
              className={'v3-kpi-btn' + (leftMenuOpen && leftDeskTab === 'match' ? ' active' : '')}
              onClick={() => openLeftDeskTab('match')}
            >
              <Icon name="scoreFlow" size={12} />
              <span>Details</span>
            </button>
          </div>
        </div>
      </section>

      {hasLeftPane && (
        <button
          type="button"
          className="v3-resize-v"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize left queue and radar pane"
          aria-valuemin={220}
          aria-valuemax={480}
          aria-valuenow={leftW}
          title="Drag or press Left/Right to resize. Double-click to reset."
          style={{ left: railOffset + effectiveLeftW - 3 }}
          onPointerDown={startDragLeft}
          onDoubleClick={() => setLeftW(defaultLeftW)}
          onKeyDown={e => {
            if (e.key === 'ArrowLeft') setLeftW(w => clampLeftW(w - 16))
            if (e.key === 'ArrowRight') setLeftW(w => clampLeftW(w + 16))
          }}
        />
      )}

      {hasRightPane && (
        <button
          type="button"
          className="v3-resize-v"
          role="separator"
          aria-orientation="vertical"
          aria-label="Resize right controller desk"
          aria-valuemin={260}
          aria-valuemax={560}
          aria-valuenow={rightW}
          title="Drag or press Left/Right to resize. Double-click to reset."
          style={{ right: effectiveRightW - 3 }}
          onPointerDown={startDragRight}
          onDoubleClick={() => setRightW(defaultRightW)}
          onKeyDown={e => {
            if (e.key === 'ArrowLeft') setRightW(w => clampRightW(w + 16))
            if (e.key === 'ArrowRight') setRightW(w => clampRightW(w - 16))
          }}
        />
      )}

      {showRow3 && (
        <button
          type="button"
          className="v3-resize-h"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize radar and bottom dock"
          aria-valuemin={140}
          aria-valuemax={500}
          aria-valuenow={bottomH}
          title="Drag or press Up/Down to resize. Double-click to reset."
          style={
            dockShown
              ? {
                  bottom: bottomH - 3,
                  left: railOffset + (leftMenuOpen && radarOpen ? 0 : hasLeftPane ? leftW : 0),
                  right: hasRightPane ? rightW : 0,
                }
              : {
                  bottom: bottomH - 3,
                  left: railOffset,
                  width: leftW,
                  right: 'auto',
                }
          }
          onPointerDown={startDragBottom}
          onDoubleClick={() => setBottomH(DOCK_HEIGHTS.md)}
          onKeyDown={e => {
            if (e.key === 'ArrowUp') setBottomH(h => clampBottomH(h + 16))
            if (e.key === 'ArrowDown') setBottomH(h => clampBottomH(h - 16))
          }}
        />
      )}

      <MobileContextSheet
        mode={mobileSheetMode}
        activeTab={mobileSheetTab}
        requestsCount={demandRack.actionableIds.length}
        activeCount={activeCount}
        summarySlot={
          <div className="v3-num v3-mobile-summary-row">
            <span>
              <b>{hudMetrics.movements.total}</b> mv ({hudMetrics.movements.rateMvh} mv/h)
            </span>
            <span>
              Score <b>{formatSigned(hudMetrics.score.net)}</b>
            </span>
            <span>
              Stands{' '}
              <b>
                {hudMetrics.stands.total > 0
                  ? `${hudMetrics.stands.occupied}/${hudMetrics.stands.total}`
                  : '—'}
              </b>
            </span>
            {hudMetrics.queues.vhfBusy && <span>TX {hudMetrics.queues.vhfWaiting} Q</span>}
          </div>
        }
        onModeChange={setMobileSheetMode}
        onTabChange={tab => {
          setMobileSheetTab(tab)
          if (tab === 'requests' || tab === 'flight') {
            setMobileTab('field')
            return
          }
          setMobileTab(tab)
          setMobileSheetMode('peek')
          if (tab === 'panels') {
            setTimetableOpen(false)
            setLeftMenuOpen(true)
          }
          if (tab === 'timetable') {
            setTimetableOpen(true)
            setLeftMenuOpen(true)
          }
          if (tab === 'radio') {
            setTimetableOpen(false)
            setLeftDeskTab('radio')
            setLeftMenuOpen(true)
          }
          if (tab === 'radar') setRadarOpen(true)
        }}
      >
        {mobileSheetTab === 'requests' && (
          <DemandRack
            rack={demandRack}
            selectedId={selected}
            onSelect={id => {
              choose(id)
              setMobileSheetMode('half')
            }}
            onFlightContextMenu={openAircraftContextMenu}
          />
        )}
        {mobileSheetTab === 'flight' &&
          flight &&
          renderActionConsole({
            onBackToRequests: () => {
              setMobileSheetTab('requests')
              setMobileSheetMode('half')
            },
            onClose: () => {
              choose('')
              setMobileSheetMode('peek')
              setMobileSheetTab('field')
            },
            onOpenFlightMenu: el => {
              const rect = el?.getBoundingClientRect()
              openAircraftContextMenu(flight.id, rect ? rect.left : 24, rect ? rect.bottom + 4 : 80)
            },
          })}
      </MobileContextSheet>

      {quickGuideOpen && (
        <QuickGuideDialog
          onClose={() => setQuickGuideOpen(false)}
          onStartTutorial={onRestartTutorial}
        />
      )}

      {modalKind === 'find' && (
        <AlderFindPalette
          s={s}
          onClose={() => openModal(null)}
          onSelectFlight={choose}
          onLocateFlight={id => show(0, 'airport', id)}
          onFocusArea={focusArea}
          onInspectRunway={() => openModal({ kind: 'runways' })}
          onOpenTimetable={mvId => {
            if (mvId) {
              setFocusMovementId(mvId)
              setFocusNonce(n => n + 1)
            }
            setTimetableOpen(true)
            if (vpWidth < 900) {
              setLeftMenuOpen(true)
              setMobileSheetTab('timetable')
              setMobileSheetMode('peek')
              setMobileTab('timetable')
            }
          }}
        />
      )}
      {modalKind === 'reload' && (
        <Dialog
          title="Save before reloading?"
          close={savingReload ? undefined : () => openModal(null)}
        >
          {(() => {
            const liveCount = s.aircraft.filter(a => a.state !== 'HANDED_OFF').length
            const unsavedMin =
              lastSavedZulu !== null ? Math.max(0, Math.round((s.zulu - lastSavedZulu) / 60)) : null
            const saveFresh = unsavedMin !== null && unsavedMin < 1
            return (
              <div className="v3-reload-pane">
                <div className="v3-reload-ledger" role="status" aria-live="polite">
                  <div className="v3-reload-watch">
                    <span className="v3-reload-clock v3-num">
                      {time(s.zulu % 86400, true)}Z
                    </span>
                    <span className="v3-reload-meta">
                      {s.airport} · {liveCount} live · {s.stats.departures} dep
                    </span>
                  </div>
                  <div className={'v3-reload-stamp ' + (saveFresh ? 'is-ok' : 'is-warn')}>
                    <strong>
                      <span className="v3-reload-dot" aria-hidden="true" />
                      {lastSavedZulu !== null
                        ? `Last saved ${time(lastSavedZulu % 86400, true)}Z`
                        : 'Unsaved watch'}
                    </strong>
                    <span>
                      {lastSavedZulu !== null
                        ? saveFresh
                          ? 'Up to date'
                          : `${unsavedMin} min since last save`
                        : 'No save yet for this shift.'}
                    </span>
                  </div>
                </div>

                {reloadSaveError && (
                  <p className="v3-reload-error" role="alert">
                    {reloadSaveError}
                  </p>
                )}

                <div className="v3-reload-stack">
                  <button
                    type="button"
                    className="v3-reload-card is-primary"
                    title="Save shift and return to start screen"
                    disabled={savingReload}
                    onClick={() => void saveAndReload()}
                  >
                    <span className="v3-inline-ico">
                      <Icon name="replay" size={14} />
                      <strong>{savingReload ? 'Saving...' : 'Save and reload'}</strong>
                    </span>
                    <span className="v3-reload-arrow" aria-hidden="true">
                      →
                    </span>
                  </button>

                  <button
                    type="button"
                    className="v3-reload-card"
                    title="Save progress and stay on desk"
                    disabled={savingReload}
                    onClick={() => void saveAndStay()}
                  >
                    <span className="v3-inline-ico">
                      <Icon name="airport" size={14} />
                      <strong>Save shift</strong>
                    </span>
                    <span className="v3-reload-arrow" aria-hidden="true">
                      ⌘S
                    </span>
                  </button>
                </div>

                <div className="v3-reload-foot">
                  <button
                    type="button"
                    className="v3-reload-danger"
                    title="Returns to start screen and loses unsaved progress"
                    disabled={savingReload}
                    onClick={reloadWithoutSaving}
                  >
                    <span className="v3-inline-ico">
                      <Icon name="alert" size={13} />
                      <span>Reload without saving</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    className="v3-reload-cancel"
                    title="Dismiss and continue shift (Esc)"
                    disabled={savingReload}
                    onClick={() => openModal(null)}
                  >
                    <span>Keep playing</span>
                    <kbd>Esc</kbd>
                  </button>
                </div>
              </div>
            )
          })()}
        </Dialog>
      )}
      {modalKind === 'legend' && <LegendDialog onClose={() => openModal(null)} />}
      {modalKind === 'runways' && (
        <RunwayInspectorDialog
          s={s}
          onClose={() => openModal(null)}
          onOpenRunways={() => openModal({ kind: 'settings', tab: 'runways' })}
        />
      )}
      {modalKind === 'entity' && flight && (
        <EntityInspectorDialog
          s={s}
          flight={flight}
          onClose={() => openModal(null)}
          onLocate={() => {
            openModal(null)
            show(0, 'airport', flight.id)
          }}
        />
      )}
    </div>
  )
}

function Composer({
  aircraft,
  flight,
  choices,
  actions,
  direction,
  dir,
  speedReq,
  setSpeedReq,
  altReq,
  setAltReq,
  destination,
  choose,
  send,
}: {
  aircraft: Aircraft[]
  flight?: Aircraft
  choices: string[]
  actions: Action[]
  direction: number
  dir: (v: number) => void
  speedReq: number
  setSpeedReq: (v: number) => void
  altReq: number
  setAltReq: (v: number) => void
  destination?: string
  choose: (id: string) => void
  send: (action: Action, arg?: number | string) => void
}) {
  const [draft, setDraft] = useState<Action | ''>('')
  const [runway, setRunway] = useState('')
  const list: Action[] = !flight?.pending && choices.length ? [...actions, 'assign'] : actions
  const action =
    draft && list.includes(draft)
      ? draft
      : !draft && actions.length === 1 && !flight?.pending && !['abort', 'goaround', 'immediate'].includes(actions[0])
        ? actions[0]
        : ''
  const needsRunway = action === 'assign'
  const runwayText =
    flight && action && ['cross', 'land', 'landafter', 'takeoff', 'lineup', 'immediate'].includes(action)
      ? runwayName(flight)
      : ''
  const arg = needsRunway
    ? runway
    : action === 'heading'
      ? direction
      : action === 'speed'
        ? speedReq
        : action === 'altitude'
          ? altReq
          : action === 'taxi'
            ? destination
            : action === 'cross'
              ? runwayText
              : undefined
  const ready = !!flight && !!action && (!needsRunway || choices.includes(runway))
  return (
    <form
      onSubmit={e => {
        e.preventDefault()
        if (ready && action) send(action, arg)
      }}
    >
      <select aria-label="Radio aircraft" value={flight?.id ?? ''} onChange={e => choose(e.target.value)}>
        <option value="">Aircraft</option>
        {aircraft
          .filter(a => a.state !== 'HANDED_OFF')
          .map(a => (
            <option key={a.id} value={a.id}>
              {a.callsign}
            </option>
          ))}
      </select>
      <select
        aria-label="Radio clearance"
        disabled={!list.length}
        value={action}
        onChange={e => setDraft(e.target.value as Action)}
      >
        <option value="" disabled>
          {flight?.radioStage ? 'Busy' : flight && !list.length ? 'Monitor' : 'Clearance'}
        </option>
        {list.map(a => (
          <option key={a} value={a}>
            {commands[a][1]}
          </option>
        ))}
      </select>
      {needsRunway ? (
        <select aria-label="Radio runway" value={runway} onChange={e => setRunway(e.target.value)}>
          <option value="" disabled>
            RWY
          </option>
          {choices.map(r => (
            <option key={r}>{r}</option>
          ))}
        </select>
      ) : action === 'heading' ? (
        <input
          aria-label="Radio heading"
          type="number"
          min={1}
          max={360}
          value={direction}
          onChange={e => dir(Math.max(1, Math.min(360, Number(e.target.value))))}
        />
      ) : action === 'speed' ? (
        <input
          aria-label="Radio speed"
          type="number"
          min={50}
          max={260}
          step={5}
          value={speedReq}
          onChange={e => setSpeedReq(Math.max(50, Math.min(260, Number(e.target.value) || 50)))}
        />
      ) : action === 'altitude' ? (
        <input
          aria-label="Radio altitude"
          type="number"
          min={flight ? getVectorLockState(flight).altFloorFt : 1500}
          max={12000}
          step={100}
          value={altReq}
          onChange={e => {
            const floor = flight ? getVectorLockState(flight).altFloorFt : 1500
            setAltReq(Math.max(floor, Math.min(12000, Number(e.target.value) || floor)))
          }}
        />
      ) : runwayText || (action === 'taxi' && destination) ? (
        <output style={{ fontSize: 12, fontWeight: 600 }}>{runwayText || destination}</output>
      ) : null}
      <button type="submit" className="v3-btn" disabled={!ready}>
        Send
      </button>
    </form>
  )
}
