import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import { initTrafficConfig } from '../../src/model/ops/init-traffic'

describe('Public cold start default & warm test fixture separation', () => {
  it('starts every new public shift cold with normal traffic enabled, then brings the first aircraft in airborne', () => {
    expect(initTrafficConfig.enabled).toBe(false)

    // Default public shift: normal traffic enabled (no emptyStart, no traffic: 0).
    const sim = createSimulation({ airport: 'ADLER', mode: 'shift', seed: 'COLDSHIFT1', traffic: 1 })

    // Tick 0 must be completely cold: zero aircraft, zero active apron/GSE jobs, zero airside units.
    expect(sim.state.time).toBe(0)
    expect(sim.state.aircraft.length).toBe(0)
    expect(sim.state.gse?.vehicles.length).toBeGreaterThan(0)
    expect(sim.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR' && !v.flightId)).toBe(true)
    expect(sim.state.airside?.vehicles.length ?? 0).toBe(0)

    // Step forward with normal traffic enabled until the first aircraft arrives.
    for (let i = 0; i < 60 && sim.state.aircraft.length === 0; i++) {
      sim.step(0.5)
    }

    expect(sim.state.aircraft.length).toBeGreaterThanOrEqual(1)
    const first = sim.state.aircraft[0]
    expect(first.kind).toBe('arrival')
    expect(first.z).toBeGreaterThan(0)
    expect(first.state).toBe('APPROACH')
  })

  it('keeps traffic: 0 and emptyStart: true as a separate no-feed check', () => {
    const zero = createSimulation({ airport: 'ADLER', seed: 'INITTRF2', traffic: 0 })
    zero.step(20)
    expect(zero.state.aircraft.length).toBe(0)
    expect(zero.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR')).toBe(true)

    const empty = createSimulation({ airport: 'ADLER', seed: 'INITTRF3', traffic: 1, emptyStart: true })
    expect(empty.state.aircraft.length).toBe(0)
    expect(empty.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR')).toBe(true)
    empty.step(20)
    // With traffic: 1 enabled, arrivals still feed in airborne after tick 0.
    expect(empty.state.aircraft.length).toBeGreaterThanOrEqual(1)
    expect(empty.state.aircraft[0].z).toBeGreaterThan(0)
  })

  it('keeps warm pre-staged traffic available as a test-only fixture', () => {
    const fixture = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'WARMFIX1', traffic: 1 })
    expect(fixture.state.aircraft.length).toBeGreaterThan(0)
  })
})
