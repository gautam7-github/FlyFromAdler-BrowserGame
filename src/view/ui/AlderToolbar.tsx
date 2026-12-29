import { useEffect, useRef, useState } from 'react'
import { ABBREVIATION_TIPS, explainWeatherMode } from '../../controller/aviationGlossary'
import { time, wind, type Preferences } from '../../controller/core'
import { getAirport } from '../../model/airports'
import type { Point, SimState } from '../../model/types'
import type { View } from '../canvas/map'
import { Icon, type Panel } from '../components/Chrome'
import { AlderSelect, type AlderSelectOption } from './AlderSelect'
import { Toolbar, ToolbarItem, ToolbarSeparator, ToolbarSpacer } from './primitives'
import type { DeskScope } from './tokens'

const ROLE_OPTIONS: readonly AlderSelectOption<DeskScope>[] = [
  { value: 'BOTH', label: 'Combined' },
  { value: 'TWR', label: 'Tower (TWR)' },
  { value: 'GND', label: 'Ground (GND)' },
]

function ToolbarGlyph({ kind, size = 14 }: { kind: 'panel' | 'menu' | 'save' | 'legend'; size?: number }) {
  const path =
    kind === 'panel'
      ? 'M3 4h18v16H3zM9 4v16'
      : kind === 'menu'
        ? 'M4 7h16M4 12h16M4 17h16'
        : kind === 'save'
          ? 'M5 4h11l3 3v13H5zM8 4v5h7V4M8 20v-6h8v6'
          : 'M4 6h3M10 6h10M4 12h3M10 12h10M4 18h3M10 18h10'
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d={path} />
    </svg>
  )
}

type ToolbarMenuSection = 'quick' | 'airside' | 'inspect' | 'camera' | 'help' | 'exit'

function MenuSubmenuHeader({
  id,
  label,
  open,
  onToggle,
}: {
  id: string
  label: string
  open: boolean
  onToggle: () => void
}) {
  return (
    <button
      type="button"
      role="menuitem"
      aria-haspopup="true"
      aria-expanded={open}
      aria-controls={id}
      className="v3-menu-submenu"
      onClick={onToggle}
    >
      <span>{label}</span>
      <span className="v3-menu-triangle" aria-hidden="true" />
    </button>
  )
}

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
  onPlay: () => void
  onPause: () => void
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
  onOpenRunways?: () => void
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
    onPlay,
    onPause,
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
    onOpenRunways,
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

  const pendingAirside = onSurfaceClear
    ? (s.airside?.vehicles ?? []).filter(v => v.stage === 'REQUEST')
    : []
  const [menuOpen, setMenuOpen] = useState(false)
  const [moreViewsOpen, setMoreViewsOpen] = useState(false)
  const [openMenuSection, setOpenMenuSection] = useState<ToolbarMenuSection | null>(() =>
    pendingAirside.length > 0 ? 'airside' : 'inspect',
  )
  const toggleMenuSection = (section: ToolbarMenuSection) =>
    setOpenMenuSection(current => (current === section ? null : section))
  const menuRef = useRef<HTMLDivElement>(null)
  const hard = s.options.difficulty === 'hardcore'
  const activeRunways = s.runways.filter(r => r.active !== 'CLOSED')
  const rwySummary = activeRunways.map(r => r.id).join(' ') || 'Closed'
  const wxClass = s.weather.lvp ? 'danger' : !s.weather.vmc ? 'warn' : ''
  const extraPresets = cameraPresets ?? []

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

  const closeAnd = (fn: () => void) => () => {
    setMenuOpen(false)
    fn()
  }

  return (
    <header className="v3-toolbar-host" role="banner">
      <Toolbar className="v3-toolbar" aria-label="Controller toolbar">
        <div className="v3-toolbar-group">
          {onToggleRail && (
            <ToolbarItem>
              <button
                type="button"
                className="v3-toolbar-icon-btn v3-hide-narrow"
                aria-label={railOpen ? 'Hide map rail' : 'Show map rail'}
                aria-pressed={!!railOpen}
                title={railOpen ? 'Hide map rail' : 'Show map rail'}
                onClick={onToggleRail}
              >
                <ToolbarGlyph kind="panel" size={14} />
              </button>
            </ToolbarItem>
          )}
          <ToolbarItem>
            <button
              type="button"
              className="v3-brand"
              title={`Fly From ADLER (${getAirport(s.airport).meta.name})`}
              onClick={onAirportInfo}
            >
              <img src="./alder-logo.svg" alt="Fly From ADLER" />
              <b style={{ display: 'none' }}>{s.airport}</b>
            </button>
          </ToolbarItem>
        </div>

        <ToolbarSeparator />

        <div className="v3-toolbar-group">
          <ToolbarItem>
            <div className="v3-toolbar-field" title="Strip focus filter (does not lock clearances)">
              <span className="v3-toolbar-field-lbl v3-hide-narrow">Focus</span>
              <AlderSelect<DeskScope>
                ariaLabel="Focus"
                size="md"
                value={desk}
                options={ROLE_OPTIONS}
                onChange={setDesk}
              />
            </div>
          </ToolbarItem>

          <ToolbarItem>
            <div className="mac-tab-track" role="group" aria-label="Display view">
              {(
                [
                  ['airport', 'Field', 'Surface field view'],
                  ['radar', 'Radar', '15 NM radar scope (1)'],
                  ['weather', 'Wx', 'Weather overlay'],
                ] as const
              ).map(([v, label, title]) => (
                <button
                  key={v}
                  type="button"
                  className={'mac-tab-btn' + (view === v ? ' active' : '')}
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
        </div>

        <ToolbarSeparator />

        <div className="v3-toolbar-group">
          <ToolbarItem>
            <button
              type="button"
              className={
                'v3-chip v3-weather-chip' +
                (wxClass ? ' ' + wxClass : '') +
                (activeRunways.length === 0 ? ' danger' : '')
              }
              aria-label="Weather and runways"
              title={`${explainWeatherMode(s.weather.lvp, s.weather.vmc)} ${ABBREVIATION_TIPS.QNH} Surface: ${s.weather.surface.toLowerCase()}. Open weather and runway settings.`}
              onClick={() => onOpen('weather')}
            >
              <Icon name="weather" size={13} />
              <span className="v3-hide-narrow">Weather</span>
              <strong className="v3-num">{rwySummary}</strong>
              <span className="v3-num v3-hide-narrow">{wind(s.weather)}</span>
              <strong className="v3-num v3-hide-narrow">QNH {Math.round(s.weather.pressure)}</strong>
            </button>
          </ToolbarItem>
        </div>

        <ToolbarSpacer />

        <div className="v3-toolbar-group">
          <ToolbarItem>
            <div
              className={'v3-menu-clock' + (paused ? ' paused' : '')}
              aria-label={`Simulation clock ${time(s.zulu % 86400, true).slice(0, 5)}Z`}
            >
              <span className="v3-clock-dot" aria-hidden="true" />
              <span className="v3-num v3-clock-zulu">{time(s.zulu % 86400, true).slice(0, 5)}Z</span>
            </div>
          </ToolbarItem>

          <ToolbarItem>
            <div className="mac-tab-track" role="group" aria-label="Playback">
              <button
                type="button"
                className={'mac-tab-btn v3-transport-btn' + (!paused ? ' active' : '')}
                aria-label={paused ? 'Resume' : 'Play'}
                aria-pressed={!paused}
                disabled={hard}
                title={hard ? 'Simulation locked in hardcore mode' : 'Play simulation (Space)'}
                onClick={onPlay}
              >
                <Icon name="play" size={11} />
                <span className="v3-hide-narrow">Play</span>
              </button>
              <button
                type="button"
                className={'mac-tab-btn v3-transport-btn' + (paused ? ' active' : '')}
                aria-label="Pause"
                aria-pressed={paused}
                disabled={hard}
                title={hard ? 'Pause disabled in hardcore mode' : 'Pause simulation (Space)'}
                onClick={onPause}
              >
                <Icon name="pause" size={11} />
                <span className="v3-hide-narrow">Pause</span>
              </button>
            </div>
          </ToolbarItem>

          <ToolbarItem>
            <AlderSelect<number>
              ariaLabel="Simulation speed"
              size="md"
              title="Simulation speed"
              value={speed}
              align="right"
              options={[1, 2, 4, 8, 10].map(n => ({
                value: n,
                label: `${n}×`,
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
                aria-label="Menu"
                aria-expanded={menuOpen}
                title="Actions, views and settings"
                onClick={() => setMenuOpen(v => !v)}
              >
                <ToolbarGlyph kind="menu" size={15} />
              </button>
              {menuOpen && (
                <div className="v3-popover v3-toolbar-menu" role="menu" aria-label="Menu">
                  <div className="v3-menu-quick" role="group" aria-label="Quick ops">
                    <div className="v3-menu-fact">
                      <span>Active runways</span>
                      <b className="v3-num">{rwySummary}</b>
                    </div>
                    {s.duration > 0 && (
                      <div className="v3-menu-fact">
                        <span>Remaining</span>
                        <b className="v3-num">{time(Math.max(0, Math.ceil(s.duration - s.time)))}</b>
                      </div>
                    )}
                    <button
                      type="button"
                      role="menuitem"
                      onClick={closeAnd(() => (onOpenRunways ? onOpenRunways() : onOpen('settings')))}
                    >
                      <Icon name="settings" size={14} />
                      <span>Manage runways &amp; lighting</span>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(() => onOpen('weather'))}>
                      <Icon name="weather" size={14} />
                      <span>Weather &amp; ATIS</span>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(onSave)}>
                      <ToolbarGlyph kind="save" size={14} />
                      <span>{lastSavedAt ? 'Save shift (saved)' : 'Save shift'}</span>
                      <kbd>⌘S</kbd>
                    </button>
                    <button
                      type="button"
                      role="menuitem"
                      aria-pressed={!prefs.muted}
                      onClick={() => setPrefs({ ...prefs, muted: !prefs.muted })}
                    >
                      <Icon name={prefs.muted ? 'muted' : 'sound'} size={14} />
                      <span>{prefs.muted ? 'Unmute audio' : 'Mute audio'}</span>
                    </button>
                  </div>

                  {pendingAirside.length > 0 && (
                    <>
                      <MenuSubmenuHeader
                        id="toolbar-menu-airside"
                        label={`Airside requests (${airsideCount})`}
                        open={openMenuSection === 'airside'}
                        onToggle={() => toggleMenuSection('airside')}
                      />
                      <div id="toolbar-menu-airside" className="v3-menu-section" hidden={openMenuSection !== 'airside'}>
                        {pendingAirside.map(v => (
                          <button
                            key={v.id}
                            type="button"
                            role="menuitem"
                            onClick={closeAnd(() => onSurfaceClear?.(v.id))}
                          >
                            <Icon name="taxi" size={14} />
                            <span>Clear {v.name} ({v.runway})</span>
                          </button>
                        ))}
                      </div>
                    </>
                  )}

                  <MenuSubmenuHeader
                    id="toolbar-menu-inspect"
                    label="Inspect & workspace"
                    open={openMenuSection === 'inspect'}
                    onToggle={() => toggleMenuSection('inspect')}
                  />
                  <div id="toolbar-menu-inspect" className="v3-menu-section" hidden={openMenuSection !== 'inspect'}>
                    <button type="button" role="menuitem" onClick={closeAnd(onFind)}>
                      <Icon name="focus" size={14} />
                      <span>Find flight, runway or stand</span>
                      <kbd>⌘K</kbd>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(onRunwayInfo)}>
                      <Icon name="airport" size={14} />
                      <span>Runway status (view)</span>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(onAirportInfo)}>
                      <Icon name="tower" size={14} />
                      <span>Airport profile</span>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(onLegend)}>
                      <ToolbarGlyph kind="legend" size={14} />
                      <span>Map symbols</span>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(onResetLayout)}>
                      <ToolbarGlyph kind="panel" size={14} />
                      <span>Reset layout</span>
                    </button>
                    <button type="button" role="menuitem" onClick={closeAnd(onFull)}>
                      <Icon name="screen" size={14} />
                      <span>Toggle fullscreen</span>
                    </button>
                  </div>

                  {onCameraView && (
                    <>
                      <MenuSubmenuHeader
                        id="toolbar-menu-camera"
                        label="Camera views"
                        open={openMenuSection === 'camera'}
                        onToggle={() => toggleMenuSection('camera')}
                      />
                      <div id="toolbar-menu-camera" className="v3-menu-section" hidden={openMenuSection !== 'camera'}>
                        <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(0, 'airport'))}>
                          <Icon name="focus" size={14} />
                          <span>Fit airport</span>
                        </button>
                        <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(1, 'radar'))}>
                          <Icon name="radar" size={14} />
                          <span>Full airspace</span>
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
                        {onFocusArea && extraPresets.length > 0 && (
                          <>
                            {moreViewsOpen &&
                              extraPresets.map(p => (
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
                            <button
                              type="button"
                              className="v3-show-more"
                              aria-expanded={moreViewsOpen}
                              onClick={() => setMoreViewsOpen(v => !v)}
                            >
                              <span>{moreViewsOpen ? 'Fewer views' : `More views (${extraPresets.length})`}</span>
                              <span className="v3-menu-triangle" aria-hidden="true" />
                            </button>
                          </>
                        )}
                      </div>
                    </>
                  )}

                  <MenuSubmenuHeader
                    id="toolbar-menu-help"
                    label="Settings & docs"
                    open={openMenuSection === 'help'}
                    onToggle={() => toggleMenuSection('help')}
                  />
                  <div id="toolbar-menu-help" className="v3-menu-section" hidden={openMenuSection !== 'help'}>
                    <button type="button" role="menuitem" onClick={closeAnd(() => onOpen('settings'))}>
                      <Icon name="settings" size={14} />
                      <span>All settings</span>
                    </button>
                    <a
                      role="menuitem"
                      href="./features.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMenuOpen(false)}
                    >
                      <ToolbarGlyph kind="legend" size={14} />
                      <span>Features</span>
                    </a>
                    <a
                      role="menuitem"
                      href="./how-to-play.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMenuOpen(false)}
                    >
                      <ToolbarGlyph kind="legend" size={14} />
                      <span>How to play</span>
                    </a>
                    <a
                      role="menuitem"
                      href="./architecture.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMenuOpen(false)}
                    >
                      <Icon name="radar" size={14} />
                      <span>Architecture and internals</span>
                    </a>
                    <a
                      role="menuitem"
                      href="./privacy.html"
                      target="_blank"
                      rel="noopener noreferrer"
                      onClick={() => setMenuOpen(false)}
                    >
                      <ToolbarGlyph kind="legend" size={14} />
                      <span>Privacy policy</span>
                    </a>
                  </div>

                  <MenuSubmenuHeader
                    id="toolbar-menu-exit"
                    label="Exit"
                    open={openMenuSection === 'exit'}
                    onToggle={() => toggleMenuSection('exit')}
                  />
                  <div id="toolbar-menu-exit" className="v3-menu-section" hidden={openMenuSection !== 'exit'}>
                    <button type="button" role="menuitem" className="danger" onClick={closeAnd(() => onOpen('end'))}>
                      <Icon name="stop" size={14} />
                      <span>End shift</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          </ToolbarItem>
        </div>
      </Toolbar>
    </header>
  )
}
