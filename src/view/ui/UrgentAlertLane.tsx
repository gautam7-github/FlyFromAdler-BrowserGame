import React from 'react'
import type { UrgentItem, UrgentProjection } from '../../controller/urgentProjection'

export interface UrgentAlertLaneProps {
  projection: UrgentProjection
  onLocate: (flightId: string) => void
  onSelect: (flightId: string) => void
  onAcknowledge: (item: UrgentItem) => void
}

/**
 * WS19 global urgent alert lane.
 * Mounted outside strip/search/parked filters so critical states are never suppressed.
 * Acknowledge is UI-only and never clears emergencies, readback errors, TCAS, or score.
 */
export function UrgentAlertLane({
  projection,
  onLocate,
  onSelect,
  onAcknowledge,
}: UrgentAlertLaneProps) {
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
          <span aria-hidden="true">!</span> Urgent alerts
        </span>
        <span className="v3-urgent-counts v3-num">
          ACTIVE {projection.activeCount} · NEW {projection.newCount}
        </span>
      </div>
      <div className="v3-urgent-list" role="list">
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
            <span className="v3-urgent-glyph" aria-hidden="true">
              {item.severity === 'critical' ? '▲' : '●'}
            </span>
            <button
              type="button"
              className="v3-urgent-copy"
              disabled={!item.flightId}
              onClick={() => item.flightId && onSelect(item.flightId)}
            >
              <strong>{item.title}</strong>
              <span>{item.detail}</span>
            </button>
            <div className="v3-urgent-actions">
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
