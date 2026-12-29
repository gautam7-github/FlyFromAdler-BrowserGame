import { time } from '../../controller/core'
import { BOTTLENECK_LABELS } from '../../model/report/summarize'
import { sampleFlow } from '../../model/report/flow-sampler'
import type { SimState } from '../../model/types'

const fmtSigned = (n: number) => (n > 0 ? `+${n}` : n < 0 ? `−${Math.abs(n)}` : '0')

/**
 * Live read-only score & flow telemetry dock panel.
 * Reads directly from SimState; never mutates simulation state or emits data-flight attributes.
 */
export function AdlerMatchPanel({ s }: { s: SimState }) {
  const report = s.stats.report
  const latest = report?.flow.at(-1)
  const fallback = !latest ? sampleFlow(s) : null
  const congestion = latest ? latest.congestionIndex : fallback!.sample.congestionIndex
  const bottleneck = latest?.bottleneck ?? fallback?.congestion.bottleneck ?? 'BALANCED'
  const arrQ = latest ? latest.arrivalsQueueDepth : fallback!.sample.arrivalsQueueDepth
  const depWait = latest ? latest.departuresWaiting : fallback!.sample.departuresWaiting
  const events = report ? report.events.slice(-12).reverse() : []
  const filledTicks = Math.min(10, Math.round(congestion / 10))
  const startClock = (((s.zulu - s.time) % 86400) + 86400) % 86400
  const gain = report?.totals.gainTotal ?? Math.max(0, s.stats.score)
  const loss = report?.totals.lossTotal ?? 0

  return (
    <section className="v3-match-panel" aria-label="Live score and flow telemetry">
      <div className="v3-match-summary">
        <div className="v3-match-gauge-head">
          <span>Congestion</span>
          <b className="mr-num">{congestion}/100</b>
        </div>
        <div className="v3-match-ticks" aria-hidden="true">
          {Array.from({ length: 10 }, (_, i) => (
            <i
              key={i}
              className={
                i < filledTicks ? (congestion >= 65 ? 'is-loss' : congestion >= 35 ? 'is-amber' : 'is-gain') : undefined
              }
            />
          ))}
        </div>
        <p className="v3-match-status" role="status" aria-atomic="true">
          {BOTTLENECK_LABELS[bottleneck]} · Score {fmtSigned(s.stats.score)}
        </p>

        <dl className="v3-match-kpis">
          <div>
            <dt>Ledger</dt>
            <dd className="mr-num">
              <span className="mr-gain">+{gain}</span> / <span className="mr-loss">−{loss}</span>
            </dd>
          </div>
          <div>
            <dt>Rate</dt>
            <dd className="mr-num">{s.stats.rate} mv/h</dd>
          </div>
          <div>
            <dt>Arr queue</dt>
            <dd className="mr-num">{arrQ}</dd>
          </div>
          <div>
            <dt>Dep wait</dt>
            <dd className="mr-num">{depWait}</dd>
          </div>
        </dl>
      </div>

      <div className="v3-match-feed">
        <h4>Recent score events</h4>
        {events.length === 0 ? (
          <p className="mr-empty">Quiet shift — no score events logged yet.</p>
        ) : (
          <ul className="mr-event-list">
            {events.map(e => (
              <li key={e.id}>
                <span className="mr-mono">{time((startClock + e.simTime + 86400) % 86400, true)}Z</span>
                <span className="mr-callsign">{e.callsign ?? '—'}</span>
                <span className="mr-ev-label">{e.label}</span>
                <b className={`mr-num ${e.delta >= 0 ? 'mr-gain' : 'mr-loss'}`}>{fmtSigned(e.delta)}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
