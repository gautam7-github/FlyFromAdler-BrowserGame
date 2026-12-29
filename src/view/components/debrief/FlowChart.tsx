import { time } from '../../../controller/core'
import { BOTTLENECK_LABELS, buildNarrativeBullets, flowKpis } from '../../../model/report/summarize'
import type { MatchReport } from '../../../model/report/types'

const W = 640
const H = 180
const PAD_L = 34
const PAD_R = 64
const PAD_T = 16
const PAD_B = 26
const PLOT_W = W - PAD_L - PAD_R
const PLOT_H = H - PAD_T - PAD_B

const zuluShort = (startClock: number, simTime: number) =>
  time((startClock + simTime + 86400) % 86400, true).slice(0, 5) + 'Z'

export function FlowChart({ report, startClock }: { report: MatchReport; startClock: number }) {
  const kpis = flowKpis(report)
  const bullets = buildNarrativeBullets(report, startClock)
  const samples = report.flow

  if (samples.length === 0) {
    return (
      <section className="mr-section" aria-label="Flow and congestion">
        <p className="mr-empty">No flow samples recorded yet. Samples capture every 15 seconds of shift time.</p>
      </section>
    )
  }

  const maxQueue = Math.max(4, ...samples.map(s => Math.max(s.arrivalsQueueDepth + s.finalCount, s.departuresWaiting)))
  const xAt = (i: number) => (samples.length === 1 ? PAD_L + PLOT_W / 2 : PAD_L + (i / (samples.length - 1)) * PLOT_W)
  const yCong = (v: number) => PAD_T + PLOT_H - (Math.min(100, Math.max(0, v)) / 100) * PLOT_H
  const yQueue = (v: number) => PAD_T + PLOT_H - (Math.min(maxQueue, Math.max(0, v)) / maxQueue) * PLOT_H

  const congPts = samples.map((s, i) => `${xAt(i).toFixed(1)},${yCong(s.congestionIndex).toFixed(1)}`).join(' ')
  const arrPts = samples
    .map((s, i) => `${xAt(i).toFixed(1)},${yQueue(s.arrivalsQueueDepth + s.finalCount).toFixed(1)}`)
    .join(' ')
  const depPts = samples.map((s, i) => `${xAt(i).toFixed(1)},${yQueue(s.departuresWaiting).toFixed(1)}`).join(' ')

  const peakIdx = samples.reduce((best, s, i) => (s.congestionIndex >= samples[best].congestionIndex ? i : best), 0)
  const peak = samples[peakIdx]
  const ariaLabel = `Congestion timeline across ${samples.length} samples. Peak ${kpis.peakCongestion} of 100 (${BOTTLENECK_LABELS[kpis.peakBottleneck]}) at ${zuluShort(startClock, kpis.peakAtSimTime)}. Average ${kpis.avgCongestion}.`

  return (
    <section className="mr-section" aria-label="Flow and congestion">
      <div className="mr-chart-wrap">
        <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={ariaLabel} className="mr-chart-svg">
          <title>{ariaLabel}</title>
          <rect x={PAD_L} y={yCong(100)} width={PLOT_W} height={yCong(65) - yCong(100)} fill="#FCEAE8" />
          <rect x={PAD_L} y={yCong(65)} width={PLOT_W} height={yCong(35) - yCong(65)} fill="#FEF3C7" fillOpacity="0.45" />
          <rect x={PAD_L} y={yCong(35)} width={PLOT_W} height={yCong(0) - yCong(35)} fill="#FAF9F6" />

          {[0, 35, 65, 100].map(val => (
            <g key={val}>
              <line x1={PAD_L} y1={yCong(val)} x2={PAD_L + PLOT_W} y2={yCong(val)} stroke="#D6D4CC" strokeWidth="1" />
              <text x={PAD_L - 6} y={yCong(val) + 4} textAnchor="end" fontSize="10" fill="#5C5B57">
                {val}
              </text>
            </g>
          ))}

          <text x={PAD_L + PLOT_W + 6} y={yCong(82) + 3} fontSize="10" fill="#B42318">
            Saturated
          </text>
          <text x={PAD_L + PLOT_W + 6} y={yCong(50) + 3} fontSize="10" fill="#B45309">
            Tight
          </text>
          <text x={PAD_L + PLOT_W + 6} y={yCong(17) + 3} fontSize="10" fill="#5C5B57">
            Calm
          </text>

          {samples.map((s, i) =>
            s.lvp ? (
              <line
                key={`lvp-${s.at}`}
                x1={xAt(i)}
                y1={PAD_T + PLOT_H}
                x2={xAt(i)}
                y2={PAD_T + PLOT_H + 5}
                stroke="#B45309"
                strokeWidth="2"
              />
            ) : null,
          )}

          {samples.length > 1 ? (
            <>
              <polyline points={arrPts} fill="none" stroke="#1D5B8A" strokeWidth="1.5" strokeDasharray="5 3" />
              <polyline points={depPts} fill="none" stroke="#B45309" strokeWidth="1.5" strokeDasharray="2 3" />
              <polyline points={congPts} fill="none" stroke="#141413" strokeWidth="2" />
            </>
          ) : (
            <circle cx={xAt(0)} cy={yCong(samples[0].congestionIndex)} r="4" fill="#141413" />
          )}

          <circle cx={xAt(peakIdx)} cy={yCong(peak.congestionIndex)} r="4" fill="#F04E45" stroke="#FAF9F6" strokeWidth="1.5" />
          <text
            x={Math.min(PAD_L + PLOT_W - 4, Math.max(PAD_L + 4, xAt(peakIdx)))}
            y={Math.max(11, yCong(peak.congestionIndex) - 7)}
            textAnchor="middle"
            fontSize="10"
            fontWeight="600"
            fill="#141413"
          >
            Peak {peak.congestionIndex} ({zuluShort(startClock, peak.simTime)})
          </text>

          <text x={PAD_L} y={H - 6} fontSize="10" fill="#5C5B57">
            {zuluShort(startClock, samples[0].simTime)}
          </text>
          {samples.length > 1 && (
            <text x={PAD_L + PLOT_W} y={H - 6} textAnchor="end" fontSize="10" fill="#5C5B57">
              {zuluShort(startClock, samples[samples.length - 1].simTime)}
            </text>
          )}
        </svg>

        <div className="mr-legend" aria-hidden="true">
          <span>
            <i className="is-solid" /> Congestion (0–100)
          </span>
          <span>
            <i className="is-dashed" /> Arrivals queue + final (max {maxQueue})
          </span>
          <span>
            <i className="is-dotted" /> Departures waiting
          </span>
        </div>
      </div>

      <dl className="mr-kpi-row">
        <div>
          <dt>Peak index</dt>
          <dd className="mr-num">{kpis.peakCongestion}/100</dd>
        </div>
        <div>
          <dt>Average</dt>
          <dd className="mr-num">{kpis.avgCongestion}/100</dd>
        </div>
        <div>
          <dt>Primary constraint</dt>
          <dd>{BOTTLENECK_LABELS[kpis.dominantBottleneck]}</dd>
        </div>
        <div>
          <dt>Samples</dt>
          <dd className="mr-num">{kpis.sampleCount}</dd>
        </div>
      </dl>

      {kpis.bottleneckShares.length > 0 && (
        <div className="mr-bottlenecks">
          <h4>Bottleneck attribution</h4>
          <ul className="mr-ledger-list">
            {kpis.bottleneckShares.map(b => (
              <li key={b.kind} className="mr-bn-row">
                <span>{b.label}</span>
                <div className="mr-track" aria-hidden="true">
                  <i className={b.kind === 'BALANCED' ? 'is-gain' : 'is-ink'} style={{ width: `${b.pct}%` }} />
                </div>
                <b className="mr-num">{b.pct}%</b>
              </li>
            ))}
          </ul>
        </div>
      )}

      {bullets.length > 0 && (
        <ul className="mr-narrative">
          {bullets.map((line, i) => (
            <li key={i}>{line}</li>
          ))}
        </ul>
      )}
    </section>
  )
}
