import { describe, expect, it } from 'vitest'
import { createFlightTraceEngine, getAirlineTailDataUri } from '../../src/model/engines/flight-trace-engine'
import type { Aircraft } from '../../src/model/types'

function mockAc(overrides: Partial<Aircraft> = {}): Aircraft {
  return {
    id: 'ac-1',
    callsign: 'KLM1625',
    x: 20000,
    y: 0,
    z: 1200,
    gs: 95,
    ias: 90,
    distance: 20000,
    state: 'APPROACH',
    spawned: 10,
    history: [],
    ...overrides,
  } as Aircraft
}

describe('flight trace engine', () => {
  it('preserves first contact across long flights and compaction', () => {
    const engine = createFlightTraceEngine(20)
    for (let i = 0; i < 60; i++) {
      engine.sync([mockAc({ x: 20000 - i * 300, distance: 20000 - i * 300, state: i > 30 ? 'FINAL' : 'APPROACH' })], 10 + i * 5)
    }
    const tr = engine.get('ac-1')!
    expect(tr.samples.length).toBeLessThanOrEqual(20)
    expect(tr.samples[0].x).toBe(20000)
    expect(tr.samples[tr.samples.length - 1].x).toBe(20000 - 59 * 300)
    expect(tr.samples.some(p => p.isPhaseChange && p.phase === 'FINAL')).toBe(true)
  })

  it('clears future-stale traces on rewind and round-trips snapshots', () => {
    const engine = createFlightTraceEngine()
    engine.sync([mockAc({ x: 18000 })], 100)
    const snap = engine.snapshot()
    engine.sync([mockAc({ x: 12000 })], 50) // rewind
    expect(engine.get('ac-1')!.samples.length).toBe(1)
    engine.hydrate(snap)
    expect(engine.get('ac-1')!.samples[0].x).toBe(18000)
  })

  it('builds safe data URIs for airline tailfin SVGs', () => {
    const uri = getAirlineTailDataUri(k => (k === 'airlines/tail-klm' ? '<svg/>' : undefined), 'KLM1625')
    expect(uri).toBe('data:image/svg+xml;charset=utf-8,%3Csvg%2F%3E')
    expect(getAirlineTailDataUri(() => undefined, 'ZZZ999')).toBeUndefined()
  })
})
