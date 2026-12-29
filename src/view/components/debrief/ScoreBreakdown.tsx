import { time } from '../../../controller/core'
import { summarizeScoreBreakdown, type GradeGateInfo } from '../../../model/report/summarize'
import type { MatchReport } from '../../../model/report/types'

const fmtSigned = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')
const zulu = (startClock: number, simTime: number) => time((startClock + simTime + 86400) % 86400, true)

export function ScoreBreakdown({
  report,
  startClock,
  gate,
}: {
  report: MatchReport
  startClock: number
  gate: GradeGateInfo
}) {
  const bd = summarizeScoreBreakdown(report)
  const volume = Math.max(1, bd.gainTotal + bd.lossTotal)
  const gainPct = Math.round((bd.gainTotal / volume) * 100)
  const lossPct = bd.gainTotal + bd.lossTotal > 0 ? 100 - gainPct : 0
  const ratePct = Math.min(100, Math.round((gate.avgRate / Math.max(1, gate.aimRate)) * 100))

  return (
    <section className="mr-section" aria-label="Score breakdown">
      <div className="mr-gates" role="group" aria-label="Grade gate thresholds">
        <div className="mr-gate">
          <div className="mr-gate-head">
            <span>Safety gate</span>
            <b className="mr-num">{gate.safety.toFixed(0)}%</b>
          </div>
          <div className="mr-track" aria-hidden="true">
            <i className={gate.safety < 75 ? 'is-loss' : 'is-gain'} style={{ width: `${Math.min(100, Math.max(0, gate.safety))}%` }} />
          </div>
          <small>{gate.gradeCap ? 'Capped at C by safety incident' : gate.hint}</small>
        </div>
        <div className="mr-gate">
          <div className="mr-gate-head">
            <span>Throughput</span>
            <b className="mr-num">
              {gate.avgRate} / {gate.aimRate} mv/h
            </b>
          </div>
          <div className="mr-track" aria-hidden="true">
            <i className="is-ink" style={{ width: `${ratePct}%` }} />
          </div>
          <small>{ratePct >= 100 ? 'At or above target rate' : `${gate.aimRate - gate.avgRate} mv/h below S-grade aim`}</small>
        </div>
      </div>

      {report.events.length === 0 ? (
        <p className="mr-empty">No score events recorded yet. Clearances, movements, and penalties will appear here.</p>
      ) : (
        <>
          <div className="mr-tape-head">
            <span className="mr-gain">Credits +{bd.gainTotal}</span>
            <span className="mr-net mr-num">Net {fmtSigned(bd.net)} pts</span>
            <span className="mr-loss">Deductions −{bd.lossTotal}</span>
          </div>
          <div className="mr-split-bar" role="img" aria-label={`Score balance: plus ${bd.gainTotal}, minus ${bd.lossTotal}`}>
            {gainPct > 0 && <i className="is-gain" style={{ width: `${gainPct}%` }} />}
            {lossPct > 0 && <i className="is-loss" style={{ width: `${lossPct}%` }} />}
          </div>

          <div className="mr-ledger-cols">
            <div>
              <h4>Credits by reason</h4>
              {bd.gains.length === 0 ? (
                <p className="mr-empty">No positive score events.</p>
              ) : (
                <ul className="mr-ledger-list">
                  {bd.gains.map(g => (
                    <li key={g.reason}>
                      <span>
                        {g.label} <small className="mr-num">×{g.count}</small>
                      </span>
                      <b className="mr-num mr-gain">+{g.total}</b>
                    </li>
                  ))}
                </ul>
              )}
            </div>
            <div>
              <h4>Deductions by reason</h4>
              {bd.losses.length === 0 ? (
                <p className="mr-empty">Clean sheet — no penalties.</p>
              ) : (
                <ul className="mr-ledger-list">
                  {bd.losses.map(l => (
                    <li key={l.reason}>
                      <span>
                        {l.label} <small className="mr-num">×{l.count}</small>
                      </span>
                      <b className="mr-num mr-loss">−{Math.abs(l.total)}</b>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {(bd.topGains.length > 0 || bd.topLosses.length > 0) && (
            <div className="mr-drivers">
              <h4>Notable entries</h4>
              <ul className="mr-event-list">
                {[...bd.topLosses.slice(0, 4), ...bd.topGains.slice(0, 4)]
                  .sort((a, b) => Math.abs(b.delta) - Math.abs(a.delta) || b.at - a.at)
                  .slice(0, 6)
                  .map(e => (
                    <li key={e.id}>
                      <span className="mr-mono">{zulu(startClock, e.simTime)}Z</span>
                      <span className="mr-callsign">{e.callsign ?? '—'}</span>
                      <span className="mr-ev-label">{e.label}</span>
                      <b className={`mr-num ${e.delta >= 0 ? 'mr-gain' : 'mr-loss'}`}>{fmtSigned(e.delta)}</b>
                    </li>
                  ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  )
}
