import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'
import { flightReportId } from '../../src/model/report/score-ledger'

function assertScoreInvariants(sim: ReturnType<typeof createSimulation>) {
  const st = sim.state.stats
  const report = st.report!
  expect(report.totals.score).toBe(st.score)
  expect(report.totals.gainTotal - report.totals.lossTotal).toBe(st.score)
  const eventSum = report.events.reduce((acc, e) => acc + e.delta, 0)
  expect(eventSum).toBe(st.score)
  const flightSum = report.flights.reduce((acc, f) => acc + f.scoreDelta, 0)
  expect(flightSum).toBe(st.score)
}

describe('score ledger invariants', () => {
  it('keeps ledger totals, event sums, and per-flight sums equal to stats.score across a seeded run', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'SCINV1', mode: 'shift', difficulty: 'practice', traffic: 1 })
    assertScoreInvariants(sim)

    // Issue several clearances so movements, rapid exits, crossings, handoffs, and/or penalties fire.
    for (let step = 0; step < 30; step++) {
      for (const a of sim.state.aircraft) {
        if (a.pending) continue
        const acts = sim.actions(a.id)
        if (acts.includes('land')) sim.command(a.id, 'land')
        else if (acts.includes('pushback')) sim.command(a.id, 'pushback')
        else if (acts.includes('takeoff')) sim.command(a.id, 'takeoff')
        else if (acts.includes('lineup')) sim.command(a.id, 'lineup')
        else if (acts.includes('cross')) sim.command(a.id, 'cross')
        else if (acts.includes('handoff')) sim.command(a.id, 'handoff')
      }
      sim.step(10)
      assertScoreInvariants(sim)
    }

    // Every incident links back to a recorded loss event & flight id.
    const report = sim.state.stats.report!
    const eventIds = new Set(report.events.map(e => e.id))
    for (const inc of sim.state.stats.incidents) {
      expect(inc.eventId).toBeDefined()
      expect(eventIds.has(inc.eventId!)).toBe(true)
      expect(inc.flightId).toBeDefined()
    }

    // Every active aircraft has an active report line keyed by flightReportId.
    const flightIds = new Set(report.flights.map(f => f.flightId))
    for (const a of sim.state.aircraft) {
      if (a.state === 'HANDED_OFF') continue
      expect(flightIds.has(flightReportId(a))).toBe(true)
    }

    sim.dispose?.()
  })
})
