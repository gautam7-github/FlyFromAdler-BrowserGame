import type { AirportTemplateFileMap } from './types'

export type AirportTemplateFileRole = keyof AirportTemplateFileMap

export interface AirportTemplateLayoutEntry {
  role: AirportTemplateFileRole
  /** Canonical pack-relative path (POSIX separators, single JSON basename). */
  path: string
  /** Pack-relative folder containing the shard. */
  folder: string
  required: boolean
  description: string
}

/** Manifest file that sits at the root of every airport pack folder. */
export const AIRPORT_TEMPLATE_MANIFEST_FILE = 'airport.json'

/** Required pack folders and the canonical files each contains. */
export const AIRPORT_TEMPLATE_LAYOUT: readonly AirportTemplateLayoutEntry[] = [
  {
    role: 'runways',
    path: 'airfield/runways.json',
    folder: 'airfield',
    required: true,
    description: 'Runway strips, ends, holds, exits, ILS and lighting.',
  },
  {
    role: 'graph',
    path: 'airfield/graph.json',
    folder: 'airfield',
    required: true,
    description: 'Surface nodes, directed edges and optional standMeta.',
  },
  {
    role: 'airside',
    path: 'airfield/airside.json',
    folder: 'airfield',
    required: false,
    description: 'Hangars, facilities, support buildings, service roads and exclusion zones.',
  },
  {
    role: 'procedures',
    path: 'operations/procedures.json',
    folder: 'operations',
    required: false,
    description: 'SIDs, arrival fixes and runway role sets.',
  },
  {
    role: 'traffic',
    path: 'operations/traffic.json',
    folder: 'operations',
    required: false,
    description: 'Carriers, default carrier and stand-affinity rules.',
  },
  {
    role: 'routes',
    path: 'operations/routes.json',
    folder: 'operations',
    required: false,
    description: 'Route port catalogue.',
  },
  {
    role: 'landside',
    path: 'landside/landside.json',
    folder: 'landside',
    required: false,
    description: 'Landside map and optional underground shuttle reference data.',
  },
  {
    role: 'visuals',
    path: 'visuals/visuals.json',
    folder: 'visuals',
    required: false,
    description: 'Pier styles and surrounding map/water/road/label visuals.',
  },
]

/** Canonical pack-relative path for each manifest shard role. */
export const AIRPORT_TEMPLATE_FILE_PATHS = Object.fromEntries(
  AIRPORT_TEMPLATE_LAYOUT.map(entry => [entry.role, entry.path]),
) as Record<AirportTemplateFileRole, string>

/** Files every pack must contain (manifest + required shards) to be accepted. */
export const AIRPORT_TEMPLATE_REQUIRED_FILES: readonly string[] = [
  AIRPORT_TEMPLATE_MANIFEST_FILE,
  ...AIRPORT_TEMPLATE_LAYOUT.filter(entry => entry.required).map(entry => entry.path),
]

/** Pack folders required for a complete canonical pack (each hosting its standard files). */
export const AIRPORT_TEMPLATE_FOLDERS: readonly string[] = Array.from(
  new Set(AIRPORT_TEMPLATE_LAYOUT.map(entry => entry.folder)),
)

export function airportTemplateLayoutForRole(role: AirportTemplateFileRole): AirportTemplateLayoutEntry | undefined {
  return AIRPORT_TEMPLATE_LAYOUT.find(entry => entry.role === role)
}
