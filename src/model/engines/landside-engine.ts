import type {
  LandsidePerson,
  LandsidePersonState,
  LandsideState,
  LandsideTrain,
  LandsideVehicle,
  LandsideVehicleKind,
  Point,
} from '../types'
import { getAirport } from '../airports'
import type {
  LandsideCrosswalkSpec,
  LandsideCurbStop,
  LandsideLaneDef,
  LandsideMapPack,
  LandsideRailStationStop,
} from '../data/egll-landside-map'
import { DT, type EngineContext } from './context'

export interface LandsideEngine {
  tick(): void
}

interface VehicleSpec {
  length: number
  width: number
  maxAccel: number
  comfyBrake: number
  cruiseMin: number
  cruiseMax: number
  latAccel: number
  isHeavy: boolean
  capacity: [number, number]
  dwellRange: [number, number]
}

const VEHICLE_SPECS: Record<LandsideVehicleKind, VehicleSpec> = {
  CAR_SEDAN: {
    length: 4.6,
    width: 1.85,
    maxAccel: 2.6,
    comfyBrake: 3.2,
    cruiseMin: 12,
    cruiseMax: 14,
    latAccel: 2.8,
    isHeavy: false,
    capacity: [1, 4],
    dwellRange: [7, 12],
  },
  CAR_SUV: {
    length: 4.9,
    width: 2.0,
    maxAccel: 2.3,
    comfyBrake: 3.0,
    cruiseMin: 11,
    cruiseMax: 13,
    latAccel: 2.6,
    isHeavy: false,
    capacity: [1, 4],
    dwellRange: [8, 13],
  },
  TAXI_BLACK_CAB: {
    length: 4.85,
    width: 1.9,
    maxAccel: 2.5,
    comfyBrake: 3.2,
    cruiseMin: 11,
    cruiseMax: 13,
    latAccel: 2.8,
    isHeavy: false,
    capacity: [1, 3],
    dwellRange: [6, 11],
  },
  BUS_TFL: {
    length: 10.6,
    width: 2.55,
    maxAccel: 1.4,
    comfyBrake: 2.2,
    cruiseMin: 9,
    cruiseMax: 11,
    latAccel: 1.8,
    isHeavy: true,
    capacity: [2, 4],
    dwellRange: [12, 18],
  },
  COACH: {
    length: 12.8,
    width: 2.55,
    maxAccel: 1.2,
    comfyBrake: 2.0,
    cruiseMin: 10,
    cruiseMax: 12,
    latAccel: 1.8,
    isHeavy: true,
    capacity: [2, 4],
    dwellRange: [14, 20],
  },
}

const CAR_PALETTE: { color: string; accent: string }[] = [
  { color: '#cbd5e1', accent: '#64748b' }, // silver
  { color: '#f1f5f9', accent: '#94a3b8' }, // pearl white
  { color: '#475569', accent: '#1e293b' }, // slate
  { color: '#1e3a5f', accent: '#0f233d' }, // navy
  { color: '#6b1f2e', accent: '#3f111a' }, // burgundy
  { color: '#2b313a', accent: '#11161d' }, // graphite
  { color: '#1b4332', accent: '#0d261c' }, // british racing green
]

const COACH_PALETTE: { color: string; accent: string }[] = [
  { color: '#e2e8f0', accent: '#0f4c81' }, // Heathrow Express white/blue
  { color: '#f8fafc', accent: '#1d4ed8' }, // National Express crisp white/blue
]

const COAT_PALETTE = ['#1e293b', '#334155', '#475569', '#7c2d12', '#1e3a8a', '#14532d', '#701a75', '#9a3412', '#4c1d95', '#0f766e']
const BAG_PALETTE = ['#0f172a', '#7f1d1d', '#1e40af', '#78350f', '#3f6212', '#52525b', '#b45309']

const IDM_S0 = 3.5        // Minimum bumper-to-bumper jam gap (m)
const IDM_HEADWAY_T = 1.4 // Safe time headway (s)
const MAX_BRAKE = 6.5     // Emergency max deceleration (m/s^2)
const MAX_PEOPLE = 54     // Soft cap for stable 60 FPS rendering

// ---------- Deterministic Hash & Seeded PRNG ----------

function fnv1a(str: string): number {
  let h = 2166136261
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0 || 1
}

function makeRng(seed: number): () => number {
  let s = seed >>> 0 || 1
  return () => {
    s ^= s << 13
    s ^= s >>> 17
    s ^= s << 5
    s = s >>> 0 || 1
    return s / 4294967296
  }
}

function hash01(str: string): number {
  return fnv1a(str) / 4294967296
}

function wrapAngle(a: number): number {
  let r = a
  while (r > Math.PI) r -= Math.PI * 2
  while (r < -Math.PI) r += Math.PI * 2
  return r
}

function lerpAngle(a: number, b: number, t: number): number {
  return a + wrapAngle(b - a) * t
}

// ---------- Arc-Length Parameterized Lane Cache ----------

interface LaneArc {
  def: LandsideLaneDef
  pts: Point[]
  cumLen: number[]
  segHeading: number[]
  totalLength: number
}

interface StopOnLane {
  stop: LandsideCurbStop
  dist: number
}

interface CrosswalkOnLane {
  cw: LandsideCrosswalkSpec
  dist: number
}

interface CompiledRailStop {
  stop: LandsideRailStationStop
  dist: number
}

interface CompiledRailLine {
  id: string
  underground: boolean
  arc: LaneArc
  stops: CompiledRailStop[]
  cruise: number
  accel: number
  brake: number
}

interface CompiledLandsideMap {
  lanes: Map<string, LaneArc>
  laneOrder: LaneArc[]
  stopsByLane: Map<string, StopOnLane[]>
  crosswalksByLane: Map<string, CrosswalkOnLane[]>
  rails: Map<string, CompiledRailLine>
}

const mapCache = new WeakMap<LandsideMapPack, CompiledLandsideMap>()

function buildLaneArc(def: LandsideLaneDef): LaneArc {
  const pts = def.loop ? [...def.points, def.points[0]] : def.points
  const cumLen: number[] = [0]
  const segHeading: number[] = []
  let total = 0
  for (let i = 0; i < pts.length - 1; i++) {
    const dx = pts[i + 1].x - pts[i].x
    const dy = pts[i + 1].y - pts[i].y
    const len = Math.hypot(dx, dy)
    total += len
    cumLen.push(total)
    // True radians clockwise from north: 0 = +y north, +pi/2 = +x east
    segHeading.push(Math.atan2(dx, dy))
  }
  return { def, pts, cumLen, segHeading, totalLength: Math.max(1, total) }
}

function wrapDist(lane: LaneArc, d: number): number {
  const L = lane.totalLength
  if (lane.def.loop) {
    const m = d % L
    return m < 0 ? m + L : m
  }
  return Math.max(0, Math.min(L, d))
}

function sampleLane(lane: LaneArc, rawDist: number): { x: number; y: number; heading: number } {
  const d = wrapDist(lane, rawDist)
  const { pts, cumLen, segHeading } = lane
  // Binary search segment index
  let lo = 0
  let hi = segHeading.length - 1
  while (lo < hi) {
    const mid = (lo + hi + 1) >> 1
    if (cumLen[mid] <= d) lo = mid
    else hi = mid - 1
  }
  const segLen = Math.max(1e-6, cumLen[lo + 1] - cumLen[lo])
  const u = (d - cumLen[lo]) / segLen
  const p0 = pts[lo]
  const p1 = pts[lo + 1]
  const x = p0.x + (p1.x - p0.x) * u
  const y = p0.y + (p1.y - p0.y) * u

  // Smooth tangent heading blending near vertices so vehicles steer fluidly through corners
  const prevIdx = lane.def.loop ? (lo - 1 + segHeading.length) % segHeading.length : Math.max(0, lo - 1)
  const nextIdx = lane.def.loop ? (lo + 1) % segHeading.length : Math.min(segHeading.length - 1, lo + 1)
  let heading = segHeading[lo]
  const blendZone = 0.25
  if (u < blendZone) {
    const t = 0.5 + (u / blendZone) * 0.5
    heading = lerpAngle(segHeading[prevIdx], segHeading[lo], t)
  } else if (u > 1 - blendZone) {
    const t = ((u - (1 - blendZone)) / blendZone) * 0.5
    heading = lerpAngle(segHeading[lo], segHeading[nextIdx], t)
  }
  return { x, y, heading }
}

/**
 * Estimates minimum turning radius looking up to 20m ahead along the lane polyline
 * and returns a physically realistic speed cap v = sqrt(a_lat * R).
 */
function curvatureSpeedLimit(lane: LaneArc, dist: number, latAccel: number, cruiseSpeed: number): number {
  let maxCurve = 0
  const windowDs = 10
  for (let offset = 0; offset <= 20; offset += 5) {
    const h0 = sampleLane(lane, dist + offset).heading
    const h1 = sampleLane(lane, dist + offset + windowDs).heading
    const dh = Math.abs(wrapAngle(h1 - h0))
    const kappa = dh / windowDs
    if (kappa > maxCurve) maxCurve = kappa
  }
  if (maxCurve < 1e-4) return cruiseSpeed
  const radius = 1 / maxCurve
  return Math.min(cruiseSpeed, Math.sqrt(latAccel * radius))
}

function nearestDistOnLane(lane: LaneArc, target: Point): { dist: number; err: number } {
  let bestDist = 0
  let bestErr = Infinity
  for (let i = 0; i < lane.segHeading.length; i++) {
    const a = lane.pts[i]
    const b = lane.pts[i + 1]
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lenSq = dx * dx + dy * dy
    if (lenSq < 1e-6) continue
    const t = Math.max(0, Math.min(1, ((target.x - a.x) * dx + (target.y - a.y) * dy) / lenSq))
    const px = a.x + dx * t
    const py = a.y + dy * t
    const err = Math.hypot(target.x - px, target.y - py)
    if (err < bestErr) {
      bestErr = err
      bestDist = lane.cumLen[i] + Math.sqrt(lenSq) * t
    }
  }
  return { dist: bestDist, err: bestErr }
}

function forwardDist(lane: LaneArc, from: number, to: number): number {
  if (lane.def.loop) {
    const d = (to - from) % lane.totalLength
    return d < 0 ? d + lane.totalLength : d
  }
  return to - from
}

function compileMap(pack: LandsideMapPack): CompiledLandsideMap {
  const cached = mapCache.get(pack)
  if (cached) return cached

  const lanes = new Map<string, LaneArc>()
  const laneOrder: LaneArc[] = []
  for (const def of pack.lanes) {
    const arc = buildLaneArc(def)
    lanes.set(def.id, arc)
    laneOrder.push(arc)
  }

  const stopsByLane = new Map<string, StopOnLane[]>()
  for (const stop of pack.curbStops) {
    const lane = lanes.get(stop.laneId)
    if (!lane) continue
    const { dist } = nearestDistOnLane(lane, stop)
    const list = stopsByLane.get(lane.def.id) ?? []
    list.push({ stop, dist })
    stopsByLane.set(lane.def.id, list)
  }
  for (const list of stopsByLane.values()) list.sort((a, b) => a.dist - b.dist)

  const crosswalksByLane = new Map<string, CrosswalkOnLane[]>()
  for (const cw of pack.crosswalks) {
    for (const lane of laneOrder) {
      if (lane.def.kind === 'ROUNDABOUT') continue
      const { dist, err } = nearestDistOnLane(lane, cw)
      if (err <= 10) {
        const list = crosswalksByLane.get(lane.def.id) ?? []
        list.push({ cw, dist })
        crosswalksByLane.set(lane.def.id, list)
      }
    }
  }
  for (const list of crosswalksByLane.values()) list.sort((a, b) => a.dist - b.dist)

  const rails = new Map<string, CompiledRailLine>()
  for (const line of pack.railLines) {
    const arc = buildLaneArc({
      id: line.id,
      kind: 'APPROACH',
      width: 4,
      loop: false,
      allowHeavy: true,
      points: line.points,
    })
    const stops: CompiledRailStop[] = []
    for (const s of pack.railStops) {
      if (s.lineId !== line.id) continue
      const { dist } = nearestDistOnLane(arc, s)
      stops.push({ stop: s, dist })
    }
    stops.sort((a, b) => a.dist - b.dist)
    const isPod = line.kind === 'ULTA_POD'
    const cruise =
      line.kind === 'HEATHROW_EXPRESS'
        ? 28
        : line.kind === 'ELIZABETH_LINE'
          ? 23
          : line.kind === 'PICCADILLY_LINE'
            ? 18
            : 9.5
    rails.set(line.id, {
      id: line.id,
      underground: line.underground,
      arc,
      stops,
      cruise,
      accel: isPod ? 1.15 : 0.85,
      brake: isPod ? 1.25 : 0.9,
    })
  }

  const compiled: CompiledLandsideMap = { lanes, laneOrder, stopsByLane, crosswalksByLane, rails }
  mapCache.set(pack, compiled)
  return compiled
}

// ---------- Helpers ----------

function paintColors(kind: LandsideVehicleKind, rng: () => number): { color: string; accent: string } {
  if (kind === 'TAXI_BLACK_CAB') return { color: '#161a20', accent: '#f59e0b' }
  if (kind === 'BUS_TFL') return { color: '#c8102e', accent: '#f5efe6' }
  if (kind === 'COACH') return COACH_PALETTE[Math.floor(rng() * COACH_PALETTE.length)]
  return CAR_PALETTE[Math.floor(rng() * CAR_PALETTE.length)]
}

function vehicleCruiseSpeed(v: LandsideVehicle): number {
  const spec = VEHICLE_SPECS[v.kind]
  const u = hash01(`${v.id}:cruise`)
  return spec.cruiseMin + u * (spec.cruiseMax - spec.cruiseMin)
}

function shouldStopAtCurb(v: LandsideVehicle, stop: LandsideCurbStop): boolean {
  if (!stop.accepts.includes(v.kind)) return false
  if (v.kind === 'BUS_TFL' || v.kind === 'COACH' || v.kind === 'TAXI_BLACK_CAB') return true
  return hash01(`${v.id}:${stop.id}`) < 0.72
}

function isPersonInCrosswalk(p: LandsidePerson, cw: LandsideCrosswalkSpec): boolean {
  if (p.state !== 'CROSSING') return false
  const dx = Math.abs(p.x - cw.x)
  const dy = Math.abs(p.y - cw.y)
  if (cw.walkNorthSouth) {
    return dy <= cw.halfSpan + 1.5 && dx <= cw.halfWidth + 1.5
  }
  return dx <= cw.halfSpan + 1.5 && dy <= cw.halfWidth + 1.5
}

function makeVehicle(
  id: string,
  kind: LandsideVehicleKind,
  lane: LaneArc,
  dist: number,
  rng: () => number,
  initialState: LandsideVehicle['state'] = 'APPROACHING',
  initialSpeed?: number,
  dwellUntil = 0
): LandsideVehicle {
  const spec = VEHICLE_SPECS[kind]
  const d = wrapDist(lane, dist)
  const pos = sampleLane(lane, d)
  const { color, accent } = paintColors(kind, rng)
  const cruise = spec.cruiseMin + hash01(`${id}:cruise`) * (spec.cruiseMax - spec.cruiseMin)
  const speed = initialSpeed !== undefined
    ? initialSpeed
    : initialState === 'STOPPED_CURB'
      ? 0
      : Math.min(cruise, curvatureSpeedLimit(lane, d, spec.latAccel, cruise))
  const [pMin, pMax] = spec.capacity
  const passengers = pMin + Math.floor(rng() * (pMax - pMin + 1))

  return {
    id,
    kind,
    laneId: lane.def.id,
    distance: d,
    x: pos.x,
    y: pos.y,
    heading: pos.heading,
    speed,
    accel: 0,
    length: spec.length,
    width: spec.width,
    color,
    accentColor: accent,
    state: initialState,
    passengers,
    dwellUntil,
    turnSignal: initialState === 'STOPPED_CURB' ? -1 : 0,
    braking: initialState === 'STOPPED_CURB',
  }
}

function makePerson(
  id: string,
  state: LandsidePersonState,
  x: number,
  y: number,
  targetX: number,
  targetY: number,
  zoneId: string,
  rng: () => number
): LandsidePerson {
  const heading = Math.atan2(targetX - x, targetY - y)
  const speed = state === 'WAITING_BUS' ? 0 : 1.2 + rng() * 0.45
  return {
    id,
    state,
    x,
    y,
    targetX,
    targetY,
    heading,
    speed,
    stridePhase: rng() * Math.PI * 2,
    hasLuggage: rng() < 0.72,
    coatColor: COAT_PALETTE[Math.floor(rng() * COAT_PALETTE.length)],
    bagColor: BAG_PALETTE[Math.floor(rng() * BAG_PALETTE.length)],
    zoneId,
  }
}

function randomMovingKind(rng: () => number, allowHeavy: boolean): LandsideVehicleKind {
  const r = rng()
  if (r < 0.36) return 'CAR_SEDAN'
  if (r < 0.62) return 'CAR_SUV'
  if (r < 0.80) return 'TAXI_BLACK_CAB'
  if (!allowHeavy) return 'CAR_SEDAN'
  if (r < 0.92) return 'BUS_TFL'
  return 'COACH'
}

// ---------- Initial Frame-1 World Population ----------

export function createInitialLandsideState(airportId?: string, seed = 'EGLL0001'): LandsideState | undefined {
  const pack = getAirport(airportId).landside?.map
  if (!pack) return undefined
  const compiled = compileMap(pack)
  const rng = makeRng(fnv1a(`${seed}:landside`))

  const vehicles: LandsideVehicle[] = []
  const people: LandsidePerson[] = []
  let vehSeq = 1
  let paxSeq = 1

  // 1. Place 24 parked cars in Short-Stay Car Parks (T4 P1, T5 P2, CTA P3)
  for (const spot of pack.parkingSpots) {
    const kind: LandsideVehicleKind = rng() < 0.58 ? 'CAR_SEDAN' : rng() < 0.9 ? 'CAR_SUV' : 'TAXI_BLACK_CAB'
    const spec = VEHICLE_SPECS[kind]
    const { color, accent } = paintColors(kind, rng)
    vehicles.push({
      id: `LPK-${vehSeq++}`,
      kind,
      laneId: spot.zoneId,
      distance: 0,
      x: spot.x,
      y: spot.y,
      heading: spot.heading,
      speed: 0,
      accel: 0,
      length: spec.length,
      width: spec.width,
      color,
      accentColor: accent,
      state: 'STOPPED_CURB',
      passengers: 0,
      dwellUntil: 0,
      turnSignal: 0,
      braking: false,
      parked: true,
    })
  }

  // 2. Place 32 moving vehicles across all 4 zones so frame 1 is immediately alive
  const inner = compiled.lanes.get('perim-inner-ccw')
  const outer = compiled.lanes.get('perim-outer-cw')
  const westRbt = compiled.lanes.get('west-roundabout')
  const eastRbt = compiled.lanes.get('east-roundabout')

  if (inner) {
    // Seed anchor vehicles directly near every forecourt/corridor on perim-inner-ccw
    const anchors: { pt: Point; kind: LandsideVehicleKind; state?: LandsideVehicle['state']; dwell?: number }[] = [
      { pt: { x: -350, y: -1456 }, kind: 'TAXI_BLACK_CAB', state: 'STOPPED_CURB', dwell: 5 },
      { pt: { x: -145, y: -1456 }, kind: 'CAR_SEDAN', state: 'STOPPED_CURB', dwell: 4 },
      { pt: { x: -38, y: -1456 }, kind: 'CAR_SUV' },
      { pt: { x: 85, y: -1456 }, kind: 'BUS_TFL', state: 'STOPPED_CURB', dwell: 7 },
      { pt: { x: 340, y: -1456 }, kind: 'COACH' },
      { pt: { x: -820, y: -1559 }, kind: 'CAR_SEDAN' },
      { pt: { x: 1180, y: -1559 }, kind: 'CAR_SUV' },
      { pt: { x: 1998, y: -38 }, kind: 'TAXI_BLACK_CAB', state: 'STOPPED_CURB', dwell: 5 },
      { pt: { x: 1998, y: 120 }, kind: 'BUS_TFL' },
      { pt: { x: 1380, y: 854 }, kind: 'COACH' },
      { pt: { x: 240, y: 854 }, kind: 'CAR_SEDAN' },
      { pt: { x: -480, y: 854 }, kind: 'BUS_TFL' },
      { pt: { x: -1420, y: 854 }, kind: 'CAR_SUV' },
      { pt: { x: -2006, y: 38 }, kind: 'CAR_SEDAN', state: 'STOPPED_CURB', dwell: 5 },
    ]
    for (const a of anchors) {
      const { dist } = nearestDistOnLane(inner, a.pt)
      vehicles.push(
        makeVehicle(`LV-${vehSeq++}`, a.kind, inner, dist, rng, a.state ?? 'APPROACHING', undefined, a.dwell ?? 0)
      )
    }
  }

  if (outer) {
    const anchors: { pt: Point; kind: LandsideVehicleKind }[] = [
      { pt: { x: -1650, y: 866 }, kind: 'CAR_SEDAN' },
      { pt: { x: -640, y: 866 }, kind: 'TAXI_BLACK_CAB' },
      { pt: { x: 180, y: 866 }, kind: 'BUS_TFL' },
      { pt: { x: 1080, y: 866 }, kind: 'CAR_SUV' },
      { pt: { x: 2101, y: 420 }, kind: 'COACH' },
      { pt: { x: 2128, y: -20 }, kind: 'CAR_SEDAN' },
      { pt: { x: 960, y: -1571 }, kind: 'CAR_SUV' },
      { pt: { x: 160, y: -1571 }, kind: 'BUS_TFL' },
      { pt: { x: -620, y: -1571 }, kind: 'TAXI_BLACK_CAB' },
      { pt: { x: -2146, y: -20 }, kind: 'CAR_SEDAN' },
    ]
    for (const a of anchors) {
      const { dist } = nearestDistOnLane(outer, a.pt)
      vehicles.push(makeVehicle(`LV-${vehSeq++}`, a.kind, outer, dist, rng))
    }
  }

  if (westRbt) {
    const kinds: LandsideVehicleKind[] = ['CAR_SEDAN', 'TAXI_BLACK_CAB', 'CAR_SUV', 'BUS_TFL']
    for (let i = 0; i < kinds.length; i++) {
      const dist = (i / kinds.length) * westRbt.totalLength
      vehicles.push(makeVehicle(`LV-${vehSeq++}`, kinds[i], westRbt, dist, rng))
    }
  }

  if (eastRbt) {
    const kinds: LandsideVehicleKind[] = ['CAR_SUV', 'COACH', 'CAR_SEDAN', 'TAXI_BLACK_CAB']
    for (let i = 0; i < kinds.length; i++) {
      const dist = (i / kinds.length) * eastRbt.totalLength
      vehicles.push(makeVehicle(`LV-${vehSeq++}`, kinds[i], eastRbt, dist, rng))
    }
  }

  // 3. Place 20 animated pedestrians walking along sidewalks, crosswalks, and bus bays
  for (let i = 0; i < pack.pedestrianWalks.length; i++) {
    const w = pack.pedestrianWalks[i]
    const isCross = w.zoneId.startsWith('XWALK-')
    const count = i < 9 ? 2 : 1
    for (let j = 0; j < count; j++) {
      const t = 0.2 + rng() * 0.6
      const forward = j % 2 === 0
      const start = forward ? w.from : w.to
      const end = forward ? w.to : w.from
      const x = start.x + (end.x - start.x) * t
      const y = start.y + (end.y - start.y) * t
      const state: LandsidePersonState = isCross
        ? 'CROSSING'
        : forward
          ? 'WALKING_TO_TERMINAL'
          : 'WALKING_TO_CURB'
      people.push(makePerson(`LP-${paxSeq++}`, state, x, y, end.x, end.y, w.zoneId, rng))
    }
  }

  // Add 2 passengers waiting at bus bays
  const busBays = pack.curbStops.filter(s => s.accepts.includes('BUS_TFL')).slice(0, 2)
  for (const bay of busBays) {
    people.push(
      makePerson(`LP-${paxSeq++}`, 'WAITING_BUS', bay.sidewalkX, bay.sidewalkY, bay.x, bay.y, bay.zoneId, rng)
    )
  }

  // 4. Populate Heathrow Rail Network trains & T5 ULTra driverless PODs
  const trains: LandsideTrain[] = []
  const seedTrain = (
    id: string,
    lineId: string,
    kind: LandsideTrain['kind'],
    frac: number,
    cars: number,
    carLength: number,
    width: number,
    color: string,
    accentColor: string,
    underground: boolean,
    reverse = false
  ) => {
    const rail = compiled.rails.get(lineId)
    if (!rail) return
    const dist = Math.max(0, Math.min(rail.arc.totalLength, frac * rail.arc.totalLength))
    const pose = sampleLane(rail.arc, dist)
    // Separate opposing directions onto parallel twin tracks (±2.2 m lateral offset -> 4.4 m separation) so trains never overlap.
    const trackLat = reverse ? 2.2 : -2.2
    const lx = -Math.cos(pose.heading)
    const ly = Math.sin(pose.heading)
    trains.push({
      id,
      lineId,
      kind,
      x: pose.x + lx * trackLat,
      y: pose.y + ly * trackLat,
      heading: reverse ? wrapAngle(pose.heading + Math.PI) : pose.heading,
      speed: rail.cruise * 0.8,
      distance: dist,
      cars,
      carLength,
      width,
      color,
      accentColor,
      underground,
      state: 'CRUISING',
      dwellUntil: 0,
      reverse,
    })
  }
  seedTrain('HEX-1', 'rail-hex', 'HEATHROW_EXPRESS', 0.22, 5, 20, 3.1, '#0f172a', '#38bdf8', true, false)
  seedTrain('HEX-2', 'rail-hex', 'HEATHROW_EXPRESS', 0.78, 5, 20, 3.1, '#0f172a', '#38bdf8', true, true)
  seedTrain('ELZ-1', 'rail-elizabeth', 'ELIZABETH_LINE', 0.35, 6, 19, 3.1, '#6950a1', '#f8fafc', true, false)
  seedTrain('ELZ-2', 'rail-elizabeth', 'ELIZABETH_LINE', 0.82, 6, 19, 3.1, '#6950a1', '#f8fafc', true, true)
  seedTrain('ELZ-T4-1', 'rail-elizabeth-t4', 'ELIZABETH_LINE', 0.48, 6, 19, 3.1, '#6950a1', '#f8fafc', true, false)
  seedTrain('PIC-1', 'rail-piccadilly', 'PICCADILLY_LINE', 0.16, 5, 16, 2.8, '#0019a8', '#dc2626', true, false)
  seedTrain('PIC-2', 'rail-piccadilly', 'PICCADILLY_LINE', 0.62, 5, 16, 2.8, '#0019a8', '#dc2626', true, true)
  seedTrain('POD-1', 'rail-pod-t5', 'ULTA_POD', 0.08, 1, 3.9, 1.6, '#f8fafc', '#0ea5e9', false, false)
  seedTrain('POD-2', 'rail-pod-t5', 'ULTA_POD', 0.38, 1, 3.9, 1.6, '#f8fafc', '#0ea5e9', false, false)
  seedTrain('POD-3', 'rail-pod-t5', 'ULTA_POD', 0.68, 1, 3.9, 1.6, '#f8fafc', '#0ea5e9', false, true)
  seedTrain('POD-4', 'rail-pod-t5', 'ULTA_POD', 0.92, 1, 3.9, 1.6, '#f8fafc', '#0ea5e9', false, true)

  return {
    vehicles,
    people,
    roads: pack.roads.map(r => ({ ...r, points: r.points.map(p => ({ ...p })) })),
    zones: pack.zones.map(z => ({ ...z })),
    buildings: pack.buildings.map(b => ({ ...b })),
    railLines: pack.railLines.map(rl => ({ ...rl, points: rl.points.map(p => ({ ...p })) })),
    trains,
    arrivedPeopleTotal: 0,
    departedPeopleTotal: 0,
  }
}

// ---------- Simulation Engine Factory ----------

export function createLandsideEngine(ctx: EngineContext): LandsideEngine {
  function spawnCurbPassengers(
    landside: LandsideState,
    stop: LandsideCurbStop,
    v: LandsideVehicle,
    time: number
  ) {
    if (landside.people.length >= MAX_PEOPLE) return
    const rng = makeRng(fnv1a(`${ctx.s.seed}:${v.id}:${stop.id}:${Math.floor(time)}`))
    const arrivingCount = Math.max(1, Math.min(4, v.passengers || 2))
    const departingCount = 1 + Math.floor(rng() * 3) // 1..3 boarding passengers

    const spaceLeft = Math.max(0, MAX_PEOPLE - landside.people.length)
    const nArr = Math.min(arrivingCount, spaceLeft)
    for (let i = 0; i < nArr; i++) {
      const jitterX = (rng() - 0.5) * 4.5
      const jitterY = (rng() - 0.5) * 2.5
      landside.people.push(
        makePerson(
          `LP-${fnv1a(`${v.id}:A:${i}:${Math.floor(time * 10)}`).toString(36).slice(0, 7)}`,
          'WALKING_TO_TERMINAL',
          stop.sidewalkX + jitterX,
          stop.sidewalkY + jitterY,
          stop.terminalDoorX + (rng() - 0.5) * 3,
          stop.terminalDoorY,
          stop.zoneId,
          rng
        )
      )
    }

    const nDep = Math.min(departingCount, Math.max(0, MAX_PEOPLE - landside.people.length))
    for (let i = 0; i < nDep; i++) {
      const jitterX = (rng() - 0.5) * 3.5
      const jitterY = (rng() - 0.5) * 2.0
      landside.people.push(
        makePerson(
          `LP-${fnv1a(`${v.id}:D:${i}:${Math.floor(time * 10)}`).toString(36).slice(0, 7)}`,
          'WALKING_TO_CURB',
          stop.terminalDoorX + jitterX,
          stop.terminalDoorY + jitterY,
          stop.sidewalkX + (rng() - 0.5) * 3,
          stop.sidewalkY,
          stop.zoneId,
          rng
        )
      )
    }
  }

  function tickVehicles(landside: LandsideState, compiled: CompiledLandsideMap, time: number) {
    // Group active moving vehicles by laneId for IDM car-following
    const byLane = new Map<string, LandsideVehicle[]>()
    for (const v of landside.vehicles) {
      if (v.parked) continue
      const list = byLane.get(v.laneId) ?? []
      list.push(v)
      byLane.set(v.laneId, list)
    }

    const occupiedCrosswalks = new Set<string>()
    for (const cwList of compiled.crosswalksByLane.values()) {
      for (const { cw } of cwList) {
        if (occupiedCrosswalks.has(cw.id)) continue
        for (const p of landside.people) {
          if (isPersonInCrosswalk(p, cw)) {
            occupiedCrosswalks.add(cw.id)
            break
          }
        }
      }
    }

    for (const [laneId, group] of byLane) {
      const lane = compiled.lanes.get(laneId)
      if (!lane || group.length === 0) continue

      // Sort by ascending arc distance so leader of group[i] is group[(i+1) % n]
      group.sort((a, b) => a.distance - b.distance)
      const n = group.length
      const stops = compiled.stopsByLane.get(laneId) ?? []
      const cws = compiled.crosswalksByLane.get(laneId) ?? []

      // Snapshot previous positions/speeds so updates inside the lane stay symmetric
      const snapDist = group.map(v => v.distance)
      const snapSpeed = group.map(v => v.speed)

      for (let i = 0; i < n; i++) {
        const v = group[i]
        const spec = VEHICLE_SPECS[v.kind]
        const cruise = vehicleCruiseSpeed(v)
        const vTargetCurve = curvatureSpeedLimit(lane, v.distance, spec.latAccel, cruise)

        // Currently dwelling at curb/bus bay
        if (v.state === 'STOPPED_CURB') {
          v.speed = 0
          v.accel = 0
          v.braking = true
          if (time >= v.dwellUntil) {
            v.state = 'DEPARTING'
            v.turnSignal = 1 // signal merging back out into lane
            v.braking = false
            v.passengers = Math.max(1, Math.min(3, Math.floor(hash01(`${v.id}:${Math.floor(time)}`) * 3) + 1))
          }
          continue
        }

        // Leader car-following distance & speed (modulo loop length)
        let bestGap = Infinity
        let leadSpeed = cruise
        if (n > 1) {
          const leaderIdx = (i + 1) % n
          const leader = group[leaderIdx]
          const centerDist = forwardDist(lane, snapDist[i], snapDist[leaderIdx])
          const gap = centerDist - leader.length * 0.5 - v.length * 0.5
          if (gap < bestGap) {
            bestGap = gap
            leadSpeed = snapSpeed[leaderIdx]
          }
        }

        // Check nearest eligible curb stop ahead (unless already departing from a stop)
        let targetStop: StopOnLane | null = null
        let stopDist = Infinity
        if (v.state !== 'DEPARTING') {
          for (const entry of stops) {
            if (!shouldStopAtCurb(v, entry.stop)) continue
            const dAhead = forwardDist(lane, v.distance, entry.dist)
            if (dAhead >= 0 && dAhead < 75 && dAhead < stopDist) {
              stopDist = dAhead
              targetStop = entry
            }
          }
        } else {
          // Remain in DEPARTING state until clear of all curb stops by 22m
          const nearAny = stops.some(entry => {
            const dBehind = forwardDist(lane, entry.dist, v.distance)
            return dBehind >= 0 && dBehind < 22
          })
          if (!nearAny) {
            v.state = 'APPROACHING'
            v.turnSignal = 0
          }
        }

        // Check occupied crosswalks upstream
        let cwStopDist = Infinity
        for (const entry of cws) {
          if (!occupiedCrosswalks.has(entry.cw.id)) continue
          const dAhead = forwardDist(lane, v.distance, entry.dist)
          // Stop line 4.5m upstream of crosswalk center (+ half vehicle length)
          const lineDist = dAhead - 4.5 - v.length * 0.5
          if (dAhead > 2 && dAhead < 38 && lineDist < cwStopDist) {
            cwStopDist = Math.max(0.1, lineDist)
          }
        }

        // Decide virtual obstacle (crosswalk or curb stop) vs leader vehicle for IDM
        let effGap = bestGap
        let effLeadSpeed = leadSpeed
        let reason: 'NONE' | 'CURB' | 'CROSSWALK' = 'NONE'

        if (cwStopDist < effGap) {
          effGap = cwStopDist
          effLeadSpeed = 0
          reason = 'CROSSWALK'
        }
        if (targetStop && stopDist < effGap + 2.5) {
          // Only brake hard when close enough to smoothly stop at v^2/(2*b)
          const stopBrakeDist = (v.speed * v.speed) / (2 * spec.comfyBrake * 0.85) + 10
          if (stopDist <= Math.max(18, stopBrakeDist)) {
            effGap = Math.max(0.25, stopDist)
            effLeadSpeed = 0
            reason = 'CURB'
          }
        }

        // IDM acceleration formula
        const speedRatio = v.speed / Math.max(1, vTargetCurve)
        const freeAccel = spec.maxAccel * (1 - Math.pow(Math.max(0, speedRatio), 4))
        let interaction = 0
        if (Number.isFinite(effGap)) {
          const dv = v.speed - effLeadSpeed
          const sStar =
            (reason === 'NONE' ? IDM_S0 : 0.6) +
            Math.max(0, v.speed * IDM_HEADWAY_T + (v.speed * dv) / (2 * Math.sqrt(spec.maxAccel * spec.comfyBrake)))
          const ratio = sStar / Math.max(effGap, 0.25)
          interaction = spec.maxAccel * ratio * ratio
        }
        let accel = Math.max(-MAX_BRAKE, Math.min(spec.maxAccel, freeAccel - interaction))

        // Clamp next speed >= 0
        let nextSpeed = v.speed + accel * DT
        if (nextSpeed < 0) {
          nextSpeed = 0
          accel = -v.speed / DT
        }
        if (nextSpeed > cruise + 0.5) {
          nextSpeed = cruise + 0.5
        }

        // Hard non-overlap guard against leader in same lane
        let stepDist = ((v.speed + nextSpeed) * 0.5) * DT
        if (n > 1) {
          const maxStep = Math.max(0, bestGap - 0.8)
          if (stepDist > maxStep) {
            stepDist = maxStep
            nextSpeed = Math.min(nextSpeed, maxStep / DT)
            if (nextSpeed < v.speed) accel = (nextSpeed - v.speed) / DT
          }
        }

        v.accel = accel
        v.speed = nextSpeed
        v.distance = wrapDist(lane, v.distance + stepDist)

        // State & turn-signal transitions
        if (reason === 'CROSSWALK' && cwStopDist < 24) {
          v.state = 'YIELDING_CROSSWALK'
          v.turnSignal = 0
        } else if (targetStop && stopDist <= 3.0 && v.speed < 0.55) {
          v.state = 'STOPPED_CURB'
          v.speed = 0
          v.accel = 0
          v.turnSignal = targetStop.stop.turnSignal
          const [dMin, dMax] = spec.dwellRange
          v.dwellUntil = time + dMin + hash01(`${v.id}:${Math.floor(time)}:dwell`) * (dMax - dMin)
          spawnCurbPassengers(landside, targetStop.stop, v, time)
        } else if (reason === 'CURB' && targetStop) {
          v.state = 'DECELERATING'
          v.turnSignal = targetStop.stop.turnSignal
        } else if (v.state === 'DEPARTING') {
          v.turnSignal = 1
        } else if (v.accel < -0.6) {
          v.state = 'DECELERATING'
          v.turnSignal = 0
        } else {
          v.state = 'APPROACHING'
          v.turnSignal = 0
        }

        v.braking = v.accel < -0.6 || (v.speed < 0.25 && v.state !== 'DEPARTING')

        const pose = sampleLane(lane, v.distance)
        v.x = pose.x
        v.y = pose.y
        v.heading = pose.heading
      }
    }
  }

  function tickPeople(landside: LandsideState, pack: LandsideMapPack) {
    const survivors: LandsidePerson[] = []
    for (const p of landside.people) {
      if (p.state === 'WAITING_BUS') {
        p.stridePhase += DT * 0.6
        survivors.push(p)
        continue
      }
      const dx = p.targetX - p.x
      const dy = p.targetY - p.y
      const dist = Math.hypot(dx, dy)
      if (dist <= 0.85) {
        if (p.state === 'WALKING_TO_TERMINAL') {
          landside.arrivedPeopleTotal += 1
          continue
        }
        if (p.state === 'WALKING_TO_CURB') {
          landside.departedPeopleTotal += 1
          continue
        }
        // Crossing pedestrians shuttle smoothly back across after pausing briefly
        const walk = pack.pedestrianWalks.find(w => w.zoneId === p.zoneId)
        if (walk) {
          const toEnd = Math.hypot(p.x - walk.from.x, p.y - walk.from.y) < Math.hypot(p.x - walk.to.x, p.y - walk.to.y)
          const dest = toEnd ? walk.to : walk.from
          p.targetX = dest.x
          p.targetY = dest.y
          p.heading = Math.atan2(dest.x - p.x, dest.y - p.y)
        }
        survivors.push(p)
        continue
      }
      const step = Math.min(dist, p.speed * DT)
      const inv = 1 / dist
      p.x += dx * inv * step
      p.y += dy * inv * step
      p.heading = Math.atan2(dx, dy)
      p.stridePhase = (p.stridePhase + p.speed * DT * 4.8) % (Math.PI * 2)
      survivors.push(p)
    }

    // Keep baseline pedestrian life active across sidewalks/crosswalks when people finish walking
    const minPeople = 16
    if (survivors.length < minPeople && pack.pedestrianWalks.length > 0) {
      const rng = makeRng(fnv1a(`${ctx.s.seed}:respawn:${ctx.s.ticks}`))
      const w = pack.pedestrianWalks[Math.floor(rng() * pack.pedestrianWalks.length)]
      const isCross = w.zoneId.startsWith('XWALK-')
      const forward = rng() < 0.5
      const from = forward ? w.from : w.to
      const to = forward ? w.to : w.from
      survivors.push(
        makePerson(
          `LP-${ctx.s.ticks}-${survivors.length}`,
          isCross ? 'CROSSING' : forward ? 'WALKING_TO_TERMINAL' : 'WALKING_TO_CURB',
          from.x,
          from.y,
          to.x,
          to.y,
          w.zoneId,
          rng
        )
      )
    }

    landside.people = survivors
  }

  function scaleTrafficToAircraft(landside: LandsideState, compiled: CompiledLandsideMap) {
    if (ctx.s.ticks % 60 !== 0) return
    const targetMoving = Math.max(28, Math.min(42, 28 + Math.round(ctx.s.aircraft.length * 0.45)))
    let movingCount = 0
    for (const v of landside.vehicles) if (!v.parked) movingCount++
    if (movingCount >= targetMoving) return

    const laneId = ctx.s.ticks % 120 === 0 ? 'perim-inner-ccw' : 'perim-outer-cw'
    const lane = compiled.lanes.get(laneId)
    if (!lane) return

    const rng = makeRng(fnv1a(`${ctx.s.seed}:spawn:${ctx.s.ticks}`))
    const candidateDist = rng() * lane.totalLength
    const sameLane = landside.vehicles.filter(v => !v.parked && v.laneId === laneId)
    const clear = sameLane.every(v => {
      const f = forwardDist(lane, candidateDist, v.distance)
      const b = forwardDist(lane, v.distance, candidateDist)
      return f > 36 && b > 36
    })
    if (!clear) return

    const kind = randomMovingKind(rng, lane.def.allowHeavy)
    landside.vehicles.push(makeVehicle(`LV-${ctx.s.ticks}-${movingCount}`, kind, lane, candidateDist, rng))
  }

  function tickTrains(landside: LandsideState, compiled: CompiledLandsideMap, time: number) {
    const trains = landside.trains
    if (!trains || trains.length === 0) return

    for (const tr of trains) {
      const rail = compiled.rails.get(tr.lineId)
      if (!rail) continue
      const dir = tr.reverse ? -1 : 1
      const L = rail.arc.totalLength

      if (tr.state === 'STOPPED_STATION') {
        tr.speed = 0
        if (time >= tr.dwellUntil) {
          tr.state = 'ACCELERATING'
          // Slightly nudge off the platform so the train doesn't immediately re-trigger the same stop
          tr.distance = Math.max(0, Math.min(L, tr.distance + dir * 2.5))
        }
        continue
      }

      // Find next station ahead along travel direction
      let nextStop: CompiledRailStop | null = null
      let bestDist = Infinity
      for (const st of rail.stops) {
        const dAhead = dir > 0 ? st.dist - tr.distance : tr.distance - st.dist
        if (dAhead >= 0 && dAhead < bestDist) {
          bestDist = dAhead
          nextStop = st
        }
      }

      // Check end-of-line distance for smooth shuttle turnaround
      const endDist = dir > 0 ? L - tr.distance : tr.distance
      const stopBrakeDist = (tr.speed * tr.speed) / (2 * rail.brake) + 12

      // Maintain safe spacing behind any same-direction train on the same track (opposing uses twin track).
      let headwayGap = Infinity
      for (const other of trains) {
        if (other === tr || other.lineId !== tr.lineId || !!other.reverse !== !!tr.reverse) continue
        const ahead = dir > 0 ? other.distance - tr.distance : tr.distance - other.distance
        if (ahead > 0) {
          const gap = ahead - (other.cars * other.carLength + tr.cars * tr.carLength) * 0.5 - 24
          if (gap < headwayGap) headwayGap = gap
        }
      }

      let targetSpeed = rail.cruise
      let targetState: LandsideTrain['state'] = tr.speed < rail.cruise - 0.5 ? 'ACCELERATING' : 'CRUISING'

      if (nextStop && bestDist <= stopBrakeDist) {
        targetSpeed = Math.sqrt(Math.max(0, 2 * rail.brake * Math.max(0, bestDist)))
        targetState = 'DECELERATING'
      }
      if (endDist <= stopBrakeDist) {
        const endCap = Math.sqrt(Math.max(0, 2 * rail.brake * Math.max(0, endDist)))
        if (endCap < targetSpeed) {
          targetSpeed = endCap
          targetState = 'DECELERATING'
        }
      }
      if (headwayGap < 60) {
        const gapCap = Math.max(0, headwayGap * 0.35)
        if (gapCap < targetSpeed) {
          targetSpeed = gapCap
          targetState = 'DECELERATING'
        }
      }

      if (tr.speed < targetSpeed) {
        tr.speed = Math.min(targetSpeed, tr.speed + rail.accel * DT)
      } else {
        tr.speed = Math.max(targetSpeed, tr.speed - rail.brake * DT)
      }

      const move = tr.speed * DT * dir
      tr.distance = Math.max(0, Math.min(L, tr.distance + move))
      tr.state = targetState

      // Stop at station platform
      if (nextStop && bestDist <= 2.8 && tr.speed <= 1.2) {
        tr.distance = nextStop.dist
        tr.speed = 0
        tr.state = 'STOPPED_STATION'
        const u = hash01(`${tr.id}:${nextStop.stop.stationId}:${Math.floor(time / 10)}`)
        tr.dwellUntil = time + nextStop.stop.dwellMin + u * (nextStop.stop.dwellMax - nextStop.stop.dwellMin)
        // Reverse cleanly if this station is the terminal end of the line
        if (tr.distance <= 3) tr.reverse = false
        else if (tr.distance >= L - 3) tr.reverse = true
      } else if ((dir > 0 && tr.distance >= L - 0.5) || (dir < 0 && tr.distance <= 0.5)) {
        tr.distance = dir > 0 ? L : 0
        tr.speed = 0
        tr.state = 'STOPPED_STATION'
        tr.reverse = !tr.reverse
        const isPod = tr.kind === 'ULTA_POD'
        tr.dwellUntil = time + (isPod ? 8 : 16) + hash01(`${tr.id}:end:${Math.floor(time)}`) * (isPod ? 4 : 8)
      }

      const pose = sampleLane(rail.arc, tr.distance)
      const trackLat = tr.reverse ? 2.2 : -2.2
      tr.x = pose.x - Math.cos(pose.heading) * trackLat
      tr.y = pose.y + Math.sin(pose.heading) * trackLat
      tr.heading = tr.reverse ? wrapAngle(pose.heading + Math.PI) : pose.heading
    }
  }

  return {
    tick() {
      const landside = ctx.s.landside
      const pack = ctx.airport.landside?.map
      if (!landside || !pack) return
      const compiled = compileMap(pack)
      tickVehicles(landside, compiled, ctx.s.time)
      tickPeople(landside, pack)
      tickTrains(landside, compiled, ctx.s.time)
      scaleTrafficToAircraft(landside, compiled)
    },
  }
}
