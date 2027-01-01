import type { Aircraft, GraphEdge, Point, Surface } from '../types'
import { DEG, clamp, delta } from '../flight/physics'

/**
 * Tangent-continuous (`C¹`) circular-arc fillet plan connecting two consecutive
 * straight taxiway edges (`e -> next`) at a shared junction node.
 *
 * Uses the same kinematic heading convention as the rest of the simulation:
 *   heading 0 = +Y north, +π/2 = +X east (clockwise).
 *   forward(h) = (sin h, cos h), rightNormal(h) = (cos h, -sin h).
 */
export interface TaxiTurnFillet {
  fromEdgeId: string
  toEdgeId: string
  entry: Point
  exit: Point
  center: Point
  radius: number
  startHeading: number
  endHeading: number
  /** +1 = clockwise (right turn), -1 = counter-clockwise (left turn). */
  sign: 1 | -1
  arcLen: number
  /** Distance measured backwards from the junction on `fromEdgeId` where the arc starts. */
  entrySetback: number
  /** Distance measured forwards from the junction on `toEdgeId` where the arc ends. */
  exitOffset: number
  /** Current arc-length progress in metres (`0 <= progress <= arcLen`). */
  progress: number
}

const SURFACE_GRIP: Record<Surface, number> = {
  DRY: 1.0,
  DAMP: 0.88,
  WET: 0.72,
  CONTAMINATED: 0.55,
}

/**
 * Computes airframe wheelbase & minimum nosewheel turning radius from typical
 * commercial airliner and light-GA proportions (`wheelbase ≈ 0.42 × length`).
 */
export function aircraftTurnEnvelope(a: Pick<Aircraft, 'length' | 'wake' | 'type'>) {
  const wheelbase = Math.max(3.0, a.length * 0.42)
  const maxSteerRad = (a.type === 'C172' ? 45 : a.wake === 'J' ? 60 : 65) * DEG
  const minRadius = wheelbase / Math.tan(maxSteerRad)
  const desiredRadius = Math.max(
    minRadius * 1.45,
    a.wake === 'J' ? 36 : a.wake === 'H' ? 32 : a.wake === 'M' ? 22 : 12,
  )
  const baseLatAccel = a.wake === 'J' || a.wake === 'H' ? 0.95 : a.wake === 'L' ? 1.4 : 1.25
  return { wheelbase, maxSteerRad, minRadius, desiredRadius, baseLatAccel }
}

/** Maximum safe cornering ground speed (m/s) along a circular fillet radius `R`. */
export function taxiCornerSpeed(
  a: Pick<Aircraft, 'length' | 'wake' | 'type'>,
  radius: number,
  surface: Surface,
  edgeSpeedCapMps: number,
): number {
  const { baseLatAccel } = aircraftTurnEnvelope(a)
  const aLat = baseLatAccel * SURFACE_GRIP[surface]
  const physicalMax = Math.sqrt(Math.max(0.25, aLat * Math.max(1, radius)))
  return Math.min(edgeSpeedCapMps, Math.max(Math.min(2.0, edgeSpeedCapMps), physicalMax))
}

/**
 * Plans a tangent-continuous circular fillet between two straight edges sharing
 * `e.target === next.source`. Returns `null` for nearly straight segments,
 * curves already authored with Bezier controls, or reversals.
 */
export function planTaxiTurnFillet(
  a: Pick<Aircraft, 'length' | 'wake' | 'type'>,
  e: GraphEdge,
  next: GraphEdge,
  junction: Point,
  hIn: number,
  hOut: number,
): TaxiTurnFillet | null {
  if (e.control || next.control || e.target !== next.source) return null
  const theta = delta(hOut - hIn)
  const absTheta = Math.abs(theta)
  if (!(absTheta >= 8 * DEG && absTheta <= 155 * DEG)) return null

  const { desiredRadius, minRadius } = aircraftTurnEnvelope(a)
  const tanHalf = Math.tan(absTheta * 0.5)
  if (!(tanHalf >= 1e-4)) return null

  const maxSetback = Math.min(e.length * 0.46, next.length * 0.46)
  if (!(maxSetback >= 2.2)) return null

  let radius = desiredRadius
  let setback = radius * tanHalf
  if (setback > maxSetback) {
    setback = maxSetback
    radius = setback / tanHalf
  }
  if (!(radius >= minRadius && setback >= 2.0)) return null

  const sign: 1 | -1 = theta >= 0 ? 1 : -1
  const entry: Point = {
    x: junction.x - Math.sin(hIn) * setback,
    y: junction.y - Math.cos(hIn) * setback,
  }
  const exit: Point = {
    x: junction.x + Math.sin(hOut) * setback,
    y: junction.y + Math.cos(hOut) * setback,
  }
  const center: Point = {
    x: entry.x + sign * radius * Math.cos(hIn),
    y: entry.y - sign * radius * Math.sin(hIn),
  }

  return {
    fromEdgeId: e.id,
    toEdgeId: next.id,
    entry,
    exit,
    center,
    radius,
    startHeading: hIn,
    endHeading: hOut,
    sign,
    arcLen: radius * absTheta,
    entrySetback: setback,
    exitOffset: setback,
    progress: 0,
  }
}

/** Evaluates exact world position & tangent heading along a circular fillet arc. */
export function sampleTaxiTurnFillet(
  fillet: TaxiTurnFillet,
  arcS: number,
): { x: number; y: number; heading: number } {
  const s = clamp(arcS, 0, fillet.arcLen)
  const phi = s / fillet.radius
  const h = fillet.startHeading + fillet.sign * phi
  return {
    x: fillet.center.x - fillet.sign * fillet.radius * Math.cos(h),
    y: fillet.center.y + fillet.sign * fillet.radius * Math.sin(h),
    heading: h,
  }
}
