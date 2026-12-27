import { describe, expect, it } from 'vitest'
import { createSimulation, createPreStagedTestSimulation } from '../../src/model'

describe('GateEngine & AirportBrain 3-Tier Architecture', () => {
  it('initializes all ALDER stands and remote bays in SimState.gates with exact physical bridge counts', () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'GATE0001' })
    const gates = sim.state.gates?.gates
    expect(gates).toBeDefined()
    const allGates = Object.values(gates!)
    expect(allGates.length).toBe(114)

    // Dual-bridge widebody contact stands always have installedBridges === 2 and 2 JetbridgeArm entries
    const dualStands = allGates.filter(g => g.installedBridges === 2)
    expect(dualStands.length).toBeGreaterThanOrEqual(6)
    for (const g of dualStands) {
      expect(g.bridges).toHaveLength(2)
      expect(g.bridges[0].door).toBe('L1')
      expect(g.bridges[1].door).toBe('L2')
    }

    // Remote bays have 0 jetbridges
    const remoteBays = allGates.filter(g => g.remoteOps)
    expect(remoteBays.length).toBeGreaterThan(0)
    for (const r of remoteBays) {
      expect(r.installedBridges).toBe(0)
      expect(r.bridges).toHaveLength(0)
    }
  })

  it('never collapses a dual-bridge stand into a single bridge when a narrowbody parks', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'GATE0002', mode: 'sandbox' })
    const gates = sim.state.gates!.gates

    // Find a dual-bridge stand
    const dualGate = Object.values(gates).find(g => g.installedBridges === 2 && !g.occupiedBy && !g.reservedBy)!
    expect(dualGate).toBeDefined()

    // Find or configure a narrowbody parked at that dual-bridge stand during DEBOARDING
    const narrowbody = sim.state.aircraft.find(a => a.wake === 'M')
    expect(narrowbody).toBeDefined()
    narrowbody!.stand = dualGate.standId
    narrowbody!.nodeId = dualGate.standId
    narrowbody!.state = 'PARKED_AT_STAND'
    narrowbody!.rampStage = 'DEBOARDING'
    narrowbody!.rampSince = sim.state.time
    narrowbody!.rampUntil = sim.state.time + 120

    sim.step(1)

    const updated = sim.state.gates!.gates[dualGate.standId]
    // Physical invariant: STILL 2 bridges!
    expect(updated.installedBridges).toBe(2)
    expect(updated.bridges).toHaveLength(2)

    // Arm 0 (L1) docks to the narrowbody; Arm 1 (L2) stays visibly retracted at its rotunda
    expect(updated.bridges[0].active).toBe(true)
    expect(updated.bridges[0].state).toBe('DOCKED')
    expect(updated.bridges[0].extension).toBe(1)

    expect(updated.bridges[1].active).toBe(false)
    expect(updated.bridges[1].state).toBe('RETRACTED')
    expect(updated.bridges[1].extension).toBe(0)
  })

  it('docks both L1 and L2 bridges for a widebody at a dual-bridge stand and retracts them cleanly', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'GATE0003', mode: 'sandbox' })
    const gates = sim.state.gates!.gates
    const dualGate = Object.values(gates).find(g => g.installedBridges === 2 && !g.occupiedBy && !g.reservedBy)!

    // Ensure we have a widebody aircraft
    const wide = sim.state.aircraft[0]
    wide.wake = 'H'
    wide.type = 'B77W'
    wide.stand = dualGate.standId
    wide.nodeId = dualGate.standId
    wide.state = 'PARKED_AT_STAND'
    wide.rampStage = 'BOARDING_AND_LOAD'
    wide.rampSince = sim.state.time
    wide.rampUntil = sim.state.time + 120

    sim.step(1)

    const docked = sim.state.gates!.gates[dualGate.standId]
    expect(docked.bridges).toHaveLength(2)
    expect(docked.bridges[0].state).toBe('DOCKED')
    expect(docked.bridges[0].extension).toBe(1)
    expect(docked.bridges[1].state).toBe('DOCKED')
    expect(docked.bridges[1].extension).toBe(1)

    // Transition to READY_FOR_PUSHBACK — both bridges must be retracted
    wide.rampStage = 'READY_FOR_PUSHBACK'
    sim.step(1)

    const ready = sim.state.gates!.gates[dualGate.standId]
    expect(ready.status).toBe('READY')
    expect(ready.bridges[0].state).toBe('RETRACTED')
    expect(ready.bridges[0].extension).toBe(0)
    expect(ready.bridges[1].state).toBe('RETRACTED')
    expect(ready.bridges[1].extension).toBe(0)
  })

  it('maintains deterministic AirportBrain state across identical seeds', () => {
    const a = createSimulation({ airport: 'ALDER', seed: 'BRAIN999' })
    const b = createSimulation({ airport: 'ALDER', seed: 'BRAIN999' })
    a.step(15)
    b.step(15)

    expect(a.state.aircraft.map(x => [x.callsign, x.stand, x.state, x.rampStage])).toEqual(
      b.state.aircraft.map(x => [x.callsign, x.stand, x.state, x.rampStage])
    )
    expect(a.state.gates).toEqual(b.state.gates)
  })
})
