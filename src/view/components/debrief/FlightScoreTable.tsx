import { Fragment, useState } from 'react'
import { formatAircraftCode, formatAircraftFullName } from '../../../model/data/aircraft-names'
import { time } from '../../../controller/core'
import {
  flightDecisions,
  flightEvents,
  flightScoreTable,
  type FlightFilter,
  type FlightSort,
} from '../../../model/report/summarize'
import type { MatchReport } from '../../../model/report/types'
import type { Incident } from '../../../model/types'
import { TabGroup } from '../../ui/primitives'

const fmtSigned = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')
const zulu = (startClock: number, simTime: number) => time((startClock + simTime + 86400) % 86400, true)

export function FlightScoreTable({
  report,
  startClock,
  incidents,
  onReviewIncident,
}: {
  report: MatchReport
  startClock: number
  incidents: Incident[]
  onReviewIncident: (index: number) => void
}) {
  const [filter, setFilter] = useState<FlightFilter>('all')
  const [sort, setSort] = useState<FlightSort>('impact')
  const [openId, setOpenId] = useState<string | null>(null)

  const rows = flightScoreTable(report, filter, sort)
  const sortOrder: FlightSort[] = ['impact', 'callsign', 'delay']
  const nextSort = () => setSort(s => sortOrder[(sortOrder.indexOf(s) + 1) % sortOrder.length])

  return (
    <section className="mr-section" aria-label="Per-flight score ledger">
      <div className="mr-table-bar">
        <TabGroup
          label="Filter flights"
          value={filter}
          onChange={v => {
            setFilter(v)
            setOpenId(null)
          }}
          tabs={[
            { id: 'all', label: `All (${report.flights.length})` },
            { id: 'arrival', label: 'Arrivals' },
            { id: 'departure', label: 'Departures' },
            { id: 'penalized', label: 'Penalized' },
          ]}
        />
        <button type="button" className="mr-sort-btn" onClick={nextSort}>
          Sort: {sort === 'impact' ? 'Impact' : sort === 'callsign' ? 'Callsign' : 'Delay'}
        </button>
      </div>

      {rows.length === 0 ? (
        <p className="mr-empty">No flights match this filter.</p>
      ) : (
        <div className="mr-table-wrap">
          <table className="mr-table">
            <thead>
              <tr>
                <th>Callsign</th>
                <th>Type</th>
                <th>Leg</th>
                <th className="num">Net</th>
                <th className="num">Moves</th>
                <th className="num">Pen</th>
                <th className="num">Delay</th>
                <th className="num">ROT</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {rows.map(f => {
                const expanded = openId === f.flightId
                const events = expanded ? flightEvents(report, f.flightId) : []
                const decisions = expanded ? flightDecisions(report, f.flightId) : []
                const incIdx = incidents.findIndex(
                  inc => inc.replay.length > 0 && (inc.flightId ? inc.flightId === f.flightId : inc.callsign === f.callsign),
                )
                return (
                  <Fragment key={f.flightId}>
                    <tr className={expanded ? 'is-open' : undefined}>
                      <td>
                        <button
                          type="button"
                          className="mr-row-btn"
                          aria-expanded={expanded}
                          onClick={() => setOpenId(expanded ? null : f.flightId)}
                        >
                          <span aria-hidden="true">{expanded ? '▾' : '▸'}</span>
                          <span className="mr-callsign">{f.callsign}</span>
                        </button>
                      </td>
                      <td className="mr-mono" title={formatAircraftFullName(f.type)}>
                        {formatAircraftCode(f.type)}/{f.wake}
                      </td>
                      <td>{f.kind === 'arrival' ? 'Arr' : 'Dep'}</td>
                      <td className={`num ${f.scoreDelta > 0 ? 'mr-gain' : f.scoreDelta < 0 ? 'mr-loss' : ''}`}>
                        {fmtSigned(f.scoreDelta)}
                      </td>
                      <td className="num">{f.movements}</td>
                      <td className="num">{f.penalties}</td>
                      <td className="num">{Math.round(f.delayS)} s</td>
                      <td className="num">{Math.round(f.rotS)} s</td>
                      <td>{f.status}</td>
                    </tr>
                    {expanded && (
                      <tr className="mr-drawer-row">
                        <td colSpan={9}>
                          <div className="mr-drawer">
                            <div>
                              <h5>Score events ({events.length})</h5>
                              {events.length === 0 ? (
                                <p className="mr-empty">No score events for this leg.</p>
                              ) : (
                                <ul className="mr-ledger-list">
                                  {events.map(e => (
                                    <li key={e.id}>
                                      <span>
                                        <span className="mr-mono">{zulu(startClock, e.simTime)}Z</span> {e.label}
                                      </span>
                                      <b className={`mr-num ${e.delta >= 0 ? 'mr-gain' : 'mr-loss'}`}>{fmtSigned(e.delta)}</b>
                                    </li>
                                  ))}
                                </ul>
                              )}
                              {incIdx >= 0 && (
                                <button
                                  type="button"
                                  className="mr-sort-btn mr-replay-link"
                                  onClick={() => onReviewIncident(incIdx)}
                                >
                                  Replay incident
                                </button>
                              )}
                            </div>
                            <div>
                              <h5>ATC decisions ({decisions.length})</h5>
                              {decisions.length === 0 ? (
                                <p className="mr-empty">No manual ATC commands recorded.</p>
                              ) : (
                                <ul className="mr-ledger-list">
                                  {decisions.map(d => (
                                    <li key={d.id}>
                                      <span>
                                        <span className="mr-mono">{zulu(startClock, d.simTime)}Z</span> {d.action}
                                        {d.argument !== undefined ? ` ${d.argument}` : ''}
                                        {d.resultMessage && d.outcome === 'rejected' ? ` — ${d.resultMessage}` : ''}
                                      </span>
                                      <small className={d.outcome === 'rejected' ? 'mr-loss' : 'mr-gain'}>{d.outcome}</small>
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                )
              })}
            </tbody>
          </table>
        </div>
      )}
    </section>
  )
}
