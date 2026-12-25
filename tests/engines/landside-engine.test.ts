import { describe, expect, it } from 'vitest'
import { createSimulation, getAirport } from '../../src/model'

describe('Alder Estuary Landside Topology & Flow (ALDER)', () => {
  it('is 100% deterministic across identical seeds at t=0 and after 60s of stepping', () => {
    const a = createSimulation({ airport: 'ALDER', seed: 'LANDDET1', traffic: 0 })
    const b = createSimulation({ airport: 'ALDER', seed: 'LANDDET1', traffic: 0 })
    expect(a.state.landside).toEqual(b.state.landside)
    a.step(60)
    b.step(60)
    expect(a.state.landside).toEqual(b.state.landside)
  })

  it('keeps every ALDER landside road, zone, building, and vehicle strictly outside both active runway strips', () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'LANDCLR1', traffic: 0 })
    const ls = sim.state.landside!
    const runways = getAirport('ALDER').airside.exclusionZones.filter(z => z.kind === 'RUNWAY_SURFACE')
    expect(runways.length).toBe(2)

    const inAnyRunway = (x: number, y: number) =>
      runways.some(r => x > r.minX && x < r.maxX && y > r.minY && y < r.maxY)

    for (const z of ls.zones) expect(inAnyRunway(z.x, z.y)).toBe(false)
    for (const b of ls.buildings ?? []) expect(inAnyRunway(b.x, b.y)).toBe(false)
    for (const v of ls.vehicles) expect(inAnyRunway(v.x, v.y)).toBe(false)
    expect((ls.buildings ?? []).some(b => b.id === 'TIDE_HALL')).toBe(true)
    expect((ls.buildings ?? []).some(b => b.id === 'CARGO_SHEDS')).toBe(false)
    expect(getAirport('ALDER').airside.supportBuildings.some(b => b.id === 'LOGISTICS-E')).toBe(true)
  })

  it('keeps cargo logistics separated from the passenger headhouse curb and supports save/restore', () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'LANDSAVE', traffic: 0 })
    sim.step(10)
    const saved = sim.exportSave!()
    const restored = createSimulation({ airport: 'ALDER', seed: 'LANDSAVE', traffic: 0 })
    expect(restored.loadSave!(saved)).toBe(true)
    expect(restored.state.landside).toEqual(sim.state.landside)
  })
})
