import type { Point } from '../../../types'

/**
 * Alder Estuary International (ADLER) — local grid & world coordinate contract.
 * Brief grid: 8,400 x 5,600 m; +X towards 26 thresholds from 08 ends (080° mag),
 * +Y grid north (350° mag). World origin sits at grid centre (4200, 2800) so the
 * simulator camera centres naturally while preserving exact reversible transforms.
 */
export const ADLER_SCHEMA_VERSION = 'adler-v2.1.0' as const
export const ADLER_GRID_WIDTH_M = 8400
export const ADLER_GRID_HEIGHT_M = 5600
export const ADLER_ORIGIN_X = 4200
export const ADLER_ORIGIN_Y = 2800
/** Variation +10° E maps horizontal +X (90° true) to 080° magnetic (08L/08R) and -X to 260° magnetic (26R/26L). */
export const ADLER_VARIATION_DEG = 10
export const ADLER_ELEVATION_FT = 18
export const ADLER_ARP = { lat: 51.42, lon: 0.78 } as const

export function adlerToWorld(x: number, y: number): Point {
  return { x: x - ADLER_ORIGIN_X, y: y - ADLER_ORIGIN_Y }
}

export function worldToAdler(wx: number, wy: number): Point {
  return { x: wx + ADLER_ORIGIN_X, y: wy + ADLER_ORIGIN_Y }
}

/** Nominal layout coordinates in Alder local grid metres (before origin shift). */
export const ADLER_GRID = {
  northStrip: { startX: 1400, endX: 5200, y: 4100, width: 60, id08: '08L', id26: '26R' },
  southStrip: { startX: 1400, endX: 5200, y: 1600, width: 60, id08: '08R', id26: '26L' },
  n1Y: 3860,
  n2Y: 3760,
  s1Y: 1840,
  s2Y: 1940,
  holdSetbackM: 110,
  westLinkX: 1000,
  eastLinkX: 6670,
  feedersX: [2780, 2900, 4060, 4180, 5280, 5400] as readonly number[],
  pierA: { minX: 2160, maxX: 2370, minY: 2290, maxY: 3410 },
  pierB: { minX: 3390, maxX: 3600, minY: 2290, maxY: 3410 },
  pierC: { minX: 4640, maxX: 4890, minY: 2290, maxY: 3410 },
  westRemote: { minX: 1240, maxX: 1800, minY: 2370, maxY: 3220 },
  eastCargo: { minX: 5535, maxX: 6320, minY: 2370, maxY: 3160 },
  headhouse: { minX: 3300, maxX: 4510, minY: 740, maxY: 1110 },
  westDeice: { minX: 1050, maxX: 1650, minY: 3310, maxY: 3510 },
  eastDeice: { minX: 5480, maxX: 6020, minY: 3310, maxY: 3510 },
  tower: { x: 5100, y: 2265 },
  westOps: { x: 1680, y: 2265 },
  northRffs: { x: 3495, y: 4310 },
  southRffs: { x: 3495, y: 1390 },
  fuelFarm: { x: 6360, y: 2340 },
  logistics: { minX: 6885, maxX: 7260, minY: 2390, maxY: 3140 },
  estuaryMinY: 4530,
  estuaryMaxY: 5280,
  publicRailY: 585,
} as const

/** Deterministic FNV-1a 32-bit hash exported as 8-hex string for layout/save pinning. */
export function fnv1aHex(input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}
