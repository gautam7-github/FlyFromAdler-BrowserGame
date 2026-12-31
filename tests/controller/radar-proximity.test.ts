import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, type Aircraft } from '../../src/model'
import { FT, NM } from '../../src/model/flight/physics'
import { computeRadarProximity } from '../../src/controller/radarProximity'

function cloneAirborne(base: Aircraft, patch: Partial<Aircraft>): Aircraft {
  return {
    ...structuredClone(base),
    state: 'APPROACH',
    kind: 'arrival',
    type: 'A320',
    runway: '26R',
    z: 3000 * FT,
    x: 10000,
    y: 1300,
    distance: 6 * NM,
    emergency: '',
    ...patch,
  }
}

describe('computeRadarProximity (CAP 493 / safety-engine parity)', () => {
  it('does not flag vertically stacked aircraft separated by >= 1000 ft', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'PRX-V1' })
    const base = sim.state.aircraft[0]
    const a = cloneAirborne(base, { id: 'P1', callsign: 'AAA1', z: 3000 * FT, x: 10000, y: 1300 })
    const b = cloneAirborne(base, { id: 'P2', callsign: 'BBB2', z: 4050 * FT, x: 10500, y: 1300 })
    sim.state.aircraft = [a, b]
    const res = computeRadarProximity(sim.state)
    expect(res.pairs).toHaveLength(0)
    expect(res.breachIds.size).toBe(0)
  })

  it('does not breach legal VMC parallel approaches on distinct runways', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ADLER',
      seed: 'PRX-P1',
      weather: { windDir: 260, windSpeed: 8, visibility: 10000, ceiling: 4000 },
    })
    const base = sim.state.aircraft[0]
    const r26R = sim.state.runways.find(r => r.id === '26R')!
    const r26L = sim.state.runways.find(r => r.id === '26L')!
    const a = cloneAirborne(base, {
      id: 'P1',
      runway: '26R',
      x: r26R.start.x + 5 * NM,
      y: r26R.start.y,
      track: r26R.heading,
      distance: 5 * NM,
      z: 1600 * FT,
      state: 'FINAL',
    })
    const b = cloneAirborne(base, {
      id: 'P2',
      runway: '26L',
      x: r26L.start.x + 6.6 * NM,
      y: r26L.start.y,
      track: r26L.heading,
      distance: 6.6 * NM,
      z: 1600 * FT,
      state: 'FINAL',
    })
    sim.state.aircraft = [a, b]
    const res = computeRadarProximity(sim.state)
    expect(res.breachIds.size).toBe(0)
  })

  it('flags co-altitude < 3 NM same-runway pair as a breach', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'PRX-B1' })
    const base = sim.state.aircraft[0]
    const a = cloneAirborne(base, { id: 'P1', runway: '26R', x: 8000, y: 1300, z: 2000 * FT })
    const b = cloneAirborne(base, { id: 'P2', runway: '26R', x: 8000 + 2.4 * NM, y: 1300, z: 2000 * FT })
    sim.state.aircraft = [a, b]
    const res = computeRadarProximity(sim.state)
    expect(res.breachIds.has('P1')).toBe(true)
    expect(res.breachIds.has('P2')).toBe(true)
  })

  it('ignores aircraft below towerAirborne altitude', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'PRX-G1' })
    const base = sim.state.aircraft[0]
    const a = cloneAirborne(base, { id: 'P1', state: 'TAKEOFF_ROLL', z: 20 * FT, x: 1000, y: 1300 })
    const b = cloneAirborne(base, { id: 'P2', state: 'TAKEOFF_ROLL', z: 25 * FT, x: 1500, y: 1300 })
    sim.state.aircraft = [a, b]
    const res = computeRadarProximity(sim.state)
    expect(res.pairs).toHaveLength(0)
  })
})
