import type { DemandRack as DemandRackData } from '../../controller/demandRack'
import { getPhase, runwayName } from '../../controller/core'
import type { Aircraft } from '../../model/types'

export interface DemandRackProps {
  rack: DemandRackData
  selectedId: string
  hoveredId?: string
  onHoverFlight?: (id: string) => void
  onSelect: (id: string) => void
  onFlightContextMenu?: (id: string, x: number, y: number) => void
  onClose?: () => void
}

function statusTone(a: Aircraft, isUrgent: boolean): 'danger' | 'warn' | 'ok' | 'muted' {
  if (isUrgent || a.emergency || a.radioStage === 'READBACK_CHECK') return 'danger'
  if (a.state === 'PARKED_AT_STAND' && a.rampStage === 'READY_FOR_PUSHBACK') return 'warn'
  if (a.cleared) return 'ok'
  return 'muted'
}

function Bucket({
  title,
  items,
  urgentIds,
  selectedId,
  hoveredId = '',
  onHoverFlight,
  onSelect,
  onFlightContextMenu,
  tone,
}: {
  title: string
  items: Aircraft[]
  urgentIds: ReadonlySet<string>
  selectedId: string
  hoveredId?: string
  onHoverFlight?: (id: string) => void
  onSelect: (id: string) => void
  onFlightContextMenu?: (id: string, x: number, y: number) => void
  tone?: 'danger' | 'warn'
}) {
  return (
    <section className={'v3-demand-bucket' + (tone ? ` is-${tone}` : '')} aria-label={title}>
      <header className="v3-demand-bucket-head">
        <strong>{title}</strong>
        <span className="v3-num">{items.length}</span>
      </header>
      {items.length === 0 ? (
        <p className="v3-demand-empty">None</p>
      ) : (
        <ul className="v3-demand-list">
          {items.map(a => {
            const dotTone = statusTone(a, urgentIds.has(a.id))
            return (
              <li key={a.id}>
                <button
                  type="button"
                  className={
                    'v3-demand-row' +
                    (a.id === selectedId ? ' selected' : '') +
                    (a.id === hoveredId && a.id !== selectedId ? ' v3-is-hovered' : '')
                  }
                  aria-pressed={a.id === selectedId}
                  onClick={() => onSelect(a.id)}
                  onPointerEnter={() => onHoverFlight?.(a.id)}
                  onPointerLeave={() => onHoverFlight?.('')}
                  onContextMenu={e => {
                    if (!onFlightContextMenu) return
                    e.preventDefault()
                    onFlightContextMenu(a.id, e.clientX, e.clientY)
                  }}
                >
                  <span className={`v3-demand-dot tone-${dotTone}`} aria-hidden="true" />
                  <span className="v3-demand-cs">{a.callsign}</span>
                  <span className="v3-demand-rwy">{runwayName(a) || a.stand || 'GND'}</span>
                  <span className="v3-demand-phase">{getPhase(a)}</span>
                </button>
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}

/**
 * L1 Demand Rack reconciled by unique aircraft ID (4 tokens/row, zero bulk clear).
 * Right-click any row for the nested aircraft context menu.
 */
export function DemandRack({
  rack,
  selectedId,
  hoveredId = '',
  onHoverFlight,
  onSelect,
  onFlightContextMenu,
  onClose,
}: DemandRackProps) {
  const urgentIds = new Set(rack.urgent.map(a => a.id))
  const shownIds = new Set([
    ...rack.urgent.map(a => a.id),
    ...rack.runwayBound.map(a => a.id),
    ...rack.pushbackDemand.map(a => a.id),
  ])
  const otherActionable = rack.actionable.filter(a => !shownIds.has(a.id))

  return (
    <aside className="v3-demand-rack" aria-label="Demand rack">
      <header className="v3-demand-head">
        <div>
          <h2>Requests</h2>
          <span className="v3-num">{rack.actionableIds.length} unique actionable</span>
        </div>
        {onClose && (
          <button type="button" className="v3-btn" onClick={onClose}>
            Close
          </button>
        )}
      </header>
      <div className="v3-demand-grid">
        <Bucket
          title="Urgent"
          items={rack.urgent}
          urgentIds={urgentIds}
          selectedId={selectedId}
          hoveredId={hoveredId}
          onHoverFlight={onHoverFlight}
          onSelect={onSelect}
          onFlightContextMenu={onFlightContextMenu}
          tone="danger"
        />
        <Bucket
          title="Runway"
          items={rack.runwayBound}
          urgentIds={urgentIds}
          selectedId={selectedId}
          hoveredId={hoveredId}
          onHoverFlight={onHoverFlight}
          onSelect={onSelect}
          onFlightContextMenu={onFlightContextMenu}
        />
        <Bucket
          title="Pushback"
          items={rack.pushbackDemand}
          urgentIds={urgentIds}
          selectedId={selectedId}
          hoveredId={hoveredId}
          onHoverFlight={onHoverFlight}
          onSelect={onSelect}
          onFlightContextMenu={onFlightContextMenu}
          tone="warn"
        />
        {otherActionable.length > 0 && (
          <Bucket
            title="Other actionable"
            items={otherActionable}
            urgentIds={urgentIds}
            selectedId={selectedId}
            hoveredId={hoveredId}
            onHoverFlight={onHoverFlight}
            onSelect={onSelect}
            onFlightContextMenu={onFlightContextMenu}
          />
        )}
      </div>
    </aside>
  )
}
