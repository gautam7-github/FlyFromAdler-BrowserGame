import type {
  AirfieldFacility,
  GraphEdge,
  GraphNode,
  GseHangar,
  Point,
} from '../../types'
import type {
  AirportMetadata,
  AirportRouteCatalogue,
  AirportSurroundings,
  CarrierSpec,
  ExclusionBox,
  PierStyle,
  RunwayEndSpec,
  RunwayRole,
} from '../types'
import type { LandsideMapPack, ServiceRoadSegment, SupportBuilding } from '../layout-types'
import type { HangarBaySlotConfig } from '../shared/airside-defaults'

export interface AirportTemplateFileMap {
  /** Required shard containing `{ strips: RunwayEndSpec[][] }`. */
  runways: string
  /** Required shard containing `{ nodes, edges }`. */
  graph: string
  airside?: string
  landside?: string
  visuals?: string
  procedures?: string
  traffic?: string
  routes?: string
}

export interface AirportTemplateManifest {
  templateVersion: 1
  meta: AirportMetadata
  dataset: {
    schemaVersion?: string
    layoutHash?: string
    variation: number
    arp: { lat: number; lon: number }
  }
  files: AirportTemplateFileMap
}

export interface ArrivalFix {
  id: string
  bearingDeg: number
  distanceNm: number
  altitudeFt: number
  x: number
  y: number
}

export interface RunwayRoleSets {
  normal: RunwayRole[]
  reversed: RunwayRole[]
  maintenance: RunwayRole[]
}

export interface StandAffinityPrefixRank {
  prefix: string
  rank: number
}

export interface StandAffinityRule {
  carriers?: string[]
  preferences?: string[]
  heavy?: boolean
  prefixRanks: StandAffinityPrefixRank[]
  fallback: number
}

export interface StandAffinityConfig {
  rules: StandAffinityRule[]
  carrierTerminalRank?: number
  defaultPrefixRanks: StandAffinityPrefixRank[]
  defaultFallback: number
}

export interface AirportTemplateRunways {
  strips: RunwayEndSpec[][]
}

export interface AirportTemplateStandMeta {
  zone?: string
  isMarsChild?: boolean
  enabledInGreybox?: boolean
}

export interface AirportTemplateGraph {
  nodes: GraphNode[]
  edges: GraphEdge[]
  /** Optional authoring provenance for stand nodes (kept out of sim graph nodes). */
  standMeta?: Record<string, AirportTemplateStandMeta>
}

export interface AirportTemplateAirside {
  hangars?: GseHangar[]
  facilities?: AirfieldFacility[]
  supportBuildings?: SupportBuilding[]
  serviceRoads?: ServiceRoadSegment[]
  exclusionZones?: ExclusionBox[]
  gseFleetPerHangar?: Record<string, number>
  baySlot?: HangarBaySlotConfig
}

export interface AirportTemplateProcedures {
  sids?: Record<string, string[]>
  arrivalFixes?: ArrivalFix[]
  runwayRoles?: RunwayRoleSets
}

export interface AirportTemplateTraffic {
  carriers?: CarrierSpec[]
  defaultNarrowbodyCarrier?: string
  standAffinity?: StandAffinityConfig
}

export interface AirportTemplateLandside {
  map: LandsideMapPack
  /** Optional isolated rail/shuttle reference data ignored by the core sim module. */
  undergroundShuttle?: unknown
}

export interface AirportTemplateVisuals {
  pierStyles?: Record<string, PierStyle>
  surroundings?: AirportSurroundings
}

export interface AirportTemplateRoutes {
  routeCatalogue: AirportRouteCatalogue
}

/** Resolved, sanitised template pack (all JSON shards parsed into typed sections). */
export interface AirportTemplatePack {
  manifest: AirportTemplateManifest
  runways: AirportTemplateRunways
  graph: AirportTemplateGraph
  airside?: AirportTemplateAirside
  landside?: AirportTemplateLandside
  visuals?: AirportTemplateVisuals
  procedures?: AirportTemplateProcedures
  traffic?: AirportTemplateTraffic
  routes?: AirportTemplateRoutes
}

/** Raw input accepted by `parseAirportTemplate`: filename -> JSON text or object. */
export type AirportTemplateFiles = Record<string, string | unknown>

/** Convenience wrapper so callers can pass `{ files: { ... } }` as a bundle. */
export interface AirportTemplateBundle {
  files: AirportTemplateFiles
}

export interface AirportTemplateSourceResult {
  errors: string[]
}
