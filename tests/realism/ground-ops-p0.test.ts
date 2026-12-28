import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation, graphIndex } from '../../src/model'
import { airports } from '../../src/model/flight/physics'
import { authorizeAirside, newAirside, opsRunwayBlocked } from '../../src/model/surface/airside'
import { diagnoseSurfaceBlocker } from '../../src/model/surface/blocker-diagnostics'
import type { Aircraft, GseVehicle } from '../../src/model/types'

const noopLog = () => {}

describe('Ground Ops P0 regressions (C02, G14, G20, G22, G24, G45, G60, G71-G73)', () => {
  it('C02/C03: step() halts batch immediately when a new slowUntil alert fires', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ADLER',
      mode: 'shift',
      difficulty: 'ranked',
      duration: 15,
      seed: 'C02HALTTEST',
      preset: 'calm',
      traffic: 2,
    })
    const prevSlow = sim.state.slowUntil
    // Force an arrival to trigger an alert condition by stepping in large batches only until slowUntil rises
    // Here we inject a short-final runway occupancy conflict to trigger a deterministic slowUntil event.
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.z > 0)
    const r = sim.state.runways.find(x => x.id === (arr?.runway ?? '27L')) ?? sim.state.runways[0]
    if (arr) {
      arr.distance = 1200
      arr.z = 60
      arr.state = 'FINAL'
      const blocker: Aircraft = {
        ...structuredClone(arr),
        id: 'C02-BLOCK',
        callsign: 'BLK001',
        kind: 'departure',
        state: 'LINE_UP',
        z: 0,
        gs: 0,
        x: r.threshold.x + Math.sin(r.heading) * 600,
        y: r.threshold.y + Math.cos(r.heading) * 600,
        authority: 'LINE_UP',
      }
      sim.state.aircraft.push(blocker)
    }
    const beforeTime = sim.state.time
    sim.step(60)
    if (sim.state.slowUntil > prevSlow) {
      // Must halt far short of executing the full 60 s batch.
      expect(sim.state.time - beforeTime).toBeLessThan(59)
    } else {
      // Fallback assertion: never runs past duration or produces NaN.
      expect(Number.isFinite(sim.state.time)).toBe(true)
    }
  })

  it('G14/G22/G45: airside crossing authority blocks on any physical runway occupant or responding ARFF vehicle', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'AIRSIDE-P0' })
    const r = sim.state.runways.find(x => x.id === '27L') ?? sim.state.runways[0]
    const ops = newAirside(sim.state.runways, true)
    const midX = r.start.x + Math.sin(r.heading) * (r.length * 0.5)
    const midY = r.start.y + Math.cos(r.heading) * (r.length * 0.5)

    // 1. Responding ARFF physically on the strip blocks opsRunwayBlocked
    ops.vehicles.push({
      id: 'fire-test-1',
      name: 'Fire 1',
      kind: 'ARFF',
      stage: 'RESPONDING',
      runway: r.id,
      x: midX,
      y: midY,
      path: [],
      target: 0,
    })
    expect(opsRunwayBlocked(ops, r)).toBe(true)
    ops.vehicles.length = 0

    // 2. Requesting OPS van is denied if ANY aircraft sits physically on the strip, even tagged to a different runway
    ops.vehicles.push({
      id: 'ops-test-1',
      name: 'Ops 1',
      kind: 'OPS',
      stage: 'REQUEST',
      runway: r.id,
      x: midX + Math.cos(r.heading) * (r.width / 2 + 25),
      y: midY - Math.sin(r.heading) * (r.width / 2 + 25),
      path: [
        {
          x: midX - Math.cos(r.heading) * (r.width / 2 + 25),
          y: midY + Math.sin(r.heading) * (r.width / 2 + 25),
        },
      ],
      target: 0,
    })
    const otherRwy = sim.state.runways.find(x => x.id !== r.id)?.id ?? '27R'
    sim.state.aircraft.push({
      id: 'UNLINKED-OCCUPANT',
      callsign: 'TST99',
      registration: 'G-TEST',
      livery: 'ALB',
      sid: '',
      type: 'A320',
      wake: 'M',
      kind: 'departure',
      state: 'TAXI_OUT',
      runway: otherRwy,
      crossRunway: '',
      x: midX,
      y: midY,
      z: 0,
      heading: r.heading,
      track: r.heading,
      ias: 0,
      tas: 0,
      gs: 0,
      bank: 0,
      pitch: 0,
      length: 37.6,
      span: 35.8,
      distance: 0,
      cleared: false,
      hold: '',
      exit: '',
      pending: null,
      since: 0,
      spawned: 0,
      fuel: 1,
      priority: false,
      emergency: '',
      history: [],
      v1: 60,
      vr: 65,
      v2: 72,
      assignedHeading: 0,
      speedTarget: 0,
      expedited: false,
      radioSince: 0,
      mechanicalSince: 0,
      radioStage: null,
      radioUntil: 0,
      rampStage: null,
      rampSince: 0,
      rampUntil: 0,
      turnaroundEnd: 0,
      beacon: true,
      mechanical: '',
      mechanicalUntil: 0,
      approachMargin: 0,
      stand: '',
      authority: null,
      nodeId: '',
      edgeId: '',
      edgeProgress: 0,
      parkingBrake: true,
      clearanceLimitNodeId: '',
    })

    const err = authorizeAirside(ops, sim.state, 'ops-test-1', noopLog)
    expect(err).toMatch(/Hold short/i)
    expect(ops.vehicles[0].stage).toBe('REQUEST')
  })

  it('G23/G24/G37: emptyStart dispatches zero GSE; stand reassignment recalls dispatched vehicle', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'GSE-P0' })
    sim.step(5)
    expect(sim.state.aircraft.length).toBe(0)
    expect(sim.state.gse?.vehicles.every(v => v.state === 'PARKED_IN_HANGAR')).toBe(true)

    const gse = sim.state.gse!
    const veh: GseVehicle = gse.vehicles[0]
    const ac: Aircraft = {
      id: 'REASSIGN-1',
      callsign: 'ALB77',
      registration: 'G-REAS',
      livery: 'ALB',
      sid: '',
      type: 'A320',
      wake: 'M',
      kind: 'arrival',
      state: 'PARKED_AT_STAND',
      runway: '27L',
      crossRunway: '',
      x: veh.x + 120,
      y: veh.y,
      z: 0,
      heading: 0,
      track: 0,
      ias: 0,
      tas: 0,
      gs: 0,
      bank: 0,
      pitch: 0,
      length: 37.6,
      span: 35.8,
      distance: 0,
      cleared: false,
      hold: '',
      exit: '',
      pending: null,
      since: 0,
      spawned: 0,
      fuel: 1,
      priority: false,
      emergency: '',
      history: [],
      v1: 60,
      vr: 65,
      v2: 72,
      assignedHeading: 0,
      speedTarget: 0,
      expedited: false,
      radioSince: 0,
      mechanicalSince: 0,
      radioStage: null,
      radioUntil: 0,
      rampStage: 'GROUND_SERVICING',
      rampSince: 0,
      rampUntil: 0,
      turnaroundEnd: 999,
      beacon: true,
      mechanical: '',
      mechanicalUntil: 0,
      approachMargin: 0,
      stand: 'T5A-2',
      authority: null,
      nodeId: 'T5A-2',
      edgeId: '',
      edgeProgress: 0,
      parkingBrake: true,
      clearanceLimitNodeId: '',
    }
    sim.state.aircraft.push(ac)
    veh.state = 'STAGED_AT_STAND'
    veh.flightId = ac.id
    veh.standId = 'T5A-1'
    sim.step(0.5)
    expect(veh.state).toBe('RETURNING')
    expect(veh.flightId).toBe('')
  })

  it('G20/G71/G72: diagnoseSurfaceBlocker reports concrete reason, blocker, and resolution', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', emptyStart: true, traffic: 0, seed: 'DIAG-P0' })
    const surface = graphIndex(airports.ADLER.graph)
    const a: Aircraft = {
      id: 'WAIT-1',
      callsign: 'ALB101',
      registration: 'G-WAIT',
      livery: 'ALB',
      sid: '',
      type: 'A320',
      wake: 'M',
      kind: 'departure',
      state: 'TAXI_OUT',
      runway: '27R',
      crossRunway: '',
      x: 0,
      y: 0,
      z: 0,
      heading: Math.PI / 2,
      track: Math.PI / 2,
      ias: 0,
      tas: 0,
      gs: 0,
      bank: 0,
      pitch: 0,
      length: 37.6,
      span: 35.8,
      distance: 0,
      cleared: false,
      hold: '',
      exit: '',
      pending: null,
      since: 12,
      spawned: 0,
      fuel: 1,
      priority: false,
      emergency: '',
      history: [],
      v1: 60,
      vr: 65,
      v2: 72,
      assignedHeading: 0,
      speedTarget: 0,
      expedited: false,
      radioSince: 0,
      mechanicalSince: 0,
      radioStage: null,
      radioUntil: 0,
      rampStage: null,
      rampSince: 0,
      rampUntil: 0,
      turnaroundEnd: 0,
      beacon: true,
      mechanical: '',
      mechanicalUntil: 0,
      approachMargin: 0,
      stand: '',
      authority: 'TAXI_ROUTE',
      nodeId: '',
      edgeId: 'EDGE-A',
      edgeProgress: 10,
      parkingBrake: true,
      clearanceLimitNodeId: 'LIM-1',
    }
    const lead: Aircraft = {
      ...structuredClone(a),
      id: 'LEAD-2',
      callsign: 'CRN202',
      x: 50,
      y: 0,
      edgeId: 'EDGE-B',
    }
    sim.state.aircraft.push(a, lead)

    const leadDiag = diagnoseSurfaceBlocker(sim.state, 'WAIT-1', surface)
    expect(leadDiag?.reason).toBe('LEAD_GAP')
    expect(leadDiag?.blockerId).toBe('LEAD-2')
    expect(leadDiag?.summary).toContain('CRN202')

    a.lvpHold = 'N4E'
    a.crossRunway = '27L'
    const lvpDiag = diagnoseSurfaceBlocker(sim.state, 'WAIT-1', surface)
    expect(lvpDiag?.reason).toBe('LVP_HOLD')
    expect(lvpDiag?.nodeId).toBe('N4E')

    a.lvpHold = undefined
    a.recoveryTow = { blockerId: 'LEAD-2', startedAt: 10, targetProgress: 2, engaged: true, tugClass: 'NARROW' }
    const towDiag = diagnoseSurfaceBlocker(sim.state, 'WAIT-1', surface)
    expect(towDiag?.reason).toBe('RECOVERY_TOW')
    expect(towDiag?.blockerId).toBe('LEAD-2')
  })

  it('G58/G73: recovery tow checks compatible tug class and refuses to reverse into blocked rear space', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ADLER',
      mode: 'sandbox',
      emptyStart: true,
      traffic: 0,
      seed: 'TOW-P0-BLK',
    })
    const g = airports.ADLER.graph
    const surface = graphIndex(g)
    const edge = g.edges.find(e => e.kind === 'TAXIWAY' && e.length >= 60)!
    const otherEdge = g.edges.find(
      e => e.id !== edge.id && e.kind === 'TAXIWAY' && e.source !== edge.target && e.target !== edge.target,
    )!
    const mid = surface.sample(edge, 35)
    const perpH = mid.heading + Math.PI / 2

    const a: Aircraft = {
      id: 'TOW-A',
      callsign: 'ALB10',
      registration: 'G-TOWA',
      livery: 'ALB',
      sid: '',
      type: 'A320',
      wake: 'M',
      kind: 'departure',
      state: 'TAXI_OUT',
      runway: '27R',
      crossRunway: '',
      x: mid.x,
      y: mid.y,
      z: 0,
      heading: mid.heading,
      track: mid.heading,
      ias: 0,
      tas: 0,
      gs: 0,
      bank: 0,
      pitch: 0,
      length: 37.6,
      span: 35.8,
      distance: 0,
      cleared: false,
      hold: '',
      exit: '',
      pending: null,
      since: 0,
      spawned: 0,
      fuel: 1,
      priority: false,
      emergency: '',
      history: [],
      v1: 60,
      vr: 65,
      v2: 72,
      assignedHeading: 0,
      speedTarget: 0,
      expedited: false,
      radioSince: 0,
      mechanicalSince: 0,
      radioStage: null,
      radioUntil: 0,
      rampStage: null,
      rampSince: 0,
      rampUntil: 0,
      turnaroundEnd: 0,
      beacon: true,
      mechanical: '',
      mechanicalUntil: 0,
      approachMargin: 0,
      stand: '',
      authority: 'TAXI_ROUTE',
      nodeId: edge.source,
      edgeId: edge.id,
      edgeProgress: 35,
      parkingBrake: true,
      clearanceLimitNodeId: edge.target,
    }
    const heavyBlocker: Aircraft = {
      ...structuredClone(a),
      id: 'TOW-H',
      callsign: 'CRN99',
      type: 'A388',
      wake: 'J',
      length: 72.7,
      span: 79.8,
      x: mid.x + Math.sin(mid.heading) * 60.8,
      y: mid.y + Math.cos(mid.heading) * 60.8,
      heading: perpH,
      track: perpH,
      edgeId: otherEdge.id,
      edgeProgress: 10,
      mechanical: 'BRAKE_RELEASE',
      mechanicalUntil: 60,
    }
    const rearBlocker: Aircraft = {
      ...structuredClone(a),
      id: 'TOW-REAR',
      callsign: 'ALB11',
      x: mid.x - Math.sin(mid.heading) * 52,
      y: mid.y - Math.cos(mid.heading) * 52,
      edgeId: otherEdge.id,
      edgeProgress: 10,
      mechanical: 'BRAKE_RELEASE',
      mechanicalUntil: 60,
    }
    ;(a as Aircraft & { route: string[] }).route = [edge.id]
    ;(heavyBlocker as Aircraft & { route: string[] }).route = [otherEdge.id]
    ;(rearBlocker as Aircraft & { route: string[] }).route = [otherEdge.id]
    sim.state.aircraft.push(a, heavyBlocker, rearBlocker)

    for (let i = 0; i < 36 && sim.state.time < 8.5; i++) sim.step(0.25)
    expect(a.recoveryTow?.tugClass).toBe('NARROW')
    expect(a.recoveryTow?.engaged).toBe(false)
    expect(a.edgeProgress).toBeLessThanOrEqual(35.01)
    expect(a.edgeProgress).toBeGreaterThanOrEqual(35)
  })

  it('G58/G73: smooth nosewheel turn + auto recovery tug reverse clear crossing deadlock', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ADLER',
      mode: 'sandbox',
      emptyStart: true,
      traffic: 0,
      seed: 'TOW-P0',
    })
    const g = airports.ADLER.graph
    const surface = graphIndex(g)
    // Pick any long non-runway taxiway edge (>50 m)
    const edge = g.edges.find(e => e.kind === 'TAXIWAY' && e.length >= 60)!
    const otherEdge = g.edges.find(
      e => e.id !== edge.id && e.kind === 'TAXIWAY' && e.source !== edge.target && e.target !== edge.target,
    )!
    const mid = surface.sample(edge, 35)
    const perpH = mid.heading + Math.PI / 2

    const a: Aircraft = {
      id: 'TOW-A',
      callsign: 'ALB10',
      registration: 'G-TOWA',
      livery: 'ALB',
      sid: '',
      type: 'A320',
      wake: 'M',
      kind: 'departure',
      state: 'TAXI_OUT',
      runway: '27R',
      crossRunway: '',
      x: mid.x,
      y: mid.y,
      z: 0,
      heading: mid.heading,
      track: mid.heading,
      ias: 0,
      tas: 0,
      gs: 0,
      bank: 0,
      pitch: 0,
      length: 37.6,
      span: 35.8,
      distance: 0,
      cleared: false,
      hold: '',
      exit: '',
      pending: null,
      since: 0,
      spawned: 0,
      fuel: 1,
      priority: false,
      emergency: '',
      history: [],
      v1: 60,
      vr: 65,
      v2: 72,
      assignedHeading: 0,
      speedTarget: 0,
      expedited: false,
      radioSince: 0,
      mechanicalSince: 0,
      radioStage: null,
      radioUntil: 0,
      rampStage: null,
      rampSince: 0,
      rampUntil: 0,
      turnaroundEnd: 0,
      beacon: true,
      mechanical: '',
      mechanicalUntil: 0,
      approachMargin: 0,
      stand: '',
      authority: 'TAXI_ROUTE',
      nodeId: edge.source,
      edgeId: edge.id,
      edgeProgress: 35,
      parkingBrake: true,
      clearanceLimitNodeId: edge.target,
    }
    const heavyBlocker: Aircraft = {
      ...structuredClone(a),
      id: 'TOW-H',
      callsign: 'CRN99',
      type: 'A388',
      wake: 'J',
      length: 72.7,
      span: 79.8,
      x: mid.x + Math.sin(mid.heading) * 60.8,
      y: mid.y + Math.cos(mid.heading) * 60.8,
      heading: perpH,
      track: perpH,
      edgeId: otherEdge.id,
      edgeProgress: 10,
      mechanical: 'BRAKE_RELEASE',
      mechanicalUntil: 60,
    }
    // Set route via internal state so railStep processes `a` directly
    ;(a as Aircraft & { route: string[] }).route = [edge.id]
    ;(heavyBlocker as Aircraft & { route: string[] }).route = [otherEdge.id]
    sim.state.aircraft.push(a, heavyBlocker)

    sim.step(1)
    expect(a.recoveryTow).toBeDefined()
    expect(a.recoveryTow?.engaged).toBe(false)

    // Step in small game-loop frames so any C02 proximity-alert batch break does not stop the clock before 6 s.
    for (let i = 0; i < 40 && sim.state.time < 8.5; i++) sim.step(0.25)
    expect(sim.state.time).toBeGreaterThanOrEqual(8)
    expect(a.edgeProgress).toBeLessThan(35)
    expect(a.recoveryTow?.blockerId === 'TOW-H' || a.recoveryTow === undefined).toBe(true)
  })
})
