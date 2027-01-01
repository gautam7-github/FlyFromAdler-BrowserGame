import React, { useEffect, useRef, useState } from 'react'
import type { Aircraft, SimState } from '../../model/types'
import { getAirport } from '../../model/airports'
import { isHeliType } from '../../model/airports/adler/compat/fleet'
import {
  formatAircraftCode,
  formatAircraftFullName,
  matchesAircraftQuery,
} from '../../model/data/aircraft-names'
import { formatTcasBadge } from '../../model/brain/tcas'
import { getArrivalQueueEntry } from '../../model/ops/arrival-queue'
import { Icon } from '../components/Chrome'
import type { StripQuickAction } from '../../controller/nextAction'
import {
  commands,
  formatAuthority,
  formatRadioStage,
  getPhase,
  kt,
  nm,
  runwayName,
  time,
} from '../../controller/core'
import { AlderSelect, type AlderSelectOption } from './AlderSelect'
import { tcasTip, wakeTip } from '../../controller/aviationGlossary'
import { AirlineLogo } from './primitives'
import { useListMotion } from './useListMotion'
import type { DeskScope } from './tokens'

type StripFilter = 'ALL' | 'NEEDS' | 'ARR' | 'DEP' | 'GND'

const GROUP_PAGE_SIZE = 8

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
  onFlightContextMenu?: (id: string, x: number, y: number) => void
  feed?: { nextAt: number | null; pending: number; admitted: number }
  paused?: boolean
  hard?: boolean
  hoveredId?: string
  onHoverFlight?: (id: string) => void
  getQuickAction?: (a: Aircraft) => StripQuickAction | null
  onQuickAction?: (a: Aircraft, spec: StripQuickAction) => void
  /** Suppresses inline quick CTA on the selected row when the dedicated Control Panel owns it. */
  hasDedicatedControlPanel?: boolean
  /** Renders the phase-adaptive Flight Progress Card inline beneath the selected strip. */
  renderSelectedCard?: (flight: Aircraft) => React.ReactNode
}

export function ownerOf(a: Aircraft): 'TWR' | 'GND' | 'DEP' {
  if (a.state === 'CLIMB_OUT' && a.frequency === 'DEP') return 'DEP'
  if (
    (a.frequency === 'GND' ||
      ['PARKED_AT_STAND', 'PUSHING_BACK', 'READY_TO_TAXI', 'TAXI_IN', 'TAXI_OUT', 'HOLD_AFTER_VACATE'].includes(a.state)) &&
    !a.towerContactDue &&
    !a.groundContactDue
  ) {
    return 'GND'
  }
  return 'TWR'
}

function receiptText(a: Aircraft): string {
  if (a.readbackError && a.radioStage === 'READBACK_CHECK') return 'Readback mismatch — verify'
  if (a.radioStage) {
    const stage = formatRadioStage(a.radioStage)
    const cmd = a.pending ? commands[a.pending][1] : ''
    return cmd && (a.radioStage === 'QUEUED' || a.radioStage === 'ATC_TX') ? `${stage}: ${cmd}` : stage
  }
  if (a.authority) return formatAuthority(a.authority)
  return 'Monitoring'
}

function capWithPinned(
  list: Aircraft[],
  cap: number,
  isPinned: (a: Aircraft) => boolean,
): { shown: Aircraft[]; remaining: number } {
  if (list.length <= cap) return { shown: list, remaining: 0 }
  const pinnedIds = new Set(list.filter(isPinned).map(a => a.id))
  const chosenIds = new Set(pinnedIds)
  for (const a of list) {
    if (chosenIds.size >= cap) break
    chosenIds.add(a.id)
  }
  const shown = list.filter(a => chosenIds.has(a.id))
  return { shown, remaining: Math.max(0, list.length - shown.length) }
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
    onCollapse,
    onFlightContextMenu,
    feed,
    paused = false,
    hard = false,
    hoveredId = '',
    onHoverFlight,
    getQuickAction,
    onQuickAction,
    hasDedicatedControlPanel = false,
    renderSelectedCard,
  } = props

  const [filter, setFilter] = useState<StripFilter>('NEEDS')
  const [searching, setSearching] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [query, setQuery] = useState('')
  const [showCompleted, setShowCompleted] = useState(false)
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [limits, setLimits] = useState({
    needs: GROUP_PAGE_SIZE,
    monitoring: GROUP_PAGE_SIZE,
    completed: GROUP_PAGE_SIZE,
  })
  const stableOrderRef = useRef<string[]>([])
  const listRef = useRef<HTMLDivElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const needsMotionRef = useListMotion<HTMLDivElement>()
  const monitoringMotionRef = useListMotion<HTMLDivElement>()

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

  const isUrgentFlight = (a: Aircraft) =>
    !!a.emergency ||
    a.radioStage === 'READBACK_CHECK' ||
    a.tcas?.phase === 'TA' ||
    a.tcas?.phase === 'RA_PENDING' ||
    a.tcas?.phase === 'RA_ACTIVE'
  const isActiveRolloutPhase = (a: Aircraft) =>
    a.state === 'ROLLOUT' || a.state === 'VACATING' || a.state === 'HOLD_AFTER_VACATE'
  const isReadyPushback = (a: Aircraft) =>
    a.state === 'PARKED_AT_STAND' && a.rampStage === 'READY_FOR_PUSHBACK'

  const liveAll = s.aircraft.filter(
    a =>
      a.state !== 'HANDED_OFF' &&
      (parked ||
        a.state !== 'PARKED_AT_STAND' ||
        isReadyPushback(a) ||
        !!a.pending ||
        ready.has(a.id) ||
        isUrgentFlight(a) ||
        a.id === selected),
  )
  const rampCount = s.aircraft.filter(a => a.state === 'PARKED_AT_STAND').length
  const completedRows = s.aircraft.filter(a => a.state === 'HANDED_OFF')

  // Queue stability: when pinned, preserve existing strip order while new flights append at bottom.
  const sortedLive = (() => {
    const base = liveAll.slice().sort((a, b) => {
      const em = Number(isUrgentFlight(b)) - Number(isUrgentFlight(a))
      if (em !== 0) return em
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
  const needsCount = sortedLive.filter(
    a => ready.has(a.id) || isReadyPushback(a) || !!a.pending || isUrgentFlight(a) || isActiveRolloutPhase(a),
  ).length
  const arrCount = sortedLive.filter(a => a.kind === 'arrival').length
  const depCount = sortedLive.filter(a => a.kind === 'departure').length
  const gndCount = sortedLive.filter(a => a.z < 5).length
  const filterOptions: readonly AlderSelectOption<StripFilter>[] = [
    { value: 'NEEDS', label: `Needs action (${needsCount})` },
    { value: 'ALL', label: `All flights (${sortedLive.length})` },
    { value: 'ARR', label: `Arrivals (${arrCount})` },
    { value: 'DEP', label: `Departures (${depCount})` },
    { value: 'GND', label: `Ground (${gndCount})` },
  ]
  const filtered = sortedLive.filter(a => {
    // Emergencies, READBACK_CHECK, and active TCAS TA/RA are never suppressed by view filters or search.
    if (isUrgentFlight(a)) return true
    const keepSelectedInNeeds = filter === 'NEEDS' && a.id === selected
    if (
      filter === 'NEEDS' &&
      !keepSelectedInNeeds &&
      !ready.has(a.id) &&
      !isReadyPushback(a) &&
      !a.pending &&
      !isActiveRolloutPhase(a)
    )
      return false
    if (filter === 'ARR' && a.kind !== 'arrival') return false
    if (filter === 'DEP' && a.kind !== 'departure') return false
    if (filter === 'GND' && a.z >= 5) return false
    if (q && !`${a.callsign} ${a.stand} ${a.runway}`.toUpperCase().includes(q) && !matchesAircraftQuery(a.type, q)) return false
    return true
  })

  const needsAction = filtered.filter(
    a => ready.has(a.id) || isReadyPushback(a) || !!a.pending || isUrgentFlight(a) || isActiveRolloutPhase(a),
  )
  const monitoring = filtered.filter(a => !needsAction.includes(a))
  const selectedHidden =
    !!selected &&
    filtered.length > 0 &&
    liveAll.some(a => a.id === selected) &&
    !filtered.some(a => a.id === selected)

  const needsCap = capWithPinned(
    needsAction,
    limits.needs,
    a =>
      a.id === selected ||
      isUrgentFlight(a) ||
      isReadyPushback(a) ||
      !!a.priority ||
      !!a.pending ||
      isActiveRolloutPhase(a),
  )
  const monitoringCap = capWithPinned(
    monitoring,
    limits.monitoring,
    a => a.id === selected || isUrgentFlight(a) || !!a.priority || !!a.pending,
  )
  const shownCompleted = completedRows.slice(0, limits.completed)
  const remainingCompleted = Math.max(0, completedRows.length - shownCompleted.length)

  useEffect(() => {
    if (!selected) return
    const inNeeds = needsAction.some(a => a.id === selected)
    const inMon = monitoring.some(a => a.id === selected)
    if (inNeeds && collapsed.needs) {
      setCollapsed(c => ({ ...c, needs: false }))
    } else if (inMon && collapsed.monitoring) {
      setCollapsed(c => ({ ...c, monitoring: false }))
    }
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
    const isHeli = isHeliType(a.type)
    const unassignedArr = a.kind === 'arrival' && !runwayName(a) && !isHeli
    const qEntry = getArrivalQueueEntry(s, a.id)
    const tcasBadge = formatTcasBadge(a.tcas)
    const tcasIsRa = a.tcas?.phase === 'RA_ACTIVE' || a.tcas?.phase === 'RA_PENDING'
    const rwyTag = isCross
      ? `Cross ${a.crossRunway}`
      : runwayName(a)
        ? `RWY ${runwayName(a)}${qEntry ? ` #${qEntry.rank}` : ''}`
        : unassignedArr
          ? 'RWY TBD'
          : ''
    const alt = a.z > 0 ? `${Math.round(a.z * 3.28084).toLocaleString()} ft` : '0 ft'
    const dist = a.z > 0 && a.distance > 0 ? `${nm(a.distance)} NM` : a.stand || 'GND'
    const isHovered = hoveredId === a.id && !isSel
    const quick =
      getQuickAction && onQuickAction && !(isSel && (hasDedicatedControlPanel || renderSelectedCard))
        ? getQuickAction(a)
        : null

    return (
      <div
        key={a.id}
        data-flight={a.id}
        className={
          'v3-strip-row' +
          (isSel ? ' selected' : '') +
          (isHovered ? ' v3-is-hovered' : '') +
          (isSel && renderSelectedCard ? ' expanded' : '') +
          (isNeeds ? ' needs' : '') +
          (isErr ? ' readback-error' : '') +
          (otherDesk ? ' other-desk' : '')
        }
        onPointerEnter={() => onHoverFlight?.(a.id)}
        onPointerLeave={() => onHoverFlight?.('')}
      >
        <div className="v3-strip-row-head">
          <button
            type="button"
            className="v3-strip-trigger"
            aria-pressed={isSel}
            onClick={() => choose(a.id)}
            onDoubleClick={() => {
              choose(a.id)
              onLocate(a.id)
            }}
            onContextMenu={e => {
              if (!onFlightContextMenu) return
              e.preventDefault()
              onFlightContextMenu(a.id, e.clientX, e.clientY)
            }}
          >
            <div className="v3-strip-line1">
              <AirlineLogo callsign={a.callsign} size={18} />
              <span className="v3-strip-cs">{a.callsign}</span>
              <span className="v3-strip-type" title={`${formatAircraftFullName(a.type)} — ${wakeTip(a.wake)}`}>
                {formatAircraftCode(a.type)}/{a.wake}
              </span>
              {a.emergency && <span className="v3-deck-badge danger">EMERG</span>}
              {tcasBadge && (
                <span
                  className={'v3-deck-badge ' + (tcasIsRa ? 'danger' : 'warn')}
                  aria-label={`TCAS ${tcasBadge}`}
                  title={tcasTip(tcasIsRa)}
                >
                  {tcasBadge}
                </span>
              )}
              {!a.emergency && a.priority && <span className="v3-deck-badge warn">PRIORITY</span>}
              {isErr && <span className="v3-deck-badge danger">VERIFY</span>}
              {rwyTag && (
                <span className={unassignedArr ? 'v3-deck-badge warn' : 'v3-strip-rwy'}>{rwyTag}</span>
              )}
              <span className="v3-row-cue" aria-hidden="true">›</span>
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
                {isErr
                  ? 'Verify readback'
                  : a.radioStage
                    ? receiptText(a)
                    : isSel && !isNeeds && (a.cleared || a.state === 'TAKEOFF_ROLL' || a.state === 'FLARE')
                      ? 'Cleared — watching'
                      : a.z > 0 && a.distance > 0
                        ? getPhase(a).replace(/\s+\d+(?:\.\d+)?\s+NM\b/i, '')
                        : getPhase(a)}
              </span>
            </div>
          </button>
          {quick && (
            <button
              type="button"
              className={'v3-strip-quick-btn is-' + quick.tone}
              disabled={!!quick.disabled}
              title={quick.disabledReason ?? `${quick.label}${quick.keycap ? ` (${quick.keycap})` : ''}`}
              aria-label={`${quick.label} ${a.callsign}`}
              onClick={e => {
                e.stopPropagation()
                onQuickAction?.(a, quick)
              }}
            >
              <Icon name={quick.icon} size={12} />
              <span>{quick.label}</span>
              {quick.keycap &&
                !quick.disabled &&
                quick.keycap.toUpperCase() !== quick.label.toUpperCase() && (
                  <kbd>{quick.keycap}</kbd>
                )}
            </button>
          )}
        </div>
        {isSel && renderSelectedCard && renderSelectedCard(a)}
      </div>
    )
  }

  const hasFeed = liveAll.length > 0 && feed && (feed.nextAt !== null || feed.pending > 0)

  return (
    <section id="v3-strips-region" className="v3-strips" aria-label="Flight strips">
      <header className="v3-strips-head">
        <h2>Strips</h2>
        {desk !== 'BOTH' && (
          <span className="v3-owner-tag" title="Focus highlights matching strips without locking clearances">
            Focus: {desk}
          </span>
        )}
        <div className="v3-toolbar-grow" />
        <AlderSelect<StripFilter>
          className="v3-strip-filter"
          size="sm"
          align="right"
          ariaLabel="Filter flight strips"
          value={filter}
          options={filterOptions}
          onChange={setFilter}
        />
        <div className="v3-menu-wrap" ref={menuRef}>
          <button
            type="button"
            className="v3-toolbar-icon-btn"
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
                  <Icon name="airport" size={14} />
                  <span>{parked ? 'Hide ramp traffic' : 'Show ramp traffic'}</span>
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
                <span>{searching ? 'Hide search' : 'Search strips'}</span>
              </button>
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
        {onCollapse && (
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            aria-label="Hide flight strips"
            title="Hide flight strips"
            onClick={onCollapse}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </header>

      {searching && (
        <div className="v3-strips-filters">
          <input
            type="search"
            className="v3-strips-search"
            value={query}
            placeholder="Filter strips"
            aria-label="Filter strips"
            onChange={e => setQuery(e.target.value)}
          />
        </div>
      )}

      {selectedHidden && (
        <div className="v3-tt-offfilter">
          Selected flight is hidden by filters.{' '}
          <button
            type="button"
            className="v3-btn v3-inline-clear-btn"
            onClick={() => {
              setFilter('ALL')
              setQuery('')
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      <div className="v3-strips-feed-slot">
        {hasFeed && (
          <div className="v3-strips-feed">
            <span>{feed.pending ? 'Approach holding inbound' : 'Next inbound'}</span>
            {!feed.pending && feed.nextAt !== null && <b>{time(Math.max(0, Math.ceil(feed.nextAt - s.time)))}</b>}
          </div>
        )}
      </div>

      <div className="v3-strips-scroll" ref={listRef}>
        {liveAll.length === 0 ? (
          <div className="v3-strip-empty">
            <strong>
              {s.options.tutorial
                ? s.stats.arrivals >= 1 && s.stats.departures >= 1
                  ? 'Tutorial complete'
                  : 'Tutorial interrupted'
                : s.options.traffic === 0
                  ? 'Traffic off'
                  : 'Airport clear'}
            </strong>
            <span>
              {s.options.tutorial
                ? s.stats.arrivals >= 1 && s.stats.departures >= 1
                  ? 'Full landing, turnaround, and departure completed.'
                  : 'Restart the tutorial to fly the sequence again.'
                : s.options.traffic === 0
                  ? `${getAirport(s.airport).meta.shortName} ready in sandbox.`
                  : paused && !hard
                    ? 'Paused — press Space or Play to resume.'
                    : feed?.pending
                      ? 'Approach holding first inbound.'
                      : feed?.nextAt != null
                        ? `Next inbound in ${Math.max(0, Math.ceil(feed.nextAt - s.time))} s`
                        : 'Awaiting first inbound from Approach.'}
            </span>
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
                  <span>Needs action</span>
                </button>
                {!collapsed.needs && (
                  <>
                    <div ref={needsMotionRef}>
                      {needsCap.shown.map(renderRow)}
                    </div>
                    {needsCap.remaining > 0 && (
                      <button
                        type="button"
                        className="v3-show-more"
                        onClick={() => setLimits(l => ({ ...l, needs: l.needs + GROUP_PAGE_SIZE }))}
                      >
                        Show more ({needsCap.remaining})
                      </button>
                    )}
                  </>
                )}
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
                  <span>Monitoring</span>
                </button>
                {!collapsed.monitoring && (
                  <>
                    <div ref={monitoringMotionRef}>
                      {monitoringCap.shown.map(renderRow)}
                    </div>
                    {monitoringCap.remaining > 0 && (
                      <button
                        type="button"
                        className="v3-show-more"
                        onClick={() => setLimits(l => ({ ...l, monitoring: l.monitoring + GROUP_PAGE_SIZE }))}
                      >
                        Show more ({monitoringCap.remaining})
                      </button>
                    )}
                  </>
                )}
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
              <span>Completed</span>
            </button>
            {showCompleted && (
              <>
                {shownCompleted.map(a => (
                  <div
                    key={a.id}
                    className="v3-strip-row"
                    style={{ opacity: 0.7, padding: '6px 10px', fontSize: 12, display: 'flex', gap: 8 }}
                  >
                    <b>{a.callsign}</b>
                    <span title={formatAircraftFullName(a.type)}>{formatAircraftCode(a.type)}</span>
                    <span>Handed off</span>
                  </div>
                ))}
                {remainingCompleted > 0 && (
                  <button
                    type="button"
                    className="v3-show-more"
                    onClick={() => setLimits(l => ({ ...l, completed: l.completed + GROUP_PAGE_SIZE }))}
                  >
                    Show more ({remainingCompleted})
                  </button>
                )}
              </>
            )}
          </div>
        )}
      </div>

      <div className="v3-strip-foot-slot">
        {ready.size > 0 && (
          <footer className="v3-strip-foot">
            <span className="v3-count">{ready.size} awaiting clearance</span>
            <button type="button" className="v3-btn" onClick={onNext}>
              Next waiting <kbd>Tab</kbd>
            </button>
          </footer>
        )}
      </div>
    </section>
  )
}
