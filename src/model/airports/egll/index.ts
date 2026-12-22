import egllData from '../../data/egll.json'
import {
  EGLL_BANDS,
  EGLL_FACILITIES,
  EGLL_HANGARS,
  EGLL_SERVICE_ROAD_SEGMENTS,
  EGLL_SUPPORT_BUILDINGS,
  routeGseToHangar,
  routeGseToStand,
} from '../../data/egll-airfield-map'
import { EGLL_LANDSIDE_MAP } from '../../data/egll-landside-map'
import {
  HEATHROW_CARRIERS,
  pickHeathrowFlight,
  standAffinityRank,
} from '../../ops/heathrow-schedule'
import { defineAirport } from '../defaults'
import type { AirportDataset, ExclusionBox, PierStyle, RunwayRole } from '../types'

/**
 * Physical world exclusion zones for London Heathrow (EGLL).
 * Cross-field GSE traffic must use the subterranean West Cargo Tunnel at x = -1910.
 */
export const EGLL_EXCLUSION_ZONES: ExclusionBox[] = [
  // Terminal 4 South Concourse roof
  { id: 'TERMINAL_4', kind: 'TERMINAL', minX: -780, maxX: 720, minY: -1312, maxY: -1264 },
  // Active Runway 27L / 09R surface (West Cargo Tunnel at x = -1910 is subterranean and excluded)
  { id: 'RUNWAY_27L_09R', kind: 'RUNWAY_SURFACE', minX: -1860, maxX: 1950, minY: -685, maxY: -635 },
  // Active Runway 27R / 09L surface
  { id: 'RUNWAY_27R_09L', kind: 'RUNWAY_SURFACE', minX: -1860, maxX: 1950, minY: 635, maxY: 685 },
]

export const EGLL_PIER_STYLES: Record<string, PierStyle> = {
  'Terminal 5A': {
    label: 'TERMINAL 5A',
    subtitle: 'BA MAIN CONCOURSE',
    accent: '#5aa5d9',
    roofDay: '#35485a',
    roofNight: '#1d2b36',
    hullDay: '#263644',
    hullNight: '#141e27',
    glassDay: '#6da4c4',
    glassNight: '#e2bc7d',
    bayPitch: 42,
  },
  'Terminal 5B': {
    label: 'TERMINAL 5B',
    subtitle: 'SATELLITE PIER B',
    accent: '#5aa5d9',
    roofDay: '#344759',
    roofNight: '#1c2a35',
    hullDay: '#253543',
    hullNight: '#131d26',
    glassDay: '#6da4c4',
    glassNight: '#e2bc7d',
    bayPitch: 38,
  },
  'Terminal 5C': {
    label: 'TERMINAL 5C',
    subtitle: 'SATELLITE PIER C',
    accent: '#5aa5d9',
    roofDay: '#344759',
    roofNight: '#1c2a35',
    hullDay: '#253543',
    hullNight: '#131d26',
    glassDay: '#6da4c4',
    glassNight: '#e2bc7d',
    bayPitch: 38,
  },
  'Terminal 3N': {
    label: 'TERMINAL 3',
    subtitle: 'LONG-HAUL NORTH PIER',
    accent: '#c99b63',
    roofDay: '#3d4854',
    roofNight: '#212830',
    hullDay: '#2b343e',
    hullNight: '#171d24',
    glassDay: '#88a8b8',
    glassNight: '#e8c488',
    bayPitch: 36,
  },
  'Terminal 3S': {
    label: 'TERMINAL 3 SOUTH',
    subtitle: 'LONG-HAUL SOUTH PIER',
    accent: '#c99b63',
    roofDay: '#3d4854',
    roofNight: '#212830',
    hullDay: '#2b343e',
    hullNight: '#171d24',
    glassDay: '#88a8b8',
    glassNight: '#e8c488',
    bayPitch: 36,
  },
  'Terminal 2': {
    label: 'TERMINAL 2A',
    subtitle: "QUEEN'S TERMINAL",
    accent: '#58b89d',
    roofDay: '#344b53',
    roofNight: '#1b2c32',
    hullDay: '#24373e',
    hullNight: '#132025',
    glassDay: '#72b0b6',
    glassNight: '#e4c385',
    bayPitch: 34,
  },
  'Terminal 2B': {
    label: 'TERMINAL 2B',
    subtitle: 'SATELLITE CONCOURSE',
    accent: '#58b89d',
    roofDay: '#334a52',
    roofNight: '#1a2b31',
    hullDay: '#23363d',
    hullNight: '#121f24',
    glassDay: '#72b0b6',
    glassNight: '#e4c385',
    bayPitch: 34,
  },
  'Terminal 4': {
    label: 'TERMINAL 4',
    subtitle: 'SOUTH CONCOURSE',
    accent: '#9a86c4',
    roofDay: '#3a4658',
    roofNight: '#1f2634',
    hullDay: '#293342',
    hullNight: '#151b26',
    glassDay: '#849ec0',
    glassNight: '#e4be82',
    bayPitch: 38,
  },
}

/**
 * Complete self-contained London Heathrow (EGLL) AirportModule.
 */
export const egllAirport = defineAirport({
  meta: {
    id: 'EGLL',
    name: 'London Heathrow',
    shortName: 'Heathrow',
    country: 'United Kingdom',
    phraseology: 'UK_CAP413',
    towerCallsign: 'Heathrow Tower',
    workspaceSubtitle: 'HEATHROW TOWER · LONDON TMA · NATS OPS',
    elevationFt: egllData.elevationFt,
    description:
      'Real-world segregated runway operations across 125 stands, 4 passenger terminals, live CAP 413 VHF comms, and Rapier2D ground physics.',
    highlights: ['27R / 27L · 09L / 09R', 'T2 · T3 · T4 · T5', '50+ Real Airlines', 'Autosave 5m'],
    defaultSeed: 'EGLL27L1',
    primaryFlowHeadingDeg: 270,
  },
  data: egllData as unknown as AirportDataset,
  resolveRunwayRoles(reversed: boolean, maintenance: boolean): RunwayRole[] {
    // Heathrow Segregated Mode: Westerlies (27R DEP / 27L ARR), Easterlies (09L ARR / 09R DEP).
    // Maintenance closes the northern runway and switches the southern runway to Mixed Mode.
    if (maintenance) return ['CLOSED', 'MIX']
    return reversed ? ['ARR', 'DEP'] : ['DEP', 'ARR']
  },
  airside: {
    hangars: EGLL_HANGARS,
    facilities: EGLL_FACILITIES,
    supportBuildings: EGLL_SUPPORT_BUILDINGS,
    serviceRoads: EGLL_SERVICE_ROAD_SEGMENTS,
    exclusionZones: EGLL_EXCLUSION_ZONES,
    gseFleetPerHangar: { 'GSE-T5': 5, 'GSE-T3': 4, 'GSE-T2': 5, 'GSE-T4': 4 },
    routeGseToStand,
    routeGseToHangar,
    nearestSafeY(p, box) {
      if (box.id === 'TERMINAL_4') {
        const midY = (box.minY + box.maxY) * 0.5
        return p.y >= midY ? EGLL_BANDS.t4HeadRoadY : EGLL_BANDS.t4BackRoadY
      }
      if (box.id === 'RUNWAY_27L_09R') {
        return p.y >= -660 ? EGLL_BANDS.southHeadRoadY : EGLL_BANDS.remoteBayRoadY
      }
      return EGLL_BANDS.northHeadRoadY
    },
  },
  landside: {
    map: EGLL_LANDSIDE_MAP,
  },
  visuals: {
    pierStyles: EGLL_PIER_STYLES,
  },
  traffic: {
    carriers: HEATHROW_CARRIERS,
    pickFlight: pickHeathrowFlight,
    standAffinityRank,
    defaultNarrowbodyCarrier: 'BAW',
  },
})
