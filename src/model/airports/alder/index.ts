import type { AirfieldFacility, GseHangar, Point } from '../../types'
import type { ServiceRoadSegment, SupportBuilding } from '../../data/egll-airfield-map'
import { defineAirport } from '../defaults'
import type { ExclusionBox } from '../types'
import { ALDER_CARRIERS, alderStandAffinityRank, pickAlderFlight } from './fleet'
import { buildAlderDataset } from './graph-builder'
import { ALDER_LANDSIDE_MAP } from './landside'
import { ALDER_GRID, alderToWorld } from './layout'
import { resolveAlderRunwayRoles } from './procedures'
import { ALDER_PIER_STYLES } from './surfaceMaterials'

const p = (gx: number, gy: number) => alderToWorld(gx, gy)
const data = buildAlderDataset()

export const ALDER_HANGARS: GseHangar[] = [
  { id: 'DEPOT-W', name: 'West Apron GSE Garage', terminal: 'A', ...p(1880, 2320), heading: 0, width: 112, depth: 44 },
  { id: 'DEPOT-E', name: 'East Cargo GSE Garage', terminal: 'F', ...p(6240, 3360), heading: Math.PI, width: 112, depth: 44 },
]

export const ALDER_FACILITIES: AirfieldFacility[] = [
  { id: 'ALDER-TWR', name: 'Beacon Tower', kind: 'TOWER', ...p(ALDER_GRID.tower.x, ALDER_GRID.tower.y), width: 38, depth: 38 },
  { id: 'ALDER-RFFS', name: 'East RFFS Fire Station', kind: 'FIRE_GARAGE', ...p(ALDER_GRID.eastRffs.x, ALDER_GRID.eastRffs.y), width: 76, depth: 36, bays: 4 },
  { id: 'FUEL-FARM', name: 'Jet-A1 Fuel Tank Farm', kind: 'FUEL_FARM', ...p(ALDER_GRID.fuelFarm.x, ALDER_GRID.fuelFarm.y), width: 144, depth: 96, tanks: 4 },
]

export const ALDER_SUPPORT_BUILDINGS: SupportBuilding[] = [
  { id: 'WEST-OPS', label: 'WEST OPS', subtitle: 'AIRFIELD INSPECTION', kind: 'APOC', ...p(ALDER_GRID.westOps.x, ALDER_GRID.westOps.y), width: 96, depth: 36, accent: '#38bdf8' },
  { id: 'LOGISTICS-E', label: 'EAST LOGISTICS', subtitle: 'HANGARS & FREIGHT', kind: 'CARGO', ...p(7072, 2765), width: 375, depth: 750, accent: '#d9913b' },
]

export const ALDER_SERVICE_ROADS: ServiceRoadSegment[] = [
  { id: 'ALDER_NORTH_SVC', kind: 'SPINE', points: [p(1160, 3470), p(6520, 3470)] },
  { id: 'ALDER_SOUTH_SVC', kind: 'SPINE', points: [p(1160, 2180), p(6520, 2180)] },
  { id: 'ALDER_WEST_SVC', kind: 'CONNECTOR', points: [p(1160, 2180), p(1160, 3470)] },
  { id: 'ALDER_EAST_SVC', kind: 'CONNECTOR', points: [p(6520, 2180), p(6520, 3470)] },
  { id: 'DRV_DEPOT_W', kind: 'CONNECTOR', points: [p(1880, 2298), p(1880, 2180)] },
  { id: 'DRV_DEPOT_E', kind: 'CONNECTOR', points: [p(6240, 3382), p(6240, 3470)] },
  { id: 'DRV_RFFS_E', kind: 'CONNECTOR', points: [p(5940, 3398), p(5940, 3470)] },
  { id: 'DRV_FUEL_FARM', kind: 'CONNECTOR', points: [p(6360, 2292), p(6360, 2180)] },
]

export const ALDER_EXCLUSION_ZONES: ExclusionBox[] = [
  { id: 'RUNWAY_08L_26R', kind: 'RUNWAY_SURFACE', minX: -2840, maxX: 1040, minY: 1265, maxY: 1335 },
  { id: 'RUNWAY_08R_26L', kind: 'RUNWAY_SURFACE', minX: -2380, maxX: 1050, minY: -1230, maxY: -1170 },
  { id: 'TIDE_HALL', kind: 'TERMINAL', minX: 3300 - 4200, maxX: 4510 - 4200, minY: 740 - 2800, maxY: 1110 - 2800 },
]

function routeAlderGse(start: Point, target: Point): Point[] {
  const southY = 2180 - 2800
  const northY = 3470 - 2800
  const spineY = Math.abs(start.y - northY) + Math.abs(target.y - northY) < Math.abs(start.y - southY) + Math.abs(target.y - southY)
    ? northY
    : southY
  return [
    { x: start.x, y: spineY },
    { x: target.x, y: spineY },
    { x: target.x, y: target.y },
  ]
}

export const alderAirport = defineAirport({
  meta: {
    id: 'ALDER',
    name: 'Alder Estuary International',
    shortName: 'Alder',
    country: 'Fictional Coastal Hub',
    phraseology: 'ICAO',
    towerCallsign: 'Alder Tower',
    workspaceSubtitle: 'ALDER TOWER · ESTUARY INFIELD · FICTIONAL GAME',
    elevationFt: data.elevationFt,
    description:
      'Purpose-built fictional two-strip coastal transfer hub with crossing-free infield collector rings (N1/N2/S1/S2), underground shuttle, West Remote, and East Cargo.',
    highlights: ['08L / 08R · 26R / 26L', 'Piers A · B · C', 'Crossing-Free Infield', 'Cold Start'],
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
    gseFleetPerHangar: { 'DEPOT-W': 4, 'DEPOT-E': 4 },
    routeGseToStand: (start, _standId, target) => routeAlderGse(start, target),
    routeGseToHangar: (start, _standId, hangar) => routeAlderGse(start, { x: hangar.x, y: hangar.y }),
    nearestSafeY(pt, box) {
      if (box.id === 'RUNWAY_08L_26R') return pt.y >= 1300 ? 1380 : 670
      if (box.id === 'RUNWAY_08R_26L') return pt.y >= -1200 ? -620 : -1300
      return -1650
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
    defaultNarrowbodyCarrier: 'KLM',
  },
})

export * from './layout'
export * from './stands'
export * from './procedures'
export * from './fleet'
export * from './landside'
export * from './surfaceMaterials'
export * from './fixtures'
export { buildAlderDataset } from './graph-builder'
