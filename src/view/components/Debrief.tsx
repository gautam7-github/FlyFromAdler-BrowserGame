import WorkerClient from '../../controller/telemetry/metrics.worker?worker&inline'
import { summarize } from '../../controller/telemetry/metrics'
import { modified } from '../../controller/airport/airport'
import { useEffect, useState, useRef } from 'react'
import type { Simulation, Incident, SimState } from '../../model/types'
import { createMatchReport } from '../../model/report/score-ledger'
import { gradeGateStatus } from '../../model/report/summarize'
import { csv, download, time, ft } from '../../controller/core'
import { getAirport } from '../../model/airports'
import { TabGroup } from '../ui/primitives'
import { ScoreBreakdown } from './debrief/ScoreBreakdown'
import { FlightScoreTable } from './debrief/FlightScoreTable'
import { FlowChart } from './debrief/FlowChart'

const INCIDENTS_CAP = 8

function Replay({ event, state }: { event: Incident; state: SimState }) {
  const [index, move] = useState(event.replay.length - 1)
  const frame = event.replay[index]
  if (!frame) return <p>No earlier radar samples.</p>
  const subject = frame.aircraft.find(a => event.callsign.includes(a.callsign)) ?? frame.aircraft[0]
  const x = subject?.x ?? 0
  const y = subject?.y ?? 0
  const R = 12000
  const X = (v: number) => 330 + ((v - x) * 660) / R
  const Y = (v: number) => 115 - ((v - y) * 660) / R
  return (
    <div className="replay">
      <svg viewBox="0 0 660 230" width="100%" aria-label={'Radar replay at ' + time(frame.time)}>
        {[1, 2, 3].map(i => (
          <circle key={i} cx="330" cy="115" r={i * 101.86} fill="none" stroke="#354d60" />
        ))}
        {state.runways.map(r => (
          <line key={r.id} x1={X(r.start.x)} y1={Y(r.start.y)} x2={X(r.end.x)} y2={Y(r.end.y)} stroke="#8ca6ba" strokeWidth="3" />
        ))}
        {frame.aircraft.map((a, i) => (
          <g key={a.callsign} transform={'translate(' + X(a.x) + ' ' + Y(a.y) + ')'} fill={a === subject ? '#fbb65c' : '#c1dbec'}>
            <path d="M0 -7 5 5 0 3 -5 5Z" transform={'rotate(' + (a.heading * 180) / Math.PI + ')'} />
            <text x="8" y={i % 2 ? 15 : -11} fontSize="12">
              {a.callsign} {ft(a.z)} FT
            </text>
          </g>
        ))}
      </svg>
      <label>
        Replay time {time(frame.time)}
        <input
          aria-label="Incident timeline"
          type="range"
          min={0}
          max={event.replay.length - 1}
          value={index}
          onChange={e => move(+e.target.value)}
        />
      </label>
    </div>
  )
}

function Bars({ data, labels }: { data: number[]; labels: string[] }) {
  const max = Math.max(1, ...data)
  return (
    <div className="bars">
      {data.map((v, i) => (
        <div key={i} title={labels[i] + ': ' + v}>
          <span>{v}</span>
          <i style={{ height: Math.max(1, (v * 65) / max), borderRadius: 0 }} />
          <small>{labels[i]}</small>
        </div>
      ))}
    </div>
  )
}

function DebriefGraphsSkeleton() {
  return (
    <div className="graphs" role="status" aria-label="Loading debrief charts">
      <div>
        <h3>Movements by time</h3>
        <div className="bars" aria-hidden="true">
          {[0, 1, 2, 3, 4, 5].map(i => (
            <div key={i}>
              <span>&nbsp;</span>
              <i style={{ height: 32, borderRadius: 0, opacity: 0.2 }} />
              <small>&nbsp;</small>
            </div>
          ))}
        </div>
      </div>
      <div>
        <h3>Separation samples (NM)</h3>
        <div className="bars" aria-hidden="true">
          {[0, 1, 2, 3].map(i => (
            <div key={i}>
              <span>&nbsp;</span>
              <i style={{ height: 32, borderRadius: 0, opacity: 0.2 }} />
              <small>&nbsp;</small>
            </div>
          ))}
        </div>
      </div>
    </div>
  )
}

export function Debrief({ sim, done, again }: { sim: Simulation; done: () => void; again: () => void }) {
  const s = sim.state
  const st = s.stats
  const report = st.report ?? createMatchReport()
  const [tab, setTab] = useState<'scorecard' | 'flights' | 'flow'>('scorecard')
  const [focus, setFocus] = useState(-1)
  const [visibleIncidents, setVisibleIncidents] = useState(INCIDENTS_CAP)
  const [metrics, publish] = useState<ReturnType<typeof summarize> | null>(null)
  const uk = (() => {
    try {
      return getAirport(s.airport).meta.phraseology === 'UK_CAP413'
    } catch {
      return true
    }
  })()
  const gate = gradeGateStatus(st, uk, s.weather.vmc, s.time, Boolean((s as SimState & { gradeCap?: boolean }).gradeCap))
  const startClock = (((s.zulu - s.time) % 86400) + 86400) % 86400

  useEffect(() => {
    const input = { history: st.history, separations: st.separations, time: s.time }
    let worker: Worker | undefined
    let settled = false
    const finish = (data: ReturnType<typeof summarize>) => {
      if (!settled) {
        settled = true
        publish(data)
        worker?.terminate()
      }
    }
    const fallback = () => {
      if (!settled) finish(summarize(input))
    }
    const timeout = setTimeout(fallback, 1800)
    try {
      worker = new WorkerClient()
      worker.onmessage = e => finish(e.data)
      worker.onerror = fallback
      worker.postMessage(input)
    } catch {
      fallback()
    }
    return () => {
      settled = true
      clearTimeout(timeout)
      worker?.terminate()
    }
  }, [sim])

  const { bins, separations, rot } = metrics ?? { bins: [], separations: [], rot: [] }
  const root = s.airport + '-' + s.seed
  const replay = useRef<HTMLDivElement>(null)
  const review = (i: number) => {
    setFocus(i)
    requestAnimationFrame(() => {
      replay.current?.scrollIntoView({ block: 'nearest' })
      replay.current?.querySelector('input')?.focus({ preventScroll: true })
    })
  }
  const biggest = st.incidents.reduce(
    (best, event, i) =>
      !event.replay.length ? best : best < 0 || Math.abs(event.penalty) > Math.abs(st.incidents[best].penalty) ? i : best,
    -1,
  )
  const completed = s.ended && s.duration > 0 && s.time >= s.duration - 0.1
  const shownIncidents = st.incidents.slice(0, visibleIncidents)
  const hiddenCount = Math.max(0, st.incidents.length - shownIncidents.length)

  return (
    <>
      <div className="report gx-report">
        <b aria-label={'Grade ' + st.grade}>{st.grade}</b>
        <div>
          <h2>{st.score} points</h2>
          <p className="debrief-meta">
            <span className="mr-gain mr-num">+{report.totals.gainTotal}</span>
            <span className="mr-loss mr-num">−{report.totals.lossTotal}</span>
            <span>{s.airport}</span>
            <span>{s.seed}</span>
            <span>{time(s.time)}</span>
            {completed ? <span>Complete</span> : s.duration ? <span>Ended early</span> : null}
          </p>
        </div>
        <div className="gx-retry">
          <button type="button" className="secondary" onClick={again}>
            Replay seed
          </button>
          <button type="button" className="primary" onClick={done}>
            New shift
          </button>
        </div>
      </div>

      {biggest >= 0 && (
        <button type="button" className="gx-review" onClick={() => review(biggest)}>
          Review incident at {time(st.incidents[biggest].time)}: {st.incidents[biggest].callsign}{' '}
          {st.incidents[biggest].text}
        </button>
      )}

      <div className="mr-tabs-row">
        <TabGroup
          label="Debrief report sections"
          value={tab}
          onChange={setTab}
          tabs={[
            { id: 'scorecard', label: 'Scorecard' },
            { id: 'flights', label: `Flights (${report.flights.length})` },
            { id: 'flow', label: 'Flow & congestion' },
          ]}
        />
      </div>

      {tab === 'scorecard' && (
        <>
          <ScoreBreakdown report={report} startClock={startClock} gate={gate} />

          <div className="summary">
            {[
              ['Safety', st.safety.toFixed(0) + '%'],
              ['Movements', st.movements],
              ['Arrivals', st.arrivals],
              ['Departures', st.departures],
              ['Average delay', st.avgDelay.toFixed(0) + ' s'],
              ['Average ROT', st.avgRot.toFixed(0) + ' s'],
              ['Go-arounds', st.goArounds],
              ['Crossings', st.crossings],
            ].map(([k, v]) => (
              <div key={k}>
                <small>{k}</small>
                <b>{v}</b>
              </div>
            ))}
          </div>

          {(s.recovered || modified(s.airport)) && (
            <p>
              Unranked ({s.recovered ? 'recovered snapshot' : 'custom layout'}). Not saved in history.
            </p>
          )}

          {!metrics ? (
            <DebriefGraphsSkeleton />
          ) : (
            <div className="graphs">
              <div>
                <h3>Movements by time</h3>
                <Bars data={bins} labels={bins.map((_, i) => time((s.time * i) / 6))} />
              </div>
              <div>
                <h3>Separation samples (NM)</h3>
                <Bars data={separations} labels={['<3', '3–4', '4–5', '5+']} />
              </div>
            </div>
          )}

          <h3>Runway occupancy by wake category</h3>
          <div className="rot-values">
            {rot.map(({ wake, seconds }, i) => (
              <span key={wake}>
                {['Light', 'Medium', 'Heavy', 'Super'][i]} {seconds === null ? '—' : seconds + ' s'}
              </span>
            ))}
          </div>
        </>
      )}

      {tab === 'flights' && (
        <FlightScoreTable
          report={report}
          startClock={startClock}
          incidents={st.incidents}
          onReviewIncident={review}
        />
      )}

      {tab === 'flow' && <FlowChart report={report} startClock={startClock} />}

      <h3>Incidents ({st.incidents.length})</h3>
      {st.incidents.length === 0 ? (
        <p>No safety incidents.</p>
      ) : (
        <>
          <div className="events">
            {shownIncidents.map((e, i) => (
              <button type="button" className="event" key={i} aria-pressed={focus === i} onClick={() => review(i)}>
                <span>
                  {time((s.zulu - s.time + e.time + 86400) % 86400, true)}Z {e.callsign} {e.text}
                </span>
                <b>−{Math.abs(e.penalty)} Replay</b>
              </button>
            ))}
          </div>
          {hiddenCount > 0 && (
            <button
              type="button"
              className="secondary"
              onClick={() => setVisibleIncidents(n => n + INCIDENTS_CAP)}
            >
              Show more ({hiddenCount} remaining)
            </button>
          )}
        </>
      )}

      {focus >= 0 && st.incidents[focus] && (
        <div ref={replay}>
          <Replay key={focus} state={s} event={st.incidents[focus]} />
        </div>
      )}

      <div className="cta-row">
        <button
          type="button"
          className="secondary"
          onClick={() => download(root + '.json', JSON.stringify(sim.exportTelemetry()), 'application/json')}
        >
          Download telemetry JSON
        </button>
        <button
          type="button"
          className="secondary"
          disabled={!st.history.length}
          onClick={() => download(root + '.csv', csv(st.history.map(m => ({ ...m }))), 'text/csv')}
        >
          Download movements CSV
        </button>
      </div>
    </>
  )
}
