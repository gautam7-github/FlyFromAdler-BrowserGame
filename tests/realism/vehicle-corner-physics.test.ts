import { describe, expect, it } from 'vitest'
import {
  VEHICLE_KINEMATICS_PROFILES,
  cornerSpeedCap,
  createKinematicPose,
  getComboFootprints,
  isCrossingOccupiedByCombo,
  minTurnRadius,
  planFilletPath,
  stepVehicleKinematics,
  type AxisBox,
  type VehicleKinematicsProfile,
} from '../../src/model/surface/vehicle-kinematics'
import { paintVehicleKinematicsDebug } from '../../src/view/canvas/vehicle-debug'

const DT = 1 / 60

/** Seeded 90° right-hand apron turn: North (+y) to (0, 30), then East (+x) to (40, 30). */
const TURN_WAYPOINTS = [
  { x: 0, y: 0 },
  { x: 0, y: 30 },
  { x: 40, y: 30 },
]

/** Crossing box placed on the exit leg so the tractor clears while trailing dollies are still inside. */
const EXIT_CROSSING: AxisBox = { minX: 10, maxX: 16, minY: 25, maxY: 35 }

function runTurn(profile: VehicleKinematicsProfile, maxRadiusM: number, surface: 'DRY' | 'WET') {
  const plan = planFilletPath(TURN_WAYPOINTS, profile, maxRadiusM, surface, true)
  const pose = createKinematicPose(0, 0, 0, profile, false)
  const arcSeg = plan.segments.find(s => s.kind === 'ARC')
  let maxSteerRate = 0
  let speedAtArcEntry: number | null = null
  let speedAt18m: number | null = null
  let maxTractorFrontR = 0
  let minTractorRearR = Infinity
  let minLastDollyR = Infinity
  let maxDrawbarErr = 0
  let sawTractorClearedWhileDollyInside = false
  let crossingClearedAfter = false
  let wasOccupied = false
  let blocked = false
  let arrived = false

  const rearAxleTrail = [{ x: pose.rearAxleX, y: pose.rearAxleY }]
  const dollyTrails = pose.dollies.map(d => [{ x: d.rearAxleX, y: d.rearAxleY }])
  const sweptPolygons: ReturnType<typeof getComboFootprints>[number][] = []

  for (let i = 0; i < 60 * 60; i++) {
    const prevSteer = pose.steerAngle
    const prevHeading = pose.heading
    const res = stepVehicleKinematics(pose, plan, profile, DT)
    const steerRate = Math.abs(pose.steerAngle - prevSteer) / DT
    maxSteerRate = Math.max(maxSteerRate, steerRate)

    // Verify exact bicycle law & zero lateral slip on every moving tick.
    const expectedYaw = (pose.speed * Math.tan(pose.steerAngle)) / profile.wheelbase
    expect(Math.abs(pose.yawRate - expectedYaw)).toBeLessThan(1e-9)
    expect(pose.lateralSpeed).toBe(0)
    if (pose.speed === 0) expect(Math.abs(pose.heading - prevHeading)).toBe(0)

    if (speedAt18m === null && pose.s >= 18) speedAt18m = pose.speed
    if (arcSeg && speedAtArcEntry === null && pose.s >= arcSeg.sStart) speedAtArcEntry = pose.speed

    if (arcSeg?.center) {
      const c = arcSeg.center
      const raDist = Math.hypot(pose.rearAxleX - c.x, pose.rearAxleY - c.y)
      if (pose.s >= arcSeg.sStart && pose.s <= arcSeg.sEnd) {
        minTractorRearR = Math.min(minTractorRearR, raDist)
      }
      const frontX = pose.rearAxleX + Math.sin(pose.heading) * (profile.wheelbase + profile.frontOverhang)
      const frontY = pose.rearAxleY + Math.cos(pose.heading) * (profile.wheelbase + profile.frontOverhang)
      if (pose.s >= arcSeg.sStart && pose.s <= arcSeg.sEnd) {
        maxTractorFrontR = Math.max(maxTractorFrontR, Math.hypot(frontX - c.x, frontY - c.y))
      }
      if (pose.dollies.length) {
        const last = pose.dollies[pose.dollies.length - 1]
        const dDist = Math.hypot(last.rearAxleX - c.x, last.rearAxleY - c.y)
        minLastDollyR = Math.min(minLastDollyR, dDist)
      }
    }

    // Verify exact drawbar length preservation on every hitch.
    let hx = pose.rearAxleX - Math.sin(pose.heading) * profile.rearHitchOffset
    let hy = pose.rearAxleY - Math.cos(pose.heading) * profile.rearHitchOffset
    for (const d of pose.dollies) {
      const err = Math.abs(Math.hypot(hx - d.rearAxleX, hy - d.rearAxleY) - profile.drawbarLength)
      maxDrawbarErr = Math.max(maxDrawbarErr, err)
      hx = d.rearAxleX - Math.sin(d.heading) * profile.dollyRearHitchOffset
      hy = d.rearAxleY - Math.cos(d.heading) * profile.dollyRearHitchOffset
    }

    // Check crossing lock vs tractor-only vs full combo (including final dolly).
    const comboOcc = isCrossingOccupiedByCombo(pose, profile, EXIT_CROSSING)
    const tractorRearCleared = pose.rearAxleX - profile.rearOverhang > EXIT_CROSSING.maxX
    if (comboOcc) wasOccupied = true
    if (wasOccupied && tractorRearCleared && comboOcc) {
      sawTractorClearedWhileDollyInside = true
    }
    if (wasOccupied && !comboOcc) {
      crossingClearedAfter = true
    }

    if (i % 10 === 0) {
      rearAxleTrail.push({ x: pose.rearAxleX, y: pose.rearAxleY })
      pose.dollies.forEach((d, idx) => dollyTrails[idx].push({ x: d.rearAxleX, y: d.rearAxleY }))
      sweptPolygons.push(...getComboFootprints(pose, profile))
    }

    if (res.arrived) {
      arrived = true
      break
    }
    if (res.blocked) {
      blocked = true
      break
    }
  }

  return {
    plan,
    pose,
    arrived,
    blocked,
    maxSteerRate,
    speedAtArcEntry,
    speedAt18m,
    maxTractorFrontR,
    minTractorRearR,
    minLastDollyR,
    maxDrawbarErr,
    sawTractorClearedWhileDollyInside,
    crossingClearedAfter,
    rearAxleTrail,
    dollyTrails,
    sweptPolygons,
    arcSeg,
  }
}

describe('Real bicycle steering, straight-curve-straight corners, dolly offtracking & wet crossing locks', () => {
  it('computes the exact 8 m @ 0.8 m/s² corner speed cap (~9.1 km/h)', () => {
    const cap = cornerSpeedCap(0.8, 8)
    expect(cap).toBeCloseTo(Math.sqrt(6.4), 6)
    expect(cap * 3.6).toBeCloseTo(9.11, 1)
  })

  it('runs OPS_VAN, FUEL tanker, and BAGGAGE tractor+2 dollies through the same seeded 90° R=8m apron turn', () => {
    // 1. Ops van fits R=8m cleanly with continuous steering and brakes before the bend.
    const van = runTurn(VEHICLE_KINEMATICS_PROFILES.OPS_VAN, 8, 'DRY')
    expect(van.plan.fit).toBe(true)
    expect(van.arrived).toBe(true)
    expect(van.maxSteerRate).toBeLessThanOrEqual(VEHICLE_KINEMATICS_PROFILES.OPS_VAN.maxSteerRateRadps + 1e-4)
    expect(van.speedAtArcEntry!).toBeLessThanOrEqual(cornerSpeedCap(1.6, 8) + 0.15)
    expect(van.maxTractorFrontR).toBeGreaterThan(van.minTractorRearR)

    // 2. Fuel tanker cannot fit R=8m (R_min ≈ 9.35 m > 8 m) and MUST stop cleanly before entry!
    expect(minTurnRadius(VEHICLE_KINEMATICS_PROFILES.FUEL)).toBeGreaterThan(8)
    const tankerTight = runTurn(VEHICLE_KINEMATICS_PROFILES.FUEL, 8, 'DRY')
    expect(tankerTight.plan.fit).toBe(false)
    expect(tankerTight.blocked).toBe(true)
    expect(tankerTight.arrived).toBe(false)
    expect(tankerTight.pose.speed).toBe(0)
    expect(tankerTight.pose.y).toBeLessThan(30) // Stopped strictly before the bend!

    // On a wider R=12m apron curve, the tanker fits and decelerates before entry.
    const tankerWide = runTurn(VEHICLE_KINEMATICS_PROFILES.FUEL, 12, 'DRY')
    expect(tankerWide.plan.fit).toBe(true)
    expect(tankerWide.arrived).toBe(true)
    expect(tankerWide.speedAtArcEntry!).toBeLessThanOrEqual(cornerSpeedCap(0.8, 12) + 0.15)

    // 3. Baggage tractor + 2 dollies fits R=8m, preserves drawbar length, shows exact FHWA offtracking,
    // and keeps the exit crossing locked until the final dolly clears!
    const bagDry = runTurn(VEHICLE_KINEMATICS_PROFILES.BAGGAGE, 8, 'DRY')
    expect(bagDry.plan.fit).toBe(true)
    expect(bagDry.arrived).toBe(true)
    expect(bagDry.maxSteerRate).toBeLessThanOrEqual(VEHICLE_KINEMATICS_PROFILES.BAGGAGE.maxSteerRateRadps + 1e-4)
    expect(bagDry.speedAtArcEntry!).toBeLessThanOrEqual(cornerSpeedCap(0.8, 8) + 0.15)
    expect(bagDry.maxDrawbarErr).toBeLessThan(1e-6)
    // FHWA low-speed offtracking: last dolly cuts FARTHER inside, front overhang swings OUTSIDE.
    expect(bagDry.minLastDollyR).toBeLessThan(bagDry.minTractorRearR)
    expect(bagDry.maxTractorFrontR).toBeGreaterThan(bagDry.minTractorRearR)
    // Crossing stays locked while tractor rear clears and final dolly is still inside, then releases.
    expect(bagDry.sawTractorClearedWhileDollyInside).toBe(true)
    expect(bagDry.crossingClearedAfter).toBe(true)
  })

  it('slows earlier and enters slower in WET conditions while keeping the crossing locked until final dolly clears', () => {
    const dry = runTurn(VEHICLE_KINEMATICS_PROFILES.BAGGAGE, 8, 'DRY')
    const wet = runTurn(VEHICLE_KINEMATICS_PROFILES.BAGGAGE, 8, 'WET')
    expect(wet.plan.fit).toBe(true)
    expect(wet.arrived).toBe(true)
    expect(wet.speedAtArcEntry!).toBeLessThan(dry.speedAtArcEntry!)
    expect(wet.speedAt18m!).toBeLessThanOrEqual(dry.speedAt18m!)
    expect(wet.maxDrawbarErr).toBeLessThan(1e-6)
    expect(wet.sawTractorClearedWhileDollyInside).toBe(true)
    expect(wet.crossingClearedAfter).toBe(true)
  })

  it('renders rear-axle paths, wheel angles, and swept footprints cleanly via the read-only debug overlay', () => {
    const bag = runTurn(VEHICLE_KINEMATICS_PROFILES.BAGGAGE, 8, 'DRY')
    const ops: string[] = []
    const g = {
      save: () => ops.push('save'),
      restore: () => ops.push('restore'),
      beginPath: () => ops.push('beginPath'),
      moveTo: () => {},
      lineTo: () => {},
      closePath: () => {},
      fill: () => ops.push('fill'),
      stroke: () => ops.push('stroke'),
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
    } as unknown as CanvasRenderingContext2D

    paintVehicleKinematicsDebug(
      g,
      { cx: 10, cy: 20, scale: 8, w: 800, h: 600 } as unknown as Parameters<typeof paintVehicleKinematicsDebug>[1],
      {
        profile: VEHICLE_KINEMATICS_PROFILES.BAGGAGE,
        rearAxleTrail: bag.rearAxleTrail,
        dollyTrails: bag.dollyTrails,
        sweptPolygons: bag.sweptPolygons,
        currentPose: bag.pose,
        crossingZone: EXIT_CROSSING,
        crossingOccupied: false,
      },
    )
    expect(ops.filter(x => x === 'stroke').length).toBeGreaterThan(5)
    expect(ops[0]).toBe('save')
    expect(ops.at(-1)).toBe('restore')
  })
})
