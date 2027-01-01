import { useMemo, useState } from 'react'
import { AirlineLogo, Dialog } from './primitives'
import type { Point, SimState } from '../../model/types'
import {
  formatAircraftCode,
  formatAircraftFullName,
  matchesAircraftQuery,
} from '../../model/data/aircraft-names'
import { ADLER_CAMERA_PRESETS } from '../../model/airports/adler/visuals/fixtures'
import { getAirport } from '../../model/airports/registry'
import { formatTimetableStatus, getPhase, runwayName } from '../../controller/core'

const FIND_PAGE_SIZE = 12

interface FindResult {
  key: string
  category: 'Flight' | 'Runway' | 'View'
  callsign?: string
  title: string
  detail: string
  exact: boolean
  onPick: () => void
}

export interface AlderFindPaletteProps {
  s: SimState
  onClose: () => void
  onSelectFlight: (id: string) => void
  onLocateFlight: (id: string) => void
  onFocusArea: (center: Point, scale: number) => void
  onInspectRunway: () => void
  onOpenTimetable?: (movementId?: string) => void
}

export function AlderFindPalette(props: AlderFindPaletteProps) {
  const { s, onClose, onSelectFlight, onLocateFlight, onFocusArea, onInspectRunway, onOpenTimetable } = props
  const [query, setQuery] = useState('')
  const [limit, setLimit] = useState(FIND_PAGE_SIZE)

  const results = useMemo<FindResult[]>(() => {
    const q = query.trim().toUpperCase()
    const items: FindResult[] = []

    for (const a of s.aircraft) {
      if (a.state === 'HANDED_OFF') continue
      const matchStr = `${a.callsign} ${a.registration} ${a.stand} ${a.runway}`.toUpperCase()
      if (q && !matchStr.includes(q) && !matchesAircraftQuery(a.type, q)) continue
      const parts = [getPhase(a), formatAircraftFullName(a.type)]
      if (a.stand) parts.push(a.stand)
      const rwy = runwayName(a)
      if (rwy) parts.push(`RWY ${rwy}`)
      items.push({
        key: 'live:' + a.id,
        category: 'Flight',
        callsign: a.callsign,
        title: `${a.callsign} ${formatAircraftCode(a.type)}`,
        detail: parts.join('  '),
        exact: !!q && a.callsign.toUpperCase() === q,
        onPick: () => {
          onSelectFlight(a.id)
          onLocateFlight(a.id)
          onClose()
        },
      })
    }

    for (const m of s.timetable ?? []) {
      if (m.terminalOutcome) continue
      const isLive = !!m.aircraftId && s.aircraft.some(a => a.id === m.aircraftId && a.state !== 'HANDED_OFF')
      if (isLive) continue
      const label = m.callsign || m.flightNumber
      const matchStr = `${label} ${m.stand} ${m.runway} ${m.origin} ${m.destination}`.toUpperCase()
      if (q && !matchStr.includes(q) && !matchesAircraftQuery(m.type, q)) continue
      const route = m.kind === 'arrival' ? `${m.origin} → ${s.airport}` : `${s.airport} → ${m.destination}`
      const parts = [route, formatAircraftFullName(m.type)]
      if (m.stand) parts.push(`Stand ${m.stand}`)
      if (m.status !== 'SCHEDULED') parts.push(formatTimetableStatus(m.status))
      items.push({
        key: 'plan:' + m.movementId,
        category: 'Flight',
        callsign: label,
        title: `${label} ${formatAircraftCode(m.type)}`,
        detail: parts.join('  '),
        exact: !!q && label.toUpperCase() === q,
        onPick: () => {
          onOpenTimetable?.(m.movementId)
          onClose()
        },
      })
    }

    for (const r of s.runways) {
      const matchStr = `${r.id} ${r.reciprocal} RWY RUNWAY`.toUpperCase()
      if (q && !matchStr.includes(q)) continue
      items.push({
        key: 'rwy:' + r.id,
        category: 'Runway',
        title: `Runway ${r.id}`,
        detail: `${r.status === 'FREE' ? 'Clear' : r.status.toLowerCase().replaceAll('_', ' ').replace(/^./, ch => ch.toUpperCase())}  HW ${Math.round(r.headwind)} kt  XW ${Math.round(Math.abs(r.crosswind))} kt`,
        exact: !!q && r.id.toUpperCase() === q,
        onPick: () => {
          onInspectRunway()
          onClose()
        },
      })
    }

    for (const p of getAirport(s.airport)?.visuals.cameraPresets ?? ADLER_CAMERA_PRESETS) {
      const matchStr = `${p.id} ${p.label}`.toUpperCase()
      if (q && !matchStr.includes(q)) continue
      items.push({
        key: 'cam:' + p.id,
        category: 'View',
        title: p.label,
        detail: 'Camera view',
        exact: !!q && p.label.toUpperCase() === q,
        onPick: () => {
          onFocusArea(p.center, p.scale)
          onClose()
        },
      })
    }

    return items.sort(
      (a, b) => Number(b.exact) - Number(a.exact) || (a.category === 'Flight' ? -1 : 1) - (b.category === 'Flight' ? -1 : 1),
    )
  }, [s, query, onSelectFlight, onLocateFlight, onFocusArea, onInspectRunway, onOpenTimetable, onClose])

  const shown = results.slice(0, limit)
  const remaining = results.length - shown.length

  return (
    <Dialog title="Find" onClose={onClose} width={520}>
      <label htmlFor="alder-find-input" className="v3-sr-only">Search flights, runways or views</label>
      <input
        id="alder-find-input"
        type="search"
        className="v3-find-input"
        autoFocus
        placeholder="Search flights, runways or views"
        value={query}
        onChange={e => {
          setQuery(e.target.value)
          setLimit(FIND_PAGE_SIZE)
        }}
      />
      <div className="v3-find-list" role="listbox" aria-label="Search results">
        {shown.length === 0 ? (
          <div style={{ padding: 14, fontSize: 13, color: 'var(--ink-secondary)' }}>No matches found.</div>
        ) : (
          shown.map(item => (
            <button key={item.key} type="button" className="v3-find-item" role="option" aria-selected={false} onClick={item.onPick}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
                {item.callsign && <AirlineLogo callsign={item.callsign} size={22} />}
                <div style={{ minWidth: 0 }}>
                  <strong>{item.title}</strong>
                  <div style={{ fontSize: 12, color: 'var(--ink-secondary)' }}>{item.detail}</div>
                </div>
              </div>
              <span className="v3-row-cue" aria-hidden="true">›</span>
            </button>
          ))
        )}
      </div>
      {remaining > 0 && (
        <button
          type="button"
          className="v3-show-more"
          onClick={() => setLimit(n => n + FIND_PAGE_SIZE)}
        >
          Show more ({remaining})
        </button>
      )}
    </Dialog>
  )
}
