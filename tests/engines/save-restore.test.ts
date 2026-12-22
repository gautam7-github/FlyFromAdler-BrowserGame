import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import { AUTOSAVE_INTERVAL_MS } from '../../src/controller/core'

describe('On-Demand Save & 5-Minute Real-World Autosave', () => {
  it('configures real-world autosave interval to exactly 5 minutes (300,000 ms)', () => {
    expect(AUTOSAVE_INTERVAL_MS).toBe(5 * 60 * 1000)
  })

  it('exports and restores a complete simulation shift losslessly via JSON round-trip', () => {
    const simA = createSimulation({ airport: 'EGLL', seed: 'SAVE1234', mode: 'shift', duration: 30 })
    simA.step(25)

    const saved = simA.exportSave!()
    const serialized = JSON.parse(JSON.stringify(saved))

    const simB = createSimulation(serialized.options)
    expect(simB.loadSave!(serialized)).toBe(true)

    expect(simB.state.time).toBeCloseTo(simA.state.time, 4)
    expect(simB.state.zulu).toBeCloseTo(simA.state.zulu, 4)
    expect(simB.state.seed).toBe('SAVE1234')
    expect(simB.state.aircraft.map(a => [a.id, a.state, a.stand])).toEqual(
      simA.state.aircraft.map(a => [a.id, a.state, a.stand])
    )

    // Both simulations continue stepping cleanly after restore
    simB.step(5)
    expect(simB.state.time).toBeGreaterThan(simA.state.time)
  })
})
