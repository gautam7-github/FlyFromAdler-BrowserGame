import { time } from '../../controller/core'
import { deriveHudMetrics, formatDeltaMvh, formatSecondsOrDash, formatSigned } from '../../controller/hudMetrics'
import { BOTTLENECK_LABELS } from '../../model/report/summarize'
import type { SimState } from '../../model/types'
import { AVIATION_ICONS, type AviationIconName } from './aviationIcons'

function PanelIcon({ name, size = 12 }: { name: AviationIconName; size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinejoin="round"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <path d={AVIATION_ICONS[name]} />
    </svg>
  )
}

/**
 * Live read-only score & flow telemetry dock panel.
 * Reads directly from SimState via deriveHudMetrics; pairs rates beside totals;
 * never mutates simulation state or emits data-flight attributes.
 */
export function AdlerMatchPanel({ s }: { s: SimState }) {
  const m = deriveHudMetrics(s)
  const report = s.stats.report
  const congestion = m.flow.congestionIndex
  const bottleneck = m.flow.bottleneck
  const events = report ? report.events.slice(-12).reverse() : []
  const filledTicks = Math.min(10, Math.round(congestion / 10))
  const startClock = (((s.zulu - s.time) % 86400) + 86400) % 86400

  return (
    <section className="v3-match-panel" aria-label="Live score and flow telemetry">
      <div className="ws-card v3-match-summary" data-density="compact">
        <div className="ws-card-head v3-match-gauge-head">
          <span className="ws-card-title">
            <PanelIcon name="scoreFlow" size={13} />
            <span>Congestion</span>
          </span>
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
          {BOTTLENECK_LABELS[bottleneck]}, Score {formatSigned(m.score.net)}
        </p>

        <dl className="v3-match-kpis">
          <div>
            <dt>
              <PanelIcon name="taxi" size={12} /> Movements
            </dt>
            <dd className="mr-num">
              <strong>{m.movements.total}</strong>{' '}
              <span className="v3-kpi-rate">
                {m.movements.rateMvh}/{m.movements.aimRateMvh} mv/h ({formatDeltaMvh(m.movements.rateDeltaMvh)})
              </span>
            </dd>
          </div>
          <div>
            <dt>
              <PanelIcon name="scoreFlow" size={12} /> Score
            </dt>
            <dd className="mr-num">
              <strong>{formatSigned(m.score.net)}</strong>{' '}
              <span className="v3-kpi-rate">
                <span className="mr-gain">+{m.score.gainTotal}</span> /{' '}
                <span className="mr-loss">−{m.score.lossTotal}</span>
              </span>
            </dd>
          </div>
          <div>
            <dt>
              <PanelIcon name="standGate" size={12} /> Stands
            </dt>
            <dd className="mr-num">
              <strong>
                {m.stands.total > 0 ? `${m.stands.occupied}/${m.stands.total}` : '—'}
              </strong>{' '}
              <span className="v3-kpi-rate">
                {m.stands.turning} turn / {m.stands.ready} ready
              </span>
            </dd>
          </div>
          <div>
            <dt>
              <PanelIcon name="runway" size={12} /> Queues &amp; RWY
            </dt>
            <dd className="mr-num">
              <strong>Arr {m.queues.arrQueued}</strong>{' '}
              <span className="v3-kpi-rate">
                (next {formatSecondsOrDash(m.queues.nextInboundInS)}) Dep {m.queues.depWaiting} ({m.queues.holdShort} hold)
                {' · '}
                {m.occupiedRunways}/{m.openRunways} busy ROT {m.movements.avgRotS}s
              </span>
            </dd>
          </div>
        </dl>
      </div>

      <div className="ws-card v3-match-feed" data-density="compact">
        <div className="ws-card-head">
          <span className="ws-card-title">
            <PanelIcon name="log" size={12} />
            <span>Recent score events</span>
          </span>
        </div>
        {events.length === 0 ? (
          <p className="mr-empty">Quiet shift — no score events logged yet.</p>
        ) : (
          <ul className="mr-event-list">
            {events.map(e => (
              <li key={e.id}>
                <span className="mr-mono">{time((startClock + e.simTime + 86400) % 86400, true)}Z</span>
                <span className="mr-callsign">{e.callsign ?? '—'}</span>
                <span className="mr-ev-label">{e.label}</span>
                <b className={`mr-num ${e.delta >= 0 ? 'mr-gain' : 'mr-loss'}`}>{formatSigned(e.delta)}</b>
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  )
}
