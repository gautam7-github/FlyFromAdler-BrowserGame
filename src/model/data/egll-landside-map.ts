import type {
  LandsideBuilding,
  LandsideRailLine,
  LandsideRoadPath,
  LandsideZone,
  Point,
} from '../types'

/**
 * Single source of truth for London Heathrow (EGLL) authentic landside schematic:
 *   - Terminal 5 West Landside Complex: T5A Headhouse, T5 Rail Station, T5 MSCP,
 *     Sofitel T5, Business Car Park & ULTra POD/PRT guideway, M25 J14 / A3044 Spur,
 *     Forecourt Roundabout (-2080, 0, R = 42m), connected drop-off/bus bays & doors.
 *   - Northern Bath Road (A4) Corridor: Bath Road Hotels (Radisson, Renaissance,
 *     Premier Inn, Marriott), Bus Shelters, M4 Spur (J4) + Main Heathrow Airport
 *     Tunnel passing subterranean under Runway 27R into CTA.
 *   - Central Terminal Area (CTA): Heathrow Central Rail Station, Heathrow Central
 *     Bus Station, T3 & T2 Multi-Storey Car Parks, Control Plaza, plus East Gateway
 *     / T2 Headhouse plaza (+2060, 0, R = 42m).
 *   - Terminal 4 South Landside Complex: T4 Main Headhouse bolted flush onto every
 *     T4 door/drop-off/bus bay, T4 MSCP, T4 Underground Rail Station, Short-Stay P1.
 *   - Authentic Heathrow Rail Network: Heathrow Express, Elizabeth Line (+ T4 branch),
 *     Piccadilly Line Loop, and surface/elevated T5 ULTra POD guideway.
 *
 * Strictly collision-free against egll.json, egll-airfield-map.ts, and terminals.ts:
 *   - Runway 27R / 09L:       x = -1956..+1946, y = +666..+744 (clear: y = +620..+750)
 *   - Taxiway A:              x = -1953..+1947, y = +430..+520
 *   - Central Aprons & Piers: x = -1882..+1912, y = -350..+350
 *   - Taxiway B:              x = -1947..+1953, y = -520..-430
 *   - Runway 27L / 09R:       x = -1824..+1834, y = -743..-667 (clear: y = -750..-620)
 *   - Taxiway S / Remote:     x = -1910..+1080, y = -1030..-810
 *   - Terminal 4 & Support:   x = -1380..+792,  y = -1399..-1104
 *   - Central Airside Boxes:  GSE-T5(-1250,44), CTA-OPS(-1250,-44), TWR(-380,44),
 *                             GSE-T3(-40,-44), HFRS(340,44), GSE-T2(1250,-44), ENG(1250,44)
 */

export interface LandsideCurbStop {
  id: string
  laneId: string
  x: number
  y: number
  zoneId: string
  terminalDoorX: number
  terminalDoorY: number
  sidewalkX: number
  sidewalkY: number
  turnSignal: -1 | 0 | 1
  accepts: ('CAR_SEDAN' | 'CAR_SUV' | 'TAXI_BLACK_CAB' | 'BUS_TFL' | 'COACH')[]
  label: string
}

export interface LandsideCrosswalkSpec {
  id: string
  zoneId: string
  x: number
  y: number
  halfSpan: number
  halfWidth: number
  walkNorthSouth: boolean
}

export interface LandsideParkingSpot extends Point {
  id: string
  zoneId: string
  heading: number
}

export interface LandsideLaneDef {
  id: string
  kind: LandsideRoadPath['kind']
  width: number
  loop: boolean
  allowHeavy: boolean
  points: Point[]
}

export interface LandsideRailStationStop {
  lineId: string
  stationId: string
  x: number
  y: number
  dwellMin: number
  dwellMax: number
}

export interface LandsideMapPack {
  roads: LandsideRoadPath[]
  lanes: LandsideLaneDef[]
  zones: LandsideZone[]
  buildings: LandsideBuilding[]
  railLines: LandsideRailLine[]
  railStops: LandsideRailStationStop[]
  curbStops: LandsideCurbStop[]
  crosswalks: LandsideCrosswalkSpec[]
  parkingSpots: LandsideParkingSpot[]
  pedestrianWalks: { id: string; zoneId: string; from: Point; to: Point }[]
}

function filletPolyline(raw: Point[], radius: number, closed: boolean, steps = 8): Point[] {
  const n = raw.length
  if (n < 3) return raw.map(p => ({ ...p }))
  const out: Point[] = []

  const startIdx = closed ? 0 : 1
  const endIdx = closed ? n : n - 1
  if (!closed) out.push({ ...raw[0] })

  for (let i = startIdx; i < endIdx; i++) {
    const a = raw[(i - 1 + n) % n]
    const b = raw[i]
    const c = raw[(i + 1) % n]

    const v1x = a.x - b.x
    const v1y = a.y - b.y
    const v2x = c.x - b.x
    const v2y = c.y - b.y
    const l1 = Math.hypot(v1x, v1y)
    const l2 = Math.hypot(v2x, v2y)
    if (l1 < 1e-3 || l2 < 1e-3) {
      out.push({ ...b })
      continue
    }
    const u1x = v1x / l1
    const u1y = v1y / l1
    const u2x = v2x / l2
    const u2y = v2y / l2
    const dot = Math.max(-0.9999, Math.min(0.9999, u1x * u2x + u1y * u2y))
    if (dot < -0.999) {
      out.push({ ...b })
      continue
    }
    const theta = Math.acos(dot)
    const halfTheta = theta * 0.5
    const maxTangent = Math.min(l1, l2) * 0.45
    const tanHalf = Math.tan(halfTheta)
    if (tanHalf < 1e-3) {
      out.push({ ...b })
      continue
    }
    const tangentDist = Math.min(radius / tanHalf, maxTangent)
    const effR = tangentDist * tanHalf

    const p1 = { x: b.x + u1x * tangentDist, y: b.y + u1y * tangentDist }
    const p2 = { x: b.x + u2x * tangentDist, y: b.y + u2y * tangentDist }

    const bx = u1x + u2x
    const by = u1y + u2y
    const bl = Math.hypot(bx, by)
    if (bl < 1e-4) {
      out.push({ ...b })
      continue
    }
    const sinHalf = Math.sin(halfTheta)
    const distToCenter = effR / Math.max(1e-4, sinHalf)
    const cx = b.x + (bx / bl) * distToCenter
    const cy = b.y + (by / bl) * distToCenter

    const a1 = Math.atan2(p1.y - cy, p1.x - cx)
    const a2 = Math.atan2(p2.y - cy, p2.x - cx)
    let diff = a2 - a1
    while (diff > Math.PI) diff -= Math.PI * 2
    while (diff < -Math.PI) diff += Math.PI * 2

    for (let s = 0; s <= steps; s++) {
      const ang = a1 + (diff * s) / steps
      out.push({
        x: Math.round((cx + Math.cos(ang) * effR) * 100) / 100,
        y: Math.round((cy + Math.sin(ang) * effR) * 100) / 100,
      })
    }
  }

  if (!closed) out.push({ ...raw[n - 1] })
  return dedupePoints(out)
}

function smoothStepS(p0: Point, p1: Point, axis: 'x' | 'y', steps = 14): Point[] {
  const pts: Point[] = []
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const s = 0.5 - 0.5 * Math.cos(Math.PI * t)
    if (axis === 'x') {
      pts.push({
        x: Math.round((p0.x + (p1.x - p0.x) * t) * 100) / 100,
        y: Math.round((p0.y + (p1.y - p0.y) * s) * 100) / 100,
      })
    } else {
      pts.push({
        x: Math.round((p0.x + (p1.x - p0.x) * s) * 100) / 100,
        y: Math.round((p0.y + (p1.y - p0.y) * t) * 100) / 100,
      })
    }
  }
  return pts
}

function circlePoints(cx: number, cy: number, radius: number, segments: number, clockwise: boolean): Point[] {
  const pts: Point[] = []
  for (let i = 0; i < segments; i++) {
    const ang = (i / segments) * Math.PI * 2 * (clockwise ? 1 : -1)
    pts.push({
      x: Math.round((cx + Math.sin(ang) * radius) * 100) / 100,
      y: Math.round((cy + Math.cos(ang) * radius) * 100) / 100,
    })
  }
  return pts
}

function dedupePoints(pts: Point[], minDist = 1.5): Point[] {
  const out: Point[] = []
  for (const p of pts) {
    const last = out[out.length - 1]
    if (!last || Math.hypot(p.x - last.x, p.y - last.y) >= minDist) out.push(p)
  }
  if (out.length > 2 && Math.hypot(out[0].x - out[out.length - 1].x, out[0].y - out[out.length - 1].y) < minDist) {
    out.pop()
  }
  return out
}

// ---------- Core Closed-Loop Vehicle Lanes (UK Left-Hand Drive) ----------

const innerLoopRaw: Point[] = [
  // South Perimeter EB slipping up to T4 Drop-Off Curb (y = -1456, flush beside T4-HEADHOUSE!)
  { x: -2050, y: -1559 },
  { x: -660, y: -1559 },
  ...smoothStepS({ x: -660, y: -1559 }, { x: -460, y: -1456 }, 'x', 14),
  { x: 520, y: -1456 },
  ...smoothStepS({ x: 520, y: -1456 }, { x: 720, y: -1559 }, 'x', 14),
  { x: 2040, y: -1559 },
  // East Connector NB slipping west to East Gateway / T2 Curb (x = +1998, flush beside EAST-CTA-HEADHOUSE!)
  { x: 2089, y: -1505 },
  { x: 2089, y: -220 },
  ...smoothStepS({ x: 2089, y: -220 }, { x: 1998, y: -95 }, 'y', 12),
  { x: 1998, y: 95 },
  ...smoothStepS({ x: 1998, y: 95 }, { x: 2089, y: 220 }, 'y', 12),
  { x: 2089, y: 805 },
  // Bath Road (A4) WB
  { x: 2040, y: 854 },
  { x: -2050, y: 854 },
  // West Connector SB slipping east to T5A Curb (x = -2006, flush beside T5A-HEADHOUSE!)
  { x: -2104, y: 805 },
  { x: -2104, y: 220 },
  ...smoothStepS({ x: -2104, y: 220 }, { x: -2006, y: 95 }, 'y', 12),
  { x: -2006, y: -95 },
  ...smoothStepS({ x: -2006, y: -95 }, { x: -2104, y: -220 }, 'y', 12),
  { x: -2104, y: -1505 },
]

const outerLoopRaw: Point[] = [
  { x: -2116, y: -1515 },
  { x: -2116, y: -210 },
  ...smoothStepS({ x: -2116, y: -210 }, { x: -2146, y: -95 }, 'y', 10),
  { x: -2146, y: 95 },
  ...smoothStepS({ x: -2146, y: 95 }, { x: -2116, y: 210 }, 'y', 10),
  { x: -2116, y: 815 },
  { x: -2060, y: 866 },
  { x: 2050, y: 866 },
  { x: 2101, y: 815 },
  { x: 2101, y: 210 },
  ...smoothStepS({ x: 2101, y: 210 }, { x: 2128, y: 95 }, 'y', 10),
  { x: 2128, y: -95 },
  ...smoothStepS({ x: 2128, y: -95 }, { x: 2101, y: -210 }, 'y', 10),
  { x: 2101, y: -1515 },
  { x: 2050, y: -1571 },
  { x: -2060, y: -1571 },
]

const westRoundaboutPts = circlePoints(-2080, 0, 42, 48, true)
const eastRoundaboutPts = circlePoints(2060, 0, 42, 48, true)

const innerLoopPts = filletPolyline(innerLoopRaw, 46, true, 8)
const outerLoopPts = filletPolyline(outerLoopRaw, 48, true, 8)

export const EGLL_LANDSIDE_LANES: LandsideLaneDef[] = [
  { id: 'perim-inner-ccw', kind: 'PERIMETER', width: 8.5, loop: true, allowHeavy: true, points: innerLoopPts },
  { id: 'perim-outer-cw', kind: 'PERIMETER', width: 8.5, loop: true, allowHeavy: true, points: outerLoopPts },
  { id: 'west-roundabout', kind: 'ROUNDABOUT', width: 9.0, loop: true, allowHeavy: true, points: westRoundaboutPts },
  { id: 'east-roundabout', kind: 'ROUNDABOUT', width: 9.0, loop: true, allowHeavy: true, points: eastRoundaboutPts },
]

// ---------- Visual Roads (incl. M4 Spur, Main Heathrow Tunnel, M25 J14 Spur) ----------

export const EGLL_LANDSIDE_ROADS: LandsideRoadPath[] = [
  // Southern Perimeter Road (A30 link)
  {
    id: 'south-perim-eb',
    kind: 'PERIMETER',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: [{ x: -2150, y: -1559 }, { x: 2150, y: -1559 }],
  },
  {
    id: 'south-perim-wb',
    kind: 'PERIMETER',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: [{ x: 2150, y: -1571 }, { x: -2150, y: -1571 }],
  },
  // Northern Bath Road (A4)
  {
    id: 'bath-road-wb',
    kind: 'BOULEVARD',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: [{ x: 2320, y: 854 }, { x: -2320, y: 854 }],
  },
  {
    id: 'bath-road-eb',
    kind: 'BOULEVARD',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: [{ x: -2320, y: 866 }, { x: 2320, y: 866 }],
  },
  // M4 Spur (J4) Surface Approach (north of Bath Road & tunnel portal)
  {
    id: 'm4-spur-sb',
    kind: 'BOULEVARD',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: filletPolyline([
      { x: 204, y: 1110 },
      { x: 162, y: 970 },
      { x: 162, y: 785 },
    ], 42, false, 8),
  },
  {
    id: 'm4-spur-nb',
    kind: 'BOULEVARD',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: filletPolyline([
      { x: 146, y: 785 },
      { x: 146, y: 970 },
      { x: 188, y: 1110 },
    ], 42, false, 8),
  },
  // Main Heathrow Airport Tunnel (subterranean under Runway 27R, Taxiway A & T3N into CTA!)
  {
    id: 'main-tunnel-sb',
    kind: 'APPROACH',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    underground: true,
    points: [{ x: 162, y: 785 }, { x: 162, y: 88 }],
  },
  {
    id: 'main-tunnel-nb',
    kind: 'APPROACH',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    underground: true,
    points: [{ x: 146, y: 88 }, { x: 146, y: 785 }],
  },
  // CTA Bus Station Plaza Forecourt Connector (surface, between Central Bus Station and tunnel mouth)
  {
    id: 'cta-bus-plaza-road',
    kind: 'CURB_LANE',
    width: 8.0,
    lanes: 1,
    oneWay: true,
    points: [
      { x: 76, y: 19 },
      { x: 232, y: 19 },
    ],
  },
  // M25 J14 / A3044 Airport Way Western Spur
  {
    id: 'm25-spur-eb',
    kind: 'BOULEVARD',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: [{ x: -2360, y: -6 }, { x: -2146, y: -6 }],
  },
  {
    id: 'm25-spur-wb',
    kind: 'BOULEVARD',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: [{ x: -2146, y: 6 }, { x: -2360, y: 6 }],
  },
  // West T5 & East Gateway N-S perimeter ribbons
  {
    id: 'west-conn-sb',
    kind: 'APPROACH',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: innerLoopPts.filter(p => p.x <= -1990 && p.y > -1520 && p.y < 820),
  },
  {
    id: 'west-conn-nb',
    kind: 'APPROACH',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: outerLoopPts.filter(p => p.x <= -2105 && p.y > -1525 && p.y < 825),
  },
  {
    id: 'east-conn-nb',
    kind: 'APPROACH',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: innerLoopPts.filter(p => p.x >= 1985 && p.y > -1520 && p.y < 820),
  },
  {
    id: 'east-conn-sb',
    kind: 'APPROACH',
    width: 8.5,
    lanes: 1,
    oneWay: true,
    points: outerLoopPts.filter(p => p.x >= 2090 && p.y > -1525 && p.y < 825),
  },
  // T4 Drop-Off Forecourt Slip Road & Curb Lane (flush with T4-HEADHOUSE facade!)
  {
    id: 't4-curb-lane',
    kind: 'CURB_LANE',
    width: 9.5,
    lanes: 1,
    oneWay: true,
    points: [
      ...smoothStepS({ x: -660, y: -1559 }, { x: -460, y: -1456 }, 'x', 14),
      { x: 520, y: -1456 },
      ...smoothStepS({ x: 520, y: -1456 }, { x: 720, y: -1559 }, 'x', 14),
    ],
  },
  // Roundabouts
  {
    id: 'west-roundabout-road',
    kind: 'ROUNDABOUT',
    width: 9.0,
    lanes: 1,
    oneWay: true,
    points: [...westRoundaboutPts, westRoundaboutPts[0]],
  },
  {
    id: 'east-roundabout-road',
    kind: 'ROUNDABOUT',
    width: 9.0,
    lanes: 1,
    oneWay: true,
    points: [...eastRoundaboutPts, eastRoundaboutPts[0]],
  },
  // Roundabout approach links
  { id: 'west-rbt-link-curb', kind: 'APPROACH', width: 8.0, lanes: 1, oneWay: false, points: [{ x: -2038, y: 0 }, { x: -2006, y: 0 }] },
  {
    id: 'west-rbt-link-north',
    kind: 'APPROACH',
    width: 8.0,
    lanes: 1,
    oneWay: false,
    points: filletPolyline([{ x: -2080, y: 42 }, { x: -2080, y: 120 }, { x: -2104, y: 165 }], 24, false, 6),
  },
  {
    id: 'west-rbt-link-south',
    kind: 'APPROACH',
    width: 8.0,
    lanes: 1,
    oneWay: false,
    points: filletPolyline([{ x: -2080, y: -42 }, { x: -2080, y: -120 }, { x: -2104, y: -165 }], 24, false, 6),
  },
  { id: 'east-rbt-link-curb', kind: 'APPROACH', width: 8.0, lanes: 1, oneWay: false, points: [{ x: 2018, y: 0 }, { x: 1998, y: 0 }] },
  {
    id: 'east-rbt-link-north',
    kind: 'APPROACH',
    width: 8.0,
    lanes: 1,
    oneWay: false,
    points: filletPolyline([{ x: 2060, y: 42 }, { x: 2060, y: 120 }, { x: 2089, y: 165 }], 24, false, 6),
  },
  {
    id: 'east-rbt-link-south',
    kind: 'APPROACH',
    width: 8.0,
    lanes: 1,
    oneWay: false,
    points: filletPolyline([{ x: 2060, y: -42 }, { x: 2060, y: -120 }, { x: 2089, y: -165 }], 24, false, 6),
  },
  // Car Park Aisles (surface Short-Stay P1, T5 P2, CTA P3, T5 Business)
  { id: 't4-carpark-aisle', kind: 'CARPARK_AISLE', width: 6.5, lanes: 2, oneWay: false, points: [{ x: 130, y: -1506 }, { x: 470, y: -1506 }] },
  { id: 't4-carpark-entry', kind: 'CARPARK_AISLE', width: 6.5, lanes: 1, oneWay: false, points: [{ x: 120, y: -1506 }, { x: 96, y: -1506 }, { x: 96, y: -1559 }] },
  { id: 't4-carpark-exit', kind: 'CARPARK_AISLE', width: 6.5, lanes: 1, oneWay: false, points: [{ x: 480, y: -1506 }, { x: 504, y: -1506 }, { x: 504, y: -1456 }] },
  { id: 't5-carpark-aisle', kind: 'CARPARK_AISLE', width: 6.0, lanes: 2, oneWay: false, points: [{ x: -2062, y: -258 }, { x: -1998, y: -258 }] },
  { id: 'east-carpark-aisle', kind: 'CARPARK_AISLE', width: 6.0, lanes: 2, oneWay: false, points: [{ x: 1994, y: -258 }, { x: 2058, y: -258 }] },
  { id: 't5-biz-aisle', kind: 'CARPARK_AISLE', width: 6.0, lanes: 2, oneWay: false, points: [{ x: -2300, y: -332 }, { x: -2220, y: -332 }] },
]

// ---------- Authentic Heathrow Landside Buildings ----------

export const EGLL_LANDSIDE_BUILDINGS: LandsideBuilding[] = [
  // 1. Terminal 5 West Landside Complex
  {
    id: 'T5A-HEADHOUSE',
    label: 'TERMINAL 5A',
    subtitle: 'MAIN DEPARTURES & ARRIVALS HALL',
    kind: 'TERMINAL_HEADHOUSE',
    x: -1967,
    y: 0,
    width: 56,
    depth: 240,
    levels: 5,
    accent: '#5aa5d9',
    linkedTerminal: 'Terminal 5A',
  },
  {
    id: 'T5-RAIL-STATION',
    label: 'T5 STATION',
    subtitle: 'HEX · ELIZABETH · PICCADILLY',
    kind: 'RAIL_STATION',
    x: -1967,
    y: 152,
    width: 54,
    depth: 54,
    levels: 2,
    accent: '#6950a1',
    linkedTerminal: 'Terminal 5A',
  },
  {
    id: 'POD-STN-T5A',
    label: 'T5A POD',
    subtitle: 'ULTra PRT TERMINAL STOP',
    kind: 'POD_STATION',
    x: -1967,
    y: -148,
    width: 54,
    depth: 42,
    levels: 2,
    accent: '#0ea5e9',
    linkedTerminal: 'Terminal 5A',
  },
  {
    id: 'T5-MSCP',
    label: 'T5 SHORT STAY',
    subtitle: 'MSCP P5 · 4 LEVELS',
    kind: 'CARPARK_MSCP',
    x: -2030,
    y: 262,
    width: 76,
    depth: 60,
    levels: 4,
    accent: '#5aa5d9',
  },
  {
    id: 'HOTEL-SOFITEL',
    label: 'SOFITEL T5',
    subtitle: 'TERMINAL 5 HOTEL',
    kind: 'HOTEL',
    x: -2026,
    y: 392,
    width: 72,
    depth: 94,
    levels: 5,
    accent: '#c99b63',
  },
  {
    id: 'POD-STN-BIZ',
    label: 'BIZ POD',
    subtitle: 'T5 BUSINESS CAR PARK PRT',
    kind: 'POD_STATION',
    x: -2258,
    y: -260,
    width: 64,
    depth: 44,
    levels: 1,
    accent: '#0ea5e9',
  },

  // 2. Central Terminal Area (CTA) — collision-free pockets between airside buildings!
  {
    id: 'CTA-RAIL-STATION',
    label: 'HEATHROW CENTRAL',
    subtitle: 'HEX · ELIZABETH · PICCADILLY',
    kind: 'RAIL_STATION',
    x: -180,
    y: 52,
    width: 120,
    depth: 42,
    levels: 2,
    accent: '#6950a1',
    linkedTerminal: 'Terminal 3N',
  },
  {
    id: 'CTA-BUS-STATION',
    label: 'CENTRAL BUS STN',
    subtitle: 'TfL · NATIONAL EXPRESS COACH',
    kind: 'BUS_STATION',
    x: 154,
    y: 46,
    width: 156,
    depth: 44,
    levels: 1,
    accent: '#c8102e',
    linkedTerminal: 'Terminal 3N',
  },
  {
    id: 'CTA-CONTROL-PLAZA',
    label: 'COMPASS CENTRE',
    subtitle: 'CTA PLAZA & T2 LINK',
    kind: 'CONTROL_PLAZA',
    x: 910,
    y: 46,
    width: 124,
    depth: 40,
    levels: 3,
    accent: '#58b89d',
    linkedTerminal: 'Terminal 2',
  },
  {
    id: 'CTA-MSCP-T3',
    label: 'T3 SHORT STAY',
    subtitle: 'MSCP P3 · 5 LEVELS',
    kind: 'CARPARK_MSCP',
    x: -915,
    y: -48,
    width: 140,
    depth: 42,
    levels: 5,
    accent: '#c99b63',
    linkedTerminal: 'Terminal 3S',
  },
  {
    id: 'CTA-MSCP-T2',
    label: 'T2 SHORT STAY',
    subtitle: 'MSCP P2 · 5 LEVELS',
    kind: 'CARPARK_MSCP',
    x: 910,
    y: -48,
    width: 148,
    depth: 42,
    levels: 5,
    accent: '#58b89d',
    linkedTerminal: 'Terminal 2B',
  },

  // 3. East Gateway / T2 Plaza Headhouse (bolts flush onto East Drop-Off, Bus Bay & Doors!)
  {
    id: 'EAST-CTA-HEADHOUSE',
    label: 'EAST GATEWAY · T2',
    subtitle: 'QUEEN’S PLAZA & M4 LINK',
    kind: 'TERMINAL_HEADHOUSE',
    x: 1956,
    y: 0,
    width: 54,
    depth: 230,
    levels: 4,
    accent: '#58b89d',
    linkedTerminal: 'Terminal 2',
  },

  // 4. Terminal 4 South Landside Complex (bolts flush onto T4 Drop-Off, Taxi, Bus & Doors!)
  {
    id: 'T4-HEADHOUSE',
    label: 'TERMINAL 4',
    subtitle: 'DEPARTURES & ARRIVALS FORECOURT',
    kind: 'TERMINAL_HEADHOUSE',
    x: -50,
    y: -1427,
    width: 760,
    depth: 30,
    levels: 4,
    accent: '#9a86c4',
    linkedTerminal: 'Terminal 4',
  },
  {
    id: 'T4-MSCP',
    label: 'T4 SHORT STAY',
    subtitle: 'MSCP P4 · 4 LEVELS',
    kind: 'CARPARK_MSCP',
    x: -245,
    y: -1506,
    width: 120,
    depth: 42,
    levels: 4,
    accent: '#9a86c4',
    linkedTerminal: 'Terminal 4',
  },
  {
    id: 'T4-RAIL-STATION',
    label: 'T4 STATION',
    subtitle: 'ELIZABETH · PICCADILLY',
    kind: 'RAIL_STATION',
    x: -65,
    y: -1506,
    width: 92,
    depth: 40,
    levels: 2,
    accent: '#0019a8',
    linkedTerminal: 'Terminal 4',
  },

  // 5. Bath Road (A4) Airport Hotels & Bus Stop Shelters
  {
    id: 'HOTEL-RADISSON',
    label: 'RADISSON BLU',
    subtitle: 'BATH ROAD AIRPORT HOTEL',
    kind: 'HOTEL',
    x: -1360,
    y: 958,
    width: 128,
    depth: 50,
    levels: 5,
    accent: '#38bdf8',
  },
  {
    id: 'HOTEL-RENAISSANCE',
    label: 'RENAISSANCE',
    subtitle: 'HEATHROW · BATH ROAD',
    kind: 'HOTEL',
    x: -740,
    y: 958,
    width: 148,
    depth: 52,
    levels: 5,
    accent: '#c99b63',
  },
  {
    id: 'HOTEL-PREMIER',
    label: 'PREMIER INN',
    subtitle: 'BATH ROAD · T2 / T3',
    kind: 'HOTEL',
    x: -260,
    y: 958,
    width: 118,
    depth: 48,
    levels: 4,
    accent: '#a855f7',
  },
  {
    id: 'HOTEL-MARRIOTT',
    label: 'MARRIOTT',
    subtitle: 'HEATHROW · BATH ROAD',
    kind: 'HOTEL',
    x: 780,
    y: 958,
    width: 148,
    depth: 52,
    levels: 5,
    accent: '#ef4444',
  },
  {
    id: 'BATH-BUS-W',
    label: 'BATH RD W',
    subtitle: 'TfL BUS SHELTER',
    kind: 'BUS_STATION',
    x: -240,
    y: 839,
    width: 52,
    depth: 10,
    levels: 1,
    accent: '#c8102e',
  },
  {
    id: 'BATH-BUS-E',
    label: 'BATH RD E',
    subtitle: 'TfL BUS SHELTER',
    kind: 'BUS_STATION',
    x: 240,
    y: 881,
    width: 52,
    depth: 10,
    levels: 1,
    accent: '#c8102e',
  },
]

// ---------- Heathrow Rail Network (HEX, Elizabeth, Piccadilly, ULTra POD) ----------

const podGuidewayPts = filletPolyline([
  { x: -2258, y: -260 },
  { x: -2258, y: -166 },
  { x: -2175, y: -166 },
  ...smoothStepS({ x: -2175, y: -166 }, { x: -2060, y: -148 }, 'x', 10),
  { x: -1967, y: -148 },
], 34, false, 8)

const hexPts = filletPolyline([
  { x: 2360, y: 52 },
  { x: -180, y: 52 },
  { x: -1650, y: 52 },
  ...smoothStepS({ x: -1650, y: 52 }, { x: -1840, y: 152 }, 'x', 12),
  { x: -1967, y: 152 },
], 48, false, 8)

const elizabethPts = filletPolyline([
  { x: 2360, y: 44 },
  { x: -180, y: 44 },
  { x: -1650, y: 44 },
  ...smoothStepS({ x: -1650, y: 44 }, { x: -1840, y: 144 }, 'x', 12),
  { x: -1967, y: 144 },
], 48, false, 8)

const elizabethT4Pts = filletPolyline([
  { x: -180, y: 44 },
  { x: -180, y: -1360 },
  { x: -65, y: -1506 },
], 65, false, 10)

const piccadillyLoopPts = filletPolyline([
  { x: 2360, y: -1506 },
  { x: -65, y: -1506 },
  { x: -1967, y: -1506 },
  { x: -1967, y: 160 },
  { x: -180, y: 60 },
  { x: 2360, y: 60 },
], 85, false, 10)

export const EGLL_RAIL_LINES: LandsideRailLine[] = [
  {
    id: 'rail-hex',
    name: 'Heathrow Express',
    kind: 'HEATHROW_EXPRESS',
    color: '#1e3a8a',
    underground: true,
    points: hexPts,
  },
  {
    id: 'rail-elizabeth',
    name: 'Elizabeth Line',
    kind: 'ELIZABETH_LINE',
    color: '#6950a1',
    underground: true,
    points: elizabethPts,
  },
  {
    id: 'rail-elizabeth-t4',
    name: 'Elizabeth Line (T4)',
    kind: 'ELIZABETH_LINE',
    color: '#6950a1',
    underground: true,
    points: elizabethT4Pts,
  },
  {
    id: 'rail-piccadilly',
    name: 'Piccadilly Line Loop',
    kind: 'PICCADILLY_LINE',
    color: '#0019a8',
    underground: true,
    points: piccadillyLoopPts,
  },
  {
    id: 'rail-pod-t5',
    name: 'T5 ULTra POD PRT',
    kind: 'ULTA_POD',
    color: '#0ea5e9',
    underground: false,
    points: podGuidewayPts,
  },
]

export const EGLL_RAIL_STOPS: LandsideRailStationStop[] = [
  { lineId: 'rail-hex', stationId: 'CTA-RAIL-STATION', x: -180, y: 52, dwellMin: 16, dwellMax: 24 },
  { lineId: 'rail-hex', stationId: 'T5-RAIL-STATION', x: -1967, y: 152, dwellMin: 18, dwellMax: 26 },
  { lineId: 'rail-elizabeth', stationId: 'CTA-RAIL-STATION', x: -180, y: 44, dwellMin: 16, dwellMax: 22 },
  { lineId: 'rail-elizabeth', stationId: 'T5-RAIL-STATION', x: -1967, y: 144, dwellMin: 18, dwellMax: 24 },
  { lineId: 'rail-elizabeth-t4', stationId: 'CTA-RAIL-STATION', x: -180, y: 44, dwellMin: 16, dwellMax: 22 },
  { lineId: 'rail-elizabeth-t4', stationId: 'T4-RAIL-STATION', x: -65, y: -1506, dwellMin: 18, dwellMax: 26 },
  { lineId: 'rail-piccadilly', stationId: 'T4-RAIL-STATION', x: -65, y: -1506, dwellMin: 18, dwellMax: 24 },
  { lineId: 'rail-piccadilly', stationId: 'T5-RAIL-STATION', x: -1967, y: 160, dwellMin: 18, dwellMax: 26 },
  { lineId: 'rail-piccadilly', stationId: 'CTA-RAIL-STATION', x: -180, y: 60, dwellMin: 16, dwellMax: 22 },
  { lineId: 'rail-pod-t5', stationId: 'POD-STN-BIZ', x: -2258, y: -260, dwellMin: 8, dwellMax: 12 },
  { lineId: 'rail-pod-t5', stationId: 'POD-STN-T5A', x: -1967, y: -148, dwellMin: 8, dwellMax: 12 },
]

// ---------- Zones: Grass, Islands, Ponds, Car Parks, Sidewalks, Doors, Bays, Crosswalks, Trees ----------

const TREE_ZONES: LandsideZone[] = []
function addTreeRow(prefix: string, pts: { x: number; y: number; r: number }[]) {
  pts.forEach((t, i) => {
    TREE_ZONES.push({ id: `${prefix}-${i + 1}`, kind: 'TREE', x: t.x, y: t.y, radius: t.r })
  })
}

const bathNorthTrees: { x: number; y: number; r: number }[] = []
for (let x = -1960; x <= 1960; x += 140) {
  // Leave clear corridor for M4 Spur (x=110..210)
  if (x < 95 || x > 225) {
    bathNorthTrees.push({ x, y: 896 + (Math.abs(x) % 280 === 0 ? 4 : -4), r: 10 + (Math.abs(x) % 4) })
  }
  const sx = x + 70
  if (sx < -280 || sx > -200) {
    if (sx < 95 || sx > 225) {
      bathNorthTrees.push({ x: sx, y: 820 + (Math.abs(x) % 280 === 0 ? -3 : 3), r: 8.5 + (Math.abs(x + 30) % 3) })
    }
  }
}
addTreeRow('TREE-BATH', bathNorthTrees)

const southTrees: { x: number; y: number; r: number }[] = []
for (let x = -1950; x <= 1950; x += 160) {
  southTrees.push({ x, y: -1604 + (Math.abs(x) % 320 === 0 ? -4 : 4), r: 10.5 + (Math.abs(x) % 3) })
}
// T4 central lawn trees (strictly outside T4-MSCP [-305..-185] and T4-RAIL-STATION [-111..-19])
for (const x of [-385, -342, 16, 48]) {
  southTrees.push({ x, y: -1506, r: 9 })
}
addTreeRow('TREE-SOUTH', southTrees)

addTreeRow('TREE-WEST', [
  { x: -2080, y: 0, r: 12 },
  { x: -2098, y: 12, r: 7.5 },
  { x: -2062, y: -12, r: 7.5 },
  { x: -2176, y: -120, r: 11 },
  { x: -2176, y: 120, r: 11 },
  { x: -2166, y: -320, r: 10 },
  { x: -2166, y: 320, r: 10 },
  { x: -2166, y: -620, r: 10.5 },
  { x: -2166, y: 620, r: 10.5 },
])
addTreeRow('TREE-EAST', [
  { x: 2060, y: 0, r: 12 },
  { x: 2042, y: 12, r: 7.5 },
  { x: 2078, y: -12, r: 7.5 },
  { x: 2158, y: -120, r: 11 },
  { x: 2158, y: 0, r: 12 },
  { x: 2158, y: 120, r: 11 },
  { x: 2154, y: -320, r: 10 },
  { x: 2154, y: 320, r: 10 },
  { x: 2154, y: -620, r: 10.5 },
  { x: 2154, y: 620, r: 10.5 },
])

export const EGLL_LANDSIDE_ZONES: LandsideZone[] = [
  // Landscaped outer verges
  { id: 'GRASS-NORTH-VERGE', kind: 'GRASS_FIELD', x: 0, y: 924, width: 4640, depth: 80 },
  { id: 'GRASS-SOUTH-VERGE', kind: 'GRASS_FIELD', x: 0, y: -1618, width: 4320, depth: 62 },

  // Planted grass islands
  { id: 'ISLAND-WEST-RBT', kind: 'GRASS_ISLAND', x: -2080, y: 0, radius: 34, label: 'T5 PLAZA' },
  { id: 'ISLAND-EAST-RBT', kind: 'GRASS_ISLAND', x: 2060, y: 0, radius: 34, label: 'CTA PLAZA' },
  { id: 'ISLAND-T4-LAWN', kind: 'GRASS_ISLAND', x: -170, y: -1506, width: 480, depth: 52 },
  { id: 'ISLAND-BATH-MEDIAN', kind: 'GRASS_ISLAND', x: 0, y: 860, width: 4320, depth: 3.5 },
  { id: 'ISLAND-SOUTH-MEDIAN', kind: 'GRASS_ISLAND', x: 0, y: -1565, width: 3960, depth: 3.5 },

  // Retention ponds (outside airfield fence)
  { id: 'POND-SW', kind: 'POND', x: -2215, y: -1480, radius: 44, label: 'SW RETENTION' },
  { id: 'POND-SE', kind: 'POND', x: 2200, y: -1480, radius: 46, label: 'SE RETENTION' },
  { id: 'POND-NW', kind: 'POND', x: -1820, y: 948, radius: 38, label: 'NW BASIN' },
  { id: 'POND-NE', kind: 'POND', x: 1780, y: 948, radius: 40, label: 'NE BASIN' },

  // Surface short-stay car parks (all cleanly clear of perimeter roads!)
  { id: 'CARPARK-T4', kind: 'CARPARK', x: 300, y: -1506, width: 360, depth: 58, label: 'SHORT STAY P1' },
  { id: 'CARPARK-T5', kind: 'CARPARK', x: -2030, y: -258, width: 76, depth: 54, label: 'T5 P2' },
  { id: 'CARPARK-EAST', kind: 'CARPARK', x: 2026, y: -258, width: 76, depth: 54, label: 'CTA P3' },
  { id: 'CARPARK-T5-BIZ', kind: 'CARPARK', x: -2260, y: -332, width: 88, depth: 58, label: 'T5 BUSINESS' },

  // Sidewalks flush along terminal headhouses
  { id: 'SW-T4-MAIN', kind: 'SIDEWALK', x: -10, y: -1446, width: 920, depth: 9 },
  { id: 'SW-T4-PARK', kind: 'SIDEWALK', x: 300, y: -1472, width: 356, depth: 8 },
  { id: 'SW-T5-MAIN', kind: 'SIDEWALK', x: -1999, y: 0, width: 8, depth: 240 },
  { id: 'SW-EAST-MAIN', kind: 'SIDEWALK', x: 1987, y: 0, width: 8, depth: 230 },
  { id: 'SW-CTA-BUS', kind: 'SIDEWALK', x: 154, y: 23, width: 156, depth: 6 },
  { id: 'SW-BATH-NORTH', kind: 'SIDEWALK', x: 0, y: 878, width: 920, depth: 8 },
  { id: 'SW-BATH-SOUTH', kind: 'SIDEWALK', x: 0, y: 842, width: 920, depth: 8 },

  // Terminal doors bolted flush onto building facades (0m gap!)
  { id: 'DOOR-T4-1', kind: 'TERMINAL_DOOR', x: -340, y: -1441, width: 16, depth: 6, heading: Math.PI },
  { id: 'DOOR-T4-2', kind: 'TERMINAL_DOOR', x: -180, y: -1441, width: 16, depth: 6, heading: Math.PI },
  { id: 'DOOR-T4-3', kind: 'TERMINAL_DOOR', x: -20, y: -1441, width: 16, depth: 6, heading: Math.PI },
  { id: 'DOOR-T4-4', kind: 'TERMINAL_DOOR', x: 140, y: -1441, width: 16, depth: 6, heading: Math.PI },
  { id: 'DOOR-T4-5', kind: 'TERMINAL_DOOR', x: 300, y: -1441, width: 16, depth: 6, heading: Math.PI },
  { id: 'DOOR-T5-1', kind: 'TERMINAL_DOOR', x: -1995, y: -48, width: 6, depth: 14, heading: -Math.PI / 2 },
  { id: 'DOOR-T5-2', kind: 'TERMINAL_DOOR', x: -1995, y: 0, width: 6, depth: 14, heading: -Math.PI / 2 },
  { id: 'DOOR-T5-3', kind: 'TERMINAL_DOOR', x: -1995, y: 48, width: 6, depth: 14, heading: -Math.PI / 2 },
  { id: 'DOOR-EAST-1', kind: 'TERMINAL_DOOR', x: 1983, y: -48, width: 6, depth: 14, heading: Math.PI / 2 },
  { id: 'DOOR-EAST-2', kind: 'TERMINAL_DOOR', x: 1983, y: 0, width: 6, depth: 14, heading: Math.PI / 2 },
  { id: 'DOOR-EAST-3', kind: 'TERMINAL_DOOR', x: 1983, y: 48, width: 6, depth: 14, heading: Math.PI / 2 },
  { id: 'DOOR-CTA-BUS', kind: 'TERMINAL_DOOR', x: 154, y: 24, width: 18, depth: 5, heading: Math.PI },

  // Drop-off zones & bus bays (ALL <= 10m from parent TERMINAL_HEADHOUSE or BUS_STATION!)
  { id: 'BAY-T4-TAXI', kind: 'DROP_OFF', x: -350, y: -1451, width: 110, depth: 6, label: 'TAXI' },
  { id: 'BAY-T4-DROP', kind: 'DROP_OFF', x: -140, y: -1451, width: 180, depth: 6, label: 'DROP OFF' },
  { id: 'BAY-T4-BUS', kind: 'BUS_BAY', x: 85, y: -1451, width: 96, depth: 6, label: 'BUS' },
  { id: 'BAY-T5-DROP', kind: 'DROP_OFF', x: -2001, y: 38, width: 6, depth: 64, label: 'DROP OFF' },
  { id: 'BAY-T5-BUS', kind: 'BUS_BAY', x: -2001, y: -38, width: 6, depth: 56, label: 'BUS' },
  { id: 'BAY-EAST-DROP', kind: 'DROP_OFF', x: 1993, y: -38, width: 6, depth: 64, label: 'DROP OFF' },
  { id: 'BAY-EAST-BUS', kind: 'BUS_BAY', x: 1993, y: 38, width: 6, depth: 56, label: 'BUS' },
  { id: 'BAY-CTA-BUS', kind: 'BUS_BAY', x: 154, y: 19, width: 112, depth: 6, label: 'BUS' },
  { id: 'BAY-BATH-W', kind: 'BUS_BAY', x: -240, y: 849, width: 46, depth: 6, label: 'BUS' },
  { id: 'BAY-BATH-E', kind: 'BUS_BAY', x: 240, y: 871, width: 46, depth: 6, label: 'BUS' },

  // UK Zebra Crosswalks
  { id: 'XWALK-T4-W', kind: 'CROSSWALK', x: -290, y: -1456, width: 10, depth: 11, heading: 0 },
  { id: 'XWALK-T4-M', kind: 'CROSSWALK', x: -110, y: -1456, width: 10, depth: 11, heading: 0 },
  { id: 'XWALK-T4-E', kind: 'CROSSWALK', x: 190, y: -1456, width: 10, depth: 11, heading: 0 },
  { id: 'XWALK-T5', kind: 'CROSSWALK', x: -2006, y: 0, width: 11, depth: 10, heading: Math.PI / 2 },
  { id: 'XWALK-EAST', kind: 'CROSSWALK', x: 1998, y: 0, width: 11, depth: 10, heading: Math.PI / 2 },
  { id: 'XWALK-BATH', kind: 'CROSSWALK', x: -195, y: 860, width: 10, depth: 22, heading: 0 },

  ...TREE_ZONES,
]

// ---------- Operational Curb Stops, Crosswalks & Parking Stalls ----------

export const EGLL_CURB_STOPS: LandsideCurbStop[] = [
  {
    id: 'STOP-T4-TAXI',
    laneId: 'perim-inner-ccw',
    x: -350,
    y: -1456,
    zoneId: 'BAY-T4-TAXI',
    terminalDoorX: -340,
    terminalDoorY: -1441,
    sidewalkX: -340,
    sidewalkY: -1446,
    turnSignal: -1,
    accepts: ['TAXI_BLACK_CAB'],
    label: 'T4 Taxi Rank',
  },
  {
    id: 'STOP-T4-DROP',
    laneId: 'perim-inner-ccw',
    x: -145,
    y: -1456,
    zoneId: 'BAY-T4-DROP',
    terminalDoorX: -180,
    terminalDoorY: -1441,
    sidewalkX: -145,
    sidewalkY: -1446,
    turnSignal: -1,
    accepts: ['CAR_SEDAN', 'CAR_SUV', 'TAXI_BLACK_CAB'],
    label: 'T4 Drop-Off',
  },
  {
    id: 'STOP-T4-BUS',
    laneId: 'perim-inner-ccw',
    x: 85,
    y: -1456,
    zoneId: 'BAY-T4-BUS',
    terminalDoorX: 140,
    terminalDoorY: -1441,
    sidewalkX: 85,
    sidewalkY: -1446,
    turnSignal: -1,
    accepts: ['BUS_TFL', 'COACH'],
    label: 'T4 Bus Bay',
  },
  {
    id: 'STOP-EAST-DROP',
    laneId: 'perim-inner-ccw',
    x: 1998,
    y: -38,
    zoneId: 'BAY-EAST-DROP',
    terminalDoorX: 1983,
    terminalDoorY: -48,
    sidewalkX: 1987,
    sidewalkY: -38,
    turnSignal: -1,
    accepts: ['CAR_SEDAN', 'CAR_SUV', 'TAXI_BLACK_CAB'],
    label: 'CTA Drop-Off',
  },
  {
    id: 'STOP-EAST-BUS',
    laneId: 'perim-inner-ccw',
    x: 1998,
    y: 38,
    zoneId: 'BAY-EAST-BUS',
    terminalDoorX: 1983,
    terminalDoorY: 48,
    sidewalkX: 1987,
    sidewalkY: 38,
    turnSignal: -1,
    accepts: ['BUS_TFL', 'COACH'],
    label: 'CTA Bus Bay',
  },
  {
    id: 'STOP-BATH-WB',
    laneId: 'perim-inner-ccw',
    x: -240,
    y: 854,
    zoneId: 'BAY-BATH-W',
    terminalDoorX: -240,
    terminalDoorY: 842,
    sidewalkX: -240,
    sidewalkY: 842,
    turnSignal: -1,
    accepts: ['BUS_TFL', 'COACH'],
    label: 'Bath Rd West Stop',
  },
  {
    id: 'STOP-BATH-EB',
    laneId: 'perim-outer-cw',
    x: 240,
    y: 866,
    zoneId: 'BAY-BATH-E',
    terminalDoorX: 240,
    terminalDoorY: 878,
    sidewalkX: 240,
    sidewalkY: 878,
    turnSignal: -1,
    accepts: ['BUS_TFL', 'COACH'],
    label: 'Bath Rd East Stop',
  },
  {
    id: 'STOP-T5-DROP',
    laneId: 'perim-inner-ccw',
    x: -2006,
    y: 38,
    zoneId: 'BAY-T5-DROP',
    terminalDoorX: -1995,
    terminalDoorY: 48,
    sidewalkX: -1999,
    sidewalkY: 38,
    turnSignal: -1,
    accepts: ['CAR_SEDAN', 'CAR_SUV', 'TAXI_BLACK_CAB'],
    label: 'T5 Drop-Off',
  },
  {
    id: 'STOP-T5-BUS',
    laneId: 'perim-inner-ccw',
    x: -2006,
    y: -38,
    zoneId: 'BAY-T5-BUS',
    terminalDoorX: -1995,
    terminalDoorY: -48,
    sidewalkX: -1999,
    sidewalkY: -38,
    turnSignal: -1,
    accepts: ['BUS_TFL', 'COACH'],
    label: 'T5 Bus Bay',
  },
]

export const EGLL_CROSSWALKS: LandsideCrosswalkSpec[] = [
  { id: 'CW-T4-W', zoneId: 'XWALK-T4-W', x: -290, y: -1456, halfSpan: 11, halfWidth: 6, walkNorthSouth: true },
  { id: 'CW-T4-M', zoneId: 'XWALK-T4-M', x: -110, y: -1456, halfSpan: 11, halfWidth: 6, walkNorthSouth: true },
  { id: 'CW-T4-E', zoneId: 'XWALK-T4-E', x: 190, y: -1456, halfSpan: 11, halfWidth: 6, walkNorthSouth: true },
  { id: 'CW-T5', zoneId: 'XWALK-T5', x: -2006, y: 0, halfSpan: 10, halfWidth: 6, walkNorthSouth: false },
  { id: 'CW-EAST', zoneId: 'XWALK-EAST', x: 1998, y: 0, halfSpan: 10, halfWidth: 6, walkNorthSouth: false },
  { id: 'CW-BATH', zoneId: 'XWALK-BATH', x: -195, y: 860, halfSpan: 15, halfWidth: 6, walkNorthSouth: true },
]

// 28 crisp parked cars across T4 P1, T5 P2, CTA P3, and T5 Business Car Park
export const EGLL_PARKING_SPOTS: LandsideParkingSpot[] = [
  ...[160, 210, 260, 310, 370, 425].map((x, i) => ({ id: `PK-T4-N${i + 1}`, zoneId: 'CARPARK-T4', x, y: -1490, heading: Math.PI })),
  ...[175, 225, 275, 325, 385, 440].map((x, i) => ({ id: `PK-T4-S${i + 1}`, zoneId: 'CARPARK-T4', x, y: -1522, heading: 0 })),
  ...[-2052, -2030, -2008].map((x, i) => ({ id: `PK-T5-N${i + 1}`, zoneId: 'CARPARK-T5', x, y: -244, heading: Math.PI })),
  ...[-2052, -2030, -2008].map((x, i) => ({ id: `PK-T5-S${i + 1}`, zoneId: 'CARPARK-T5', x, y: -272, heading: 0 })),
  ...[2004, 2026, 2048].map((x, i) => ({ id: `PK-EAST-N${i + 1}`, zoneId: 'CARPARK-EAST', x, y: -244, heading: Math.PI })),
  ...[2004, 2026, 2048].map((x, i) => ({ id: `PK-EAST-S${i + 1}`, zoneId: 'CARPARK-EAST', x, y: -272, heading: 0 })),
  ...[-2286, -2260, -2234].map((x, i) => ({ id: `PK-BIZ-N${i + 1}`, zoneId: 'CARPARK-T5-BIZ', x, y: -318, heading: Math.PI })),
  ...[-2286, -2260, -2234].map((x, i) => ({ id: `PK-BIZ-S${i + 1}`, zoneId: 'CARPARK-T5-BIZ', x, y: -346, heading: 0 })),
]

export const EGLL_PEDESTRIAN_WALKS: LandsideMapPack['pedestrianWalks'] = [
  { id: 'WALK-T4-1', zoneId: 'XWALK-T4-W', from: { x: -290, y: -1472 }, to: { x: -290, y: -1446 } },
  { id: 'WALK-T4-2', zoneId: 'XWALK-T4-M', from: { x: -110, y: -1472 }, to: { x: -110, y: -1446 } },
  { id: 'WALK-T4-3', zoneId: 'XWALK-T4-E', from: { x: 190, y: -1472 }, to: { x: 190, y: -1446 } },
  { id: 'WALK-T4-SW1', zoneId: 'SW-T4-MAIN', from: { x: -380, y: -1446 }, to: { x: -180, y: -1446 } },
  { id: 'WALK-T4-SW2', zoneId: 'SW-T4-MAIN', from: { x: -20, y: -1446 }, to: { x: 260, y: -1446 } },
  { id: 'WALK-T5-X', zoneId: 'XWALK-T5', from: { x: -2018, y: 0 }, to: { x: -1999, y: 0 } },
  { id: 'WALK-T5-SW', zoneId: 'SW-T5-MAIN', from: { x: -1999, y: -68 }, to: { x: -1999, y: 68 } },
  { id: 'WALK-EAST-X', zoneId: 'XWALK-EAST', from: { x: 2010, y: 0 }, to: { x: 1987, y: 0 } },
  { id: 'WALK-EAST-SW', zoneId: 'SW-EAST-MAIN', from: { x: 1987, y: -68 }, to: { x: 1987, y: 68 } },
  { id: 'WALK-BATH-X', zoneId: 'XWALK-BATH', from: { x: -195, y: 842 }, to: { x: -195, y: 878 } },
  { id: 'WALK-BATH-SW', zoneId: 'SW-BATH-NORTH', from: { x: -180, y: 878 }, to: { x: 240, y: 878 } },
]

export const EGLL_LANDSIDE_MAP: LandsideMapPack = {
  roads: EGLL_LANDSIDE_ROADS,
  lanes: EGLL_LANDSIDE_LANES,
  zones: EGLL_LANDSIDE_ZONES,
  buildings: EGLL_LANDSIDE_BUILDINGS,
  railLines: EGLL_RAIL_LINES,
  railStops: EGLL_RAIL_STOPS,
  curbStops: EGLL_CURB_STOPS,
  crosswalks: EGLL_CROSSWALKS,
  parkingSpots: EGLL_PARKING_SPOTS,
  pedestrianWalks: EGLL_PEDESTRIAN_WALKS,
}
