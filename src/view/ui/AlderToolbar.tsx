import React, { useEffect, useRef, useState } from 'react'
import { Toolbar, ToolbarItem, ToolbarSeparator, ToolbarSpacer } from './primitives'
import { getAirport } from '../../model/airports'
import type { Point, SimState } from '../../model/types'
import type { View } from '../canvas/map'
import { AlderSelect, type AlderSelectOption } from './AlderSelect'
import { Icon, type Panel } from '../components/Chrome'
import { time, wind, type Preferences } from '../../controller/core'
import type { DeskScope } from './tokens'

const ROLE_OPTIONS: readonly AlderSelectOption<DeskScope>[] = [
  { value: 'BOTH', label: 'ALL · Combined' },
  { value: 'TWR', label: 'TWR · Tower' },
  { value: 'GND', label: 'GND · Ground' },
]

export interface CameraPresetOption {
  id: string
  label: string
  center: Point
  scale: number
}

export interface AlderToolbarProps {
  s: SimState
  desk: DeskScope
  setDesk: (d: DeskScope) => void
  view: View
  showView: (v: View) => void
  paused: boolean
  togglePause: () => void
  speed: number
  setSpeed: (n: number) => void
  canRewind: boolean
  onRewind: () => void
  onOpen: (p: Panel) => void
  onFind: () => void
  onSave: () => void
  lastSavedAt: number | null
  onAirportInfo: () => void
  onRunwayInfo: () => void
  onLegend: () => void
  onResetLayout: () => void
  onCameraView?: (preset: number, view: View) => void
  onFocusArea?: (center: Point, scale: number) => void
  cameraPresets?: readonly CameraPresetOption[]
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  airsideCount: number
  onSurfaceClear?: (id: string) => void
  onFull: () => void
  railOpen?: boolean
  onToggleRail?: () => void
}

export function AlderToolbar(props: AlderToolbarProps) {
  const {
    s,
    desk,
    setDesk,
    view,
    showView,
    paused,
    togglePause,
    speed,
    setSpeed,
    canRewind,
    onRewind,
    onOpen,
    onFind,
    onSave,
    lastSavedAt,
    onAirportInfo,
    onRunwayInfo,
    onLegend,
    onResetLayout,
    onCameraView,
    onFocusArea,
    cameraPresets,
    prefs,
    setPrefs,
    airsideCount,
    onSurfaceClear,
    onFull,
    railOpen,
    onToggleRail,
  } = props

  const [menuOpen, setMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const hard = s.options.difficulty === 'hardcore'
  const activeRunways = s.runways.filter(r => r.active !== 'CLOSED')
  const rwySummary = activeRunways.map(r => r.id).join(' / ') || 'CLOSED'
  const wxClass = s.weather.lvp ? 'danger' : !s.weather.vmc ? 'warn' : ''

  useEffect(() => {
    if (!menuOpen) return
    const onDown = (e: Event) => {
      if (!menuRef.current?.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const pendingAirside = onSurfaceClear
    ? (s.airside?.vehicles ?? []).filter(v => v.stage === 'REQUEST')
    : []

  const closeAnd = (fn: () => void) => () => {
    setMenuOpen(false)
    fn()
  }

  return (
    <header className="v3-toolbar-host" role="banner">
      <Toolbar className="v3-toolbar" aria-label="Controller toolbar">
        {onToggleRail && (
          <ToolbarItem>
            <button
              type="button"
              className="v3-toolbar-icon-btn v3-hide-narrow"
              aria-label={railOpen ? 'Hide map rail' : 'Show map rail'}
              aria-pressed={!!railOpen}
              title={railOpen ? 'Collapse left tool rail' : 'Show left tool rail'}
              onClick={onToggleRail}
            >
              <Icon name="expand" size={14} />
            </button>
          </ToolbarItem>
        )}
        <ToolbarItem>
          <button
            type="button"
            className="v3-brand"
            title={`Fly from ALDER · ${getAirport(s.airport).meta.name} · Shift summary`}
            onClick={onAirportInfo}
          >
            <img src="./aeroheathrow-logo.svg" alt="Fly from ALDER" />
            <b style={{ display: 'none' }}>{s.airport}</b>
          </button>
        </ToolbarItem>

        <ToolbarSeparator />

        <ToolbarItem>
          <div className="v3-toolbar-field" title="Controller role">
            <span className="v3-toolbar-field-lbl v3-hide-narrow">Role</span>
            <AlderSelect<DeskScope>
              ariaLabel="Role"
              value={desk}
              options={ROLE_OPTIONS}
              onChange={setDesk}
            />
          </div>
        </ToolbarItem>

        <ToolbarItem>
          <div className="v3-seg-wrap" role="group" aria-label="Display view">
            {(
              [
                ['airport', 'Field', 'Orthographic surface field'],
                ['radar', 'Radar', '15 NM TRACON radar (1)'],
                ['weather', 'Wx', 'Precipitation & weather scope'],
              ] as const
            ).map(([v, label, title]) => (
              <button
                key={v}
                type="button"
                className={'v3-seg-btn' + (view === v ? ' active' : '')}
                aria-label={label}
                aria-pressed={view === v}
                title={title}
                onClick={() => showView(v)}
              >
                {label}
              </button>
            ))}
          </div>
        </ToolbarItem>

        <ToolbarSeparator />

        <ToolbarItem>
          <button
            type="button"
            className={
              'v3-chip v3-weather-chip' +
              (wxClass ? ' ' + wxClass : '') +
              (activeRunways.length === 0 ? ' danger' : '')
            }
            aria-label="Weather and runways"
            title={`${s.weather.lvp ? 'CAT III LVP' : s.weather.vmc ? 'VMC' : 'IMC'} · ${s.weather.surface} · Weather, ATIS & runways`}
            onClick={() => onOpen('weather')}
          >
            <Icon name="wind" size={13} />
            <span className="v3-hide-narrow">Weather &amp; runways</span>
            <strong className="v3-num">{rwySummary}</strong>
            <span className="v3-num v3-hide-narrow">{wind(s.weather)}</span>
            <strong className="v3-num v3-hide-narrow">Q{Math.round(s.weather.pressure)}</strong>
          </button>
        </ToolbarItem>

        <ToolbarSpacer />

        <ToolbarItem>
          <button
            type="button"
            className={'v3-menu-clock' + (paused ? ' paused' : '')}
            aria-label={paused ? 'Resume' : 'Pause'}
            disabled={hard}
            title={
              hard
                ? `Hardcore · pause disabled · Elapsed ${time(s.time)}`
                : paused
                  ? 'Paused · Click or press Space to resume'
                  : 'Live · Click or press Space to pause'
            }
            onClick={togglePause}
          >
            <span className="v3-clock-dot" aria-hidden="true" />
            <span className="v3-num v3-clock-zulu">{time(s.zulu % 86400, true).slice(0, 5)}Z</span>
          </button>
        </ToolbarItem>

        <ToolbarItem>
          <AlderSelect<number>
            ariaLabel="Simulation speed"
            title={s.slowUntil > s.time ? 'Slowed to 1× during active alert' : 'Simulation speed'}
            value={speed}
            align="right"
            options={[1, 2, 4, 8, 10].map(n => ({
              value: n,
              label: `${n}×`,
              disabled: n > 1 && s.slowUntil > s.time,
            }))}
            onChange={setSpeed}
          />
        </ToolbarItem>

        {canRewind && (
          <ToolbarItem>
            <button
              type="button"
              className="v3-toolbar-icon-btn v3-hide-narrow"
              aria-label="Rewind 30 seconds"
              title="Rewind 30 seconds"
              disabled={!s.canRewind}
              onClick={onRewind}
            >
              <Icon name="replay" size={14} />
            </button>
          </ToolbarItem>
        )}

        <ToolbarItem>
          <div className="v3-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="v3-toolbar-icon-btn"
              aria-label="More"
              aria-expanded={menuOpen}
              title="More actions, camera views & settings"
              onClick={() => setMenuOpen(v => !v)}
            >
              <Icon name="strips" size={15} />
            </button>
            {menuOpen && (
              <div className="v3-popover" role="menu" aria-label="More">
                <h4>Session</h4>
                <div className="v3-menu-fact">
                  <span>Elapsed <b className="v3-num">{time(s.time)}</b></span>
                  {s.duration > 0 && (
                    <span>Remaining <b className="v3-num">{time(Math.max(0, Math.ceil(s.duration - s.time)))}</b></span>
                  )}
                </div>
                <button type="button" role="menuitem" onClick={closeAnd(onSave)}>
                  <Icon name="pin" size={14} />
                  <span>
                    Save shift
                    {lastSavedAt ? ' · saved' : ''}
                  </span>
                </button>
                <button type="button" role="menuitem" onClick={closeAnd(onAirportInfo)}>
                  <Icon name="tower" size={14} />
                  <span>Shift summary</span>
                </button>
                <button type="button" role="menuitem" onClick={closeAnd(onResetLayout)}>
                  <Icon name="expand" size={14} />
                  <span>Reset layout</span>
                </button>
                <button type="button" role="menuitem" onClick={closeAnd(onFull)}>
                  <Icon name="screen" size={14} />
                  <span>Fullscreen</span>
                </button>
                {pendingAirside.length > 0 && (
                  <>
                    <h4>Airside requests ({airsideCount})</h4>
                    {pendingAirside.map(v => (
                      <button
                        key={v.id}
                        type="button"
                        role="menuitem"
                        onClick={closeAnd(() => onSurfaceClear?.(v.id))}
                      >
                        <Icon name="taxi" size={14} />
                        <span>Clear {v.name} · {v.runway}</span>
                      </button>
                    ))}
                  </>
                )}
                <h4>Find &amp; inspect</h4>
                <button type="button" role="menuitem" onClick={closeAnd(onFind)}>
                  <Icon name="focus" size={14} />
                  <span>Find flight, runway or stand</span>
                  <kbd>⌘K</kbd>
                </button>
                <button type="button" role="menuitem" onClick={closeAnd(onRunwayInfo)}>
                  <Icon name="airport" size={14} />
                  <span>Runway status &amp; closures</span>
                </button>
                {onCameraView && (
                  <>
                    <h4>Camera views</h4>
                    <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(0, 'airport'))}>
                      <Icon name="focus" size={14} />
                      <span>Fit airport</span>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(1, 'radar'))}>
                      <Icon name="radar" size={14} />
                      <span>Full CTR</span>
                      <kbd>1</kbd>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(2, 'airport'))}>
                      <Icon name="focus" size={14} />
                      <span>4 NM final</span>
                      <kbd>2</kbd>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(3, 'airport'))}>
                      <Icon name="focus" size={14} />
                      <span>Active threshold</span>
                      <kbd>3</kbd>
                    </button>
                    {onFocusArea &&
                      cameraPresets?.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          role="menuitem"
                          onClick={closeAnd(() => onFocusArea(p.center, p.scale))}
                        >
                          <Icon name="airport" size={14} />
                          <span>{p.label}</span>
                        </button>
                      ))}
                  </>
                )}
                <h4>Display &amp; help</h4>
                <button
                  type="button"
                  role="menuitem"
                  aria-pressed={!prefs.muted}
                  onClick={() => setPrefs({ ...prefs, muted: !prefs.muted })}
                >
                  <Icon name={prefs.muted ? 'muted' : 'sound'} size={14} />
                  <span>Audio</span>
                </button>
                <button type="button" role="menuitem" onClick={closeAnd(onLegend)}>
                  <Icon name="shield" size={14} />
                  <span>Map legend</span>
                </button>
                <button type="button" role="menuitem" onClick={closeAnd(() => onOpen('controls'))}>
                  <Icon name="keyboard" size={14} />
                  <span>Controls &amp; help</span>
                  <kbd>?</kbd>
                </button>
                <button type="button" role="menuitem" onClick={closeAnd(() => onOpen('settings'))}>
                  <Icon name="settings" size={14} />
                  <span>Settings</span>
                </button>
                <h4>Exit</h4>
                <button type="button" role="menuitem" className="danger" onClick={closeAnd(() => onOpen('end'))}>
                  <Icon name="stop" size={14} />
                  <span>End shift</span>
                </button>
              </div>
            )}
          </div>
        </ToolbarItem>
      </Toolbar>
    </header>
  )
}
