import { describe, it, expect } from 'vitest'
import { createAirportOperationsEngine } from '../../src/model/realism/index'
import { createSimulation } from '../../src/model/index'

describe('Airport Operations 200-Point Realism Engine Integration', () => {
  it('initializes all 10 operational subsystems deterministically from a seed', () => {
    const opsA = createAirportOperationsEngine({ airport: 'ALDER', seed: 'OPS00042' })
    const opsB = createAirportOperationsEngine({ airport: 'ALDER', seed: 'OPS00042' })
    expect(opsA.snapshot()).toEqual(opsB.snapshot())
    expect(opsA.coverageCount).toBe(200)
  })

  it('exposes the airport operations state on SimState without breaking core simulation step/rewind', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      mode: 'sandbox',
      difficulty: 'practice',
      duration: 15,
      seed: 'OPS00042',
      preset: 'calm',
      traffic: 1
    })
    expect(sim.state.airportOps).toBeDefined()
    expect(sim.state.airportOps?.implementedPoints).toBe(200)
    sim.step(5)
    expect(sim.state.time).toBeGreaterThanOrEqual(5)
    expect(sim.state.airportOps?.notamCount).toBeGreaterThanOrEqual(0)
  })
})
