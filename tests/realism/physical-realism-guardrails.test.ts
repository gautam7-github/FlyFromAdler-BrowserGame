import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import { delta } from '../../src/model/flight/physics'
import { initRapierPhysics } from '../../src/model/brain/physics-world'
import {
  distanceToServiceRoad,
  EGLL_BANDS,
  EGLL_FACILITIES,
  EGLL_HANGAR_APRONS,
  EGLL_HANGARS,
  EGLL_SUPPORT_BUILDINGS,
  getHangarBaySlot,
  isPointInHangarApron,
  routeGseToHangar,
  routeGseToStand,
} from '../../src/model/data/egll-airfield-map'
import type { Point, SimState } from '../../src/model/types'
import egllData from '../../src/model/data/egll.json'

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

function pointInsideStandApron(p: Point, standId?: string): boolean {
  const nodes = (egllData.graph.nodes as { id: string; kind: string; x: number; y: number }[]).filter(
    n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY'
  )
  for (const n of nodes) {
    if (standId && n.id !== standId) continue
    const roadY =
      n.id.startsWith('T4') ? EGLL_BANDS.t4HeadRoadY
      : n.id.startsWith('BAY') ? EGLL_BANDS.remoteBayRoadY
      : n.y >= 0 ? EGLL_BANDS.northHeadRoadY
      : EGLL_BANDS.southHeadRoadY
    const minY = Math.min(roadY, n.y) - 30
    const maxY = Math.max(roadY, n.y) + 30
    if (p.x >= n.x - 32 && p.x <= n.x + 32 && p.y >= minY && p.y <= maxY) {
      return true
    }
  }
  return false
}

function buildingBoxes() {
  const boxes: { id: string; minX: number; maxX: number; minY: number; maxY: number }[] = [
    ...EGLL_HANGARS.map(h => ({
      id: h.id,
      minX: h.x - h.width * 0.5 + 1.5,
      maxX: h.x + h.width * 0.5 - 1.5,
      minY: h.y - h.depth * 0.5 + 1.5,
      maxY: h.y + h.depth * 0.5 - 1.5,
    })),
    ...EGLL_SUPPORT_BUILDINGS.map(b => ({
      id: b.id,
      minX: b.x - b.width * 0.5 + 1.5,
      maxX: b.x + b.width * 0.5 - 1.5,
      minY: b.y - b.depth * 0.5 + 1.5,
      maxY: b.y + b.depth * 0.5 - 1.5,
    })),
    ...EGLL_FACILITIES.map(f => ({
      id: f.id,
      minX: f.x - f.width * 0.5 + 1.5,
      maxX: f.x + f.width * 0.5 - 1.5,
      minY: f.y - f.depth * 0.5 + 1.5,
      maxY: f.y + f.depth * 0.5 - 1.5,
    })),
  ]
  return boxes
}

describe('Physical & Aviation Realism Guardrails (EGLL)', () => {
  // Terminal 4 building physical roof footprint (derived from T4-1..20 stands + yFront = -60, depth = 50)
  const T4_BUILDING_ROOF = {
    id: 'TERMINAL_4',
    minX: -780,
    maxX: 720,
    minY: -1312,
    maxY: -1264,
  }

  // Active surface of Runway 27L/09R (excluding the subterranean West Cargo Tunnel at x = -1910)
  const RUNWAY_27L_SURFACE = {
    id: 'RUNWAY_27L_09R',
    minX: -1860,
    maxX: 1950,
    minY: -685,
    maxY: -635,
  }

  const RUNWAY_27R_SURFACE = {
    id: 'RUNWAY_27R_09L',
    minX: -1860,
    maxX: 1950,
    minY: 635,
    maxY: 685,
  }

  const ALL_BUILDINGS = buildingBoxes()

  function assertRoadConfinementFor240s(stateGetter: () => SimState, stepFn: (sec: number) => void) {
    const prevPose = new Map<string, { x: number; y: number; heading: number; speed: number }>()
    let observedMovingSamples = 0

    for (let sec = 0; sec < 240; sec++) {
      stepFn(1)
      const gse = stateGetter().gse!
      for (const v of gse.vehicles) {
        if (v.state === 'PARKED_IN_HANGAR') {
          prevPose.delete(v.id)
          continue
        }

        expect(Number.isFinite(v.x)).toBe(true)
        expect(Number.isFinite(v.y)).toBe(true)
        expect(Number.isFinite(v.heading)).toBe(true)

        // 1. Strict paved-surface confinement (<= 8.5m from service road, OR hangar forecourt apron, OR stand apron box)
        const roadDist = distanceToServiceRoad(v)
        const onApron = isPointInHangarApron(v, 3)
        const onStandApron = pointInsideStandApron(v, v.standId || undefined)
        const confined = roadDist <= 8.5 || onApron || onStandApron
        if (!confined) {
          throw new Error(
            `Off-road GSE violation at t=${sec}s: ${v.id} (${v.state}, stand=${v.standId}) at (${v.x.toFixed(1)}, ${v.y.toFixed(1)}) roadDist=${roadDist.toFixed(2)}m`
          )
        }

        // 2. Zero vehicles inside hangar roofs, support buildings, Terminal 4 roof, or active runway surfaces
        for (const box of [T4_BUILDING_ROOF, RUNWAY_27L_SURFACE, RUNWAY_27R_SURFACE, ...ALL_BUILDINGS]) {
          const inside = v.x > box.minX && v.x < box.maxX && v.y > box.minY && v.y < box.maxY
          if (inside) {
            throw new Error(
              `GSE building/runway intrusion at t=${sec}s: ${v.id} (${v.state}) inside ${box.id} at (${v.x.toFixed(1)}, ${v.y.toFixed(1)})`
            )
          }
        }

        // 3. Heading aligns with travel direction (no sideways crabbing or instant 90° snaps!)
        const prev = prevPose.get(v.id)
        if (prev && v.speed > 1.5) {
          const moveDist = Math.hypot(v.x - prev.x, v.y - prev.y)
          if (moveDist > 1.0) {
            observedMovingSamples++
            const travelHeading = Math.atan2(v.x - prev.x, v.y - prev.y)
            const crabErr = Math.abs(delta(travelHeading - v.heading))
            // Over a 1s sample on an R=11.8m corner at 5.5 m/s, max chord-vs-tangent lag is ~0.28 rad (~16°); cap generously at 0.7 rad (~40°)
            expect(crabErr).toBeLessThan(0.7)
          }
        }
        prevPose.set(v.id, { x: v.x, y: v.y, heading: v.heading, speed: v.speed })

        // 4. Valid finite articulated dolly headings within anti-jackknife envelope
        if (v.kind === 'BAGGAGE' && v.dollyHeadings) {
          expect(Number.isFinite(v.dollyHeadings[0])).toBe(true)
          expect(Number.isFinite(v.dollyHeadings[1])).toBe(true)
          expect(Math.abs(delta(v.heading - v.dollyHeadings[0]))).toBeLessThanOrEqual(1.2)
          expect(Math.abs(delta(v.dollyHeadings[0] - v.dollyHeadings[1]))).toBeLessThanOrEqual(1.2)
        }
      }
    }

    expect(observedMovingSamples).toBeGreaterThan(20)
  }

  it('never routes any GSE vehicle through the Terminal 4 building roof (dispatch OR mid-route recall)', () => {
    const gseT4 = EGLL_HANGARS.find(h => h.id === 'GSE-T4')!
    const sampleT4Stands = [
      { id: 'T4-1', pt: { x: -740, y: -1203 } },
      { id: 'T4-10', pt: { x: -40, y: -1203 } },
      { id: 'T4-20', pt: { x: 685, y: -1203 } },
    ]

    for (const stand of sampleT4Stands) {
      // 1. Dispatch from GSE-T4 to stand
      const toStand = routeGseToStand(gseT4, stand.id, stand.pt)
      expect(pathIntersectsBox(gseT4, toStand, T4_BUILDING_ROOF)).toBe(false)

      // 2. Normal return from stand to GSE-T4
      const toHangar = routeGseToHangar(stand.pt, stand.id, gseT4)
      expect(pathIntersectsBox(stand.pt, toHangar, T4_BUILDING_ROOF)).toBe(false)

      // 3. Mid-dispatch recall while driving along T4 Back Road (the exact regression caught by user!)
      const midBackRoad: Point = { x: -420, y: EGLL_BANDS.t4BackRoadY }
      const recalled = routeGseToHangar(midBackRoad, stand.id, gseT4)
      expect(pathIntersectsBox(midBackRoad, recalled, T4_BUILDING_ROOF)).toBe(false)
    }
  })

  it('never routes any GSE vehicle across the Runway 27L active surface', () => {
    const gseT3 = EGLL_HANGARS.find(h => h.id === 'GSE-T3')!
    const gseT4 = EGLL_HANGARS.find(h => h.id === 'GSE-T4')!
    const t4Stand = { x: -40, y: -1203 }
    const t3Stand = { x: -40, y: -242 }

    // Even cross-field dispatches MUST use the West Cargo Tunnel at x = -1910, never Runway 27L surface!
    const crossToT4 = routeGseToStand(gseT3, 'T4-10', t4Stand)
    expect(pathIntersectsBox(gseT3, crossToT4, RUNWAY_27L_SURFACE)).toBe(false)

    const crossToT3 = routeGseToStand(gseT4, 'T3S-20', t3Stand)
    expect(pathIntersectsBox(gseT4, crossToT3, RUNWAY_27L_SURFACE)).toBe(false)

    const returnCross = routeGseToHangar(t4Stand, 'T4-10', gseT3)
    expect(pathIntersectsBox(t4Stand, returnCross, RUNWAY_27L_SURFACE)).toBe(false)
  })

  it('produces smooth rounded corner fillets (no 90-degree instant snap turns) and articulated dollies', () => {
    const sim = createSimulation({ airport: 'EGLL', seed: 'REALISM1' })
    const gseT4 = EGLL_HANGARS.find(h => h.id === 'GSE-T4')!
    const slot = getHangarBaySlot(gseT4, 'BAGGAGE', 1)
    const route = routeGseToStand(slot, 'T4-2', { x: -675, y: -1203 }, gseT4)

    // Smoothed route exits bay via forecourt lane -> driveway -> circular fillets (> 12 points)
    expect(route.length).toBeGreaterThan(12)
    expect(EGLL_HANGAR_APRONS.length).toBe(4)

    // Every hangar bay slot sits strictly on its concrete forecourt apron, outside the hangar roof
    for (const h of EGLL_HANGARS) {
      for (const kind of ['BAGGAGE', 'FUEL'] as const) {
        for (let i = 1; i <= 4; i++) {
          const s = getHangarBaySlot(h, kind, i)
          expect(isPointInHangarApron(s, 0.5)).toBe(true)
        }
      }
    }

    // Step simulation and verify every active baggage train maintains valid finite articulated dolly headings
    sim.step(20)
    const activeBags = sim.state.gse?.vehicles.filter(v => v.kind === 'BAGGAGE' && v.state !== 'PARKED_IN_HANGAR') ?? []
    for (const v of activeBags) {
      if (v.dollyHeadings) {
        expect(Number.isFinite(v.dollyHeadings[0])).toBe(true)
        expect(Number.isFinite(v.dollyHeadings[1])).toBe(true)
      }
      // No active vehicle may ever be sitting on top of the Terminal 4 roof!
      const onT4Roof =
        v.x > T4_BUILDING_ROOF.minX &&
        v.x < T4_BUILDING_ROOF.maxX &&
        v.y > T4_BUILDING_ROOF.minY &&
        v.y < T4_BUILDING_ROOF.maxY
      expect(onT4Roof).toBe(false)
    }
  })

  it('AirportBrain runtime enforcer actively intercepts & reroutes an injected illegal runway crossing route on ALDER at 60 Hz', () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'BRAINENF' })
    const gse = sim.state.gse!
    const truck = gse.vehicles[0]
    const southRwy = { minX: -2380, maxX: 1050, minY: -1230, maxY: -1170 }

    // Inject an illegal route cutting straight across active ALDER runway 08R/26L.
    truck.state = 'RETURNING'
    truck.x = -500
    truck.y = -620
    truck.targetX = -500
    truck.targetY = -1500
    truck.waypoints = [{ x: -500, y: -1500 }]

    sim.step(0.1)

    expect(pathIntersectsBox({ x: truck.x, y: truck.y }, truck.waypoints, southRwy)).toBe(false)
  })

  it('keeps ALDER GSE vehicles finite, on non-runway coordinates, and conserved (WITHOUT Rapier2D)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'ROADINV1', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    arr.state = 'TAXI_IN'
    arr.z = 0
    arr.distance = 0
    arr.x = -1900
    arr.y = 50
    arr.gs = 8

    for (let i = 0; i < 120; i++) {
      sim.step(1)
      for (const v of sim.state.gse?.vehicles ?? []) {
        expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true)
        const onNorth = v.x > -2840 && v.x < 1040 && v.y > 1265 && v.y < 1335
        const onSouth = v.x > -2380 && v.x < 1050 && v.y > -1230 && v.y < -1170
        expect(onNorth || onSouth).toBe(false)
      }
    }
    expect(sim.state.gse?.vehicles.length).toBe(22)
  })

  it('keeps ALDER GSE vehicles finite, on non-runway coordinates, and conserved (WITH Rapier2D WASM)', async () => {
    const ready = await initRapierPhysics()
    expect(ready).toBe(true)

    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'ROADINV2', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    arr.state = 'TAXI_IN'
    arr.z = 0
    arr.distance = 0
    arr.x = -1900
    arr.y = 50
    arr.gs = 8

    for (let i = 0; i < 120; i++) {
      sim.step(1)
      for (const v of sim.state.gse?.vehicles ?? []) {
        expect(Number.isFinite(v.x) && Number.isFinite(v.y)).toBe(true)
        const onNorth = v.x > -2840 && v.x < 1040 && v.y > 1265 && v.y < 1335
        const onSouth = v.x > -2380 && v.x < 1050 && v.y > -1230 && v.y < -1170
        expect(onNorth || onSouth).toBe(false)
      }
    }
    expect(sim.state.gse?.vehicles.length).toBe(22)
  })
})
