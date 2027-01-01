import React from 'react'
import type { SimState } from '../../model/types'
import { formatAircraftCode } from '../../model/data/aircraft-names'
import { isHeliType } from '../../model/airports/adler/compat/fleet'
import { nm } from '../../controller/core'
import { Icon } from '../components/Chrome'
import { AlderSelect, type AlderSelectOption } from './AlderSelect'
import { ArrivalQueuePanel } from './ArrivalQueuePanel'

export type LeftDeskTab = 'queue' | 'radio' | 'match'

const LEFT_DESK_OPTIONS: readonly AlderSelectOption<LeftDeskTab>[] = [
  { value: 'queue', label: 'Queue' },
  { value: 'radio', label: 'Radio' },
  { value: 'match', label: 'Score & flow' },
]

export interface AlderLeftPaneProps {
  s: SimState
  selected: string
  activeTab?: LeftDeskTab
  onTabChange?: (tab: LeftDeskTab) => void
  timetableOpen?: boolean
  onToggleTimetable?: () => void
  timetableSlot?: React.ReactNode
  radioSlot?: React.ReactNode
  scoreSlot?: React.ReactNode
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
 * Left workspace desk hosting Queue, Radio, and Score & flow above the Radar scope.
 * Timetable opens in an independent slide-over drawer so the left desk never wastes space.
 */
export function AlderLeftPane({
  s,
  selected,
  activeTab = 'queue',
  onTabChange,
  timetableOpen = false,
  onToggleTimetable,
  timetableSlot,
  radioSlot,
  scoreSlot,
  onSelect,
  onLocate,
  addingStrip,
  onToggleAddStrip,
  picker,
  extraStrips,
  hasExtraStrips,
  onCollapse,
}: AlderLeftPaneProps) {
  const totalQueued = Object.values(s.arrivalQueues ?? {}).reduce((sum, list) => sum + list.length, 0)
  const hasQueue = totalQueued > 0
  const awaitingRunway = s.aircraft.filter(
    a => !isHeliType(a.type) && a.kind === 'arrival' && (a.state === 'APPROACH' || a.state === 'FINAL') && !a.runway,
  )
  const tabTitle: Record<LeftDeskTab, string> = {
    queue: 'Queue & panels',
    radio: 'Radio',
    match: 'Score & flow',
  }

  return (
    <section id="v3-left-menu" className="v3-left-menu" aria-label="Arrival queue and panels">
      <header className="v3-left-menu-head">
        {onTabChange ? (
          <AlderSelect<LeftDeskTab>
            size="sm"
            ariaLabel="Left desk view"
            value={activeTab}
            options={LEFT_DESK_OPTIONS}
            onChange={onTabChange}
          />
        ) : (
          <h2 className="v3-inline-ico">
            <Icon name="landing" size={13} />
            {tabTitle[activeTab]}
          </h2>
        )}
        {activeTab === 'queue' && (totalQueued > 0 || awaitingRunway.length > 0) && (
          <span className="v3-pane-pill v3-num">
            {totalQueued}Q{awaitingRunway.length > 0 ? `·${awaitingRunway.length}TBD` : ''}
          </span>
        )}
        <div className="v3-toolbar-grow" />
        {onToggleTimetable && (
          <button
            type="button"
            className={'v3-btn v3-left-add-btn' + (timetableOpen ? ' active' : '')}
            aria-pressed={timetableOpen}
            title={timetableOpen ? 'Close timetable drawer (Esc)' : 'Open timetable drawer'}
            onClick={onToggleTimetable}
          >
            <Icon name="clock" size={12} />
            <span>TT</span>
          </button>
        )}
        {activeTab === 'queue' && (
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
        )}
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

      {activeTab === 'queue' && addingStrip && picker}

      {timetableSlot && timetableOpen ? (
        <div className="v3-left-desk-slot v3-tt-mobile-slot">{timetableSlot}</div>
      ) : (
        <>
          <div className="v3-left-menu-scroll" style={activeTab === 'queue' ? undefined : { display: 'none' }}>
            {awaitingRunway.length > 0 && (
              <div className="v3-queue-awaiting" role="region" aria-label="Arrivals awaiting runway assignment">
                <div className="v3-queue-awaiting-title">
                  Awaiting runway assignment ({awaitingRunway.length})
                </div>
                {awaitingRunway.map(a => (
                  <button
                    key={a.id}
                    type="button"
                    className="v3-queue-awaiting-row"
                    aria-pressed={a.id === selected}
                    onClick={() => onSelect(a.id)}
                  >
                    <strong className="v3-num">{a.callsign}</strong>
                    <span>{a.distance > 0 ? `${nm(a.distance)} NM` : formatAircraftCode(a.type)}</span>
                  </button>
                ))}
              </div>
            )}
            <ArrivalQueuePanel s={s} selected={selected} onSelect={onSelect} onLocate={onLocate} />
            {extraStrips}
            {!hasQueue && awaitingRunway.length === 0 && !hasExtraStrips && !addingStrip && (
              <p className="v3-left-menu-empty">No arrivals queued.</p>
            )}
          </div>

          {radioSlot && (
            <div className="v3-left-desk-slot" style={activeTab === 'radio' ? undefined : { display: 'none' }}>
              {radioSlot}
            </div>
          )}
          {scoreSlot && activeTab === 'match' && (
            <div className="v3-left-desk-slot">{scoreSlot}</div>
          )}
        </>
      )}
    </section>
  )
}
