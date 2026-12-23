import React, { useEffect, useRef, useState } from 'react'
import { Button, ButtonGroup, Toolbar, ToolbarItem, ToolbarSeparator, ToolbarSpacer } from './primitives'
import { getAirport } from '../../model/airports'
import type { SimState } from '../../model/types'
import type { View } from '../canvas/map'
import { Icon, type Panel } from '../components/Chrome'
import { time, wind, type Preferences } from '../../controller/core'
import type { DeskScope } from './tokens'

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
  const clockText = s.duration ? time(Math.ceil(s.duration - s.time)) : time(s.time)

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
          <div className="v3-hide-narrow">
            <ButtonGroup className="v3-seg" aria-label="Active controller desk">
              {(['BOTH', 'TWR', 'GND'] as const).map(d => (
                <Button
                  key={d}
                  type="button"
                  togglable
                  selected={desk === d}
                  title={
                    d === 'BOTH'
                      ? 'Combined Tower & Ground scope'
                      : d === 'TWR'
                        ? 'Tower desk focus (airborne & runways)'
                        : 'Ground desk focus (stands, tugs & taxiways)'
                  }
                  onClick={() => setDesk(d)}
                >
                  {d === 'BOTH' ? 'ALL' : d}
                </Button>
              ))}
            </ButtonGroup>
          </div>
        </ToolbarItem>

        <ToolbarItem>
          <div className="v3-hide-narrow">
            <ButtonGroup className="v3-seg" aria-label="Display view">
              {([['airport', 'Field'], ['radar', 'Radar'], ['weather', 'Wx']] as const).map(([v, label]) => (
                <Button
                  key={v}
                  type="button"
                  togglable
                  selected={view === v}
                  title={v === 'airport' ? 'Orthographic surface field' : v === 'radar' ? '15 NM TRACON radar (1)' : 'Precipitation & weather scope'}
                  onClick={() => showView(v)}
                >
                  {label}
                </Button>
              ))}
            </ButtonGroup>
          </div>
        </ToolbarItem>

        <ToolbarSeparator />

        <ToolbarItem>
          <button
            type="button"
            className={'v3-chip v3-hide-narrow' + (s.changeRequired ? ' warn' : activeRunways.length === 0 ? ' danger' : '')}
            title="Inspect runway status & configuration"
            onClick={onRunwayInfo}
          >
            <span>RWY</span>
            <strong className="v3-num">{rwySummary}</strong>
          </button>
        </ToolbarItem>

        <ToolbarItem>
          <button
            type="button"
            className={'v3-chip' + (wxClass ? ' ' + wxClass : '')}
            aria-label="Weather and altimeter"
            title={`${s.weather.lvp ? 'CAT III LVP' : s.weather.vmc ? 'VMC' : 'IMC'} · ${s.weather.surface} · Click for weather & runways`}
            onClick={() => onOpen('weather')}
          >
            <Icon name="wind" size={13} />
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
                ? `Hardcore · pause disabled · Elapsed ${clockText}`
                : paused
                  ? `Paused · Elapsed ${clockText} · Click or press Space to resume`
                  : `Live · Elapsed ${clockText} · Click or press Space to pause`
            }
            onClick={togglePause}
          >
            <span className="v3-clock-dot" aria-hidden="true" />
            <span className="v3-num v3-clock-zulu">{time(s.zulu % 86400, true).slice(0, 5)}Z</span>
            <span className="v3-num v3-clock-sub v3-hide-narrow">{paused ? 'PAUSED' : clockText}</span>
          </button>
        </ToolbarItem>

        <ToolbarItem>
          <div className="v3-hide-narrow">
            <ButtonGroup className="v3-seg" aria-label="Simulation speed">
              {[1, 2, 4, 8, 10].map(n => (
                <Button
                  key={n}
                  type="button"
                  togglable
                  selected={speed === n}
                  disabled={n > 1 && s.slowUntil > s.time}
                  title={
                    n > 1 && s.slowUntil > s.time
                      ? 'Slowed to 1× during active alert'
                      : `${n}× simulation speed`
                  }
                  onClick={() => setSpeed(n)}
                >
                  {n}×
                </Button>
              ))}
            </ButtonGroup>
          </div>
          <label className="v3-show-narrow v3-speed-compact" title={s.slowUntil > s.time ? 'Slowed to 1× during active alert' : 'Simulation speed'}>
            <select
              className="v3-speed-select v3-num"
              aria-label="Simulation speed selector"
              value={speed}
              onChange={e => setSpeed(Number(e.target.value))}
            >
              {[1, 2, 4, 8, 10].map(n => (
                <option key={n} value={n} disabled={n > 1 && s.slowUntil > s.time}>
                  {n}×
                </option>
              ))}
            </select>
          </label>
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

        <ToolbarSeparator />

        <ToolbarItem>
          <button
            type="button"
            className="v3-chip"
            aria-label="Find flight, runway, stand or taxiway"
            title="Find (Ctrl+K)"
            onClick={onFind}
          >
            <Icon name="focus" size={13} />
            <span className="v3-hide-narrow">Find</span>
          </button>
        </ToolbarItem>

        <ToolbarItem>
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            aria-label="Settings"
            title="Settings & runway controls"
            onClick={() => onOpen('settings')}
          >
            <Icon name="settings" size={15} />
          </button>
        </ToolbarItem>

        <ToolbarItem>
          <div className="v3-menu-wrap" ref={menuRef}>
            <button
              type="button"
              className="v3-toolbar-icon-btn"
              aria-label="Session menu"
              aria-expanded={menuOpen}
              title="Session menu"
              onClick={() => setMenuOpen(v => !v)}
            >
              <Icon name="strips" size={15} />
            </button>
            {menuOpen && (
              <div className="v3-popover" role="menu" aria-label="Session menu">
                <h4>Session</h4>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onSave()
                  }}
                >
                  <Icon name="pin" size={14} />
                  <span>
                    Save shift
                    {lastSavedAt ? ' · saved' : ''}
                  </span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onAirportInfo()
                  }}
                >
                  <Icon name="tower" size={14} />
                  <span>Shift summary</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onResetLayout()
                  }}
                >
                  <Icon name="expand" size={14} />
                  <span>Reset layout</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onFull()
                  }}
                >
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
                        onClick={() => {
                          setMenuOpen(false)
                          onSurfaceClear?.(v.id)
                        }}
                      >
                        <Icon name="taxi" size={14} />
                        <span>Clear {v.name} · {v.runway}</span>
                      </button>
                    ))}
                  </>
                )}
                <h4>Desk focus</h4>
                {(['BOTH', 'TWR', 'GND'] as const).map(d => (
                  <button
                    key={d}
                    type="button"
                    role="menuitem"
                    aria-pressed={desk === d}
                    onClick={() => {
                      setMenuOpen(false)
                      setDesk(d)
                    }}
                  >
                    <Icon name={d === 'GND' ? 'taxi' : d === 'TWR' ? 'tower' : 'radar'} size={14} />
                    <span>{d === 'BOTH' ? 'Combined (ALL)' : d === 'TWR' ? 'Tower (TWR)' : 'Ground (GND)'}</span>
                  </button>
                ))}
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
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onLegend()
                  }}
                >
                  <Icon name="shield" size={14} />
                  <span>Map legend</span>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpen('controls')
                  }}
                >
                  <Icon name="keyboard" size={14} />
                  <span>Controls &amp; help</span>
                  <kbd>?</kbd>
                </button>
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpen('settings')
                  }}
                >
                  <Icon name="settings" size={14} />
                  <span>Settings</span>
                </button>
                <h4>Exit</h4>
                <button
                  type="button"
                  role="menuitem"
                  className="danger"
                  onClick={() => {
                    setMenuOpen(false)
                    onOpen('end')
                  }}
                >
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
