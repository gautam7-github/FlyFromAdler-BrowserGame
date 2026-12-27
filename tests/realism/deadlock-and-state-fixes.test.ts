import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation } from '../../src/model'
import { NM, FT } from '../../src/model/flight/physics'
import { authorizeAirside, newAirside, tickAirside } from '../../src/model/surface/airside'
import { updateTcasAdvisories, stepTcasVertical } from '../../src/model/brain/tcas'
import { createInitialDeiceState, HOT_DEFAULT_S, stepDeicingSubEngine } from '../../src/model/engines/08-airfield-integrity/winter-deicing-sub'
import { airports } from '../../src/model/flight/physics'
import { graphIndex } from '../../src/model/surface/rails'
import type { Aircraft } from '../../src/model/types'

function cloneJet(overrides: Partial<Aircraft>): Aircraft {
  const donor = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'DONOR001', mode: 'sandbox' })
  const base = donor.state.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135' && a.type !== 'AW139' && a.type !== 'S92')!
  const cloned = {
    ...structuredClone(base),
    type: 'A320',
    wake: 'M' as const,
    length: 37.6,
    span: 35.8,
    pending: null,
    radioStage: null,
    radioUntil: 0,
    rampStage: null,
    emergency: '',
    priority: false,
    cleared: false,
    tcas: undefined,
    ...overrides,
  }
  donor.dispose?.()
  return cloned
}

describe('Deadlock and state-machine regression fixes (P0/P1/P2)', () => {
  it('P0/H2/H3: ARFF stays on standby for airborne emergencies, requires crossing clearance in STANDBY, and preserves REQUEST', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'ARFF0001', mode: 'sandbox', emptyStart: true, traffic: 0 })
    const r = sim.state.runways[0]
    const otherR = sim.state.runways[1]
    const ops = newAirside(sim.state.runways, false)
    const ac = cloneJet({
      id: 'EMG-1',
      callsign: 'ALB911',
      state: 'APPROACH',
      runway: r.id,
      x: r.start.x + Math.sin(r.heading) * 600,
      y: r.start.y + Math.cos(r.heading) * 600,
      z: 2000 * FT,
      gs: 70,
      distance: 1 * NM,
      emergency: 'Engine fire',
      priority: true,
    })
    sim.state.aircraft.push(ac)
    sim.state.time = 10
    tickAirside(ops, sim.state, () => {}, 0.25)
    expect(ops.incident?.phase).toBe('STANDBY')
    // H3: airborne emergency past deadline keeps STANDBY and extends deadline
    ops.incident!.deadline = 50
    sim.state.time = 60
    tickAirside(ops, sim.state, () => {}, 0.25)
    expect(ops.incident!.phase).toBe('STANDBY')
    expect(ops.incident!.deadline).toBeGreaterThan(60)

    // H2: in STANDBY, crossing is NOT exempt from clearToCross
    const fire = ops.vehicles[0]
    fire.stage = 'REQUEST'
    fire.runway = r.id
    expect(authorizeAirside(ops, sim.state, fire.id, () => {})).not.toBe('')
    expect(fire.stage).toBe('REQUEST')

    // H2: REQUEST on separate runway is NOT overwritten when STANDBY deadline triggers ATTENDING
    ac.z = 0
    ac.gs = 0
    ac.state = 'ROLLOUT'
    fire.runway = otherR.id
    ops.incident!.deadline = 50
    sim.state.time = 65
    tickAirside(ops, sim.state, () => {}, 0.25)
    expect(ops.incident!.phase).toBe('ATTENDING')
    expect(fire.stage).toBe('REQUEST')
    expect(fire.runway).toBe(otherR.id)

    // Once ATTENDING on incident runway, incident ARFF unit can cross closed incident runway
    fire.runway = r.id
    expect(authorizeAirside(ops, sim.state, fire.id, () => {})).toBe('')
    expect(fire.stage).toBe('CROSSING')
    sim.dispose?.()
  })

  it('P0: de-icing gates lineup and exposes abort on expired HOT in LINE_UP', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'DEICE001', mode: 'sandbox', emptyStart: true, traffic: 0 })
    const s = sim.state
    s.weather.temperature = -2
    s.weather.surface = 'CONTAMINATED'
    s.deice = createInitialDeiceState()
    s.deice.active = true
    const r = s.runways.find(x => x.active === 'DEP' || x.active === 'MIX') ?? s.runways[0]
    const hold = r.holds[0]
    const dep = cloneJet({
      id: 'DEP-ICE',
      callsign: 'ALB50',
      kind: 'departure',
      state: 'HOLD_SHORT',
      runway: r.id,
      hold: hold.id,
      nodeId: `${r.id}:${hold.id}`,
      z: 0,
      gs: 0,
      x: r.start.x,
      y: r.start.y,
    })
    s.aircraft.push(dep)
    expect(sim.command(dep.id, 'lineup').ok).toBe(false)

    s.deice.slots[dep.id] = {
      flightId: dep.id,
      padNodeId: 'DEICE_PAD',
      stage: 'DONE',
      progress: 1,
      rigIds: [],
      startedAt: 0,
      hotExpiresAt: 10,
    }
    dep.state = 'LINE_UP'
    s.time = HOT_DEFAULT_S
    expect(sim.actions(dep.id)).toContain('abort')

    // H1: non-blocking DEICE_PAD queue allows second jet already at DEICE_PAD to spray
    const pad = { x: 1400 - 4200, y: 3440 - 2800 }
    const farDep = cloneJet({ id: 'DEP-FAR', callsign: 'ALB51', kind: 'departure', state: 'TAXI_OUT', z: 0, gs: 0, x: pad.x + 800, y: pad.y })
    const padDep = cloneJet({ id: 'DEP-PAD', callsign: 'ALB52', kind: 'departure', state: 'TAXI_OUT', z: 0, gs: 0, x: pad.x, y: pad.y })
    const d2 = createInitialDeiceState()
    stepDeicingSubEngine(d2, s.weather, [farDep, padDep], 1, 1, 'DEICE_PAD', pad)
    expect(d2.slots[farDep.id].stage).toBe('QUEUED')
    expect(d2.slots[padDep.id].stage).toBe('TYPE_I')
    sim.dispose?.()
  })

  it('P1: setRunwayMode refuses closing last open/arrival/departure runway', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'RWYMODE1', mode: 'sandbox' })
    const s = sim.state
    const arr = s.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135' && a.type !== 'AW139' && a.type !== 'S92')!
    arr.state = 'APPROACH'
    arr.distance = 10 * NM
    expect(sim.setRunwayMode?.('26R', 'CLOSED').ok).toBe(false)
    expect(sim.setRunwayMode?.('26L', 'MIX').ok).toBe(true)
    expect(sim.setRunwayMode?.('26R', 'CLOSED').ok).toBe(true)
    expect(sim.setRunwayMode?.('26L', 'CLOSED').ok).toBe(false)
    sim.dispose?.()
  })

  it('P1/H10: setRunwayDirection rejects close final/crossing and migrates distant aircraft without teleporting', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'RWYDIR01', mode: 'sandbox', emptyStart: true, traffic: 0 })
    const s = sim.state
    s.weather.windSpeed = 4
    const r = s.runways[0]
    const opp = r.reciprocal
    const farArr = cloneJet({
      id: 'ARR-FAR',
      callsign: 'NLD77',
      state: 'APPROACH',
      runway: r.id,
      x: 12000,
      y: 2500,
      z: 3000 * FT,
      distance: 10 * NM,
    })
    s.aircraft.push(farArr)
    // Reject crossing hold-short aircraft referencing current.id
    const crosser = cloneJet({
      id: 'CRS-1',
      callsign: 'ALB99',
      kind: 'departure',
      state: 'HOLD_SHORT',
      runway: s.runways[1].id,
      crossRunway: r.id,
      z: 0,
      gs: 0,
    })
    s.aircraft.push(crosser)
    expect(sim.setRunwayDirection?.(r.id, opp).ok).toBe(false)
    s.aircraft.pop()
    farArr.distance = 4 * NM
    expect(sim.setRunwayDirection?.(r.id, opp).ok).toBe(false)
    farArr.distance = 10 * NM
    const prevX = farArr.x
    const prevY = farArr.y
    expect(sim.setRunwayDirection?.(r.id, opp).ok).toBe(true)
    expect(farArr.runway).toBe(opp)
    expect(farArr.x).toBe(prevX)
    expect(farArr.y).toBe(prevY)
    sim.dispose?.()
  })

  it('H5: landside opposing trains run on laterally separated twin tracks without overlapping', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'RAILTWN1', mode: 'sandbox', emptyStart: true, traffic: 0 })
    sim.step(1)
    const trains = sim.state.landside?.trains ?? []
    const fwd = trains.find(t => t.lineId === 'rail-express' && !t.reverse)
    const rev = trains.find(t => t.lineId === 'rail-express' && t.reverse)
    if (fwd && rev) {
      expect(Math.hypot(fwd.x - rev.x, fwd.y - rev.y)).toBeGreaterThanOrEqual(4.0)
    }
    sim.dispose?.()
  })

  it('P1: TCAS low-altitude RA drop preserves CLEAR_OF_CONFLICT across 4 Hz advisory update', () => {
    const a = cloneJet({
      id: 'TC-1',
      callsign: 'ALB1',
      state: 'FINAL',
      runway: '26R',
      x: 0,
      y: 0,
      z: 900 * FT,
      distance: 3 * NM,
      cleared: true,
      tcas: {
        sl: 4,
        phase: 'RA_ACTIVE',
        advisory: 'CLIMB',
        targetVsFpm: 1500,
        currentVsFpm: 800,
        reactAt: 0,
        lastSenseChangeAt: 0,
        inhibited: false,
      },
    })
    const b = cloneJet({ id: 'TC-2', callsign: 'ALB2', x: 600, y: 0, z: 900 * FT, distance: 3 * NM })
    stepTcasVertical(a, 1 / 60, 10)
    expect(a.tcas?.phase).toBe('CLEAR_OF_CONFLICT')
    updateTcasAdvisories([a, b], 10.25, 0)
    expect(a.tcas?.phase).toBe('CLEAR_OF_CONFLICT')
  })

  it('P2: HOLD_SHORT non-head aircraft still exposes taxi action', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'HOLDNH01', mode: 'sandbox', emptyStart: true, traffic: 0 })
    const dep = cloneJet({
      id: 'DEP-NH',
      callsign: 'CLV1',
      kind: 'departure',
      state: 'HOLD_SHORT',
      runway: '26L',
      hold: 'A1',
      nodeId: 'NOT_HEAD_NODE',
      z: 0,
      gs: 0,
    })
    sim.state.aircraft.push(dep)
    expect(sim.actions(dep.id)).toContain('taxi')
    sim.dispose?.()
  })

  it('NEW-H1/NEW-H9: issueTaxi to DEICE_PAD and RTO tow-back execute cleanly without throwing', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'DEICEROUTE', mode: 'sandbox', emptyStart: true, traffic: 0 })
    const s = sim.state
    s.weather.temperature = -2
    s.weather.surface = 'CONTAMINATED'
    s.deice = createInitialDeiceState()
    s.deice.active = true
    const g = airports.ALDER.graph
    const surface = graphIndex(g)
    const startNode = g.nodes.find(n => n.id === 'B:1400') ?? g.nodes.find(n => n.kind === 'TAXI_JUNCTION' && n.id !== 'DEICE_PAD')!
    const r = s.runways.find(x => x.active === 'DEP' || x.active === 'MIX') ?? s.runways[0]
    const dep = cloneJet({
      id: 'DEP-ROUTE',
      callsign: 'ALB60',
      kind: 'departure',
      state: 'READY_TO_TAXI',
      runway: r.id,
      nodeId: startNode.id,
      x: startNode.x,
      y: startNode.y,
      z: 0,
      gs: 0,
    })
    s.aircraft.push(dep)
    const res = sim.command(dep.id, 'taxi', 'DEICE_PAD')
    expect(res.ok).toBe(true)
    expect(() => sim.step(12)).not.toThrow()
    sim.dispose?.()

    // NEW-H9: RTO stopped 10 m past the last exit under LVP tows back and vacates cleanly without throwing
    const sim2 = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'RTOBACK01', mode: 'sandbox', emptyStart: true, traffic: 0 })
    const s2 = sim2.state
    s2.weather.lvp = true
    const r2 = s2.runways[0]
    const lastExit = r2.exits.at(-1)!
    const exitEdge =
      surface.outgoing.get(r2.id + ':' + lastExit.id + ':out')?.find(e => e.kind === 'RWY_EXIT' && e.maxSpan >= 35.8) ??
      [...surface.edges.values()].find(e => e.kind === 'RWY_EXIT' && e.runway === r2.id && e.name === lastExit.id && e.maxSpan >= 35.8)
    expect(exitEdge).toBeDefined()
    const exNode = surface.nodes.get(exitEdge!.source)!
    const rtoX = exNode.x + Math.sin(r2.heading) * 10
    const rtoY = exNode.y + Math.cos(r2.heading) * 10
    const rtoJet = cloneJet({
      id: 'RTO-1',
      callsign: 'NLD99',
      kind: 'departure',
      state: 'RTO',
      runway: r2.id,
      authority: 'TAKEOFF',
      nodeId: '',
      x: rtoX,
      y: rtoY,
      z: 0,
      gs: 0,
      parkingBrake: true,
      heading: r2.heading,
      track: r2.heading,
    })
    s2.aircraft.push(rtoJet)
    // Align internal travel with runway coordinates 10 m past the last exit
    ;(rtoJet as Aircraft & { travel: number }).travel =
      (rtoX - r2.start.x) * Math.sin(r2.heading) + (rtoY - r2.start.y) * Math.cos(r2.heading)
    expect(() => {
      for (let i = 0; i < 200; i++) sim2.step(0.25)
    }).not.toThrow()
    expect(['VACATING', 'HOLD_AFTER_VACATE', 'TAXI_IN']).toContain(rtoJet.state)
    expect(rtoJet.lvpHold).toBeUndefined()
    sim2.dispose?.()
  })
})
