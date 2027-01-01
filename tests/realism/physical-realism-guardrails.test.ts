import { describe, expect, it } from 'vitest'
import { adlerAirport, createPreStagedTestSimulation, createSimulation } from '../../src/model'
import { initRapierPhysics } from '../../src/model/brain/physics-world'
import type { Point } from '../../src/model/types'

/**
 * Checks whether line segment AB intersects an axis-aligned rectangle [minX, maxX] x [minY, maxY].
 */
function segmentIntersectsBox(
  a: Point,
  b: Point,
  box: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  // Sample 24 points along the segment (exact enough for 50m+ buildings and 100% deterministic)
  const steps = 24
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const x = a.x + (b.x - a.x) * t
    const y = a.y + (b.y - a.y) * t
    if (x > box.minX && x < box.maxX && y > box.minY && y < box.maxY) {
      return true
    }
  }
  return false
}

function pathIntersectsBox(
  start: Point,
  waypoints: Point[],
  box: { minX: number; maxX: number; minY: number; maxY: number }
): boolean {
  let prev = start
  for (const next of waypoints) {
    if (segmentIntersectsBox(prev, next, box)) return true
    prev = next
  }
  return false
}

const ADLER_AIRSIDE = adlerAirport.airside
const ADLER_DATA = adlerAirport.data

function buildingBoxes() {
  const boxes: { id: string; minX: number; maxX: number; minY: number; maxY: number }[] = [
    ...ADLER_AIRSIDE.hangars.map(h => ({
      id: h.id,
      minX: h.x - h.width * 0.5 + 1.5,
      maxX: h.x + h.width * 0.5 - 1.5,
      minY: h.y - h.depth * 0.5 + 1.5,
      maxY: h.y + h.depth * 0.5 - 1.5,
    })),
    ...ADLER_AIRSIDE.supportBuildings.map(b => ({
      id: b.id,
      minX: b.x - b.width * 0.5 + 1.5,
      maxX: b.x + b.width * 0.5 - 1.5,
      minY: b.y - b.depth * 0.5 + 1.5,
      maxY: b.y + b.depth * 0.5 - 1.5,
    })),
    ...ADLER_AIRSIDE.facilities.map(f => ({
      id: f.id,
      minX: f.x - f.width * 0.5 + 1.5,
      maxX: f.x + f.width * 0.5 - 1.5,
      minY: f.y - f.depth * 0.5 + 1.5,
      maxY: f.y + f.depth * 0.5 - 1.5,
    })),
  ]
  return boxes
}

const ALL_BUILDINGS = buildingBoxes()
const RUNWAY_SURFACES = ADLER_AIRSIDE.exclusionZones.filter(z => z.kind === 'RUNWAY_SURFACE')

describe('Physical & Aviation Realism Guardrails (ADLER)', () => {
  it('never routes any GSE vehicle through depot, support, facility, or terminal roofs (dispatch OR recall)', () => {
    const depot = ADLER_AIRSIDE.hangars.find(h => h.id === 'DEPOT-AN')!
    const stand = ADLER_DATA.graph.nodes.find(n => n.id === 'A12')!
    const standPt = { x: stand.x, y: stand.y }

    const toStand = ADLER_AIRSIDE.routeGseToStand(depot, stand.id, standPt)
    expect(toStand.length).toBeGreaterThan(0)
    for (const box of ALL_BUILDINGS) {
      if (box.id === depot.id) continue // vehicle starts inside its home depot bay
      expect(pathIntersectsBox(depot, toStand, box)).toBe(false)
    }

    const toHangar = ADLER_AIRSIDE.routeGseToHangar(standPt, stand.id, depot)
    for (const box of ALL_BUILDINGS) {
      if (box.id === depot.id) continue // recall ends inside its home depot bay
      expect(pathIntersectsBox(standPt, toHangar, box)).toBe(false)
    }
  })

  it('never routes any GSE vehicle across an active runway surface', () => {
    const depot = ADLER_AIRSIDE.hangars.find(h => h.id === 'DEPOT-AN')!
    const remoteStand = ADLER_DATA.graph.nodes.find(n => n.kind === 'REMOTE_BAY')!
    const standPt = { x: remoteStand.x, y: remoteStand.y }
    const toStand = ADLER_AIRSIDE.routeGseToStand(depot, remoteStand.id, standPt)
    for (const rwy of RUNWAY_SURFACES) {
      expect(pathIntersectsBox(depot, toStand, rwy)).toBe(false)
    }
    const toHangar = ADLER_AIRSIDE.routeGseToHangar(standPt, remoteStand.id, depot)
    for (const rwy of RUNWAY_SURFACES) {
      expect(pathIntersectsBox(standPt, toHangar, rwy)).toBe(false)
    }
  })

  it('produces smooth routes and keeps every ADLER hangar bay slot on its forecourt apron', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'REALISM1' })
    const depot = ADLER_AIRSIDE.hangars.find(h => h.id === 'DEPOT-AN')!
    const baySlot = ADLER_AIRSIDE.getHangarBaySlot!
    const slot = baySlot(depot, 'BAGGAGE', 1)
    const stand = ADLER_DATA.graph.nodes.find(n => n.id === 'A12')!
    const route = ADLER_AIRSIDE.routeGseToStand(slot, stand.id, { x: stand.x, y: stand.y })

    expect(route.length).toBeGreaterThanOrEqual(4)
    expect(ADLER_AIRSIDE.hangars.length).toBe(9)
    expect(ADLER_AIRSIDE.supportBuildings.length).toBeGreaterThan(0)

    for (const h of ADLER_AIRSIDE.hangars) {
      for (const kind of ['BAGGAGE', 'FUEL'] as const) {
        for (let i = 1; i <= 4; i++) {
          const s = baySlot(h, kind, i)
          expect(ADLER_AIRSIDE.isPointInHangarApron!(s, 0.5)).toBe(true)
        }
      }
    }

    sim.step(20)
    const activeBags = sim.state.gse?.vehicles.filter(v => v.kind === 'BAGGAGE' && v.state !== 'PARKED_IN_HANGAR') ?? []
    for (const v of activeBags) {
      if (v.dollyHeadings) {
        expect(Number.isFinite(v.dollyHeadings[0])).toBe(true)
        expect(Number.isFinite(v.dollyHeadings[1])).toBe(true)
      }
    }
  })

  it('AirportBrain runtime enforcer actively intercepts & reroutes an injected illegal runway crossing route on ADLER at 60 Hz', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'BRAINENF' })
    const gse = sim.state.gse!
    const truck = gse.vehicles[0]
    const southRwy = { minX: -2380, maxX: 1050, minY: -1230, maxY: -1170 }

    // Inject an illegal route cutting straight across active ADLER runway 08R/26L.
    truck.state = 'RETURNING'
    truck.x = -500
    truck.y = -620
    truck.targetX = -500
    truck.targetY = -1500
    truck.waypoints = [{ x: -500, y: -1500 }]

    sim.step(0.1)

    expect(pathIntersectsBox({ x: truck.x, y: truck.y }, truck.waypoints, southRwy)).toBe(false)
  })

  it('keeps ADLER GSE vehicles finite, on non-runway coordinates, and conserved (WITHOUT Rapier2D)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'ROADINV1', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    arr.state = 'TAXI_IN'
    arr.z = 0
    arr.distance = 0
    arr.x = -1900
    arr.y = 50
    arr.gs = 8

    assertVehiclesSafe(sim)
  })

  it('keeps ADLER GSE vehicles finite, on non-runway coordinates, and conserved (WITH Rapier2D WASM)', async () => {
    const ready = await initRapierPhysics()
    expect(ready).toBe(true)

    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'ROADINV2', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    arr.state = 'TAXI_IN'
    arr.z = 0
    arr.distance = 0
    arr.x = -1900
    arr.y = 50
    arr.gs = 8

    assertVehiclesSafe(sim)
  })
})

function assertVehiclesSafe(sim: ReturnType<typeof createPreStagedTestSimulation>) {
  for (let i = 0; i < 120; i++) {
    sim.step(1)
    for (const v of sim.state.gse?.vehicles ?? []) {
      expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true)
      const inRunway = RUNWAY_SURFACES.some(
        z => v.x > z.minX && v.x < z.maxX && v.y > z.minY && v.y < z.maxY,
      )
      expect(inRunway).toBe(false)
    }
  }
  expect(sim.state.gse?.vehicles.length).toBe(115)
}
