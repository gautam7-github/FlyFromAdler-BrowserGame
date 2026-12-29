import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'
import { flightScoreTable, flowKpis, summarizeScoreBreakdown } from '../../src/model/report/summarize'

describe('end-to-end match event report', () => {
  it('maintains exact invariants across commands, movement, flow sampling, rewind, save/load, and export', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'E2EMR1', mode: 'shift', difficulty: 'practice', traffic: 1 })

    const ac = sim.state.aircraft.find(a => sim.actions(a.id).includes('pushback'))
    if (ac) {
      expect(sim.command(ac.id, 'pushback').ok).toBe(true)
      expect(sim.command(ac.id, 'takeoff').ok).toBe(false)
    }

    for (let i = 0; i < 18; i++) {
      for (const a of sim.state.aircraft) {
        if (a.pending) continue
        const acts = sim.actions(a.id)
        if (acts.includes('land')) sim.command(a.id, 'land')
        else if (acts.includes('pushback')) sim.command(a.id, 'pushback')
        else if (acts.includes('lineup')) sim.command(a.id, 'lineup')
        else if (acts.includes('takeoff')) sim.command(a.id, 'takeoff')
        else if (acts.includes('cross')) sim.command(a.id, 'cross')
        else if (acts.includes('handoff')) sim.command(a.id, 'handoff')
      }
      sim.step(10)
    }

    const r = sim.state.stats.report!
    expect(r.totals.score).toBe(sim.state.stats.score)
    expect(r.flights.reduce((s, f) => s + f.scoreDelta, 0)).toBe(sim.state.stats.score)
    expect(r.decisions.length).toBeGreaterThan(0)
    expect(r.flow.length).toBeGreaterThanOrEqual(4)

    const bd = summarizeScoreBreakdown(r)
    expect(bd.net).toBe(sim.state.stats.score)
    expect(flightScoreTable(r, 'all').length).toBe(r.flights.length)
    expect(flowKpis(r).sampleCount).toBe(r.flow.length)

    // Telemetry export includes JSON-safe matchReport
    const telemetry = sim.exportTelemetry() as { matchReport: typeof r }
    expect(JSON.parse(JSON.stringify(telemetry.matchReport))).toEqual(r)

    // Save/load preserves full report
    const saved = JSON.parse(JSON.stringify(sim.exportSave!()))
    const restored = createSimulation(saved.options)
    expect(restored.loadSave!(saved)).toBe(true)
    expect(restored.state.stats.report!.totals.score).toBe(restored.state.stats.score)

    // Rewind stays consistent
    if (sim.state.canRewind) {
      expect(sim.rewind()).toBe(true)
      const afterRewind = sim.state.stats.report!
      expect(afterRewind.totals.score).toBe(sim.state.stats.score)
      expect(afterRewind.flights.reduce((s, f) => s + f.scoreDelta, 0)).toBe(sim.state.stats.score)
      expect(new Set(afterRewind.decisions.map(d => d.id)).size).toBe(afterRewind.decisions.length)
    }

    sim.dispose?.()
    restored.dispose?.()
  })
})
