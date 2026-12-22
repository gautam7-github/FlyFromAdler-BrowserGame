import type { Point } from '../../model/types'
import {
  getComboFootprints,
  type AxisBox,
  type KinematicPose,
  type VehicleKinematicsProfile,
} from '../../model/surface/vehicle-kinematics'
import type { Camera, Context } from './map'

function project(c: Camera, p: Point): Point {
  return {
    x: c.w * 0.5 + (p.x - c.x) * c.scale,
    y: c.h * 0.5 - (p.y - c.y) * c.scale,
  }
}

export interface KinematicsDebugTrace {
  profile: VehicleKinematicsProfile
  rearAxleTrail: Point[]
  dollyTrails: Point[][]
  sweptPolygons: Point[][]
  currentPose: KinematicPose
  crossingZone?: AxisBox
  crossingOccupied?: boolean
}

function strokePoly(g: Context, c: Camera, poly: Point[], stroke: string, fill?: string, lineWidth = 1) {
  if (!poly.length) return
  g.beginPath()
  for (let i = 0; i < poly.length; i++) {
    const p = project(c, poly[i])
    if (i === 0) g.moveTo(p.x, p.y)
    else g.lineTo(p.x, p.y)
  }
  g.closePath()
  if (fill) {
    g.fillStyle = fill
    g.fill()
  }
  g.strokeStyle = stroke
  g.lineWidth = lineWidth
  g.stroke()
}

function strokeTrail(g: Context, c: Camera, pts: Point[], stroke: string, width = 1.2) {
  if (pts.length < 2) return
  g.beginPath()
  for (let i = 0; i < pts.length; i++) {
    const p = project(c, pts[i])
    if (i === 0) g.moveTo(p.x, p.y)
    else g.lineTo(p.x, p.y)
  }
  g.strokeStyle = stroke
  g.lineWidth = width
  g.stroke()
}

/**
 * Strictly read-only Canvas debug overlay showing:
 *   - rear-axle trails (tractor + each dolly)
 *   - steered front wheel angles & rear axle bar
 *   - live OBB footprints and accumulated swept hull polygons
 *   - crossing lock status (red while ANY corner of tractor or dolly overlaps)
 */
export function paintVehicleKinematicsDebug(g: Context, c: Camera, trace: KinematicsDebugTrace): void {
  const { profile, currentPose, rearAxleTrail, dollyTrails, sweptPolygons } = trace
  g.save()

  // 1. Optional crossing box lock overlay
  if (trace.crossingZone) {
    const z = trace.crossingZone
    const box: Point[] = [
      { x: z.minX, y: z.minY },
      { x: z.maxX, y: z.minY },
      { x: z.maxX, y: z.maxY },
      { x: z.minX, y: z.maxY },
    ]
    strokePoly(
      g,
      c,
      box,
      trace.crossingOccupied ? '#ef4444' : '#22c55e',
      trace.crossingOccupied ? 'rgba(239,68,68,0.18)' : 'rgba(34,197,94,0.12)',
      1.5,
    )
  }

  // 2. Swept envelope history (front overhang outswing & dolly inside offtracking)
  for (const poly of sweptPolygons) {
    strokePoly(g, c, poly, 'rgba(251,191,36,0.22)', 'rgba(251,191,36,0.05)', 0.75)
  }

  // 3. Rear-axle paths (tractor + each dolly)
  strokeTrail(g, c, rearAxleTrail, '#f59e0b', 1.5)
  for (let i = 0; i < dollyTrails.length; i++) {
    strokeTrail(g, c, dollyTrails[i], i === dollyTrails.length - 1 ? '#22d3ee' : '#38bdf8', 1.3)
  }

  // 4. Current live OBB footprints (tractor + every coupled dolly)
  const polys = getComboFootprints(currentPose, profile)
  for (let i = 0; i < polys.length; i++) {
    strokePoly(g, c, polys[i], i === 0 ? '#fbbf24' : '#22d3ee', undefined, 1.4)
  }

  // 5. Rear axle bar & steered front wheels
  const h = currentPose.heading
  const rx = Math.cos(h)
  const ry = -Math.sin(h)
  const fx = Math.sin(h)
  const fy = Math.cos(h)
  const halfTrack = profile.bodyWidth * 0.42
  const rL = project(c, { x: currentPose.rearAxleX - rx * halfTrack, y: currentPose.rearAxleY - ry * halfTrack })
  const rR = project(c, { x: currentPose.rearAxleX + rx * halfTrack, y: currentPose.rearAxleY + ry * halfTrack })
  g.strokeStyle = '#fde68a'
  g.lineWidth = 2
  g.beginPath()
  g.moveTo(rL.x, rL.y)
  g.lineTo(rR.x, rR.y)
  g.stroke()

  const frontX = currentPose.rearAxleX + fx * profile.wheelbase
  const frontY = currentPose.rearAxleY + fy * profile.wheelbase
  const wheelH = h + currentPose.steerAngle
  const wfx = Math.sin(wheelH) * 0.65
  const wfy = Math.cos(wheelH) * 0.65
  for (const side of [-1, 1] as const) {
    const wx = frontX + rx * side * halfTrack
    const wy = frontY + ry * side * halfTrack
    const p1 = project(c, { x: wx - wfx, y: wy - wfy })
    const p2 = project(c, { x: wx + wfx, y: wy + wfy })
    g.strokeStyle = '#f8fafc'
    g.lineWidth = 2.2
    g.beginPath()
    g.moveTo(p1.x, p1.y)
    g.lineTo(p2.x, p2.y)
    g.stroke()
  }

  g.restore()
}
