import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'

describe('rewind & recover report consistency', () => {
  it('truncates post-rewind events, decisions, and flow samples without duplicating or losing invariant', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'REWIND1', mode: 'sandbox', difficulty: 'practice' })
    sim.step(40)

    const flight = sim.state.aircraft.find(a => sim.actions(a.id).includes('pushback'))
    if (flight) sim.command(flight.id, 'pushback')
    sim.step(20)

    expect(sim.state.canRewind).toBe(true)
    const ok = sim.rewind()
    expect(ok).toBe(true)

    const st = sim.state.stats
    const report = st.report!
    expect(report.totals.score).toBe(st.score)
    const tickNow = Math.round(sim.state.time * 60)
    expect(report.events.every(e => e.at <= tickNow)).toBe(true)
    expect(report.decisions.every(d => d.at <= tickNow)).toBe(true)
    expect(report.flow.every(f => f.at <= tickNow)).toBe(true)
    expect(new Set(report.decisions.map(d => d.id)).size).toBe(report.decisions.length)
    expect(report.flights.reduce((acc, f) => acc + f.scoreDelta, 0)).toBe(st.score)

    sim.dispose?.()
  })
})
