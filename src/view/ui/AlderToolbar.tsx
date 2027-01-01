import { useEffect, useRef, useState } from 'react'
import { ABBREVIATION_TIPS, explainWeatherMode } from '../../controller/aviationGlossary'
import { time, wind, type Preferences } from '../../controller/core'
import { getAirport } from '../../model/airports'
import type { Point, SimState } from '../../model/types'
import type { View } from '../canvas/map'
import { Icon, atisWord, type Panel } from '../components/Chrome'
import type { HudMetrics } from '../../controller/hudMetrics'
import { formatSigned } from '../../controller/hudMetrics'
import { AlderSelect, type AlderSelectOption } from './AlderSelect'
import { Toolbar, ToolbarItem, ToolbarSeparator, ToolbarSpacer } from './primitives'
import type { DeskScope } from './tokens'

const ROLE_OPTIONS: readonly AlderSelectOption<DeskScope>[] = [
  { value: 'BOTH', label: 'Combined' },
  { value: 'TWR', label: 'Tower (TWR)' },
  { value: 'GND', label: 'Ground (GND)' },
]

const VIEW_OPTIONS: readonly AlderSelectOption<View>[] = [
  { value: 'airport', label: 'Field' },
  { value: 'radar', label: 'Radar' },
  { value: 'weather', label: 'Weather' },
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
  onOpenTimetable?: () => void
  timetableOpen?: boolean
  onOpenScoreFlow?: () => void
  onOpenLeftPanel?: (tab: 'queue' | 'radio' | 'match') => void
  urgentCount?: number
  onFocusUrgent?: () => void
  hudMetrics?: HudMetrics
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
    onOpenTimetable,
    timetableOpen = false,
    onOpenScoreFlow,
    onOpenLeftPanel,
    urgentCount = 0,
    onFocusUrgent,
    hudMetrics,
  } = props

  const [menuOpen, setMenuOpen] = useState(false)
  const [moreViewsOpen, setMoreViewsOpen] = useState(false)
  const [panelsMenuOpen, setPanelsMenuOpen] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const pendingAirside = onSurfaceClear
    ? (s.airside?.vehicles ?? []).filter(v => v.stage === 'REQUEST')
    : []
  const maxCrosswindKt =
    hudMetrics?.maxCrosswindKt ??
    Math.round(Math.max(0, ...s.runways.map(r => Math.abs(r.crosswind || 0))))
  const vhfBusy = hudMetrics?.queues.vhfBusy ?? s.vhfBusyUntil > s.time
  const vhfWaiting = hudMetrics?.queues.vhfWaiting ?? 0
  const rbChecks = hudMetrics?.queues.readbackChecks ?? 0
  const hard = s.options.difficulty === 'hardcore'
  const activeRunways = s.runways.filter(r => r.active !== 'CLOSED')
  const rwySummary = activeRunways.map(r => r.id).join(' ') || 'Closed'
  const wxClass = s.weather.lvp ? 'danger' : !s.weather.vmc ? 'warn' : ''
  const extraPresets = cameraPresets ?? []
  const windShort = `${String(Math.round(s.weather.windDir)).padStart(3, '0')}°/${Math.round(s.weather.windSpeed)}kt`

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
              title={`${getAirport(s.airport).meta.shortName} Tower (${getAirport(s.airport).meta.name})`}
              onClick={onAirportInfo}
            >
              <img src="./alder-logo.svg" alt={`${getAirport(s.airport).meta.name}`} />
              <b style={{ display: 'none' }}>{s.airport}</b>
            </button>
          </ToolbarItem>
        </div>

        <ToolbarSeparator />

        <div className="v3-toolbar-group v3-hide-mobile-sm">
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
            <AlderSelect<View>
              ariaLabel="Display view"
              size="md"
              value={view}
              options={VIEW_OPTIONS}
              onChange={v => showView(v)}
            />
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
              title={`${explainWeatherMode(s.weather.lvp, s.weather.vmc)} XW ${maxCrosswindKt} kt. QNH ${Math.round(s.weather.pressure)}. ${ABBREVIATION_TIPS.QNH} Surface: ${s.weather.surface.toLowerCase()}.`}
              onClick={() => onOpen('weather')}
            >
              <Icon name="weather" size={13} />
              <strong className="v3-num">{rwySummary}</strong>
              <span className="v3-num v3-hide-narrow">{wind(s.weather)}</span>
            </button>
          </ToolbarItem>

          {(vhfBusy || rbChecks > 0) && (
            <ToolbarItem>
              <span
                className={'v3-chip v3-toolbar-vhf v3-num ' + (rbChecks > 0 ? 'danger' : 'warn')}
                title={rbChecks > 0 ? 'Pending readback verification' : 'VHF frequency busy'}
              >
                <Icon name="mic" size={12} />
                <span>
                  {rbChecks > 0 ? `RB ${rbChecks}` : vhfWaiting > 0 ? `TX ${vhfWaiting} Q` : 'TX'}
                </span>
              </span>
            </ToolbarItem>
          )}
        </div>

        <ToolbarSpacer />

        <div className="v3-toolbar-group">
          {paused && (
            <ToolbarItem>
              <span className="v3-chip warn v3-toolbar-paused v3-hide-narrow" role="status">
                Paused — commands queue
              </span>
            </ToolbarItem>
          )}

          {urgentCount > 0 && (
            <ToolbarItem>
              <button
                type="button"
                className="v3-chip v3-toolbar-urgent"
                aria-label={`${urgentCount} urgent alerts`}
                onClick={onFocusUrgent}
              >
                <Icon name="alertTri" size={13} />
                <span className="v3-num">{urgentCount} urgent</span>
              </button>
            </ToolbarItem>
          )}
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
                <div className="v3-popover v3-toolbar-menu v3-switchboard" role="menu" aria-label="Menu">
                  {/* Tower Supervisor Switchboard Header Plate */}
                  <div className="v3-sb-plate">
                    <div className="v3-sb-runways" aria-label={`Active runways ${rwySummary}`}>
                      {activeRunways.length > 0 ? (
                        activeRunways.map(r => (
                          <div key={r.id} className="v3-sb-rwy-stamp">
                            <strong className="v3-num">{r.id}</strong>
                            <span>{r.active}</span>
                          </div>
                        ))
                      ) : (
                        <div className="v3-sb-rwy-stamp is-closed">
                          <strong>CLSD</strong>
                        </div>
                      )}
                    </div>
                    <div className="v3-sb-meta v3-num">
                      <span className={'v3-sb-atis ' + (wxClass || 'ok')}>
                        ATIS {atisWord(s.weather.atis)} · {windShort}
                      </span>
                      <span className="v3-sb-clock">
                        {s.duration > 0
                          ? `${time(Math.max(0, Math.ceil(s.duration - s.time)))} left`
                          : s.options.mode === 'sandbox'
                            ? 'Sandbox'
                            : 'Endless'}
                      </span>
                    </div>
                  </div>

                  {/* Airside requests interrupt strip (only when vehicles waiting) */}
                  {pendingAirside.length > 0 && (
                    <div className="v3-sb-airside" role="group" aria-label={`Airside requests (${airsideCount})`}>
                      <span className="v3-sb-airside-lbl">Airside crossing ({airsideCount})</span>
                      <div className="v3-sb-airside-btns">
                        {pendingAirside.map(v => (
                          <button
                            key={v.id}
                            type="button"
                            role="menuitem"
                            className="v3-sb-airside-btn"
                            onClick={closeAnd(() => onSurfaceClear?.(v.id))}
                          >
                            Clear {v.name} ({v.runway})
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  {/* Mobile-only Focus & Display view (hidden on desktop where toolbar shows them) */}
                  <div className="v3-sb-mobile-filters" role="group" aria-label="Focus and display view">
                    <div className="v3-sb-mobile-filter-row">
                      <span className="v3-sb-sec-lbl">Focus</span>
                      <AlderSelect<DeskScope>
                        ariaLabel="Menu focus"
                        size="sm"
                        value={desk}
                        options={ROLE_OPTIONS}
                        onChange={v => {
                          setDesk(v)
                          setMenuOpen(false)
                        }}
                      />
                    </div>
                    <div className="v3-sb-mobile-filter-row">
                      <span className="v3-sb-sec-lbl">Display</span>
                      <AlderSelect<View>
                        ariaLabel="Menu display view"
                        size="sm"
                        value={view}
                        options={VIEW_OPTIONS}
                        onChange={v => {
                          showView(v)
                          setMenuOpen(false)
                        }}
                      />
                    </div>
                  </div>

                  {/* Band 1: Equal-height 2-column switchboard (zero dead space) */}
                  <div className={'v3-sb-band-top' + (onCameraView ? '' : ' is-single')}>
                    <div className="v3-sb-col-left" role="group" aria-label="Quick switches">
                      <span className="v3-sb-sec-lbl">Actions</span>
                      <div className="v3-sb-tiles">
                        <button
                          type="button"
                          role="menuitem"
                          title={lastSavedAt ? 'Shift saved — save again (⌘S)' : 'Save shift (⌘S)'}
                          className={'v3-sb-tile' + (lastSavedAt ? ' is-saved' : '')}
                          onClick={closeAnd(onSave)}
                        >
                          <span className="v3-sb-tile-top">
                            <span className="v3-inline-ico">
                              <ToolbarGlyph kind="save" size={14} />
                              <strong>Save</strong>
                            </span>
                            <kbd>⌘S</kbd>
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          aria-pressed={!prefs.muted}
                          title={prefs.muted ? 'Unmute audio' : 'Mute audio'}
                          className={'v3-sb-tile' + (!prefs.muted ? ' is-live' : '')}
                          onClick={() => setPrefs({ ...prefs, muted: !prefs.muted })}
                        >
                          <span className="v3-sb-tile-top">
                            <span className="v3-inline-ico">
                              <Icon name={prefs.muted ? 'muted' : 'sound'} size={14} />
                              <strong>Audio</strong>
                            </span>
                            <span className="v3-sb-state">{prefs.muted ? 'OFF' : 'ON'}</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          title="Runway config & lighting"
                          className="v3-sb-tile"
                          onClick={closeAnd(() => (onOpenRunways ? onOpenRunways() : onOpen('settings')))}
                        >
                          <span className="v3-sb-tile-top">
                            <span className="v3-inline-ico">
                              <Icon name="airport" size={14} />
                              <strong>Runways</strong>
                            </span>
                            <span className="v3-sb-glyph" aria-hidden="true">→</span>
                          </span>
                        </button>
                        <button
                          type="button"
                          role="menuitem"
                          title="Wind, visibility & ATIS"
                          className="v3-sb-tile"
                          onClick={closeAnd(() => onOpen('weather'))}
                        >
                          <span className="v3-sb-tile-top">
                            <span className="v3-inline-ico">
                              <Icon name="weather" size={14} />
                              <strong>Weather</strong>
                            </span>
                            <span className="v3-sb-glyph" aria-hidden="true">→</span>
                          </span>
                        </button>
                      </div>
                    </div>

                    {onCameraView && (
                      <div className="v3-sb-col-right" role="group" aria-label="Views">
                        <span className="v3-sb-sec-lbl">Views</span>
                        <div className="v3-sb-views-row" role="group" aria-label="Workspace view">
                          <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={(prefs.layoutMode ?? 'guided') === 'guided'}
                            onClick={closeAnd(() => setPrefs({ ...prefs, layoutMode: 'guided' }))}
                          >
                            <span>Guided</span>
                            {(prefs.layoutMode ?? 'guided') === 'guided' && <span className="v3-sb-state">ON</span>}
                          </button>
                          <button
                            type="button"
                            role="menuitemradio"
                            aria-checked={(prefs.layoutMode ?? 'guided') === 'expert'}
                            onClick={closeAnd(() => setPrefs({ ...prefs, layoutMode: 'expert' }))}
                          >
                            <span>Expert</span>
                            {(prefs.layoutMode ?? 'guided') === 'expert' && <span className="v3-sb-state">ON</span>}
                          </button>
                        </div>
                        <span className="v3-sb-sec-lbl">Camera</span>
                        <div className={'v3-sb-cam-grid' + (onFocusArea && extraPresets.length > 0 ? ' has-zones' : '')}>
                          <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(0, 'airport'))}>
                            <span>Fit</span>
                          </button>
                          <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(1, 'radar'))}>
                            <span>Radar</span>
                            <kbd>1</kbd>
                          </button>
                          <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(2, 'airport'))}>
                            <span>4 NM</span>
                            <kbd>2</kbd>
                          </button>
                          <button type="button" role="menuitem" onClick={closeAnd(() => onCameraView(3, 'airport'))}>
                            <span>Thr</span>
                            <kbd>3</kbd>
                          </button>
                          {onFocusArea && extraPresets.length > 0 && (
                            <button
                              type="button"
                              className="v3-sb-more-views"
                              aria-expanded={moreViewsOpen}
                              onClick={() => {
                                setMoreViewsOpen(v => {
                                  if (!v) setPanelsMenuOpen(false)
                                  return !v
                                })
                              }}
                            >
                              <span>Airport zones ({extraPresets.length})</span>
                              <span className="v3-sb-glyph" aria-hidden="true">{moreViewsOpen ? '▴' : '▾'}</span>
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Full-width expandable airport zones drawer */}
                  {onCameraView && onFocusArea && extraPresets.length > 0 && moreViewsOpen && (
                    <div className="v3-sb-zones" role="group" aria-label="Airport camera zones">
                      {extraPresets.map(p => (
                        <button
                          key={p.id}
                          type="button"
                          role="menuitem"
                          className="v3-sb-zone-btn"
                          onClick={closeAnd(() => onFocusArea(p.center, p.scale))}
                        >
                          {p.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {/* Band 2: Full-width search + symmetric 2×3 desk grid */}
                  <div className="v3-sb-band-desk">
                    <button
                      type="button"
                      role="menuitem"
                      className="v3-sb-find"
                      onClick={closeAnd(onFind)}
                    >
                      <span>Find flight, runway or stand</span>
                      <kbd>⌘K</kbd>
                    </button>

                    <div className="v3-sb-index" role="group" aria-label="Workspace index">
                      <span className="v3-sb-sec-lbl">Desk</span>
                      <div className="v3-sb-index-grid">
                        <button
                          type="button"
                          className="v3-sb-submenu-trigger"
                          aria-expanded={panelsMenuOpen}
                          onClick={() => {
                            setPanelsMenuOpen(v => {
                              if (!v) setMoreViewsOpen(false)
                              return !v
                            })
                          }}
                        >
                          <span>Panels{timetableOpen ? ' (TT)' : ''}</span>
                          <span className="v3-sb-glyph" aria-hidden="true">{panelsMenuOpen ? '▴' : '▾'}</span>
                        </button>
                        <button type="button" role="menuitem" onClick={closeAnd(onRunwayInfo)}>
                          <span>Runway status</span><span className="v3-sb-glyph" aria-hidden="true">›</span>
                        </button>
                        <button type="button" role="menuitem" onClick={closeAnd(onAirportInfo)}>
                          <span>Airport profile</span><span className="v3-sb-glyph" aria-hidden="true">›</span>
                        </button>
                        <button type="button" role="menuitem" onClick={closeAnd(onLegend)}>
                          <span>Map symbols</span><span className="v3-sb-glyph" aria-hidden="true">›</span>
                        </button>
                        <button type="button" role="menuitem" onClick={closeAnd(onResetLayout)}>
                          <span>Reset layout</span><span className="v3-sb-glyph" aria-hidden="true">›</span>
                        </button>
                        <button type="button" role="menuitem" onClick={closeAnd(() => onOpen('settings'))}>
                          <span>All settings</span><span className="v3-sb-glyph" aria-hidden="true">›</span>
                        </button>
                      </div>
                      {panelsMenuOpen && (
                        <div className="v3-sb-zones v3-sb-panels-menu" role="group" aria-label="Left desk panels submenu">
                          <button type="button" role="menuitem" className="v3-sb-zone-btn" onClick={closeAnd(() => onOpenLeftPanel?.('queue'))}>
                            Queue
                          </button>
                          <button type="button" role="menuitem" className="v3-sb-zone-btn" aria-pressed={timetableOpen} onClick={closeAnd(() => onOpenTimetable?.())}>
                            {timetableOpen ? 'Close Timetable' : 'Timetable'}
                          </button>
                          <button type="button" role="menuitem" className="v3-sb-zone-btn" onClick={closeAnd(() => onOpenLeftPanel?.('radio'))}>
                            Radio
                          </button>
                          <button type="button" role="menuitem" className="v3-sb-zone-btn" onClick={closeAnd(() => (onOpenLeftPanel ? onOpenLeftPanel('match') : onOpenScoreFlow?.()))}>
                            Score &amp; flow
                          </button>
                          <button type="button" role="menuitem" className="v3-sb-zone-btn" onClick={closeAnd(onFull)}>
                            Fullscreen
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Flush utility footer + quarantined End shift */}
                  <footer className="v3-sb-foot">
                    <div className="v3-sb-links">
                      <a role="menuitem" href="./features.html" target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>Features</a>
                      <a role="menuitem" href="./how-to-play.html" target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>Guide</a>
                      <a role="menuitem" href="./architecture.html" target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>Internals</a>
                      <a role="menuitem" href="./privacy.html" target="_blank" rel="noopener noreferrer" onClick={() => setMenuOpen(false)}>Privacy</a>
                    </div>
                    <button
                      type="button"
                      role="menuitem"
                      className="v3-sb-end"
                      onClick={closeAnd(() => onOpen('end'))}
                    >
                      End shift
                    </button>
                  </footer>
                </div>
              )}
            </div>
          </ToolbarItem>
        </div>
      </Toolbar>
    </header>
  )
}
