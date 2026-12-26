import React from 'react'
import type { SimState } from '../../model/types'
import { Icon } from '../components/Chrome'
import { ArrivalQueuePanel } from './ArrivalQueuePanel'

export interface AlderLeftPaneProps {
  s: SimState
  selected: string
  onSelect: (id: string) => void
  onLocate: (id: string) => void
  addingStrip: boolean
  onToggleAddStrip: () => void
  picker: React.ReactNode
  extraStrips: React.ReactNode
  hasExtraStrips: boolean
  onCollapse?: () => void
}

/**
 * Left workspace menu pane hosting the decoupled per-runway Arrival Queue
 * and user-added controller workspace panels above the Radar scope.
 */
export function AlderLeftPane({
  s,
  selected,
  onSelect,
  onLocate,
  addingStrip,
  onToggleAddStrip,
  picker,
  extraStrips,
  hasExtraStrips,
  onCollapse,
}: AlderLeftPaneProps) {
  const hasQueue = Object.values(s.arrivalQueues ?? {}).some(list => list.length > 0)

  return (
    <section id="v3-left-menu" className="v3-left-menu" aria-label="Arrival queue and panels">
      <header className="v3-left-menu-head">
        <h2>Queue &amp; panels</h2>
        <div className="v3-toolbar-grow" />
        <button
          type="button"
          className="v3-btn v3-left-add-btn"
          aria-expanded={addingStrip}
          title="Add extra workspace panel"
          onClick={onToggleAddStrip}
        >
          <Icon name="plus" size={12} />
          <span>Add</span>
        </button>
        {onCollapse && (
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            aria-label="Hide queue and panels"
            title="Hide queue and panels"
            onClick={onCollapse}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </header>

      {addingStrip && picker}

      <div className="v3-left-menu-scroll">
        <ArrivalQueuePanel s={s} selected={selected} onSelect={onSelect} onLocate={onLocate} />
        {extraStrips}
        {!hasQueue && !hasExtraStrips && !addingStrip && (
          <p className="v3-left-menu-empty">No arrivals queued.</p>
        )}
      </div>
    </section>
  )
}
