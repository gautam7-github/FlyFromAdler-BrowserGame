import React, { useMemo, useState } from 'react'
import { Button, ButtonGroup } from '@progress/kendo-react-buttons'
import { Grid, GridColumn, type GridPageChangeEvent, type GridRowClickEvent, type GridSortChangeEvent } from '@progress/kendo-react-grid'
import type { SortDescriptor } from '@progress/kendo-data-query'
import type { SimState } from '../../model/types'
import type { TimetableMovement } from '../../model/ops/timetable'
import { Icon } from '../components/Chrome'
import { V3_COLORS, type DockSize } from './tokens'

type KindFilter = 'ALL' | 'arrival' | 'departure'
type WindowFilter = 'NOW' | '15' | '60' | 'ALL'
type MilestoneMode = 'STAND' | 'RUNWAY'

interface TimetableRow {
  movementId: string
  rotationId: string
  flight: string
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
  const [showTimeline, setShowTimeline] = useState(false)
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
      return {
        movementId: r.movementId,
        rotationId: r.rotationId,
        flight: r.callsign || r.flightNumber,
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

  const tlStart = absNow - 600
  const tlSpan = 3600

  return (
    <section className="v3-dock" aria-label="Live timetable">
      <div className="v3-tt-toolbar">
        <strong className="v3-tt-title">
          Timetable <span className="v3-count">({rawRows.length})</span>
        </strong>

        <div className="v3-toolbar-divider" aria-hidden="true" />

        <ButtonGroup className="v3-seg" aria-label="Time window">
          {([['NOW', 'Now'], ['15', '15m'], ['60', '60m'], ['ALL', 'Full']] as const).map(([v, label]) => (
            <Button
              key={v}
              type="button"
              togglable
              selected={windowMode === v}
              onClick={() => {
                setWindowMode(v)
                setPage(p => ({ ...p, skip: 0 }))
              }}
            >
              {label}
            </Button>
          ))}
        </ButtonGroup>

        <ButtonGroup className="v3-seg" aria-label="Movement direction">
          {([['ALL', 'All'], ['arrival', 'Arr'], ['departure', 'Dep']] as const).map(([v, label]) => (
            <Button
              key={v}
              type="button"
              togglable
              selected={kind === v}
              onClick={() => {
                setKind(v)
                setPage(p => ({ ...p, skip: 0 }))
              }}
            >
              {label}
            </Button>
          ))}
        </ButtonGroup>

        <ButtonGroup className="v3-seg" aria-label="Milestone comparison">
          {([['STAND', 'Stand'], ['RUNWAY', 'RWY']] as const).map(([v, label]) => (
            <Button
              key={v}
              type="button"
              togglable
              selected={milestone === v}
              title={v === 'STAND' ? 'In-block / off-block times' : 'Landing / takeoff times'}
              onClick={() => setMilestone(v)}
            >
              {label}
            </Button>
          ))}
        </ButtonGroup>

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
          onClick={() => setShowTimeline(v => !v)}
        >
          {showTimeline ? 'Table' : 'Timeline'}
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

      {showTimeline ? (
        <div className="v3-tt-grid-wrap" style={{ padding: '8px 10px' }} role="region" aria-label="Forecast bank timeline">
          <svg
            viewBox={`0 0 720 ${Math.max(96, sortedRows.slice(0, 14).length * 22 + 28)}`}
            width="100%"
            role="img"
            aria-label="Timetable traffic bank timeline (read-only forecast)"
          >
            <line x1={80} y1={18} x2={700} y2={18} stroke={V3_COLORS.hairline} strokeWidth={1} />
            {[0, 0.25, 0.5, 0.75, 1].map(f => {
              const x = 80 + f * 620
              return (
                <g key={f}>
                  <line x1={x} y1={18} x2={x} y2={Math.max(96, sortedRows.slice(0, 14).length * 22 + 24)} stroke={V3_COLORS.hairline} strokeDasharray="2 3" />
                  <text x={x} y={13} textAnchor="middle" fontSize={10} fill={V3_COLORS.inkSecondary}>
                    {fmtClock(tlStart + f * tlSpan, tzOffset)}
                  </text>
                </g>
              )
            })}
            <line
              x1={80 + ((absNow - tlStart) / tlSpan) * 620}
              y1={16}
              x2={80 + ((absNow - tlStart) / tlSpan) * 620}
              y2={Math.max(96, sortedRows.slice(0, 14).length * 22 + 24)}
              stroke={V3_COLORS.restriction}
              strokeWidth={1.5}
            />
            {sortedRows.slice(0, 14).map((r, idx) => {
              const y = 32 + idx * 22
              const x = 80 + Math.max(0, Math.min(1, (r.scheduledRaw - tlStart) / tlSpan)) * 620
              const color = r.live ? V3_COLORS.verified : r.movement === 'ARR' ? V3_COLORS.action : V3_COLORS.attention
              return (
                <g
                  key={r.movementId}
                  style={{ cursor: 'pointer' }}
                  onClick={() => {
                    setSelectedMovementId(r.movementId)
                    if (r.live && r.aircraftId) onSelectFlight(r.aircraftId)
                  }}
                >
                  <text x={4} y={y + 4} fontSize={11} fontWeight={r.selected ? 700 : 500} fill={V3_COLORS.ink}>
                    {r.flight}
                  </text>
                  <circle cx={x} cy={y} r={r.selected ? 6 : 4.5} fill={r.selected ? V3_COLORS.action : color} />
                  <text x={x + 8} y={y + 3} fontSize={10} fill={V3_COLORS.inkSecondary}>
                    {r.movement} {r.stand} · {r.scheduled}
                  </text>
                </g>
              )
            })}
          </svg>
        </div>
      ) : (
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
              <GridColumn field="flight" title="Flight" width="90px" />
              <GridColumn field="movement" title="Dir" width="52px" />
              <GridColumn field="type" title="Type" width="60px" />
              <GridColumn field="route" title="Route" width="112px" />
              <GridColumn field="stand" title="Stand" width="62px" />
              <GridColumn field="runway" title="RWY" width="58px" />
              <GridColumn field="scheduled" title={`Sched (${tzLabel})`} width="102px" />
              <GridColumn field="estimated" title="Est" width="64px" />
              <GridColumn field="actual" title="Actual" width="64px" />
              <GridColumn field="delta" title="Δ" width="52px" />
              <GridColumn field="status" title="Status" />
            </Grid>
          )}
        </div>
      )}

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
