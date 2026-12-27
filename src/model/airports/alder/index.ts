import type { AirfieldFacility, GseHangar, Point } from '../../types'
import type { ServiceRoadSegment, SupportBuilding } from '../layout-types'
import { defineAirport } from '../defaults'
import type { ExclusionBox } from '../types'
import { ALDER_CARRIERS, alderStandAffinityRank, pickAlderFlight } from './fleet'
import { buildAlderDataset } from './graph-builder'
import { ALDER_LANDSIDE_MAP } from './landside'
import { ALDER_GRID, alderToWorld } from './layout'
import { resolveAlderRunwayRoles } from './procedures'
import { ALDER_ROUTE_CATALOGUE } from './routes'
import { ALDER_PIER_STYLES } from './surfaceMaterials'

const p = (gx: number, gy: number) => alderToWorld(gx, gy)
const data = buildAlderDataset()

const NORTH_SVC_Y = 3540
const SOUTH_SVC_Y = 2160

/**
 * 9 Midfield GSE depots:
 * - 6 head-of-stand tug & belt-loader pockets recessed at Pier A/B/C north & south tips
 * - 1 Central Catering & Cabin Service Garage (west of Pier A north edge)
 * - 1 Remote Bus & Airstairs Depot (east edge of Pier C south)
 * - 1 Fuel Farm & Tanker Depot (isolated east utility apron)
 */
export const ALDER_HANGARS: GseHangar[] = [
  { id: 'DEPOT-AN', name: 'Pier A North Tug Pocket', terminal: 'AN', ...p(2265, 3442), heading: 0, width: 96, depth: 36 },
  { id: 'DEPOT-AS', name: 'Pier A South Tug Pocket', terminal: 'AS', ...p(2265, 2258), heading: Math.PI, width: 96, depth: 36 },
  { id: 'DEPOT-BN', name: 'Pier B North Tug Pocket', terminal: 'BN', ...p(3495, 3442), heading: 0, width: 96, depth: 36 },
  { id: 'DEPOT-BS', name: 'Pier B South Tug Pocket', terminal: 'BS', ...p(3495, 2258), heading: Math.PI, width: 96, depth: 36 },
  { id: 'DEPOT-CN', name: 'Pier C North Tug Pocket', terminal: 'CN', ...p(4765, 3442), heading: 0, width: 96, depth: 36 },
  { id: 'DEPOT-CS', name: 'Pier C South Tug Pocket', terminal: 'CS', ...p(4765, 2258), heading: Math.PI, width: 96, depth: 36 },
  { id: 'DEPOT-CATER', name: 'Central Catering & Cabin Garage', terminal: 'CA', ...p(1920, 3442), heading: 0, width: 112, depth: 42 },
  { id: 'DEPOT-REMOTE', name: 'Remote Bus & Airstairs Depot', terminal: 'RM', ...p(5875, 2258), heading: Math.PI, width: 112, depth: 42 },
  { id: 'FUEL-DEPOT', name: 'Fuel Farm & Tanker Depot', terminal: 'FF', ...p(6360, 2258), heading: Math.PI, width: 112, depth: 42 },
]

export const ALDER_FACILITIES: AirfieldFacility[] = [
  { id: 'ALDER-TWR', name: 'Beacon Tower', kind: 'TOWER', ...p(ALDER_GRID.tower.x, ALDER_GRID.tower.y), width: 38, depth: 38 },
  { id: 'ALDER-RFFS-N', name: 'North RFFS Fire Station', kind: 'FIRE_GARAGE', ...p(ALDER_GRID.northRffs.x, ALDER_GRID.northRffs.y), width: 76, depth: 36, bays: 4 },
  { id: 'ALDER-RFFS-S', name: 'South RFFS Fire Station', kind: 'FIRE_GARAGE', ...p(ALDER_GRID.southRffs.x, ALDER_GRID.southRffs.y), width: 76, depth: 36, bays: 4 },
  { id: 'FUEL-FARM', name: 'Jet-A1 Fuel Tank Farm', kind: 'FUEL_FARM', ...p(ALDER_GRID.fuelFarm.x, ALDER_GRID.fuelFarm.y), width: 144, depth: 96, tanks: 4 },
]

export const ALDER_SUPPORT_BUILDINGS: SupportBuilding[] = [
  { id: 'WEST-OPS', label: 'WEST OPS', subtitle: 'AIRFIELD INSPECTION', kind: 'APOC', ...p(ALDER_GRID.westOps.x, ALDER_GRID.westOps.y), width: 96, depth: 36, accent: '#38bdf8' },
  { id: 'LOGISTICS-E', label: 'EAST LOGISTICS', subtitle: 'HANGARS & FREIGHT', kind: 'CARGO', ...p(7072, 2765), width: 375, depth: 750, accent: '#d9913b' },
]

export const ALDER_SERVICE_ROADS: ServiceRoadSegment[] = [
  // Tail-of-stand north & south perimeter service road spines (strictly clear of piers & depots)
  { id: 'ALDER_NORTH_SVC', kind: 'SPINE', points: [p(1160, NORTH_SVC_Y), p(6520, NORTH_SVC_Y)] },
  { id: 'ALDER_SOUTH_SVC', kind: 'SPINE', points: [p(1160, SOUTH_SVC_Y), p(6520, SOUTH_SVC_Y)] },
  { id: 'ALDER_WEST_SVC', kind: 'CONNECTOR', points: [p(1160, SOUTH_SVC_Y), p(1160, NORTH_SVC_Y)] },
  { id: 'ALDER_EAST_SVC', kind: 'CONNECTOR', points: [p(6520, SOUTH_SVC_Y), p(6520, NORTH_SVC_Y)] },
  // Driveways linking GSE depots, Fuel Farm (offset east clear of FUEL-DEPOT), and RFFS hold pads (outside 150 m RSA)
  { id: 'DRV_CATER', kind: 'CONNECTOR', points: [p(1920, 3463), p(1920, NORTH_SVC_Y)] },
  { id: 'DRV_REMOTE', kind: 'CONNECTOR', points: [p(5875, 2237), p(5875, SOUTH_SVC_Y)] },
  { id: 'DRV_FUEL_DEPOT', kind: 'CONNECTOR', points: [p(6360, 2237), p(6360, SOUTH_SVC_Y)] },
  { id: 'DRV_FUEL_FARM', kind: 'CONNECTOR', points: [p(6448, 2340), p(6448, SOUTH_SVC_Y)] },
  { id: 'DRV_RFFS_N', kind: 'CONNECTOR', points: [p(ALDER_GRID.northRffs.x, ALDER_GRID.northRffs.y - 18), p(ALDER_GRID.northRffs.x, ALDER_GRID.northStrip.y + 165)] },
  { id: 'DRV_RFFS_S', kind: 'CONNECTOR', points: [p(ALDER_GRID.southRffs.x, ALDER_GRID.southRffs.y + 18), p(ALDER_GRID.southRffs.x, ALDER_GRID.southStrip.y - 165)] },
]

export const ALDER_EXCLUSION_ZONES: ExclusionBox[] = [
  { id: 'RUNWAY_08L_26R', kind: 'RUNWAY_SURFACE', minX: -2840, maxX: 1040, minY: 1265, maxY: 1335 },
  { id: 'RUNWAY_08R_26L', kind: 'RUNWAY_SURFACE', minX: -2840, maxX: 1040, minY: -1235, maxY: -1165 },
  { id: 'TIDE_HALL', kind: 'TERMINAL', minX: 3300 - 4200, maxX: 4510 - 4200, minY: 740 - 2800, maxY: 1110 - 2800 },
  { id: 'PIER_A', kind: 'TERMINAL', minX: ALDER_GRID.pierA.minX - 4200, maxX: ALDER_GRID.pierA.maxX - 4200, minY: ALDER_GRID.pierA.minY - 2800, maxY: ALDER_GRID.pierA.maxY - 2800 },
  { id: 'PIER_B', kind: 'TERMINAL', minX: ALDER_GRID.pierB.minX - 4200, maxX: ALDER_GRID.pierB.maxX - 4200, minY: ALDER_GRID.pierB.minY - 2800, maxY: ALDER_GRID.pierB.maxY - 2800 },
  { id: 'PIER_C', kind: 'TERMINAL', minX: ALDER_GRID.pierC.minX - 4200, maxX: ALDER_GRID.pierC.maxX - 4200, minY: ALDER_GRID.pierC.minY - 2800, maxY: ALDER_GRID.pierC.maxY - 2800 },
  { id: 'ALDER_TWR_BLDG', kind: 'TERMINAL', minX: ALDER_GRID.tower.x - 19 - 4200, maxX: ALDER_GRID.tower.x + 19 - 4200, minY: ALDER_GRID.tower.y - 19 - 2800, maxY: ALDER_GRID.tower.y + 19 - 2800 },
  { id: 'FUEL_FARM_BOX', kind: 'TERMINAL', minX: ALDER_GRID.fuelFarm.x - 72 - 4200, maxX: ALDER_GRID.fuelFarm.x + 72 - 4200, minY: ALDER_GRID.fuelFarm.y - 48 - 2800, maxY: ALDER_GRID.fuelFarm.y + 48 - 2800 },
  // Active Code F de-ice pad apron around DEICE_PAD (1400, 3440); clear of ALDER_WEST_SVC (1160) & ALDER_NORTH_SVC (3540).
  { id: 'WEST_DEICE_PAD', kind: 'TERMINAL', minX: 1280 - 4200, maxX: 1520 - 4200, minY: 3360 - 2800, maxY: 3510 - 2800 },
]

const northSpineWorldY = NORTH_SVC_Y - 2800
const southSpineWorldY = SOUTH_SVC_Y - 2800

function alderHangarApron(hangarOrId: GseHangar | string) {
  const h = typeof hangarOrId === 'string' ? ALDER_HANGARS.find(x => x.id === hangarOrId) : hangarOrId
  if (!h) return undefined
  const isNorth = h.y > 0
  const roadY = isNorth ? northSpineWorldY : southSpineWorldY
  const minY = Math.min(h.y - h.depth * 0.5 - 12, roadY)
  const maxY = Math.max(h.y + h.depth * 0.5 + 12, roadY)
  return {
    minX: h.x - h.width * 0.5 - 6,
    maxX: h.x + h.width * 0.5 + 6,
    minY,
    maxY,
    roadY,
    drivewayX: h.x,
  }
}

function alderHangarBaySlot(hangar: GseHangar, kind: 'BAGGAGE' | 'FUEL' | 'TUG', slotIdx: number) {
  const col = (kind === 'BAGGAGE' ? -1 : kind === 'FUEL' ? 0 : 1) * 30
  const dir = hangar.y > 0 ? 1 : -1
  return {
    x: hangar.x + col + ((slotIdx - 1) % 2 === 0 ? -6 : 6),
    y: hangar.y + dir * (hangar.depth * 0.5 + 8 + Math.floor((slotIdx - 1) / 2) * 14),
    heading: hangar.heading,
  }
}

function distToSeg(pt: Point, a: Point, b: Point): number {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const lenSq = dx * dx + dy * dy
  const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((pt.x - a.x) * dx + (pt.y - a.y) * dy) / lenSq)) : 0
  return Math.hypot(pt.x - (a.x + t * dx), pt.y - (a.y + t * dy))
}

function alderDistanceToServiceRoad(pt: Point): number {
  let best = Infinity
  for (const seg of ALDER_SERVICE_ROADS) {
    for (let i = 1; i < seg.points.length; i++) {
      const d = distToSeg(pt, seg.points[i - 1], seg.points[i])
      if (d < best) best = d
    }
  }
  return best
}

function alderIsPointInHangarApron(pt: Point, margin = 2): boolean {
  for (const h of ALDER_HANGARS) {
    const a = alderHangarApron(h)!
    if (pt.x >= a.minX - margin && pt.x <= a.maxX + margin && pt.y >= a.minY - margin && pt.y <= a.maxY + margin) {
      return true
    }
  }
  return false
}

function routeAlderGse(start: Point, target: Point): Point[] {
  // Route east-cargo northern bay (F02) via north spine clear of F01; route fuel farm gantry strictly via DRV_FUEL_FARM (x=2248).
  const isFuelFarmEast = target.x >= 2236 && target.y >= -520 && target.y <= -400
  const isNorthCargo = target.x >= 1800 && target.y > 0
  const spineY = isFuelFarmEast
    ? southSpineWorldY
    : isNorthCargo
      ? northSpineWorldY
      : Math.abs(start.y - northSpineWorldY) + Math.abs(target.y - northSpineWorldY) <
          Math.abs(start.y - southSpineWorldY) + Math.abs(target.y - southSpineWorldY)
        ? northSpineWorldY
        : southSpineWorldY
  const pts: Point[] = []
  const r = 10
  // Smooth corner fillets along the north/south tail-of-stand service spine clear of piers.
  const sx = start.x, tx = isFuelFarmEast ? 2248 : target.x
  const dirX = tx >= sx ? 1 : -1
  if (Math.abs(tx - sx) > 24) {
    const sy1 = start.y <= spineY ? spineY - r : spineY + r
    const sy2 = target.y <= spineY ? spineY - r : spineY + r
    pts.push({ x: sx, y: sy1 }, { x: sx + dirX * r, y: spineY }, { x: tx - dirX * r, y: spineY }, { x: tx, y: sy2 })
  } else {
    pts.push({ x: sx, y: spineY }, { x: tx, y: spineY })
  }
  if (isFuelFarmEast) {
    pts.push({ x: 2248, y: target.y })
  }
  pts.push({ x: target.x, y: target.y })
  return pts
}

export const alderAirport = defineAirport({
  meta: {
    id: 'ALDER',
    name: 'Alder Island International Airport',
    shortName: 'Alder',
    country: 'Fictional Coastal Hub',
    phraseology: 'ICAO',
    towerCallsign: 'Alder Tower',
    workspaceSubtitle: 'ALDER TOWER · ESTUARY INFIELD · FICTIONAL GAME',
    elevationFt: data.elevationFt,
    description:
      'Purpose-built fictional two-strip coastal midfield hub with 30° RETs, one-way parallel taxiways (A/B/C/D), dual alleys (L1–L6), MARS stands, Charter & Heli annex, and 9 GSE depots.',
    highlights: ['08L / 08R · 26R / 26L', 'Piers A · B · C · MARS', '30° RETs · L1–L6', 'Cold Start'],
    defaultSeed: 'ALDER08L',
    primaryFlowHeadingDeg: 80,
  },
  data,
  resolveRunwayRoles: resolveAlderRunwayRoles,
  airside: {
    hangars: ALDER_HANGARS,
    facilities: ALDER_FACILITIES,
    supportBuildings: ALDER_SUPPORT_BUILDINGS,
    serviceRoads: ALDER_SERVICE_ROADS,
    exclusionZones: ALDER_EXCLUSION_ZONES,
    gseFleetPerHangar: {
      'DEPOT-AN': 2,
      'DEPOT-AS': 2,
      'DEPOT-BN': 2,
      'DEPOT-BS': 2,
      'DEPOT-CN': 2,
      'DEPOT-CS': 2,
      'DEPOT-CATER': 4,
      'DEPOT-REMOTE': 4,
      'FUEL-DEPOT': 4,
    },
    getHangarApron: alderHangarApron,
    getHangarBaySlot: alderHangarBaySlot,
    distanceToServiceRoad: alderDistanceToServiceRoad,
    isPointInHangarApron: alderIsPointInHangarApron,
    routeGseToStand: (start, _standId, target) => routeAlderGse(start, target),
    routeGseToHangar: (start, _standId, hangar, baySlot, kind = 'BAGGAGE', slotIdx = 1) => {
      const slot = baySlot ?? alderHangarBaySlot(hangar, kind, slotIdx)
      return routeAlderGse(start, { x: slot.x, y: slot.y })
    },
    nearestSafeY(pt, box) {
      if (box.id === 'RUNWAY_08L_26R') return pt.y >= 1300 ? 1380 : 670
      if (box.id === 'RUNWAY_08R_26L') return pt.y >= -1200 ? -620 : -1300
      if (box.id === 'TIDE_HALL') return box.minY - 16
      if (box.id === 'FUEL_FARM_BOX' || box.id === 'ALDER_TWR_BLDG') return southSpineWorldY
      return pt.y >= 0 ? northSpineWorldY : southSpineWorldY
    },
  },
  landside: {
    map: ALDER_LANDSIDE_MAP,
  },
  visuals: {
    pierStyles: ALDER_PIER_STYLES,
    surroundings: {
      airport: 'ALDER',
      urban: [
        {
          name: 'Alder Harbour Town',
          points: [[-4200, -2450], [4200, -2450], [4200, -2800], [-4200, -2800]],
        },
      ],
      water: [
        {
          name: 'Alder Estuary',
          points: [[-4200, 1730], [4200, 1730], [4200, 2800], [-4200, 2800]],
        },
      ],
      rivers: [
        {
          name: 'Estuary Tidal Channel',
          widthM: 90,
          points: [[-4200, 2050], [-1400, 2120], [1600, 2020], [4200, 2140]],
        },
      ],
      roads: [
        {
          name: 'Coastal Corridor',
          dashedCenter: true,
          points: [[-4200, -2215], [4200, -2215]],
        },
      ],
      labels: [
        { text: 'ALDER ESTUARY', x: -400, y: 2150, kind: 'water' },
        { text: 'COASTAL RAIL / ROAD', x: -200, y: -2320, kind: 'road' },
        { text: 'WEST REMOTE', x: -2680, y: 0, kind: 'landmark' },
        { text: 'EAST CARGO', x: 1720, y: 0, kind: 'landmark' },
      ],
    },
  },
  traffic: {
    carriers: ALDER_CARRIERS,
    pickFlight: pickAlderFlight,
    standAffinityRank: alderStandAffinityRank,
    defaultNarrowbodyCarrier: 'NLD',
  },
  routeCatalogue: ALDER_ROUTE_CATALOGUE,
})

export * from './layout'
export * from './stands'
export * from './procedures'
export * from './fleet'
export * from './routes'
export * from './landside'
export * from './surfaceMaterials'
export * from './fixtures'
export { buildAlderDataset } from './graph-builder'
