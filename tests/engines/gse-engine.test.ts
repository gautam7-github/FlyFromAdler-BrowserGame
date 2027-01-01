import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'

describe('Dedicated GSE Hangar, Debagging & Fuel Truck Engine', () => {
  it('initializes 9 ADLER midfield GSE depots with conserved baggage, fuel, and tug fleet', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'GSECON01', mode: 'sandbox' })
    const gse = sim.state.gse!
    expect(gse.hangars.map(h => h.id)).toEqual([
      'DEPOT-AN', 'DEPOT-AS', 'DEPOT-BN', 'DEPOT-BS', 'DEPOT-CN', 'DEPOT-CS',
      'DEPOT-CATER', 'DEPOT-REMOTE', 'FUEL-DEPOT',
    ])
    expect(gse.roads.length).toBeGreaterThanOrEqual(10)
    expect(gse.vehicles.filter(v => v.kind === 'BAGGAGE').length).toBeGreaterThanOrEqual(30)
    expect(gse.vehicles.filter(v => v.kind === 'FUEL').length).toBe(30)
    expect(gse.vehicles.filter(v => v.kind === 'TUG').length).toBe(31)
    expect(gse.vehicles.some(v => v.role === 'DEICE_RIG')).toBe(true)
    expect(gse.vehicles.every(v => v.state === 'PARKED_IN_HANGAR')).toBe(true)
  })

  it('pre-assigns a terminal-affinity gate to arriving flights and dispatches baggage & fuel trucks from the nearest ADLER depot before arrival', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'GSETIME1', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    expect(arr.stand).toBeTruthy()

    arr.state = 'TAXI_IN'
    arr.z = 0
    arr.distance = 0
    // Place arrival near its assigned Pier B midfield stand so it enters the nearby depot's pre-stage window.
    const standNode = sim.state.gse ? { x: -576, y: 200 } : { x: -1900, y: 50 }
    arr.x = standNode.x - 140
    arr.y = standNode.y
    arr.gs = 8

    for (let i = 0; i < 45; i++) sim.step(1)

    const gse = sim.state.gse!
    const bagTruck = gse.vehicles.find(v => v.kind === 'BAGGAGE' && v.flightId === arr.id)
    const fuelTruck = gse.vehicles.find(v => v.kind === 'FUEL' && v.flightId === arr.id)

    expect(bagTruck).toBeDefined()
    expect(fuelTruck).toBeDefined()
    expect(['DISPATCHED', 'STAGED_AT_STAND']).toContain(bagTruck!.state)
    expect(['DISPATCHED', 'STAGED_AT_STAND']).toContain(fuelTruck!.state)

    // Allow real cornering deceleration along ADLER service roads to complete arrival at stand.
    for (let i = 0; i < 240; i++) sim.step(1)
    expect(['STAGED_AT_STAND', 'DEBOARDING_BAGS', 'LOADING_BAGS']).toContain(bagTruck!.state)
    expect(['STAGED_AT_STAND', 'FUELING']).toContain(fuelTruck!.state)

    arr.state = 'PARKED_AT_STAND'
    arr.beacon = false
    sim.step(2)
    expect(['DEBOARDING_BAGS', 'LOADING_BAGS']).toContain(bagTruck!.state)
    expect(fuelTruck!.state).toBe('FUELING')

    // Volume-based B772 hydrant fueling (48,000 L @ 3,200 L/min = 900 s at 1x) finishes within 960 s.
    for (let i = 0; i < 960; i++) sim.step(1)
    expect(['RETURNING', 'PARKED_IN_HANGAR'].includes(bagTruck!.state) || bagTruck!.flightId !== arr.id).toBe(true)
    expect(['RETURNING', 'PARKED_IN_HANGAR'].includes(fuelTruck!.state) || fuelTruck!.flightId !== arr.id).toBe(true)

    expect(gse.vehicles.length).toBe(115)
  }, 30000)

  it('routes ADLER depot GSE via service roads without crossing either active runway', async () => {
    const { adlerAirport } = await import('../../src/model')
    const airside = adlerAirport.airside
    const depot = airside.hangars.find(h => h.id === 'DEPOT-AN')!
    const stand = adlerAirport.data.graph.nodes.find(n => n.id === 'A12')!
    const standStaging = { x: stand.x, y: stand.y }
    const toStand = airside.routeGseToStand(depot, stand.id, standStaging)
    const toHangar = airside.routeGseToHangar(standStaging, stand.id, depot)
    const runways = airside.exclusionZones.filter(z => z.kind === 'RUNWAY_SURFACE')

    expect(toStand.length).toBeGreaterThan(0)
    expect(toHangar.length).toBeGreaterThan(0)
    const insideAnyRunway = (p: { x: number; y: number }) =>
      runways.some(r => p.x > r.minX && p.x < r.maxX && p.y > r.minY && p.y < r.maxY)
    expect(toStand.some(insideAnyRunway)).toBe(false)
    expect(toHangar.some(insideAnyRunway)).toBe(false)
  })
})
