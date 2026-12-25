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
 * Bottom-right radar pane displaying live airspace targets and recorded paths.
 */
export function AlderRadarConsole(props: AlderRadarConsoleProps) {
  const { sim, prefs, selected, traces, onSelectFlight, onCollapse } = props
  const flights = sim.state.aircraft
  const selectedTrace = selected ? traces?.find(t => t.id === selected) : undefined
  const activeTraces = traces?.filter(t => {
    const a = flights.find(q => q.id === t.id)
    return !!a && a.state !== 'HANDED_OFF'
  })

  return (
    <section className="v3-radar-pane" aria-label="Radar">
      <div className="v3-radar-head">
        <strong>Radar</strong>
        <div className="v3-toolbar-grow" />
        {onCollapse && (
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            aria-label="Hide radar panel"
            title="Hide radar panel"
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
        <span className="v3-radar-key"><i className="trace" />Path</span>
        <span className="v3-radar-fixes">
          {selectedTrace
            ? selectedTrace.firstContactDistance >= 1852
              ? `First contact ${Math.round(selectedTrace.firstContactDistance / 1852)} NM`
              : 'Ground start'
            : 'Select a target'}
        </span>
      </div>
    </section>
  )
}
