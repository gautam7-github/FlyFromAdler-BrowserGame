import { toggleBudget } from './BudgetPanel'
import { AddStripPicker, WorkspaceStripStack, type WorkspaceStripItem, type WorkspaceStripKind } from './WorkspaceStrips'
import React, { useEffect, useRef, useState } from 'react'
import type { Simulation, Aircraft, Action, Point } from '../../model/types'
import { getAirport } from '../../model/airports'
import { Scope } from '../canvas/Scope'
import type { View } from '../canvas/map'
import { Icon, WindRose, atisWord, type Panel } from './Chrome'
import {
  AUTOSAVE_INTERVAL_MS,
  saveShift,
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
import { DOCK_HEIGHTS, STRIP_WIDTH_STD, STRIP_WIDTH_WIDE, type DeskScope, type DockSize, type MobileWorkspaceTab } from '../ui/tokens'
import { AlderToolbar } from '../ui/AlderToolbar'
import { AlderLeftRail } from '../ui/AlderLeftRail'
import { AlderStripRail } from '../ui/AlderStripRail'
import { AlderTimetableGrid } from '../ui/AlderTimetableGrid'
import { AlderRadioConsole } from '../ui/AlderRadioConsole'
import { AlderActionConsole } from '../ui/AlderActionConsole'
import { AlderFindPalette } from '../ui/AlderFindPalette'
import { AirportSummaryDialog, EntityInspectorDialog, LegendDialog, RunwayInspectorDialog } from '../ui/AlderInspectors'
import { ALDER_CAMERA_PRESETS } from '../../model/airports/alder/fixtures'
import { createFlightTraceEngine } from '../../model/engines/flight-trace-engine'

type Props = {
  sim: Simulation
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  panel: Panel
  open: (p: Panel) => void
  notify: (msg: string) => void
  end: () => void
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
  ['land', 'Click the nearest arrival on final and clear it to land.'],
  ['pushback', 'Pick a parked departure and approve pushback from the stand.'],
  ['taxi', 'Once the tug clears, click the highlighted destination or press T to taxi.'],
  ['lineup', 'Check final is clear, line them up with L, then clear for takeoff with K.'],
]

type CameraState = { preset: number; change: number; focus?: string; zoom?: number; center?: Point; scale?: number }

export function Game(props: Props) {
  const { sim, prefs, setPrefs, panel, open, notify, end } = props
  const s = sim.state
  const w = s.weather
  const hard = s.options.difficulty === 'hardcore'
  const isWideInit = typeof innerWidth === 'number' ? innerWidth >= 1024 : true

  const [selected, select] = useState('')
  const [view, setView] = useState<View>('airport')
  const [camera, setCamera] = useState<CameraState>({ preset: 0, change: 0 })
  const [prevCamera, setPrevCamera] = useState<CameraState | null>(null)
  const [desk, setDesk] = useState<DeskScope>('BOTH')
  const [speed, setSpeed] = useState(1)
  const [paused, pause] = useState(s.options.difficulty === 'practice')
  const [guide, setGuide] = useState(() => (prefs.tutorial && s.options.traffic > 0 ? 0 : prompts.length))

  const savedLayout = restore<{ rightW?: number; bottomH?: number; railOpen?: boolean }>('layout.v3', {})
  const [railOpen, setRailOpen] = useState(() => savedLayout.railOpen ?? true)
  const [rightW, setRightW] = useState(() => Math.min(560, Math.max(260, savedLayout.rightW ?? (typeof innerWidth === 'number' && innerWidth >= 1440 ? STRIP_WIDTH_WIDE : STRIP_WIDTH_STD))))
  const [bottomH, setBottomH] = useState(() => Math.min(500, Math.max(140, savedLayout.bottomH ?? DOCK_HEIGHTS.md)))
  const [stripsOpen, setStripsOpen] = useState(() => (typeof innerWidth === 'number' ? innerWidth >= 900 : true))
  const [dockSize, setDockSize] = useState<DockSize>(() => (isWideInit ? 'md' : 'hidden'))
  const [dockTab, setDockTab] = useState<'control' | 'timetable'>('control')
  const [radioOpen, setRadioOpen] = useState(() => isWideInit)
  const [camMenuOpen, setCamMenuOpen] = useState(false)
  const [mobileTab, setMobileTab] = useState<MobileWorkspaceTab>('field')
  const traceRef = useRef<ReturnType<typeof createFlightTraceEngine> | null>(null)
  if (!traceRef.current) traceRef.current = createFlightTraceEngine()
  traceRef.current.sync(s.aircraft, s.time)

  useEffect(() => {
    save('layout.v3', { rightW, bottomH, railOpen })
  }, [rightW, bottomH, railOpen])

  const clampRightW = (v: number) => {
    const maxW = Math.max(280, (typeof innerWidth === 'number' ? innerWidth : 1280) - 360)
    return Math.round(Math.min(560, maxW, Math.max(260, v)))
  }
  const clampBottomH = (v: number) => {
    const maxH = Math.max(180, (typeof innerHeight === 'number' ? innerHeight : 800) - 220)
    return Math.round(Math.min(500, maxH, Math.max(140, v)))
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
  const [mini, setMini] = useState(false)
  const [pickerOpen, setPickerOpen] = useState(false)
  const [channel, tune] = useState<'TWR' | 'ALL' | 'RAMP'>('TWR')
  const [parked, setParked] = useState(false)
  const [hoverRwy, hover] = useState('')
  const [intent, intend] = useState<Action>()
  const [cli, type] = useState('')
  const [direction, dir] = useState(220)
  const [speedReq, setSpeedReq] = useState(160)
  const [altReq, setAltReq] = useState(3000)
  const [keyboard, setKeyboard] = useState(false)
  const [composer, showComposer] = useState(false)
  const [more, setMore] = useState(false)
  const [lastSavedAt, setLastSavedAt] = useState<number | null>(null)
  const [overlay, setOverlay] = useState<'find' | 'legend' | 'runways' | 'airport' | 'entity' | null>(null)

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

  const handleSave = (reason: 'manual' | 'auto' = 'manual') => {
    const rec = saveShift(sim, reason)
    if (!rec) {
      if (reason === 'manual') notify('Could not save shift.')
      return
    }
    setLastSavedAt(rec.savedAt)
    notify(
      reason === 'auto'
        ? 'Autosaved shift · ' + time(sim.state.zulu % 86400, true) + 'Z'
        : 'Shift saved · ' + time(sim.state.zulu % 86400, true) + 'Z',
    )
  }

  useEffect(() => {
    const id = window.setInterval(() => {
      if (!sim.state.ended) handleSave('auto')
    }, AUTOSAVE_INTERVAL_MS)
    return () => window.clearInterval(id)
  }, [sim])

  const [, update] = useState(0)
  const refresh = () => update(n => n + 1)
  const input = useRef<HTMLInputElement>(null)
  const last = useRef(s.radio.at(-1))

  const help = guide < prompts.length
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
  const towerRecent = s.radio.findLast(m => m.channel === 'TWR')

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

  const frozen = paused || (!!panel && !hard) || panel === 'end' || panel === 'debrief' || panel === 'error'
  const live = useRef({ frozen, speed, prefs, end, hard })
  live.current = { frozen, speed, prefs, end, hard }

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
          sim.step(dt * active.speed)
          recordPhysics(performance.now() - t)
        } catch {
          open('error')
          return
        }
        if (sim.state.ended) {
          active.end()
          return
        }
        if (sim.state.time < sim.state.slowUntil && active.speed !== 1) setSpeed(1)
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
    if (guide === prompts.length && prefs.tutorial && s.options.traffic > 0) setPrefs({ ...prefs, tutorial: false })
  }, [guide])

  function issue(id: string, action: Action, arg?: string | number) {
    const a = s.aircraft.find(q => q.id === id)
    if (a?.pending === action) return false
    const result = sim.command(id, action, arg)
    if (result.ok) {
      clickTone(prefs)
      intend(undefined)
      hover('')
    }
    if (!result.ok) notify(result.message)
    else if (paused) notify('Queued — unpause when you’re ready to hear the pilot read it back.')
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
    if (focus) setPrevCamera(camera)
    setView(v)
    setCamera(({ change }) => ({ preset, change: change + 1, focus }))
    if (typeof innerWidth === 'number' && innerWidth < 900) setMobileTab('field')
  }

  function focusArea(center: Point, scale: number) {
    setPrevCamera(camera)
    setView('airport')
    setCamera(({ change }) => ({ preset: 0, change: change + 1, center, scale }))
    if (typeof innerWidth === 'number' && innerWidth < 900) setMobileTab('field')
  }

  function backCamera() {
    if (!prevCamera) return
    setCamera({ ...prevCamera, change: camera.change + 1 })
    setPrevCamera(null)
  }

  function zoom(factor: number) {
    setCamera(({ change, preset }) => ({ change: change + 1, preset, zoom: factor }))
  }

  function choose(id: string) {
    setMore(false)
    intend(undefined)
    hover('')
    select(id)
    const a = s.aircraft.find(q => q.id === id)
    if (a) {
      dir(Math.round(a.assignedHeading) || 220)
      setSpeedReq(a.speedTarget > 0 ? Math.round(a.speedTarget) : Math.max(60, kt(a.ias) || 160))
      setAltReq(a.assignedAltitude ?? Math.max(1000, Math.round((Math.round(a.z * 3.28084) || 3000) / 500) * 500))
    }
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
      notify('All quiet — no aircraft are waiting for a clearance right now.')
      return
    }
    choose(list[(list.findIndex(a => a.id === selected) + 1) % list.length].id)
  }

  function submit() {
    const parsed = parseCommand(cli, s.aircraft, flight)
    if ('error' in parsed) {
      notify(parsed.error)
      return
    }
    choose(parsed.id)
    if (issue(parsed.id, parsed.action, parsed.arg)) {
      type('')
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
      notify('Rewound to ' + time(sim.state.time) + '.')
      choose('')
      refresh()
    }
  }

  function resetLayout() {
    const wide = typeof innerWidth === 'number' ? innerWidth >= 1024 : true
    setRailOpen(true)
    setRightW(typeof innerWidth === 'number' && innerWidth >= 1440 ? STRIP_WIDTH_WIDE : STRIP_WIDTH_STD)
    setBottomH(DOCK_HEIGHTS.md)
    setStripsOpen(typeof innerWidth === 'number' ? innerWidth >= 900 : true)
    setDockSize(wide ? 'md' : 'hidden')
    setRadioOpen(wide)
    setMobileTab('field')
    weatherOpen(false)
    setMini(false)
    show(0, 'airport')
  }

  function toggleDockRadio() {
    setRadioOpen(v => !v)
  }

  const handler = useRef<(e: KeyboardEvent) => void>(() => {})
  handler.current = e => {
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault()
      setOverlay(o => (o === 'find' ? null : 'find'))
      return
    }
    if (panel || overlay || e.ctrlKey || e.metaKey || e.altKey || e.repeat) return
    if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) {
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
    } else if (k === ' ' && !(e.target instanceof HTMLButtonElement && e.target.matches(':focus-visible'))) {
      e.preventDefault()
      togglePause()
    } else if (k === 'ESCAPE') {
      if (composer) showComposer(false)
      else if (more) setMore(false)
      else choose('')
    } else if (k === '?') open('controls')
    else if (k === '/') {
      e.preventDefault()
      radioFocus()
    } else if (k === 'R') {
      e.preventDefault()
      toggleDockRadio()
    } else if (k === 'V') setPrefs({ ...prefs, vector: (prefs.vector + 30) % 90 })
    else if (['1', '2', '3'].includes(k)) show(+k, k === '1' ? 'radar' : 'airport')
    else if (byKey[k] || k === 'Q') {
      e.preventDefault()
      run(keyAction(k, actions))
    }
  }

  useEffect(() => {
    const key = (e: KeyboardEvent) => handler.current(e)
    window.addEventListener('keydown', key)
    return () => window.removeEventListener('keydown', key)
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
  const hasRightPane = stripsOpen || radioOpen
  const hasBottomPane = dockSize !== 'hidden' || radioOpen
  const shellStyle = {
    '--v3-rail-w': railOpen ? '44px' : '0px',
    '--v3-dock-h': hasBottomPane ? `${bottomH}px` : '0px',
    '--v3-strip-w': hasRightPane ? `${rightW}px` : '0px',
  } as React.CSSProperties

  return (
    <div
      className={
        'play alder-v3' +
        (!railOpen ? ' rail-hidden' : '') +
        (!stripsOpen ? ' strips-folded' : '') +
        (dockSize === 'hidden' ? ' dock-hidden' : '') +
        (!radioOpen ? ' radio-hidden' : '')
      }
      data-tab={mobileTab}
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
        togglePause={togglePause}
        speed={speed}
        setSpeed={setSpeed}
        canRewind={canGoBack}
        onRewind={doRewind}
        onOpen={open}
        onFind={() => setOverlay('find')}
        onSave={() => handleSave('manual')}
        lastSavedAt={lastSavedAt}
        onAirportInfo={() => setOverlay('airport')}
        onRunwayInfo={() => setOverlay('runways')}
        onLegend={() => setOverlay('legend')}
        onResetLayout={resetLayout}
        prefs={prefs}
        setPrefs={setPrefs}
        airsideCount={airsideCount}
        onSurfaceClear={sim.surfaceClear ? doSurface : undefined}
        onFull={() => full(notify)}
        railOpen={railOpen}
        onToggleRail={() => setRailOpen(v => !v)}
      />

      <AlderLeftRail
        mini={mini && view === 'airport'}
        toggleMini={() => {
          if (view !== 'airport') show(0, 'airport')
          setMini(v => !v || view !== 'airport')
        }}
        wx={wx}
        toggleWx={() => weatherOpen(v => !v)}
        prefs={prefs}
        setPrefs={setPrefs}
        stripsOpen={stripsOpen}
        toggleStrips={() => setStripsOpen(v => !v)}
        dockSize={dockSize}
        toggleDock={() => setDockSize(sz => (sz === 'hidden' ? 'md' : 'hidden'))}
        radioOpen={radioOpen}
        toggleRadio={toggleDockRadio}
        onOpenLegend={() => setOverlay('legend')}
      />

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
        />

        {view === 'airport' && mini && (
          <section className="v3-field-card v3-inset-card" aria-label="Radar inset">
            <header>
              <button type="button" onClick={() => show(1, 'radar')}>
                <Icon name="radar" size={13} /> Radar inset
              </button>
              <div className="v3-toolbar-grow" />
              <button
                type="button"
                aria-label="Close radar inset"
                onClick={() => setMini(false)}
              >
                <Icon name="minus" size={12} />
              </button>
            </header>
            <div className="v3-inset-body">
              <Scope
                sim={sim}
                prefs={prefs}
                selected={selected}
                view="radar"
                onSelect={choose}
                mini
                onRadar={(id?: string) => {
                  if (id) choose(id)
                  show(1, 'radar', id)
                }}
              />
            </div>
          </section>
        )}

        {wx && (
          <section className={'v3-field-card v3-wx-card' + (view === 'airport' && mini ? ' below-inset' : '')}>
            <header>
              <button type="button" onClick={() => open('weather')}>
                <Icon name="weather" size={13} /> Weather
              </button>
              <span className="v3-num" style={{ marginLeft: 'auto', fontSize: 11 }}>
                {time(s.zulu % 86400, true)}Z
              </span>
              <button type="button" aria-label="Close weather card" onClick={() => weatherOpen(false)}>
                <Icon name="minus" size={12} />
              </button>
            </header>
            <button type="button" className="v3-wx-body" onClick={() => open('weather')}>
              <div className="v3-wx-row">
                <WindRose dir={w.windDir} />
                <div>
                  <strong className="v3-num">{wind(w)}</strong>
                  <div style={{ fontSize: 11, color: '#58616C' }}>
                    {w.lvp ? 'LVP' : w.vmc ? 'VMC' : 'IMC'} · {Math.round(w.visibility)} m · {Math.round(w.ceiling)} ft
                  </div>
                </div>
              </div>
              <div className="v3-wx-mono">
                INFO {atisWord(w.atis)} · {s.config} · Q{Math.round(w.pressure)}
                {rw ? ` · HW ${Math.round(rw.headwind)} / XW ${Math.round(Math.abs(rw.crosswind))} kt` : ''}
              </div>
            </button>
          </section>
        )}

        {awaitingFirst && (
          <section className="v3-cold-card" aria-label="Arrival feed">
            <Icon name="radar" size={17} />
            <div>
              <strong>{s.options.traffic === 0 ? 'Traffic off' : 'Airport clear'}</strong>{' '}
              <span>
                {s.options.traffic === 0
                  ? `${getAirport(s.airport).meta.shortName} ready in sandbox.`
                  : feed?.pending
                    ? 'Approach holding first inbound.'
                    : feed?.nextAt != null
                      ? `Next inbound in ${Math.max(0, Math.ceil(feed.nextAt - s.time))} s`
                      : 'Awaiting first inbound from Approach.'}
              </span>
            </div>
            {!hard && paused ? (
              <button type="button" onClick={togglePause}>
                <Icon name="play" size={12} />
                {s.options.traffic > 0 ? 'Start traffic' : 'Resume clock'}
              </button>
            ) : view !== 'radar' ? (
              <button type="button" onClick={() => show(1, 'radar')}>
                Watch radar
              </button>
            ) : null}
          </section>
        )}

        {checking.length > 0 && checking[0].id !== flight?.id && (
          <button type="button" className="v3-readback-chip" onClick={() => choose(checking[0].id)}>
            <Icon name="radio" size={14} />
            <span>
              {checking[0].callsign} · Verify readback{' '}
              <strong>{Math.max(0, Math.ceil(checking[0].radioUntil - s.time))}s</strong>
            </span>
          </button>
        )}

        {help && target && !awaitingFirst && (
          <div key={guide} className="v3-top-notice" style={{ top: checking.length > 0 ? 96 : 52 }}>
            <span>
              <strong>Guide {guide + 1}/{prompts.length}:</strong> {prompts[guide][1]}
            </span>
            <button type="button" onClick={() => choose(target.id)}>
              {target.callsign} · Select
            </button>
            <button type="button" onClick={() => setGuide(prompts.length)}>
              Skip
            </button>
          </div>
        )}

        {(alert || s.changeRequired || (view === 'weather' && !awaitingFirst)) && (
          <div
            role={alert ? 'alert' : 'status'}
            className={'v3-top-notice' + (alert ? ' urgent' : s.changeRequired ? ' warn' : '')}
          >
            <span>
              {alert ||
                (s.changeRequired
                  ? s.changeIn > 0
                    ? 'Runway change · ' + time(s.changeIn)
                    : 'Runway change due · draining traffic'
                  : w.surface + ' · ' + (w.lvp ? 'Low visibility' : w.vmc ? 'Visual conditions' : 'Instrument conditions'))}
            </span>
            {s.changeRequired && (
              <button type="button" onClick={() => open('weather')}>
                Review
              </button>
            )}
          </div>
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
                style={{ width: 24, height: 24 }}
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
                    placeholder={flight ? `${flight.callsign} · command` : 'Callsign + command'}
                    onKeyDown={e => {
                      if (e.key === 'Tab' && suggestion) {
                        e.preventDefault()
                        type(suggestion + ' ')
                      }
                    }}
                    onChange={e => type(e.target.value.toUpperCase())}
                  />
                </div>
                <button type="submit" className="v3-btn primary">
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

        <div className="v3-camera-bar" role="group" aria-label="Camera controls">
          <div className="v3-menu-wrap">
            <button
              type="button"
              aria-label="Camera presets"
              aria-expanded={camMenuOpen}
              title="Camera viewpoints"
              onClick={() => setCamMenuOpen(v => !v)}
            >
              <span>Presets</span>
            </button>
            {camMenuOpen && (
              <div className="v3-popover above" role="menu" aria-label="Camera presets">
                <h4>Standard views</h4>
                <button type="button" role="menuitem" onClick={() => { setCamMenuOpen(false); show(0, 'airport') }}>
                  <span>Fit airport</span>
                </button>
                <button type="button" role="menuitem" onClick={() => { setCamMenuOpen(false); show(1, 'radar') }}>
                  <span>Full CTR</span>
                  <kbd>1</kbd>
                </button>
                <button type="button" role="menuitem" onClick={() => { setCamMenuOpen(false); show(2, 'airport') }}>
                  <span>4 NM final</span>
                  <kbd>2</kbd>
                </button>
                <button type="button" role="menuitem" onClick={() => { setCamMenuOpen(false); show(3, 'airport') }}>
                  <span>Active threshold</span>
                  <kbd>3</kbd>
                </button>
                <h4>Alder landmarks</h4>
                {ALDER_CAMERA_PRESETS.map(p => (
                  <button
                    key={p.id}
                    type="button"
                    role="menuitem"
                    onClick={() => {
                      setCamMenuOpen(false)
                      focusArea(p.center, p.scale)
                    }}
                  >
                    <span>{p.label}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          {prevCamera && (
            <button type="button" aria-label="Back to previous camera" title="Previous camera" onClick={backCamera}>
              <Icon name="replay" size={13} />
            </button>
          )}
          <button type="button" aria-label="Center airport" title="Fit airport" onClick={() => show(0, 'airport')}>
            <Icon name="focus" size={14} />
          </button>
          <button type="button" aria-label="Zoom out" title="Zoom out" onClick={() => zoom(1 / 1.5)}>
            <Icon name="minus" size={14} />
          </button>
          <button type="button" aria-label="Zoom in" title="Zoom in" onClick={() => zoom(1.5)}>
            <Icon name="plus" size={14} />
          </button>
          {s.options.mode === 'sandbox' && (
            <button type="button" aria-label="Performance telemetry" title="Telemetry (F8)" onClick={toggleBudget}>
              <Icon name="radar" size={13} />
            </button>
          )}
        </div>
      </main>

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
          setOverlay('entity')
        }}
        onCollapse={() => setStripsOpen(false)}
        onAddStrip={() => setPickerOpen(v => !v)}
        addingStrip={pickerOpen}
        picker={<AddStripPicker onAdd={addWorkspaceStrip} onClose={() => setPickerOpen(false)} />}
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
        feed={feed}
      />

      <section className="v3-dock v3-dock-host" aria-label="Flight control and timetable dock">
        <div className="v3-dock-tabs" role="tablist" aria-label="Bottom dock views">
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'control'}
            className={'v3-dock-tab' + (dockTab === 'control' ? ' active' : '')}
            onClick={() => setDockTab('control')}
          >
            Flight Control{flight ? ` · ${flight.callsign}` : ''}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={dockTab === 'timetable'}
            className={'v3-dock-tab' + (dockTab === 'timetable' ? ' active' : '')}
            onClick={() => setDockTab('timetable')}
          >
            Timetable ({s.timetable?.length ?? 0})
          </button>
          <div className="v3-toolbar-grow" />
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            style={{ width: 24, height: 24 }}
            aria-label="Hide bottom dock"
            title="Collapse bottom dock"
            onClick={() => setDockSize('hidden')}
          >
            <Icon name="close" size={12} />
          </button>
        </div>

        <div className="v3-dock-panel" style={dockTab === 'control' ? undefined : { display: 'none' }}>
          <AlderActionConsole
            docked
            s={s}
            flight={flight}
            trace={flight ? traceRef.current?.get(flight.id) : undefined}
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
            more={more}
            setMore={setMore}
            expected={expected}
            onLocate={() => flight && show(0, 'airport', flight.id)}
            onClose={() => choose('')}
            onInspect={() => flight && setOverlay('entity')}
            onRun={run}
            onIssue={(action, arg) => flight && issue(flight.id, action, arg)}
            onCancel={() => {
              if (!flight) return
              const cancelled = flight.pending
              const r = sim.cancel(flight.id)
              if (!r.ok) notify(r.message)
              else if (guide > 0 && cancelled === prompts[guide - 1][0]) setGuide(guide - 1)
              refresh()
            }}
            onFollowMe={enabled => {
              if (!flight) return
              const r = sim.setFollowMe?.(flight.id, enabled)
              if (r) notify(r.message)
              refresh()
            }}
            onOpenComposer={openComposer}
            onOpenCli={radioFocus}
          />
        </div>

        <div className="v3-dock-panel v3-dock-tt-slot" style={dockTab === 'timetable' ? undefined : { display: 'none' }}>
          <AlderTimetableGrid
            s={s}
            selectedFlightId={selected}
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
            dockSize={dockSize}
            setDockSize={sz => {
              setDockSize(sz)
              if (sz !== 'hidden') setBottomH(DOCK_HEIGHTS[sz])
            }}
          />
        </div>
      </section>

      <AlderRadioConsole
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
        onCollapse={() => setRadioOpen(false)}
      />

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
          title="Drag or press ←/→ to resize · Double-click to reset"
          style={{ right: rightW - 3 }}
          onPointerDown={startDragRight}
          onDoubleClick={() => setRightW(STRIP_WIDTH_STD)}
          onKeyDown={e => {
            if (e.key === 'ArrowLeft') setRightW(w => clampRightW(w + 16))
            if (e.key === 'ArrowRight') setRightW(w => clampRightW(w - 16))
          }}
        />
      )}

      {hasBottomPane && (
        <button
          type="button"
          className="v3-resize-h"
          role="separator"
          aria-orientation="horizontal"
          aria-label="Resize bottom timetable and radio row"
          aria-valuemin={140}
          aria-valuemax={500}
          aria-valuenow={bottomH}
          title="Drag or press ↑/↓ to resize · Double-click to reset"
          style={{ bottom: bottomH - 3 }}
          onPointerDown={startDragBottom}
          onDoubleClick={() => setBottomH(DOCK_HEIGHTS.md)}
          onKeyDown={e => {
            if (e.key === 'ArrowUp') setBottomH(h => clampBottomH(h + 16))
            if (e.key === 'ArrowDown') setBottomH(h => clampBottomH(h - 16))
          }}
        />
      )}

      <nav className="v3-mobile-tabs" role="tablist" aria-label="Workspace tabs">
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'field'}
          onClick={() => setMobileTab('field')}
        >
          <Icon name="airport" size={16} />
          <span>Field</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'strips'}
          onClick={() => {
            setStripsOpen(true)
            setMobileTab('strips')
          }}
        >
          <Icon name="strips" size={16} />
          <span>Strips{activeCount > 0 ? ` (${activeCount})` : ''}</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'times'}
          onClick={() => {
            setDockSize('md')
            setMobileTab('times')
          }}
        >
          <Icon name="clock" size={16} />
          <span>Times</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobileTab === 'radio'}
          onClick={() => {
            setRadioOpen(true)
            setMobileTab('radio')
          }}
        >
          <Icon name="radio" size={16} />
          <span>Radio</span>
        </button>
      </nav>

      {overlay === 'find' && (
        <AlderFindPalette
          s={s}
          onClose={() => setOverlay(null)}
          onSelectFlight={choose}
          onLocateFlight={id => show(0, 'airport', id)}
          onFocusArea={focusArea}
          onInspectRunway={() => setOverlay('runways')}
        />
      )}
      {overlay === 'legend' && <LegendDialog onClose={() => setOverlay(null)} />}
      {overlay === 'runways' && (
        <RunwayInspectorDialog
          s={s}
          onClose={() => setOverlay(null)}
          onOpenWeather={() => {
            setOverlay(null)
            open('weather')
          }}
        />
      )}
      {overlay === 'airport' && <AirportSummaryDialog s={s} onClose={() => setOverlay(null)} />}
      {overlay === 'entity' && flight && (
        <EntityInspectorDialog
          s={s}
          flight={flight}
          onClose={() => setOverlay(null)}
          onLocate={() => {
            setOverlay(null)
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
      ) : runwayText || (action === 'taxi' && destination) ? (
        <output style={{ fontSize: 12, fontWeight: 600 }}>{runwayText || destination}</output>
      ) : null}
      <button type="submit" className="v3-btn primary" disabled={!ready}>
        Send
      </button>
    </form>
  )
}
