import React, { useMemo, useState } from 'react'
import {
  Grid,
  GridColumn,
  type GridCellProps,
  type GridPageChangeEvent,
  type GridRowClickEvent,
  type GridSortChangeEvent,
  type SortDescriptor,
} from './primitives'
import type { SimState } from '../../model/types'
import type { TimetableMovement } from '../../model/ops/timetable'
import { getAirlineLivery } from '../../model/data/airlines'
import { Icon } from '../components/Chrome'
import { AlderSelect } from './AlderSelect'
import { type DockSize } from './tokens'

type KindFilter = 'ALL' | 'arrival' | 'departure'
type WindowFilter = 'NOW' | '15' | '60' | 'ALL'
type MilestoneMode = 'STAND' | 'RUNWAY'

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
  onSelectFlight: (aircraftId: string) => void
  onLocateFlight: (aircraftId: string) => void
  onCancelMovement?: (movementId: string) => void
  dockSize?: DockSize
  setDockSize?: (sz: DockSize) => void
}

export function AlderTimetableGrid(props: AlderTimetableGridProps) {
  const { s, selectedFlightId, onSelectFlight, onLocateFlight, onCancelMovement, dockSize, setDockSize } = props
  const [kind, setKind] = useState<KindFilter>('ALL')
  const [windowMode, setWindowMode] = useState<WindowFilter>('60')
  const [milestone, setMilestone] = useState<MilestoneMode>('STAND')
  const [localTz, setLocalTz] = useState(false)
  const [query, setQuery] = useState('')
  const [showTimeline, setShowTimeline] = useState(true)
  const [selectedMovementId, setSelectedMovementId] = useState('')
  const [page, setPage] = useState({ skip: 0, take: 12 })
  const [sort, setSort] = useState<SortDescriptor[]>([{ field: 'scheduledRaw', dir: 'asc' }])

  const tzOffset = localTz ? 1 : 0
  const tzLabel = localTz ? 'UTC+1' : 'UTC'
  const rawRows = s.timetable ?? []
  const epoch = rawRows[0]?.epochStartClock ?? s.zulu - s.time
  const absNow = epoch + s.time

  // SimState mutates `s.aircraft` and `s.timetable` in place; compute fresh live set each render tick
  // so newly admitted flights immediately flip from Planned → Live without stale memo references.
  const activeIds = new Set(s.aircraft.filter(a => a.state !== 'HANDED_OFF').map(a => a.id))

  const q = query.trim().toUpperCase()
  const limitSec = windowMode === 'NOW' ? 600 : windowMode === '15' ? 900 : windowMode === '60' ? 3600 : Infinity
  const mappedRows: TimetableRow[] = rawRows
    .filter(r => {
      if (kind !== 'ALL' && r.kind !== kind) return false
      if (q) {
        const hay = `${r.flightNumber} ${r.callsign} ${r.type} ${r.origin} ${r.destination} ${r.stand} ${r.runway} ${r.reason ?? ''}`.toUpperCase()
        if (!hay.includes(q)) return false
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
      return {
        movementId: r.movementId,
        rotationId: r.rotationId,
        flight: r.callsign || r.flightNumber,
        airline: getAirlineLivery(r.callsign || r.flightNumber).name,
        movement: isArr ? 'ARR' : 'DEP',
        type: r.type,
        route: isArr ? `${r.origin} → ALD` : `ALD → ${r.destination}`,
        stand: r.stand || '—',
        runway: r.runway || '—',
        scheduled: fmtClock(sched, tzOffset),
        estimated: fmtClock(est, tzOffset),
        actual: fmtClock(act, tzOffset),
        delta: fmtDelta(sched, act ?? est),
        status: r.terminalOutcome ?? r.status,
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

  const pagedRows = useMemo(
    () => sortedRows.slice(page.skip, page.skip + page.take),
    [sortedRows, page],
  )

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

  const onPageChange = (e: GridPageChangeEvent) => {
    setPage({ skip: e.page.skip, take: e.page.take })
  }

  const onSortChange = (e: GridSortChangeEvent) => {
    setSort(e.sort.slice(0, 1))
    setPage(p => ({ ...p, skip: 0 }))
  }

  const tlStart = Math.floor((absNow - 900) / 900) * 900
  const tlSpan = 5400
  const tlTicks = [0, 0.2, 0.4, 0.6, 0.8, 1]
  const pctAt = (t: number) => Math.max(0, Math.min(100, ((t - tlStart) / tlSpan) * 100))
  const nowPct = pctAt(absNow)

  const statusTone = (status: string, live: boolean) => {
    if (status === 'CANCELLED' || status === 'DIVERTED' || status === 'GO_AROUND') return 'danger'
    if (status === 'DELAYED' || status === 'ADMITTED' || status === 'AIRBORNE') return 'warn'
    if (status === 'LANDED' || status === 'IN_BLOCK' || status === 'AIRBORNE_DEP' || live) return 'ok'
    return 'idle'
  }

  const StatusCell = (cp: GridCellProps) => {
    const item = cp.dataItem as TimetableRow
    return (
      <td>
        <span className={'v3-tt-status ' + statusTone(item.status, item.live)}>{item.status}</span>
      </td>
    )
  }

  const TimelineHeader = () => (
    <div className="v3-tt-tl-axis">
      {tlTicks.map(f => (
        <span key={f} style={{ left: `${f * 100}%` }} className="v3-num">
          {fmtClock(tlStart + f * tlSpan, tzOffset)}
        </span>
      ))}
      <span className="v3-tt-tl-now-dot" style={{ left: `${nowPct}%` }} aria-hidden="true" />
    </div>
  )

  const TimelineCell = (cp: GridCellProps) => {
    const item = cp.dataItem as TimetableRow
    const tone = statusTone(item.status, item.live)
    const x1 = pctAt(item.barStart)
    const x2 = Math.max(x1 + 2, pctAt(item.barEnd))
    const x3 = Math.max(x2, pctAt(item.turnEnd))
    return (
      <td className="v3-tt-tl-cell">
        <div className="v3-tt-tl-track">
          <span className="v3-tt-tl-now" style={{ left: `${nowPct}%` }} aria-hidden="true" />
          <span className={'v3-tt-tl-bar ' + tone} style={{ left: `${x1}%`, width: `${x2 - x1}%` }} />
          {x3 > x2 + 1 && (
            <span className="v3-tt-tl-turn" style={{ left: `${x2}%`, width: `${Math.min(100 - x2, x3 - x2)}%` }} />
          )}
          <span className={'v3-tt-tl-dot ' + tone} style={{ left: `${x1}%` }} />
          <span className={'v3-tt-tl-dot ' + tone} style={{ left: `${x2}%` }} />
        </div>
      </td>
    )
  }

  return (
    <section className="v3-dock" aria-label="Live timetable">
      <div className="v3-tt-toolbar">
        <strong className="v3-tt-title">
          Timetable <span className="v3-count">({rawRows.length})</span>
        </strong>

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
            setPage(p => ({ ...p, skip: 0 }))
          }}
        />

        <AlderSelect<KindFilter>
          size="sm"
          ariaLabel="Movement direction"
          value={kind}
          options={[
            { value: 'ALL', label: 'Dir: All' },
            { value: 'arrival', label: 'Dir: Arr' },
            { value: 'departure', label: 'Dir: Dep' },
          ]}
          onChange={next => {
            setKind(next)
            setPage(p => ({ ...p, skip: 0 }))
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
          placeholder="Search…"
          aria-label="Filter timetable"
          value={query}
          onChange={e => {
            setQuery(e.target.value)
            setPage(p => ({ ...p, skip: 0 }))
          }}
        />

        <button
          type="button"
          className="v3-btn v3-tt-compact-btn"
          title="Toggle UTC vs UTC+1"
          onClick={() => setLocalTz(v => !v)}
        >
          {tzLabel}
        </button>

        <button
          type="button"
          className="v3-btn v3-tt-compact-btn"
          aria-pressed={showTimeline}
          title="Toggle inline synchronized Gantt timeline"
          onClick={() => setShowTimeline(v => !v)}
        >
          Timeline
        </button>

        <div className="v3-toolbar-grow" />

        {setDockSize && dockSize && (
          <button
            type="button"
            className="v3-toolbar-icon-btn v3-hide-narrow"
            style={{ width: 24, height: 24 }}
            title="Hide timetable"
            aria-label="Hide timetable"
            onClick={() => setDockSize('hidden')}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      {selectedFlightHidden && (
        <div className="v3-tt-offfilter">
          Selected flight is hidden by active timetable filters.{' '}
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
            data={pagedRows}
            dataItemKey="movementId"
            select={Object.fromEntries(pagedRows.filter(r => r.selected).map(r => [r.movementId, true]))}
            selectable={{ enabled: true, mode: 'single' }}
            skip={page.skip}
            take={page.take}
            total={sortedRows.length}
            pageable={{ buttonCount: 5, pageSizes: false }}
            sortable={{ mode: 'single', allowUnsort: true }}
            sort={sort}
            onSortChange={onSortChange}
            onPageChange={onPageChange}
            onRowClick={onRowClick}
            style={{ height: '100%' }}
          >
            <GridColumn field="flight" title="Flight" width="84px" />
            <GridColumn field="airline" title="Airline" width="124px" />
            <GridColumn field="type" title="Type" width="56px" />
            <GridColumn field="route" title="Route" width="98px" />
            <GridColumn field="stand" title="Stand" width="56px" />
            <GridColumn field="runway" title="RWY" width="52px" />
            <GridColumn field="scheduled" title={`Sched (${tzLabel})`} width="92px" />
            <GridColumn field="estimated" title="Est" width="58px" />
            <GridColumn field="actual" title="Actual" width="58px" />
            <GridColumn field="delta" title="Δ" width="46px" />
            <GridColumn field="status" title="Status" width="102px" cells={{ data: StatusCell }} />
            {showTimeline && (
              <GridColumn
                field="scheduledRaw"
                title="Timeline"
                sortable={false}
                minResizableWidth={220}
                cells={{ headerCell: () => <th className="k-header v3-tt-tl-th"><TimelineHeader /></th>, data: TimelineCell }}
              />
            )}
          </Grid>
        )}
      </div>

      {chosenMovement && (
        <footer className="v3-tt-detail" aria-label="Selected movement rotation detail">
          <strong className="v3-num">{chosenMovement.callsign || chosenMovement.flightNumber}</strong>
          <span className={'v3-find-badge' + (isChosenLive ? ' live' : '')}>
            {isChosenLive ? 'LIVE' : chosenMovement.terminalOutcome ? 'CLOSED' : 'PLANNED'}
          </span>
          <span>{chosenMovement.type} · {chosenMovement.rotationId}</span>
          <span>{chosenMovement.reason || chosenMovement.terminalOutcome || chosenMovement.status}</span>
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
              Paired: {linkedPeer.callsign || linkedPeer.flightNumber} ({linkedPeer.kind === 'arrival' ? 'ARR' : 'DEP'})
            </button>
          )}
          <div className="v3-toolbar-grow" />
          {isChosenLive && chosenMovement.aircraftId ? (
            <button
              type="button"
              className="v3-btn primary"
              style={{ height: 22, fontSize: 11, padding: '0 8px' }}
              onClick={() => onLocateFlight(chosenMovement.aircraftId!)}
            >
              <Icon name="focus" size={11} /> Locate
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
              style={{ height: 22, fontSize: 11, padding: '0 8px' }}
              onClick={() => onCancelMovement(chosenMovement.movementId)}
            >
              Cancel
            </button>
          )}
        </footer>
      )}
    </section>
  )
}
