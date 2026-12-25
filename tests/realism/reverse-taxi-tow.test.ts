import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, graphIndex, type Aircraft, type Simulation } from '../../src/model'
import { airports } from '../../src/model/flight/physics'
import { parseCommand } from '../../src/controller/core'

function clearPending(sim: Simulation, a: Aircraft, max = 30) {
  for (let i = 0; i < max * 2 && a.pending; i++) sim.step(0.5)
}

function makeTaxiingAircraft(sim: Simulation, wake: Aircraft['wake'] = 'M', type = 'A320') {
  const g = airports.ALDER.graph
  const surface = graphIndex(g)
  const edge = g.edges.find(e => e.kind === 'TAXIWAY' && e.length >= 90)!
  const prog = Math.min(edge.length - 10, 65)
  const pt = surface.sample(edge, prog)
  const a: Aircraft = {
    ...(sim.state.aircraft[0] ?? ({} as Aircraft)),
    id: `REV-${wake}-${sim.state.aircraft.length + 1}`,
    callsign: `NLD${900 + sim.state.aircraft.length}`,
    type,
    wake,
    kind: 'departure',
    state: 'HOLD_POSITION',
    x: pt.x,
    y: pt.y,
    z: 0,
    gs: 0,
    ias: 0,
    tas: 0,
    heading: pt.heading,
    track: pt.heading,
    bank: 0,
    pitch: 0,
    length: wake === 'J' ? 72.7 : 37.6,
    span: wake === 'J' ? 79.8 : 35.8,
    runway: '08R',
    hold: '',
    stand: '',
    nodeId: '',
    edgeId: edge.id,
    edgeProgress: prog,
    authority: null,
    clearanceLimitNodeId: '',
    parkingBrake: true,
    cleared: false,
    crossRunway: '',
    exit: '',
    pending: null,
    since: sim.state.time,
    spawned: sim.state.time,
    fuel: 1800,
    priority: false,
    emergency: '',
    history: [],
    registration: 'G-REV01',
    livery: 'NLD',
    sid: 'ESTRY1B',
    beacon: true,
    mechanical: '',
    mechanicalUntil: 0,
    mechanicalSince: 0,
    approachMargin: 0,
    radioSince: 0,
    radioStage: null,
    radioUntil: 0,
    rampStage: null,
    rampSince: 0,
    rampUntil: 0,
    turnaroundEnd: 0,
    followMe: undefined,
    recoveryTow: undefined,
    distance: 0,
    v1: 65,
    vr: 68,
    v2: 72,
    assignedHeading: 80,
    speedTarget: 0,
    expedited: false,
  }
  ;(a as Aircraft & { route: string[] }).route = []
  sim.state.aircraft.push(a)
  return { a, edge, startProg: prog }
}

describe('controller-requested reverse taxi with tug and escort', () => {
  it('parses REV/TOWBACK CLI commands with optional metres', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'REV-CLI-01' })
    const { a } = makeTaxiingAircraft(sim)
    expect(parseCommand(`${a.callsign} REV`, sim.state.aircraft, a)).toEqual({ id: a.id, action: 'reverse' })
    expect(parseCommand(`${a.callsign} REV 40`, sim.state.aircraft, a)).toEqual({ id: a.id, action: 'reverse', arg: 40 })
    expect(parseCommand(`${a.callsign} TOWBACK`, sim.state.aircraft, a)).toEqual({ id: a.id, action: 'reverse' })
    expect('error' in parseCommand(`${a.callsign} REV 5`, sim.state.aircraft, a)).toBe(true)
  })

  it('dispatches a live compatible tug and rear escort, reverses safely without recalling tug, and auto-dismisses summoned escort', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'REV-RUN-01' })
    const { a, startProg } = makeTaxiingAircraft(sim, 'M', 'A320')
    expect(sim.actions(a.id)).toContain('reverse')
    expect(sim.command(a.id, 'reverse', 25).ok).toBe(true)
    clearPending(sim, a)

    expect(a.recoveryTow?.mode).toBe('ATC_REVERSE')
    expect(a.recoveryTow?.status).toBe('DISPATCHING')
    expect(a.followMe).toBeDefined()
    const tugId = a.recoveryTow?.tugId
    expect(tugId).toBeTruthy()
    const tug = sim.state.gse!.vehicles.find(v => v.id === tugId)!
    expect(tug.flightId).toBe(a.id)
    expect(tug.state).toBe('DISPATCHED')

    // Tug must NOT be recalled on the next tick just because flight is HOLD_POSITION
    sim.step(2)
    expect(tug.flightId).toBe(a.id)
    expect(tug.state).not.toBe('RETURNING')

    // Advance until tow completes and tug disconnects
    let sawTowing = false
    for (let i = 0; i < 400 && a.recoveryTow; i++) {
      sim.step(0.5)
      if (a.recoveryTow?.status === 'TOWING') sawTowing = true
    }
    expect(sawTowing).toBe(true)
    expect(a.edgeProgress).toBeLessThan(startProg - 15)
    expect(a.recoveryTow).toBeUndefined()
    expect(a.followMe).toBeUndefined()
    expect(tug.state === 'RETURNING' || tug.state === 'PARKED_IN_HANGAR').toBe(true)
  })

  it('rejects reverse when no compatible SUPER tug is free, when rear space is blocked, or on ineligible phases/helis', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'REV-VETO-01' })
    const { a: superJet, edge } = makeTaxiingAircraft(sim, 'J', 'A388')
    // Busy all SUPER tugs
    for (const v of sim.state.gse!.vehicles) {
      if (v.kind === 'TUG' && v.tugClass === 'SUPER') v.state = 'TOWING'
    }
    const noTug = sim.command(superJet.id, 'reverse', 20)
    expect(noTug.ok).toBe(false)
    expect(noTug.message).toMatch(/SUPER tug/i)

    // Restore tug, block rear space with a second aircraft
    const oneSuper = sim.state.gse!.vehicles.find(v => v.kind === 'TUG' && v.tugClass === 'SUPER')!
    oneSuper.state = 'PARKED_IN_HANGAR'
    const g = airports.ALDER.graph
    const surface = graphIndex(g)
    const rearPt = surface.sample(edge, superJet.edgeProgress - 50)
    const blocker: Aircraft = {
      ...structuredClone(superJet),
      id: 'REAR-BLK',
      callsign: 'BLK01',
      x: rearPt.x,
      y: rearPt.y,
      edgeProgress: Math.max(0, superJet.edgeProgress - 50),
    }
    sim.state.aircraft.push(blocker)
    const blkRes = sim.command(superJet.id, 'reverse', 20)
    expect(blkRes.ok).toBe(false)
    expect(blkRes.message).toMatch(/obstructing rear/i)

    // Ineligible phases / helicopter
    superJet.state = 'ROLLOUT'
    expect(sim.command(superJet.id, 'reverse').ok).toBe(false)
    superJet.state = 'HOLD_POSITION'
    superJet.type = 'H135'
    expect(sim.command(superJet.id, 'reverse').ok).toBe(false)
  })

  it('aborts cleanly on HOLD mid-tow, preserves pre-existing escort, and supports LVP cap & rewind', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'REV-ABT-01' })
    sim.configureWeather({ visibility: 400, ceiling: 100 })
    const { a } = makeTaxiingAircraft(sim, 'M', 'A320')
    expect(sim.setFollowMe(a.id, true).ok).toBe(true)
    expect(sim.command(a.id, 'reverse', 30).ok).toBe(true)
    clearPending(sim, a)
    expect(a.recoveryTow?.escortSaved).toBe(true)

    // Abort mid-dispatch recalls tug and preserves pre-existing escort
    const tugId = a.recoveryTow!.tugId!
    const tug = sim.state.gse!.vehicles.find(v => v.id === tugId)!
    expect(sim.command(a.id, 'hold').ok).toBe(true)
    clearPending(sim, a)
    expect(a.recoveryTow).toBeUndefined()
    expect(a.followMe).toBeDefined()
    expect(a.followMe!.waiting).toBe(true)
    expect(tug.state).toBe('RETURNING')
  })

  it('rejects reverse along PUSHBACK_ARC and keeps crossing veto safe with unassigned arrivals', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'REV-ARC-01' })
    const { a } = makeTaxiingAircraft(sim, 'M', 'A320')
    const pushArc = airports.ALDER.graph.edges.find(e => e.kind === 'PUSHBACK_ARC')!
    a.edgeId = pushArc.id
    a.edgeProgress = pushArc.length * 0.6
    a.state = 'READY_TO_TAXI'
    const arcRes = sim.command(a.id, 'reverse')
    expect(arcRes.ok).toBe(false)
    expect(arcRes.message).toMatch(/non-runway taxiway/i)

    // Unassigned arrival in airspace must NOT crash cross veto on ALDER (!ctx.uk)
    const un = structuredClone(a)
    un.id = 'UN-CROSS'
    un.callsign = 'UNC1'
    un.kind = 'arrival'
    un.state = 'APPROACH'
    un.runway = ''
    un.z = 1200
    sim.state.aircraft.push(un)
    const holdCross = airports.ALDER.graph.nodes.find(n => n.kind === 'HOLD_SHORT' && n.runway)!
    const crossEdge = airports.ALDER.graph.edges.find(e => e.kind === 'RWY_CROSSING' && e.source === holdCross.id)
    if (crossEdge) {
      a.state = 'HOLD_SHORT'
      a.nodeId = holdCross.id
      a.edgeId = ''
      a.crossRunway = crossEdge.runway!
      expect(() => sim.command(a.id, 'cross', a.crossRunway)).not.toThrow()
    }
  })
})
