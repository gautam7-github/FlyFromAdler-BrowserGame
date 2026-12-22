import type { AirfieldFacility, GseHangar, GseKind, Point } from '../types'

/**
 * Single source of truth for London Heathrow (EGLL) airside layout geometry:
 *   - All paved airside service roads (Central Spine, Head-of-Stand roads,
 *     Inter-Terminal connectors, T4 perimeter loop, T5 gap bypass, hangar
 *     forecourt lanes, and West Cargo Tunnel under 27L)
 *   - All GSE Vehicle Garages (GSE-T5, GSE-T3, GSE-T2, GSE-T4) & concrete aprons
 *   - All Airfield Buildings (TWR-CTRL, HFRS Fire Stations, APOC, BA Engineering, World Cargo)
 *   - Collision-free coordinate band budget:
 *       y = +660        Runway 27R / 09L
 *       y = +450        Taxiway A
 *       y = +330        North Apron Taxilane
 *       y = +181..+295  North Contact Stands (T5A, T3N, T2A)
 *       y = +174        North Head-of-Stand Service Road (visible in front of terminals!)
 *       y = +98..+164   North Terminal Buildings (T5A, T3 North, T2A Queen's)
 *       y = +44         Central North Buildings (GSE-T5, TWR-CTRL, HFRS-FIRE, ENG-EAST)
 *       y = 0           Central Airside Spine Road (E-W)
 *       y = -44         Central South Buildings (CTA-OPS, GSE-T3, GSE-T2)
 *       y = -164..-98   South Terminal Buildings (T5C, T5B, T3 South, T2B)
 *       y = -174        South Head-of-Stand Service Road (visible in front of terminals!)
 *       y = -295..-181  South Contact Stands (T5C, T5B, T3S, T2B)
 *       y = -330        South Apron Taxilane
 *       y = -450        Taxiway B
 *       y = -660        Runway 27L / 09R (crossed ONLY via West Cargo Tunnel at x = -1910)
 *       y = -830        Remote Bay Service Road (BAY590..593)
 *       y = -1010       Taxiway S
 *       y = -1110       T4 Apron Taxilane
 *       y = -1251..-1145 T4 Contact Stands (T4-1..20)
 *       y = -1258       T4 Head-of-Stand Service Road
 *       y = -1322..-1268 Terminal 4 South Concourse Building
 *       y = -1342       T4 Landside Service Road
 *       y = -1382       T4 Support Facilities (CARGO-W, GSE-T4, HFRS-SOUTH)
 */

export type ServiceRoadKind = 'SPINE' | 'HEAD_OF_STAND' | 'CONNECTOR' | 'TUNNEL'

export const GSE_ROAD_WIDTH = 13
export const GSE_ROAD_HALF_WIDTH = GSE_ROAD_WIDTH * 0.5
export const GSE_LANE_OFFSET = 2.2
export const GSE_CORNER_RADIUS = 14

export interface ServiceRoadSegment {
  id: string
  kind: ServiceRoadKind
  points: Point[]
}

export interface SupportBuilding extends Point {
  id: string
  label: string
  subtitle: string
  kind: 'APOC' | 'HANGAR' | 'CARGO'
  width: number
  depth: number
  accent: string
}

export interface HangarApronSpec {
  hangarId: string
  drivewayX: number
  roadY: number
  facadeY: number
  laneY: number
  /** +1 when hangar faces North (+y) toward road, -1 when facing South (-y) toward road. */
  faceDir: 1 | -1
  minX: number
  maxX: number
  minY: number
  maxY: number
  laneMinX: number
  laneMaxX: number
}

export const EGLL_BANDS = {
  northHeadRoadY: 174,
  southHeadRoadY: -174,
  centralSpineY: 0,
  remoteBayRoadY: -830,
  t4HeadRoadY: -1258,
  t4BackRoadY: -1342,
  westTunnelX: -1910,
  t5GapEastX: -1170,
  t5GapCrossY: -92,
  t5GapSouthX: -1238,
  t5t3ConnectorX: -645,
  t3t2ConnectorX: 605,
  eastConnectorX: 1890,
  t4WestLoopX: -815,
  t4EastLoopX: 765,
} as const

export const EGLL_HANGARS: GseHangar[] = [
  { id: 'GSE-T5', name: 'T5 GSE & Fuel Garage', terminal: 'T5', x: -1250, y: 44, heading: 0, width: 72, depth: 34 },
  { id: 'GSE-T3', name: 'T3 Central GSE Garage', terminal: 'T3', x: -40, y: -44, heading: 0, width: 72, depth: 34 },
  { id: 'GSE-T2', name: 'T2 Queen’s GSE Garage', terminal: 'T2', x: 1250, y: -44, heading: 0, width: 72, depth: 34 },
  { id: 'GSE-T4', name: 'T4 South GSE & Fuel Garage', terminal: 'T4', x: -40, y: -1382, heading: 0, width: 76, depth: 34 },
]

export const EGLL_FACILITIES: AirfieldFacility[] = [
  { id: 'TWR-CTRL', name: 'Heathrow Control Tower', kind: 'TOWER', x: -380, y: 44, width: 38, depth: 38 },
  { id: 'HFRS-FIRE', name: 'HFRS Central Fire Garage', kind: 'FIRE_GARAGE', x: 340, y: 44, width: 76, depth: 36, bays: 4 },
  { id: 'HFRS-SOUTH', name: 'HFRS South Fire Station', kind: 'FIRE_GARAGE', x: 520, y: -1382, width: 64, depth: 32, bays: 2 },
]

export const EGLL_SUPPORT_BUILDINGS: SupportBuilding[] = [
  {
    id: 'CTA-OPS',
    label: 'HEATHROW APOC',
    subtitle: 'AIRPORT OPS CENTRE',
    kind: 'APOC',
    x: -1250,
    y: -44,
    width: 118,
    depth: 36,
    accent: '#38bdf8',
  },
  {
    id: 'ENG-EAST',
    label: 'BA ENGINEERING',
    subtitle: 'MAINTENANCE HANGARS',
    kind: 'HANGAR',
    x: 1250,
    y: 44,
    width: 148,
    depth: 40,
    accent: '#60a5fa',
  },
  {
    id: 'CARGO-W',
    label: 'WORLD CARGO CENTRE',
    subtitle: 'FREIGHT & GSE BASE',
    kind: 'CARGO',
    x: -1260,
    y: -1336,
    width: 240,
    depth: 58,
    accent: '#f59e0b',
  },
]

const B = EGLL_BANDS

/**
 * Paved concrete forecourt aprons in front of every Heathrow GSE garage.
 * Every parked vehicle sits on its assigned bay slot on the apron edge, exits
 * straight onto `laneY`, turns onto `drivewayX`, and joins `roadY` perpendicularly
 * — zero grass driving or garage-roof cutting.
 */
export const EGLL_HANGAR_APRONS: HangarApronSpec[] = EGLL_HANGARS.map(h => {
  const halfW = h.width * 0.5
  const halfD = h.depth * 0.5
  const isT4 = h.id === 'GSE-T4'
  const roadY = isT4 ? B.t4BackRoadY : B.centralSpineY
  const faceDir: 1 | -1 = roadY >= h.y ? 1 : -1
  const facadeY = h.y + faceDir * halfD
  const laneY = isT4 ? facadeY + 9 : facadeY + faceDir * 9
  const roadEdgeY = roadY - faceDir * (GSE_ROAD_HALF_WIDTH - 0.5)
  const minY = Math.min(facadeY, roadEdgeY)
  const maxY = Math.max(facadeY, roadEdgeY)
  return {
    hangarId: h.id,
    drivewayX: h.x,
    roadY,
    facadeY,
    laneY,
    faceDir,
    minX: h.x - halfW,
    maxX: h.x + halfW,
    minY,
    maxY,
    laneMinX: h.x - halfW + 6,
    laneMaxX: h.x + halfW - 6,
  }
})

export function getHangarApron(hangarOrId: GseHangar | string): HangarApronSpec | undefined {
  const id = typeof hangarOrId === 'string' ? hangarOrId : hangarOrId.id
  return EGLL_HANGAR_APRONS.find(a => a.hangarId === id)
}

/**
 * Deterministic bay slot coordinates on the hangar's paved concrete forecourt.
 * BAGGAGE bays occupy the west wing; FUEL bays occupy the east wing; center
 * driveway at `drivewayX` stays completely clear.
 */
export function getHangarBaySlot(
  hangar: GseHangar,
  kind: GseKind,
  index1Based: number
): { x: number; y: number; heading: number; laneY: number; drivewayX: number; roadY: number } {
  const apron = getHangarApron(hangar)
  const halfW = hangar.width * 0.5
  const facadeY = apron ? apron.facadeY : hangar.y + (hangar.y < -1000 ? 1 : -1) * (hangar.depth * 0.5)
  const laneY = apron ? apron.laneY : facadeY + (hangar.y < -1000 ? 9 : -9)
  const faceDir: 1 | -1 = apron ? apron.faceDir : hangar.y < -1000 ? 1 : -1
  const roadY = apron ? apron.roadY : hangar.y < -1000 ? B.t4BackRoadY : B.centralSpineY
  const slotIdx = Math.max(0, Math.min(4, index1Based - 1))
  // West wing (-30..-6) for BAGGAGE, East wing (+6..+30) for FUEL; scales safely for narrower hangars
  const maxOffset = Math.max(12, halfW - 6)
  const step = Math.max(4.5, (maxOffset - 6) / 4)
  // Place lower-indexed bays closest to the center driveway for fast first-out dispatch
  const x =
    kind === 'BAGGAGE'
      ? hangar.x - 6 - slotIdx * step
      : kind === 'FUEL'
        ? hangar.x + 6 + slotIdx * step
        : index1Based === 1
          ? hangar.x - Math.max(24, halfW - 9)
          : index1Based === 2
            ? hangar.x + Math.max(24, halfW - 9)
            : hangar.x - Math.max(29, halfW - 4)
  // Heading 0 = North (+y), Math.PI = South (-y)
  const heading = faceDir > 0 ? 0 : Math.PI
  return { x, y: facadeY, heading, laneY, drivewayX: hangar.x, roadY }
}

export const EGLL_SERVICE_ROAD_SEGMENTS: ServiceRoadSegment[] = [
  // 1. Central East-West Airside Spine Road
  {
    id: 'CENTRAL_SPINE',
    kind: 'SPINE',
    points: [
      { x: B.westTunnelX, y: B.centralSpineY },
      { x: B.eastConnectorX, y: B.centralSpineY },
    ],
  },

  // 2. North Head-of-Stand Service Roads (T5A, T3N, T2A) — visible right in front of terminal facades
  {
    id: 'NORTH_HEAD_ROAD',
    kind: 'HEAD_OF_STAND',
    points: [
      { x: B.westTunnelX, y: B.northHeadRoadY },
      { x: B.eastConnectorX, y: B.northHeadRoadY },
    ],
  },

  // 3. South Head-of-Stand Service Roads (T5C, T5B, T3S, T2B) — visible right in front of terminal facades
  {
    id: 'SOUTH_HEAD_ROAD',
    kind: 'HEAD_OF_STAND',
    points: [
      { x: B.westTunnelX, y: B.southHeadRoadY },
      { x: B.eastConnectorX, y: B.southHeadRoadY },
    ],
  },

  // 4. Obstacle-free Inter-Terminal Connectors (never cut through CTA-OPS, GSE-*, or ENG-EAST roofs!)
  {
    id: 'CONN_WEST',
    kind: 'CONNECTOR',
    points: [
      { x: B.westTunnelX, y: B.northHeadRoadY },
      { x: B.westTunnelX, y: B.southHeadRoadY },
    ],
  },
  // T5 Central Gap Bypass: passes cleanly EAST of CTA-OPS (-1191), turns west between CTA-OPS & T5B,
  // then drops straight through the 30m gap between T5C (-1253) and T5B (-1223) onto South Head Road!
  {
    id: 'T5_GAP_SPUR',
    kind: 'CONNECTOR',
    points: [
      { x: B.t5GapEastX, y: B.centralSpineY },
      { x: B.t5GapEastX, y: B.t5GapCrossY },
    ],
  },
  {
    id: 'T5_GAP_CROSS',
    kind: 'CONNECTOR',
    points: [
      { x: B.t5GapEastX, y: B.t5GapCrossY },
      { x: B.t5GapSouthX, y: B.t5GapCrossY },
    ],
  },
  {
    id: 'T5_GAP_SOUTH',
    kind: 'CONNECTOR',
    points: [
      { x: B.t5GapSouthX, y: B.t5GapCrossY },
      { x: B.t5GapSouthX, y: B.southHeadRoadY },
    ],
  },
  {
    id: 'CONN_T5_T3',
    kind: 'CONNECTOR',
    points: [
      { x: B.t5t3ConnectorX, y: B.northHeadRoadY },
      { x: B.t5t3ConnectorX, y: B.southHeadRoadY },
    ],
  },
  {
    id: 'CONN_T3_T2',
    kind: 'CONNECTOR',
    points: [
      { x: B.t3t2ConnectorX, y: B.northHeadRoadY },
      { x: B.t3t2ConnectorX, y: B.southHeadRoadY },
    ],
  },
  {
    id: 'CONN_EAST',
    kind: 'CONNECTOR',
    points: [
      { x: B.eastConnectorX, y: B.northHeadRoadY },
      { x: B.eastConnectorX, y: B.southHeadRoadY },
    ],
  },

  // 5. Garage & Facility Driveways (flush from building facade -> exact perpendicular road entry)
  { id: 'DRV_GSE_T5', kind: 'CONNECTOR', points: [{ x: -1250, y: 27 }, { x: -1250, y: 0 }] },
  { id: 'DRV_APOC', kind: 'CONNECTOR', points: [{ x: -1250, y: -26 }, { x: -1250, y: 0 }] },
  { id: 'DRV_TWR', kind: 'CONNECTOR', points: [{ x: -380, y: 25 }, { x: -380, y: 0 }] },
  { id: 'DRV_GSE_T3', kind: 'CONNECTOR', points: [{ x: -40, y: -27 }, { x: -40, y: 0 }] },
  { id: 'DRV_HFRS', kind: 'CONNECTOR', points: [{ x: 340, y: 26 }, { x: 340, y: 0 }] },
  { id: 'DRV_GSE_T2', kind: 'CONNECTOR', points: [{ x: 1250, y: -27 }, { x: 1250, y: 0 }] },
  { id: 'DRV_ENG', kind: 'CONNECTOR', points: [{ x: 1250, y: 24 }, { x: 1250, y: 0 }] },

  // 5b. Hangar Forecourt Apron Maneuvering Lanes (join every bay slot straight to drivewayX)
  ...EGLL_HANGAR_APRONS.map(a => ({
    id: `FORECOURT_${a.hangarId}`,
    kind: 'CONNECTOR' as const,
    points: [
      { x: a.laneMinX, y: a.laneY },
      { x: a.laneMaxX, y: a.laneY },
    ],
  })),

  // 6. Heathrow West Cargo Tunnel (passes UNDER Runway 27L — never on the runway surface!)
  {
    id: 'CARGO_TUNNEL_NORTH',
    kind: 'CONNECTOR',
    points: [
      { x: B.westTunnelX, y: B.southHeadRoadY },
      { x: B.westTunnelX, y: -540 },
    ],
  },
  {
    id: 'CARGO_TUNNEL_UNDER_27L',
    kind: 'TUNNEL',
    points: [
      { x: B.westTunnelX, y: -540 },
      { x: B.westTunnelX, y: -780 },
    ],
  },
  {
    id: 'CARGO_TUNNEL_SOUTH',
    kind: 'CONNECTOR',
    points: [
      { x: B.westTunnelX, y: -780 },
      { x: B.westTunnelX, y: B.t4HeadRoadY },
    ],
  },

  // 7. Remote Bays Service Road (BAY590..593)
  {
    id: 'REMOTE_BAYS_ROAD',
    kind: 'HEAD_OF_STAND',
    points: [
      { x: B.westTunnelX, y: B.remoteBayRoadY },
      { x: 1080, y: B.remoteBayRoadY },
    ],
  },

  // 8. Terminal 4 Head-of-Stand Road + Landside Support Loop (around T4, never through T4!)
  {
    id: 'T4_HEAD_ROAD',
    kind: 'HEAD_OF_STAND',
    points: [
      { x: B.westTunnelX, y: B.t4HeadRoadY },
      { x: B.t4EastLoopX, y: B.t4HeadRoadY },
    ],
  },
  {
    id: 'T4_BACK_ROAD',
    kind: 'SPINE',
    points: [
      { x: -1140, y: B.t4BackRoadY },
      { x: B.t4EastLoopX, y: B.t4BackRoadY },
    ],
  },
  {
    id: 'T4_WEST_LOOP',
    kind: 'CONNECTOR',
    points: [
      { x: B.t4WestLoopX, y: B.t4HeadRoadY },
      { x: B.t4WestLoopX, y: B.t4BackRoadY },
    ],
  },
  {
    id: 'T4_EAST_LOOP',
    kind: 'CONNECTOR',
    points: [
      { x: B.t4EastLoopX, y: B.t4HeadRoadY },
      { x: B.t4EastLoopX, y: B.t4BackRoadY },
    ],
  },
  { id: 'DRV_GSE_T4', kind: 'CONNECTOR', points: [{ x: -40, y: -1365 }, { x: -40, y: B.t4BackRoadY }] },
  { id: 'DRV_HFRS_SOUTH', kind: 'CONNECTOR', points: [{ x: 520, y: -1366 }, { x: 520, y: B.t4BackRoadY }] },
]

export const EGLL_SERVICE_ROADS: Point[][] = EGLL_SERVICE_ROAD_SEGMENTS.map(s => s.points)

const NORTH_CONNECTORS_X = [B.westTunnelX, B.t5t3ConnectorX, B.t3t2ConnectorX, B.eastConnectorX]
const SOUTH_CONNECTORS_X = [B.westTunnelX, B.t5GapSouthX, B.t5t3ConnectorX, B.t3t2ConnectorX, B.eastConnectorX]

function spineEntryXForSouthConnector(connX: number): number {
  return connX === B.t5GapSouthX ? B.t5GapEastX : connX
}

function bestConnectorForLeg(fromX: number, targetX: number, north: boolean): number {
  const candidates = north ? NORTH_CONNECTORS_X : SOUTH_CONNECTORS_X
  let best = candidates[0]
  let bestCost = Infinity
  for (const c of candidates) {
    const entryX = north ? c : spineEntryXForSouthConnector(c)
    const bypassPenalty = !north && c === B.t5GapSouthX ? Math.abs(B.t5GapEastX - B.t5GapSouthX) : 0
    const cost = Math.abs(fromX - entryX) + bypassPenalty + Math.abs(targetX - c)
    if (cost < bestCost) {
      bestCost = cost
      best = c
    }
  }
  return best
}

function pushSouthConnectorDown(pts: Point[], connX: number, laneY: number) {
  if (connX === B.t5GapSouthX) {
    pts.push({ x: B.t5GapEastX, y: B.centralSpineY })
    pts.push({ x: B.t5GapEastX, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapSouthX, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapSouthX, y: laneY })
  } else {
    pts.push({ x: connX, y: B.centralSpineY })
    pts.push({ x: connX, y: laneY })
  }
}

function pushSouthConnectorUp(pts: Point[], connX: number, laneY: number) {
  if (connX === B.t5GapSouthX) {
    pts.push({ x: B.t5GapSouthX, y: laneY })
    pts.push({ x: B.t5GapSouthX, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapEastX, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapEastX, y: B.centralSpineY })
  } else {
    pts.push({ x: connX, y: laneY })
    pts.push({ x: connX, y: B.centralSpineY })
  }
}

function nearestHangarForPoint(p: Point): GseHangar | undefined {
  for (const h of EGLL_HANGARS) {
    const apron = getHangarApron(h)
    const halfW = h.width * 0.5 + 4
    const halfD = h.depth * 0.5 + 4
    if (Math.abs(p.x - h.x) <= halfW && Math.abs(p.y - h.y) <= halfD) return h
    if (apron && p.x >= apron.minX - 2 && p.x <= apron.maxX + 2 && p.y >= apron.minY - 2 && p.y <= apron.maxY + 2) {
      return h
    }
  }
  return undefined
}

function isSouthOf27L(y: number, standId?: string): boolean {
  if (standId) {
    const id = standId.toUpperCase()
    if (id.startsWith('T4') || id.startsWith('BAY')) return true
    if (id.startsWith('T5') || id.startsWith('T3') || id.startsWith('T2')) return false
  }
  return y < -660
}

function targetRoadY(standId: string, stagingPt: Point): number {
  const id = standId.toUpperCase()
  if (id.startsWith('T4')) return B.t4HeadRoadY
  if (id.startsWith('BAY')) return B.remoteBayRoadY
  if (id.startsWith('T5A') || (id.startsWith('T3') && !id.startsWith('T3S')) || (id.startsWith('T2') && !id.startsWith('T2B'))) {
    return B.northHeadRoadY
  }
  if (id.startsWith('T5B') || id.startsWith('T5C') || id.startsWith('T3S') || id.startsWith('T2B')) {
    return B.southHeadRoadY
  }
  return stagingPt.y >= 0 ? B.northHeadRoadY : B.southHeadRoadY
}

function dedupe(start: Point, pts: Point[]): Point[] {
  const raw: Point[] = []
  let prev = start
  for (const p of pts) {
    if (Math.hypot(p.x - prev.x, p.y - prev.y) > 0.75) {
      raw.push({ x: p.x, y: p.y })
      prev = p
    }
  }
  return smoothRoadCorners(start, raw, GSE_CORNER_RADIUS)
}

/**
 * Replaces sharp polyline corners with constant-radius circular arc fillets
 * (`R = 14m` on full-length service road bends; safely scaled down inside
 * compact hangar forecourts) so vehicles follow true Ackermann curves strictly
 * inside paved road asphalt without cutting corners or heading snaps.
 */
function smoothRoadCorners(start: Point, pts: Point[], maxRadius: number): Point[] {
  if (pts.length < 2) return pts
  const chain: Point[] = [start, ...pts]
  const out: Point[] = []

  for (let i = 1; i < chain.length - 1; i++) {
    const a = chain[i - 1]
    const b = chain[i]
    const c = chain[i + 1]
    const v1x = a.x - b.x
    const v1y = a.y - b.y
    const v2x = c.x - b.x
    const v2y = c.y - b.y
    const len1 = Math.hypot(v1x, v1y)
    const len2 = Math.hypot(v2x, v2y)
    if (len1 < 3 || len2 < 3) {
      out.push(b)
      continue
    }
    const u1x = v1x / len1
    const u1y = v1y / len1
    const u2x = v2x / len2
    const u2y = v2y / len2
    const cosAngle = Math.max(-0.9999, Math.min(0.9999, u1x * u2x + u1y * u2y))
    // Nearly straight continuation (cos ~ -1) or reversal (cos ~ +1)
    if (cosAngle < -0.985 || cosAngle > 0.985) {
      out.push(b)
      continue
    }
    const interior = Math.acos(cosAngle)
    const halfInterior = interior * 0.5
    const tanHalf = Math.tan(halfInterior)
    const maxTangent = Math.min(len1, len2) * 0.45
    const tangent = Math.min(maxRadius / tanHalf, maxTangent)
    const effRadius = tangent * tanHalf
    if (effRadius < 1.2 || tangent < 1.2) {
      out.push(b)
      continue
    }

    const pStart: Point = { x: b.x + u1x * tangent, y: b.y + u1y * tangent }
    const pEnd: Point = { x: b.x + u2x * tangent, y: b.y + u2y * tangent }
    const bisX = u1x + u2x
    const bisY = u1y + u2y
    const bisLen = Math.hypot(bisX, bisY)
    if (bisLen < 1e-4) {
      out.push(b)
      continue
    }
    const centerDist = effRadius / Math.sin(halfInterior)
    const cx = b.x + (bisX / bisLen) * centerDist
    const cy = b.y + (bisY / bisLen) * centerDist
    const a0 = Math.atan2(pStart.y - cy, pStart.x - cx)
    const a1 = Math.atan2(pEnd.y - cy, pEnd.x - cx)
    let sweep = a1 - a0
    while (sweep > Math.PI) sweep -= Math.PI * 2
    while (sweep < -Math.PI) sweep += Math.PI * 2

    const steps = 7
    for (let s = 0; s <= steps; s++) {
      const ang = a0 + (sweep * s) / steps
      out.push({ x: cx + Math.cos(ang) * effRadius, y: cy + Math.sin(ang) * effRadius })
    }
  }

  out.push(chain[chain.length - 1])
  return out
}

function appendHangarExit(pts: Point[], from: Point, hangar: GseHangar): number {
  const apron = getHangarApron(hangar)
  if (!apron) {
    const roadY = isSouthOf27L(hangar.y) ? B.t4BackRoadY : B.centralSpineY
    pts.push({ x: hangar.x, y: roadY })
    return hangar.x
  }
  // Straight out from bay slot -> hangar forecourt lane -> center driveway stub -> exact perpendicular road entry
  pts.push({ x: from.x, y: apron.laneY })
  pts.push({ x: apron.drivewayX, y: apron.laneY })
  pts.push({ x: apron.drivewayX, y: apron.roadY })
  return apron.drivewayX
}

function appendHangarEntry(pts: Point[], hangar: GseHangar, baySlot?: Point) {
  const apron = getHangarApron(hangar)
  if (!apron) {
    pts.push({ x: hangar.x, y: hangar.y })
    return
  }
  const destX = baySlot ? baySlot.x : hangar.x
  const destY = baySlot ? baySlot.y : apron.facadeY
  pts.push({ x: apron.drivewayX, y: apron.roadY })
  pts.push({ x: apron.drivewayX, y: apron.laneY })
  pts.push({ x: destX, y: apron.laneY })
  pts.push({ x: destX, y: destY })
}

/**
 * Projects an arbitrary mid-route position perpendicularly onto the nearest
 * paved service road segment so recalls/reroutes never cut across grass or roofs.
 */
function snapMidRouteToRoad(pts: Point[], from: Point): { x: number; y: number; zone: 'SPINE' | 'T4_BACK' | 'T4_HEAD' | 'REMOTE' | 'NORTH_HEAD' | 'SOUTH_HEAD' | 'T5_GAP' | 'CONNECTOR' } {
  // Check T5 gap bypass first
  if (Math.abs(from.x - B.t5GapEastX) <= 10 && from.y >= B.t5GapCrossY - 6 && from.y <= 6) {
    pts.push({ x: B.t5GapEastX, y: from.y })
    pts.push({ x: B.t5GapEastX, y: B.centralSpineY })
    return { x: B.t5GapEastX, y: B.centralSpineY, zone: 'T5_GAP' }
  }
  if (Math.abs(from.y - B.t5GapCrossY) <= 10 && from.x >= B.t5GapSouthX - 6 && from.x <= B.t5GapEastX + 6) {
    pts.push({ x: from.x, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapEastX, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapEastX, y: B.centralSpineY })
    return { x: B.t5GapEastX, y: B.centralSpineY, zone: 'T5_GAP' }
  }
  if (Math.abs(from.x - B.t5GapSouthX) <= 10 && from.y >= B.southHeadRoadY - 6 && from.y <= B.t5GapCrossY + 6) {
    pts.push({ x: B.t5GapSouthX, y: from.y })
    pts.push({ x: B.t5GapSouthX, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapEastX, y: B.t5GapCrossY })
    pts.push({ x: B.t5GapEastX, y: B.centralSpineY })
    return { x: B.t5GapEastX, y: B.centralSpineY, zone: 'T5_GAP' }
  }
  // T4 back road (clamped east of World Cargo Centre east facade x = -1140)
  if (from.y <= B.t4HeadRoadY - 12) {
    const bx = Math.max(-1140, Math.min(B.t4EastLoopX, from.x))
    pts.push({ x: bx, y: B.t4BackRoadY })
    return { x: bx, y: B.t4BackRoadY, zone: 'T4_BACK' }
  }
  // T4 loops
  if (from.y <= B.t4HeadRoadY + 10 && from.y >= B.t4BackRoadY - 10) {
    if (Math.abs(from.x - B.t4WestLoopX) <= 10) {
      pts.push({ x: B.t4WestLoopX, y: from.y })
      return { x: B.t4WestLoopX, y: from.y, zone: 'CONNECTOR' }
    }
    if (Math.abs(from.x - B.t4EastLoopX) <= 10) {
      pts.push({ x: B.t4EastLoopX, y: from.y })
      return { x: B.t4EastLoopX, y: from.y, zone: 'CONNECTOR' }
    }
  }
  // West Cargo Tunnel vertical corridor
  if (Math.abs(from.x - B.westTunnelX) <= 12 && from.y >= B.t4HeadRoadY - 10 && from.y <= B.northHeadRoadY + 10) {
    pts.push({ x: B.westTunnelX, y: from.y })
    return { x: B.westTunnelX, y: from.y, zone: 'CONNECTOR' }
  }
  // Main inter-terminal vertical connectors
  for (const cx of NORTH_CONNECTORS_X) {
    if (Math.abs(from.x - cx) <= 10 && from.y >= B.southHeadRoadY - 10 && from.y <= B.northHeadRoadY + 10) {
      pts.push({ x: cx, y: from.y })
      pts.push({ x: cx, y: B.centralSpineY })
      return { x: cx, y: B.centralSpineY, zone: 'CONNECTOR' }
    }
  }
  // Central Spine
  if (Math.abs(from.y - B.centralSpineY) <= 12) {
    pts.push({ x: from.x, y: B.centralSpineY })
    return { x: from.x, y: B.centralSpineY, zone: 'SPINE' }
  }
  if (from.y < B.remoteBayRoadY + 25 && from.y > B.t4HeadRoadY + 25) {
    pts.push({ x: from.x, y: B.remoteBayRoadY })
    return { x: from.x, y: B.remoteBayRoadY, zone: 'REMOTE' }
  }
  if (from.y <= B.t4HeadRoadY + 45) {
    pts.push({ x: from.x, y: B.t4HeadRoadY })
    return { x: from.x, y: B.t4HeadRoadY, zone: 'T4_HEAD' }
  }
  if (from.y >= 0) {
    pts.push({ x: from.x, y: B.northHeadRoadY })
    return { x: from.x, y: B.northHeadRoadY, zone: 'NORTH_HEAD' }
  }
  pts.push({ x: from.x, y: B.southHeadRoadY })
  return { x: from.x, y: B.southHeadRoadY, zone: 'SOUTH_HEAD' }
}

/**
 * Routes a GSE vehicle strictly along Heathrow's paved airside service roads.
 * Guarantees:
 *   1. Vehicles exit parked bay slots via concrete hangar forecourt lanes and driveway `x = h.x`.
 *   2. Vehicles NEVER cut through any hangar, APOC, engineering, or terminal building roof.
 *   3. Vehicles NEVER drive across Runway 27L or 27R (cross-field traffic uses the West Cargo Tunnel at x = -1910).
 *   4. T4 vehicles stay strictly on the T4 South loop (y = -1342 -> loop end -> y = -1258 -> stand).
 */
export function routeGseToStand(
  from: Point,
  standId: string,
  stagingPt: Point,
  originHangar?: GseHangar
): Point[] {
  const fromSouth = isSouthOf27L(from.y)
  const toSouth = isSouthOf27L(stagingPt.y, standId)
  const laneY = targetRoadY(standId, stagingPt)
  const pts: Point[] = []
  const hangar = originHangar ?? nearestHangarForPoint(from)
  const startRoadX = hangar ? appendHangarExit(pts, from, hangar) : from.x

  if (fromSouth && toSouth) {
    // Southside-to-Southside (e.g. GSE-T4 -> T4 stand or BAY590..593): stay 100% south of 27L!
    const loopX = Math.abs(stagingPt.x - B.t4WestLoopX) <= Math.abs(stagingPt.x - B.t4EastLoopX)
      ? B.t4WestLoopX
      : B.t4EastLoopX
    if (hangar || from.y < B.t4HeadRoadY - 20) {
      if (!hangar) pts.push({ x: from.x, y: B.t4BackRoadY })
      if (standId.toUpperCase().startsWith('BAY')) {
        pts.push({ x: B.t4WestLoopX, y: B.t4BackRoadY })
        pts.push({ x: B.t4WestLoopX, y: B.t4HeadRoadY })
        pts.push({ x: B.westTunnelX, y: B.t4HeadRoadY })
        pts.push({ x: B.westTunnelX, y: B.remoteBayRoadY })
      } else {
        pts.push({ x: loopX, y: B.t4BackRoadY })
        pts.push({ x: loopX, y: B.t4HeadRoadY })
      }
    } else if (standId.toUpperCase().startsWith('BAY')) {
      pts.push({ x: B.westTunnelX, y: B.t4HeadRoadY })
      pts.push({ x: B.westTunnelX, y: B.remoteBayRoadY })
    }
    pts.push({ x: stagingPt.x, y: laneY })
    pts.push({ x: stagingPt.x, y: stagingPt.y })
    return dedupe(from, pts)
  }

  if (!fromSouth && !toSouth) {
    // Central-to-Central (T5 / T3 / T2): drive out driveway -> Central Spine -> obstacle-free connector -> head-of-stand road -> stand
    const goNorth = laneY > 0
    const connX = bestConnectorForLeg(startRoadX, stagingPt.x, goNorth)
    if (!hangar) pts.push({ x: from.x, y: B.centralSpineY })
    if (goNorth) {
      pts.push({ x: connX, y: B.centralSpineY })
      pts.push({ x: connX, y: laneY })
    } else {
      pushSouthConnectorDown(pts, connX, laneY)
    }
    pts.push({ x: stagingPt.x, y: laneY })
    pts.push({ x: stagingPt.x, y: stagingPt.y })
    return dedupe(from, pts)
  }

  if (!fromSouth && toSouth) {
    // Central -> Southside: MUST use the West Cargo Tunnel under Runway 27L!
    if (!hangar) pts.push({ x: from.x, y: B.centralSpineY })
    pts.push({ x: B.westTunnelX, y: B.centralSpineY })
    pts.push({ x: B.westTunnelX, y: laneY })
    pts.push({ x: stagingPt.x, y: laneY })
    pts.push({ x: stagingPt.x, y: stagingPt.y })
    return dedupe(from, pts)
  }

  // Southside -> Central: MUST use the West Cargo Tunnel under Runway 27L!
  const goNorth = laneY > 0
  const connX = bestConnectorForLeg(B.westTunnelX, stagingPt.x, goNorth)
  if (hangar || from.y < B.t4HeadRoadY - 20) {
    if (!hangar) pts.push({ x: from.x, y: B.t4BackRoadY })
    pts.push({ x: B.t4WestLoopX, y: B.t4BackRoadY })
    pts.push({ x: B.t4WestLoopX, y: B.t4HeadRoadY })
  }
  pts.push({ x: B.westTunnelX, y: B.t4HeadRoadY })
  pts.push({ x: B.westTunnelX, y: B.centralSpineY })
  if (goNorth) {
    pts.push({ x: connX, y: B.centralSpineY })
    pts.push({ x: connX, y: laneY })
  } else {
    pushSouthConnectorDown(pts, connX, laneY)
  }
  pts.push({ x: stagingPt.x, y: laneY })
  pts.push({ x: stagingPt.x, y: stagingPt.y })
  return dedupe(from, pts)
}

/**
 * Routes a GSE vehicle from a stand or mid-route point strictly along paved
 * service roads back to its home garage driveway `x = hangar.x`, forecourt lane,
 * and assigned bay slot.
 */
export function routeGseToHangar(
  from: Point,
  standId: string,
  hangar: GseHangar,
  baySlot?: Point
): Point[] {
  const fromSouth = isSouthOf27L(from.y, standId)
  const toSouth = isSouthOf27L(hangar.y)
  const pts: Point[] = []

  // Case A: Vehicle is already inside a hangar's concrete forecourt apron
  const curHangar = nearestHangarForPoint(from)
  if (curHangar) {
    if (curHangar.id === hangar.id) {
      const apron = getHangarApron(hangar)
      const destX = baySlot ? baySlot.x : hangar.x
      const destY = baySlot ? baySlot.y : (apron?.facadeY ?? hangar.y)
      if (apron) {
        pts.push({ x: from.x, y: apron.laneY })
        pts.push({ x: destX, y: apron.laneY })
        pts.push({ x: destX, y: destY })
      } else {
        pts.push({ x: destX, y: destY })
      }
      return dedupe(from, pts)
    }
    appendHangarExit(pts, from, curHangar)
    if (isSouthOf27L(curHangar.y) && toSouth) {
      appendHangarEntry(pts, hangar, baySlot)
      return dedupe(from, pts)
    }
    if (!isSouthOf27L(curHangar.y) && !toSouth) {
      appendHangarEntry(pts, hangar, baySlot)
      return dedupe(from, pts)
    }
  }

  // Case B: Mid-route recall strictly perpendicular onto the road network (never cutting grass or roofs!)
  if (from.y < B.t4HeadRoadY - 12 && toSouth) {
    pts.push({ x: from.x, y: B.t4BackRoadY })
    appendHangarEntry(pts, hangar, baySlot)
    return dedupe(from, pts)
  }

  if (!fromSouth && !toSouth && Math.abs(from.y) < 120) {
    snapMidRouteToRoad(pts, from)
    appendHangarEntry(pts, hangar, baySlot)
    return dedupe(from, pts)
  }

  // Case C: Stand/road return
  const laneY = targetRoadY(standId, from)
  if (Math.abs(from.x - B.westTunnelX) <= 12 && from.y >= B.t4HeadRoadY - 10 && from.y <= B.northHeadRoadY + 10) {
    // Already inside the West Cargo Tunnel corridor
    pts.push({ x: B.westTunnelX, y: from.y })
    if (toSouth) {
      pts.push({ x: B.westTunnelX, y: B.t4HeadRoadY })
      pts.push({ x: B.t4WestLoopX, y: B.t4HeadRoadY })
      pts.push({ x: B.t4WestLoopX, y: B.t4BackRoadY })
    } else {
      pts.push({ x: B.westTunnelX, y: B.centralSpineY })
    }
    appendHangarEntry(pts, hangar, baySlot)
    return dedupe(from, pts)
  }

  pts.push({ x: from.x, y: laneY })

  if (fromSouth && toSouth) {
    if (standId.toUpperCase().startsWith('BAY') || laneY === B.remoteBayRoadY) {
      pts.push({ x: B.westTunnelX, y: B.remoteBayRoadY })
      pts.push({ x: B.westTunnelX, y: B.t4HeadRoadY })
      pts.push({ x: B.t4WestLoopX, y: B.t4HeadRoadY })
      pts.push({ x: B.t4WestLoopX, y: B.t4BackRoadY })
    } else {
      const loopX = Math.abs(from.x - B.t4WestLoopX) <= Math.abs(from.x - B.t4EastLoopX)
        ? B.t4WestLoopX
        : B.t4EastLoopX
      pts.push({ x: loopX, y: B.t4HeadRoadY })
      pts.push({ x: loopX, y: B.t4BackRoadY })
    }
    appendHangarEntry(pts, hangar, baySlot)
    return dedupe(from, pts)
  }

  if (!fromSouth && !toSouth) {
    const goNorth = laneY > 0
    const connX = bestConnectorForLeg(hangar.x, from.x, goNorth)
    if (goNorth) {
      pts.push({ x: connX, y: laneY })
      pts.push({ x: connX, y: B.centralSpineY })
    } else {
      pushSouthConnectorUp(pts, connX, laneY)
    }
    appendHangarEntry(pts, hangar, baySlot)
    return dedupe(from, pts)
  }

  if (fromSouth && !toSouth) {
    pts.push({ x: B.westTunnelX, y: laneY })
    pts.push({ x: B.westTunnelX, y: B.centralSpineY })
    appendHangarEntry(pts, hangar, baySlot)
    return dedupe(from, pts)
  }

  const goNorth = laneY > 0
  const connX = bestConnectorForLeg(B.westTunnelX, from.x, goNorth)
  if (goNorth) {
    pts.push({ x: connX, y: laneY })
    pts.push({ x: connX, y: B.centralSpineY })
  } else {
    pushSouthConnectorUp(pts, connX, laneY)
  }
  pts.push({ x: B.westTunnelX, y: B.centralSpineY })
  pts.push({ x: B.westTunnelX, y: B.t4HeadRoadY })
  pts.push({ x: B.t4WestLoopX, y: B.t4HeadRoadY })
  pts.push({ x: B.t4WestLoopX, y: B.t4BackRoadY })
  appendHangarEntry(pts, hangar, baySlot)
  return dedupe(from, pts)
}

/**
 * Computes minimum Euclidean distance from `p` to any paved airside road segment
 * in `EGLL_SERVICE_ROAD_SEGMENTS` (excluding subterranean tunnel span).
 */
export function distanceToServiceRoad(p: Point): number {
  let best = Infinity
  for (const seg of EGLL_SERVICE_ROAD_SEGMENTS) {
    for (let i = 1; i < seg.points.length; i++) {
      const a = seg.points[i - 1]
      const b = seg.points[i]
      const abx = b.x - a.x
      const aby = b.y - a.y
      const lenSq = abx * abx + aby * aby
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq)) : 0
      const d = Math.hypot(p.x - (a.x + abx * t), p.y - (a.y + aby * t))
      if (d < best) best = d
    }
  }
  return best
}

/**
 * Returns true if `p` lies inside any paved GSE hangar concrete forecourt apron.
 */
export function isPointInHangarApron(p: Point, margin = 2): boolean {
  for (const a of EGLL_HANGAR_APRONS) {
    if (p.x >= a.minX - margin && p.x <= a.maxX + margin && p.y >= a.minY - margin && p.y <= a.maxY + margin) {
      return true
    }
  }
  return false
}

/**
 * Returns true if `p` lies on a paved road centerline (within `halfWidth`) or
 * inside a hangar concrete forecourt apron.
 */
export function isPointOnPavedRoadOrApron(p: Point, roadMargin = GSE_ROAD_HALF_WIDTH): boolean {
  return isPointInHangarApron(p, 1.5) || distanceToServiceRoad(p) <= roadMargin
}
