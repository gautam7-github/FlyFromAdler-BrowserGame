import type { AirfieldFacility, GseHangar, Point, SurfaceGraph } from '../types'
import type { ServiceRoadSegment, SupportBuilding, LandsideMapPack } from './layout-types'

export type { ServiceRoadSegment, SupportBuilding } from './layout-types'
export type { LandsideMapPack } from './layout-types'

export type RunwayRole = 'ARR' | 'DEP' | 'MIX' | 'CLOSED'
export type PhraseologyProfile = 'UK_CAP413' | 'FAA' | 'ICAO'

export interface RunwayEndSpec {
  id: string
  reciprocal: string
  trueDeg: number
  length: number
  width: number
  displaced: number
  tora: number
  lda: number
  start: Point
  end: Point
  threshold: Point
  holds: { id: string; point: Point; offset: number }[]
  exits: { id: string; point: Point; offset: number; rapid: boolean }[]
  ils: { glide: number; category?: string; cat?: string }
  [key: string]: unknown
}

export interface AirportDataset {
  id: string
  name: string
  elevationFt: number
  variation: number
  arp: { lat: number; lon: number }
  strips: RunwayEndSpec[][]
  graph: SurfaceGraph
  sids?: Record<string, string[]>
  star?: Record<string, unknown>
  [key: string]: unknown
}

export interface ExclusionBox {
  id: string
  kind: 'TERMINAL' | 'RUNWAY_SURFACE'
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface PierStyle {
  label: string
  subtitle: string
  accent: string
  roofDay: string
  roofNight: string
  hullDay: string
  hullNight: string
  glassDay: string
  glassNight: string
  bayPitch: number
}

export interface AirportSurroundings {
  airport: string
  urban: { name?: string; points: number[][] }[]
  water: { name?: string; points: number[][] }[]
  rivers: { name?: string; points: number[][]; widthM: number }[]
  roads: { name?: string; points: number[][]; dashedCenter: boolean }[]
  labels?: { text: string; x: number; y: number; kind?: string }[]
}

export interface CarrierSpec {
  icao: string
  name: string
  terminal: string
  alliance: 'oneworld' | 'Star Alliance' | 'SkyTeam' | 'Independent'
  shortHaul: string[]
  longHaul: string[]
  weight: number
}

/**
 * Declarative route/port classification used by timetable seeding and
 * route-aware turnaround policy. All port entries must be unique 4-letter
 * uppercase ICAO-style codes with no overlap between categories.
 */
export interface AirportRouteCatalogue {
  domesticPorts: readonly string[]
  intlClosePorts: readonly string[]
  intlFarPorts: readonly string[]
  cargoPorts: readonly string[]
}

export interface AirportMetadata {
  /** 4-letter ICAO code, e.g. 'ADLER' or any custom code. */
  id: string
  /** Full airport name, e.g. 'Alder Island International Airport'. */
  name: string
  /** Short display name, e.g. 'Alder'. */
  shortName: string
  /** Country or region label shown in briefings, e.g. 'United Kingdom'. */
  country: string
  /** Radio phraseology profile governing readbacks & units. */
  phraseology: PhraseologyProfile
  /** Tower callsign & workspace subtitle. */
  towerCallsign: string
  workspaceSubtitle: string
  /** Field elevation in feet AMSL. */
  elevationFt: number
  /** Hero description on the Start Menu. */
  description: string
  /** Key feature chips shown on the Start Menu. */
  highlights: string[]
  /** Deterministic fallback 8-char seed when user leaves seed empty. */
  defaultSeed: string
  /** Primary runway flow heading in degrees true (used to detect reverse-flow winds). */
  primaryFlowHeadingDeg: number
  /** Local standard/active UTC offset in hours (e.g. 1 for BST, -7 for PDT). */
  localUtcOffsetH?: number
  /** Primary tower VHF frequency string, e.g. '118.505'. */
  towerFreq?: string
  /** Preferred controller speech locale, e.g. 'en-GB' or 'en-US'. */
  voiceLocale?: string
}

export interface AirportAirsidePack {
  hangars: GseHangar[]
  facilities: AirfieldFacility[]
  supportBuildings: SupportBuilding[]
  serviceRoads: ServiceRoadSegment[]
  exclusionZones: ExclusionBox[]
  /** Optional number of baggage + fuel trucks spawned per hangar id (defaults to 4). */
  gseFleetPerHangar?: Record<string, number>
  /** Optional airport-specific hangar apron geometry & service-road helpers. */
  getHangarApron?: (hangarOrId: GseHangar | string) => { minX: number; maxX: number; minY: number; maxY: number; roadY: number; drivewayX: number } | undefined
  getHangarBaySlot?: (hangar: GseHangar, kind: 'BAGGAGE' | 'FUEL' | 'TUG', slotIdx: number) => { x: number; y: number; heading: number }
  distanceToServiceRoad?: (p: Point) => number
  isPointInHangarApron?: (p: Point, margin?: number) => boolean
  /** Routes a GSE vehicle from its current point to a stand target avoiding buildings & runways. */
  routeGseToStand: (start: Point, standId: string, standTarget: Point) => Point[]
  /** Routes a GSE vehicle from its current point back to its home hangar slot. */
  routeGseToHangar: (start: Point, standId: string, hangar: GseHangar, baySlot?: Point, kind?: 'BAGGAGE' | 'FUEL' | 'TUG', slotIdx?: number) => Point[]
  /** Computes a safe Y coordinate outside an exclusion box when the Brain intercepts a boundary breach. */
  nearestSafeY: (p: Point, box: ExclusionBox) => number
}

export interface AirportCameraPreset {
  id: string
  label: string
  center: Point
  scale: number
}

export interface AirportVisualPack {
  /** Custom architectural styles keyed by graph node `terminal` string. */
  pierStyles: Record<string, PierStyle>
  /** Optional ENU vector surroundings dataset (urban zones, water, rivers, motorways, labels). */
  surroundings?: AirportSurroundings
  /** Optional camera bookmarks; auto-generated from runways & terminals when omitted. */
  cameraPresets?: readonly AirportCameraPreset[]
}

export interface AirportTrafficPack {
  /** Carriers scheduled to operate at this airport. */
  carriers: CarrierSpec[]
  /** Deterministic flight generator returning [carrierIcao, aircraftIcaoType]. */
  pickFlight: (rand: () => number, zuluSeconds: number, maintenance?: boolean) => [string, string]
  /** Stand affinity rank (0 = exact terminal match, higher = overflow). */
  standAffinityRank: (standId: string, carrier: string, isHeavy: boolean, aircraftType?: string) => number
  /** Fallback carrier ICAO when maintenance downgrades a heavy aircraft. */
  defaultNarrowbodyCarrier: string
}

export interface AirportLandsidePack {
  map: LandsideMapPack
}

/**
 * Self-contained Airport Module contract.
 * Implement this interface (or use `defineAirport()`) and register it with
 * `registerAirport()` to make a brand-new airport playable across the entire simulator.
 */
export interface AirportModule {
  meta: AirportMetadata
  data: AirportDataset
  /** Determines initial runway active roles for normal, reversed, or single-runway maintenance modes. */
  resolveRunwayRoles: (reversed: boolean, maintenance: boolean) => RunwayRole[]
  airside: AirportAirsidePack
  landside?: AirportLandsidePack
  visuals: AirportVisualPack
  traffic: AirportTrafficPack
  /** Optional declarative route/port catalogue used for route-aware turnaround timing. */
  routeCatalogue?: AirportRouteCatalogue
}

/**
 * Ergonomic input accepted by `defineAirport()` — only `meta` and `data` are required;
 * airside, visuals, traffic, and runway role resolution all receive sensible defaults.
 */
export interface AirportModuleInput {
  meta: Partial<AirportMetadata> & Pick<AirportMetadata, 'id' | 'name'>
  data: AirportDataset
  resolveRunwayRoles?: (reversed: boolean, maintenance: boolean) => RunwayRole[]
  airside?: Partial<AirportAirsidePack>
  landside?: AirportLandsidePack
  visuals?: Partial<AirportVisualPack>
  traffic?: Partial<AirportTrafficPack>
  routeCatalogue?: AirportRouteCatalogue
}
