import React, { useMemo, useState } from 'react'
import { Dialog } from './primitives'
import type { Point, SimState } from '../../model/types'
import { ALDER_CAMERA_PRESETS } from '../../model/airports/alder/fixtures'
import { getPhase, runwayName } from '../../controller/core'

interface FindResult {
  key: string
  kind: 'LIVE' | 'PLANNED' | 'RUNWAY' | 'PRESET'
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
}

export function AlderFindPalette(props: AlderFindPaletteProps) {
  const { s, onClose, onSelectFlight, onLocateFlight, onFocusArea, onInspectRunway } = props
  const [query, setQuery] = useState('')

  const results = useMemo<FindResult[]>(() => {
    const q = query.trim().toUpperCase()
    const items: FindResult[] = []

    for (const a of s.aircraft) {
      if (a.state === 'HANDED_OFF') continue
      const matchStr = `${a.callsign} ${a.type} ${a.registration} ${a.stand} ${a.runway}`.toUpperCase()
      if (q && !matchStr.includes(q)) continue
      items.push({
        key: 'live:' + a.id,
        kind: 'LIVE',
        title: `${a.callsign} · ${a.type}`,
        detail: `${getPhase(a)}${a.stand ? ' · ' + a.stand : ''} · RWY ${runwayName(a) || '—'}`,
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
      const matchStr = `${label} ${m.type} ${m.stand} ${m.runway} ${m.origin} ${m.destination}`.toUpperCase()
      if (q && !matchStr.includes(q)) continue
      items.push({
        key: 'plan:' + m.movementId,
        kind: 'PLANNED',
        title: `${label} · ${m.type}`,
        detail: `${m.kind === 'arrival' ? m.origin + ' → ALD' : 'ALD → ' + m.destination} · Stand ${m.stand || '—'} · ${m.status}`,
        exact: !!q && label.toUpperCase() === q,
        onPick: () => {
          onClose()
        },
      })
    }

    for (const r of s.runways) {
      const matchStr = `${r.id} ${r.reciprocal} RWY RUNWAY`.toUpperCase()
      if (q && !matchStr.includes(q)) continue
      items.push({
        key: 'rwy:' + r.id,
        kind: 'RUNWAY',
        title: `Runway ${r.id} (${r.active})`,
        detail: `Status: ${r.status} · HW ${Math.round(r.headwind)} kt · XW ${Math.round(Math.abs(r.crosswind))} kt`,
        exact: !!q && r.id.toUpperCase() === q,
        onPick: () => {
          onInspectRunway()
          onClose()
        },
      })
    }

    for (const p of ALDER_CAMERA_PRESETS) {
      const matchStr = `${p.id} ${p.label}`.toUpperCase()
      if (q && !matchStr.includes(q)) continue
      items.push({
        key: 'cam:' + p.id,
        kind: 'PRESET',
        title: p.label,
        detail: 'Camera viewpoint',
        exact: !!q && p.label.toUpperCase() === q,
        onPick: () => {
          onFocusArea(p.center, p.scale)
          onClose()
        },
      })
    }

    return items
      .sort((a, b) => Number(b.exact) - Number(a.exact) || (a.kind === 'LIVE' ? -1 : 1) - (b.kind === 'LIVE' ? -1 : 1))
      .slice(0, 30)
  }, [s, query, onSelectFlight, onLocateFlight, onFocusArea, onInspectRunway, onClose])

  return (
    <Dialog title="Find & go to (read-only)" onClose={onClose} width={520}>
      <input
        type="search"
        className="v3-find-input"
        autoFocus
        placeholder="Callsign, runway, stand, taxiway or preset…"
        aria-label="Search airport and traffic"
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      <p style={{ margin: '0 0 8px', fontSize: 12, color: 'var(--ink-secondary)' }} aria-live="polite">
        {results.length} result{results.length === 1 ? '' : 's'} — selecting never transmits a clearance.
      </p>
      <div className="v3-find-list" role="listbox" aria-label="Search results">
        {results.length === 0 ? (
          <div style={{ padding: 14, fontSize: 13, color: 'var(--ink-secondary)' }}>No matches found.</div>
        ) : (
          results.map(item => (
            <button key={item.key} type="button" className="v3-find-item" role="option" aria-selected={false} onClick={item.onPick}>
              <div>
                <strong>{item.title}</strong>
                <div style={{ fontSize: 11, color: 'var(--ink-secondary)' }}>{item.detail}</div>
              </div>
              <span className={'v3-find-badge' + (item.kind === 'LIVE' ? ' live' : '')}>{item.kind}</span>
            </button>
          ))
        )}
      </div>
    </Dialog>
  )
}
