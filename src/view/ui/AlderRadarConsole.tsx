import React from 'react'
import type { Simulation } from '../../model/types'
import type { FlightTrace } from '../../model/engines/flight-trace-engine'
import type { Preferences } from '../../controller/core'
import { Scope } from '../canvas/Scope'
import { Icon } from '../components/Chrome'

export interface AlderRadarConsoleProps {
  sim: Simulation
  prefs: Preferences
  selected: string
  traces?: readonly FlightTrace[]
  onSelectFlight: (id: string) => void
  onCollapse?: () => void
}

/**
 * Bottom-right radar pane: a dedicated 15 NM TRACON scope with deterministic
 * flight-path tracing recorded from each aircraft's first contact onward.
 */
export function AlderRadarConsole(props: AlderRadarConsoleProps) {
  const { sim, prefs, selected, traces, onSelectFlight, onCollapse } = props
  const flights = sim.state.aircraft
  const selectedFlight = selected ? flights.find(a => a.id === selected) : undefined
  const selectedTrace = selected ? traces?.find(t => t.id === selected) : undefined
  const tracked = traces?.length ?? 0
  const activeTraces = traces?.filter(t => {
    const a = flights.find(q => q.id === t.id)
    return !!a && a.state !== 'HANDED_OFF'
  })

  return (
    <section className="v3-radar-pane" aria-label="Radar and flight path tracing">
      <div className="v3-radar-head">
        <Icon name="radar" size={13} />
        <strong>Radar</strong>
        <span className="v3-deck-pill quiet v3-num">15 NM</span>
        <span className="v3-count v3-num v3-radar-status">
          {tracked} {tracked === 1 ? 'track' : 'tracks'}
          {selectedFlight ? ` · ${selectedFlight.callsign}` : ''}
        </span>
        {onCollapse && (
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            style={{ width: 24, height: 24 }}
            aria-label="Hide radar panel"
            title="Collapse radar panel"
            onClick={onCollapse}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      <div className="v3-radar-scope">
        <Scope
          sim={sim}
          prefs={prefs}
          selected={selected}
          view="radar"
          onSelect={onSelectFlight}
          traces={activeTraces}
        />
      </div>

      <div className="v3-radar-foot">
        <span className="v3-radar-key"><i className="arr" />Arrival</span>
        <span className="v3-radar-key"><i className="dep" />Departure</span>
        <span className="v3-radar-key"><i className="trace" />Flight path</span>
        <span className="v3-radar-fixes v3-num">
          {selectedTrace
            ? `${selectedTrace.samples.length} fixes · ${Math.round(selectedTrace.firstContactDistance / 1852)} NM first contact`
            : 'Select a blip to trace'}
        </span>
      </div>
    </section>
  )
}
