import React, { useEffect, useRef, useState } from 'react'
import { getAirport } from '../../model/airports'
import type { Aircraft, SimState } from '../../model/types'
import type { View } from '../canvas/map'
import { getSolarState, type SolarPhase } from '../canvas/day-night'
import { Icon, IButton, type IconName, type Panel } from './Chrome'
import { time, wind, getPhase, type Preferences } from '../../controller/core'
import { getMasterVolume, setMasterVolume } from '../../controller/audio/audio'

export type DockEntry = {
  name: string
  go: () => void
  key?: string
  checked?: boolean
  disabled?: boolean
  danger?: boolean
  note?: string
  group?: string
}

export function WsFlyout({
  label,
  entries,
  className = '',
}: {
  label: string
  entries: DockEntry[]
  className?: string
}) {
  const [active, set] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)

  useEffect(() => {
    if (!active) return
    const close = (e: Event) => {
      if (!box.current?.contains(e.target as Node)) set(false)
    }
    document.addEventListener('pointerdown', close, true)
    document.addEventListener('focusin', close, true)
    return () => {
      document.removeEventListener('pointerdown', close, true)
      document.removeEventListener('focusin', close, true)
    }
  }, [active])

  function onKey(e: React.KeyboardEvent) {
    if (e.key === 'Escape' && active) {
      e.preventDefault()
      e.stopPropagation()
      set(false)
      trigger.current?.focus()
      return
    }
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    e.preventDefault()
    set(true)
    const k = e.key
    requestAnimationFrame(() => {
      const buttons = Array.from(box.current?.querySelectorAll<HTMLButtonElement>('.gx-menu-list button:enabled') ?? [])
      const i = buttons.findIndex(b => b === document.activeElement)
      buttons[
        k === 'Home' ? 0 : k === 'End' ? buttons.length - 1 : k === 'ArrowUp' ? (i <= 0 ? buttons.length - 1 : i - 1) : (i + 1) % buttons.length
      ]?.focus()
    })
  }

  return (
    <div className={'gx-fly ws-fly ' + className} ref={box} onKeyDown={onKey}>
      <button
        ref={trigger}
        type="button"
        aria-expanded={active}
        className={'ws-nav-btn' + (active ? ' active' : '')}
        onClick={() => set(!active)}
      >
        <span>{label}</span>
        <i className="gx-chevron" aria-hidden="true" />
      </button>
      {active && (
        <div className="gx-menu-list ws-menu-list" aria-label={label}>
          {entries.map((item, index) => (
            <React.Fragment key={item.name}>
              {item.group && (index === 0 || entries[index - 1].group !== item.group) && <h3>{item.group}</h3>}
              <button
                type="button"
                className={item.danger ? 'gx-danger' : ''}
                aria-pressed={item.checked}
                disabled={item.disabled}
                onClick={() => {
                  set(false)
                  trigger.current?.focus()
                  item.go()
                }}
              >
                <i>{item.checked !== undefined && <span>{item.checked && <Icon name="check" size={12} />}</span>}</i>
                {item.name}
                {item.key && <kbd>{item.key}</kbd>}
                {item.note && <small>{item.note}</small>}
              </button>
            </React.Fragment>
          ))}
        </div>
      )}
    </div>
  )
}

export type WorkstationNavProps = {
  s: SimState
  view: View
  show: (n: number, v: View, focus?: string) => void
  open: (p: Panel) => void
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  paused: boolean
  togglePause: () => void
  speed: number
  speedTo: (n: number) => void
  rewind: () => void
  full: () => void
  next: () => void
  selected: string
  fold: boolean
  toggleBoard: () => void
  parked: boolean
  toggleRamp: () => void
  radio: boolean
  radioOpen: (v: boolean) => void
  radioFocus: () => void
  wx: boolean
  toggleWeather: () => void
  mini: boolean
  toggleMini: () => void
  showBudget?: () => void
  surfaceClear?: (id: string) => void
  compose: () => void
  leftOpen: boolean
  toggleLeft: () => void
  onSave?: () => void
  lastSavedAt?: number | null
  timetableOpen?: boolean
  toggleTimetable?: () => void
  desk?: 'BOTH' | 'TWR' | 'GND'
  setDesk?: (d: 'BOTH' | 'TWR' | 'GND') => void
}

export function TopBar(props: WorkstationNavProps) {
  const {
    s, view, show, open, prefs, setPrefs, paused, togglePause, speed, speedTo, rewind,
    full, next, selected, fold, toggleBoard, parked, toggleRamp, radio, radioOpen, radioFocus,
    wx, toggleWeather, mini, toggleMini, showBudget, surfaceClear, compose, leftOpen, toggleLeft,
    onSave, lastSavedAt, timetableOpen, toggleTimetable, desk = 'BOTH', setDesk,
  } = props
  const st = s.stats
  const solar = getSolarState(s.zulu, prefs.theme)
  const solarIcon: IconName =
    solar.phase === 'MORNING' || solar.phase === 'DAY' || solar.phase === 'GOLDEN'
      ? 'sun'
      : solar.phase === 'NIGHT' || solar.phase === 'BLUE_HOUR'
        ? 'moon'
        : 'fog'
  const solarPhaseLabel: Record<SolarPhase, string> = {
    NIGHT: 'Night',
    PREDAWN: 'Pre-dawn',
    DAWN: 'Dawn',
    MORNING: 'Morning',
    DAY: 'Daylight',
    GOLDEN: 'Golden hour',
    DUSK: 'Dusk',
    BLUE_HOUR: 'Blue hour',
  }
  const solarTone =
    solar.phase === 'MORNING' || solar.phase === 'DAY'
      ? 'day'
      : solar.phase === 'GOLDEN' || solar.phase === 'DAWN' || solar.phase === 'DUSK'
        ? 'dusk'
        : 'night'
  const solarTip = `${solarPhaseLabel[solar.phase]} · ${time(s.zulu % 86400, true).slice(0, 5)}Z · ${
    !prefs.theme || prefs.theme === 'Auto' ? 'Auto solar cycle' : prefs.theme + ' lighting'
  }`
  const hard = s.options.difficulty === 'hardcore'
  const canGoBack = s.options.mode === 'sandbox' || s.options.difficulty === 'practice'
  const airside: DockEntry[] = surfaceClear
    ? (s.airside?.vehicles ?? [])
        .filter(v => v.stage === 'REQUEST')
        .map(v => ({ name: 'Clear ' + v.name + ' to cross ' + v.runway, go: () => surfaceClear(v.id), group: 'Airside requests' }))
    : []

  const viewsEntries: DockEntry[] = [
    { name: 'Surface (' + s.airport + ')', checked: view === 'airport', go: () => show(0, 'airport'), group: 'Display mode' },
    { name: 'TRACON (15 NM)', key: '1', checked: view === 'radar', go: () => show(1, 'radar'), group: 'Display mode' },
    { name: 'Weather radar', checked: view === 'weather', go: () => show(1, 'weather'), group: 'Display mode' },
    { name: 'Airfield & HUD dock', checked: leftOpen, go: toggleLeft, group: 'Workstation' },
    { name: 'Radar inset', checked: mini && view === 'airport', go: toggleMini, group: 'Workstation' },
    { name: 'Weather panel', checked: wx, go: toggleWeather, group: 'Workstation' },
    ...(toggleTimetable ? [{ name: 'Timetable board', checked: !!timetableOpen, go: toggleTimetable, group: 'Workstation' }] : []),
    { name: 'Taxiway labels', checked: prefs.taxi, go: () => setPrefs({ ...prefs, taxi: !prefs.taxi }), group: 'Workstation' },
    { name: 'Fullscreen', go: full, group: 'Workstation' },
  ]

  const trafficEntries: DockEntry[] = [
    { name: 'Next clearance', key: 'Tab', go: next, group: 'Control' },
    { name: 'Locate selected flight', disabled: !selected, go: () => show(0, 'airport', selected), group: 'Control' },
    { name: 'Flight strips', checked: !fold, go: toggleBoard, group: 'Board' },
    { name: 'Parked ramp traffic', checked: parked, go: toggleRamp, group: 'Board' },
    ...airside,
  ]

  const commsEntries: DockEntry[] = [
    { name: 'Radio log', key: 'R', checked: radio, go: () => radioOpen(!radio), group: 'VHF' },
    { name: 'Clearance composer', go: compose, group: 'VHF' },
    { name: 'Command CLI', key: '/', go: radioFocus, group: 'VHF' },
    { name: 'Audio & voice', checked: !prefs.muted, go: () => setPrefs({ ...prefs, muted: !prefs.muted }), group: 'Audio' },
  ]

  const toolsEntries: DockEntry[] = [
    { name: 'Weather & runways', go: () => open('weather'), group: 'Operations' },
    { name: 'Settings', go: () => open('settings'), group: 'Operations' },
    ...(showBudget ? [{ name: 'Frame telemetry', key: 'F8', go: showBudget, group: 'Operations' }] : []),
    ...(canGoBack ? [{ name: 'Rewind 30s', disabled: !s.canRewind, go: rewind, group: 'Session' }] : []),
    { name: 'End shift', danger: true, go: () => open('end'), group: 'Session' },
  ]

  return (
    <header className="top game-top ops-top ws-topbar">
      <div className="ws-brand-lockup" data-tip={getAirport(s.airport).meta.workspaceSubtitle}>
        <div className="ws-brand-line">
          <img className="ws-brand-logo" src="./aeroheathrow-logo.svg" alt="TWR CTRL — Alder Estuary" />
          <span className="ws-brand-sep" aria-hidden="true">//</span>
          <b className="station ws-brand-icao">{s.airport}</b>
        </div>
      </div>

      <nav className="ws-nav" aria-label="Session menu">
        <WsFlyout label="Views" entries={viewsEntries} />
        <WsFlyout label="Traffic" entries={trafficEntries} />
        <WsFlyout label="Comms" entries={commsEntries} />
        <WsFlyout label="Tools" entries={toolsEntries} />
        <button
          type="button"
          className="ws-icon-btn"
          data-tip="Controls & shortcuts (?)"
          aria-label="Help"
          onClick={() => open('controls')}
        >
          <Icon name="keyboard" size={14} />
        </button>
        {toggleTimetable && (
          <button
            type="button"
            className={'ws-icon-btn' + (timetableOpen ? ' active' : '')}
            aria-pressed={!!timetableOpen}
            aria-label="Timetable"
            data-tip="Live timetable & rotations"
            onClick={toggleTimetable}
          >
            <Icon name="strips" size={14} />
          </button>
        )}
        {setDesk && (
          <div className="ws-desk-seg" role="group" aria-label="Active controller desk">
            {(['BOTH', 'TWR', 'GND'] as const).map(d => (
              <button
                key={d}
                type="button"
                aria-pressed={desk === d}
                title={d === 'BOTH' ? 'Combined Tower & Ground desk' : d === 'TWR' ? 'Tower desk focus (airborne & runways)' : 'Ground desk focus (stands, tugs & taxiways)'}
                onClick={() => setDesk(d)}
              >
                {d === 'BOTH' ? 'ALL' : d}
              </button>
            ))}
          </div>
        )}
        {airside.length > 0 && <WsFlyout label={'Airside · ' + airside.length} entries={airside} className="ws-airside-alert" />}
      </nav>

      <div className="grow" />

      <div className="ws-top-right">
        <div
          className={'ws-solar-pill ws-solar-' + solarTone}
          data-tip={solarTip}
          aria-label={solarTip}
        >
          <Icon name={solarIcon} size={13} />
        </div>

        <button
          type="button"
          className="ops-weather ws-wx-chip"
          aria-label="Weather and altimeter"
          data-tip={`${s.weather.lvp ? 'CAT III LVP' : s.weather.vmc ? 'VMC' : 'IMC'} · ${s.weather.surface} · ${s.weather.temperature.toFixed(0)}°C · Click for weather & runways`}
          onClick={() => open('weather')}
        >
          <Icon name="wind" size={13} />
          <span className="ops-wind">{wind(s.weather)}</span>
          <b>{'Q' + Math.round(s.weather.pressure)}</b>
        </button>

        <button
          type="button"
          data-tip={hard ? 'Hardcore · pause disabled' : paused ? 'Resume simulation (Space)' : 'Pause simulation (Space)'}
          aria-label={paused ? 'Resume' : 'Pause'}
          disabled={hard}
          className={'clock ws-clock-pill' + (paused ? ' gx-paused' : '')}
          onClick={togglePause}
        >
          <Icon name={paused ? 'play' : 'pause'} size={11} />
          <b>{s.duration ? time(Math.ceil(s.duration - s.time)) : time(s.time)}</b>
        </button>

        <div className="ws-speed-bar" role="group" aria-label="Simulation speed">
          {[1, 2, 4, 8, 10].map(n => (
            <button
              key={n}
              type="button"
              aria-pressed={speed === n}
              disabled={n > 1 && s.slowUntil > s.time}
              title={`${n}× simulation speed`}
              onClick={() => speedTo(n)}
            >
              {n}x
            </button>
          ))}
          {canGoBack && (
            <button
              type="button"
              className="ws-rewind-btn"
              data-tip="Rewind 30 seconds"
              disabled={!s.canRewind}
              onClick={rewind}
            >
              <Icon name="replay" size={11} />
              <span>30s</span>
            </button>
          )}
        </div>

        <div className="ws-stat-pill ws-safety-pill" data-tip={'Safety rating · ' + st.safety.toFixed(0) + '%'}>
          <Icon name="shield" size={13} />
          <b>{st.safety.toFixed(0)}%</b>
        </div>

        <div className="ws-stat-pill ws-score-pill" data-tip={'Shift score · ' + st.score + ' pts'} aria-label={'Score ' + st.score}>
          <Icon name="check" size={13} />
          <b>{st.score}</b>
        </div>

        {onSave && (
          <button
            type="button"
            className="ws-icon-btn ws-save-icon-btn"
            aria-label="Save shift"
            data-tip={
              lastSavedAt
                ? 'Save now · Last ' + new Date(lastSavedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' (Auto 5m)'
                : 'Save shift now (Autosaves every 5m)'
            }
            onClick={onSave}
          >
            <Icon name="pin" size={14} />
          </button>
        )}

        <button
          type="button"
          className="ws-icon-btn"
          data-tip="Settings & runway controls"
          aria-label="Settings"
          onClick={() => open('settings')}
        >
          <Icon name="settings" size={15} />
        </button>
      </div>
    </header>
  )
}

export function LeftWorkstationDock({
  s,
  view,
  show,
  prefs,
  setPrefs,
  mini,
  toggleMini,
  wx,
  toggleWeather,
  fold,
  toggleBoard,
  parked,
  toggleRamp,
  radio,
  radioOpen,
  timetableOpen,
  toggleTimetable,
  open,
}: {
  s: SimState
  view: View
  show: (n: number, v: View, focus?: string) => void
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  mini: boolean
  toggleMini: () => void
  wx: boolean
  toggleWeather: () => void
  fold: boolean
  toggleBoard: () => void
  parked: boolean
  toggleRamp: () => void
  radio: boolean
  radioOpen: (v: boolean) => void
  timetableOpen?: boolean
  toggleTimetable?: () => void
  open: (p: Panel) => void
}) {
  const [layersOpen, setLayersOpen] = useState(true)
  const st = s.stats
  const activeRunways = s.runways.filter(r => r.active !== 'CLOSED')
  const rwyPair = activeRunways.map(r => r.id).join('/') || 'CLOSED'
  const arrRunway = activeRunways.find(r => r.active === 'ARR' || r.active === 'MIX')?.id ?? activeRunways[0]?.id ?? '—'

  const toggles: { name: string; short: string; icon: IconName; on: boolean; go: () => void }[] = [
    { name: 'Radar inset (mini scope)', short: 'Inset', icon: 'radar', on: mini && view === 'airport', go: toggleMini },
    { name: 'Weather & METAR overlay', short: 'Wx', icon: 'weather', on: wx, go: toggleWeather },
    { name: 'Taxiway & stand labels', short: 'Labels', icon: 'taxi', on: prefs.taxi, go: () => setPrefs({ ...prefs, taxi: !prefs.taxi }) },
    { name: 'Landside roads, cars, buses & people', short: 'Landside', icon: 'landside', on: prefs.landside !== false, go: () => setPrefs({ ...prefs, landside: prefs.landside === false }) },
    { name: 'Flight strips workspace', short: 'Strips', icon: 'strips', on: !fold, go: toggleBoard },
    ...(toggleTimetable ? [{ name: 'Live timetable & rotations', short: 'Board', icon: 'strips' as IconName, on: !!timetableOpen, go: toggleTimetable }] : []),
    { name: 'Show parked ramp traffic', short: 'Ramp', icon: 'airport', on: parked, go: toggleRamp },
    { name: 'VHF radio transcript log (R)', short: 'Radio', icon: 'radio', on: radio, go: () => radioOpen(!radio) },
    { name: 'ATC audio & pilot voice', short: 'Audio', icon: prefs.muted ? 'muted' : 'sound', on: !prefs.muted, go: () => setPrefs({ ...prefs, muted: !prefs.muted }) },
  ]

  return (
    <aside className="ws-left-rail" aria-label="Airfield and display controls">
      <section className="panel ws-card ws-airfield-card" aria-label="Airfield status">
        <header className="ws-airfield-head">
          <div className="ws-airfield-title" title="Active airport & runway pair">
            <strong>{s.airport}</strong>
            <span className="ws-pipe" aria-hidden="true">|</span>
            <span>{rwyPair}</span>
          </div>
          <code className="ws-seed" title={'Deterministic session seed: ' + s.seed}>{s.seed}</code>
        </header>

        <button
          type="button"
          className="ws-rwy-banner"
          title="Active arrival runway · Click for weather & runway configuration"
          onClick={() => open('weather')}
        >
          <div className="ws-rwy-row">
            <span><Icon name="airport" size={12} /> ARR</span>
            <b>{arrRunway}</b>
          </div>
          <small>160 KT · 4 DME</small>
        </button>

        <div className="ws-kpi-grid">
          <div title="Completed movements (arrivals + departures)">
            <b>{st.movements}</b>
            <span>MOV</span>
          </div>
          <div title="Current hourly throughput rate">
            <b>{st.rate.toFixed(0)}<small>/h</small></b>
            <span>RATE</span>
          </div>
          <div title="Average runway occupancy time (target ≤50s)">
            <b>{st.avgRot.toFixed(0)}<small>s</small></b>
            <span>ROT</span>
          </div>
          <div title="Total go-arounds this shift">
            <b>{st.goArounds}</b>
            <span>GA</span>
          </div>
        </div>
      </section>

      <section className="panel ws-card ws-display-card" aria-label="Display and HUD">
        <div className="ws-mode-tabs" role="tablist" aria-label="Display mode">
          <button
            type="button"
            role="tab"
            aria-selected={view === 'airport'}
            className={view === 'airport' ? 'active' : ''}
            title={`Surface scope (${s.airport})`}
            onClick={() => show(0, 'airport')}
          >
            <Icon name="airport" size={13} />
            <span>Field</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'radar'}
            className={view === 'radar' ? 'active' : ''}
            title="15 NM TRACON radar scope"
            onClick={() => show(1, 'radar')}
          >
            <Icon name="radar" size={13} />
            <span>Radar</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={view === 'weather'}
            className={view === 'weather' ? 'active' : ''}
            title="Weather radar & wind cells"
            onClick={() => show(1, 'weather')}
          >
            <Icon name="weather" size={13} />
            <span>Wx</span>
          </button>
        </div>

        <div className="ws-layers-box">
          <button
            type="button"
            className="ws-layers-toggle"
            aria-expanded={layersOpen}
            title="Toggle HUD display layers"
            onClick={() => setLayersOpen(!layersOpen)}
          >
            <i className={'gx-chevron' + (layersOpen ? ' open' : '')} aria-hidden="true" />
            <span>Layers</span>
          </button>

          {layersOpen && (
            <div className="ws-layer-icon-grid">
              {toggles.map(t => (
                <button
                  key={t.short}
                  type="button"
                  role="switch"
                  aria-checked={t.on}
                  aria-label={t.name}
                  title={t.name}
                  className={'ws-layer-tile' + (t.on ? ' on' : '')}
                  onClick={t.go}
                >
                  <Icon name={t.icon} size={14} />
                  <span>{t.short}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </section>
    </aside>
  )
}

export function CommsDock({
  s,
  radio,
  toggleLog,
  channel,
  tune,
  flight,
  transmitting,
  towerRecent,
  waitingAirframes,
  transcript,
  logRef,
  stickyRef,
  prefs,
  setPrefs,
  radioFocus,
}: {
  s: SimState
  radio: boolean
  toggleLog: (open: boolean) => void
  channel: 'TWR' | 'ALL' | 'RAMP'
  tune: (ch: 'TWR' | 'ALL' | 'RAMP') => void
  flight?: Aircraft
  transmitting?: Aircraft
  towerRecent?: { from: string; text: string }
  waitingAirframes: number
  transcript: React.ReactNode[]
  logRef: React.RefObject<HTMLDivElement | null>
  stickyRef: React.MutableRefObject<boolean>
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  radioFocus: () => void
}) {
  const [vol, setVol] = useState(() => Math.round(getMasterVolume() * 100))

  function onVolume(v: number) {
    setVol(v)
    setMasterVolume(v / 100)
    if (v > 0 && prefs.muted) setPrefs({ ...prefs, muted: false })
    if (v === 0 && !prefs.muted) setPrefs({ ...prefs, muted: true })
  }

  const liveProgress =
    transmitting?.radioStage && transmitting.radioUntil > s.time
      ? Math.max(0, Math.min(1, (s.time - transmitting.radioSince) / Math.max(0.1, transmitting.radioUntil - transmitting.radioSince))) * 100
      : 0

  return (
    <section
      className={'panel radio-card ws-comms-dock ' + (radio ? 'ops-logged' : 'ops-ticker')}
      aria-label="Radio / Communications"
    >
      <header className="ws-comms-head">
        <button
          type="button"
          className="ws-comms-trigger"
          aria-label={radio ? 'Collapse radio' : 'Expand radio'}
          aria-expanded={radio}
          title={radio ? 'Collapse radio log (R)' : 'Open radio log (R)'}
          onClick={() => toggleLog(!radio)}
        >
          <Icon name="radio" size={14} />
          <span>Comms</span>
          {transmitting?.radioStage && <em className="ws-tx-badge">TX</em>}
          <div className="grow" />
          <i className={'gx-chevron' + (radio ? ' open' : '')} aria-hidden="true" />
        </button>
      </header>

      {!radio && (
        <button
          type="button"
          className="ws-comms-ticker"
          onClick={() => toggleLog(true)}
          title="Open radio log (R)"
        >
          <span>
            {transmitting?.radioStage ? (
              <>
                <b>{transmitting.callsign}</b> · {getPhase(transmitting)}
              </>
            ) : towerRecent ? (
              <>
                <b>{towerRecent.from}</b> · {towerRecent.text}
              </>
            ) : (
              `${getAirport(s.airport).meta.towerCallsign} · Standby`
            )}
          </span>
          {liveProgress > 0 && <i className="ops-live-progress" style={{ width: liveProgress + '%' }} />}
        </button>
      )}

      {radio && (
        <>
          <div className="channels" role="group" aria-label="Radio filter">
            <span className="radio-channel">CH</span>
            {(['TWR', 'ALL', 'RAMP'] as const).map(ch => (
              <button
                key={ch}
                type="button"
                aria-pressed={channel === ch}
                title={ch === 'TWR' ? 'Tower transmissions' : ch === 'ALL' ? 'Tower and selected ramp' : 'Selected aircraft headset'}
                onClick={() => {
                  stickyRef.current = true
                  tune(ch)
                }}
              >
                {ch}
              </button>
            ))}
            <span className={'radio-state ' + (channel !== 'RAMP' && s.vhfBusyUntil > s.time ? 'busy' : '')}>
              {channel === 'RAMP'
                ? flight?.callsign ?? 'Select'
                : s.vhfBusyUntil > s.time
                  ? '● BUSY' + (waitingAirframes ? ' · ' + waitingAirframes : '')
                  : waitingAirframes
                    ? waitingAirframes + ' queue'
                    : '118.505'}
            </span>
          </div>
          <div
            ref={logRef}
            role="log"
            aria-label="Radio transcript"
            className="transcript"
            onScroll={e => {
              const el = e.currentTarget
              stickyRef.current = el.scrollHeight - el.clientHeight - el.scrollTop < 20
            }}
          >
            {!transcript.length && (
              <p className="empty-channel">
                {channel === 'RAMP' && !flight ? 'Select an aircraft for its headset channel.' : 'No calls on this channel yet.'}
              </p>
            )}
            {transcript}
          </div>
        </>
      )}

      <footer className="ws-comms-foot">
        <time className="ws-zulu" title="UTC Zulu clock">
          {time(s.zulu % 86400, true)}Z
        </time>
        <button
          type="button"
          className="ws-mini-icon"
          aria-label={prefs.muted ? 'Unmute radio' : 'Mute radio'}
          title={prefs.muted ? 'Unmute audio' : 'Mute audio'}
          onClick={() => setPrefs({ ...prefs, muted: !prefs.muted })}
        >
          <Icon name={prefs.muted ? 'muted' : 'sound'} size={13} />
        </button>
        <input
          type="range"
          className="ws-vol-slider"
          aria-label="Radio volume"
          min={0}
          max={100}
          step={5}
          value={prefs.muted ? 0 : vol}
          onChange={e => onVolume(Number(e.target.value))}
        />
        <button
          type="button"
          className="ws-mini-icon"
          title="Radio command CLI (/)"
          aria-label="Open command CLI"
          onClick={radioFocus}
        >
          <Icon name="keyboard" size={13} />
        </button>
      </footer>
    </section>
  )
}

export function TowerToolsDock({
  open,
  next,
  compose,
  rewind,
  canRewind,
  resetView,
}: {
  open: (p: Panel) => void
  next: () => void
  compose: () => void
  rewind: () => void
  canRewind: boolean
  resetView: () => void
}) {
  const [expanded, setExpanded] = useState(true)

  const items: { icon: IconName; label: string; go: () => void; disabled?: boolean }[] = [
    { icon: 'settings', label: 'Settings', go: () => open('settings') },
    { icon: 'play', label: 'Next clearance (Tab)', go: next },
    { icon: 'strips', label: 'Clearance composer', go: compose },
    { icon: 'weather', label: 'Weather & runways', go: () => open('weather') },
    { icon: 'focus', label: 'Center airport view', go: resetView },
    { icon: 'replay', label: 'Rewind 30s', go: rewind, disabled: !canRewind },
  ]

  return (
    <section className="panel ws-tools-dock" aria-label="Tower tools">
      <header className="ws-tools-head">
        <button
          type="button"
          className="ws-tools-trigger"
          aria-expanded={expanded}
          onClick={() => setExpanded(!expanded)}
        >
          <span>Tower Tools</span>
          <div className="grow" />
          <i className={'gx-chevron' + (expanded ? ' open' : '')} aria-hidden="true" />
        </button>
      </header>
      {expanded && (
        <div className="ws-tools-row">
          {items.map(item => (
            <IButton
              key={item.label}
              icon={item.icon}
              label={item.label}
              disabled={item.disabled}
              onClick={item.go}
            />
          ))}
        </div>
      )}
    </section>
  )
}
