import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'

describe('Dedicated 8-Engine Simulation Kernel (ADLER)', () => {
  it('runs deterministic seeded simulation identically across two independent instances', () => {
    const a = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'ENGINES1', mode: 'sandbox' })
    const b = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'ENGINES1', mode: 'sandbox' })

    for (let i = 0; i < 120; i++) {
      a.step(0.5)
      b.step(0.5)
    }

    expect(a.state.time).toBe(b.state.time)
    expect(a.state.aircraft.map(x => [x.id, x.state, Math.round(x.x), Math.round(x.y)])).toEqual(
      b.state.aircraft.map(x => [x.id, x.state, Math.round(x.x), Math.round(x.y)])
    )
    expect(a.state.weather.atis).toBe(b.state.weather.atis)
    expect(a.state.stats.score).toBe(b.state.stats.score)
  })

  it('supports Arrivals, Departures, Surface, Airport Ops, Weather, Comms, Safety, and Session Rewind seamlessly', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'ENGINES2', mode: 'sandbox', traffic: 1, emptyStart: true })
    expect(sim.state.aircraft.length).toBe(0)

    // Arrivals Engine admits first inbound after 8s
    for (let i = 0; i < 100; i++) sim.step(0.1)
    expect(sim.state.aircraft.length).toBe(1)
    const arr = sim.state.aircraft[0]
    expect(arr.kind).toBe('arrival')

    // Weather Engine updates ATIS & wind cleanly in sandbox
    const wxRes = sim.configureWeather({ windDir: 270, windSpeed: 12, surface: 'WET' })
    expect(wxRes.ok).toBe(true)
    expect(sim.state.weather.surface).toBe('WET')

    // Comms + Session Command Engine assigns runway then queues landing clearance
    const rwyRes = sim.command(arr.id, 'assign', '26R')
    expect(rwyRes.ok).toBe(true)
    for (let i = 0; i < 200 && arr.pending; i++) sim.step(0.1)
    const cmdRes = sim.command(arr.id, 'land')
    expect(cmdRes.ok).toBe(true)
    expect(arr.pending).toBe('land')

    // Session Engine rewind restores prior state deterministically
    for (let i = 0; i < 40; i++) sim.step(0.1)
    expect(sim.state.canRewind).toBe(true)
    expect(sim.rewind()).toBe(true)
    expect(sim.state.time).toBeLessThan(14)
  })

  it('allows stopping/resuming arriving airplanes and toggling runway off / ARR / DEP / MIX modes', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'RWYCTRL1', mode: 'sandbox', traffic: 1, emptyStart: true })

    // Pause arrivals before first inbound spawns at 8s
    expect(sim.setArrivalsEnabled!(false).ok).toBe(true)
    expect(sim.state.arrivalsPaused).toBe(true)
    for (let i = 0; i < 200; i++) sim.step(0.1)
    expect(sim.state.aircraft.length).toBe(0)

    // Switch runways between CLOSED, ARR, DEP, and MIX
    const [r0, r1] = sim.state.runways
    expect(sim.setRunwayMode!(r0.id, 'CLOSED').ok).toBe(true)
    expect(r0.active).toBe('CLOSED')
    expect(r0.status).toBe('CLOSED')

    expect(sim.setRunwayMode!(r0.id, 'ARR').ok).toBe(true)
    expect(r0.active).toBe('ARR')

    expect(sim.setRunwayMode!(r1.id, 'DEP').ok).toBe(true)
    expect(r1.active).toBe('DEP')

    expect(sim.setRunwayMode!(r1.id, 'MIX').ok).toBe(true)
    expect(r1.active).toBe('MIX')
    expect(sim.setRunwayMode!(r0.id, 'MIX').ok).toBe(false)
    expect(r0.active).toBe('ARR')

    // Independent bidirectional runway ops: flip Northern runway to opposite direction while Southern stays
    sim.configureWeather({ windSpeed: 4, windDir: 270 })
    const origId = sim.state.runways[0].id
    const recipId = sim.state.runways[0].reciprocal
    expect(sim.setRunwayDirection!(origId, recipId).ok).toBe(true)
    expect(sim.state.runways[0].id).toBe(recipId)
    expect(sim.state.runways[1].id).toBe(r1.id)

    // Resume arrivals -> inbound aircraft spawns normally
    expect(sim.setArrivalsEnabled!(true).ok).toBe(true)
    expect(sim.state.arrivalsPaused).toBe(false)
    for (let i = 0; i < 100; i++) sim.step(0.1)
    expect(sim.state.aircraft.length).toBeGreaterThanOrEqual(1)
  })

  it('allows a Super/Heavy departure from East Cargo to taxi and queue even when 08R:D1 is already occupied', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'PRL380T4', mode: 'sandbox', traffic: 1, weather: { windDir: 80, windSpeed: 6 } })
    const departures = sim.state.aircraft.filter(a => a.kind === 'departure')
    expect(departures.length).toBeGreaterThanOrEqual(2)

    const lead = departures[0]
    const heavyDep = departures[1]

    lead.state = 'HOLD_SHORT'
    lead.nodeId = '08R:D1'
    lead.clearanceLimitNodeId = '08R:D1'
    lead.runway = '08R'
    lead.hold = 'D1'
    lead.z = 0

    heavyDep.type = 'A388'
    heavyDep.wake = 'J'
    heavyDep.span = 79.8
    heavyDep.length = 72.7
    heavyDep.state = 'READY_TO_TAXI'
    heavyDep.nodeId = 'LF_E:2367'
    heavyDep.stand = ''
    heavyDep.runway = '08R'
    heavyDep.frequency = 'GND'
    heavyDep.z = 0
    heavyDep.authority = null

    const preview = sim.previewRoute(heavyDep.id)
    expect(preview).not.toBeNull()
    expect(preview!.points.length).toBeGreaterThan(2)

    const res = sim.command(heavyDep.id, 'taxi')
    expect(res.ok).toBe(true)
  })
})
