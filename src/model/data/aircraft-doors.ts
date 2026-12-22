/**
 * Real-world commercial aircraft passenger boarding door coordinates (L1 / L2)
 * derived from Airbus / Boeing Airport Characteristics Planning Manuals.
 *
 * Pure, DOM-free, deterministic module shared by GateEngine (`src/model/`)
 * and Canvas renderers (`src/view/canvas/aircraft-models.ts`, `stands.ts`).
 *
 * Local aircraft render frame:
 *   - Centered at (0, 0)
 *   - Nose tip at y = -lengthM * 0.5
 *   - Tail tip at y = +lengthM * 0.5
 *   - Port fuselage skin at x = -lengthM * fuselageWFrac * 0.5
 */

export type BoardingDoorId = 'L1' | 'L2'

export interface AircraftDoorSpec {
  /** Fuselage width fraction matching aircraft-models.ts AIRFRAMES[type].fuselageW */
  readonly fuselageWFrac: number
  /** Primary forward (or ATR aft) passenger boarding door distance aft of nose tip (m). */
  readonly l1FromNoseM: number
  /** Secondary left boarding door distance aft of nose tip (m), if equipped & clear of wing root. */
  readonly l2FromNoseM?: number
  /** True when the aircraft routinely uses dual jetbridges (L1 + L2) at dual-bridge stands. */
  readonly dualBridgeCapable: boolean
  /** True when primary boarding door is aft of the wing (ATR-72). */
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

  // Twin-Aisle Widebodies (dual jetbridge L1 + L2 standard at Heathrow T2/T3/T4/T5)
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

  // Stretched Narrowbodies with forward L2 ahead of wing (dual-bridge capable at Heathrow MARS stands)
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
  // Real ATR-72 boards via aft-left door behind wing/propellers.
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
