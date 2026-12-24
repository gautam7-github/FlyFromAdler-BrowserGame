import React, { useEffect, useRef, useState } from 'react'
import type { Aircraft, SimState } from '../../model/types'
import { getAirlineLivery } from '../../model/data/airlines'
import { getAirport } from '../../model/airports'
import { Icon } from '../components/Chrome'
import { commands, getPhase, kt, nm, runwayName, time } from '../../controller/core'
import { AlderSelect, type AlderSelectOption } from './AlderSelect'
import type { DeskScope } from './tokens'

type StripFilter = 'ALL' | 'NEEDS' | 'ARR' | 'DEP' | 'GND'

const FILTER_OPTIONS: readonly AlderSelectOption<StripFilter>[] = [
  { value: 'NEEDS', label: 'Needs action' },
  { value: 'ALL', label: 'All flights' },
  { value: 'ARR', label: 'Arrivals' },
  { value: 'DEP', label: 'Departures' },
  { value: 'GND', label: 'Ground' },
]

export interface AlderStripRailProps {
  s: SimState
  selected: string
  desk: DeskScope
  ready: Set<string>
  parked: boolean
  toggleRamp: () => void
  pin: boolean
  togglePin: () => void
  choose: (id: string) => void
  onLocate: (id: string) => void
  onNext: () => void
  onInspect?: (id: string) => void
  onCollapse?: () => void
  onAddStrip?: () => void
  addingStrip?: boolean
  picker?: React.ReactNode
  extraStrips?: React.ReactNode
  controlPane?: React.ReactNode
  feed?: { nextAt: number | null; pending: number; admitted: number }
  paused?: boolean
  hard?: boolean
  onTogglePause?: () => void
}

function ownerOf(a: Aircraft): 'TWR' | 'GND' | 'DEP' {
  if (a.state === 'CLIMB_OUT' && a.frequency === 'DEP') return 'DEP'
  if (
    (a.frequency === 'GND' ||
      ['PARKED_AT_STAND', 'PUSHING_BACK', 'READY_TO_TAXI', 'TAXI_IN', 'TAXI_OUT', 'HOLD_AFTER_VACATE'].includes(a.state)) &&
    !a.towerContactDue
  ) {
    return 'GND'
  }
  return 'TWR'
}

function receiptText(a: Aircraft): string {
  if (a.readbackError && a.radioStage === 'READBACK_CHECK') return 'Readback mismatch — verify'
  if (a.radioStage === 'QUEUED') return `QUEUED · ${a.pending ? commands[a.pending][1] : ''}`
  if (a.radioStage === 'ATC_TX') return `Transmitting · ${a.pending ? commands[a.pending][1] : ''}`
  if (a.radioStage === 'PILOT_PAUSE' || a.radioStage === 'PILOT_READBACK') return 'Pilot readback'
  if (a.radioStage === 'CREW_PREP') return 'Crew preparing'
  if (a.authority) return `Active: ${a.authority.replaceAll('_', ' ')}`
  return 'Monitoring'
}

export function AlderStripRail(props: AlderStripRailProps) {
  const {
    s,
    selected,
    desk,
    ready,
    parked,
    toggleRamp,
    pin,
    togglePin,
    choose,
    onLocate,
    onNext,
    onInspect,
    onCollapse,
    onAddStrip,
    addingStrip,
    picker,
    extraStrips,
    controlPane,
    feed,
    paused = false,
    hard = false,
    onTogglePause,
  } = props

  const [filter, setFilter] = useState<StripFilter>('NEEDS')
  const [searching, setSearching] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [showCompleted, setShowCompleted] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [deckH, setDeckH] = useState<number>(() => {
    try {
      const saved = Number(localStorage.getItem('alder.deckH'))
      return Number.isFinite(saved) && saved >= 240 && saved <= 760 ? saved : 440
    } catch {
      return 440
    }
  })
  const railRef = useRef<HTMLElement>(null)
  const stableOrderRef = useRef<string[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)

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

  const startDeckResize = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault()
    const startY = e.clientY
    const startH = deckH
    const maxH = Math.max(300, (railRef.current?.clientHeight ?? 760) - 170)
    const onMove = (ev: PointerEvent) => {
      const next = Math.round(Math.min(maxH, Math.max(240, startH + (startY - ev.clientY))))
      setDeckH(next)
      try {
        localStorage.setItem('alder.deckH', String(next))
      } catch {
        /* ignore storage errors */
      }
    }
    const onUp = () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerup', onUp)
    }
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerup', onUp)
  }

  const liveAll = s.aircraft.filter(
    a =>
      a.state !== 'HANDED_OFF' &&
      (parked || a.state !== 'PARKED_AT_STAND' || !!a.pending || a.id === selected),
  )
  const rampCount = s.aircraft.filter(a => a.state === 'PARKED_AT_STAND').length
  const completedRows = s.aircraft.filter(a => a.state === 'HANDED_OFF')

  // Queue stability (P08): when pinned, preserve existing strip order while new flights append at bottom.
  const sortedLive = (() => {
    const base = liveAll.slice().sort((a, b) => {
      const ur = Number(ready.has(b.id)) - Number(ready.has(a.id))
      if (ur !== 0) return ur
      if (a.radioStage === 'READBACK_CHECK' && b.radioStage !== 'READBACK_CHECK') return -1
      if (b.radioStage === 'READBACK_CHECK' && a.radioStage !== 'READBACK_CHECK') return 1
      return a.since - b.since
    })
    if (!pin) {
      stableOrderRef.current = base.map(a => a.id)
      return base
    }
    const idx = new Map(stableOrderRef.current.map((id, i) => [id, i]))
    const kept = base.slice().sort((a, b) => {
      const ia = idx.get(a.id) ?? Number.MAX_SAFE_INTEGER
      const ib = idx.get(b.id) ?? Number.MAX_SAFE_INTEGER
      return ia - ib || a.since - b.since
    })
    stableOrderRef.current = kept.map(a => a.id)
    return kept
  })()

  const q = query.trim().toUpperCase()
  const filtered = sortedLive.filter(a => {
    if (
      filter === 'NEEDS' &&
      !ready.has(a.id) &&
      !a.pending &&
      a.radioStage !== 'READBACK_CHECK' &&
      !a.emergency
    )
      return false
    if (filter === 'ARR' && a.kind !== 'arrival') return false
    if (filter === 'DEP' && a.kind !== 'departure') return false
    if (filter === 'GND' && a.z >= 5) return false
    if (q && !`${a.callsign} ${a.type} ${a.stand} ${a.runway}`.toUpperCase().includes(q)) return false
    return true
  })

  const needsAction = filtered.filter(a => ready.has(a.id) || a.radioStage === 'READBACK_CHECK' || !!a.emergency)
  const monitoring = filtered.filter(a => !needsAction.includes(a))
  const selectedHidden = !!selected && liveAll.some(a => a.id === selected) && !filtered.some(a => a.id === selected)

  useEffect(() => {
    if (!selected) return
    const raf = requestAnimationFrame(() => {
      listRef.current?.querySelector(`[data-flight="${selected}"]`)?.scrollIntoView({ block: 'nearest' })
    })
    return () => cancelAnimationFrame(raf)
  }, [selected])

  const renderRow = (a: Aircraft) => {
    const isSel = a.id === selected
    const isNeeds = ready.has(a.id)
    const isErr = !!a.readbackError && a.radioStage === 'READBACK_CHECK'
    const owner = ownerOf(a)
    const otherDesk = desk !== 'BOTH' && owner !== desk
    const isCross = a.state === 'HOLD_SHORT' && !!a.crossRunway
    const rwyTag = isCross ? `X ${a.crossRunway}` : runwayName(a) ? `RWY ${runwayName(a)}` : ''
    const livery = getAirlineLivery(a.callsign)
    const alt = a.z > 0 ? `${Math.round(a.z * 3.28084).toLocaleString()} ft` : '0 ft'
    const dist = a.z > 0 && a.distance > 0 ? `${nm(a.distance)} NM` : a.stand || 'GND'

    return (
      <div
        key={a.id}
        data-flight={a.id}
        className={
          'v3-strip-row' +
          (isSel ? ' selected' : '') +
          (isNeeds ? ' needs' : '') +
          (isErr ? ' readback-error' : '') +
          (otherDesk ? ' other-desk' : '')
        }
      >
        <button
          type="button"
          className="v3-strip-trigger"
          aria-pressed={isSel}
          title="Click to select · Double-click to locate"
          onClick={() => choose(a.id)}
          onDoubleClick={() => {
            choose(a.id)
            onLocate(a.id)
          }}
        >
          <div className="v3-strip-line1">
            <span
              className="v3-livery-swatch"
              style={{ background: livery.tail, border: '1px solid ' + livery.tailAccent }}
              aria-hidden="true"
            />
            <span className="v3-strip-cs">{a.callsign}</span>
            <span className="v3-strip-type">
              {a.type}/{a.wake}
            </span>
            <span className={'v3-kind-tag ' + (a.kind === 'arrival' ? 'arr' : 'dep')}>
              {a.kind === 'arrival' ? 'ARR' : 'DEP'}
            </span>
            {rwyTag && <span className="v3-strip-rwy">{rwyTag}</span>}
          </div>
          <div className="v3-strip-line2">
            <span>{dist}</span>
            <span>{alt}</span>
            <span>{kt(a.gs)} kt</span>
            <span
              className={
                'v3-strip-phase ' +
                (isErr || a.emergency
                  ? 'danger'
                  : isNeeds
                    ? 'warn'
                    : a.cleared || a.state === 'TAKEOFF_ROLL'
                      ? 'ok'
                      : '')
              }
            >
              {isErr ? 'Verify readback' : a.radioStage ? receiptText(a) : getPhase(a)}
            </span>
          </div>
        </button>
      </div>
    )
  }

  return (
    <section id="v3-strips-region" ref={railRef} className="v3-strips" aria-label="Flight strips">
      <header className="v3-strips-head">
        <h2>Strips</h2>
        <span className="v3-count">({liveAll.length})</span>
        {desk !== 'BOTH' && (
          <span className="v3-owner-tag" title="Desk focus filter — pending clearances remain preserved">
            {desk}
          </span>
        )}
        <div className="v3-toolbar-grow" />
        <AlderSelect<StripFilter>
          className="v3-strip-filter"
          size="sm"
          align="right"
          ariaLabel="Filter flight strips"
          value={filter}
          options={FILTER_OPTIONS}
          onChange={setFilter}
        />
        <div className="v3-menu-wrap" ref={menuRef}>
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            style={{ width: 26, height: 26 }}
            aria-label="Flight strip actions"
            aria-expanded={menuOpen}
            title="Strip actions"
            onClick={() => setMenuOpen(v => !v)}
          >
            <span aria-hidden="true" style={{ fontSize: 16, lineHeight: 1 }}>⋯</span>
          </button>
          {menuOpen && (
            <div className="v3-popover" role="menu" aria-label="Flight strip actions">
              {rampCount > 0 && (
                <button
                  type="button"
                  role="menuitem"
                  aria-label={(parked ? 'Hide' : 'Show') + ' ramp traffic'}
                  aria-pressed={parked}
                  onClick={() => {
                    setMenuOpen(false)
                    toggleRamp()
                  }}
                >
                  <Icon name="radar" size={14} />
                  <span>
                    {(parked ? 'Hide' : 'Show')} ramp traffic ({rampCount})
                  </span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                aria-pressed={searching}
                onClick={() => {
                  setSearching(v => {
                    if (v) setQuery('')
                    return !v
                  })
                  setMenuOpen(false)
                }}
              >
                <Icon name="focus" size={14} />
                <span>Search flight strips</span>
              </button>
              {onAddStrip && (
                <button
                  type="button"
                  role="menuitem"
                  aria-expanded={addingStrip}
                  onClick={() => {
                    setMenuOpen(false)
                    onAddStrip()
                  }}
                >
                  <Icon name="plus" size={14} />
                  <span>Add strip</span>
                </button>
              )}
              <button
                type="button"
                role="menuitem"
                aria-pressed={pin}
                onClick={() => {
                  setMenuOpen(false)
                  togglePin()
                }}
              >
                <Icon name="pin" size={14} />
                <span>{pin ? 'Unpin strip order' : 'Pin strip order'}</span>
              </button>
              {onCollapse && (
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setMenuOpen(false)
                    onCollapse()
                  }}
                >
                  <Icon name="close" size={14} />
                  <span>Hide flight strips</span>
                </button>
              )}
            </div>
          )}
        </div>
      </header>

      {addingStrip && picker}

      {searching && (
        <div className="v3-strips-filters">
          <input
            type="search"
            className="v3-strips-search"
            value={query}
            placeholder="Filter callsign, type, stand…"
            aria-label="Filter strips"
            onChange={e => setQuery(e.target.value)}
          />
        </div>
      )}

      {selectedHidden && (
        <div className="v3-tt-offfilter">
          Selected flight is hidden by active filters.{' '}
          <button
            type="button"
            className="v3-radio-speaker"
            onClick={() => {
              setFilter('ALL')
              setQuery('')
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      {liveAll.length > 0 && feed && (feed.nextAt !== null || feed.pending > 0) && (
        <div className="v3-strips-feed">
          <Icon name="radar" size={13} />
          <span>{feed.pending ? 'Approach holding inbound' : 'Next inbound'}</span>
          {!feed.pending && feed.nextAt !== null && <b>{time(Math.max(0, Math.ceil(feed.nextAt - s.time)))}</b>}
        </div>
      )}

      <div className="v3-strips-scroll" ref={listRef}>
        {liveAll.length === 0 ? (
          <div className="v3-strip-empty">
            <strong>{s.options.traffic === 0 ? 'Traffic off' : 'Airport clear'}</strong>
            <span>
              {s.options.traffic === 0
                ? `${getAirport(s.airport).meta.shortName} ready in sandbox.`
                : feed?.pending
                  ? 'Approach holding first inbound.'
                  : feed?.nextAt != null
                    ? `Next inbound in ${Math.max(0, Math.ceil(feed.nextAt - s.time))} s`
                    : 'Awaiting first inbound from Approach.'}
            </span>
            {!hard && paused && s.options.traffic > 0 && onTogglePause && (
              <button type="button" className="v3-btn primary" onClick={onTogglePause}>
                <Icon name="play" size={12} />
                Start traffic
              </button>
            )}
          </div>
        ) : filtered.length === 0 ? (
          <div className="v3-strip-empty">
            <span>No flights match the current filter.</span>
            <button
              type="button"
              className="v3-btn"
              onClick={() => {
                setFilter('ALL')
                setQuery('')
              }}
            >
              Clear filters
            </button>
          </div>
        ) : (
          <>
            {needsAction.length > 0 && (
              <div>
                <button
                  type="button"
                  className="v3-strip-group-btn needs"
                  aria-expanded={!collapsed.needs}
                  onClick={() => setCollapsed(c => ({ ...c, needs: !c.needs }))}
                >
                  <span>Needs action ({needsAction.length})</span>
                </button>
                {!collapsed.needs && needsAction.map(renderRow)}
              </div>
            )}
            {monitoring.length > 0 && (
              <div>
                <button
                  type="button"
                  className="v3-strip-group-btn"
                  aria-expanded={!collapsed.monitoring}
                  onClick={() => setCollapsed(c => ({ ...c, monitoring: !c.monitoring }))}
                >
                  <span>Monitoring ({monitoring.length})</span>
                </button>
                {!collapsed.monitoring && monitoring.map(renderRow)}
              </div>
            )}
          </>
        )}

        {completedRows.length > 0 && (
          <div>
            <button
              type="button"
              className="v3-strip-group-btn"
              aria-expanded={showCompleted}
              onClick={() => setShowCompleted(v => !v)}
            >
              <span>Completed ({completedRows.length})</span>
            </button>
            {showCompleted &&
              completedRows.map(a => (
                <div key={a.id} className="v3-strip-row" style={{ opacity: 0.65, padding: '6px 10px', fontSize: 12 }}>
                  <b>{a.callsign}</b> · {a.type} · Handed off
                </div>
              ))}
          </div>
        )}

        {extraStrips}
      </div>

      {controlPane && selected && (
        <button
          type="button"
          className="v3-deck-splitter"
          aria-label="Resize control pane"
          title="Drag or press ↑/↓ to resize control pane · Double-click to reset"
          onPointerDown={startDeckResize}
          onDoubleClick={() => {
            setDeckH(440)
            try {
              localStorage.setItem('alder.deckH', '440')
            } catch {
              /* ignore */
            }
          }}
          onKeyDown={e => {
            if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
              e.preventDefault()
              const maxH = Math.max(300, (railRef.current?.clientHeight ?? 760) - 170)
              const delta = e.key === 'ArrowUp' ? 24 : -24
              const next = Math.min(maxH, Math.max(240, deckH + delta))
              setDeckH(next)
              try {
                localStorage.setItem('alder.deckH', String(next))
              } catch {
                /* ignore */
              }
            }
          }}
        />
      )}

      {controlPane && selected && (
        <div
          className={'v3-deck-slot' + (selected ? ' expanded' : '')}
          style={selected ? { height: `min(${deckH}px, 66%)` } : undefined}
        >
          {controlPane}
        </div>
      )}

      {ready.size > 0 && (
        <footer className="v3-strip-foot">
          <span className="v3-count">{ready.size} awaiting clearance</span>
          <button type="button" className="v3-btn primary" onClick={onNext}>
            Next <kbd>Tab</kbd>
          </button>
        </footer>
      )}
    </section>
  )
}
