import type { GseHangar, GseVehicle, Point } from '../types'
import { delta } from '../flight/physics'
import {
  AIRSIDE_PRIORITY,
  GSE_ROLE_SPECS,
  type GseVehicleRole,
} from './gse-roles'

/**
 * Deterministic 60 Hz airside GSE physics primitives (DOM-free, zero heap churn):
 * - Pure Pursuit steering + Ackermann forward/reverse docking (reverse <= 1.8 m/s)
 * - Non-holonomic hitch trailer update
 * - Spatial-bucketed neighbor lookup (O(1) amortized, avoids O(N^2) scans)
 * - Intelligent Driver Model (IDM) car-following (4–6 m standstill gap)
 * - Strict priority arbitration: ARFF (0) > Aircraft (1) > Apron Bus (2) > Standard GSE (3)
 *
 * `gse-physics.ts` is the single deterministic pose authority; Rapier2D remains
 * synced read-only as the static cuboid collision layer when WASM is ready.
 */

export const MAX_VEHICLES = 150
export const MAX_REVERSE_DOCK_MPS = 1.8
export const IDM_STANDSTILL_GAP_M = 5.0
export const IDM_TIME_HEADWAY_S = 1.2

export function purePursuitSteerAngle(
  wheelbaseM: number,
  lookaheadDistM: number,
  alphaRad: number,
  maxSteerRad: number
): number {
  const ld = Math.max(1.2, lookaheadDistM)
  const raw = Math.atan((2 * wheelbaseM * Math.sin(alphaRad)) / ld)
  return Math.max(-maxSteerRad, Math.min(maxSteerRad, raw))
}

export function stepAckermannPose(
  x: number,
  y: number,
  heading: number,
  speedMps: number,
  steerRad: number,
  wheelbaseM: number,
  dt: number,
  reverseMaxMps = MAX_REVERSE_DOCK_MPS
): { x: number; y: number; heading: number; speed: number } {
  const v = Math.max(-Math.max(0.2, reverseMaxMps), speedMps)
  const wb = Math.max(1.0, wheelbaseM)
  const yawRate = (v * Math.tan(steerRad)) / wb
  const nextHeading = heading + yawRate * dt
  const avgH = heading + 0.5 * yawRate * dt
  // North-up heading convention: 0 rad = +Y (North), +pi/2 = +X (East).
  return {
    x: x + v * Math.sin(avgH) * dt,
    y: y + v * Math.cos(avgH) * dt,
    heading: nextHeading,
    speed: v,
  }
}

export function stepHitchTrailerHeading(
  leadSpeedMps: number,
  drawbarLengthM: number,
  leadHeadingRad: number,
  trailerHeadingRad: number,
  dt: number,
  maxArticulationRad = 1.15
): number {
  const d = Math.max(0.8, drawbarLengthM)
  const dTheta = (leadSpeedMps / d) * Math.sin(delta(leadHeadingRad - trailerHeadingRad)) * dt
  const next = trailerHeadingRad + dTheta
  const err = delta(next - leadHeadingRad)
  if (Math.abs(err) > maxArticulationRad) {
    return leadHeadingRad + Math.sign(err) * maxArticulationRad
  }
  return next
}

/**
 * Intelligent Driver Model longitudinal acceleration (m/s²).
 * Maintains `standstillGapM` (default 5 m) with smooth braking and zero overlap.
 */
export function computeAirsideIdmAccel(
  egoSpeed: number,
  desiredSpeed: number,
  bumperGapM: number,
  leadSpeed: number,
  maxAccel: number,
  comfyBrake: number,
  standstillGapM = IDM_STANDSTILL_GAP_M,
  timeHeadwayS = IDM_TIME_HEADWAY_S
): number {
  const v = Math.max(0, egoSpeed)
  const v0 = Math.max(0.1, desiredSpeed)
  const a = Math.max(0.2, maxAccel)
  const b = Math.max(0.4, comfyBrake)
  const dv = v - Math.max(0, leadSpeed)
  const s = Math.max(0.1, bumperGapM)
  const sStar = standstillGapM + Math.max(0, v * timeHeadwayS + (v * dv) / (2 * Math.sqrt(a * b)))
  const freeTerm = 1 - Math.pow(v / v0, 4)
  const interactTerm = (sStar / s) * (sStar / s)
  const raw = a * (freeTerm - interactTerm)
  return Math.max(-b * 1.45, Math.min(a, raw))
}

/**
 * Strict airside right-of-way comparator. Returns `true` when `ego` must yield to `other`.
 * Lower priority number wins: ARFF (0) > Aircraft (1) > Apron Bus (2) > Standard GSE (3).
 */
export function shouldYieldPriority(
  egoPriority: number,
  otherPriority: number,
  egoDistM: number,
  otherDistM: number,
  egoId: string,
  otherId: string
): boolean {
  if (otherPriority < egoPriority) return true
  if (otherPriority > egoPriority) return false
  if (otherDistM < egoDistM - 0.5) return true
  if (Math.abs(otherDistM - egoDistM) <= 0.5 && otherId < egoId) return true
  return false
}

export function priorityForVehicle(v: GseVehicle): number {
  if (typeof v.priority === 'number') return v.priority
  if (v.role) return GSE_ROLE_SPECS[v.role].priority
  return AIRSIDE_PRIORITY.STANDARD_GSE
}

export interface SpatialVehicleGrid {
  readonly cellSizeM: number
  readonly buckets: Map<number, GseVehicle[]>
  readonly usedKeys: number[]
  readonly scratch: GseVehicle[]
}

export function createSpatialVehicleGrid(cellSizeM = 40): SpatialVehicleGrid {
  return {
    cellSizeM,
    buckets: new Map(),
    usedKeys: [],
    scratch: [],
  }
}

function packCellKey(cx: number, cy: number): number {
  return ((cx + 512) & 0x3ff) | (((cy + 512) & 0x3ff) << 10)
}

export function populateVehicleGrid(grid: SpatialVehicleGrid, vehicles: readonly GseVehicle[]): void {
  for (let i = 0; i < grid.usedKeys.length; i++) {
    const arr = grid.buckets.get(grid.usedKeys[i])
    if (arr) arr.length = 0
  }
  grid.usedKeys.length = 0
  const inv = 1 / grid.cellSizeM
  for (let i = 0; i < vehicles.length; i++) {
    const v = vehicles[i]
    const key = packCellKey(Math.floor(v.x * inv), Math.floor(v.y * inv))
    let arr = grid.buckets.get(key)
    if (!arr) {
      arr = []
      grid.buckets.set(key, arr)
    }
    if (arr.length === 0) grid.usedKeys.push(key)
    arr.push(v)
  }
}

export function queryVehicleGrid(grid: SpatialVehicleGrid, pt: Point): readonly GseVehicle[] {
  grid.scratch.length = 0
  const inv = 1 / grid.cellSizeM
  const cx = Math.floor(pt.x * inv)
  const cy = Math.floor(pt.y * inv)
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      const arr = grid.buckets.get(packCellKey(cx + dx, cy + dy))
      if (!arr) continue
      for (let i = 0; i < arr.length; i++) grid.scratch.push(arr[i])
    }
  }
  return grid.scratch
}

const EXTENDED_ROLES: readonly GseVehicleRole[] = [
  'CATERING_A380',
  'ULD_TRAIN',
  'CARGO_LOADER',
  'ASU_TRUCK',
  'DEICE_RIG',
  'FOLLOW_ME',
  'ARFF_TENDER',
  'CREW_VAN',
  'APRON_BUS',
  'AIRSTAIRS',
  'GPU_CART',
  'LAV_TRUCK',
  'WATER_TRUCK',
  'CLEANING_VAN',
]

/**
 * Additive roster generator for extended GSE roles capped strictly at `MAX_VEHICLES` (150).
 * Preserves the legacy 75-vehicle invariant (`24 BAGGAGE / 24 FUEL / 27 TUG`) when unused.
 */
export function createExtendedGseRoster(
  hangars: readonly GseHangar[],
  existingCount: number,
  extraCount = 14,
  slotResolver?: (hangar: GseHangar, kind: GseVehicle['kind'], slotIdx: number) => { x: number; y: number; heading: number },
): GseVehicle[] {
  if (!hangars.length || existingCount >= MAX_VEHICLES) return []
  const room = Math.min(extraCount, MAX_VEHICLES - existingCount)
  const out: GseVehicle[] = []
  for (let i = 0; i < room; i++) {
    const role = EXTENDED_ROLES[i % EXTENDED_ROLES.length]
    const spec = GSE_ROLE_SPECS[role]
    const h = hangars[i % hangars.length]
    const slotIdx = 6 + Math.floor(i / hangars.length)
    const slot = slotResolver
      ? slotResolver(h, spec.coreKind, slotIdx)
      : { x: h.x + ((i % 4) - 1.5) * 8, y: h.y, heading: h.heading }
    out.push({
      id: `EXT-${role}-${i + 1}`,
      kind: spec.coreKind,
      role,
      priority: spec.priority,
      dockingMode: spec.dockingMode,
      fuelPct: 1,
      tankCapacityL: spec.tankL,
      hangarId: h.id,
      state: 'PARKED_IN_HANGAR',
      x: slot.x,
      y: slot.y,
      heading: slot.heading,
      speed: 0,
      standId: '',
      flightId: '',
      targetX: slot.x,
      targetY: slot.y,
      waypoints: [],
      eta: 0,
      progress: 0,
      bagsMoved: 0,
      bagsTotal: 0,
      fuelDeliveredL: 0,
      fuelTargetL: 0,
    })
  }
  return out
}
