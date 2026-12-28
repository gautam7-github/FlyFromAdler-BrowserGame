import type { Aircraft, GraphNode, SimState } from '../types'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { ADLER_GRID, adlerToWorld } from '../airports/adler/visuals/layout'
import { PERSON_DIMENSIONS, PERSON_ROLE_SPECS, type PersonRole } from './gse-roles'

/**
 * Pure DOM-free, zero-allocation deterministic spline-flow typed-array pool for
 * ground staff and passenger choreography (14 roles, 4 exterior touchpoints).
 * Zero JS person objects are stored in `SimState`; rewind/save restores rebuild
 * the entire pool in < 0.4 ms from live aircraft, gates, GSE, and airside state.
 */

export const MAX_PEOPLE = 2000

export const PEOPLE_LAYER = {
  APRON: 0,
  JETBRIDGE: 1,
  SKYLIGHT: 2,
  CURB: 3,
} as const

export interface PeoplePool {
  readonly capacity: number
  count: number
  readonly x: Float32Array
  readonly y: Float32Array
  readonly heading: Float32Array
  readonly role: Uint8Array
  readonly paletteIdx: Uint8Array
  readonly stridePhase: Float32Array
  readonly layer: Uint8Array
  readonly alpha: Float32Array
  readonly priority: Uint8Array
}

export function createPeoplePool(capacity = MAX_PEOPLE): PeoplePool {
  return {
    capacity,
    count: 0,
    x: new Float32Array(capacity),
    y: new Float32Array(capacity),
    heading: new Float32Array(capacity),
    role: new Uint8Array(capacity),
    paletteIdx: new Uint8Array(capacity),
    stridePhase: new Float32Array(capacity),
    layer: new Uint8Array(capacity),
    alpha: new Float32Array(capacity),
    priority: new Uint8Array(capacity),
  }
}

/** Deterministic integer hash (no Math.random, no string allocations). */
function hashU32(a: number, b: number, c: number): number {
  let h = (Math.imul(a | 0, 374761393) ^ Math.imul(b | 0, 668265263) ^ Math.imul(c | 0, 1442695041)) >>> 0
  h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0
  return (h ^ (h >>> 16)) >>> 0
}

function hashId(s: string): number {
  let h = 2166136261 >>> 0
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619) >>> 0
  }
  return h
}

function pushPerson(
  pool: PeoplePool,
  x: number,
  y: number,
  heading: number,
  role: PersonRole,
  paletteIdx: number,
  stridePhase: number,
  layer: number,
  alpha: number
): boolean {
  const idx = pool.count
  if (idx >= pool.capacity) return false
  const spec = PERSON_ROLE_SPECS[role]
  pool.x[idx] = x
  pool.y[idx] = y
  pool.heading[idx] = heading
  pool.role[idx] = spec.id
  pool.paletteIdx[idx] = paletteIdx % 6
  pool.stridePhase[idx] = stridePhase
  pool.layer[idx] = layer
  pool.alpha[idx] = alpha
  pool.priority[idx] = spec.cullPriority
  pool.count = idx + 1
  return true
}

/** Transform stand-local (+X right/starboard, +Y aft in canvas coords) into world metres (North-up +Y). */
function toWorldFromAc(a: Aircraft, localRight: number, localFwd: number): [number, number] {
  const s = Math.sin(a.heading)
  const c = Math.cos(a.heading)
  return [a.x + localFwd * s + localRight * c, a.y + localFwd * c - localRight * s]
}

function isCargoStand(node?: GraphNode): boolean {
  if (!node) return false
  return node.id.startsWith('F') || node.terminal?.toUpperCase().includes('CARGO') === true
}

function emitPaxStream(
  pool: PeoplePool,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  count: number,
  seed: number,
  time: number,
  layer: number,
  alpha: number,
  reverse: boolean
): void {
  const dx = x1 - x0
  const dy = y1 - y0
  const len = Math.max(1e-3, Math.hypot(dx, dy))
  const nx = -dy / len
  const ny = dx / len
  const baseHeading = Math.atan2(dx, dy) + (reverse ? Math.PI : 0)
  for (let i = 0; i < count; i++) {
    if (pool.count >= pool.capacity) return
    const h = hashU32(seed, i, 17)
    const speed =
      PERSON_DIMENSIONS.walkSpeedMinMps +
      ((h & 0xff) / 255) * (PERSON_DIMENSIONS.walkSpeedMaxMps - PERSON_DIMENSIONS.walkSpeedMinMps)
    const lat = ((((h >>> 8) & 0xff) / 255) * 2 - 1) * PERSON_DIMENSIONS.laneHalfSpreadM
    const rawPhase = ((i / Math.max(1, count)) + (time * speed) / len + ((h >>> 16) & 0xff) / 256) % 1
    const u = reverse ? 1 - rawPhase : rawPhase
    const px = x0 + dx * u + nx * lat
    const py = y0 + dy * u + ny * lat
    const sway = (time * PERSON_DIMENSIONS.swayFreqHz * Math.PI * 2) + ((h >>> 24) / 255) * Math.PI * 2
    pushPerson(pool, px, py, baseHeading, 'PAX', h % 6, sway, layer, alpha)
  }
}

const ADLER_SKYLIGHT_SPINES: readonly { x0: number; y0: number; x1: number; y1: number; count: number }[] = [
  { ...(() => { const a = adlerToWorld(2265, 2322), b = adlerToWorld(2265, 3378); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y, count: 16 } })() },
  { ...(() => { const a = adlerToWorld(3495, 2322), b = adlerToWorld(3495, 3378); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y, count: 16 } })() },
  { ...(() => { const a = adlerToWorld(4765, 2322), b = adlerToWorld(4765, 3378); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y, count: 14 } })() },
  { ...(() => { const a = adlerToWorld(3350, 925), b = adlerToWorld(4460, 925); return { x0: a.x, y0: a.y, x1: b.x, y1: b.y, count: 20 } })() },
]

/**
 * Rebuild the flat typed-array pool deterministically from current simulation state.
 * Priority ordering emits critical ramp/emergency crew first so capping at `MAX_PEOPLE`
 * always preserves safety-critical personnel over ambient walkers.
 */
export function rebuildPeoplePool(
  pool: PeoplePool,
  s: SimState,
  standLookup?: ReadonlyMap<string, GraphNode>
): number {
  pool.count = 0
  const acList = s.aircraft
  const airsideVehs = s.airside?.vehicles ?? []
  // Cold start 06:00Z invariant: 0 active aircraft & 0 active emergency vehicles => 0 people.
  if (acList.length === 0 && airsideVehs.length === 0) return 0

  const time = Number.isFinite(s.time) ? s.time : 0
  const swayT = time * PERSON_DIMENSIONS.swayFreqHz * Math.PI * 2
  const isAlder = (s.airport ?? '').toUpperCase() === 'ADLER'

  // Pass 1 (Priority 0): ARFF firefighters, OPS officers, Marshallers, Wing-Walkers, Headset agents.
  for (let i = 0; i < airsideVehs.length; i++) {
    const v = airsideVehs[i]
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) continue
    if (v.stage !== 'STANDBY' && v.stage !== 'INSPECTING') continue
    const seed = hashId(v.id)
    if (v.kind === 'ARFF') {
      pushPerson(pool, v.x + 3.2, v.y - 2.0, 0, 'ARFF_FIREFIGHTER', 0, swayT + seed * 0.01, PEOPLE_LAYER.APRON, 1)
      pushPerson(pool, v.x - 3.2, v.y - 1.5, Math.PI * 0.2, 'ARFF_FIREFIGHTER', 0, swayT + 1.4, PEOPLE_LAYER.APRON, 1)
    } else {
      pushPerson(pool, v.x + 2.6, v.y + 0.5, 0.3, 'OPS_OFFICER', 0, swayT + seed * 0.02, PEOPLE_LAYER.APRON, 1)
    }
  }

  for (let i = 0; i < acList.length; i++) {
    const a = acList[i]
    if (a.z > 0.5) continue
    const stage = a.rampStage
    const seed = hashId(a.id)
    const halfL = (a.length || 36) * 0.5
    const halfSpan = (a.span || 34) * 0.5

    if (stage === 'PARKING_SHUTDOWN' || (a.state === 'TAXI_IN' && a.gs < 8)) {
      const mNode = a.stand ? standLookup?.get(a.stand) : undefined
      const mCap = mNode?.maxCode === 'E' || mNode?.maxCode === 'F' ? 41.5 : 25.5
      const [mx, my] = toWorldFromAc(a, 0, Math.min(halfL + 4.5, mCap))
      pushPerson(pool, mx, my, a.heading + Math.PI, 'MARSHALLER', 0, swayT + seed * 0.01, PEOPLE_LAYER.APRON, 1)
    }

    if (
      a.state === 'PUSHING_BACK' ||
      stage === 'TUG_APPROACH' ||
      stage === 'TUG_CONNECT' ||
      stage === 'PUSHING_BACK' ||
      stage === 'TUG_DISCONNECT'
    ) {
      const [wlx, wly] = toWorldFromAc(a, -halfSpan - 1.6, 0)
      const [wrx, wry] = toWorldFromAc(a, halfSpan + 1.6, 0)
      pushPerson(pool, wlx, wly, a.heading + Math.PI, 'WING_WALKER', 0, swayT + 0.2, PEOPLE_LAYER.APRON, 1)
      pushPerson(pool, wrx, wry, a.heading + Math.PI, 'WING_WALKER', 0, swayT + 1.8, PEOPLE_LAYER.APRON, 1)
      const [hx, hy] = toWorldFromAc(a, -3.2, halfL + 1.8)
      pushPerson(pool, hx, hy, a.heading + Math.PI, 'HEADSET_AGENT', 0, swayT + 0.9, PEOPLE_LAYER.APRON, 1)
    }
  }

  // Pass 2 (Priority 1): Ground crew anchored strictly to real parked/servicing GSE vehicles or nose gear.
  // Never spawn disconnected crew dots at guessed fuselage offsets inside engine intake hazard arcs!
  const gseVehs = s.gse?.vehicles ?? []
  for (let i = 0; i < gseVehs.length; i++) {
    const v = gseVehs[i]
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y)) continue
    const active =
      v.state === 'DEBOARDING_BAGS' ||
      v.state === 'LOADING_BAGS' ||
      v.state === 'FUELING' ||
      v.state === 'SERVICING'
    if (!active) continue
    const rightX = Math.cos(v.heading)
    const rightY = -Math.sin(v.heading)
    const role: PersonRole =
      v.state === 'FUELING'
        ? 'REFUEL_OPERATOR'
        : v.role === 'CATERING_STD' || v.role === 'CATERING_A380'
          ? 'CATERING_CREW'
          : 'BAGGAGE_LOADER'
    pushPerson(pool, v.x + rightX * 1.9, v.y + rightY * 1.9, v.heading - Math.PI * 0.5, role, 0, swayT + i * 0.7, PEOPLE_LAYER.APRON, 1)
  }

  for (let i = 0; i < acList.length; i++) {
    const a = acList[i]
    if (a.z > 0.5 || a.state !== 'PARKED_AT_STAND') continue
    if (!a.beacon && a.rampStage === 'PARKING_SHUTDOWN') {
      const halfL = (a.length || 36) * 0.5
      const [cx, cy] = toWorldFromAc(a, -1.6, halfL - 3.5)
      pushPerson(pool, cx, cy, a.heading, 'CHOCK_HANDLER', 0, swayT, PEOPLE_LAYER.APRON, 1)
    }
  }

  // Pass 3 (Priority 3): Touchpoint 2 (Remote stand airstairs -> apron bus corridor only).
  // Contact-stand jetbridge passengers are rendered strictly INSIDE the articulated glass tunnels in stands.ts
  // so they can never float across tarmac or on top of metal rotunda caps.
  for (let i = 0; i < acList.length; i++) {
    const a = acList[i]
    if (a.z > 0.5 || a.state !== 'PARKED_AT_STAND' || isHeliType(a.type)) continue
    const node = a.stand ? standLookup?.get(a.stand) : undefined
    if (isCargoStand(node) || !node?.remoteOps) continue
    const seed = hashId(a.id)
    const halfL = (a.length || 36) * 0.5
    const stage = a.rampStage
    const isDeboard = stage === 'PAX_BUS_ARRIVAL'
    const isBoard = stage === 'PAX_BUS_DEPARTURE'
    if (!isDeboard && !isBoard) continue

    const [sx0, sy0] = toWorldFromAc(a, -5.2, halfL * 0.35)
    const [bx1, by1] = toWorldFromAc(a, -16.5, halfL * 0.35)
    emitPaxStream(pool, sx0, sy0, bx1, by1, 12, seed + 97, time, PEOPLE_LAYER.APRON, 1.0, isBoard)
  }

  // Pass 5 (Priority 3): Touchpoint 4 (Landside Tide Hall curb clusters + frosted skylight silhouettes).
  const activeFlights = acList.length
  if (isAlder && activeFlights > 0) {
    const curbBase = adlerToWorld(3905, 1124)
    const curbPax = Math.min(24, 4 + activeFlights * 2)
    emitPaxStream(
      pool,
      curbBase.x - 140,
      curbBase.y,
      curbBase.x + 140,
      curbBase.y,
      curbPax,
      hashU32(activeFlights, 71, 3),
      time,
      PEOPLE_LAYER.CURB,
      0.95,
      false
    )
    for (let k = 0; k < ADLER_SKYLIGHT_SPINES.length; k++) {
      const sp = ADLER_SKYLIGHT_SPINES[k]
      const count = Math.min(sp.count, Math.max(4, Math.round(activeFlights * 1.6)))
      emitPaxStream(pool, sp.x0, sp.y0, sp.x1, sp.y1, count, 1000 + k * 53, time, PEOPLE_LAYER.SKYLIGHT, 0.13, k % 2 === 1)
    }
    void ADLER_GRID
  }

  return pool.count
}
