import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'

describe('decision log instrumentation', () => {
  it('records accepted commands once and rejected commands with resultMessage', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'DEC001', mode: 'sandbox', difficulty: 'practice' })
    const report = sim.state.stats.report!
    const flight = sim.state.aircraft.find(a => sim.actions(a.id).includes('pushback'))!

    const okRes = sim.command(flight.id, 'pushback')
    expect(okRes.ok).toBe(true)
    const accepted = report.decisions.filter(d => d.flightId === flight.id && d.action === 'pushback')
    expect(accepted.length).toBe(1)
    expect(accepted[0].outcome).toBe('accepted')
    expect(accepted[0].callsign).toBe(flight.callsign)

    // Issuing a second command while readback is pending must be rejected and logged.
    const rejRes = sim.command(flight.id, 'takeoff')
    expect(rejRes.ok).toBe(false)
    const rejected = report.decisions.filter(d => d.flightId === flight.id && d.action === 'takeoff')
    expect(rejected.length).toBe(1)
    expect(rejected[0].outcome).toBe('rejected')
    expect(rejected[0].resultMessage).toBe(rejRes.message)

    // Flight line decision counter tracks every logged command for that flight.
    const line = report.flights.find(f => f.flightId === flight.id)
    expect(line).toBeDefined()
    expect(line!.decisionCount).toBe(2)

    sim.dispose?.()
  })
})
