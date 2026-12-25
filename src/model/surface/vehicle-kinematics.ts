import type { GseKind, Point, Surface, TugClass } from '../types'
import { clamp, delta } from '../flight/physics'
import { GSE_ROLE_SPECS, type GseVehicleRole } from './gse-roles'

export type VehicleKinematicsClass = 'OPS_VAN' | 'APRON_BUS' | 'FUEL' | 'BAGGAGE' | 'TUG_NARROW' | 'TUG_WIDE' | 'TUG_SUPER'

export interface VehicleKinematicsProfile {
  readonly id: VehicleKinematicsClass
  readonly wheelbase: number        // m (rear axle to front axle)
  readonly frontOverhang: number    // m (ahead of front axle)
  readonly rearOverhang: number     // m (behind rear axle)
  readonly bodyWidth: number        // m
  readonly maxSteerRad: number      // rad (front wheel max lock)
  readonly maxSteerRateRadps: number // rad/s
  readonly maxLatAccel: number      // m/s² (dry game-tuned limit)
  readonly maxAccel: number         // m/s²
  readonly maxBrake: number         // m/s² (dry service braking)
  readonly maxSpeed: number         // m/s
  readonly rearHitchOffset: number  // m behind rear axle (0 if no hitch)
  readonly dollyCount: number
  readonly dollyLength: number      // m
  readonly dollyWidth: number       // m
  readonly drawbarLength: number    // m (exact pin-to-axle rigid drawbar)
  readonly dollyRearHitchOffset: number // m behind dolly axle to next pin
  readonly maxArticulationRad: number   // rad anti-jackknife limit
}

const DEG = Math.PI / 180

export const VEHICLE_KINEMATICS_PROFILES: Record<VehicleKinematicsClass, VehicleKinematicsProfile> = {
  OPS_VAN: {
    id: 'OPS_VAN',
    wheelbase: 2.9,
    frontOverhang: 0.9,
    rearOverhang: 1.0,
    bodyWidth: 2.0,
    maxSteerRad: 38 * DEG,
    maxSteerRateRadps: 1.35,
    maxLatAccel: 1.6,
    maxAccel: 2.8,
    maxBrake: 4.5,
    maxSpeed: 13.4,
    rearHitchOffset: 0,
    dollyCount: 0,
    dollyLength: 0,
    dollyWidth: 0,
    drawbarLength: 0,
    dollyRearHitchOffset: 0,
    maxArticulationRad: 0,
  },
  APRON_BUS: {
    id: 'APRON_BUS',
    wheelbase: 6.2,
    frontOverhang: 2.4,
    rearOverhang: 2.8,
    bodyWidth: 2.8,
    maxSteerRad: 40 * DEG,
    maxSteerRateRadps: 0.72,
    maxLatAccel: 0.9,
    maxAccel: 1.4,
    maxBrake: 3.0,
    maxSpeed: 10.0,
    rearHitchOffset: 0,
    dollyCount: 0,
    dollyLength: 0,
    dollyWidth: 0,
    drawbarLength: 0,
    dollyRearHitchOffset: 0,
    maxArticulationRad: 0,
  },
  FUEL: {
    id: 'FUEL',
    wheelbase: 5.4,
    frontOverhang: 1.8,
    rearOverhang: 2.4,
    bodyWidth: 2.6,
    maxSteerRad: 30 * DEG,
    maxSteerRateRadps: 0.65,
    maxLatAccel: 0.8,
    maxAccel: 1.3,
    maxBrake: 2.8,
    maxSpeed: 8.5,
    rearHitchOffset: 0,
    dollyCount: 0,
    dollyLength: 0,
    dollyWidth: 0,
    drawbarLength: 0,
    dollyRearHitchOffset: 0,
    maxArticulationRad: 0,
  },
  BAGGAGE: {
    id: 'BAGGAGE',
    wheelbase: 2.4,
    frontOverhang: 0.8,
    rearOverhang: 0.8,
    bodyWidth: 2.0,
    maxSteerRad: 42 * DEG,
    maxSteerRateRadps: 1.15,
    maxLatAccel: 0.8,
    maxAccel: 2.0,
    maxBrake: 3.4,
    maxSpeed: 8.5,
    rearHitchOffset: 1.1,
    dollyCount: 2,
    dollyLength: 3.2,
    dollyWidth: 1.8,
    drawbarLength: 3.6,
    dollyRearHitchOffset: 1.7,
    maxArticulationRad: 1.15,
  },
  TUG_NARROW: {
    id: 'TUG_NARROW',
    wheelbase: 3.2,
    frontOverhang: 0.9,
    rearOverhang: 0.9,
    bodyWidth: 2.5,
    maxSteerRad: 42 * DEG,
    maxSteerRateRadps: 1.0,
    maxLatAccel: 1.0,
    maxAccel: 1.8,
    maxBrake: 3.6,
    maxSpeed: 8.5,
    rearHitchOffset: 0,
    dollyCount: 0,
    dollyLength: 0,
    dollyWidth: 0,
    drawbarLength: 0,
    dollyRearHitchOffset: 0,
    maxArticulationRad: 0,
  },
  TUG_WIDE: {
    id: 'TUG_WIDE',
    wheelbase: 3.8,
    frontOverhang: 1.1,
    rearOverhang: 1.1,
    bodyWidth: 3.0,
    maxSteerRad: 38 * DEG,
    maxSteerRateRadps: 0.85,
    maxLatAccel: 0.85,
    maxAccel: 1.5,
    maxBrake: 3.2,
    maxSpeed: 8.0,
    rearHitchOffset: 0,
    dollyCount: 0,
    dollyLength: 0,
    dollyWidth: 0,
    drawbarLength: 0,
    dollyRearHitchOffset: 0,
    maxArticulationRad: 0,
  },
  TUG_SUPER: {
    id: 'TUG_SUPER',
    wheelbase: 4.4,
    frontOverhang: 1.3,
    rearOverhang: 1.3,
    bodyWidth: 3.6,
    maxSteerRad: 34 * DEG,
    maxSteerRateRadps: 0.72,
    maxLatAccel: 0.7,
    maxAccel: 1.2,
    maxBrake: 2.8,
    maxSpeed: 7.2,
    rearHitchOffset: 0,
    dollyCount: 0,
    dollyLength: 0,
    dollyWidth: 0,
    drawbarLength: 0,
    dollyRearHitchOffset: 0,
    maxArticulationRad: 0,
  },
}

export function getKinematicsProfile(kind: GseKind, tugClass?: TugClass): VehicleKinematicsProfile {
  if (kind === 'FUEL') return VEHICLE_KINEMATICS_PROFILES.FUEL
  if (kind === 'BAGGAGE') return VEHICLE_KINEMATICS_PROFILES.BAGGAGE
  if (tugClass === 'SUPER') return VEHICLE_KINEMATICS_PROFILES.TUG_SUPER
  if (tugClass === 'WIDE') return VEHICLE_KINEMATICS_PROFILES.TUG_WIDE
  return VEHICLE_KINEMATICS_PROFILES.TUG_NARROW
}

const roleProfileCache = new Map<string, VehicleKinematicsProfile>()

/** Kinematics profile for any of the 21 declared GSE roles (cached, zero per-tick allocations). */
export function getRoleKinematicsProfile(role: GseVehicleRole, tugClass?: TugClass): VehicleKinematicsProfile {
  if (role === 'TUG_HEAVY' && tugClass === 'SUPER') return VEHICLE_KINEMATICS_PROFILES.TUG_SUPER
  const cached = roleProfileCache.get(role)
  if (cached) return cached
  const spec = GSE_ROLE_SPECS[role]
  const base =
    role === 'APRON_BUS' || role === 'ARFF_TENDER' || role === 'DEICE_RIG'
      ? VEHICLE_KINEMATICS_PROFILES.APRON_BUS
      : role === 'FOLLOW_ME' || role === 'CREW_VAN' || role === 'CLEANING_VAN' || role === 'GPU_CART' || role === 'ASU_TRUCK'
        ? VEHICLE_KINEMATICS_PROFILES.OPS_VAN
        : getKinematicsProfile(spec.coreKind, role === 'TUG_HEAVY' ? 'WIDE' : tugClass)
  const frontOverhang = Math.max(0.6, (spec.lengthM - spec.wheelbaseM) * 0.44)
  const rearOverhang = Math.max(0.6, spec.lengthM - spec.wheelbaseM - frontOverhang)
  const profile: VehicleKinematicsProfile = {
    ...base,
    wheelbase: spec.wheelbaseM,
    frontOverhang,
    rearOverhang,
    bodyWidth: spec.widthM,
    maxAccel: spec.maxAccel,
    maxBrake: spec.maxBrake,
    maxSpeed: spec.maxSpeedPerimMps,
    rearHitchOffset: spec.dollyCount > 0 ? base.rearHitchOffset : 0,
    dollyCount: spec.dollyCount,
    dollyLength: spec.dollyLengthM,
    dollyWidth: spec.dollyWidthM,
    drawbarLength: spec.drawbarLengthM,
  }
  roleProfileCache.set(role, profile)
  return profile
}

/** Surface grip multiplier scaling lateral cornering limit and braking deceleration. */
export function surfaceGripFactor(surface: Surface): number {
  switch (surface) {
    case 'DAMP':
      return 0.82
    case 'WET':
      return 0.62
    case 'CONTAMINATED':
      return 0.4
    default:
      return 1.0
  }
}

/** Minimum rear-axle turning radius R_min = wheelbase / tan(maxSteer). */
export function minTurnRadius(profile: VehicleKinematicsProfile): number {
  return profile.wheelbase / Math.tan(profile.maxSteerRad)
}

/** Corner speed cap v = sqrt(latAccelLimit * turnRadius). */
export function cornerSpeedCap(latAccelLimit: number, turnRadius: number): number {
  return Math.sqrt(Math.max(0, latAccelLimit) * Math.max(0, turnRadius))
}

export interface FilletSegment {
  kind: 'LINE' | 'ARC'
  sStart: number
  sEnd: number
  length: number
  startHeading: number
  endHeading: number
  /** 0 on LINE; signed ±1/R on ARC (+ = clockwise / right turn in CW-from-North frame). */
  curvature: number
  radius: number
  start: Point
  end: Point
  center?: Point
}

export interface UnfitCorner {
  vertexIndex: number
  sEntry: number
  requiredRadius: number
  availableRadius: number
  turnAngleRad: number
  reason: string
}

export interface FilletPlan {
  segments: FilletSegment[]
  samples: { x: number; y: number; heading: number; s: number; curvature: number; vMax: number }[]
  totalLength: number
  stopAtS: number
  fit: boolean
  unfitCorner?: UnfitCorner
  surface: Surface
  latAccelEff: number
  brakeEff: number
}

export interface DollyPose {
  x: number
  y: number
  heading: number
  rearAxleX: number
  rearAxleY: number
  hitchX: number
  hitchY: number
  wheelAngle: number
}

export interface KinematicPose {
  rearAxleX: number
  rearAxleY: number
  x: number
  y: number
  heading: number
  steerAngle: number
  speed: number
  yawRate: number
  lateralSpeed: number
  s: number
  cursor: number
  dollies: DollyPose[]
  blockedByUnfitCorner: boolean
}

export interface AxisBox {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

const fwdX = (h: number) => Math.sin(h)
const fwdY = (h: number) => Math.cos(h)
const rightX = (h: number) => Math.cos(h)
const rightY = (h: number) => -Math.sin(h)

export function bodyCenterFromRearAxle(
  rearAxleX: number,
  rearAxleY: number,
  heading: number,
  profile: VehicleKinematicsProfile,
): Point {
  const offset = (profile.wheelbase + profile.frontOverhang - profile.rearOverhang) * 0.5
  return { x: rearAxleX + fwdX(heading) * offset, y: rearAxleY + fwdY(heading) * offset }
}

export function rearAxleFromBodyCenter(
  centerX: number,
  centerY: number,
  heading: number,
  profile: VehicleKinematicsProfile,
): Point {
  const offset = (profile.wheelbase + profile.frontOverhang - profile.rearOverhang) * 0.5
  return { x: centerX - fwdX(heading) * offset, y: centerY - fwdY(heading) * offset }
}

export function createInitialDollies(
  rearAxleX: number,
  rearAxleY: number,
  heading: number,
  profile: VehicleKinematicsProfile,
): DollyPose[] {
  const dollies: DollyPose[] = []
  let hx = rearAxleX - fwdX(heading) * profile.rearHitchOffset
  let hy = rearAxleY - fwdY(heading) * profile.rearHitchOffset
  for (let i = 0; i < profile.dollyCount; i++) {
    const dAxleX = hx - fwdX(heading) * profile.drawbarLength
    const dAxleY = hy - fwdY(heading) * profile.drawbarLength
    const centerOffset = 0
    dollies.push({
      x: dAxleX + fwdX(heading) * centerOffset,
      y: dAxleY + fwdY(heading) * centerOffset,
      heading,
      rearAxleX: dAxleX,
      rearAxleY: dAxleY,
      hitchX: hx,
      hitchY: hy,
      wheelAngle: 0,
    })
    hx = dAxleX - fwdX(heading) * profile.dollyRearHitchOffset
    hy = dAxleY - fwdY(heading) * profile.dollyRearHitchOffset
  }
  return dollies
}

export function createKinematicPose(
  x: number,
  y: number,
  heading: number,
  profile: VehicleKinematicsProfile,
  fromBodyCenter = true,
): KinematicPose {
  const ra = fromBodyCenter ? rearAxleFromBodyCenter(x, y, heading, profile) : { x, y }
  const bc = bodyCenterFromRearAxle(ra.x, ra.y, heading, profile)
  return {
    rearAxleX: ra.x,
    rearAxleY: ra.y,
    x: bc.x,
    y: bc.y,
    heading,
    steerAngle: 0,
    speed: 0,
    yawRate: 0,
    lateralSpeed: 0,
    s: 0,
    cursor: 0,
    dollies: createInitialDollies(ra.x, ra.y, heading, profile),
    blockedByUnfitCorner: false,
  }
}

/**
 * Plans a validated straight–circular-arc–straight path with backward braking envelope.
 * Never invents sharp waypoint pivots: if a bend cannot fit the vehicle's minimum turning
 * radius inside available pavement, `fit = false` and `stopAtS` halts the vehicle before entry.
 */
export function planFilletPath(
  rawWaypoints: Point[],
  profile: VehicleKinematicsProfile,
  maxCornerRadiusM = 14,
  surface: Surface = 'DRY',
  enforceMinRadius = true,
): FilletPlan {
  const grip = surfaceGripFactor(surface)
  const latAccelEff = profile.maxLatAccel * grip
  const brakeEff = profile.maxBrake * grip
  const rMin = minTurnRadius(profile)

  // Clean duplicate points
  const pts: Point[] = []
  for (const p of rawWaypoints) {
    if (!pts.length || Math.hypot(p.x - pts[pts.length - 1].x, p.y - pts[pts.length - 1].y) > 0.15) {
      pts.push({ x: p.x, y: p.y })
    }
  }

  const segments: FilletSegment[] = []
  let sCursor = 0
  let fit = true
  let unfitCorner: UnfitCorner | undefined
  let stopAtS = 0

  if (pts.length >= 2) {
    let curPt = pts[0]
    for (let i = 1; i < pts.length; i++) {
      const nextPt = pts[i]
      if (i === pts.length - 1) {
        const dx = nextPt.x - curPt.x
        const dy = nextPt.y - curPt.y
        const len = Math.hypot(dx, dy)
        if (len > 0.05) {
          const h = Math.atan2(dx, dy)
          segments.push({
            kind: 'LINE',
            sStart: sCursor,
            sEnd: sCursor + len,
            length: len,
            startHeading: h,
            endHeading: h,
            curvature: 0,
            radius: Infinity,
            start: curPt,
            end: nextPt,
          })
          sCursor += len
        }
        break
      }

      const afterPt = pts[i + 1]
      const v1x = nextPt.x - curPt.x
      const v1y = nextPt.y - curPt.y
      const v2x = afterPt.x - nextPt.x
      const v2y = afterPt.y - nextPt.y
      const len1 = Math.hypot(v1x, v1y)
      const len2 = Math.hypot(v2x, v2y)
      if (len1 < 0.05) continue
      const h1 = Math.atan2(v1x, v1y)
      const h2 = Math.atan2(v2x, v2y)
      const turn = delta(h2 - h1)
      const absTurn = Math.abs(turn)

      if (absTurn < 0.04 || len2 < 0.05) {
        // Collinear continuation — plain straight segment.
        segments.push({
          kind: 'LINE',
          sStart: sCursor,
          sEnd: sCursor + len1,
          length: len1,
          startHeading: h1,
          endHeading: h1,
          curvature: 0,
          radius: Infinity,
          start: curPt,
          end: nextPt,
        })
        sCursor += len1
        curPt = nextPt
        continue
      }

      const tanHalf = Math.tan(absTurn * 0.5)
      const tAvail = Math.min(len1 * 0.85, len2 * 0.45)
      const rAvail = Math.min(maxCornerRadiusM, tAvail / tanHalf)

      if (enforceMinRadius && rAvail < rMin - 1e-4) {
        // Corner cannot physically fit inside available pavement — stop cleanly before entry!
        fit = false
        const entryTrim = Math.min(len1, Math.max(0, profile.wheelbase + profile.frontOverhang + 1.0))
        const straightLen = Math.max(0, len1 - entryTrim)
        const stopPt = { x: curPt.x + fwdX(h1) * straightLen, y: curPt.y + fwdY(h1) * straightLen }
        if (straightLen > 0.05) {
          segments.push({
            kind: 'LINE',
            sStart: sCursor,
            sEnd: sCursor + straightLen,
            length: straightLen,
            startHeading: h1,
            endHeading: h1,
            curvature: 0,
            radius: Infinity,
            start: curPt,
            end: stopPt,
          })
          sCursor += straightLen
        }
        unfitCorner = {
          vertexIndex: i,
          sEntry: sCursor,
          requiredRadius: rMin,
          availableRadius: rAvail,
          turnAngleRad: absTurn,
          reason: `${profile.id} requires R>=${rMin.toFixed(1)}m but corner allows R=${rAvail.toFixed(1)}m`,
        }
        stopAtS = sCursor
        break
      }

      const R = Math.max(0.5, rAvail)
      const T = R * tanHalf
      const straightLen = Math.max(0, len1 - T)
      const arcStart = { x: nextPt.x - fwdX(h1) * T, y: nextPt.y - fwdY(h1) * T }
      const arcEnd = { x: nextPt.x + fwdX(h2) * T, y: nextPt.y + fwdY(h2) * T }
      const sign = turn >= 0 ? 1 : -1
      const center = {
        x: arcStart.x + rightX(h1) * sign * R,
        y: arcStart.y + rightY(h1) * sign * R,
      }
      const arcLen = R * absTurn

      if (straightLen > 0.05) {
        segments.push({
          kind: 'LINE',
          sStart: sCursor,
          sEnd: sCursor + straightLen,
          length: straightLen,
          startHeading: h1,
          endHeading: h1,
          curvature: 0,
          radius: Infinity,
          start: curPt,
          end: arcStart,
        })
        sCursor += straightLen
      }
      segments.push({
        kind: 'ARC',
        sStart: sCursor,
        sEnd: sCursor + arcLen,
        length: arcLen,
        startHeading: h1,
        endHeading: h2,
        curvature: sign / R,
        radius: R,
        start: arcStart,
        end: arcEnd,
        center,
      })
      sCursor += arcLen
      curPt = arcEnd
    }
  }

  if (fit) stopAtS = sCursor

  // Sample densely along exact analytical segments for steering lookahead & backward braking pass.
  const samples: FilletPlan['samples'] = []
  for (const seg of segments) {
    const stepM = seg.kind === 'ARC' ? 0.5 : 1.5
    const nSteps = Math.max(1, Math.ceil(seg.length / stepM))
    for (let k = 0; k < nSteps; k++) {
      const f = k / nSteps
      const s = seg.sStart + seg.length * f
      const p = sampleSegment(seg, f)
      const vCap =
        seg.kind === 'ARC'
          ? Math.min(profile.maxSpeed, cornerSpeedCap(latAccelEff, seg.radius))
          : profile.maxSpeed
      samples.push({ x: p.x, y: p.y, heading: p.heading, s, curvature: seg.curvature, vMax: vCap })
    }
  }
  if (segments.length) {
    const lastSeg = segments[segments.length - 1]
    const lastPt = sampleSegment(lastSeg, 1)
    samples.push({ x: lastPt.x, y: lastPt.y, heading: lastPt.heading, s: lastSeg.sEnd, curvature: 0, vMax: 0 })
  }

  // Backward braking envelope: v(s_i) <= sqrt(v(s_{i+1})^2 + 2 * brakeEff * ds).
  if (samples.length) {
    samples[samples.length - 1].vMax = 0
    for (let i = samples.length - 2; i >= 0; i--) {
      const ds = Math.max(0, samples[i + 1].s - samples[i].s)
      const vBrake = Math.sqrt(samples[i + 1].vMax * samples[i + 1].vMax + 2 * brakeEff * ds)
      if (vBrake < samples[i].vMax) samples[i].vMax = vBrake
    }
  }

  return { segments, samples, totalLength: sCursor, stopAtS, fit, unfitCorner, surface, latAccelEff, brakeEff }
}

function sampleSegment(seg: FilletSegment, frac: number): { x: number; y: number; heading: number } {
  const f = clamp(frac, 0, 1)
  if (seg.kind === 'LINE' || !seg.center) {
    return {
      x: seg.start.x + (seg.end.x - seg.start.x) * f,
      y: seg.start.y + (seg.end.y - seg.start.y) * f,
      heading: seg.startHeading,
    }
  }
  const turn = delta(seg.endHeading - seg.startHeading)
  const sign = turn >= 0 ? 1 : -1
  const h = seg.startHeading + turn * f
  // Point on circle is center - right(h) * sign * radius.
  return {
    x: seg.center.x - rightX(h) * sign * seg.radius,
    y: seg.center.y - rightY(h) * sign * seg.radius,
    heading: h,
  }
}

export function sampleFilletPlan(
  plan: FilletPlan,
  sQuery: number,
): { x: number; y: number; heading: number; curvature: number; vMax: number } {
  const samples = plan.samples
  if (!samples.length) return { x: 0, y: 0, heading: 0, curvature: 0, vMax: 0 }
  if (sQuery <= 0) return samples[0]
  if (sQuery >= plan.totalLength) return samples[samples.length - 1]
  // Binary search for exact O(log n) lookup.
  let lo = 0
  let hi = samples.length - 1
  while (lo + 1 < hi) {
    const mid = (lo + hi) >> 1
    if (samples[mid].s <= sQuery) lo = mid
    else hi = mid
  }
  const a = samples[lo]
  const b = samples[hi]
  const span = b.s - a.s
  const f = span > 1e-6 ? (sQuery - a.s) / span : 0
  return {
    x: a.x + (b.x - a.x) * f,
    y: a.y + (b.y - a.y) * f,
    heading: a.heading + delta(b.heading - a.heading) * f,
    curvature: a.curvature,
    vMax: a.vMax + (b.vMax - a.vMax) * f,
  }
}

/**
 * Exact non-holonomic hitch step preserving drawbar length & bounded articulation angle.
 * At low speeds around a turn, each trailing dolly cuts progressively farther inside the bend.
 */
export function stepArticulatedDollies(
  dollies: DollyPose[],
  tractorRearAxleX: number,
  tractorRearAxleY: number,
  tractorHeading: number,
  profile: VehicleKinematicsProfile,
): void {
  let prevHeading = tractorHeading
  let hx = tractorRearAxleX - fwdX(tractorHeading) * profile.rearHitchOffset
  let hy = tractorRearAxleY - fwdY(tractorHeading) * profile.rearHitchOffset

  for (let i = 0; i < dollies.length; i++) {
    const d = dollies[i]
    const dhx = hx - d.hitchX
    const dhy = hy - d.hitchY
    const dsPerp = dhx * rightX(d.heading) + dhy * rightY(d.heading)
    const dTheta = Math.atan2(dsPerp, Math.max(0.25, profile.drawbarLength))
    const rawTheta = d.heading + dTheta
    const artic = clamp(delta(rawTheta - prevHeading), -profile.maxArticulationRad, profile.maxArticulationRad)
    const nextHeading = prevHeading + artic
    const nextAxleX = hx - fwdX(nextHeading) * profile.drawbarLength
    const nextAxleY = hy - fwdY(nextHeading) * profile.drawbarLength
    const moveH = Math.hypot(dhx, dhy) > 1e-6 ? Math.atan2(dhx, dhy) : nextHeading

    d.heading = nextHeading
    d.rearAxleX = nextAxleX
    d.rearAxleY = nextAxleY
    d.x = nextAxleX
    d.y = nextAxleY
    d.hitchX = hx
    d.hitchY = hy
    d.wheelAngle = delta(moveH - nextHeading)

    prevHeading = nextHeading
    hx = nextAxleX - fwdX(nextHeading) * profile.dollyRearHitchOffset
    hy = nextAxleY - fwdY(nextHeading) * profile.dollyRearHitchOffset
  }
}

/**
 * Single authoritative kinematic bicycle + articulated dolly step:
 *   yawRate = speed * tan(steerAngle) / wheelbase
 * Rear axle moves strictly along heading (lateralSpeed === 0 by construction).
 */
export function stepVehicleKinematics(
  pose: KinematicPose,
  plan: FilletPlan,
  profile: VehicleKinematicsProfile,
  dt: number,
  externalSpeedCap = Infinity,
): { arrived: boolean; blocked: boolean } {
  if (!plan.samples.length || plan.totalLength < 0.1) {
    pose.speed = 0
    pose.yawRate = 0
    pose.lateralSpeed = 0
    pose.blockedByUnfitCorner = !plan.fit
    return { arrived: plan.fit, blocked: !plan.fit }
  }

  // Project current rear-axle position onto path arc-length near previous s (monotonic forward window).
  let bestS = pose.s
  let bestD2 = Infinity
  const searchEnd = Math.min(plan.totalLength, pose.s + Math.max(4, pose.speed * dt * 4 + 3))
  for (let sq = pose.s; sq <= searchEnd + 1e-6; sq += 0.25) {
    const sp = sampleFilletPlan(plan, Math.min(sq, plan.totalLength))
    const dx = pose.rearAxleX - sp.x
    const dy = pose.rearAxleY - sp.y
    const d2 = dx * dx + dy * dy
    if (d2 < bestD2) {
      bestD2 = d2
      bestS = Math.min(sq, plan.totalLength)
    }
  }
  pose.s = bestS

  const rem = Math.max(0, plan.stopAtS - pose.s)
  if (rem <= 0.5 && pose.speed < 0.35) {
    pose.speed = 0
    pose.yawRate = 0
    pose.lateralSpeed = 0
    pose.blockedByUnfitCorner = !plan.fit
    return { arrived: plan.fit, blocked: !plan.fit }
  }

  // Curvature feedforward + cross-track / heading error feedback steering.
  const lookAhead = clamp(2.0 + pose.speed * 0.45, 2.0, 6.0)
  const curRef = sampleFilletPlan(plan, pose.s)
  const ffRef = sampleFilletPlan(plan, Math.min(plan.totalLength, pose.s + Math.min(lookAhead, Math.max(0.5, rem))))
  const dx = pose.rearAxleX - curRef.x
  const dy = pose.rearAxleY - curRef.y
  const eRight = dx * rightX(curRef.heading) + dy * rightY(curRef.heading)
  const eHead = delta(ffRef.heading - pose.heading)
  const steerFF = Math.atan(profile.wheelbase * ffRef.curvature)
  const desiredSteer = clamp(
    steerFF + 0.9 * eHead - 0.65 * Math.atan(eRight / Math.max(2.0, pose.speed * 0.8 + 1.5)),
    -profile.maxSteerRad,
    profile.maxSteerRad,
  )
  const maxDeltaSteer = profile.maxSteerRateRadps * dt
  pose.steerAngle = clamp(
    pose.steerAngle + clamp(desiredSteer - pose.steerAngle, -maxDeltaSteer, maxDeltaSteer),
    -profile.maxSteerRad,
    profile.maxSteerRad,
  )

  // Longitudinal speed envelope (pre-corner braking & endpoint stop baked into curRef/nextRef.vMax).
  const nextTickRef = sampleFilletPlan(plan, Math.min(plan.totalLength, pose.s + Math.max(0.4, pose.speed * dt * 2)))
  const envSpeed = Math.min(curRef.vMax, nextTickRef.vMax, externalSpeedCap)
  const targetSpeed = Math.max(0, envSpeed)
  const accelRate = targetSpeed >= pose.speed ? profile.maxAccel : plan.brakeEff
  pose.speed =
    targetSpeed >= pose.speed
      ? Math.min(targetSpeed, pose.speed + accelRate * dt)
      : Math.max(targetSpeed, pose.speed - accelRate * dt)
  if (rem < 0.55 && targetSpeed === 0 && pose.speed < 0.25) pose.speed = 0

  // Exact kinematic bicycle step (zero lateral slip, zero pivoting when speed === 0).
  pose.yawRate = (pose.speed * Math.tan(pose.steerAngle)) / profile.wheelbase
  const hMid = pose.heading + 0.5 * pose.yawRate * dt
  const ds = pose.speed * dt
  pose.rearAxleX += fwdX(hMid) * ds
  pose.rearAxleY += fwdY(hMid) * ds
  pose.heading += pose.yawRate * dt
  pose.lateralSpeed = 0

  const bc = bodyCenterFromRearAxle(pose.rearAxleX, pose.rearAxleY, pose.heading, profile)
  pose.x = bc.x
  pose.y = bc.y

  if (pose.dollies.length) {
    stepArticulatedDollies(pose.dollies, pose.rearAxleX, pose.rearAxleY, pose.heading, profile)
  }

  pose.blockedByUnfitCorner = !plan.fit && rem <= 0.6
  return { arrived: plan.fit && rem <= 0.5, blocked: !plan.fit && pose.speed === 0 && rem <= 0.6 }
}

/** 4 corners (CCW/CW ring) of an oriented box defined along heading. */
export function obbCorners(
  rearRefX: number,
  rearRefY: number,
  heading: number,
  distBack: number,
  distFront: number,
  width: number,
): Point[] {
  const hw = width * 0.5
  const fx = fwdX(heading)
  const fy = fwdY(heading)
  const rx = rightX(heading)
  const ry = rightY(heading)
  return [
    { x: rearRefX + fx * distFront - rx * hw, y: rearRefY + fy * distFront - ry * hw },
    { x: rearRefX + fx * distFront + rx * hw, y: rearRefY + fy * distFront + ry * hw },
    { x: rearRefX - fx * distBack + rx * hw, y: rearRefY - fy * distBack + ry * hw },
    { x: rearRefX - fx * distBack - rx * hw, y: rearRefY - fy * distBack - ry * hw },
  ]
}

/** Exact oriented polygons for tractor + all coupled dollies (full moving footprint). */
export function getComboFootprints(pose: KinematicPose, profile: VehicleKinematicsProfile): Point[][] {
  const polys: Point[][] = [
    obbCorners(
      pose.rearAxleX,
      pose.rearAxleY,
      pose.heading,
      profile.rearOverhang,
      profile.wheelbase + profile.frontOverhang,
      profile.bodyWidth,
    ),
  ]
  const halfLen = profile.dollyLength * 0.5
  for (const d of pose.dollies) {
    polys.push(obbCorners(d.rearAxleX, d.rearAxleY, d.heading, halfLen, halfLen, profile.dollyWidth))
  }
  return polys
}

function projectPoly(poly: Point[], ax: number, ay: number): [number, number] {
  let min = Infinity
  let max = -Infinity
  for (const p of poly) {
    const v = p.x * ax + p.y * ay
    if (v < min) min = v
    if (v > max) max = v
  }
  return [min, max]
}

/** Exact Separating Axis Theorem check between any two convex polygons. */
export function polygonsOverlap(a: Point[], b: Point[]): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p1 = poly[i]
      const p2 = poly[(i + 1) % poly.length]
      const ex = p2.x - p1.x
      const ey = p2.y - p1.y
      const ax = -ey
      const ay = ex
      const [minA, maxA] = projectPoly(a, ax, ay)
      const [minB, maxB] = projectPoly(b, ax, ay)
      if (maxA < minB || maxB < minA) return false
    }
  }
  return true
}

/** Crossing stays occupied until every corner of the tractor AND final dolly clears the zone. */
export function isCrossingOccupiedByCombo(
  pose: KinematicPose,
  profile: VehicleKinematicsProfile,
  zone: AxisBox,
): boolean {
  const zonePoly: Point[] = [
    { x: zone.minX, y: zone.minY },
    { x: zone.maxX, y: zone.minY },
    { x: zone.maxX, y: zone.maxY },
    { x: zone.minX, y: zone.maxY },
  ]
  return getComboFootprints(pose, profile).some(poly => polygonsOverlap(poly, zonePoly))
}
