import type { LandsideMapPack } from '../../layout-types'
import { adlerTemplatePack } from '../pack'

export interface AlderUndergroundShuttle {
  id: string
  zLayer: -1
  name: string
  stations: { id: string; label: string; x: number; y: number }[]
  corridors: { id: string; zLayer: -1; points: { x: number; y: number }[] }[]
}

/**
 * Isolated surface landside & grade-separated shuttle map for Alder Estuary (ADLER),
 * loaded from landside.json. The underground shuttle corridor (zLayer = -1) links
 * Tide Hall -> Pier A -> Pier B -> Pier C with zero intersections against 08R/26L.
 */
export const ADLER_UNDERGROUND_SHUTTLE =
  adlerTemplatePack.landside!.undergroundShuttle as AlderUndergroundShuttle

export const ADLER_LANDSIDE_MAP: LandsideMapPack = adlerTemplatePack.landside!.map
