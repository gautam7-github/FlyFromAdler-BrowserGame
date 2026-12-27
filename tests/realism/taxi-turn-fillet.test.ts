import { describe, expect, it } from 'vitest'
import { createSimulation, type Aircraft, type GraphEdge, type Simulation } from '../../src/model'
import { DEG, delta } from '../../src/model/flight/physics'
import { graphIndex } from '../../src/model/surface/rails'
import { alderAirport } from '../../src/model/airports'
import {
  aircraftTurnEnvelope,
  planTaxiTurnFillet,
  sampleTaxiTurnFillet,
  taxiCornerSpeed,
} from '../../src/model/surface/taxi-turn-fillet'

function wait(sim: Simulation, cond: () => boolean, maxS: number, stepS = 0.25) {
  const limit = Math.ceil(maxS / stepS)
  for (let i = 0; i < limit && !cond(); i++) {
    sim.step(stepS)
  }
  expect(cond(), `Timed out at t=${sim.state.time.toFixed(1)}s`).toBe(true)
}

function makeStraightEdge(id: string, source: string, target: string, length: number): GraphEdge {
  return {
    id,
    source,
    target,
    kind: 'TAXIWAY',
    name: 'A',
    length,
    maxSpan: 80,
    speedKt: 25,
    oneWay: false,
  }
}

describe('aircraft taxi turn fillet geometry & cornering physics', () => {
  const narrow = { length: 37.6, wake: 'M' as const, type: 'A320' }
  const superHeavy = { length: 72.7, wake: 'J' as const, type: 'A388' }
  const light = { length: 8.3, wake: 'L' as const, type: 'C172' }

  it('produces exact C1 position, heading, and constant-radius circular arcs for left and right turns', () => {
    const cases = [
      { label: 'right 90°', hIn: 0, hOut: Math.PI / 2 },
      { label: 'left 90°', hIn: Math.PI / 2, hOut: 0 },
      { label: 'right 45°', hIn: 0.2, hOut: 0.2 + 45 * DEG },
      { label: 'left 135°', hIn: -0.4, hOut: -0.4 - 135 * DEG },
    ]
    const e1 = makeStraightEdge('e1', 'n0', 'n1', 140)
    const e2 = makeStraightEdge('e2', 'n1', 'n2', 140)
    const junction = { x: 1000, y: 2000 }

    for (const c of cases) {
      const f = planTaxiTurnFillet(narrow, e1, e2, junction, c.hIn, c.hOut)
      expect(f, c.label).not.toBeNull()
      const start = sampleTaxiTurnFillet(f!, 0)
      const end = sampleTaxiTurnFillet(f!, f!.arcLen)

      expect(Math.hypot(start.x - f!.entry.x, start.y - f!.entry.y), c.label).toBeLessThan(1e-6)
      expect(Math.hypot(end.x - f!.exit.x, end.y - f!.exit.y), c.label).toBeLessThan(1e-6)
      expect(Math.abs(delta(start.heading - c.hIn)), c.label).toBeLessThan(1e-6)
      expect(Math.abs(delta(end.heading - c.hOut)), c.label).toBeLessThan(1e-6)

      for (let i = 1; i < 10; i++) {
        const pt = sampleTaxiTurnFillet(f!, (f!.arcLen * i) / 10)
        expect(Math.abs(Math.hypot(pt.x - f!.center.x, pt.y - f!.center.y) - f!.radius), c.label).toBeLessThan(1e-6)
      }
      const mid = sampleTaxiTurnFillet(f!, f!.arcLen * 0.5)
      expect(Math.hypot(mid.x - junction.x, mid.y - junction.y), c.label).toBeGreaterThan(1.0)
    }
  })

  it('scales turning radius by airframe class, respects sub-2 m/s edge caps, and slows cornering on wet/contaminated pavement', () => {
    expect(aircraftTurnEnvelope(light).desiredRadius).toBeLessThan(aircraftTurnEnvelope(narrow).desiredRadius)
    expect(aircraftTurnEnvelope(narrow).desiredRadius).toBeLessThan(aircraftTurnEnvelope(superHeavy).desiredRadius)

    const dry = taxiCornerSpeed(narrow, 22, 'DRY', 13)
    const damp = taxiCornerSpeed(narrow, 22, 'DAMP', 13)
    const wet = taxiCornerSpeed(narrow, 22, 'WET', 13)
    const contaminated = taxiCornerSpeed(narrow, 22, 'CONTAMINATED', 13)
    expect(damp).toBeLessThan(dry)
    expect(wet).toBeLessThan(damp)
    expect(contaminated).toBeLessThan(wet)
    expect(taxiCornerSpeed(superHeavy, 22, 'DRY', 13)).toBeLessThan(dry)
    expect(taxiCornerSpeed(narrow, 22, 'DRY', 1.2)).toBeCloseTo(1.2, 6)
  })

  it('enforces minRadius on short edges and rejects near-straight, Bezier, hairpin, micro, and NaN turns', () => {
    const junction = { x: 0, y: 0 }
    const shortA = makeStraightEdge('sa', 'n0', 'n1', 30)
    const shortB = makeStraightEdge('sb', 'n1', 'n2', 40)
    const clampedNarrow = planTaxiTurnFillet(narrow, shortA, shortB, junction, 0, Math.PI / 2)
    expect(clampedNarrow).not.toBeNull()
    expect(clampedNarrow!.entrySetback).toBeLessThanOrEqual(30 * 0.46 + 1e-9)
    expect(clampedNarrow!.radius).toBeGreaterThanOrEqual(aircraftTurnEnvelope(narrow).minRadius)

    // An A388 cannot physically fit its minimum nosewheel steering radius on a 30 m 90° stub.
    expect(planTaxiTurnFillet(superHeavy, shortA, shortB, junction, 0, Math.PI / 2)).toBeNull()

    const longA = makeStraightEdge('la', 'n0', 'n1', 120)
    const longB = makeStraightEdge('lb', 'n1', 'n2', 120)
    expect(planTaxiTurnFillet(narrow, longA, longB, junction, 0, 5 * DEG)).toBeNull()
    expect(planTaxiTurnFillet(narrow, longA, longB, junction, 0, 170 * DEG)).toBeNull()
    expect(planTaxiTurnFillet(narrow, longA, longB, junction, 0, Number.NaN)).toBeNull()
    expect(
      planTaxiTurnFillet(narrow, { ...longA, control: { x: 10, y: 10 } }, longB, junction, 0, Math.PI / 2),
    ).toBeNull()
    expect(
      planTaxiTurnFillet(narrow, makeStraightEdge('ma', 'n0', 'n1', 4), longB, junction, 0, Math.PI / 2),
    ).toBeNull()
  })

  it('drives a real ALDER arrival continuously around taxiway corners without stopping to pivot, and matches flightPath preview', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      mode: 'endless',
      difficulty: 'practice',
      duration: 60,
      seed: 'FILLET01',
      preset: 'calm',
      traffic: 1,
      turnaroundRate: 2,
    })
    const alderSurface = graphIndex(alderAirport.data.graph)

    wait(sim, () => sim.state.aircraft.length >= 1, 30, 0.5)
    const a = sim.state.aircraft[0]
    sim.setArrivalsEnabled?.(false)
    expect(sim.command(a.id, 'assign', '26R').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    expect(sim.command(a.id, 'land').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    wait(sim, () => a.state === 'HOLD_AFTER_VACATE' || a.state === 'GO_AROUND', 840, 0.5)
    expect(a.state).toBe('HOLD_AFTER_VACATE')
    expect(sim.command(a.id, 'handoff').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)

    let sawActiveFillet = false
    let checkedPreviewParity = false
    let minGsInFillet = Infinity
    let maxYawRateDegPerSec = 0
    let prevHeading = a.heading
    let minDistFromCornerVertex = Infinity
    let sawCurveOffVertex = false

    const stepS = 1 / 20
    for (let i = 0; i < 600 / stepS && a.state === 'TAXI_IN'; i++) {
      sim.step(stepS)
      if (a.taxiTurn) {
        sawActiveFillet = true
        minGsInFillet = Math.min(minGsInFillet, a.gs)
        const yawRateDeg = Math.abs(delta(a.heading - prevHeading)) / DEG / stepS
        maxYawRateDegPerSec = Math.max(maxYawRateDegPerSec, yawRateDeg)

        if (!checkedPreviewParity) {
          const preview = sim.flightPath(a.id)
          expect(preview.length).toBeGreaterThanOrEqual(10)
          // First preview point starts directly at the aircraft's current arc position.
          expect(Math.hypot(preview[0].x - a.x, preview[0].y - a.y)).toBeLessThan(0.05)
          const rErrPreview = Math.abs(
            Math.hypot(preview[3].x - a.taxiTurn.center.x, preview[3].y - a.taxiTurn.center.y) - a.taxiTurn.radius,
          )
          expect(rErrPreview).toBeLessThan(0.05)
          checkedPreviewParity = true
        }

        const fromEdge = alderSurface.edges.get(a.taxiTurn.fromEdgeId)!
        const corner = alderSurface.nodes.get(fromEdge.target)!
        const dCorner = Math.hypot(a.x - corner.x, a.y - corner.y)
        if (Math.abs(a.taxiTurn.progress - a.taxiTurn.arcLen * 0.5) < a.taxiTurn.arcLen * 0.2) {
          minDistFromCornerVertex = Math.min(minDistFromCornerVertex, dCorner)
          if (dCorner > 0.5) sawCurveOffVertex = true
        }
        const rErr = Math.abs(Math.hypot(a.x - a.taxiTurn.center.x, a.y - a.taxiTurn.center.y) - a.taxiTurn.radius)
        expect(rErr).toBeLessThan(0.05)
      }
      prevHeading = a.heading
    }

    expect(a.state).toBe('PARKED_AT_STAND')
    expect(sawActiveFillet).toBe(true)
    expect(checkedPreviewParity).toBe(true)
    expect(minGsInFillet).toBeGreaterThan(1.5)
    expect(sawCurveOffVertex).toBe(true)
    expect(minDistFromCornerVertex).toBeGreaterThan(0.5)
    expect(maxYawRateDegPerSec).toBeLessThan(35)
  }, 20_000)

  it('preserves exact pose on mid-arc hold and resumes seamlessly along the circular fillet to stand', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      mode: 'endless',
      difficulty: 'practice',
      duration: 60,
      seed: 'FILLET03',
      preset: 'calm',
      traffic: 1,
      turnaroundRate: 2,
    })

    wait(sim, () => sim.state.aircraft.length >= 1, 30, 0.5)
    const a = sim.state.aircraft[0]
    sim.setArrivalsEnabled?.(false)
    expect(sim.command(a.id, 'assign', '26R').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    expect(sim.command(a.id, 'land').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    wait(sim, () => a.state === 'HOLD_AFTER_VACATE' || a.state === 'GO_AROUND', 840, 0.5)
    expect(a.state).toBe('HOLD_AFTER_VACATE')
    expect(sim.command(a.id, 'handoff').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)

    wait(sim, () => !!a.taxiTurn, 300, 0.05)
    expect(a.taxiTurn).toBeDefined()
    // Ensure VHF readback lands while strictly mid-arc so this test exercises the mid-arc hold invariant directly.
    const midFillet = a.taxiTurn!
    expect(sim.command(a.id, 'hold').ok).toBe(true)
    a.radioStage = 'CREW_PREP'
    a.radioUntil = sim.state.time
    wait(sim, () => a.state === 'HOLD_POSITION', 2, 0.05)
    expect(a.taxiTurn).toBeDefined()
    expect(a.taxiTurn!.fromEdgeId).toBe(midFillet.fromEdgeId)
    const heldPose = { x: a.x, y: a.y, heading: a.heading, progress: a.taxiTurn!.progress }

    const preview = sim.previewRoute(a.id)
    expect(preview).not.toBeNull()
    expect(Math.hypot(preview!.points[0].x - heldPose.x, preview!.points[0].y - heldPose.y)).toBeLessThan(0.05)

    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    // Pose & heading must NOT snap backwards on resume.
    expect(Math.hypot(a.x - heldPose.x, a.y - heldPose.y)).toBeLessThan(1e-5)
    expect(Math.abs(delta(a.heading - heldPose.heading))).toBeLessThan(1e-5)

    wait(sim, () => a.state === 'PARKED_AT_STAND', 600, 0.5)
    expect(a.taxiTurn).toBeUndefined()
  }, 20_000)

  it('holds safely mid-arc without pivoting or overlapping when traffic blocks the turn exit', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      mode: 'endless',
      difficulty: 'practice',
      duration: 60,
      seed: 'FILLET02',
      preset: 'calm',
      traffic: 1,
      turnaroundRate: 2,
    })
    const alderSurface = graphIndex(alderAirport.data.graph)

    wait(sim, () => sim.state.aircraft.length >= 1, 30, 0.5)
    const a = sim.state.aircraft[0]
    sim.setArrivalsEnabled?.(false)
    expect(sim.command(a.id, 'assign', '26R').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    expect(sim.command(a.id, 'land').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    wait(sim, () => a.state === 'HOLD_AFTER_VACATE' || a.state === 'GO_AROUND', 840, 0.5)
    expect(a.state).toBe('HOLD_AFTER_VACATE')
    expect(sim.command(a.id, 'handoff').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)
    expect(sim.command(a.id, 'taxi').ok).toBe(true)
    wait(sim, () => !a.pending, 20, 0.1)

    wait(sim, () => !!a.taxiTurn || a.state === 'PARKED_AT_STAND', 300, 0.05)
    expect(a.taxiTurn).toBeDefined()
    const fillet = a.taxiTurn!
    const exitEdge = alderSurface.edges.get(fillet.toEdgeId)!
    const exitPt = alderSurface.sample(exitEdge, Math.min(exitEdge.length, fillet.exitOffset + 12))

    const blocker: Aircraft = {
      ...a,
      id: 'BLK1',
      callsign: 'BLK1',
      registration: 'G-BLKA',
      x: exitPt.x,
      y: exitPt.y,
      z: 0,
      gs: 0,
      ias: 0,
      tas: 0,
      heading: exitPt.heading,
      track: exitPt.heading,
      nodeId: '',
      edgeId: exitEdge.id,
      edgeProgress: Math.min(exitEdge.length, fillet.exitOffset + 12),
      authority: null,
      parkingBrake: true,
      taxiTurn: undefined,
      clearanceLimitNodeId: '',
      state: 'HOLD_POSITION',
      pending: null,
    }
    sim.state.aircraft.push(blocker)

    const headingWhenEntered = a.heading
    sim.step(3)
    expect(a.gs).toBe(0)
    expect(a.parkingBrake).toBe(true)
    expect(a.taxiTurn).toBeDefined()
    const expectedTangent = sampleTaxiTurnFillet(a.taxiTurn!, a.taxiTurn!.progress).heading
    expect(Math.abs(delta(a.heading - expectedTangent))).toBeLessThan(1e-6)
    expect(Math.abs(delta(a.heading - headingWhenEntered))).toBeLessThan(40 * DEG)
    expect(Math.hypot(a.x - blocker.x, a.y - blocker.y)).toBeGreaterThan(2)
  }, 20_000)

  it('drops corrupted taxiTurn metadata safely on loadSave', () => {
    const sim = createSimulation({
      airport: 'ALDER',
      mode: 'endless',
      difficulty: 'practice',
      duration: 60,
      seed: 'FILLET04',
      preset: 'calm',
      traffic: 1,
      turnaroundRate: 2,
    })
    wait(sim, () => sim.state.aircraft.length >= 1, 30, 0.5)
    const saved = sim.exportSave()
    const aircraft = (saved.state.aircraft as Aircraft[])[0]
    aircraft.taxiTurn = {
      fromEdgeId: 'MISSING',
      toEdgeId: 'ALSO_MISSING',
      entry: { x: 0, y: 0 },
      exit: { x: 0, y: 0 },
      center: { x: 0, y: 0 },
      radius: -5,
      startHeading: 0,
      endHeading: 1,
      sign: 1,
      arcLen: 10,
      entrySetback: 5,
      exitOffset: 5,
      progress: 1,
    }
    expect(sim.loadSave?.(saved)).toBe(true)
    expect(sim.state.aircraft[0].taxiTurn).toBeUndefined()
  })
})
