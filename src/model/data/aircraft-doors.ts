/**
 * Commercial aircraft passenger boarding door and ground-service point coordinates
 * in local airframe space, derived from typical airport-planning proportions.
 *
 * Pure, DOM-free, deterministic module shared by GateEngine, GSEEngine (`src/model/`)
 * and Canvas renderers (`src/view/canvas/aircraft-models.ts`, `stands.ts`).
 *
 * Local aircraft render frame:
 *   - Centered at (0, 0)
 *   - Nose tip at y = -lengthM * 0.5
 *   - Tail tip at y = +lengthM * 0.5
 *   - Port fuselage skin at x = -lengthM * fuselageWFrac * 0.5
 *   - Starboard fuselage skin at x = +lengthM * fuselageWFrac * 0.5
 */

export type BoardingDoorId = 'L1' | 'L2'

export interface AircraftDoorSpec {
  /** Fuselage width fraction matching aircraft-models.ts AIRFRAMES[type].fuselageW */
  readonly fuselageWFrac: number
  /** Primary forward (or aft-boarding turboprop) passenger boarding door distance aft of nose tip (m). */
  readonly l1FromNoseM: number
  /** Secondary left boarding door distance aft of nose tip (m), if equipped & clear of wing root. */
  readonly l2FromNoseM?: number
  /** True when the aircraft routinely uses dual jetbridges (L1 + L2) at dual-bridge stands. */
  readonly dualBridgeCapable: boolean
  /** Overrides primary door label when boarding door is aft of the wing. */
  readonly primaryDoorLabel?: BoardingDoorId
}

export interface LocalDoorCoord {
  readonly id: BoardingDoorId
  /** Port fuselage skin X coordinate in aircraft local frame (negative). */
  readonly x: number
  /** Door sill centerline Y coordinate in aircraft local frame (nose is -lengthM/2). */
  readonly y: number
  /** Distance aft from nose tip in metres. */
  readonly fromNoseM: number
}

export const AIRCRAFT_DOORS: Record<string, AircraftDoorSpec> = {
  // Super & Quad Widebodies (always dual-bridge capable at dual stands)
  A388: { fuselageWFrac: 0.115, l1FromNoseM: 7.8, l2FromNoseM: 24.5, dualBridgeCapable: true },
  B744: { fuselageWFrac: 0.095, l1FromNoseM: 10.7, l2FromNoseM: 24.0, dualBridgeCapable: true },
  B748: { fuselageWFrac: 0.09, l1FromNoseM: 10.9, l2FromNoseM: 25.8, dualBridgeCapable: true },
  A346: { fuselageWFrac: 0.078, l1FromNoseM: 6.4, l2FromNoseM: 23.8, dualBridgeCapable: true },

  // Twin-Aisle Widebodies (dual jetbridge L1 + L2 standard at large-hub terminals)
  B77W: { fuselageWFrac: 0.088, l1FromNoseM: 6.9, l2FromNoseM: 23.5, dualBridgeCapable: true },
  B772: { fuselageWFrac: 0.098, l1FromNoseM: 6.7, l2FromNoseM: 21.6, dualBridgeCapable: true },
  B78X: { fuselageWFrac: 0.086, l1FromNoseM: 5.9, l2FromNoseM: 22.8, dualBridgeCapable: true },
  B789: { fuselageWFrac: 0.092, l1FromNoseM: 5.8, l2FromNoseM: 21.4, dualBridgeCapable: true },
  B788: { fuselageWFrac: 0.1, l1FromNoseM: 5.6, l2FromNoseM: 19.6, dualBridgeCapable: true },
  A35K: { fuselageWFrac: 0.084, l1FromNoseM: 6.2, l2FromNoseM: 23.8, dualBridgeCapable: true },
  A359: { fuselageWFrac: 0.09, l1FromNoseM: 6.0, l2FromNoseM: 22.4, dualBridgeCapable: true },
  A339: { fuselageWFrac: 0.09, l1FromNoseM: 6.0, l2FromNoseM: 21.6, dualBridgeCapable: true },
  A333: { fuselageWFrac: 0.09, l1FromNoseM: 6.0, l2FromNoseM: 21.6, dualBridgeCapable: true },
  B763: { fuselageWFrac: 0.092, l1FromNoseM: 5.8, l2FromNoseM: 19.0, dualBridgeCapable: true },

  // Stretched Narrowbodies with forward L2 ahead of wing (dual-bridge capable at MARS stands)
  B752: { fuselageWFrac: 0.082, l1FromNoseM: 5.3, l2FromNoseM: 15.8, dualBridgeCapable: true },
  A321: { fuselageWFrac: 0.09, l1FromNoseM: 5.8, l2FromNoseM: 15.2, dualBridgeCapable: true },
  A21N: { fuselageWFrac: 0.09, l1FromNoseM: 5.8, l2FromNoseM: 15.2, dualBridgeCapable: true },

  // Single-Bridge Narrowbodies
  A320: { fuselageWFrac: 0.105, l1FromNoseM: 5.7, dualBridgeCapable: false },
  A20N: { fuselageWFrac: 0.105, l1FromNoseM: 5.7, dualBridgeCapable: false },
  A319: { fuselageWFrac: 0.114, l1FromNoseM: 5.6, dualBridgeCapable: false },
  B738: { fuselageWFrac: 0.098, l1FromNoseM: 4.8, dualBridgeCapable: false },
  B38M: { fuselageWFrac: 0.098, l1FromNoseM: 4.8, dualBridgeCapable: false },
  B739: { fuselageWFrac: 0.092, l1FromNoseM: 4.9, dualBridgeCapable: false },

  // Regional Jets, Turboprops & Business Jets
  E190: { fuselageWFrac: 0.088, l1FromNoseM: 4.7, dualBridgeCapable: false },
  E75L: { fuselageWFrac: 0.096, l1FromNoseM: 4.5, dualBridgeCapable: false },
  CRJ9: { fuselageWFrac: 0.078, l1FromNoseM: 4.6, dualBridgeCapable: false },
  DH8D: { fuselageWFrac: 0.086, l1FromNoseM: 4.3, dualBridgeCapable: false },
  // Aft-boarding regional turboprop boards behind the wing and propeller arcs.
  AT76: { fuselageWFrac: 0.096, l1FromNoseM: 20.5, dualBridgeCapable: false, primaryDoorLabel: 'L2' },
  C56X: { fuselageWFrac: 0.108, l1FromNoseM: 3.4, dualBridgeCapable: false },
  C510: { fuselageWFrac: 0.115, l1FromNoseM: 3.0, dualBridgeCapable: false },
  C172: { fuselageWFrac: 0.132, l1FromNoseM: 2.5, dualBridgeCapable: false },
  // Civil & charter rotorcraft (side cabin door, never uses jetbridge)
  H135: { fuselageWFrac: 0.19, l1FromNoseM: 3.1, dualBridgeCapable: false },
  AW139: { fuselageWFrac: 0.18, l1FromNoseM: 3.8, dualBridgeCapable: false },
  S92: { fuselageWFrac: 0.175, l1FromNoseM: 4.4, dualBridgeCapable: false },
}

const DEFAULT_DOOR_SPEC: AircraftDoorSpec = {
  fuselageWFrac: 0.095,
  l1FromNoseM: 5.6,
  dualBridgeCapable: false,
}

export function getAircraftDoorSpec(type: string): AircraftDoorSpec {
  return AIRCRAFT_DOORS[type] ?? DEFAULT_DOOR_SPEC
}

/** True when the aircraft model supports dual-jetbridge boarding (L1 + L2) on dual-bridge stands. */
export function isDualBridgeType(type: string | undefined): boolean {
  if (!type) return false
  return getAircraftDoorSpec(type).dualBridgeCapable
}

export type ServicePointId =
  | 'L1'
  | 'L2'
  | 'R1'
  | 'R2'
  | 'FWD_CARGO'
  | 'AFT_CARGO'
  | 'BULK_CARGO'
  | 'FUEL'
  | 'WATER'
  | 'LAV'
  | 'GPU'
  | 'PCA'
  | 'ASU'
  | 'NOSE_GEAR'
  | 'TAIL_STAND'

export interface AircraftServicePoint {
  readonly id: ServicePointId
  readonly side: 'PORT' | 'STARBOARD' | 'UNDERWING' | 'NOSE' | 'TAIL'
  readonly x: number
  readonly y: number
  readonly stagingX: number
  readonly stagingY: number
}

export interface AircraftHazardArc {
  readonly kind: 'ENGINE_INTAKE' | 'JET_BLAST' | 'PROP_ARC' | 'ROTOR_ARC' | 'TAIL_ROTOR'
  readonly x: number
  readonly y: number
  readonly radiusM: number
}

export interface AircraftServicePoints {
  readonly isHeli: boolean
  readonly isTurboprop: boolean
  readonly tailStandRequired: boolean
  readonly points: readonly AircraftServicePoint[]
  readonly hazards: readonly AircraftHazardArc[]
}

const HELI_DOOR_TYPES = new Set(['H135', 'AW139', 'S92'])
const PROP_DOOR_TYPES = new Set(['AT76', 'DH8D'])
const TAIL_STAND_DOOR_TYPES = new Set(['A321', 'A21N', 'B739'])

/**
 * Returns deterministic port, starboard, under-wing, nose, tail, and hazard-arc coordinates
 * in the aircraft local frame (centered at 0,0; nose pointing -y; starboard +x; port -x).
 * Shared by GSE staging logic and read-only canvas rendering so both stay on identical sides.
 */
export function getAircraftServicePointsLocal(
  type: string,
  lengthM: number,
  spanM: number,
): AircraftServicePoints {
  const key = type.toUpperCase()
  const spec = getAircraftDoorSpec(key)
  const halfLen = lengthM * 0.5
  const fuseHalfW = lengthM * spec.fuselageWFrac * 0.5
  const isHeli = HELI_DOOR_TYPES.has(key)
  const isTurboprop = PROP_DOOR_TYPES.has(key)
  const tailStandRequired = TAIL_STAND_DOOR_TYPES.has(key)
  const points: AircraftServicePoint[] = []
  const hazards: AircraftHazardArc[] = []

  // Port boarding doors
  const primaryId = spec.primaryDoorLabel ?? 'L1'
  const l1y = -halfLen + spec.l1FromNoseM
  points.push({ id: primaryId, side: 'PORT', x: -fuseHalfW, y: l1y, stagingX: -fuseHalfW - 6, stagingY: l1y })
  if (spec.l2FromNoseM !== undefined) {
    const l2y = -halfLen + spec.l2FromNoseM
    points.push({ id: 'L2', side: 'PORT', x: -fuseHalfW, y: l2y, stagingX: -fuseHalfW - 6, stagingY: l2y })
  }

  if (isHeli) {
    const fuelY = -halfLen + lengthM * 0.56
    points.push({
      id: 'FUEL',
      side: 'STARBOARD',
      x: fuseHalfW,
      y: fuelY,
      stagingX: fuseHalfW + Math.max(8, spanM * 0.65),
      stagingY: fuelY,
    })
    hazards.push(
      { kind: 'ROTOR_ARC', x: 0, y: -halfLen * 0.08, radiusM: spanM * 0.52 },
      { kind: 'TAIL_ROTOR', x: 0, y: halfLen * 0.88, radiusM: Math.max(2.6, spanM * 0.16) },
    )
    return { isHeli, isTurboprop, tailStandRequired: false, points, hazards }
  }

  // Starboard service/catering doors
  const r1y = -halfLen + Math.min(lengthM * 0.24, Math.max(4.0, spec.l1FromNoseM + 0.4))
  points.push({ id: 'R1', side: 'STARBOARD', x: fuseHalfW, y: r1y, stagingX: fuseHalfW + 6.5, stagingY: r1y })
  if (spec.dualBridgeCapable || lengthM >= 40) {
    const r2y = -halfLen + Math.min(lengthM * 0.72, (spec.l2FromNoseM ?? lengthM * 0.52) + 1.0)
    points.push({ id: 'R2', side: 'STARBOARD', x: fuseHalfW, y: r2y, stagingX: fuseHalfW + 6.5, stagingY: r2y })
  }

  // Starboard cargo / baggage holds
  const fwdCargoY = -halfLen + lengthM * 0.28
  const aftCargoY = -halfLen + lengthM * 0.68
  const bulkY = -halfLen + lengthM * 0.79
  points.push(
    { id: 'FWD_CARGO', side: 'STARBOARD', x: fuseHalfW, y: fwdCargoY, stagingX: fuseHalfW + 8.5, stagingY: fwdCargoY },
    { id: 'AFT_CARGO', side: 'STARBOARD', x: fuseHalfW, y: aftCargoY, stagingX: fuseHalfW + 8.5, stagingY: aftCargoY },
    { id: 'BULK_CARGO', side: 'STARBOARD', x: fuseHalfW, y: bulkY, stagingX: fuseHalfW + 7.5, stagingY: bulkY },
  )

  // Starboard under-wing fuel panel (keeps port passenger side completely clear)
  const fuelX = Math.max(fuseHalfW + 2.5, spanM * 0.22)
  const fuelY = -halfLen + lengthM * 0.48
  points.push({ id: 'FUEL', side: 'UNDERWING', x: fuelX, y: fuelY, stagingX: fuelX + 6, stagingY: fuelY + 4 })

  // Separated starboard potable water (forward-aft belly) & lavatory waste (further aft) panels
  const waterY = -halfLen + lengthM * 0.62
  const lavY = -halfLen + lengthM * 0.84
  points.push(
    { id: 'WATER', side: 'STARBOARD', x: fuseHalfW, y: waterY, stagingX: fuseHalfW + 6, stagingY: waterY },
    { id: 'LAV', side: 'STARBOARD', x: fuseHalfW, y: lavY, stagingX: fuseHalfW + 6, stagingY: lavY },
  )

  // Nose utilities (GPU / PCA / ASU) & nose-gear tug coupling point
  const noseGearY = -halfLen * 0.84
  points.push(
    { id: 'NOSE_GEAR', side: 'NOSE', x: 0, y: noseGearY, stagingX: 0, stagingY: -halfLen - 4 },
    { id: 'GPU', side: 'NOSE', x: fuseHalfW * 0.9, y: noseGearY - 1.2, stagingX: fuseHalfW + 5.5, stagingY: noseGearY - 3 },
    { id: 'PCA', side: 'NOSE', x: fuseHalfW * 0.9, y: noseGearY + 1.8, stagingX: fuseHalfW + 5.0, stagingY: noseGearY + 2 },
    { id: 'ASU', side: 'NOSE', x: fuseHalfW * 1.1, y: noseGearY + 4.5, stagingX: fuseHalfW + 7.5, stagingY: noseGearY + 4.5 },
  )

  if (tailStandRequired) {
    points.push({ id: 'TAIL_STAND', side: 'TAIL', x: 0, y: halfLen * 0.86, stagingX: 0, stagingY: halfLen + 2 })
  }

  // Hazard arcs (prop discs for turboprops, intake + blast zones for jets)
  const engX = Math.max(fuseHalfW + 2.8, spanM * 0.17)
  const engY = -halfLen + lengthM * 0.41
  if (isTurboprop) {
    const propR = Math.max(2.6, spanM * 0.085)
    hazards.push(
      { kind: 'PROP_ARC', x: -engX, y: engY, radiusM: propR },
      { kind: 'PROP_ARC', x: engX, y: engY, radiusM: propR },
    )
  } else if (key !== 'C172') {
    const intakeR = Math.max(3.2, spanM * 0.075)
    hazards.push(
      { kind: 'ENGINE_INTAKE', x: -engX, y: engY - 1.2, radiusM: intakeR },
      { kind: 'ENGINE_INTAKE', x: engX, y: engY - 1.2, radiusM: intakeR },
      { kind: 'JET_BLAST', x: 0, y: halfLen + Math.max(12, lengthM * 0.35), radiusM: Math.max(14, spanM * 0.36) },
    )
  } else {
    hazards.push({ kind: 'PROP_ARC', x: 0, y: -halfLen, radiusM: 2.2 })
  }

  return { isHeli, isTurboprop, tailStandRequired, points, hazards }
}

/**
 * Returns exact port-side passenger door coordinates in aircraft local render space
 * (centered at 0,0; nose pointing -y; port fuselage skin at -lengthM * fuselageWFrac / 2).
 */
export function getAircraftDoorsLocal(type: string, lengthM: number): LocalDoorCoord[] {
  const spec = getAircraftDoorSpec(type)
  const halfLen = lengthM * 0.5
  const portX = -lengthM * spec.fuselageWFrac * 0.5
  const doors: LocalDoorCoord[] = [
    {
      id: spec.primaryDoorLabel ?? 'L1',
      x: portX,
      y: -halfLen + spec.l1FromNoseM,
      fromNoseM: spec.l1FromNoseM,
    },
  ]
  if (spec.l2FromNoseM !== undefined) {
    doors.push({
      id: 'L2',
      x: portX,
      y: -halfLen + spec.l2FromNoseM,
      fromNoseM: spec.l2FromNoseM,
    })
  }
  return doors
}
