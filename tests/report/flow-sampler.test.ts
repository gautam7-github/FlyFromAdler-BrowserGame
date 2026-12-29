import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import { MATCH_REPORT_CAPS } from '../../src/model/report/types'
import { recordFlowTick, sampleFlow } from '../../src/model/report/flow-sampler'

describe('flow sampler', () => {
  it('returns zeroed balanced sample on cold-start empty field', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'FLOW0', traffic: 0, emptyStart: true })
    const { sample, congestion } = sampleFlow(sim.state, 50)
    expect(sample.at).toBe(0)
    expect(sample.arrivalsQueueDepth).toBe(0)
    expect(sample.departuresWaiting).toBe(0)
    expect(sample.holdShortCount).toBe(0)
    expect(sample.taxiingCount).toBe(0)
    expect(sample.finalCount).toBe(0)
    expect(sample.occupiedRunways).toBe(0)
    expect(congestion.bottleneck).toBe('BALANCED')
    sim.dispose?.()
  })

  it('produces identical flow sequences for the same seed and stays within cap', () => {
    const run = () => {
      const sim = createSimulation({ airport: 'ADLER', seed: 'FLOWDET', traffic: 1 })
      for (let i = 0; i < 6; i++) sim.step(15)
      const flow = structuredClone(sim.state.stats.report?.flow ?? [])
      const counts = structuredClone(sim.state.stats.report?.bottleneckCounts)
      sim.dispose?.()
      return { flow, counts }
    }
    const a = run()
    const b = run()
    expect(a).toEqual(b)
    expect(a.flow.length).toBeGreaterThanOrEqual(4)
    expect(a.flow.length).toBeLessThanOrEqual(MATCH_REPORT_CAPS.flow)
  })

  it('enforces bounded ring buffer when sampled past cap', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'FLOWCAP', traffic: 0, emptyStart: true })
    for (let i = 0; i < MATCH_REPORT_CAPS.flow + 20; i++) recordFlowTick(sim.state, 50)
    expect(sim.state.stats.report!.flow.length).toBe(MATCH_REPORT_CAPS.flow)
    sim.dispose?.()
  })
})
