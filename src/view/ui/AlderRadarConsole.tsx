import type { Simulation } from '../../model/types'
import type { FlightTrace } from '../../model/engines/flight-trace-engine'
import type { Preferences } from '../../controller/core'
import { NM } from '../../model/flight/physics'
import { Scope } from '../canvas/Scope'
import { Icon } from '../components/Chrome'

export interface AlderRadarConsoleProps {
  sim: Simulation
  prefs: Preferences
  selected: string
  hoveredId?: string
  onHoverFlight?: (id: string) => void
  traces?: readonly FlightTrace[]
  onSelectFlight: (id: string) => void
  onCollapse?: () => void
}

/**
 * Bottom-left radar pane displaying live airspace targets and recorded paths.
 */
export function AlderRadarConsole(props: AlderRadarConsoleProps) {
  const { sim, prefs, selected, hoveredId, onHoverFlight, traces, onSelectFlight, onCollapse } = props
  const flights = sim.state.aircraft
  const selectedTrace = selected ? traces?.find(t => t.id === selected) : undefined
  const activeTraces = traces?.filter(t => {
    const a = flights.find(q => q.id === t.id)
    return !!a && a.state !== 'HANDED_OFF'
  })

  const activeRunways = sim.state.runways.filter(r => r.active !== 'CLOSED').map(r => r.id).join('/') || 'CLSD'

  return (
    <section className="v3-radar-pane" aria-label="Radar">
      <div className="v3-radar-head">
        <strong>Radar</strong>
        <span className="v3-pane-pill v3-num" aria-label={`Active plotter runways ${activeRunways}`}>
          {activeRunways}
        </span>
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
          hoveredId={hoveredId}
          onHoverFlight={onHoverFlight}
          view="radar"
          onSelect={onSelectFlight}
          traces={activeTraces}
        />
      </div>

      <div className="v3-radar-foot">
        <span className="v3-radar-key"><i className="arr" />Arrival</span>
        <span className="v3-radar-key"><i className="dep" />Departure</span>
        <span className="v3-radar-key"><i className="clr" />Cleared</span>
        <span className="v3-radar-key"><i className="trace" />Path</span>
        <span className="v3-radar-fixes">
          {selectedTrace
            ? selectedTrace.firstContactDistance >= NM
              ? `First ${Math.round(selectedTrace.firstContactDistance / NM)} NM`
              : 'Ground'
            : 'Plotter'}
        </span>
      </div>
    </section>
  )
}
