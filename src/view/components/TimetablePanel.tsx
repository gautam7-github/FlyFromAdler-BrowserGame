import React, { useMemo, useState } from 'react'
import type { SimState } from '../../model/types'
import type { TimetableMovement } from '../../model/ops/timetable'
import { Icon } from './Chrome'

type KindFilter = 'ALL' | 'arrival' | 'departure'
type WindowFilter = 'NOW' | '15' | '60' | 'ALL'
type MilestoneMode = 'STAND' | 'RUNWAY'

function fmtUtc(absSeconds: number | null, localOffsetHours: number): { text: string; dayDelta: number } {
  if (absSeconds === null || !Number.isFinite(absSeconds)) return { text: '—', dayDelta: 0 }
  const shifted = Math.floor(absSeconds + localOffsetHours * 3600)
  const dayDelta = Math.floor(shifted / 86400)
  const tod = ((shifted % 86400) + 86400) % 86400
  const hh = String(Math.floor(tod / 3600)).padStart(2, '0')
  const mm = String(Math.floor((tod % 3600) / 60)).padStart(2, '0')
  return { text: `${hh}:${mm}`, dayDelta }
}

function renderTime(absSeconds: number | null, localOffsetHours: number, className: string, emptyLabel = '—') {
  if (absSeconds === null || !Number.isFinite(absSeconds)) return <span className={className}>{emptyLabel}</span>
  const { text, dayDelta } = fmtUtc(absSeconds, localOffsetHours)
  return (
    <span className={className}>
      {text}
      {dayDelta > 0 && <em className="tt-day">+{dayDelta}D</em>}
    </span>
  )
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

export function TimetablePanel({
  s,
  selectedFlightId,
  onSelectFlight,
  onLocateFlight,
  onCancelMovement,
  onClose,
}: {
  s: SimState
  selectedFlightId: string
  onSelectFlight: (aircraftId: string) => void
  onLocateFlight: (aircraftId: string) => void
  onCancelMovement?: (movementId: string) => void
  onClose: () => void
}) {
  const [kind, setKind] = useState<KindFilter>('ALL')
  const [windowMode, setWindowMode] = useState<WindowFilter>('60')
  const [milestone, setMilestone] = useState<MilestoneMode>('STAND')
  const [localTz, setLocalTz] = useState(false)
  const [query, setQuery] = useState('')
  const [statusFilter, setStatusFilter] = useState('ALL')
  const [runwayFilter, setRunwayFilter] = useState('ALL')
  const [standFilter, setStandFilter] = useState('ALL')
  const [selectedMovementId, setSelectedMovementId] = useState('')

  const tzOffset = localTz ? 1 : 0
  const tzLabel = localTz ? 'ALT (UTC+1)' : 'UTC'
  const rows = s.timetable ?? []
  const epoch = rows[0]?.epochStartClock ?? s.zulu - s.time
  const absNow = epoch + s.time

  const activeIds = useMemo(
    () => new Set(s.aircraft.filter(a => a.state !== 'HANDED_OFF').map(a => a.id)),
    [s.aircraft],
  )
  const runways = useMemo(() => [...new Set(rows.map(r => r.runway))].sort(), [rows])
  const stands = useMemo(() => [...new Set(rows.map(r => r.stand))].sort(), [rows])
  const statuses = useMemo(() => [...new Set(rows.map(r => r.status))].sort(), [rows])

  const filtered = useMemo(() => {
    const q = query.trim().toUpperCase()
    const limitSec = windowMode === 'NOW' ? 600 : windowMode === '15' ? 900 : windowMode === '60' ? 3600 : Infinity
    return rows
      .filter(r => {
        if (kind !== 'ALL' && r.kind !== kind) return false
        if (statusFilter !== 'ALL' && r.status !== statusFilter) return false
        if (runwayFilter !== 'ALL' && r.runway !== runwayFilter && r.plannedRunway !== runwayFilter) return false
        if (standFilter !== 'ALL' && r.stand !== standFilter && r.plannedStand !== standFilter) return false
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
      .sort((a, b) => sortTimeOf(a, milestone) - sortTimeOf(b, milestone))
  }, [rows, kind, statusFilter, runwayFilter, standFilter, query, windowMode, milestone, absNow, activeIds])

  const chosenRow =
    rows.find(r => r.movementId === selectedMovementId) ??
    rows.find(r => r.aircraftId && r.aircraftId === selectedFlightId)

  const linkedPeer = chosenRow
    ? rows.find(r => r.rotationId === chosenRow.rotationId && r.movementId !== chosenRow.movementId)
    : undefined

  const isChosenLive = !!(chosenRow?.aircraftId && activeIds.has(chosenRow.aircraftId))
  const operatingDate = rows[0]?.operatingDate ?? '2026-12-22'
  const clockNow = fmtUtc(absNow, tzOffset)

  return (
    <section className="tt-drawer" aria-label="Live timetable">
      <header className="tt-head">
        <Icon name="strips" size={14} />
        <strong>Timetable</strong>
        <span className="tt-meta">
          {operatingDate} · {clockNow.text}
          {clockNow.dayDelta > 0 ? `+${clockNow.dayDelta}D` : ''} {tzLabel}
        </span>
        <div className="grow" />
        <button
          type="button"
          className="tt-btn"
          title="Toggle UTC vs Alder Local Time (UTC+1)"
          onClick={() => setLocalTz(v => !v)}
        >
          {localTz ? 'UTC+1' : 'UTC'}
        </button>
        <button type="button" className="tt-btn" aria-label="Close timetable" onClick={onClose}>
          <Icon name="close" size={12} />
        </button>
      </header>

      <div className="tt-filters">
        <div className="tt-seg" role="group" aria-label="Movement direction">
          {([['ALL', 'All'], ['arrival', 'Arr'], ['departure', 'Dep']] as const).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={kind === v} onClick={() => setKind(v)}>
              {label}
            </button>
          ))}
        </div>

        <div className="tt-seg" role="group" aria-label="Time window">
          {([['NOW', 'Now'], ['15', 'Next 15'], ['60', 'Next 60'], ['ALL', 'Full']] as const).map(([v, label]) => (
            <button key={v} type="button" aria-pressed={windowMode === v} onClick={() => setWindowMode(v)}>
              {label}
            </button>
          ))}
        </div>

        <div className="tt-seg" role="group" aria-label="Milestone comparison event">
          {([['STAND', 'Stand times'], ['RUNWAY', 'Runway times']] as const).map(([v, label]) => (
            <button
              key={v}
              type="button"
              aria-pressed={milestone === v}
              title={v === 'STAND' ? 'Compare scheduled, estimated and actual in-block / off-block times' : 'Compare landing / takeoff estimates and actuals'}
              onClick={() => setMilestone(v)}
            >
              {label}
            </button>
          ))}
        </div>

        <input
          type="search"
          className="tt-search"
          placeholder="Search flight, type, stand…"
          aria-label="Search timetable"
          value={query}
          onChange={e => setQuery(e.target.value)}
        />

        <select className="tt-select" aria-label="Filter status" value={statusFilter} onChange={e => setStatusFilter(e.target.value)}>
          <option value="ALL">Status: All</option>
          {statuses.map(st => <option key={st} value={st}>{st}</option>)}
        </select>

        <select className="tt-select" aria-label="Filter runway" value={runwayFilter} onChange={e => setRunwayFilter(e.target.value)}>
          <option value="ALL">RWY: All</option>
          {runways.map(rwy => <option key={rwy} value={rwy}>{rwy}</option>)}
        </select>

        <select className="tt-select" aria-label="Filter stand" value={standFilter} onChange={e => setStandFilter(e.target.value)}>
          <option value="ALL">Stand: All</option>
          {stands.map(st => <option key={st} value={st}>{st}</option>)}
        </select>
      </div>

      <div className="tt-scroll">
        {!filtered.length ? (
          <div className="tt-empty">
            {rows.length === 0 ? 'No timetable movements seeded for this session.' : 'No movements match the current filters.'}
          </div>
        ) : (
          <table className="tt-table">
            <thead>
              <tr>
                <th title="Flight number & operational callsign">Flight</th>
                <th>Dir</th>
                <th title="Origin → Destination">Route</th>
                <th>Type</th>
                <th title="Planned vs current/used stand">Stand</th>
                <th title="Planned vs current/used runway">RWY</th>
                <th title={milestone === 'STAND' ? 'Scheduled in-block / off-block (immutable)' : 'No separate runway slot scheduled'}>Plan</th>
                <th title={milestone === 'STAND' ? 'Current estimated in-block / off-block' : 'Current estimated landing / takeoff'}>Est</th>
                <th title={milestone === 'STAND' ? 'Actual recorded in-block / off-block' : 'Actual recorded touchdown / takeoff'}>Actual</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map(r => {
                const isLive = !!(r.aircraftId && activeIds.has(r.aircraftId))
                const isSel = chosenRow?.movementId === r.movementId || (isLive && r.aircraftId === selectedFlightId)
                const isAlert = r.status === 'DIVERTED' || r.status === 'CANCELLED'
                const isDelayed = r.status === 'DELAYED' || r.status === 'GO_AROUND'
                const planSec = milestone === 'STAND' ? (r.kind === 'arrival' ? r.scheduledInBlockAt : r.scheduledOffBlockAt) : null
                const estSec = milestone === 'STAND'
                  ? (r.kind === 'arrival' ? r.estimatedInBlockAt : r.estimatedOffBlockAt)
                  : (r.kind === 'arrival' ? r.estimatedLandingAt : r.estimatedTakeoffAt)
                const actSec = milestone === 'STAND'
                  ? (r.kind === 'arrival' ? r.actualInBlockAt : r.actualOffBlockAt)
                  : (r.kind === 'arrival' ? r.actualLandingAt : r.actualTakeoffAt)

                const rowClass = [
                  isSel ? 'tt-selected' : '',
                  isAlert ? 'tt-alert' : isDelayed ? 'tt-delayed' : !isLive && r.status === 'SCHEDULED' ? 'tt-muted' : '',
                ].filter(Boolean).join(' ')

                return (
                  <tr
                    key={r.movementId}
                    className={rowClass}
                    tabIndex={0}
                    onClick={() => {
                      setSelectedMovementId(r.movementId)
                      if (isLive && r.aircraftId) onSelectFlight(r.aircraftId)
                    }}
                    onKeyDown={e => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault()
                        setSelectedMovementId(r.movementId)
                        if (isLive && r.aircraftId) onSelectFlight(r.aircraftId)
                      }
                    }}
                  >
                    <td>
                      <span className="tt-flight-cell">
                        <strong>{r.flightNumber}</strong>
                        {r.callsign !== r.flightNumber && <span className="tt-meta">({r.callsign})</span>}
                        <span className="tt-wake" title={'Wake ' + r.wake}>{r.wake}</span>
                      </span>
                    </td>
                    <td>{r.kind === 'arrival' ? 'ARR' : 'DEP'}</td>
                    <td>{r.origin} → {r.destination}</td>
                    <td>{r.type}</td>
                    <td className={r.changedStand ? 'tt-changed' : ''}>
                      {r.changedStand && <del>{r.plannedStand}</del>}
                      {r.stand}
                    </td>
                    <td className={r.changedRunway ? 'tt-changed' : ''}>
                      {r.changedRunway && <del>{r.plannedRunway}</del>}
                      {r.runway}
                    </td>
                    <td>{renderTime(planSec, tzOffset, 'tt-time-plan')}</td>
                    <td>{renderTime(estSec, tzOffset, 'tt-time-est', 'Not est.')}</td>
                    <td>{renderTime(actSec, tzOffset, 'tt-time-act')}</td>
                    <td>
                      <span className={'tt-status ' + r.status.toLowerCase()}>{r.status.replace('_', ' ')}</span>
                      {r.reason && <span className="tt-reason">{r.reason}</span>}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        )}
      </div>

      {chosenRow && (
        <footer className="tt-detail">
          <div className="tt-detail-info">
            <strong>
              {chosenRow.movementId} · {chosenRow.flightNumber} ({chosenRow.rotationId})
            </strong>
            <span>
              Plan {chosenRow.plannedRunway}/{chosenRow.plannedStand} · Current {chosenRow.runway}/{chosenRow.stand}
            </span>
            {linkedPeer && (
              <span>
                Linked {linkedPeer.kind === 'arrival' ? 'inbound' : 'outbound'}: <b>{linkedPeer.flightNumber}</b> ({linkedPeer.status.replace('_', ' ')}
                {linkedPeer.reason ? ' · ' + linkedPeer.reason : ''})
              </span>
            )}
            {!isChosenLive && !chosenRow.terminalOutcome && (
              <span className="tt-meta">Scheduled only — not yet admitted to local airspace</span>
            )}
          </div>
          <div className="tt-detail-actions">
            {isChosenLive && chosenRow.aircraftId && (
              <button type="button" className="tt-btn primary" onClick={() => onLocateFlight(chosenRow.aircraftId!)}>
                Locate
              </button>
            )}
            {!chosenRow.admitted && !chosenRow.terminalOutcome && onCancelMovement && (
              <button type="button" className="tt-btn danger" onClick={() => onCancelMovement(chosenRow.movementId)}>
                Cancel plan
              </button>
            )}
          </div>
        </footer>
      )}
    </section>
  )
}
