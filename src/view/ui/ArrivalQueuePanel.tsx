import { useState } from 'react'
import type { Aircraft, ArrivalQueueEntry, SimState } from '../../model/types'
import { formatAircraftCode, formatAircraftFullName } from '../../model/data/aircraft-names'
import { formatTcasBadge } from '../../model/brain/tcas'
import { nm } from '../../controller/core'
import { ABBREVIATION_TIPS, queueStageTip, tcasTip, wakeTip } from '../../controller/aviationGlossary'
import { AirlineLogo } from './primitives'
import { useListMotion } from './useListMotion'

export interface ArrivalQueuePanelProps {
  s: SimState
  selected: string
  onSelect: (id: string) => void
  onLocate?: (id: string) => void
}

function stageLabel(entry: ArrivalQueueEntry, ac?: Aircraft): { text: string; tone: '' | 'ok' | 'warn' } {
  const held = !!entry.queueHold || entry.holdRequired
  if (held && ac?.cleared) return { text: 'HOLD CLR', tone: 'warn' }
  if (held) return { text: 'HOLD', tone: 'warn' }
  if (ac?.cleared) return { text: 'CLR', tone: 'ok' }
  if (entry.stage === 'FINAL') return { text: 'FINAL', tone: '' }
  if (entry.stage === 'INTERCEPTING') return { text: 'INT', tone: '' }
  return { text: 'QUEUE', tone: '' }
}

/**
 * Compact read-only per-runway arrival sequence panel (FIFO clearance order).
 * Hidden automatically when no fixed-wing arrivals are queued.
 */
export function ArrivalQueuePanel({ s, selected, onSelect, onLocate }: ArrivalQueuePanelProps) {
  const [open, setOpen] = useState(true)
  const bodyMotionRef = useListMotion<HTMLDivElement>()
  const queues = s.arrivalQueues ?? {}
  const runwayIds = Object.keys(queues)
    .filter(rwy => (queues[rwy]?.length ?? 0) > 0)
    .sort()
  if (runwayIds.length === 0) return null

  const byId = new Map<string, Aircraft>()
  for (const a of s.aircraft) byId.set(a.id, a)
  const total = runwayIds.reduce((n, rwy) => n + queues[rwy].length, 0)

  return (
    <section className="v3-aq" aria-label="Arrival queue">
      <button
        type="button"
        className="v3-strip-group-btn v3-aq-head"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
      >
        <span>Arrival queue</span>
        <span className="v3-aq-count">{total}</span>
      </button>
      {open && (
        <div ref={bodyMotionRef} className="v3-aq-body">
          {runwayIds.map(rwyId => {
            const entries = queues[rwyId]
            return (
              <div key={rwyId} className="v3-aq-group">
                <div className="v3-aq-rwy">
                  <span title={ABBREVIATION_TIPS.RWY}>RWY {rwyId}</span>
                  <span className="v3-aq-rwy-meta" title={ABBREVIATION_TIPS.FIFO}>
                    Final / FIFO
                  </span>
                </div>
                {entries.map(entry => {
                  const ac = byId.get(entry.aircraftId)
                  const st = stageLabel(entry, ac)
                  const tcasBadge = formatTcasBadge(ac?.tcas)
                  const tcasIsRa = ac?.tcas?.phase === 'RA_ACTIVE' || ac?.tcas?.phase === 'RA_PENDING'
                  const isSel = selected === entry.aircraftId
                  const gapText = entry.rank === 1 ? 'Lead' : `min ${entry.spacingNm.toFixed(1)} NM`
                  return (
                    <button
                      key={entry.aircraftId}
                      type="button"
                      className={'v3-aq-row' + (isSel ? ' selected' : '')}
                      aria-pressed={isSel}
                      onClick={() => onSelect(entry.aircraftId)}
                      onDoubleClick={() => {
                        onSelect(entry.aircraftId)
                        onLocate?.(entry.aircraftId)
                      }}
                    >
                      <div className="v3-aq-row-top">
                        <span className="v3-aq-rank">#{entry.rank}</span>
                        <span className="v3-aq-ident">
                          <AirlineLogo callsign={entry.callsign} size={14} />
                          <span className="v3-aq-cs">{entry.callsign}</span>
                        </span>
                        <span className="v3-aq-badges">
                          {tcasBadge && (
                            <span
                              className={'v3-deck-badge ' + (tcasIsRa ? 'danger' : 'warn')}
                              title={tcasTip(tcasIsRa)}
                            >
                              {tcasBadge}
                            </span>
                          )}
                          <span
                            className={'v3-aq-stage' + (st.tone ? ' ' + st.tone : '')}
                            title={queueStageTip(st.text)}
                          >
                            {st.text}
                          </span>
                        </span>
                      </div>
                      <div className="v3-aq-row-bot">
                        <span
                          className="v3-aq-type"
                          title={ac ? `${formatAircraftFullName(ac.type)} — ${wakeTip(ac.wake)}` : undefined}
                        >
                          {ac ? `${formatAircraftCode(ac.type)}/${ac.wake}` : '—'}
                        </span>
                        <span className="v3-aq-dist" title={ABBREVIATION_TIPS.NM}>
                          {ac && ac.distance > 0 ? `${nm(ac.distance)} NM` : '—'}
                        </span>
                        <span className="v3-aq-gap">{gapText}</span>
                      </div>
                    </button>
                  )
                })}
              </div>
            )
          })}
        </div>
      )}
    </section>
  )
}
