import type { UrgentItem, UrgentProjection } from '../../controller/urgentProjection'
import { Icon, type IconName } from '../components/Chrome'
import { useListMotion } from './useListMotion'

export interface UrgentAlertLaneProps {
  projection: UrgentProjection
  onLocate: (flightId: string) => void
  onSelect: (flightId: string) => void
  onAcknowledge: (item: UrgentItem) => void
  onSurfaceClear?: (vehicleId: string) => void
}

function iconForItem(item: UrgentItem): IconName {
  switch (item.kind) {
    case 'EMERGENCY':
      return 'emergency'
    case 'TCAS':
      return 'alertTri'
    case 'READBACK':
      return 'mic'
    case 'FUEL':
      return 'fuel'
    case 'INCIDENT':
      return 'alertTri'
    case 'CROSSING':
      return item.severity === 'critical' ? 'arff' : 'opsVan'
    case 'RWY_CLOSED':
      return 'closedRwy'
    case 'ALERT':
    default:
      return 'alertTri'
  }
}

function shapeGlyph(item: UrgentItem): string {
  if (item.kind === 'INCIDENT') return '◆'
  if (item.kind === 'CROSSING') return item.severity === 'critical' ? '◆' : '●'
  return item.severity === 'critical' ? '▲' : '●'
}

/**
 * Global Tier 0 urgent alert lane.
 * Mounted outside strip/search/parked filters and collapsed panes so critical states
 * are never suppressed. Acknowledge is UI-only and never mutates SimState or score.
 */
export function UrgentAlertLane({
  projection,
  onLocate,
  onSelect,
  onAcknowledge,
  onSurfaceClear,
}: UrgentAlertLaneProps) {
  const listMotionRef = useListMotion<HTMLDivElement>()
  if (projection.activeCount === 0) return null

  return (
    <section
      className="v3-urgent-lane"
      aria-label="Urgent alerts"
      data-active={projection.activeCount}
      data-new={projection.newCount}
    >
      <div className="v3-urgent-head">
        <span className="v3-urgent-title">
          <Icon name="alertTri" size={13} /> Urgent alerts
        </span>
        <span className="v3-urgent-counts v3-num">
          ACTIVE {projection.activeCount} · NEW {projection.newCount}
        </span>
      </div>
      <div ref={listMotionRef} className="v3-urgent-list" role="list">
        {projection.items.map(item => (
          <div
            key={item.id}
            role="listitem"
            className={
              'v3-urgent-item ' +
              (item.severity === 'critical' ? 'is-critical' : 'is-warning') +
              (item.acked ? ' is-acked' : '')
            }
          >
            <span
              className="v3-urgent-glyph"
              aria-hidden="true"
              title={item.severity === 'critical' ? 'Critical' : 'Warning'}
            >
              {shapeGlyph(item)}
              <Icon name={iconForItem(item)} size={13} />
            </span>
            <button
              type="button"
              className="v3-urgent-copy"
              disabled={!item.flightId}
              onClick={() => item.flightId && onSelect(item.flightId)}
            >
              <strong>{item.title}</strong>
              <span>
                {item.detail}
                {item.countdownS !== undefined && (
                  <>
                    {' '}
                    <strong>{item.countdownS}s</strong>
                  </>
                )}
              </span>
            </button>
            <div className="v3-urgent-actions">
              {item.vehicleId && onSurfaceClear && (
                <button
                  type="button"
                  className="v3-urgent-btn is-primary"
                  aria-label={`Clear crossing ${item.title}`}
                  onClick={() => onSurfaceClear(item.vehicleId!)}
                >
                  Clear
                </button>
              )}
              {item.flightId && (
                <button
                  type="button"
                  className="v3-urgent-btn"
                  aria-label={`Locate ${item.callsign ?? item.title}`}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => onLocate(item.flightId!)}
                >
                  Locate
                </button>
              )}
              <button
                type="button"
                className="v3-urgent-btn"
                aria-pressed={item.acked}
                aria-label={item.acked ? `${item.title} acknowledged` : `Acknowledge ${item.title}`}
                onClick={() => onAcknowledge(item)}
              >
                {item.acked ? 'Acked' : 'Acknowledge'}
              </button>
            </div>
          </div>
        ))}
      </div>
    </section>
  )
}
