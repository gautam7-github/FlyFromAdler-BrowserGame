import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'
import { recordDecision, recordFlowSample, recordScore, upsertFlight } from '../../src/model/report/score-ledger'
import { Debrief } from '../../src/view/components/Debrief'
import { FlightScoreTable } from '../../src/view/components/debrief/FlightScoreTable'
import { FlowChart } from '../../src/view/components/debrief/FlowChart'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))
const noop = () => {}

describe('Debrief match event report UI', () => {
  it('renders scorecard breakdown with gains/losses matching stats.score and empty state', () => {
    const empty = createSimulation({ airport: 'ADLER', seed: 'DBEMPTY', traffic: 0, emptyStart: true })
    const emptyHtml = renderToStaticMarkup(<Debrief sim={empty} done={noop} again={noop} />)
    expect(emptyHtml).toContain('Scorecard')
    expect(emptyHtml).toContain('No score events recorded yet')
    expect(emptyHtml).toContain('Safety gate')
    expect(emptyHtml).toContain('Throughput')
    empty.dispose?.()

    const sim = createSimulation({ airport: 'ADLER', seed: 'DBRPT1', traffic: 1 })
    const r = sim.state.stats.report!
    sim.state.stats.score = 65
    sim.state.stats.movements = 1
    recordScore(r, { at: 600, simTime: 10, callsign: 'NLD101', flightId: 'f1', reason: 'movement', label: 'Movement cleared', delta: 100 })
    recordScore(r, { at: 900, simTime: 15, callsign: 'ALB202', flightId: 'f2', reason: 'goAround', label: 'Go-around: traffic', delta: -35 })
    const html = renderToStaticMarkup(<Debrief sim={sim} done={noop} again={noop} />)
    expect(html).toContain('Credits +100')
    expect(html).toContain('Deductions −35')
    expect(html).toContain('Movement cleared')
    expect(html).toContain('Go-around')
    expect(html).toContain('65 points')
    sim.dispose?.()
  })

  it('renders per-flight score table with accessible headers and filter tabs', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'DBFLT1', traffic: 0, emptyStart: true })
    const r = sim.state.stats.report!
    upsertFlight(r, { flightId: 'f1', callsign: 'NLD777', type: 'A320', wake: 'M', kind: 'arrival', spawnedAt: 0, scoreDelta: 115, gainTotal: 115, movements: 1 })
    recordDecision(r, { at: 120, simTime: 2, callsign: 'NLD777', flightId: 'f1', action: 'land', outcome: 'accepted' })
    const html = renderToStaticMarkup(
      <FlightScoreTable report={r} startClock={21600} incidents={[]} onReviewIncident={noop} />,
    )
    expect(html).toContain('role="tablist"')
    expect(html).toContain('NLD777')
    expect(html).toContain('AV20/M')
    expect(html).toContain('aria-expanded="false"')
    expect(html).toContain('+115')
    sim.dispose?.()
  })

  it('renders accessible FlowChart SVG for empty, single-sample, and multi-sample shifts', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'DBFLW1', traffic: 0, emptyStart: true })
    const r = sim.state.stats.report!
    r.flow = []
    const emptyHtml = renderToStaticMarkup(<FlowChart report={r} startClock={21600} />)
    expect(emptyHtml).toContain('No flow samples recorded yet')

    recordFlowSample(r, {
      at: 0,
      simTime: 0,
      congestionIndex: 12,
      movementsPerHour: 0,
      arrivalsQueueDepth: 0,
      departuresWaiting: 0,
      holdShortCount: 0,
      taxiingCount: 0,
      finalCount: 0,
      occupiedRunways: 0,
      occupiedStands: 0,
      totalStands: 44,
      avgDelayS: 0,
      lvp: false,
      bottleneck: 'BALANCED',
    })
    r.bottleneckCounts.BALANCED = 1
    const singleHtml = renderToStaticMarkup(<FlowChart report={r} startClock={21600} />)
    expect(singleHtml).toContain('role="img"')
    expect(singleHtml).toContain('<title>')
    expect(singleHtml).toContain('Balanced flow')

    recordFlowSample(r, {
      at: 900,
      simTime: 15,
      congestionIndex: 72,
      movementsPerHour: 44,
      arrivalsQueueDepth: 4,
      departuresWaiting: 3,
      holdShortCount: 5,
      taxiingCount: 3,
      finalCount: 2,
      occupiedRunways: 1,
      occupiedStands: 12,
      totalStands: 44,
      avgDelayS: 60,
      lvp: true,
      bottleneck: 'RUNWAY',
    })
    r.bottleneckCounts.RUNWAY = 1
    const multiHtml = renderToStaticMarkup(<FlowChart report={r} startClock={21600} />)
    expect(multiHtml).toContain('<polyline')
    expect(multiHtml).toContain('Runway saturation')
    expect(multiHtml).toContain('Peak 72')
    expect(multiHtml).toContain('Low Visibility Procedures')
    sim.dispose?.()
  })

  it('shows Incomplete shift for early exit with zero movements and groups recurring separation pairs', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'DBINC1', traffic: 1 })
    sim.state.ended = true
    sim.state.time = 120
    sim.state.duration = 900
    sim.state.stats.movements = 0
    sim.state.stats.safety = 100
    sim.state.stats.score = 0
    const r = sim.state.stats.report!
    recordDecision(r, { at: 600, simTime: 10, callsign: 'NLD101', flightId: 'f1', action: 'assign', outcome: 'accepted' })
    recordDecision(r, { at: 900, simTime: 15, callsign: 'NLD101', flightId: 'f1', action: 'land', outcome: 'accepted' })
    const earlyHtml = renderToStaticMarkup(<Debrief sim={sim} done={noop} again={noop} />)
    expect(earlyHtml).toContain('Incomplete shift')
    expect(earlyHtml).toContain('2 commands accepted · 0 completed movements · 100% safety')
    expect(earlyHtml).toContain('What happened')
    expect(earlyHtml).not.toContain('aria-label="Grade C"')

    sim.state.stats.movements = 4
    sim.state.stats.incidents = [
      { callsign: 'NLD1', text: 'Loss of separation · ALB2', time: 40, penalty: 50, replay: [{ time: 40, aircraft: [] }] },
      { callsign: 'ALB2', text: 'Loss of separation · NLD1', time: 135, penalty: 80, replay: [{ time: 135, aircraft: [] }] },
    ]
    const groupedHtml = renderToStaticMarkup(<Debrief sim={sim} done={noop} again={noop} />)
    expect(groupedHtml).toContain('1 grouped')
    expect(groupedHtml).toContain('×2')
    expect(groupedHtml).toContain('Replay worst')
    expect(groupedHtml).toContain('−130')
    sim.dispose?.()
  })
})
