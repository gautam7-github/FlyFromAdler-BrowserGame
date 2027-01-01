import { useEffect, useMemo, useState } from 'react'
import {
  AirlineLogo,
  Grid,
  GridColumn,
  type GridCellProps,
  type GridRowClickEvent,
  type GridSortChangeEvent,
  type SortDescriptor,
} from './primitives'
import type { SimState } from '../../model/types'
import {
  formatAircraftCode,
  formatAircraftFullName,
  matchesAircraftQuery,
} from '../../model/data/aircraft-names'
import type { TimetableMovement } from '../../model/ops/timetable'
import { formatTimetableStatus } from '../../controller/core'
import { Icon } from '../components/Chrome'
import { getAirport } from '../../model/airports/registry'
import { AlderSelect } from './AlderSelect'

type KindFilter = 'ALL' | 'arrival' | 'departure'
type WindowFilter = 'NOW' | '15' | '60' | 'ALL'
type MilestoneMode = 'STAND' | 'RUNWAY'

const TIMETABLE_PAGE_SIZE = 12

interface TimetableRow {
  movementId: string
  rotationId: string
  flight: string
  airline: string
  movement: string
  type: string
  route: string
  stand: string
  runway: string
  scheduled: string
  estimated: string
  actual: string
  delta: string
  statusRaw: string
  status: string
  reason: string
  scheduledRaw: number
  barStart: number
  barEnd: number
  turnEnd: number
  aircraftId: string
  live: boolean
  selected: boolean
}

function fmtClock(absSeconds: number | null, localOffsetHours: number): string {
  if (absSeconds === null || !Number.isFinite(absSeconds)) return '—'
  const shifted = Math.floor(absSeconds + localOffsetHours * 3600)
  const dayDelta = Math.floor(shifted / 86400)
  const tod = ((shifted % 86400) + 86400) % 86400
  const hh = String(Math.floor(tod / 3600)).padStart(2, '0')
  const mm = String(Math.floor((tod % 3600) / 60)).padStart(2, '0')
  return `${hh}:${mm}${dayDelta > 0 ? `+${dayDelta}D` : ''}`
}

function fmtDelta(sched: number | null, estOrAct: number | null): string {
  if (sched === null || estOrAct === null || !Number.isFinite(sched) || !Number.isFinite(estOrAct)) return '—'
  const min = Math.round((estOrAct - sched) / 60)
  if (min === 0) return '0m'
  return `${min > 0 ? '+' : ''}${min}m`
}

function sortTimeOf(row: TimetableMovement, milestone: MilestoneMode): number {
  if (row.kind === 'arrival') {
    return (
      (milestone === 'RUNWAY' ? row.estimatedLandingAt : row.scheduledInBlockAt ?? row.estimatedInBlockAt) ??
      row.scheduledInBlockAt ??
      row.epochStartClock + (row.admitAt ?? 0)
    )
  }
  return (
    (milestone === 'RUNWAY' ? row.estimatedTakeoffAt : row.scheduledOffBlockAt ?? row.estimatedOffBlockAt) ??
    row.scheduledOffBlockAt ??
    row.epochStartClock
  )
}

export interface AlderTimetableGridProps {
  s: SimState
  selectedFlightId: string
  focusMovementId?: string
  focusNonce?: number
  onSelectFlight: (aircraftId: string) => void
  onLocateFlight: (aircraftId: string) => void
  onCancelMovement?: (movementId: string) => void
}

export function AlderTimetableGrid(props: AlderTimetableGridProps) {
  const { s, selectedFlightId, focusMovementId, focusNonce = 0, onSelectFlight, onLocateFlight, onCancelMovement } = props
  const [kind, setKind] = useState<KindFilter>('ALL')
  const [windowMode, setWindowMode] = useState<WindowFilter>('60')
  const [milestone, setMilestone] = useState<MilestoneMode>('STAND')
  const [localTz, setLocalTz] = useState(false)
  const [query, setQuery] = useState('')
  const [showTimeline, setShowTimeline] = useState(true)
  const [selectedMovementId, setSelectedMovementId] = useState('')
  const [visibleCount, setVisibleCount] = useState(TIMETABLE_PAGE_SIZE)
  const [sort, setSort] = useState<SortDescriptor[]>([{ field: 'scheduledRaw', dir: 'asc' }])

  // Finder jump: widen filters and pagination automatically so target movement is always visible.
  useEffect(() => {
    if (!focusMovementId) return
    setSelectedMovementId(focusMovementId)
    setKind('ALL')
    setWindowMode('ALL')
    setQuery('')
    setVisibleCount(prev => Math.max(prev, (s.timetable ?? []).length))
  }, [focusMovementId, focusNonce])

  const metaOffset = (getAirport(s.airport).meta as { localUtcOffsetH?: number }).localUtcOffsetH ?? 0
  const tzOffset = localTz ? metaOffset : 0
  const tzLabel = localTz
    ? metaOffset === 0
      ? 'UTC'
      : `UTC${metaOffset > 0 ? `+${metaOffset}` : metaOffset}`
    : 'UTC'
  const rawRows = s.timetable ?? []
  const epoch = rawRows[0]?.epochStartClock ?? s.zulu - s.time
  const absNow = epoch + s.time

  const activeIds = new Set(s.aircraft.filter(a => a.state !== 'HANDED_OFF').map(a => a.id))

  const q = query.trim().toUpperCase()
  const limitSec = windowMode === 'NOW' ? 600 : windowMode === '15' ? 900 : windowMode === '60' ? 3600 : Infinity
  const mappedRows: TimetableRow[] = rawRows
    .filter(r => {
      if (kind !== 'ALL' && r.kind !== kind) return false
      if (q) {
        const hay = `${r.flightNumber} ${r.callsign} ${r.origin} ${r.destination} ${r.stand} ${r.runway} ${r.reason ?? ''}`.toUpperCase()
        if (!hay.includes(q) && !matchesAircraftQuery(r.type, q)) return false
      }
      if (windowMode !== 'ALL') {
        const ref = sortTimeOf(r, milestone)
        const unresolved = !r.terminalOutcome && r.actualTakeoffAt === null && r.actualInBlockAt === null
        const overdue = ref < absNow && unresolved
        if (windowMode === 'NOW') {
          if (!overdue && ref > absNow + limitSec && !(r.aircraftId && activeIds.has(r.aircraftId))) return false
        } else if (!overdue && ref > absNow + limitSec) {
          return false
        }
      }
      return true
    })
    .map(r => {
      const isArr = r.kind === 'arrival'
      const sched = isArr ? r.scheduledInBlockAt : r.scheduledOffBlockAt
      const est = isArr
        ? milestone === 'RUNWAY'
          ? r.estimatedLandingAt
          : r.estimatedInBlockAt
        : milestone === 'RUNWAY'
          ? r.estimatedTakeoffAt
          : r.estimatedOffBlockAt
      const act = isArr
        ? milestone === 'RUNWAY'
          ? r.actualLandingAt
          : r.actualInBlockAt
        : milestone === 'RUNWAY'
          ? r.actualTakeoffAt
          : r.actualOffBlockAt
      const live = !!(r.aircraftId && activeIds.has(r.aircraftId))
      const rawStart = (isArr ? r.estimatedLandingAt ?? r.scheduledInBlockAt : r.estimatedOffBlockAt ?? r.scheduledOffBlockAt) ?? sortTimeOf(r, milestone)
      const dur = isArr ? 600 : 480
      const barStart = rawStart - dur * 0.5
      const barEnd = rawStart + dur * 0.5
      const peer = isArr ? rawRows.find(p => p.rotationId === r.rotationId && p.movementId !== r.movementId) : undefined
      const turnEnd = peer?.estimatedOffBlockAt ?? peer?.scheduledOffBlockAt ?? barEnd
      const rawStatus = r.terminalOutcome ?? r.status
      return {
        movementId: r.movementId,
        rotationId: r.rotationId,
        flight: r.callsign || r.flightNumber,
        airline: r.callsign || r.flightNumber,
        movement: isArr ? 'ARR' : 'DEP',
        type: formatAircraftCode(r.type),
        route: isArr ? `${r.origin} → ${s.airport}` : `${s.airport} → ${r.destination}`,
        stand: r.stand ? (live ? r.stand : `${r.stand} (planned)`) : '—',
        runway: r.runway || '—',
        scheduled: fmtClock(sched, tzOffset),
        estimated: fmtClock(est, tzOffset),
        actual: fmtClock(act, tzOffset),
        delta: fmtDelta(sched, act ?? est),
        statusRaw: rawStatus,
        status: formatTimetableStatus(rawStatus),
        reason: r.reason ?? '',
        scheduledRaw: sortTimeOf(r, milestone),
        barStart,
        barEnd,
        turnEnd,
        aircraftId: r.aircraftId ?? '',
        live,
        selected: r.movementId === selectedMovementId || (!!selectedFlightId && r.aircraftId === selectedFlightId),
      }
    })

  const sortedRows = (() => {
    const active = sort[0]
    if (!active || !active.dir) return mappedRows
    const dir = active.dir === 'desc' ? -1 : 1
    const field = active.field as keyof TimetableRow
    return mappedRows.slice().sort((a, b) => {
      const av = a[field]
      const bv = b[field]
      if (typeof av === 'number' && typeof bv === 'number') return (av - bv) * dir
      return String(av).localeCompare(String(bv)) * dir
    })
  })()

  const visibleRows = useMemo(
    () => sortedRows.slice(0, visibleCount),
    [sortedRows, visibleCount],
  )
  const remaining = Math.max(0, sortedRows.length - visibleRows.length)

  const selectedFlightHidden =
    !!selectedFlightId &&
    rawRows.some(r => r.aircraftId === selectedFlightId) &&
    !mappedRows.some(r => r.aircraftId === selectedFlightId)

  const chosenMovement =
    (selectedFlightId ? rawRows.find(r => r.aircraftId && r.aircraftId === selectedFlightId) : undefined) ??
    rawRows.find(r => r.movementId === selectedMovementId)

  const linkedPeer = chosenMovement
    ? rawRows.find(r => r.rotationId === chosenMovement.rotationId && r.movementId !== chosenMovement.movementId)
    : undefined

  const isChosenLive = !!(chosenMovement?.aircraftId && activeIds.has(chosenMovement.aircraftId))

  const onRowClick = (e: GridRowClickEvent) => {
    const item = e.dataItem as TimetableRow
    setSelectedMovementId(item.movementId)
    if (item.live && item.aircraftId) {
      onSelectFlight(item.aircraftId)
    }
  }

  const onSortChange = (e: GridSortChangeEvent) => {
    setSort(e.sort.slice(0, 1))
    setVisibleCount(TIMETABLE_PAGE_SIZE)
  }

  const tlStart = Math.floor((absNow - 900) / 900) * 900
  const tlSpan = 5400
  const tlTicks = [0, 0.5, 1]
  const pctAt = (t: number) => Math.max(0, Math.min(100, ((t - tlStart) / tlSpan) * 100))
  const nowPct = pctAt(absNow)

  const statusTone = (statusRaw: string, live: boolean) => {
    if (statusRaw === 'CANCELLED' || statusRaw === 'DIVERTED' || statusRaw === 'GO_AROUND' || statusRaw === 'COLLISION') return 'danger'
    if (statusRaw === 'DELAYED' || statusRaw === 'ADMITTED' || statusRaw === 'AIRBORNE') return 'warn'
    if (statusRaw === 'LANDED' || statusRaw === 'IN_BLOCK' || statusRaw === 'AIRBORNE_DEP' || live) return 'ok'
    return 'idle'
  }

  const AirlineCell = (cp: GridCellProps) => {
    const item = cp.dataItem as TimetableRow
    return (
      <td style={{ width: 30, minWidth: 30, textAlign: 'center', padding: '0 4px' }}>
        <AirlineLogo callsign={item.flight} size={18} />
      </td>
    )
  }

  const StatusCell = (cp: GridCellProps) => {
    const item = cp.dataItem as TimetableRow
    const raw = item.statusRaw
    const tone = statusTone(raw, item.live)
    // Drop default SCHEDULED/PLANNED pill styling; emphasize exceptions and active states cleanly.
    if ((raw === 'SCHEDULED' || raw === 'PLANNED') && !item.live) {
      return <td className="v3-tt-status-plain">{item.status}</td>
    }
    return (
      <td>
        <span className={'v3-tt-status ' + tone}>{item.status}</span>
      </td>
    )
  }

  const TimelineHeader = () => (
    <div className="v3-tt-tl-axis">
      {tlTicks.map(f => (
        <span key={f} style={{ left: `${f * 100}%` }}>
          {fmtClock(tlStart + f * tlSpan, tzOffset)}
        </span>
      ))}
      <span className="v3-tt-tl-now-dot" style={{ left: `${nowPct}%`, borderRadius: 0 }} aria-hidden="true" />
    </div>
  )

  const TimelineCell = (cp: GridCellProps) => {
    const item = cp.dataItem as TimetableRow
    const tone = statusTone(item.statusRaw, item.live)
    const x1 = pctAt(item.barStart)
    const x2 = Math.max(x1 + 2, pctAt(item.barEnd))
    const x3 = Math.max(x2, pctAt(item.turnEnd))
    return (
      <td className="v3-tt-tl-cell">
        <div className="v3-tt-tl-track">
          <span className="v3-tt-tl-now" style={{ left: `${nowPct}%` }} aria-hidden="true" />
          <span className={'v3-tt-tl-bar ' + tone} style={{ left: `${x1}%`, width: `${x2 - x1}%`, borderRadius: 0 }} />
          {x3 > x2 + 1 && (
            <span
              className="v3-tt-tl-turn"
              style={{ left: `${x2}%`, width: `${Math.min(100 - x2, x3 - x2)}%`, borderRadius: 0 }}
            />
          )}
          <span className={'v3-tt-tl-dot ' + tone} style={{ left: `${x1}%`, borderRadius: 0 }} />
          <span className={'v3-tt-tl-dot ' + tone} style={{ left: `${x2}%`, borderRadius: 0 }} />
        </div>
      </td>
    )
  }

  const showMoreFooter =
    remaining > 0 ? (
      <button
        type="button"
        className="v3-show-more"
        onClick={() => setVisibleCount(n => n + TIMETABLE_PAGE_SIZE)}
      >
        Show more ({remaining})
      </button>
    ) : undefined

  return (
    <section className="v3-timetable-panel" aria-label="Live timetable">
      <div className="v3-tt-toolbar">
        <strong className="v3-tt-title">Timetable</strong>
        {rawRows.length > 0 && (() => {
          const arrTotal = rawRows.filter(r => r.kind === 'arrival').length
          const depTotal = rawRows.length - arrTotal
          const arrDone = rawRows.filter(r => r.kind === 'arrival' && (r.actualLandingAt != null || r.actualInBlockAt != null)).length
          const depDone = rawRows.filter(r => r.kind === 'departure' && (r.actualTakeoffAt != null || r.actualOffBlockAt != null)).length
          const delayed = mappedRows.filter(r => r.delta.startsWith('+')).length
          return (
            <span className="v3-pane-pill v3-num" aria-label="Timetable progress">
              {arrDone}/{arrTotal} ARR {depDone}/{depTotal} DEP{delayed > 0 ? ` ${delayed} del` : ''}
            </span>
          )
        })()}

        <div className="v3-toolbar-divider" aria-hidden="true" />

        <AlderSelect<WindowFilter>
          size="sm"
          ariaLabel="Time window"
          value={windowMode}
          options={[
            { value: 'NOW', label: 'Window: Now' },
            { value: '15', label: 'Window: 15m' },
            { value: '60', label: 'Window: 60m' },
            { value: 'ALL', label: 'Window: Full' },
          ]}
          onChange={next => {
            setWindowMode(next)
            setVisibleCount(TIMETABLE_PAGE_SIZE)
          }}
        />

        <AlderSelect<KindFilter>
          size="sm"
          ariaLabel="Movement direction"
          value={kind}
          options={[
            { value: 'ALL', label: 'All moves' },
            { value: 'arrival', label: 'Arrivals' },
            { value: 'departure', label: 'Departures' },
          ]}
          onChange={next => {
            setKind(next)
            setVisibleCount(TIMETABLE_PAGE_SIZE)
          }}
        />

        <AlderSelect<MilestoneMode>
          size="sm"
          ariaLabel="Milestone comparison"
          value={milestone}
          options={[
            { value: 'STAND', label: 'Times: Stand' },
            { value: 'RUNWAY', label: 'Times: RWY' },
          ]}
          onChange={setMilestone}
        />

        <input
          type="search"
          className="v3-tt-search"
          placeholder="Filter timetable"
          aria-label="Filter timetable"
          value={query}
          onChange={e => {
            setQuery(e.target.value)
            setVisibleCount(TIMETABLE_PAGE_SIZE)
          }}
        />

        <button
          type="button"
          className="v3-btn v3-tt-compact-btn"
          title={`Switch between UTC and UTC${metaOffset >= 0 ? `+${metaOffset}` : metaOffset}`}
          onClick={() => setLocalTz(v => !v)}
        >
          {localTz ? 'Show UTC' : `Show UTC${metaOffset >= 0 ? `+${metaOffset}` : metaOffset}`}
        </button>

        <button
          type="button"
          className="v3-btn v3-tt-compact-btn"
          aria-pressed={showTimeline}
          title="Show or hide timeline bars"
          onClick={() => setShowTimeline(v => !v)}
        >
          {showTimeline ? 'Hide timeline' : 'Show timeline'}
        </button>
      </div>

      {selectedFlightHidden && (
        <div className="v3-tt-offfilter">
          Selected flight is hidden by filters.{' '}
          <button
            type="button"
            className="v3-radio-speaker"
            onClick={() => {
              setKind('ALL')
              setWindowMode('ALL')
              setQuery('')
            }}
          >
            Clear filters
          </button>
        </div>
      )}

      <div className="v3-tt-grid-wrap">
        {rawRows.length === 0 ? (
          <div className="v3-strip-empty">No upcoming movements in schedule.</div>
        ) : (
          <Grid
            data={visibleRows}
            dataItemKey="movementId"
            select={Object.fromEntries(visibleRows.filter(r => r.selected).map(r => [r.movementId, true]))}
            selectable={{ enabled: true, mode: 'single' }}
            sortable={{ mode: 'single', allowUnsort: true }}
            sort={sort}
            onSortChange={onSortChange}
            onRowClick={onRowClick}
            footer={showMoreFooter}
            style={{ height: '100%' }}
          >
            <GridColumn field="airline" title="" width="30px" sortable={false} cells={{ data: AirlineCell }} />
            <GridColumn field="flight" title="Flight" width="68px" />
            <GridColumn field="type" title="Type" width="40px" />
            <GridColumn field="route" title="Route" width="96px" />
            <GridColumn field="stand" title="Stand" width="40px" />
            <GridColumn field="runway" title="RWY" width="38px" />
            <GridColumn field="scheduled" title={`Sched (${tzLabel})`} width="52px" />
            <GridColumn field="estimated" title="Est" width="46px" />
            <GridColumn field="actual" title="Actual" width="46px" />
            <GridColumn field="delta" title="Δ" width="36px" />
            <GridColumn field="status" title="Status" width="72px" cells={{ data: StatusCell }} />
            {showTimeline && (
              <GridColumn
                field="scheduledRaw"
                title="Timeline"
                sortable={false}
                minResizableWidth={140}
                cells={{ headerCell: () => <th className="k-header v3-tt-tl-th"><TimelineHeader /></th>, data: TimelineCell }}
              />
            )}
          </Grid>
        )}
      </div>

      {chosenMovement && (
        <footer className="v3-tt-detail" aria-label="Selected movement detail">
          <strong className="v3-num">{chosenMovement.callsign || chosenMovement.flightNumber}</strong>
          <span title={formatAircraftFullName(chosenMovement.type)}>
            {formatAircraftCode(chosenMovement.type)}
          </span>
          <span>{chosenMovement.rotationId}</span>
          <span>{chosenMovement.reason || formatTimetableStatus(chosenMovement.terminalOutcome || chosenMovement.status)}</span>
          {linkedPeer && (
            <button
              type="button"
              className="v3-radio-speaker"
              onClick={() => {
                setSelectedMovementId(linkedPeer.movementId)
                if (linkedPeer.aircraftId && activeIds.has(linkedPeer.aircraftId)) {
                  onSelectFlight(linkedPeer.aircraftId)
                }
              }}
            >
              Open paired {linkedPeer.callsign || linkedPeer.flightNumber}
            </button>
          )}
          <div className="v3-toolbar-grow" />
          {isChosenLive && chosenMovement.aircraftId ? (
            <button
              type="button"
              className="v3-btn"
              onClick={() => onLocateFlight(chosenMovement.aircraftId!)}
            >
              <Icon name="focus" size={11} /> Locate on field
            </button>
          ) : (
            <span className="v3-count">
              {chosenMovement.terminalOutcome ? 'Closed' : 'Awaiting admission'}
            </span>
          )}
          {onCancelMovement && !isChosenLive && !chosenMovement.terminalOutcome && (
            <button
              type="button"
              className="v3-btn caution"
              onClick={() => onCancelMovement(chosenMovement.movementId)}
            >
              Cancel flight
            </button>
          )}
        </footer>
      )}
    </section>
  )
}
