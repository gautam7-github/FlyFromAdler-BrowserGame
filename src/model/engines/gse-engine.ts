import type { Airport, GseHangar, GseKind, GseState, GseVehicle, Point, TugClass, Wake } from '../types'
import { delta, range, toward } from '../flight/physics'
import { getAirport } from '../airports'
import { spanLimit } from '../surface/rails'
import { syncTimetableStandAssigned } from '../ops/timetable'
import { GSE_LANE_OFFSET } from '../airports/layout-types'
import { syncPhysicsToVehicles } from '../brain/physics-world'
import {
  createInitialDollies,
  getKinematicsProfile,
  getRoleKinematicsProfile,
  rearAxleFromBodyCenter,
  stepArticulatedDollies,
  surfaceGripFactor,
  type DollyPose,
} from '../surface/vehicle-kinematics'
import { AIRSIDE_PRIORITY, GSE_ROLE_SPECS, type GseVehicleRole } from '../surface/gse-roles'
import {
  computeAirsideIdmAccel,
  createExtendedGseRoster,
  createSpatialVehicleGrid,
  IDM_STANDSTILL_GAP_M,
  populateVehicleGrid,
  priorityForVehicle,
  queryVehicleGrid,
  shouldYieldPriority,
} from '../surface/gse-physics'
import { getAircraftServicePointsLocal, type ServicePointId } from '../data/aircraft-doors'
import { estimateFuelTargetL } from '../surface/turnaround-jobs'
import { airsideVehiclePriority } from '../surface/airside'
import { standService } from '../surface/ramp'
import { isHeliType } from '../airports/shared/aircraft-rules'
import {
  defaultDistanceToServiceRoad,
  defaultHangarApron,
  defaultHangarBaySlot,
} from '../airports/shared/airside-defaults'
import { tutorialGseRateMultiplier } from '../ops/tutorial'
import { DT, heavy, inbound, type EngineContext, type Flight, type GseEngine } from './context'

const APRON_SPEED_MPS = 8.5 // ~16.5 kt apron service road speed
const PRE_STAGE_BUFFER_S = 20 // Trucks reach stand ~20s before aircraft arrives on blocks
const FUEL_REFILL_THRESHOLD = 0.2
const FUEL_REFILL_FLOW_LPM = 1800 // ~25 min for 45,000 L bowser at 1x turnaroundRate
const BOWSER_TANK_L = 45000
const FUEL_REFILL_RATE_PER_S = FUEL_REFILL_FLOW_LPM / 60 / BOWSER_TANK_L

const JOB_ROLE_TO_GSE: Readonly<Record<string, readonly GseVehicleRole[]>> = {
  BAGGAGE: ['BAG_TRAIN', 'ULD_TRAIN', 'BELT_LOADER'],
  CARGO: ['CARGO_LOADER', 'ULD_TRAIN'],
  FUEL: ['FUEL_HYDRANT', 'FUEL_BOWSER'],
  CATERING: ['CATERING_STD', 'CATERING_A380'],
  CATERING_STD: ['CATERING_STD'],
  CATERING_A380: ['CATERING_A380'],
  LAV: ['LAV_TRUCK'],
  LAV_TRUCK: ['LAV_TRUCK'],
  WATER: ['WATER_TRUCK'],
  WATER_TRUCK: ['WATER_TRUCK'],
  CLEANING: ['CLEANING_VAN'],
  CLEANING_VAN: ['CLEANING_VAN'],
  GPU: ['GPU_CART'],
  GPU_CART: ['GPU_CART'],
  ASU: ['ASU_TRUCK'],
  ASU_TRUCK: ['ASU_TRUCK'],
  AIRSTAIRS: ['AIRSTAIRS'],
  BUS: ['APRON_BUS'],
  APRON_BUS: ['APRON_BUS'],
  DEICE: ['DEICE_RIG'],
  DEICE_RIG: ['DEICE_RIG'],
}

function servicePointForRole(role: GseVehicleRole | undefined): ServicePointId {
  switch (role) {
    case 'TUG_NARROW':
    case 'TUG_HEAVY':
      return 'NOSE_GEAR'
    case 'FUEL_BOWSER':
    case 'FUEL_HYDRANT':
      return 'FUEL'
    case 'CARGO_LOADER':
      return 'FWD_CARGO'
    case 'CATERING_A380':
      return 'R2'
    case 'CATERING_STD':
    case 'CLEANING_VAN':
      return 'R1'
    case 'LAV_TRUCK':
      return 'LAV'
    case 'WATER_TRUCK':
      return 'WATER'
    case 'AIRSTAIRS':
    case 'APRON_BUS':
      return 'L1'
    case 'GPU_CART':
      return 'GPU'
    case 'ASU_TRUCK':
      return 'ASU'
    default:
      return 'AFT_CARGO'
  }
}

interface ActiveRoute {
  points: Point[]
  sArr: number[]
  kappa: number[]
  totalLength: number
  s: number
  cursor: number
  rawWaypoints: Point[]
  wayCumS: number[]
}

function routeLength(start: Point, waypoints: Point[]): number {
  let total = 0
  let prev = start
  for (const p of waypoints) {
    total += Math.hypot(p.x - prev.x, p.y - prev.y)
    prev = p
  }
  return total
}

function parseSlotIndex(vehicleId: string): number {
  const m = /(\d+)$/.exec(vehicleId)
  return m ? Math.max(1, Number.parseInt(m[1], 10)) : 1
}

function buildActiveRoute(
  start: Point,
  waypoints: Point[],
  isOnApron: (p: Point, margin?: number) => boolean,
  roadDist: (p: Point) => number,
): ActiveRoute {
  const rawChain: Point[] = [{ x: start.x, y: start.y }, ...waypoints.map(p => ({ x: p.x, y: p.y }))]
  const rawCum: number[] = [0]
  for (let i = 1; i < rawChain.length; i++) {
    rawCum.push(rawCum[i - 1] + Math.hypot(rawChain[i].x - rawChain[i - 1].x, rawChain[i].y - rawChain[i - 1].y))
  }

  // Subdivide straight spans to <= 4m so arc-length sampling, curvature & lane ramping stay smooth
  const dense: Point[] = [rawChain[0]]
  for (let i = 1; i < rawChain.length; i++) {
    const a = rawChain[i - 1]
    const b = rawChain[i]
    const segLen = Math.hypot(b.x - a.x, b.y - a.y)
    if (segLen < 0.05) continue
    const steps = Math.max(1, Math.ceil(segLen / 4))
    for (let k = 1; k <= steps; k++) {
      const t = k / steps
      dense.push({ x: a.x + (b.x - a.x) * t, y: a.y + (b.y - a.y) * t })
    }
  }

  const n = dense.length
  // Apply smooth UK left-hand lane offset (+GSE_LANE_OFFSET left of travel) on paved roads outside hangar aprons
  const rawWeight = new Float64Array(n)
  for (let i = 0; i < n; i++) {
    const p = dense[i]
    const isEndpoint = i < 2 || i >= n - 2
    const onApron = isOnApron(p, 2.5)
    const distRoad = roadDist(p)
    if (!isEndpoint && !onApron && distRoad <= 4.5) {
      rawWeight[i] = 1
    }
  }
  // Smooth ramp weight over ~12m (3 box passes) so entering/leaving driveways & stand aprons never kinks laterally
  let weights = rawWeight
  for (let pass = 0; pass < 3; pass++) {
    const nextW = new Float64Array(n)
    for (let i = 0; i < n; i++) {
      let sum = 0
      let cnt = 0
      for (let j = Math.max(0, i - 1); j <= Math.min(n - 1, i + 1); j++) {
        sum += weights[j]
        cnt++
      }
      nextW[i] = i === 0 || i === n - 1 ? 0 : sum / cnt
    }
    weights = nextW
  }

  const points: Point[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const prev = dense[Math.max(0, i - 1)]
    const next = dense[Math.min(n - 1, i + 1)]
    const tx = next.x - prev.x
    const ty = next.y - prev.y
    const tLen = Math.hypot(tx, ty)
    if (tLen < 1e-4 || weights[i] < 1e-4) {
      points[i] = dense[i]
    } else {
      // UK keep-LEFT normal: (-ty, tx) when heading East (+1,0) -> North (0,+1) = LEFT
      const lx = -ty / tLen
      const ly = tx / tLen
      const off = GSE_LANE_OFFSET * weights[i]
      points[i] = { x: dense[i].x + lx * off, y: dense[i].y + ly * off }
    }
  }

  const sArr: number[] = [0]
  for (let i = 1; i < n; i++) {
    sArr.push(sArr[i - 1] + Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y))
  }
  const totalLength = sArr[n - 1] ?? 0

  // Local curvature kappa[i] = |angle change| / arc span for realistic cornering speed limits
  const kappa: number[] = new Array(n).fill(0)
  for (let i = 1; i < n - 1; i++) {
    const a = points[i - 1]
    const b = points[i]
    const c = points[i + 1]
    const d1 = Math.hypot(b.x - a.x, b.y - a.y)
    const d2 = Math.hypot(c.x - b.x, c.y - b.y)
    if (d1 < 0.2 || d2 < 0.2) continue
    const h1 = Math.atan2(b.x - a.x, b.y - a.y)
    const h2 = Math.atan2(c.x - b.x, c.y - b.y)
    kappa[i] = Math.abs(delta(h2 - h1)) / ((d1 + d2) * 0.5)
  }

  const rawCopy = waypoints.map(p => ({ x: p.x, y: p.y }))
  const wayCumS = rawCum.slice(1)
  return {
    points,
    sArr,
    kappa,
    totalLength,
    s: 0,
    cursor: 0,
    rawWaypoints: rawCopy,
    wayCumS,
  }
}

const poseScratch = { x: 0, y: 0, heading: 0, tx: 0, ty: 1 }

function sampleRoute(route: ActiveRoute, sQuery: number) {
  const pts = route.points
  const sArr = route.sArr
  const n = pts.length
  if (n === 0) {
    poseScratch.x = 0
    poseScratch.y = 0
    poseScratch.heading = 0
    poseScratch.tx = 0
    poseScratch.ty = 1
    return poseScratch
  }
  if (n === 1) {
    poseScratch.x = pts[0].x
    poseScratch.y = pts[0].y
    poseScratch.heading = 0
    poseScratch.tx = 0
    poseScratch.ty = 1
    return poseScratch
  }

  const s = sQuery <= 0 ? 0 : sQuery >= route.totalLength ? route.totalLength : sQuery
  let lo = route.cursor
  if (lo > n - 2) lo = n - 2
  if (sArr[lo] > s) {
    while (lo > 0 && sArr[lo] > s) lo--
  } else {
    while (lo < n - 2 && sArr[lo + 1] <= s) lo++
  }
  route.cursor = lo
  const segStart = sArr[lo]
  const segLen = sArr[lo + 1] - segStart
  const frac = segLen > 1e-5 ? (s - segStart) / segLen : 0
  const a = pts[lo]
  const b = pts[lo + 1]
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dLen = Math.hypot(dx, dy)
  const tx = dLen > 1e-5 ? dx / dLen : 0
  const ty = dLen > 1e-5 ? dy / dLen : 1
  poseScratch.x = a.x + dx * frac
  poseScratch.y = a.y + dy * frac
  poseScratch.heading = Math.atan2(tx, ty)
  poseScratch.tx = tx
  poseScratch.ty = ty
  return poseScratch
}

function curvatureSpeedLimit(
  route: ActiveRoute,
  sNow: number,
  maxSpeed: number,
  latAccelEff: number,
  brakeEff: number,
): number {
  let vLimit = maxSpeed
  const lookAheadEnd = sNow + Math.max(36, (maxSpeed * maxSpeed) / (2 * Math.max(0.2, brakeEff)) + 8)
  const sArr = route.sArr
  const kappa = route.kappa
  const n = sArr.length
  for (let i = route.cursor; i < n; i++) {
    const si = sArr[i]
    if (si > lookAheadEnd) break
    const k = kappa[i]
    if (k < 0.005) continue
    const vCornerSq = latAccelEff / k
    const dist = si > sNow ? si - sNow : 0
    const vAllowed = Math.sqrt(vCornerSq + 2 * brakeEff * dist)
    if (vAllowed < vLimit) vLimit = vAllowed
  }
  return vLimit
}

function signedCurvatureAt(route: ActiveRoute, sQuery: number): number {
  const pts = route.points
  const sArr = route.sArr
  const n = pts.length
  if (n < 3) return 0
  let lo = route.cursor
  if (lo > n - 2) lo = n - 2
  while (lo > 0 && sArr[lo] > sQuery) lo--
  while (lo < n - 2 && sArr[lo + 1] <= sQuery) lo++
  const i = Math.max(1, Math.min(n - 2, lo))
  const a = pts[i - 1]
  const b = pts[i]
  const c = pts[i + 1]
  const d1 = Math.hypot(b.x - a.x, b.y - a.y)
  const d2 = Math.hypot(c.x - b.x, c.y - b.y)
  if (d1 < 0.2 || d2 < 0.2) return 0
  const h1 = Math.atan2(b.x - a.x, b.y - a.y)
  const h2 = Math.atan2(c.x - b.x, c.y - b.y)
  return delta(h2 - h1) / ((d1 + d2) * 0.5)
}

export const requiredTugClass = (wake: Wake): TugClass =>
  wake === 'J' ? 'SUPER' : wake === 'H' ? 'WIDE' : 'NARROW'

export const tugClassRank = (c: TugClass | undefined): number =>
  c === 'SUPER' ? 3 : c === 'WIDE' ? 2 : 1

export const isTugCompatible = (tugClass: TugClass | undefined, wake: Wake): boolean =>
  tugClassRank(tugClass) >= tugClassRank(requiredTugClass(wake))

function assignCoreRole(hangarId: string, kind: GseKind, idx: number, tugClass?: TugClass): GseVehicleRole {
  if (kind === 'TUG') return tugClass === 'WIDE' || tugClass === 'SUPER' ? 'TUG_HEAVY' : 'TUG_NARROW'
  if (kind === 'FUEL') {
    if (hangarId === 'FUEL-DEPOT' || hangarId === 'DEPOT-REMOTE') return 'FUEL_BOWSER'
    return idx % 2 === 1 ? 'FUEL_HYDRANT' : 'FUEL_BOWSER'
  }
  if (hangarId === 'DEPOT-CATER') {
    const seq: GseVehicleRole[] = ['CATERING_STD', 'LAV_TRUCK', 'WATER_TRUCK', 'CLEANING_VAN']
    return seq[(idx - 1) % seq.length]
  }
  if (hangarId === 'DEPOT-REMOTE') {
    const seq: GseVehicleRole[] = ['APRON_BUS', 'AIRSTAIRS', 'GPU_CART', 'CREW_VAN']
    return seq[(idx - 1) % seq.length]
  }
  if (hangarId === 'DEPOT-CN' || hangarId === 'DEPOT-CS') {
    return idx % 2 === 1 ? 'ULD_TRAIN' : 'CARGO_LOADER'
  }
  return idx % 2 === 1 ? 'BAG_TRAIN' : 'BELT_LOADER'
}

export function createInitialGseState(airportId?: Airport): GseState {
  const airside = getAirport(airportId).airside
  const hangars = airside.hangars.map(h => ({ ...h }))
  const facilities = airside.facilities.map(f => ({ ...f }))
  const roads = airside.serviceRoads.map(seg => seg.points.map(p => ({ ...p })))
  const baySlot = airside.getHangarBaySlot ?? defaultHangarBaySlot
  const vehicles: GseVehicle[] = []
  const counts = airside.gseFleetPerHangar ?? {}
  const tugClasses: TugClass[] = ['NARROW', 'WIDE', 'SUPER']

  for (const h of hangars) {
    const n = counts[h.id] ?? 4
    for (let i = 1; i <= n; i++) {
      const bagSlot = baySlot(h, 'BAGGAGE', i)
      const bagRole = assignCoreRole(h.id, 'BAGGAGE', i)
      const bagSpec = GSE_ROLE_SPECS[bagRole]
      vehicles.push({
        id: `BAG-${h.terminal}-${i}`,
        kind: 'BAGGAGE',
        role: bagRole,
        priority: bagSpec.priority,
        dockingMode: bagSpec.dockingMode,
        fuelPct: 1,
        hangarId: h.id,
        state: 'PARKED_IN_HANGAR',
        x: bagSlot.x,
        y: bagSlot.y,
        heading: bagSlot.heading,
        dollyHeadings: [bagSlot.heading, bagSlot.heading],
        speed: 0,
        standId: '',
        flightId: '',
        targetX: bagSlot.x,
        targetY: bagSlot.y,
        waypoints: [],
        eta: 0,
        progress: 0,
        bagsMoved: 0,
        bagsTotal: 0,
        fuelDeliveredL: 0,
        fuelTargetL: 0,
      })
      const fuelSlot = baySlot(h, 'FUEL', i)
      const fuelRole = assignCoreRole(h.id, 'FUEL', i)
      const fuelSpec = GSE_ROLE_SPECS[fuelRole]
      vehicles.push({
        id: `FUEL-${h.terminal}-${i}`,
        kind: 'FUEL',
        role: fuelRole,
        priority: fuelSpec.priority,
        dockingMode: fuelSpec.dockingMode,
        fuelPct: 1,
        tankCapacityL: fuelSpec.tankL,
        hangarId: h.id,
        state: 'PARKED_IN_HANGAR',
        x: fuelSlot.x,
        y: fuelSlot.y,
        heading: fuelSlot.heading,
        speed: 0,
        standId: '',
        flightId: '',
        targetX: fuelSlot.x,
        targetY: fuelSlot.y,
        waypoints: [],
        eta: 0,
        progress: 0,
        bagsMoved: 0,
        bagsTotal: 0,
        fuelDeliveredL: 0,
        fuelTargetL: 0,
      })
    }
    for (let i = 1; i <= tugClasses.length; i++) {
      const tugClass = tugClasses[i - 1]
      const tugSlot = baySlot(h, 'TUG', i)
      const tugRole = assignCoreRole(h.id, 'TUG', i, tugClass)
      const tugSpec = GSE_ROLE_SPECS[tugRole]
      vehicles.push({
        id: `TUG-${h.terminal}-${i}`,
        kind: 'TUG',
        tugClass,
        role: tugRole,
        towMode: tugSpec.towMode,
        priority: tugSpec.priority,
        dockingMode: tugSpec.dockingMode,
        fuelPct: 1,
        hangarId: h.id,
        state: 'PARKED_IN_HANGAR',
        x: tugSlot.x,
        y: tugSlot.y,
        heading: tugSlot.heading,
        speed: 0,
        standId: '',
        flightId: '',
        targetX: tugSlot.x,
        targetY: tugSlot.y,
        waypoints: [],
        eta: 0,
        progress: 0,
        bagsMoved: 0,
        bagsTotal: 0,
        fuelDeliveredL: 0,
        fuelTargetL: 0,
      })
    }
  }

  // Append declarative extended GSE roles (catering, lav, water, clean, bus, stairs, GPU, ASU, de-ice) capped at MAX_VEHICLES (150).
  const extCount = hangars.length >= 4 ? 28 : 14
  const ext = createExtendedGseRoster(hangars, vehicles.length, extCount, baySlot)
  vehicles.push(...ext)

  return { hangars, facilities, roads, vehicles }
}

export function createGseEngine(ctx: EngineContext): GseEngine {
  const activeRoutes = new Map<string, ActiveRoute>()
  const activeDollies = new Map<string, DollyPose[]>()
  const passOffsets = new Map<string, number>()
  const apronById = new Map<string, { minX: number; maxX: number; minY: number; maxY: number; roadY: number; drivewayX: number } | undefined>()
  const activeVehiclesScratch: GseVehicle[] = []
  const spatialGrid = createSpatialVehicleGrid(40)
  const gantryQueue: string[] = []
  const airsideApron = ctx.airport.airside.getHangarApron ?? ((h: GseHangar | string) => defaultHangarApron(ctx.airport.airside, h))
  const airsideBaySlot = ctx.airport.airside.getHangarBaySlot ?? defaultHangarBaySlot
  const airsideOnApron =
    ctx.airport.airside.isPointInHangarApron ??
    ((p: Point, margin = 2) => {
      for (const h of ctx.airport.airside.hangars) {
        const a = defaultHangarApron(ctx.airport.airside, h)
        if (a && p.x >= a.minX - margin && p.x <= a.maxX + margin && p.y >= a.minY - margin && p.y <= a.maxY + margin) {
          return true
        }
      }
      return false
    })
  const airsideRoadDist =
    ctx.airport.airside.distanceToServiceRoad ?? ((p: Point) => defaultDistanceToServiceRoad(p, ctx.airport.airside))

  function cachedApron(hangarId: string) {
    if (apronById.has(hangarId)) return apronById.get(hangarId)
    const a = airsideApron(hangarId)
    apronById.set(hangarId, a)
    return a
  }

  function getVehicleBaySlot(v: GseVehicle, hangar: GseHangar) {
    return airsideBaySlot(hangar, v.kind, parseSlotIndex(v.id))
  }

  function planToStand(from: Point, standId: string, pt: Point, _originHangar?: GseHangar): Point[] {
    return ctx.airport.airside.routeGseToStand(from, standId, pt)
  }

  function planToHangar(from: Point, standId: string, hangar: GseHangar, baySlot?: Point, kind?: GseKind, slotIdx?: number): Point[] {
    return ctx.airport.airside.routeGseToHangar(from, standId, hangar, baySlot, kind, slotIdx)
  }

  function stagingPoint(
    standId: string,
    kind: GseKind,
    a?: Pick<Flight, 'type' | 'length' | 'span'>,
    role?: GseVehicleRole,
  ): { x: number; y: number } | null {
    const node = ctx.surface.nodes.get(standId)
    if (!node) return null
    if (role === 'DEICE_RIG') {
      const pad = ctx.surface.nodes.get('DEICE_PAD')
      if (pad) return { x: pad.x + 14, y: pad.y + 85 }
    }
    const h = node.heading ?? 0
    // Local stand frame: nose forward along (sin h, cos h), right wing along (cos h, -sin h).
    const fwdX = Math.sin(h),
      fwdY = Math.cos(h)
    const rightX = Math.cos(h),
      rightY = -Math.sin(h)
    if (a) {
      const svc = getAircraftServicePointsLocal(a.type, a.length, a.span)
      const ptId =
        role !== undefined
          ? servicePointForRole(role)
          : kind === 'TUG'
            ? 'NOSE_GEAR'
            : kind === 'FUEL'
              ? 'FUEL'
              : 'AFT_CARGO'
      const sp = svc.points.find(p => p.id === ptId) ?? svc.points[0]
      if (sp) {
        // Transform aircraft local frame (nose -y, starboard +x) into stand world frame.
        return {
          x: node.x + rightX * sp.stagingX - fwdX * sp.stagingY,
          y: node.y + rightY * sp.stagingX - fwdY * sp.stagingY,
        }
      }
    }
    if (kind === 'TUG') {
      // Pushback tug stages right at the nose gear lead-in point
      return {
        x: node.x + fwdX * 16,
        y: node.y + fwdY * 16,
      }
    }
    // Baggage / cargo truck stages aft-right cargo hold; Fuel truck stages starboard under-wing hydrant/fuel panel.
    const lat = kind === 'BAGGAGE' ? 20 : 18
    const aft = kind === 'BAGGAGE' ? -15 : -6
    return {
      x: node.x + rightX * lat + fwdX * aft,
      y: node.y + rightY * lat + fwdY * aft,
    }
  }

  function nosePoint(a: Flight): Point {
    const offset = a.length * 0.42
    return {
      x: a.x + Math.sin(a.heading) * offset,
      y: a.y + Math.cos(a.heading) * offset,
    }
  }

  function preAssignStand(a: Flight): string {
    if (a.stand) return a.stand
    const available = ctx.surface.stands.filter(
      n => spanLimit(n) >= a.span && ctx.engines.airportOps.standFree(n.id, a)
    )
    if (!available.length) return ''
    const isBig = heavy(a.wake)
    const rankStand = ctx.airport.traffic.standAffinityRank
    const bestAffinity = Math.min(...available.map(n => rankStand(n.id, a.livery, isBig)))
    const preferred = available.filter(n => rankStand(n.id, a.livery, isBig) === bestAffinity)
    const tight = Math.min(...preferred.map(spanLimit))
    const best = preferred.filter(n => spanLimit(n) === tight)
    const chosen = best[(a.seq * 3) % best.length]
    a.stand = chosen.id
    syncTimetableStandAssigned(ctx.s, a, chosen.id)
    return chosen.id
  }

  function aircraftEtaToStand(a: Flight): number {
    if (a.state === 'PARKED_AT_STAND') return 0
    if (inbound(a)) {
      const airTime = Math.max(0, a.distance) / Math.max(52, a.gs || 68)
      return airTime + 75 // Rollout + vacate + taxi-in estimate
    }
    if (a.state === 'ROLLOUT' || a.state === 'VACATING' || a.state === 'HOLD_AFTER_VACATE') {
      return 45
    }
    if (a.state === 'TAXI_IN' || a.state === 'HOLD_POSITION') {
      const node = ctx.surface.nodes.get(a.stand)
      if (!node) return 40
      return range(a, node) / Math.max(4.5, a.gs || 7)
    }
    return Infinity
  }

  function isRoleCompatibleForStand(v: GseVehicle, standId: string, aircraftType?: string): boolean {
    if (!v.role) return true
    const spec = GSE_ROLE_SPECS[v.role]
    const node = ctx.surface.nodes.get(standId)
    const isHeli = aircraftType ? isHeliType(aircraftType) : !!node?.helipad
    const isCargo = standId.startsWith('F') || node?.terminal?.toUpperCase().includes('CARGO') === true
    const isRemote = !!node?.remoteOps
    const ac = aircraftType ? ctx.s.aircraft.find(x => x.type === aircraftType && (x.stand === standId || x.reservedStand === standId)) : undefined
    if (isHeli && !spec.heliCompatible) return false
    if (isCargo && !spec.cargoCompatible) return false
    if (spec.remoteOnly && !isRemote) return false
    if (spec.superOnly && aircraftType && aircraftType.toUpperCase() !== 'A388') return false
    if (spec.wideOnly && ac && ac.wake !== 'H' && ac.wake !== 'J') return false
    if (v.role === 'FUEL_HYDRANT' && isRemote) return false
    return true
  }

  function findNearestParkedVehicle(
    gse: GseState,
    kind: GseKind,
    target: { x: number; y: number },
    minTugWake?: Wake,
    standId = '',
    aircraftType?: string,
    requiredRoles?: readonly GseVehicleRole[],
  ): GseVehicle | undefined {
    const pick = (strictRole: boolean): GseVehicle | undefined => {
      let best: GseVehicle | undefined
      let bestHangarDist = Infinity
      let bestExitDist = Infinity
      for (const v of gse.vehicles) {
        if (v.state !== 'PARKED_IN_HANGAR') continue
        if (requiredRoles?.length) {
          if (!v.role || !requiredRoles.includes(v.role)) continue
        } else {
          if (v.kind !== kind) continue
          if (v.role && GSE_ROLE_SPECS[v.role].coreKind !== kind) continue
          // Never allow non-baggage or non-fuel utility roles (e.g. LAV_TRUCK, CLEANING_VAN, CATERING_*) to haul bags or pump fuel.
          if (
            kind === 'BAGGAGE' &&
            v.role &&
            v.role !== 'BAG_TRAIN' &&
            v.role !== 'ULD_TRAIN' &&
            v.role !== 'BELT_LOADER' &&
            v.role !== 'CARGO_LOADER'
          ) {
            continue
          }
          if (kind === 'FUEL' && v.role && v.role !== 'FUEL_BOWSER' && v.role !== 'FUEL_HYDRANT') continue
        }
        if (kind === 'TUG' && ctx.s.aircraft.some(o => o.recoveryTow?.tugId === v.id)) continue
        if (kind === 'TUG' && minTugWake && !isTugCompatible(v.tugClass, minTugWake)) continue
        if (strictRole && standId && !isRoleCompatibleForStand(v, standId, aircraftType)) continue
        if (!strictRole && v.role === 'FUEL_HYDRANT' && standId && ctx.surface.nodes.get(standId)?.remoteOps) continue
        const h = gse.hangars.find(x => x.id === v.hangarId)
        const hDist = h ? Math.hypot(target.x - h.x, target.y - h.y) : Math.hypot(target.x - v.x, target.y - v.y)
        const apron = airsideApron(v.hangarId)
        const exitDist = apron ? Math.abs(v.x - apron.drivewayX) : 0
        const tieBreak =
          Math.abs(hDist - bestHangarDist) <= 1 &&
          Math.abs(exitDist - bestExitDist) <= 0.5 &&
          (!best || v.id < best.id)
        if (
          hDist < bestHangarDist - 1 ||
          (Math.abs(hDist - bestHangarDist) <= 1 && exitDist < bestExitDist - 0.5) ||
          tieBreak
        ) {
          bestHangarDist = hDist
          bestExitDist = exitDist
          best = v
        }
      }
      return best
    }
    return pick(true) ?? (requiredRoles?.length || (standId && (isHeliType(aircraftType ?? '') || standId.startsWith('F'))) ? undefined : pick(false))
  }

  function dispatchRole(a: Flight, standId: string, roleKey: string): boolean {
    const gse = ctx.s.gse
    if (!gse) return false
    if (roleKey === 'TUG') return dispatchTug(a)
    const allowed = JOB_ROLE_TO_GSE[roleKey] ?? (roleKey in GSE_ROLE_SPECS ? [roleKey as GseVehicleRole] : undefined)
    if (!allowed?.length) return false
    const existing = gse.vehicles.find(v => v.flightId === a.id && v.role && allowed.includes(v.role) && v.state !== 'RETURNING')
    if (existing) return true
    const pt = stagingPoint(standId, GSE_ROLE_SPECS[allowed[0]].coreKind, a, allowed[0])
    if (!pt) return false
    const candidate = findNearestParkedVehicle(gse, GSE_ROLE_SPECS[allowed[0]].coreKind, pt, undefined, standId, a.type, allowed)
    if (!candidate) return false
    const job = a.turnaroundJobs?.find(j => j.role === roleKey || j.requiredRole === candidate.role)
    candidate.activeJobId = job?.id
    if (job) {
      job.state = 'DISPATCHED'
      job.vehicleId = candidate.id
      job.blocker = undefined
    }
    dispatchVehicle(candidate, a, standId, pt, gse)
    return true
  }

  function dispatchTug(a: Flight): boolean {
    const gse = ctx.s.gse
    if (!gse || !gse.vehicles.some(v => v.kind === 'TUG')) return true
    // Helicopters and power-out remote stands never dispatch a pushback tug (except recovery tows).
    if (!a.recoveryTow && (isHeliType(a.type) || standService(ctx.surface.nodes.get(a.stand), a).powerOut)) {
      return false
    }
    const existing = gse.vehicles.find(v => v.kind === 'TUG' && v.flightId === a.id && v.state !== 'RETURNING')
    if (existing) return true
    const standId = a.stand || a.nodeId || a.edgeId
    const pt = nosePoint(a)
    const candidate = findNearestParkedVehicle(gse, 'TUG', pt, a.wake)
    if (!candidate) return false
    const originHangar = gse.hangars.find(h => h.id === candidate.hangarId)
    const waypoints = planToStand({ x: candidate.x, y: candidate.y }, standId, pt, originHangar)
    candidate.state = 'DISPATCHED'
    candidate.flightId = a.id
    candidate.standId = standId
    candidate.targetX = pt.x
    candidate.targetY = pt.y
    candidate.towMode = candidate.role ? GSE_ROLE_SPECS[candidate.role].towMode : candidate.tugClass === 'NARROW' ? 'TOWBAR' : 'TLT'
    candidate.pinShown = false
    a.towMode = candidate.towMode
    const route = setVehicleRoute(candidate, waypoints)
    candidate.progress = 0
    candidate.eta = route.totalLength / APRON_SPEED_MPS
    const where = a.recoveryTow?.mode === 'ATC_REVERSE' ? 'taxiway position' : `stand ${standId}`
    ctx.engines.comms.interphone(
      a,
      `Pushback tug ${candidate.id} (${candidate.tugClass}) rolling out of ${candidate.hangarId} to ${where}.`,
    )
    return true
  }

  function tugReady(flightId: string): boolean {
    const gse = ctx.s.gse
    if (!gse || !gse.vehicles.some(v => v.kind === 'TUG')) return true
    const tug = gse.vehicles.find(v => v.kind === 'TUG' && v.flightId === flightId && v.state !== 'RETURNING')
    if (!tug) return false
    return tug.state === 'STAGED_AT_STAND' || tug.state === 'TUG_CONNECTED' || tug.state === 'TOWING'
  }

  function releaseTug(flightId: string): void {
    const gse = ctx.s.gse
    if (!gse) return
    for (const v of gse.vehicles) {
      if (v.kind === 'TUG' && v.flightId === flightId && v.state !== 'RETURNING' && v.state !== 'PARKED_IN_HANGAR') {
        recallVehicle(v, gse)
      }
    }
  }

  function setVehicleRoute(v: GseVehicle, waypoints: Point[]) {
    const route = buildActiveRoute({ x: v.x, y: v.y }, waypoints, airsideOnApron, airsideRoadDist)
    v.waypoints = route.rawWaypoints
    activeRoutes.set(v.id, route)
    return route
  }

  function dispatchVehicle(v: GseVehicle, a: Flight, standId: string, pt: { x: number; y: number }, gse: GseState) {
    const originHangar = gse.hangars.find(h => h.id === v.hangarId)
    const waypoints = planToStand({ x: v.x, y: v.y }, standId, pt, originHangar)
    v.state = 'DISPATCHED'
    v.flightId = a.id
    v.standId = standId
    v.targetX = pt.x
    v.targetY = pt.y
    const route = setVehicleRoute(v, waypoints)
    v.progress = 0
    v.bagsMoved = 0
    v.bagsTotal = a.wake === 'J' ? 420 : a.wake === 'H' ? 260 : 140
    v.fuelDeliveredL = 0
    const job = v.activeJobId ? a.turnaroundJobs?.find(j => j.id === v.activeJobId) : a.turnaroundJobs?.find(j => j.role === 'FUEL')
    v.fuelTargetL = job?.targetL ?? estimateFuelTargetL(a.type, a.wake, a.igom?.routeClass ?? 'INTL_CLOSE')
    v.eta = route.totalLength / APRON_SPEED_MPS
  }

  function recallVehicle(v: GseVehicle, gse: GseState) {
    const h = gse.hangars.find(x => x.id === v.hangarId) ?? gse.hangars[0]
    const slotIdx = parseSlotIndex(v.id)
    const baySlot = h ? getVehicleBaySlot(v, h) : { x: v.x, y: v.y, heading: v.heading }
    let waypoints = h ? planToHangar({ x: v.x, y: v.y }, v.standId, h, baySlot, v.kind, slotIdx) : []
    // When a tug disconnects ahead of a live aircraft, swing clear laterally off the nose before
    // passing toward the tail-of-stand spine so it never drives under the fuselage or into rear jet blast.
    if (v.kind === 'TUG' && v.state !== 'DISPATCHED' && v.flightId && h) {
      const ac = ctx.s.aircraft.find(x => x.id === v.flightId)
      if (ac) {
        const fx = Math.sin(ac.heading), fy = Math.cos(ac.heading)
        const rx = Math.cos(ac.heading), ry = -Math.sin(ac.heading)
        const sideSign = ((baySlot.x - ac.x) * rx + (baySlot.y - ac.y) * ry) >= 0 ? 1 : -1
        const clearLat = ac.span * 0.5 + 10
        const clearPt = { x: ac.x + rx * sideSign * clearLat + fx * (ac.length * 0.5 + 6), y: ac.y + ry * sideSign * clearLat + fy * (ac.length * 0.5 + 6) }
        const tailClear = { x: ac.x + rx * sideSign * clearLat - fx * (ac.length * 0.5 + 22), y: ac.y + ry * sideSign * clearLat - fy * (ac.length * 0.5 + 22) }
        const toBayDot = (baySlot.x - ac.x) * fx + (baySlot.y - ac.y) * fy
        const tailWaypoints = toBayDot < 0 ? [clearPt, tailClear, ...planToHangar(tailClear, v.standId, h, baySlot)] : [clearPt, ...planToHangar(clearPt, v.standId, h, baySlot)]
        waypoints = tailWaypoints
      }
    }
    v.state = 'RETURNING'
    v.flightId = ''
    v.standId = ''
    v.activeJobId = undefined
    v.gantryQueued = false
    v.fuelPausedReason = undefined
    v.targetX = baySlot.x
    v.targetY = baySlot.y
    const route = setVehicleRoute(v, waypoints)
    v.progress = 0
    v.eta = route.totalLength / APRON_SPEED_MPS
  }

  function sendBowserToFuelFarm(v: GseVehicle, gse: GseState): boolean {
    const farm = gse.facilities?.find(f => f.kind === 'FUEL_FARM')
    if (!farm) return false
    // Use declarative facility gantryPoint (validated clear of exclusion zones and on fuel driveway).
    const gantryPt = farm.gantryPoint ?? { x: farm.x + farm.width * 0.5 + 16, y: farm.y }
    const waypoints = planToStand({ x: v.x, y: v.y }, farm.id, gantryPt)
    v.state = 'REFUELING_AT_FARM'
    v.refilling = true
    v.flightId = ''
    v.standId = ''
    v.targetX = gantryPt.x
    v.targetY = gantryPt.y
    const route = setVehicleRoute(v, waypoints)
    v.progress = 0
    v.eta = route.totalLength / APRON_SPEED_MPS
    return true
  }

  function driveTowardTarget(v: GseVehicle, _activeVehicles: GseVehicle[]): boolean {
    if (!v.waypoints.length) {
      activeRoutes.delete(v.id)
      v.speed = 0
      v.eta = 0
      return true
    }

    // O(1) reference check detects external route replacement (e.g. BrainRealismEnforcer)
    let route = activeRoutes.get(v.id)
    if (!route || v.waypoints !== route.rawWaypoints) {
      route = setVehicleRoute(v, v.waypoints)
    }

    if (route.totalLength < 0.4) {
      const end = v.waypoints[v.waypoints.length - 1]
      v.x = end.x
      v.y = end.y
      v.waypoints = []
      v.speed = 0
      v.eta = 0
      activeRoutes.delete(v.id)
      return true
    }

    const curPose = sampleRoute(route, route.s)
    const curTx = curPose.tx
    const curTy = curPose.ty
    const curH = curPose.heading
    const remTotal = Math.max(0, route.totalLength - route.s)

    const profile = v.role ? getRoleKinematicsProfile(v.role, v.tugClass) : getKinematicsProfile(v.kind, v.tugClass)
    const grip = surfaceGripFactor(ctx.s.weather.surface)
    const latAccelEff = profile.maxLatAccel * grip
    const brakeEff = profile.maxBrake * grip

    // Longitudinal speed profile: per-class cornering cap, wet grip & backward braking envelope
    let targetSpeed = curvatureSpeedLimit(route, route.s, profile.maxSpeed, latAccelEff, brakeEff)
    if (remTotal < 24) {
      const vStop = Math.sqrt(2 * brakeEff * remTotal)
      const minCrawl = remTotal < 2 ? 0.25 : 0.55
      targetSpeed = Math.min(targetSpeed, Math.max(minCrawl, vStop))
    }

    // Bumper-to-bumper convoy spacing + deadlock-free hangar forecourt merge priority
    const myApron = cachedApron(v.hangarId)
    const onMyApron = myApron
      ? v.x >= myApron.minX - 2 &&
        v.x <= myApron.maxX + 2 &&
        v.y >= myApron.minY - 2 &&
        v.y <= myApron.maxY + 2 &&
        Math.abs(v.y - myApron.roadY) > 6
      : false

    const egoPriority = priorityForVehicle(v)
    let wantPassOffset = 0
    const nearby = queryVehicleGrid(spatialGrid, v)
    for (let i = 0; i < nearby.length; i++) {
      const other = nearby[i]
      if (other === v) continue
      const ox = other.x - v.x
      const oy = other.y - v.y
      if (ox >= 30 || ox <= -30 || oy >= 30 || oy <= -30) continue

      // 1. Single-file driveway throat priority inside a shared hangar forecourt (zero opposite-wing T-junction deadlocks!)
      if (onMyApron && myApron && other.hangarId === v.hangarId && v.state === 'DISPATCHED' && other.state === 'DISPATCHED') {
        const otherOnApron =
          other.x >= myApron.minX - 2 && other.x <= myApron.maxX + 2 && other.y >= myApron.minY - 2 && other.y <= myApron.maxY + 2
        if (otherOnApron) {
          const myDistToExit = Math.abs(v.y - myApron.roadY) + Math.abs(v.x - myApron.drivewayX)
          const otherDistToExit = Math.abs(other.y - myApron.roadY) + Math.abs(other.x - myApron.drivewayX)
          const otherCloser = shouldYieldPriority(egoPriority, priorityForVehicle(other), myDistToExit, otherDistToExit, v.id, other.id)
          const distBetweenSq = ox * ox + oy * oy
          if (otherCloser && distBetweenSq < 169 && myDistToExit < otherDistToExit + 16) {
            const otherPastMe = Math.abs(other.x - myApron.drivewayX) < Math.abs(v.x - myApron.drivewayX) + 3
            if (otherPastMe && Math.abs(v.x - myApron.drivewayX) > 4.5) {
              targetSpeed = 0
              continue
            }
            if (Math.abs(v.x - myApron.drivewayX) <= 4.5 && distBetweenSq < 121) {
              targetSpeed = 0
              continue
            }
          }
        }
      }

      const forward = ox * curTx + oy * curTy
      if (forward <= 0 || forward >= 30) continue
      const lateral = Math.abs(ox * curTy - oy * curTx)
      const otherLen = other.role ? GSE_ROLE_SPECS[other.role].lengthM : 7.2
      const headingDiff = Math.abs(delta(other.heading - curH))
      const otherPrio = priorityForVehicle(other)
      const crossLat = Math.max(3.6, otherLen * 0.5 + 2.5)
      if (lateral >= crossLat) continue
      if (headingDiff >= 1.05 && forward < 22) {
        // Yield to higher-priority cross traffic OR oncoming single-lane opposing traffic via deterministic comparator.
        if (otherPrio < egoPriority) {
          const yieldCap = forward <= 6 ? 0 : Math.sqrt(2 * brakeEff * Math.max(0, forward - 6))
          targetSpeed = Math.min(targetSpeed, yieldCap)
          continue
        }
        if (headingDiff >= 2.2 && lateral < 3.8) {
          // Keep-left offset for opposing single-lane traffic; ramped smoothly by speed (never snaps stationary).
          wantPassOffset = Math.max(wantPassOffset, 2.0)
          const curPassOff = passOffsets.get(v.id) ?? 0
          if (shouldYieldPriority(egoPriority, otherPrio, forward, forward, v.id, other.id)) {
            const yieldCap = forward <= 7 ? 0 : Math.sqrt(2 * brakeEff * Math.max(0, forward - 7))
            targetSpeed = Math.min(targetSpeed, yieldCap)
          } else if (forward <= 7 && curPassOff < 1.1) {
            // Never clamp the winning vehicle to 0: keep crawl floor so lateral passOffset keeps advancing.
            targetSpeed = Math.min(targetSpeed, 0.9)
          } else {
            targetSpeed = Math.min(targetSpeed, 3.0)
          }
          continue
        }
      }
      if (lateral < 3.6 && headingDiff < 1.05) {
        if (onMyApron && other.speed < 0.4 && v.speed < 0.4 && forward < 2 && other.id > v.id) {
          continue
        }
        const minGap = onMyApron ? 12 : (other.kind === 'BAGGAGE' || v.kind === 'BAGGAGE' ? 21 : 14)
        const idmAccel = computeAirsideIdmAccel(
          v.speed,
          Math.max(0.2, targetSpeed),
          Math.max(0.2, forward - minGap + IDM_STANDSTILL_GAP_M),
          other.speed,
          profile.maxAccel,
          profile.maxBrake,
          IDM_STANDSTILL_GAP_M
        )
        const spacingLimit = Math.max(0, v.speed + idmAccel * DT)
        if (forward <= minGap) {
          targetSpeed = 0
        } else {
          targetSpeed = Math.min(targetSpeed, spacingLimit)
        }
      }
    }

    // Priority 0: Active moving ARFF crash tenders override apron speed & force standard GSE to yield.
    if (egoPriority > AIRSIDE_PRIORITY.ARFF && ctx.s.airside?.vehicles.length) {
      for (const em of ctx.s.airside.vehicles) {
        if (airsideVehiclePriority(em.kind) > AIRSIDE_PRIORITY.ARFF) continue
        if (em.stage !== 'RESPONDING' && em.stage !== 'CROSSING') continue
        const dx = em.x - v.x
        const dy = em.y - v.y
        if (dx * dx + dy * dy <= 2500) {
          const distEm = Math.hypot(dx, dy)
          const arffCap = distEm <= 18 ? 0 : Math.sqrt(2 * brakeEff * Math.max(0, distEm - 18))
          targetSpeed = Math.min(targetSpeed, arffCap)
          if (arffCap === 0) break
        }
      }
    }

    // GSE_YIELD: yield to moving ground aircraft (and active rear jet-blast cones) within 80 m.
    // Exempt the vehicle's own assigned aircraft only while parked stationary on blocks.
    for (let i = 0; i < ctx.s.aircraft.length; i++) {
      const a = ctx.s.aircraft[i]
      if (a.z !== 0 || a.state === 'HANDED_OFF') continue
      if (
        a.id === v.flightId &&
        ((a.state === 'PARKED_AT_STAND' && a.gs <= 0.1) ||
          (v.kind === 'TUG' &&
            (a.rampStage === 'TUG_APPROACH' ||
              a.rampStage === 'TUG_CONNECT' ||
              a.rampStage === 'PUSHING_BACK' ||
              a.rampStage === 'TUG_DISCONNECT')))
      ) {
        continue
      }
      const ax = a.x - v.x
      const ay = a.y - v.y
      const moving = a.gs > 0.3 || a.state === 'PUSHING_BACK'
      if (moving) {
        const fwd = ax * curTx + ay * curTy
        if (fwd > 0 && fwd <= 80) {
          const lat = Math.abs(ax * curTy - ay * curTx)
          if (lat <= Math.max(a.span, a.length) * 0.5 + 8) {
            const acCap = fwd <= 16 ? 0 : Math.sqrt(2 * brakeEff * Math.max(0, fwd - 16))
            targetSpeed = Math.min(targetSpeed, acCap)
            if (acCap === 0) break
          }
        }
      }
      // Behind-engine rear jet-blast exclusion cone (45 m at taxi/breakaway/takeoff thrust, 15 m at idle).
      if (a.beacon) {
        const bfx = Math.sin(a.heading), bfy = Math.cos(a.heading)
        const vxRel = v.x - a.x, vyRel = v.y - a.y
        const aft = -(vxRel * bfx + vyRel * bfy)
        const blastLen = a.gs > 0.3 || a.state === 'LINE_UP' || a.state === 'TAKEOFF_ROLL' ? 45 : 15
        if (aft > a.length * 0.4 && aft <= a.length * 0.5 + blastLen) {
          const blastLat = Math.abs(vxRel * bfy - vyRel * bfx)
          if (blastLat <= a.span * 0.42 + 6) {
            const blastCap = aft <= a.length * 0.5 + 10 ? 0 : Math.sqrt(2 * brakeEff * Math.max(0, aft - a.length * 0.5 - 10))
            targetSpeed = Math.min(targetSpeed, blastCap)
            if (blastCap === 0) break
          }
        }
      }
    }

    const accel =
      targetSpeed >= v.speed
        ? profile.maxAccel * Math.max(0.25, Math.min(1, (targetSpeed - v.speed) / 1.5))
        : brakeEff
    v.speed = toward(v.speed, targetSpeed, accel * DT)
    const step = Math.min(remTotal, v.speed * DT)
    route.s += step

    if (route.totalLength - route.s <= 0.35) {
      const end = route.points[route.points.length - 1]
      const endPose = sampleRoute(route, route.totalLength)
      const endRa = rearAxleFromBodyCenter(end.x, end.y, endPose.heading, profile)
      v.x = end.x
      v.y = end.y
      v.heading = endPose.heading
      v.rearAxleX = endRa.x
      v.rearAxleY = endRa.y
      v.steerAngle = 0
      if (ctx.physics?.active) {
        ctx.physics.stepVehicle(v, 0, endPose.heading, end)
      }
      v.waypoints = []
      v.speed = 0
      v.eta = 0
      activeRoutes.delete(v.id)
      activeDollies.delete(v.id)
      passOffsets.delete(v.id)
      return true
    }

    // Strict road-locked target pose along the parameterized paved lane centerline
    // with bicycle steering angle, steering-rate limit & rear-axle tracking (never pivots at speed = 0).
    const nextPose = sampleRoute(route, route.s)
    const ra = rearAxleFromBodyCenter(nextPose.x, nextPose.y, v.heading, profile)
    let nextHeading = nextPose.heading
    if (v.speed < 0.25 && route.s < 2) {
      // Never pivot heading while stationary; scale departure yaw strictly by forward speed.
      const startYaw = v.speed <= 0.02 ? 0 : Math.min(0.8, v.speed * 3.0) * DT
      nextHeading = v.heading + Math.max(-startYaw, Math.min(startYaw, delta(nextPose.heading - v.heading)))
      v.steerAngle = toward(v.steerAngle ?? 0, 0, profile.maxSteerRateRadps * DT)
    } else {
      const kappaAhead = signedCurvatureAt(route, Math.min(route.totalLength, route.s + 2.5))
      const steerFF = Math.atan(profile.wheelbase * kappaAhead)
      const headingErr = delta(nextPose.heading - v.heading)
      const desiredSteer = Math.max(
        -profile.maxSteerRad,
        Math.min(profile.maxSteerRad, steerFF + headingErr * 0.9),
      )
      const curSteer = v.steerAngle ?? 0
      const maxDS = profile.maxSteerRateRadps * DT
      const nextSteer = Math.max(
        -profile.maxSteerRad,
        Math.min(profile.maxSteerRad, curSteer + Math.max(-maxDS, Math.min(maxDS, desiredSteer - curSteer))),
      )
      v.steerAngle = nextSteer
      // Bicycle model steering angle + rate limit (visual front wheels & corner tracking).
      const bicycleYaw = (v.speed * Math.tan(nextSteer)) / profile.wheelbase
      const maxYaw = Math.max(Math.abs(bicycleYaw), Math.min(2.6, 0.8 + v.speed * 0.4)) * DT
      nextHeading = v.heading + Math.max(-maxYaw, Math.min(maxYaw, delta(nextPose.heading - v.heading)))
    }

    // Trim clearly passed waypoints so BrainRealismEnforcer checks only remaining path
    while (route.rawWaypoints.length > 1 && route.wayCumS.length > 0 && route.wayCumS[0] < route.s - 3) {
      route.rawWaypoints.shift()
      route.wayCumS.shift()
    }

    // Smooth UK keep-left lateral offset proportional to forward speed (never slides sideways while stopped).
    const prevOff = passOffsets.get(v.id) ?? 0
    const maxLatStep = Math.max(0, v.speed * DT * 0.8)
    const nextOff = toward(prevOff, wantPassOffset, maxLatStep)
    if (nextOff > 0.01) passOffsets.set(v.id, nextOff)
    else passOffsets.delete(v.id)
    const posX = nextPose.x - nextPose.ty * nextOff
    const posY = nextPose.y + nextPose.tx * nextOff
    const posRa = nextOff > 0 ? rearAxleFromBodyCenter(posX, posY, nextHeading, profile) : ra
    v.x = posX
    v.y = posY
    v.heading = nextHeading
    v.rearAxleX = posRa.x
    v.rearAxleY = posRa.y

    if (profile.dollyCount > 0) {
      let dollies = activeDollies.get(v.id)
      if (!dollies || dollies.length !== profile.dollyCount) {
        dollies = createInitialDollies(posRa.x, posRa.y, nextHeading, profile)
        activeDollies.set(v.id, dollies)
      }
      stepArticulatedDollies(dollies, posRa.x, posRa.y, nextHeading, profile)
      v.dollyHeadings = [dollies[0].heading, dollies[1]?.heading ?? dollies[0].heading]
      v.dollyPoses = dollies.map(d => ({
        x: d.x,
        y: d.y,
        heading: d.heading,
        rearAxleX: d.rearAxleX,
        rearAxleY: d.rearAxleY,
        wheelAngle: d.wheelAngle,
      }))
    }

    if (ctx.physics?.active) {
      ctx.physics.stepVehicle(v, v.speed, nextHeading, { x: posX, y: posY })
    }

    v.eta = (route.totalLength - route.s) / Math.max(2.0, profile.maxSpeed)
    return false
  }

  function tick() {
    const s = ctx.s
    const gse = s.gse
    if (!gse) return

    // 1. Predictive just-in-time dispatch (every 30 ticks = 0.5s)
    if (s.ticks % 30 === 0) {
      for (const a of s.aircraft) {
        if (a.state === 'HANDED_OFF') continue
        const isIncoming = a.kind === 'arrival' && (inbound(a) || a.state === 'ROLLOUT' || a.state === 'VACATING' || a.state === 'HOLD_AFTER_VACATE' || a.state === 'TAXI_IN')
        const isActiveTurn =
          a.state === 'PARKED_AT_STAND' &&
          a.parkedArrival &&
          a.rampStage !== 'READY_FOR_PUSHBACK' &&
          a.rampStage !== 'BRIDGE_RETRACTING' &&
          a.rampStage !== 'STAIRS_CLEAR' &&
          a.rampStage !== 'SERVICE_CLEAR'

        if (!isIncoming && !isActiveTurn) continue
        const standId = a.stand || (isIncoming ? preAssignStand(a) : '')
        if (!standId) continue

        const etaAircraft = aircraftEtaToStand(a)
        const isCargoFlight = a.livery === 'FRT' || a.igom?.isCargo === true || standId.startsWith('F')
        for (const kind of ['BAGGAGE', 'FUEL'] as const) {
          if (kind === 'BAGGAGE' && isCargoFlight) continue
          if (a.gseDone?.[kind]) continue
          const alreadyAssigned = gse.vehicles.some(v => v.kind === kind && v.flightId === a.id && v.state !== 'RETURNING')
          if (alreadyAssigned) continue
          const reqRoles = JOB_ROLE_TO_GSE[kind]
          const pt = stagingPoint(standId, kind, a, reqRoles?.[0])
          if (!pt) continue
          const candidate = findNearestParkedVehicle(gse, kind, pt, undefined, standId, a.type, reqRoles)
          if (!candidate) continue
          const originHangar = gse.hangars.find(h => h.id === candidate.hangarId)
          const planned = planToStand({ x: candidate.x, y: candidate.y }, standId, pt, originHangar)
          const driveTime = routeLength({ x: candidate.x, y: candidate.y }, planned) / APRON_SPEED_MPS
          if (etaAircraft <= driveTime + PRE_STAGE_BUFFER_S) {
            const job = a.turnaroundJobs?.find(j => j.role === kind)
            candidate.activeJobId = job?.id
            if (job) {
              job.state = 'DISPATCHED'
              job.vehicleId = candidate.id
              job.blocker = undefined
            }
            dispatchVehicle(candidate, a, standId, pt, gse)
            if (isIncoming) {
              ctx.engines.comms.interphone(
                a,
                kind === 'BAGGAGE'
                  ? `Debagging truck ${candidate.id} rolling out of ${candidate.hangarId} to pre-stage at stand ${standId}.`
                  : `Fuel tanker ${candidate.id} dispatched from ${candidate.hangarId} to meet you at stand ${standId}.`
              )
            }
          }
        }
        // Multi-role turnaround DAG dispatch for active parked turns (catering, lav, water, clean, GPU, stairs, bus, cargo, ASU).
        if (isActiveTurn && a.turnaroundJobs?.length) {
          for (const job of a.turnaroundJobs) {
            if (job.role === 'TUG' || job.role === 'BAGGAGE' || job.role === 'FUEL') continue
            if (job.role === 'DEICE' && (!s.deice?.active || !s.deice.queue.includes(a.id))) continue
            if (job.state !== 'PENDING' && job.state !== 'QUEUED_VEHICLE') continue
            const ok = dispatchRole(a, standId, job.role)
            if (!ok) {
              job.state = 'QUEUED_VEHICLE'
              job.blocker = `Waiting for ${job.requiredRole ?? job.role}`
            }
          }
        }
      }
    }

    // 2. Step every active GSE vehicle physically (60 Hz)
    activeVehiclesScratch.length = 0
    for (let i = 0; i < gse.vehicles.length; i++) {
      if (gse.vehicles[i].state !== 'PARKED_IN_HANGAR') activeVehiclesScratch.push(gse.vehicles[i])
    }
    populateVehicleGrid(spatialGrid, activeVehiclesScratch)

    // Evict stale queue entries (e.g., vehicles rolled back or recalled) so fuel farm gantry never deadlocks.
    for (let i = gantryQueue.length - 1; i >= 0; i--) {
      const qv = gse.vehicles.find(x => x.id === gantryQueue[i])
      if (!qv || qv.state !== 'REFUELING_AT_FARM' || qv.waypoints.length > 0) {
        gantryQueue.splice(i, 1)
      }
    }

    for (let i = 0; i < activeVehiclesScratch.length; i++) {
      const v = activeVehiclesScratch[i]

      if (v.state === 'REFUELING_AT_FARM') {
        if (v.waypoints.length > 0) {
          v.gantryQueued = false
          driveTowardTarget(v, activeVehiclesScratch)
        } else {
          if (!gantryQueue.includes(v.id)) gantryQueue.push(v.id)
          // True FIFO gantry queue order (arrival sequence, never dispatch/lexical order).
          const headId = gantryQueue[0]
          v.gantryQueued = headId !== v.id
          if (headId === v.id) {
            const mult = (ctx.o.turnaroundRate ?? 1) * tutorialGseRateMultiplier(!!ctx.o.tutorial)
            v.fuelPct = Math.min(1, (v.fuelPct ?? 0) + FUEL_REFILL_RATE_PER_S * mult * DT)
            v.progress = v.fuelPct
            if (v.fuelPct >= 1) {
              v.refilling = false
              v.gantryQueued = false
              gantryQueue.shift()
              recallVehicle(v, gse)
            }
          }
        }
        continue
      }

      if (v.state === 'RETURNING') {
        const arrived = driveTowardTarget(v, activeVehiclesScratch)
        if (arrived) {
          const h = gse.hangars.find(x => x.id === v.hangarId)
          const slot = h ? getVehicleBaySlot(v, h) : undefined
          if (slot) {
            v.x = slot.x
            v.y = slot.y
            v.heading = slot.heading
            if (v.kind === 'BAGGAGE') v.dollyHeadings = [slot.heading, slot.heading]
          }
          v.state = 'PARKED_IN_HANGAR'
          v.speed = 0
          v.steerAngle = 0
          v.dollyPoses = undefined
          activeRoutes.delete(v.id)
          activeDollies.delete(v.id)
          passOffsets.delete(v.id)
          ctx.physics?.releaseVehicle(v.id)
        }
        continue
      }

      const flight = s.aircraft.find(a => a.id === v.flightId && a.state !== 'HANDED_OFF')
      if (v.kind === 'TUG') {
        const revActive =
          !!flight?.recoveryTow &&
          flight.recoveryTow.mode === 'ATC_REVERSE' &&
          (!flight.recoveryTow.tugId || flight.recoveryTow.tugId === v.id) &&
          flight.recoveryTow.status !== 'DISCONNECTING'
        if (
          !flight ||
          flight.state === 'GO_AROUND' ||
          (!revActive &&
            (flight.state === 'READY_TO_TAXI' ||
              flight.state === 'TAXI_OUT' ||
              flight.rampStage === 'TUG_DISCONNECT' ||
              flight.rampStage === 'ENGINE_START' ||
              (flight.state !== 'PUSHING_BACK' && flight.state !== 'PARKED_AT_STAND')))
        ) {
          recallVehicle(v, gse)
          continue
        }
        if (v.state === 'DISPATCHED') {
          const arrived = driveTowardTarget(v, activeVehiclesScratch)
          if (arrived) {
            const np = nosePoint(flight)
            v.x = np.x
            v.y = np.y
            v.heading = flight.heading
            v.state = 'STAGED_AT_STAND'
            v.speed = 0
          }
          continue
        }
        const np = nosePoint(flight)
        v.x = np.x
        v.y = np.y
        v.heading = flight.heading
        v.speed = flight.gs
        if (revActive) {
          v.state = flight.recoveryTow!.status === 'TOWING' ? 'TOWING' : flight.recoveryTow!.status === 'CONNECTING' ? 'TUG_CONNECTED' : 'STAGED_AT_STAND'
        } else if (flight.rampStage === 'PUSHING_BACK') v.state = 'TOWING'
        else if (flight.rampStage === 'TUG_CONNECT') v.state = 'TUG_CONNECTED'
        continue
      }
      // Recall routine baggage/fuel trucks if flight went around, left, changed stand, or finished servicing
      if (
        !flight ||
        (v.standId && flight.stand && v.standId !== flight.stand) ||
        flight.state === 'GO_AROUND' ||
        flight.state === 'PUSHING_BACK' ||
        flight.state === 'TAXI_OUT' ||
        (flight.state === 'PARKED_AT_STAND' && flight.rampStage === 'READY_FOR_PUSHBACK')
      ) {
        if (v.state === 'FUELING') {
          const role = v.role ?? 'FUEL_BOWSER'
          const burn = GSE_ROLE_SPECS[role].fuelPerJob * Math.max(0.1, v.progress)
          v.fuelPct = Math.max(0, (v.fuelPct ?? 1) - burn)
          if (role === 'FUEL_BOWSER' && v.fuelPct < FUEL_REFILL_THRESHOLD && sendBowserToFuelFarm(v, gse)) {
            continue
          }
        }
        recallVehicle(v, gse)
        continue
      }

      if (v.state === 'DISPATCHED') {
        const arrived = driveTowardTarget(v, activeVehiclesScratch)
        if (arrived) {
          v.state = 'STAGED_AT_STAND'
          v.speed = 0
        }
        continue
      }

      if (v.state === 'STAGED_AT_STAND') {
        if (flight.state === 'PARKED_AT_STAND') {
          if (flight.beacon) {
            v.state = 'ESA_HOLD'
            continue
          }
          if (v.activeJobId && !['BAG_TRAIN', 'ULD_TRAIN', 'BELT_LOADER', 'FUEL_BOWSER', 'FUEL_HYDRANT'].includes(v.role ?? '')) {
            v.state = 'SERVICING'
            v.progress = 0
            const job = flight.turnaroundJobs?.find(j => j.id === v.activeJobId)
            if (job) {
              job.state = 'ACTIVE'
              job.startedAt = s.time
              job.vehicleId = v.id
              job.blocker = undefined
            }
          } else if (v.kind === 'BAGGAGE') {
            v.state = 'DEBOARDING_BAGS'
            v.progress = 0
            const job = flight.turnaroundJobs?.find(j => j.id === v.activeJobId || j.role === 'BAGGAGE')
            if (job) {
              job.state = 'ACTIVE'
              job.startedAt = s.time
              job.vehicleId = v.id
            }
            ctx.engines.comms.interphone(flight, `Baggage truck ${v.id} on the aft hold — offloading inbound bags.`)
          } else {
            v.state = 'FUELING'
            v.progress = 0
            const job = flight.turnaroundJobs?.find(j => j.id === v.activeJobId || j.role === 'FUEL')
            if (job) {
              job.state = 'ACTIVE'
              job.startedAt = s.time
              job.vehicleId = v.id
            }
            ctx.engines.comms.interphone(flight, `Fuel truck ${v.id} connected under the wing — pumping Jet A-1.`)
          }
        }
        continue
      }

      if (v.state === 'ESA_HOLD') {
        if (!flight.beacon) {
          v.state = 'STAGED_AT_STAND'
        }
        continue
      }

      if (v.state === 'SERVICING') {
        if (flight.beacon) {
          v.fuelPausedReason = 'BEACON'
          v.state = 'ESA_HOLD'
          continue
        }
        v.fuelPausedReason = undefined
        const job = v.activeJobId ? flight.turnaroundJobs?.find(j => j.id === v.activeJobId) : undefined
        const dur = Math.max(15, job?.durationS ?? 60)
        const rate = ((ctx.o.turnaroundRate ?? 1) * tutorialGseRateMultiplier(!!ctx.o.tutorial)) / dur
        v.progress = Math.min(1, v.progress + rate * DT)
        if (job) {
          job.state = 'ACTIVE'
          job.progress = v.progress
          if (job.unitsTotal) job.unitsDone = Math.round(job.unitsTotal * v.progress)
        }
        if (v.progress >= 1) {
          if (job) {
            job.state = 'DONE'
            job.progress = 1
            job.completedAt = s.time
          }
          recallVehicle(v, gse)
        }
        continue
      }

      if (v.state === 'DEBOARDING_BAGS') {
        if (flight.beacon) {
          v.state = 'ESA_HOLD'
          continue
        }
        const rate = ((ctx.o.turnaroundRate ?? 1) * tutorialGseRateMultiplier(!!ctx.o.tutorial)) / (flight.wake === 'J' ? 95 : flight.wake === 'H' ? 70 : 45)
        v.progress = Math.min(1, v.progress + rate * DT)
        v.bagsMoved = Math.round(v.bagsTotal * v.progress)
        const bagJob = flight.turnaroundJobs?.find(j => j.id === v.activeJobId || j.role === 'BAGGAGE')
        if (bagJob) {
          bagJob.state = 'ACTIVE'
          bagJob.progress = v.progress * 0.5
          bagJob.unitsDone = v.bagsMoved
        }
        if (v.progress >= 1) {
          v.state = 'LOADING_BAGS'
          v.progress = 0
          ctx.engines.comms.interphone(flight, `Inbound bags offloaded — loading outbound luggage on stand ${v.standId}.`)
        }
        continue
      }

      if (v.state === 'LOADING_BAGS') {
        if (flight.beacon) {
          v.fuelPausedReason = 'BEACON'
          v.state = 'ESA_HOLD'
          continue
        }
        v.fuelPausedReason = undefined
        const rate = ((ctx.o.turnaroundRate ?? 1) * tutorialGseRateMultiplier(!!ctx.o.tutorial)) / (flight.wake === 'J' ? 105 : flight.wake === 'H' ? 75 : 50)
        v.progress = Math.min(1, v.progress + rate * DT)
        v.bagsMoved = Math.round(v.bagsTotal * v.progress)
        const bagJob = flight.turnaroundJobs?.find(j => j.id === v.activeJobId || j.role === 'BAGGAGE')
        if (bagJob) {
          bagJob.state = 'ACTIVE'
          bagJob.progress = 0.5 + v.progress * 0.5
          bagJob.unitsDone = v.bagsMoved
        }
        if (v.progress >= 1) {
          flight.gseDone = { ...flight.gseDone, BAGGAGE: true }
          if (bagJob) {
            bagJob.state = 'DONE'
            bagJob.progress = 1
            bagJob.completedAt = s.time
          }
          ctx.engines.comms.interphone(flight, `Outbound bags loaded — ${v.id} clearing stand ${v.standId} back to ${v.hangarId}.`)
          recallVehicle(v, gse)
        }
        continue
      }

      if (v.state === 'FUELING') {
        const fuelJob = flight.turnaroundJobs?.find(j => j.id === v.activeJobId || j.role === 'FUEL')
        if (flight.beacon) {
          v.fuelPausedReason = 'BEACON'
          v.state = 'ESA_HOLD'
          if (fuelJob) {
            fuelJob.state = 'PAUSED'
            fuelJob.blocker = 'Beacon on'
          }
          continue
        }
        if (flight.rampStage === 'FUEL_SPILL' || flight.fuelSpillActive) {
          v.fuelPausedReason = 'SPILL'
          if (fuelJob) {
            fuelJob.state = 'PAUSED'
            fuelJob.blocker = 'Fuel spill containment'
          }
          continue
        }
        if (flight.rampStage === 'FUEL_DELAY') {
          v.fuelPausedReason = 'DELAY'
          if (fuelJob) {
            fuelJob.state = 'PAUSED'
            fuelJob.blocker = 'Fuel delay'
          }
          continue
        }
        v.fuelPausedReason = undefined
        const spec = v.role ? GSE_ROLE_SPECS[v.role] : undefined
        const flowLpm = spec?.flowLpm ?? (v.role === 'FUEL_HYDRANT' ? 3200 : 1200)
        const targetL = Math.max(100, v.fuelTargetL || 12000)
        const mult = (ctx.o.turnaroundRate ?? 1) * tutorialGseRateMultiplier(!!ctx.o.tutorial)
        const rate = ((flowLpm / 60) * mult) / targetL
        v.progress = Math.min(1, v.progress + rate * DT)
        v.fuelDeliveredL = Math.round(targetL * v.progress)
        if (fuelJob) {
          fuelJob.state = 'ACTIVE'
          fuelJob.progress = v.progress
          fuelJob.deliveredL = v.fuelDeliveredL
          fuelJob.blocker = undefined
        }
        if (v.progress >= 1) {
          flight.gseDone = { ...flight.gseDone, FUEL: true }
          if (fuelJob) {
            fuelJob.state = 'DONE'
            fuelJob.progress = 1
            fuelJob.deliveredL = targetL
            fuelJob.completedAt = s.time
          }
          ctx.engines.comms.interphone(flight, `Fuelling complete (${Math.round(targetL / 1000)}k L) — ${v.id} disconnecting and returning to ${v.hangarId}.`)
          const role = v.role ?? 'FUEL_BOWSER'
          const tankCap = v.tankCapacityL ?? GSE_ROLE_SPECS[role].tankL ?? 0
          const burn =
            tankCap > 0 && targetL > 0
              ? targetL / tankCap
              : GSE_ROLE_SPECS[role].fuelPerJob * Math.max(0.25, v.progress)
          v.fuelPct = Math.max(0, (v.fuelPct ?? 1) - burn)
          if (role === 'FUEL_BOWSER' && v.fuelPct < FUEL_REFILL_THRESHOLD) {
            if (!sendBowserToFuelFarm(v, gse)) recallVehicle(v, gse)
          } else {
            recallVehicle(v, gse)
          }
        }
      }
    }

    // Ensure any PUSHING_BACK or ATC_REVERSE flight waiting for a tug picks one up once free
    if (s.ticks % 30 === 0) {
      for (const a of s.aircraft) {
        if (
          (a.state === 'PUSHING_BACK' && a.rampStage === 'TUG_APPROACH') ||
          (a.recoveryTow?.mode === 'ATC_REVERSE' && a.recoveryTow.status === 'DISPATCHING')
        ) {
          dispatchTug(a)
        }
      }
    }

    // Step Rapier2D rigid-body world (when initialized) & sync authoritative poses back to SimState
    syncPhysicsToVehicles(ctx.physics, gse.vehicles)
  }

  function reset() {
    activeRoutes.clear()
    activeDollies.clear()
    passOffsets.clear()
    gantryQueue.length = 0
    for (const v of ctx.s.gse?.vehicles ?? []) ctx.physics?.releaseVehicle(v.id)
  }

  return { preAssignStand, dispatchTug, dispatchRole, tugReady, releaseTug, tick, reset }
}
