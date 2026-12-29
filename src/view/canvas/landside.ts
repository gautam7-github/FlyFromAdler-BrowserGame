import type {
  LandsideBuilding,
  LandsidePerson,
  LandsideRailLine,
  LandsideRoadPath,
  LandsideTrain,
  LandsideVehicle,
  LandsideZone,
  Point,
  SimState,
} from '../../model/types'
import { ADLER_ROOF_ACCENTS } from '../../model/airports/adler/visuals/surfaceMaterials'
import { dot, line, project, ring, TAU, type Camera, type Context } from './map'
import { drawSvgAsset, warmSvgAssets } from './svg-atlas'
import { hexRgba, mixHex, worldShadowVector, type SolarState } from './day-night'
import { paintBuildingDepth, roofSvgAlpha } from './building-style'
import {
  paintAirportCoach,
  paintLondonBlackCab,
  paintRailCar,
  paintSedanCar,
  paintSuvCar,
  paintTflBus,
  paintPodCar,
} from './vehicle-models'

let landsideWarmed = false
function ensureLandsideWarmed() {
  if (landsideWarmed) return
  landsideWarmed = true
  warmSvgAssets([
    'landside/carpark-car-compact',
    'landside/carpark-car-red',
    'landside/carpark-car-blue',
    'buildings/solar-panel-array',
    'buildings/t5-roof-hvac',
    'buildings/mscp-spiral-ramp',
    'buildings/hotel-atrium-roof',
    'buildings/taxi-rank-canopy',
    'buildings/ev-charging-bay',
  ])
}

/**
 * SimAirport-quality landside scenery, terminal headhouses,
 * multi-storey car parks, bus stations, rail tunnels & trains,
 * POD PRT guideway, airport hotels, perimeter road portals,
 * vehicular traffic, and walking pedestrians with luggage.
 * Strictly read-only on SimState; harmonized with live SolarState day/night cycle
 * and terminals.ts architectural roof/glass/shadow palette.
 */

const clamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo

const finite = (v: number | undefined, fallback = 0): number =>
  typeof v === 'number' && Number.isFinite(v) ? v : fallback

/** Deterministic 0..1 hash from world coordinates so organic details never flicker. */
function hash2(x: number, y: number, salt = 0): number {
  let h = (Math.imul(Math.round(x * 10), 374761393) ^ Math.imul(Math.round(y * 10), 668265263) ^ Math.imul(salt, 1442695041)) | 0
  h = Math.imul(h ^ (h >>> 13), 1274126177)
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295
}

type Rgb = [number, number, number]

function rgbCss(c: Rgb, alpha = 1): string {
  const r = Math.round(clamp(c[0], 0, 255))
  const g = Math.round(clamp(c[1], 0, 255))
  const b = Math.round(clamp(c[2], 0, 255))
  return alpha >= 0.999 ? `rgb(${r},${g},${b})` : `rgba(${r},${g},${b},${clamp(alpha, 0, 1).toFixed(3)})`
}

function mixRgb(a: Rgb, b: Rgb, t: number): Rgb {
  const k = clamp(t, 0, 1)
  return [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k]
}

interface LandsidePalette {
  grassField: string
  grassStripe: string
  grassIsland: string
  grassEdge: string
  concreteCurb: string
  sidewalk: string
  sidewalkSeam: string
  roadShoulder: string
  roadKerb: string
  roadAsphalt: string
  roadLine: string
  roadCenter: string
  carparkAsphalt: string
  carparkLine: string
  pondBank: string
  pondShallow: string
  pondDeep: string
  pondReflect: string
  treeDark: string
  treeMid: string
  treeSun: string
  treeCrown: string
  canopyGlass: string
  canopyFrame: string
  flowerWarm: string
  flowerCool: string
  flowerSoft: string
  lampGlow: number
}

function buildPalette(solar: SolarState): LandsidePalette {
  const day = clamp(solar.daylight, 0, 1)
  const dusk = clamp(solar.duskFactor, 0, 1)
  const night = clamp(solar.nightFactor, 0, 1)
  const tac = solar.tacticalDark

  if (tac) {
    return {
      grassField: '#13221f',
      grassStripe: '#182b27',
      grassIsland: '#1a3029',
      grassEdge: '#0c1816',
      concreteCurb: '#374654',
      sidewalk: '#293542',
      sidewalkSeam: 'rgba(130,160,185,0.14)',
      roadShoulder: 'rgba(8,14,18,0.45)',
      roadKerb: '#455768',
      roadAsphalt: '#222d37',
      roadLine: 'rgba(205,220,235,0.46)',
      roadCenter: 'rgba(220,228,236,0.34)',
      carparkAsphalt: '#1e2832',
      carparkLine: 'rgba(180,200,218,0.28)',
      pondBank: '#26343a',
      pondShallow: '#163445',
      pondDeep: '#0d2230',
      pondReflect: 'rgba(110,175,215,0.16)',
      treeDark: '#122921',
      treeMid: '#1c3b2f',
      treeSun: '#2a5240',
      treeCrown: '#3b6a52',
      canopyGlass: '#3b5d73',
      canopyFrame: '#6a8296',
      flowerWarm: '#a0783f',
      flowerCool: '#655c8e',
      flowerSoft: '#9d7686',
      lampGlow: 0.48,
    }
  }

  const blend = (n: string, d: string, u?: string): string => {
    let c = mixHex(n, d, day)
    if (u) c = mixHex(c, u, dusk * 0.48)
    return c
  }

  return {
    grassField: blend('#11211b', '#4d6d3f', '#4a5a3a'),
    grassStripe: blend('#152820', '#587b48', '#52643f'),
    grassIsland: blend('#162b22', '#527842', '#4c5f3c'),
    grassEdge: blend('#0b1612', '#354d2b', '#2f3d28'),
    concreteCurb: blend('#2b3640', '#9da4a8', '#7e7d82'),
    sidewalk: blend('#242e38', '#8b9196', '#71717a'),
    sidewalkSeam: day > 0.4 ? 'rgba(42,50,56,0.24)' : 'rgba(130,150,170,0.14)',
    roadShoulder: `rgba(8,12,16,${(0.28 + day * 0.14).toFixed(3)})`,
    roadKerb: blend('#313e4a', '#a9afb3', '#807e84'),
    roadAsphalt: blend('#19212a', '#3b434c', '#303440'),
    roadLine: `rgba(232,238,244,${(0.38 + day * 0.42).toFixed(3)})`,
    roadCenter: `rgba(238,236,216,${(0.3 + day * 0.36).toFixed(3)})`,
    carparkAsphalt: blend('#161e27', '#353e47', '#2b303c'),
    carparkLine: `rgba(222,230,238,${(0.24 + day * 0.38).toFixed(3)})`,
    pondBank: blend('#1c2526', '#7a7560', '#5b5349'),
    pondShallow: blend('#112a3b', '#3b6d80', '#485d72'),
    pondDeep: blend('#0a1b28', '#224c63', '#293a54'),
    pondReflect: rgbCss(
      mixRgb(mixRgb([120, 160, 210], [214, 236, 250], day), [244, 182, 126], dusk * 0.72),
      0.16 + day * 0.14 + dusk * 0.12
    ),
    treeDark: blend('#0d1e17', '#2c4a26', '#2b3e24'),
    treeMid: blend('#162e23', '#426b36', '#465831'),
    treeSun: blend('#1f3f2e', '#659148', '#787e42'),
    treeCrown: blend('#284c38', '#83ab58', '#988f4c'),
    canopyGlass: blend('#3c5264', '#86aec4', '#9e8e98'),
    canopyFrame: blend('#53697c', '#cbd5df', '#a69fa8'),
    flowerWarm: blend('#5c4620', '#e3b23c', '#cf8d3a'),
    flowerCool: blend('#393252', '#8f7dc4', '#7e6ea0'),
    flowerSoft: blend('#573844', '#d98a9a', '#b6747e'),
    lampGlow: clamp(night * 0.92 + dusk * 0.45, 0, 1),
  }
}

interface PierColors {
  hullDay: string
  hullNight: string
  roofDay: string
  roofNight: string
  glassDay: string
  glassNight: string
}

/** Matches terminals.ts exact identity palettes so headhouses fuse seamlessly with airside piers. */
function terminalStyleFor(b: LandsideBuilding): PierColors {
  const key = (b.linkedTerminal ?? b.label).toUpperCase()
  if (key.includes('5')) {
    return {
      hullDay: '#263644', hullNight: '#141e27',
      roofDay: '#35485a', roofNight: '#1d2b36',
      glassDay: '#6da4c4', glassNight: '#e2bc7d',
    }
  }
  if (key.includes('2')) {
    return {
      hullDay: '#24373e', hullNight: '#132025',
      roofDay: '#344b53', roofNight: '#1b2c32',
      glassDay: '#72b0b6', glassNight: '#e4c385',
    }
  }
  if (key.includes('3')) {
    return {
      hullDay: '#2b343e', hullNight: '#171d24',
      roofDay: '#3d4854', roofNight: '#212830',
      glassDay: '#88a8b8', glassNight: '#e8c488',
    }
  }
  return {
    hullDay: '#2a283c', hullNight: '#161522',
    roofDay: '#3d3954', roofNight: '#201e2e',
    glassDay: '#9288bf', glassNight: '#e5c185',
  }
}

interface WorldBounds {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function getWorldBounds(c: Camera, marginM: number): WorldBounds {
  const z = Math.max(c.scale, 1e-4)
  const halfW = c.w / (2 * z) + marginM
  const halfH = c.h / (2 * z) + marginM
  return { minX: c.x - halfW, maxX: c.x + halfW, minY: c.y - halfH, maxY: c.y + halfH }
}

function inBounds(x: number, y: number, pad: number, b: WorldBounds): boolean {
  return x + pad >= b.minX && x - pad <= b.maxX && y + pad >= b.minY && y - pad <= b.maxY
}

function safeRoundRect(g: Context, x: number, y: number, w: number, h: number, r: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return
  if (w <= 0 || h <= 0) return
  const rr = clamp(r, 0, Math.min(w, h) * 0.5)
  g.beginPath()
  g.roundRect(x, y, w, h, rr)
}

function worldShadowOffset(solar: SolarState, scale = 1, cap = 8): { dx: number; dy: number } {
  const ws = worldShadowVector(solar, scale, cap)
  return { dx: ws.dx, dy: ws.dy }
}

function drawPolyline(g: Context, pts: Point[]) {
  if (pts.length < 2) return
  const p0 = pts[0]
  if (!Number.isFinite(p0.x) || !Number.isFinite(p0.y)) return
  g.beginPath()
  g.moveTo(p0.x, -p0.y)
  for (let i = 1; i < pts.length; i++) {
    const p = pts[i]
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    g.lineTo(p.x, -p.y)
  }
  g.stroke()
}

function drawArrowLocal(g: Context, x: number, y: number, size: number, color: string) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || size <= 0) return
  g.save()
  g.translate(x, y)
  g.fillStyle = color
  g.beginPath()
  g.moveTo(0, -size)
  g.lineTo(size * 0.62, size * 0.08)
  g.lineTo(size * 0.24, size * 0.08)
  g.lineTo(size * 0.24, size * 0.85)
  g.lineTo(-size * 0.24, size * 0.85)
  g.lineTo(-size * 0.24, size * 0.08)
  g.lineTo(-size * 0.62, size * 0.08)
  g.closePath()
  g.fill()
  g.restore()
}

/* ---------------- Underground Polyline Distance & Rail Sampler ---------------- */

interface RailSampler {
  pts: Point[]
  cumLen: number[]
  totalLen: number
}

const railSamplerCache = new WeakMap<LandsideRailLine, RailSampler>()

function getRailSampler(rail: LandsideRailLine): RailSampler {
  const cached = railSamplerCache.get(rail)
  if (cached) return cached
  const cumLen: number[] = [0]
  let total = 0
  for (let i = 1; i < rail.points.length; i++) {
    const a = rail.points[i - 1]
    const b = rail.points[i]
    const d = Math.hypot(b.x - a.x, b.y - a.y)
    total += Number.isFinite(d) ? d : 0
    cumLen.push(total)
  }
  const sampler = { pts: rail.points, cumLen, totalLen: total }
  railSamplerCache.set(rail, sampler)
  return sampler
}

function sampleRailAt(s: RailSampler, dist: number): { x: number; y: number; heading: number } | null {
  if (s.pts.length < 2 || s.totalLen <= 0.1) return null
  const d = clamp(dist, 0, s.totalLen)
  let lo = 0
  let hi = s.cumLen.length - 2
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (s.cumLen[mid + 1] < d) lo = mid + 1
    else hi = mid
  }
  const a = s.pts[lo]
  const b = s.pts[lo + 1]
  const segLen = Math.max(1e-4, s.cumLen[lo + 1] - s.cumLen[lo])
  const t = clamp((d - s.cumLen[lo]) / segLen, 0, 1)
  return {
    x: a.x + (b.x - a.x) * t,
    y: a.y + (b.y - a.y) * t,
    heading: Math.atan2(b.x - a.x, b.y - a.y),
  }
}

function isInsideUndergroundRoad(x: number, y: number, roads: LandsideRoadPath[]): boolean {
  for (const r of roads) {
    if (!r.underground || r.points.length < 2) continue
    const half = finite(r.width, 8.5) * 0.72
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1]
      const b = r.points[i]
      const vx = b.x - a.x
      const vy = b.y - a.y
      const lenSq = vx * vx + vy * vy
      if (!Number.isFinite(lenSq) || lenSq < 1) continue
      const t = ((x - a.x) * vx + (y - a.y) * vy) / lenSq
      if (t < 0.015 || t > 0.985) continue
      const px = a.x + vx * t
      const py = a.y + vy * t
      if (Math.hypot(x - px, y - py) <= half) return true
    }
  }
  return false
}

/* ---------------- Ground, Ponds, Car Parks, Roads & Rail ---------------- */

function paintGrassField(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette) {
  if (zone.radius && zone.radius > 0) {
    g.fillStyle = pal.grassField
    g.beginPath()
    g.arc(zone.x, -zone.y, zone.radius, 0, TAU)
    g.fill()
    g.strokeStyle = pal.grassEdge
    g.lineWidth = Math.max(0.8, 1.4 / Math.max(z, 0.1))
    g.stroke()
    return
  }
  const w = finite(zone.width, 0)
  const d = finite(zone.depth, 0)
  if (w <= 0 || d <= 0) return
  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))
  const rr = Math.min(10, Math.min(w, d) * 0.22)
  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, rr)
  g.fillStyle = pal.grassField
  g.fill()
  if (z >= 0.18) {
    g.save()
    safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, rr)
    g.clip()
    g.fillStyle = pal.grassStripe
    for (let sx = -w * 0.5; sx < w * 0.5; sx += 20) g.fillRect(sx, -d * 0.5, 10, d)
    g.restore()
  }
  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, rr)
  g.strokeStyle = pal.grassEdge
  g.lineWidth = 1.2
  g.stroke()
  g.restore()
}

function paintPond(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette) {
  const rx = zone.radius && zone.radius > 0 ? zone.radius : finite(zone.width, 40) * 0.5
  const ry = zone.radius && zone.radius > 0 ? zone.radius : finite(zone.depth, 28) * 0.5
  if (rx <= 1 || ry <= 1) return
  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))
  g.fillStyle = pal.pondBank
  g.beginPath(); g.ellipse(0, 0, rx + 3.2, ry + 3.2, 0, 0, TAU); g.fill()
  g.fillStyle = pal.pondShallow
  g.beginPath(); g.ellipse(0, 0, rx, ry, 0, 0, TAU); g.fill()
  g.fillStyle = pal.pondDeep
  g.beginPath(); g.ellipse(0.8, 0.8, Math.max(1, rx * 0.78), Math.max(1, ry * 0.76), 0, 0, TAU); g.fill()
  g.fillStyle = pal.pondReflect
  g.beginPath(); g.ellipse(-rx * 0.22, -ry * 0.24, Math.max(1, rx * 0.44), Math.max(0.8, ry * 0.22), -0.18, 0, TAU); g.fill()
  if (z >= 0.25) {
    g.strokeStyle = 'rgba(210,235,250,0.16)'
    g.lineWidth = Math.max(0.45, 0.7 / z)
    for (let i = 0; i < 4; i++) {
      const ox = (hash2(zone.x, zone.y, i + 7) - 0.5) * rx * 0.85
      const oy = (hash2(zone.y, zone.x, i + 19) - 0.5) * ry * 0.75
      const len = Math.max(4, rx * 0.14)
      g.beginPath(); g.moveTo(ox - len * 0.5, oy); g.quadraticCurveTo(ox, oy - 1.1, ox + len * 0.5, oy); g.stroke()
    }
    const reedCount = Math.min(12, Math.max(5, Math.round((rx + ry) / 10)))
    for (let i = 0; i < reedCount; i++) {
      const a = (i / reedCount) * TAU + hash2(zone.x, zone.y, i + 31) * 0.35
      dot(g, Math.cos(a) * (rx + 0.8), Math.sin(a) * (ry + 0.8), 1.3 + (i % 2) * 0.5, pal.treeDark)
    }
  }
  g.restore()
}

function paintCarpark(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette, solar: SolarState) {
  ensureLandsideWarmed()
  const w = finite(zone.width, 0)
  const d = finite(zone.depth, 0)
  if (w <= 4 || d <= 4) return
  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))

  const sh = worldShadowOffset(solar, 0.4, 3.5)
  safeRoundRect(g, -w * 0.5 + sh.dx, -d * 0.5 + sh.dy, w, d, 4)
  g.fillStyle = `rgba(0,0,0,${(clamp(solar.shadowAlpha, 0.08, 0.32) * 0.55).toFixed(3)})`
  g.fill()

  safeRoundRect(g, -w * 0.5 - 1.6, -d * 0.5 - 1.6, w + 3.2, d + 3.2, 5)
  g.fillStyle = pal.concreteCurb
  g.fill()

  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, 3.5)
  g.fillStyle = pal.carparkAsphalt
  g.fill()

  if (z >= 0.16) {
    const bayW = 3.6
    const bayD = Math.min(11.5, Math.max(7, d * 0.21))
    const cols = Math.floor(Math.max(0, w - 12) / bayW)
    const startX = -cols * bayW * 0.5
    const innerEdge = Math.max(5.5, d * 0.15)
    const rowOffsets = d >= 30 ? [-innerEdge - bayD, innerEdge] : [-innerEdge]
    g.strokeStyle = pal.carparkLine
    g.lineWidth = Math.max(0.32, Math.min(0.6, 0.55 / Math.max(z, 0.2)))
    for (let rIdx = 0; rIdx < rowOffsets.length; rIdx++) {
      const y0 = rowOffsets[rIdx]
      g.beginPath()
      g.moveTo(startX, rIdx === 0 ? y0 : y0 + bayD)
      g.lineTo(startX + cols * bayW, rIdx === 0 ? y0 : y0 + bayD)
      g.stroke()
      for (let i = 0; i <= cols; i++) {
        const bx = startX + i * bayW
        g.beginPath(); g.moveTo(bx, y0); g.lineTo(bx, y0 + bayD); g.stroke()
        if (rIdx === 0 && (i === 1 || i === 2) && i < cols) {
          if (!drawSvgAsset(g, 'buildings/ev-charging-bay', bx + bayW * 0.5, y0 + bayD * 0.5, bayW * 0.92, bayD * 0.85, { zoom: z, alpha: roofSvgAlpha(solar) })) {
            g.fillStyle = solar.isNight ? 'rgba(37,99,235,0.28)' : 'rgba(56,128,220,0.34)'
            g.fillRect(bx + 0.3, y0 + 0.35, bayW - 0.6, bayD - 0.7)
            if (z >= 0.45) dot(g, bx + bayW * 0.5, y0 + bayD * 0.52, 0.72, 'rgba(235,245,255,0.72)')
          }
        } else if (i < cols && hash2(zone.x + bx, zone.y + y0, rIdx * 31 + i) > 0.34) {
          // Deterministic static parked car SVG silhouette (zero SimState entities, cached on bg).
          const carSeed = hash2(zone.x + bx, zone.y + y0, 97 + rIdx * 17 + i)
          const carKeys = ['landside/carpark-car-compact', 'landside/carpark-car-red', 'landside/carpark-car-blue'] as const
          const carKey = carKeys[Math.floor(carSeed * carKeys.length) % carKeys.length]
          const cw = Math.min(2.4, bayW * 0.68)
          const cl = Math.min(4.8, bayD * 0.58)
          const cx = bx + bayW * 0.5
          const cy = y0 + bayD * 0.5 + (carSeed - 0.5) * 0.6
          const rot = rIdx === 0 ? Math.PI : 0
          if (!drawSvgAsset(g, carKey, cx, cy, cw, cl, { zoom: z, rotation: rot, alpha: solar.isNight ? 0.68 : 1 })) {
            const palette = ['#e2e8f0', '#94a3b8', '#334155', '#1e293b', '#991b1b', '#1d4ed8', '#475569', '#d6d3d1']
            const carCol = palette[Math.floor(carSeed * palette.length) % palette.length]
            g.fillStyle = 'rgba(0,0,0,0.32)'
            g.fillRect(cx - cw * 0.5 + 0.4, cy - cl * 0.5 + 0.4, cw, cl)
            g.fillStyle = solar.isNight ? mixHex('#182028', carCol, 0.55) : carCol
            g.fillRect(cx - cw * 0.5, cy - cl * 0.5, cw, cl)
            g.fillStyle = 'rgba(15,23,42,0.72)'
            g.fillRect(cx - cw * 0.38, cy - cl * 0.24, cw * 0.76, cl * 0.44)
          }
        }
      }
    }
    if (z >= 0.28 && d >= 26) {
      g.setLineDash([3.5, 3.5])
      g.strokeStyle = 'rgba(225,232,240,0.24)'
      g.lineWidth = 0.45
      g.beginPath(); g.moveTo(-w * 0.44, 0); g.lineTo(w * 0.44, 0); g.stroke()
      g.setLineDash([])
      const ay = Math.min(2.6, d * 0.08)
      g.save(); g.translate(-w * 0.36, -ay); g.rotate(Math.PI * 0.5); drawArrowLocal(g, 0, 0, 2.5, 'rgba(235,240,245,0.42)'); g.restore()
      g.save(); g.translate(w * 0.36, ay); g.rotate(-Math.PI * 0.5); drawArrowLocal(g, 0, 0, 2.5, 'rgba(235,240,245,0.42)'); g.restore()
    }
  }

  if (pal.lampGlow > 0.18 && z >= 0.14 && typeof g.createRadialGradient === 'function') {
    for (const sx of [-w * 0.32, w * 0.32]) {
      const grad = g.createRadialGradient(sx, 0, 0, sx, 0, 16)
      if (grad && typeof grad.addColorStop === 'function') {
        grad.addColorStop(0, `rgba(255,216,138,${(0.24 * pal.lampGlow).toFixed(3)})`)
        grad.addColorStop(1, 'rgba(255,216,138,0)')
        g.fillStyle = grad
        g.beginPath(); g.arc(sx, 0, 16, 0, TAU); g.fill()
      }
      dot(g, sx, 0, 0.85, '#ffe5a3')
    }
  }
  g.restore()
}

function paintRailLines(g: Context, lines: LandsideRailLine[], z: number, solar: SolarState) {
  if (!lines.length) return
  const nf = clamp(solar.nightFactor, 0, 1)
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'round'

  // Elevated surface POD PRT guideway track (underground rail tunnels stay hidden beneath runways/terminals)
  for (const r of lines) {
    if (r.underground || r.points.length < 2) continue
    const sh = worldShadowOffset(solar, 0.55, 3.2)
    // Drop shadow under elevated viaduct
    if (solar.shadowAlpha > 0.04) {
      g.save()
      g.translate(sh.dx, sh.dy)
      g.strokeStyle = `rgba(0,0,0,${clamp(solar.shadowAlpha * 0.72, 0, 0.28).toFixed(3)})`
      g.lineWidth = 7.4
      drawPolyline(g, r.points)
      g.restore()
    }
    // Viaduct concrete deck + outer safety curbs
    g.strokeStyle = mixHex('#3b4c5e', '#d6dde5', solar.daylight * 0.85)
    g.lineWidth = 6.6
    drawPolyline(g, r.points)
    g.strokeStyle = mixHex('#25313d', '#9aa6b2', solar.daylight * 0.8)
    g.lineWidth = 4.4
    drawPolyline(g, r.points)
    // Central inductive guideway strip (cyan glow at dusk/night)
    g.strokeStyle = hexRgba('#0ea5e9', 0.45 + nf * 0.42)
    g.lineWidth = 1.05
    drawPolyline(g, r.points)
    // Support pier columns along underside at close zoom
    if (z >= 0.35) {
      let acc = 24
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1], b = r.points[i]
        const len = Math.hypot(b.x - a.x, b.y - a.y)
        if (!Number.isFinite(len) || len < 1) continue
        if (len >= acc) {
          const t = acc / len
          dot(g, a.x + (b.x - a.x) * t, -(a.y + (b.y - a.y) * t), 1.05, '#0ea5e9')
          acc = 32
        } else acc -= len
      }
    }
  }
  g.restore()
}

function paintTunnelPortal(g: Context, pt: Point, headingIntoTunnel: number, width: number, z: number, pal: LandsidePalette, solar: SolarState) {
  if (!Number.isFinite(pt.x) || !Number.isFinite(pt.y)) return
  const hw = width * 0.5 + 1.8
  g.save()
  g.translate(pt.x, -pt.y)
  g.rotate(headingIntoTunnel)
  // Wing walls flanking descending ramp
  g.fillStyle = pal.concreteCurb
  g.fillRect(-hw - 2.2, -2, 2.2, 16)
  g.fillRect(hw, -2, 2.2, 16)
  // Dark recessed tunnel mouth
  g.fillStyle = '#090e14'
  g.fillRect(-hw + 1.5, -5, (hw - 1.5) * 2, 7.5)
  // Concrete lintel headwall beam
  g.fillStyle = mixHex('#4a5560', '#cbd5e1', solar.daylight * 0.72)
  g.strokeStyle = '#334155'
  g.lineWidth = 0.8
  g.fillRect(-hw - 2.2, -5.8, (hw + 2.2) * 2, 3.8)
  g.strokeRect(-hw - 2.2, -5.8, (hw + 2.2) * 2, 3.8)
  // Amber warning portal beacons
  const beaconColor = solar.nightFactor > 0.25 ? '#fbbf24' : '#f59e0b'
  dot(g, -hw + 0.6, -3.9, 0.85, beaconColor)
  dot(g, hw - 0.6, -3.9, 0.85, beaconColor)
  if (z >= 0.4 && solar.nightFactor > 0.25) {
    const grad = g.createRadialGradient(0, -1, 0, 0, -1, 12)
    grad.addColorStop(0, `rgba(251,191,36,${(0.28 * solar.nightFactor).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(251,191,36,0)')
    g.fillStyle = grad
    g.beginPath(); g.arc(0, -1, 12, 0, TAU); g.fill()
  }
  g.restore()
}

function paintLandsideRoads(g: Context, roads: LandsideRoadPath[], z: number, pal: LandsidePalette, solar: SolarState) {
  if (!roads.length) return
  g.save()
  g.lineJoin = 'round'
  g.lineCap = 'round'

  const mainRoads = roads.filter(r => !r.underground && r.kind !== 'CARPARK_AISLE' && r.points.length >= 2)
  const aisleRoads = roads.filter(r => !r.underground && r.kind === 'CARPARK_AISLE' && r.points.length >= 2)
  const tunnelRoads = roads.filter(r => r.underground && r.points.length >= 2)

  // Render physical surface tunnel portal mouths only (underground road bores stay hidden beneath runways)
  if (tunnelRoads.length) {
    for (const r of tunnelRoads) {
      const p0 = r.points[0]
      const p1 = r.points[1]
      const pn = r.points[r.points.length - 1]
      const pm = r.points[r.points.length - 2]
      paintTunnelPortal(g, p0, Math.atan2(p1.x - p0.x, p1.y - p0.y), finite(r.width, 8.5), z, pal, solar)
      paintTunnelPortal(g, pn, Math.atan2(pm.x - pn.x, pm.y - pn.y), finite(r.width, 8.5), z, pal, solar)
    }
  }

  // 1. Surface road shoulder shadow
  for (const r of mainRoads) {
    g.strokeStyle = pal.roadShoulder
    g.lineWidth = Math.max(2, finite(r.width, 8) + 3.4)
    drawPolyline(g, r.points)
  }
  // 2. Raised concrete kerb edge
  for (const r of mainRoads) {
    g.strokeStyle = pal.roadKerb
    g.lineWidth = Math.max(1.8, finite(r.width, 8) + 1.8)
    drawPolyline(g, r.points)
  }
  // 3. Base asphalt carriageway
  for (const r of mainRoads) {
    g.strokeStyle = pal.roadAsphalt
    g.lineWidth = Math.max(1.4, finite(r.width, 8))
    drawPolyline(g, r.points)
  }
  for (const r of aisleRoads) {
    g.strokeStyle = pal.carparkAsphalt
    g.lineWidth = Math.max(1.2, finite(r.width, 5.5))
    drawPolyline(g, r.points)
  }
  // 4. Nested white edge lines (junctions & roundabouts open cleanly)
  if (z >= 0.16) {
    for (const r of mainRoads) {
      const rw = finite(r.width, 8)
      if (rw < 4.5) continue
      g.strokeStyle = pal.roadLine
      g.lineWidth = rw - 0.8
      drawPolyline(g, r.points)
    }
    for (const r of mainRoads) {
      const rw = finite(r.width, 8)
      if (rw < 4.5) continue
      g.strokeStyle = pal.roadAsphalt
      g.lineWidth = Math.max(1, rw - 1.5)
      drawPolyline(g, r.points)
    }
  }
  // 5. Dashed dividers & approach arrows
  if (z >= 0.22) {
    g.setLineDash([5.5, 5.5])
    for (const r of mainRoads) {
      if (r.lanes < 2 && r.oneWay) continue
      g.strokeStyle = r.oneWay ? pal.roadLine : pal.roadCenter
      g.lineWidth = Math.max(0.32, Math.min(0.65, 0.52 / Math.max(z, 0.22)))
      drawPolyline(g, r.points)
    }
    g.setLineDash([])
  }
  if (z >= 0.42) {
    for (const r of mainRoads) {
      if (r.kind !== 'APPROACH' && r.kind !== 'CURB_LANE' && r.kind !== 'ROUNDABOUT') continue
      let acc = 0
      const step = r.kind === 'ROUNDABOUT' ? 38 : 65
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1], b = r.points[i]
        const dx = b.x - a.x, dy = b.y - a.y
        const len = Math.hypot(dx, dy)
        if (!Number.isFinite(len) || len < 1e-3) continue
        acc += len
        if (acc >= step) {
          acc = 0
          g.save()
          g.translate((a.x + b.x) * 0.5, -(a.y + b.y) * 0.5)
          g.rotate(Math.atan2(dx, dy))
          drawArrowLocal(g, 0, 0, 1.9, 'rgba(235,240,245,0.42)')
          g.restore()
        }
      }
    }
  }
  g.restore()
}

/* ---------------- Architectural Landside Buildings ---------------- */

function paintTerminalHeadhouse(g: Context, b: LandsideBuilding, z: number, solar: SolarState) {
  const w = finite(b.width, 60)
  const d = finite(b.depth, 160)
  if (w <= 4 || d <= 4) return
  const st = terminalStyleFor(b)
  const nf = clamp(solar.nightFactor, 0, 1)
  const df = clamp(solar.duskFactor, 0, 1)
  const tac = solar.tacticalDark
  const accent = b.accent ?? '#5aa5d9'

  // Exact terminals.ts solar-blended standing-seam zinc/aluminum roof palette
  const hullColor = tac
    ? st.hullDay
    : mixHex(mixHex(st.hullNight, '#c8ccd2', solar.daylight), '#5a5054', df * 0.16)
  const roofColor = tac
    ? st.roofDay
    : mixHex(mixHex(st.roofNight, '#d6d8dc', solar.daylight), '#6b5e5d', df * 0.12)
  const hullBorder = tac ? '#4b657a' : mixHex(mixHex('#8c949c', '#32485a', nf), '#9e7d63', df * 0.25)
  const glassColor = tac
    ? st.glassDay
    : mixHex(mixHex(st.glassDay, '#9ad0eb', 0.45), st.glassNight, nf * 0.95 + df * 0.25)
  const skylightFrame = tac ? '#4a6578' : mixHex(mixHex('#7692a6', '#273c4d', nf), '#8d7f7c', df * 0.22)
  const skylightGlass = tac
    ? '#456a82'
    : mixHex('#dcebf5', '#e2be8a', nf * 0.72 + df * 0.26)
  const ribColor = tac ? '#22313d88' : hexRgba(mixHex('#64748b', '#111b24', nf), 0.36)
  const sh = worldShadowOffset(solar, 1.15, 10)
  const isVertical = d > w * 1.4

  g.save()
  g.translate(b.x, -b.y)

  if (solar.shadowAlpha > 0.005) {
    safeRoundRect(g, -w * 0.5 + sh.dx, -d * 0.5 + sh.dy, w, d, 6)
    g.fillStyle = hexRgba('#09121a', solar.shadowAlpha)
    g.fill()
  }

  // Outer structural hull
  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, 6)
  g.fillStyle = hullColor
  g.strokeStyle = hullBorder
  g.lineWidth = 1.6
  g.fill()
  g.stroke()

  // Elevated curved inner roof deck
  const inset = 3.5
  safeRoundRect(g, -w * 0.5 + inset, -d * 0.5 + inset, w - inset * 2, d - inset * 2, 4)
  g.fillStyle = roofColor
  g.fill()

  // Normalize drawing axis so long axis is horizontal (lx) and short depth is vertical (ly)
  const lx = isVertical ? d : w
  const ly = isVertical ? w : d
  g.save()
  if (isVertical) g.rotate(Math.PI * 0.5)

  // Sunlit roof sheen opposite shadow side
  if (!tac && solar.daylight > 0.25 && z >= 0.14) {
    const sheenCol = df > 0.15 ? mixHex('#fff8e6', '#ffcb88', df * 0.65) : '#f4f8fc'
    g.fillStyle = hexRgba(sheenCol, 0.22 * solar.daylight + 0.16 * df)
    g.fillRect(-lx * 0.5 + 6, -ly * 0.5 + 5, lx - 12, 3)
  }

  // Central skylight spine, solar banks, HVAC clusters, and terracotta accent trim
  if (z >= 0.14) {
    const skyH = Math.max(6, ly * 0.22)
    g.fillStyle = skylightFrame
    g.fillRect(-lx * 0.5 + 10, -skyH * 0.5, lx - 20, skyH)
    g.fillStyle = skylightGlass
    g.fillRect(-lx * 0.5 + 12, -skyH * 0.32, lx - 24, skyH * 0.64)
    g.fillStyle = ribColor
    const pitch = Math.max(20, Math.min(34, lx / 10))
    for (let x = -lx * 0.5 + pitch; x < lx * 0.5 - 10; x += pitch) {
      g.fillRect(x, -ly * 0.5 + inset, 1.6, ly - inset * 2)
    }
    if (lx > 180 && ly > 100) {
      const bandCol = tac ? '#5e4336' : mixHex(ADLER_ROOF_ACCENTS.terracottaNight, ADLER_ROOF_ACCENTS.terracottaDay, solar.daylight)
      const solarCol = tac ? '#172a3d' : mixHex(ADLER_ROOF_ACCENTS.solarNight, ADLER_ROOF_ACCENTS.solarCellDay, solar.daylight)
      const hvacCol = tac ? '#425464' : mixHex(ADLER_ROOF_ACCENTS.hvacNight, ADLER_ROOF_ACCENTS.hvacDay, solar.daylight)
      g.fillStyle = bandCol
      g.fillRect(-lx * 0.5 + 18, -ly * 0.5 + 14, lx - 36, 16)
      g.fillRect(-lx * 0.5 + 18, ly * 0.5 - 30, lx - 36, 16)
      const headSvgAlpha = roofSvgAlpha(solar)
      for (let x = -lx * 0.42; x < lx * 0.42; x += 66) {
        if (!(z >= 0.16 && drawSvgAsset(g, 'buildings/solar-panel-array', x + 21, -ly * 0.32 + 11, 42, 22, { zoom: z, alpha: headSvgAlpha }))) {
          g.fillStyle = solarCol
          g.fillRect(x, -ly * 0.32, 42, 22)
        }
        if (!(z >= 0.16 && drawSvgAsset(g, 'buildings/t5-roof-hvac', x + 21, ly * 0.2 + 9, 28, 18, { zoom: z, alpha: headSvgAlpha }))) {
          g.fillStyle = hvacCol
          g.fillRect(x + 8, ly * 0.2, 26, 18)
        }
      }
    }
  }

  // Terminal identity cornice accent stripes along both facades
  g.fillStyle = accent
  g.fillRect(-lx * 0.5 + 2, ly * 0.5 - 2.6, lx - 4, 2.2)
  g.fillRect(-lx * 0.5 + 2, -ly * 0.5 + 0.5, lx - 4, 1.5)

  // Warm glazed curtain wall on landside entrance facade
  if (z >= 0.18) {
    const winEdgeY = isVertical ? (b.x < 0 ? ly * 0.5 - 5.2 : -ly * 0.5 + 1.8) : ly * 0.5 - 5.2
    const step = 11
    for (let x = -lx * 0.5 + 8; x < lx * 0.5 - 10; x += step) {
      if (!tac && nf > 0.25 && z >= 0.26) {
        g.fillStyle = hexRgba('#ffcf78', 0.22 * nf)
        g.fillRect(x - 0.6, winEdgeY - 0.7, step - 1.2, 4.6)
      }
      g.fillStyle = glassColor
      g.fillRect(x, winEdgeY, step - 2.6, 3.2)
    }
  }

  // Rooftop HVAC plant pods
  if (z >= 0.42 && lx >= 90) {
    const hvacBody = tac ? '#4f6370' : mixHex(mixHex('#8e9aa3', '#2b3c47', nf), '#5d5b60', df * 0.2)
    for (let x = -lx * 0.5 + 42; x < lx * 0.5 - 42; x += 96) {
      const uy = -ly * 0.5 + 6
      g.fillStyle = hvacBody
      g.fillRect(x - 9, uy, 18, 6.5)
      if (z >= 0.68) {
        dot(g, x - 4, uy + 3.25, 2.1, '#1d2a32')
        dot(g, x + 4, uy + 3.25, 2.1, '#1d2a32')
      }
    }
  }

  g.restore()
  g.restore()
}

function paintMscp(g: Context, b: LandsideBuilding, z: number, solar: SolarState, pal: LandsidePalette) {
  const w = finite(b.width, 90)
  const d = finite(b.depth, 48)
  const nf = clamp(solar.nightFactor, 0, 1)
  const sh = worldShadowOffset(solar, 1.05, 9)
  const deckCol = solar.tacticalDark ? '#273440' : mixHex('#293440', '#8d969e', solar.daylight * 0.85)
  const wallCol = solar.tacticalDark ? '#3c4e5f' : mixHex('#384654', '#b4bcc2', solar.daylight * 0.85)

  g.save()
  g.translate(b.x, -b.y)

  // Multi-deck concrete facade & parapet rim with contact AO + sunlit bevel
  paintBuildingDepth(g, -w * 0.5, -d * 0.5, w, d, 5, solar, {
    fill: wallCol,
    stroke: b.accent ? hexRgba(b.accent, 0.72) : pal.concreteCurb,
    lineWidth: 1.4,
    shadowOffsetOverride: { dx: sh.dx, dy: sh.dy, alpha: solar.shadowAlpha },
  })

  // Exposed rooftop parking deck
  safeRoundRect(g, -w * 0.5 + 3, -d * 0.5 + 3, w - 6, d - 6, 3)
  g.fillStyle = deckCol
  g.fill()

  if (z >= 0.16) {
    // Painted parking stalls & miniature rooftop cars
    const bayW = 4.2
    const cols = Math.max(4, Math.floor((w - 28) / bayW))
    const startX = -cols * bayW * 0.5
    const rowY = Math.min(d * 0.25, 11)
    g.strokeStyle = `rgba(241,245,249,${(0.24 + solar.daylight * 0.34).toFixed(3)})`
    g.lineWidth = 0.45
    const carPalette = ['#e2e8f0', '#64748b', '#991b1b', '#1e3a8a', '#334155', '#0f766e', '#cbd5e1']
    for (const sgn of [-1, 1]) {
      const y0 = sgn < 0 ? -rowY - 6.5 : rowY
      for (let i = 0; i <= cols; i++) {
        const bx = startX + i * bayW
        g.beginPath(); g.moveTo(bx, y0); g.lineTo(bx, y0 + 6.5); g.stroke()
        if (i < cols && z >= 0.26 && hash2(b.x + i * 7, b.y + sgn * 19, 3) > 0.42) {
          g.fillStyle = carPalette[(i * 3 + (sgn > 0 ? 2 : 0)) % carPalette.length]
          safeRoundRect(g, bx + 0.9, y0 + 1.0, bayW - 1.8, 4.5, 0.9)
          g.fill()
        }
      }
    }

    // Twin helical concrete spiral ramp circles on corners (SVG with procedural fallback)
    const rampR = Math.min(9.5, d * 0.22)
    for (const side of [-1, 1]) {
      const rx = side * (w * 0.5 - rampR - 3)
      const ry = 0
      if (!drawSvgAsset(g, 'buildings/mscp-spiral-ramp', rx, ry, rampR * 2, rampR * 2, { zoom: z, alpha: roofSvgAlpha(solar) })) {
        dot(g, rx, ry, rampR, wallCol)
        ring(g, rx, ry, rampR * 0.72, deckCol, Math.max(1.2, rampR * 0.24))
        ring(g, rx, ry, rampR * 0.34, pal.concreteCurb, 0.7)
      }
    }

    // Stairwell core tower glowing softly warm at dusk/night
    g.fillStyle = nf > 0.25 ? '#fbbf24' : '#38bdf8'
    g.globalAlpha = nf > 0.25 ? 0.55 : 0.45
    g.fillRect(-3.5, -d * 0.5 + 1.2, 7, 4.2)
    g.globalAlpha = 1
  }

  // Iconic blue circular "P" roof marker
  const pR = Math.min(8, Math.min(w, d) * 0.18)
  dot(g, 0, 0, pR, '#1d4ed8')
  ring(g, 0, 0, pR, '#f8fafc', Math.max(0.7, pR * 0.12))
  g.fillStyle = '#ffffff'
  g.font = `800 ${Math.max(4.5, pR * 1.15)}px ui-monospace,sans-serif`
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.fillText('P', 0, 0.3)

  g.restore()
}

function paintBusStation(g: Context, b: LandsideBuilding, z: number, solar: SolarState) {
  const w = finite(b.width, 120)
  const d = finite(b.depth, 28)
  const nf = clamp(solar.nightFactor, 0, 1)
  const sh = worldShadowOffset(solar, 0.8, 6.5)
  const roofCol = solar.tacticalDark ? '#283645' : mixHex('#23303d', '#c5cdd4', solar.daylight * 0.85)

  g.save()
  g.translate(b.x, -b.y)

  // Cantilevered glass-and-steel station canopy with contact AO + signature TfL red fascia
  paintBuildingDepth(g, -w * 0.5, -d * 0.5, w, d, 4, solar, {
    fill: roofCol,
    stroke: '#c8102e',
    lineWidth: Math.max(1.2, Math.min(2.4, d * 0.08)),
    shadowOffsetOverride: { dx: sh.dx, dy: sh.dy, alpha: solar.shadowAlpha },
  })
  if (z >= 0.22) {
    const cx = -w * 0.32
    const cy = d * 0.5 - Math.min(3.5, d * 0.2)
    const cw = Math.min(28, w * 0.24)
    const ch = Math.min(7, d * 0.34)
    if (!drawSvgAsset(g, 'buildings/taxi-rank-canopy', cx, cy, cw, ch, { zoom: z, alpha: roofSvgAlpha(solar) })) {
      g.fillStyle = solar.tacticalDark ? '#334155' : '#cbd5e1'
      g.fillRect(cx - cw * 0.5, cy - ch * 0.5, cw, ch)
    }
  }

  if (z >= 0.16) {
    // Glazed skylight spine & transverse canopy ribs
    const skyH = Math.max(3, d * 0.34)
    g.fillStyle = solar.tacticalDark ? '#3a5d73' : mixHex('#2e475e', '#94c5dc', solar.daylight * 0.8)
    g.fillRect(-w * 0.5 + 4, -skyH * 0.5, w - 8, skyH)
    const ribs = Math.max(3, Math.floor(w / 14))
    g.fillStyle = 'rgba(30,41,59,0.45)'
    for (let i = 1; i < ribs; i++) {
      g.fillRect(-w * 0.5 + (w * i) / ribs, -d * 0.5 + 2, 1.2, d - 4)
    }
    // Sawtooth yellow coach apron notches along curb edge
    if (d >= 20) {
      g.fillStyle = 'rgba(245,200,72,0.58)'
      for (let i = 0; i < ribs; i++) {
        const bx = -w * 0.5 + ((i + 0.5) * w) / ribs
        g.fillRect(bx - 3.5, d * 0.5 - 2.6, 7, 1.6)
      }
    }
    // Warm linear canopy glow at dusk/night
    if (nf > 0.2) {
      g.fillStyle = hexRgba('#fde68a', 0.28 * nf)
      g.fillRect(-w * 0.5 + 4, d * 0.5 - 4.5, w - 8, 3.2)
    }
    // Tiny TfL Roundel motif on central bay
    const rr = Math.min(4.8, d * 0.22)
    if (rr >= 2.2) {
      ring(g, 0, 0, rr, '#c8102e', Math.max(0.9, rr * 0.32))
      g.fillStyle = '#0019a8'
      g.fillRect(-rr * 1.25, -rr * 0.26, rr * 2.5, rr * 0.52)
    }
  }
  g.restore()
}

function paintRailStation(g: Context, b: LandsideBuilding, z: number, solar: SolarState) {
  const w = finite(b.width, 80)
  const d = finite(b.depth, 42)
  const nf = clamp(solar.nightFactor, 0, 1)
  const sh = worldShadowOffset(solar, 0.9, 7.5)
  const roofCol = solar.tacticalDark ? '#25354a' : mixHex('#1d2a3a', '#d2dce6', solar.daylight * 0.85)
  const glassCol = solar.tacticalDark ? '#3a6282' : mixHex('#243f58', '#89bedb', solar.daylight * 0.82)

  g.save()
  g.translate(b.x, -b.y)

  if (solar.shadowAlpha > 0.005) {
    safeRoundRect(g, -w * 0.5 + sh.dx, -d * 0.5 + sh.dy, w, d, 5)
    g.fillStyle = hexRgba('#09121a', solar.shadowAlpha)
    g.fill()
  }

  // Warm interior glow under skylight at dusk/night
  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, 5)
  g.fillStyle = roofCol
  g.strokeStyle = b.accent ?? '#6950a1'
  g.lineWidth = 1.6
  g.fill()
  g.stroke()

  // Vaulted glass portal skylight
  const inset = 4
  safeRoundRect(g, -w * 0.5 + inset, -d * 0.5 + inset, w - inset * 2, d - inset * 2, 3)
  g.fillStyle = nf > 0.28 ? mixHex(glassCol, '#f0cc8c', nf * 0.48) : glassCol
  g.fill()

  if (z >= 0.16) {
    // Diagonal escalator truss frame
    g.strokeStyle = 'rgba(255,255,255,0.28)'
    g.lineWidth = 1.1
    const cols = Math.max(2, Math.floor(w / 22))
    for (let i = 1; i < cols; i++) {
      const gx = -w * 0.5 + (w * i) / cols
      g.beginPath(); g.moveTo(gx, -d * 0.5 + inset); g.lineTo(gx, d * 0.5 - inset); g.stroke()
    }
    // Minimalist rail line pills on roof
    const showHex = !b.id.includes('T4')
    const pills: { col: string; bar?: string }[] = []
    if (showHex) pills.push({ col: '#1e3a8a' })
    pills.push({ col: '#6950a1' })
    pills.push({ col: '#0019a8', bar: '#dc2626' })
    const pw = Math.min(13, Math.max(6, w * 0.16))
    const ph = Math.min(6, Math.max(3.4, d * 0.14))
    const gap = 3
    const totalW = pills.length * pw + (pills.length - 1) * gap
    pills.forEach((pill, i) => {
      const px = -totalW * 0.5 + i * (pw + gap)
      safeRoundRect(g, px, -ph * 0.5, pw, ph, ph * 0.4)
      g.fillStyle = pill.col
      g.fill()
      g.strokeStyle = '#f8fafc'
      g.lineWidth = 0.45
      g.stroke()
      if (pill.bar) {
        g.fillStyle = pill.bar
        g.fillRect(px - 0.6, -ph * 0.15, pw + 1.2, ph * 0.3)
      }
    })
  }
  g.restore()
}

function paintHotel(g: Context, b: LandsideBuilding, z: number, solar: SolarState) {
  const w = finite(b.width, 120)
  const d = finite(b.depth, 50)
  const nf = clamp(solar.nightFactor, 0, 1)
  const sh = worldShadowOffset(solar, 1.25, 11)
  const hullCol = solar.tacticalDark ? '#27303c' : mixHex('#202733', '#c8c4bc', solar.daylight * 0.85)
  const roofCol = solar.tacticalDark ? '#344150' : mixHex('#2b3442', '#e2ded6', solar.daylight * 0.85)

  g.save()
  g.translate(b.x, -b.y)

  paintBuildingDepth(g, -w * 0.5, -d * 0.5, w, d, 5, solar, {
    fill: hullCol,
    stroke: b.accent ? hexRgba(b.accent, 0.72) : '#94a3b8',
    lineWidth: 1.3,
    shadowOffsetOverride: { dx: sh.dx, dy: sh.dy, alpha: solar.shadowAlpha },
  })

  safeRoundRect(g, -w * 0.5 + 3, -d * 0.5 + 3, w - 6, d - 6, 3)
  g.fillStyle = roofCol
  g.fill()

  // Central glazed courtyard / atrium skylight (SVG with procedural fallback)
  const cw = w * 0.42
  const cd = d * 0.42
  if (!(z >= 0.16 && drawSvgAsset(g, 'buildings/hotel-atrium-roof', 0, 0, cw, cd, { zoom: z, alpha: roofSvgAlpha(solar) * (nf > 0.3 ? 0.85 : 1) }))) {
    safeRoundRect(g, -cw * 0.5, -cd * 0.5, cw, cd, 2.5)
    g.fillStyle = nf > 0.25 ? mixHex('#2c4f63', '#f5d08a', nf * 0.62) : '#6ba8c4'
    g.fill()
    g.strokeStyle = 'rgba(255,255,255,0.28)'
    g.lineWidth = 0.7
    g.stroke()
  }
  if (!solar.tacticalDark && nf > 0.25) {
    safeRoundRect(g, -cw * 0.46, -cd * 0.46, cw * 0.92, cd * 0.92, 2)
    g.fillStyle = hexRgba('#fde68a', Math.min(0.26, 0.22 * nf))
    g.fill()
  }

  // Warm illuminated guest-room window strip around facade at dusk/night
  if (z >= 0.18 && nf > 0.2) {
    g.setLineDash([4.5, 4])
    g.strokeStyle = hexRgba('#fde68a', 0.42 * nf)
    g.lineWidth = 1.4
    safeRoundRect(g, -w * 0.5 + 1.5, -d * 0.5 + 1.5, w - 3, d - 3, 4)
    g.stroke()
    g.setLineDash([])
  }
  g.restore()
}

function paintPodStation(g: Context, b: LandsideBuilding, z: number, solar: SolarState) {
  const w = finite(b.width, 54)
  const d = finite(b.depth, 42)
  const nf = clamp(solar.nightFactor, 0, 1)
  const sh = worldShadowOffset(solar, 0.75, 6)

  g.save()
  g.translate(b.x, -b.y)

  if (solar.shadowAlpha > 0.005) {
    safeRoundRect(g, -w * 0.5 + sh.dx, -d * 0.5 + sh.dy, w, d, 8)
    g.fillStyle = hexRgba('#09121a', solar.shadowAlpha)
    g.fill()
  }

  // Futuristic silver/cyan glass PRT pavilion
  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, 8)
  g.fillStyle = solar.tacticalDark ? '#1e3244' : mixHex('#182a3b', '#dce8f2', solar.daylight * 0.88)
  g.strokeStyle = '#0ea5e9'
  g.lineWidth = 1.6
  g.fill()
  g.stroke()

  safeRoundRect(g, -w * 0.5 + 5, -d * 0.5 + 5, w - 10, d - 10, 5)
  g.fillStyle = nf > 0.25 ? mixHex('#1e4e6e', '#7dd3fc', nf * 0.42) : '#93c5fd'
  g.fill()

  if (z >= 0.22) {
    // Glowing cyan autonomous docking bays
    for (const dx of [-w * 0.22, 0, w * 0.22]) {
      g.fillStyle = '#0284c7'
      g.fillRect(dx - 2.2, -d * 0.24, 4.4, d * 0.48)
      dot(g, dx, 0, 1.3, nf > 0.2 ? '#e0f2fe' : '#bae6fd')
    }
  }
  g.restore()
}

function paintControlPlaza(g: Context, b: LandsideBuilding, z: number, solar: SolarState) {
  const w = finite(b.width, 120)
  const d = finite(b.depth, 40)
  const nf = clamp(solar.nightFactor, 0, 1)
  const sh = worldShadowOffset(solar, 1.0, 8)

  g.save()
  g.translate(b.x, -b.y)

  if (solar.shadowAlpha > 0.005) {
    safeRoundRect(g, -w * 0.5 + sh.dx, -d * 0.5 + sh.dy, w, d, 5)
    g.fillStyle = hexRgba('#09121a', solar.shadowAlpha)
    g.fill()
  }

  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, 5)
  g.fillStyle = solar.tacticalDark ? '#21363d' : mixHex('#1b2e35', '#bfd0d6', solar.daylight * 0.85)
  g.strokeStyle = b.accent ?? '#58b89d'
  g.lineWidth = 1.4
  g.fill()
  g.stroke()

  if (z >= 0.16) {
    safeRoundRect(g, -w * 0.36, -d * 0.28, w * 0.72, d * 0.56, 3)
    g.fillStyle = nf > 0.25 ? mixHex('#244a55', '#e5c185', nf * 0.36) : '#7fb4bd'
    g.fill()
  }
  g.restore()
}

function paintLandsideBuilding(g: Context, b: LandsideBuilding, z: number, solar: SolarState, pal: LandsidePalette) {
  switch (b.kind) {
    case 'TERMINAL_HEADHOUSE': paintTerminalHeadhouse(g, b, z, solar); break
    case 'CARPARK_MSCP': paintMscp(g, b, z, solar, pal); break
    case 'BUS_STATION': paintBusStation(g, b, z, solar); break
    case 'RAIL_STATION': paintRailStation(g, b, z, solar); break
    case 'HOTEL': paintHotel(g, b, z, solar); break
    case 'POD_STATION': paintPodStation(g, b, z, solar); break
    case 'CONTROL_PLAZA': paintControlPlaza(g, b, z, solar); break
  }
}

function paintLandsideBuildingLabels(g: Context, buildings: LandsideBuilding[], bounds: WorldBounds, z: number, solar: SolarState) {
  if (z < 0.42 || !buildings.length) return
  const badgeBg = hexRgba(mixHex('#122230', '#0b1621', solar.nightFactor), 0.84)
  g.save()
  for (const b of buildings) {
    if (b.kind !== 'TERMINAL_HEADHOUSE' && z < 0.24) continue
    if (!inBounds(b.x, b.y, Math.max(b.width, b.depth) * 0.6 + 20, bounds)) continue
    const size = clamp(b.kind === 'TERMINAL_HEADHOUSE' ? 6.5 : 5.2, 4.2, 7.5)
    // Scale font inversely gently so labels remain legible without towering over ATC plaques
    const worldFont = clamp(size / Math.max(0.28, Math.min(z, 1.4)), 4.2, 16)
    const padX = worldFont * 0.65
    const labelW = b.label.length * worldFont * 0.6 + padX * 2
    const labelH = worldFont * 1.48
    if (b.kind === 'BUS_STATION' && b.depth < 14 && z < 0.42) continue
    safeRoundRect(g, b.x - labelW * 0.5, -b.y - labelH * 0.5, labelW, labelH, worldFont * 0.3)
    g.fillStyle = badgeBg
    g.strokeStyle = b.accent ? hexRgba(b.accent, 0.72) : 'rgba(148,163,184,0.6)'
    g.lineWidth = Math.max(0.45, 0.75 / Math.max(z, 0.2))
    g.fill()
    g.stroke()
    g.fillStyle = '#e6f0f8'
    g.font = `700 ${worldFont}px ui-monospace,'SFMono-Regular',Consolas,monospace`
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText(b.label, b.x, -b.y + worldFont * 0.04)
  }
  g.restore()
}

/* ---------------- Islands, Sidewalks, Curb Bays, Crosswalks, Doors, Lamps & Trees ---------------- */

function paintGrassIsland(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette, solar: SolarState) {
  const sh = worldShadowOffset(solar, 0.35, 2.5)
  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))
  if (zone.radius && zone.radius > 0) {
    const r = zone.radius
    g.fillStyle = `rgba(0,0,0,${(clamp(solar.shadowAlpha, 0.08, 0.3) * 0.45).toFixed(3)})`
    g.beginPath(); g.arc(sh.dx, sh.dy, r + 1.2, 0, TAU); g.fill()
    g.fillStyle = pal.concreteCurb
    g.beginPath(); g.arc(0, 0, r + 1.3, 0, TAU); g.fill()
    g.fillStyle = pal.grassIsland
    g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill()
    if (z >= 0.16) {
      g.strokeStyle = pal.grassStripe
      g.lineWidth = Math.max(1.5, r * 0.18)
      g.beginPath(); g.arc(0, 0, r * 0.62, 0, TAU); g.stroke()
      const flowerR = r * 0.42
      const petals = Math.min(18, Math.max(8, Math.round(r * 0.55)))
      const colors = [pal.flowerWarm, pal.flowerSoft, pal.flowerCool]
      for (let i = 0; i < petals; i++) {
        const a = (i / petals) * TAU
        dot(g, Math.cos(a) * flowerR, Math.sin(a) * flowerR, Math.max(1.1, r * 0.07), colors[i % colors.length])
      }
      dot(g, 0, 0, Math.max(2, r * 0.18), pal.concreteCurb)
      dot(g, 0, 0, Math.max(1.2, r * 0.11), pal.treeMid)
      dot(g, -r * 0.03, -r * 0.03, Math.max(0.7, r * 0.055), pal.treeSun)
    }
  } else {
    const w = finite(zone.width, 0), d = finite(zone.depth, 0)
    if (w > 1 && d > 1) {
      const rr = Math.min(8, Math.min(w, d) * 0.45)
      safeRoundRect(g, -w * 0.5 - 0.9, -d * 0.5 - 0.9, w + 1.8, d + 1.8, rr + 0.6)
      g.fillStyle = pal.concreteCurb; g.fill()
      safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, rr)
      g.fillStyle = pal.grassIsland; g.fill()
      if (z >= 0.3 && w > 8 && d >= 10) {
        const count = Math.min(12, Math.max(2, Math.floor(w / 8)))
        for (let i = 0; i < count; i++) {
          const fx = -w * 0.38 + (i / Math.max(1, count - 1)) * w * 0.76
          dot(g, fx, 0, Math.min(1.5, d * 0.22), i % 2 === 0 ? pal.flowerWarm : pal.flowerSoft)
        }
      }
    }
  }
  g.restore()
}

function paintSidewalk(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette) {
  const w = finite(zone.width, 0), d = finite(zone.depth, 0)
  if (w <= 1 || d <= 1) return
  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))
  safeRoundRect(g, -w * 0.5 - 0.6, -d * 0.5 - 0.6, w + 1.2, d + 1.2, 2.5)
  g.fillStyle = pal.roadShoulder; g.fill()
  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, 2)
  g.fillStyle = pal.sidewalk; g.fill()
  g.strokeStyle = pal.concreteCurb; g.lineWidth = 0.65; g.stroke()
  if (z >= 0.48) {
    g.strokeStyle = pal.sidewalkSeam; g.lineWidth = 0.32
    for (let x = -w * 0.5 + 4.5; x < w * 0.5; x += 4.5) {
      g.beginPath(); g.moveTo(x, -d * 0.5 + 0.5); g.lineTo(x, d * 0.5 - 0.5); g.stroke()
    }
    if (d > 5) { g.beginPath(); g.moveTo(-w * 0.5 + 0.5, 0); g.lineTo(w * 0.5 - 0.5, 0); g.stroke() }
  }
  g.restore()
}

function paintCurbBay(g: Context, zone: LandsideZone, z: number) {
  const w = finite(zone.width, 22), d = finite(zone.depth, 5.5)
  if (w <= 1 || d <= 1) return
  const isBus = zone.kind === 'BUS_BAY'
  const vertical = d > w * 1.4
  const bayLen = Math.max(w, d), bayWid = Math.min(w, d)

  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))
  if (isBus) {
    g.fillStyle = 'rgba(155, 34, 46, 0.38)'
    g.fillRect(-w * 0.5, -d * 0.5, w, d)
    g.strokeStyle = 'rgba(245, 200, 72, 0.85)'
    g.lineWidth = 0.65
    g.strokeRect(-w * 0.5, -d * 0.5, w, d)
  } else {
    g.fillStyle = 'rgba(225, 195, 88, 0.14)'
    g.fillRect(-w * 0.5, -d * 0.5, w, d)
    g.setLineDash([2.8, 2.2])
    g.strokeStyle = 'rgba(245, 208, 86, 0.8)'
    g.lineWidth = 0.55
    g.strokeRect(-w * 0.5, -d * 0.5, w, d)
    g.setLineDash([])
  }
  if (z >= 0.42 && bayLen >= 12) {
    const label = zone.label ?? (isBus ? 'BUS' : 'DROP OFF')
    const px = Math.min(3.6, Math.max(2.1, bayWid * 0.46))
    g.save()
    if (vertical) g.rotate(-Math.PI * 0.5)
    g.fillStyle = isBus ? 'rgba(255,230,130,0.82)' : 'rgba(245,235,195,0.68)'
    g.font = `700 ${px}px ui-monospace,'SFMono-Regular',Consolas,monospace`
    g.textAlign = 'center'; g.textBaseline = 'middle'
    g.fillText(label.toUpperCase().slice(0, 10), 0, 0.15)
    g.restore()
  }
  g.restore()
}

function paintCrosswalk(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette, solar: SolarState) {
  const w = finite(zone.width, 6), d = finite(zone.depth, 10)
  if (w <= 1 || d <= 1) return
  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))
  const stripeW = 0.68, gap = 0.68
  const count = Math.max(3, Math.floor(d / (stripeW + gap)))
  const total = count * stripeW + (count - 1) * gap
  const startY = -total * 0.5
  g.fillStyle = `rgba(241,245,249,${solar.isNight ? 0.88 : 0.94})`
  for (let i = 0; i < count; i++) g.fillRect(-w * 0.5, startY + i * (stripeW + gap), w, stripeW)
  if (z >= 0.2) {
    const glow = pal.lampGlow > 0.16 || solar.duskFactor > 0.25
    for (const side of [-1, 1]) {
      const by = side * (total * 0.5 + 1.35)
      if (glow) {
        const halo = g.createRadialGradient(0, by, 0, 0, by, 5.2)
        halo.addColorStop(0, `rgba(251,191,36,${(0.45 * Math.max(pal.lampGlow, solar.duskFactor * 0.7)).toFixed(3)})`)
        halo.addColorStop(1, 'rgba(251,191,36,0)')
        g.fillStyle = halo; g.beginPath(); g.arc(0, by, 5.2, 0, TAU); g.fill()
      }
      dot(g, 0, by, 0.85, '#1f2937')
      dot(g, 0, by, 0.6, glow ? '#fbbf24' : '#f59e0b')
    }
  }
  g.restore()
}

function paintTerminalDoor(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette, solar: SolarState) {
  const rawW = finite(zone.width, 14), rawD = finite(zone.depth, 5.5)
  if (rawW <= 1 || rawD <= 1) return
  const w = Math.max(rawW, rawD), d = Math.min(rawW, rawD)
  g.save()
  g.translate(zone.x, -zone.y)
  if (zone.heading) g.rotate(finite(zone.heading))
  if (pal.lampGlow > 0.15) {
    const rad = Math.max(w * 0.9, 13)
    const pool = g.createRadialGradient(0, d * 0.4, 0, 0, d * 0.4, rad)
    pool.addColorStop(0, `rgba(255,214,132,${(0.36 * pal.lampGlow).toFixed(3)})`)
    pool.addColorStop(0.55, `rgba(255,196,105,${(0.14 * pal.lampGlow).toFixed(3)})`)
    pool.addColorStop(1, 'rgba(255,196,105,0)')
    g.fillStyle = pool; g.beginPath(); g.arc(0, d * 0.4, rad, 0, TAU); g.fill()
  }
  const sh = worldShadowOffset(solar, 0.45, 2.8)
  safeRoundRect(g, -w * 0.5 + sh.dx, -d * 0.5 + sh.dy, w, d, 1.4)
  g.fillStyle = `rgba(0,0,0,${(clamp(solar.shadowAlpha, 0.08, 0.34) * 0.65).toFixed(3)})`; g.fill()
  safeRoundRect(g, -w * 0.5, -d * 0.5, w, d, 1.2)
  g.fillStyle = pal.canopyGlass; g.fill()
  g.strokeStyle = pal.canopyFrame; g.lineWidth = 0.6; g.stroke()
  if (z >= 0.3) {
    const panes = Math.max(2, Math.round(w / 4))
    g.strokeStyle = pal.canopyFrame; g.lineWidth = 0.35
    for (let i = 1; i < panes; i++) {
      const px = -w * 0.5 + (w * i) / panes
      g.beginPath(); g.moveTo(px, -d * 0.5); g.lineTo(px, d * 0.5); g.stroke()
    }
    g.fillStyle = pal.lampGlow > 0.2 ? '#fde68a' : '#e2e8f0'
    g.fillRect(-w * 0.38, -d * 0.5 + 0.25, w * 0.76, Math.max(0.55, d * 0.14))
  }
  g.restore()
}

function paintStreetLamps(g: Context, roads: LandsideRoadPath[], bounds: WorldBounds, z: number, pal: LandsidePalette) {
  if (z < 0.09) return
  const showPool = pal.lampGlow > 0.16, showHardware = z >= 0.26
  if (!showPool && !showHardware) return
  g.save()
  for (const r of roads) {
    if (r.underground) continue
    if (r.kind !== 'BOULEVARD' && r.kind !== 'PERIMETER' && r.kind !== 'APPROACH' && r.kind !== 'CURB_LANE') continue
    if (r.points.length < 2) continue
    const spacing = r.kind === 'PERIMETER' || r.kind === 'BOULEVARD' ? 56 : 44
    const edgeOffset = finite(r.width, 8) * 0.5 + 1.8
    let acc = spacing * 0.5, sideFlip = 1
    for (let i = 1; i < r.points.length; i++) {
      const a = r.points[i - 1], b = r.points[i]
      const dx = b.x - a.x, dy = b.y - a.y
      const len = Math.hypot(dx, dy)
      if (!Number.isFinite(len) || len < 1e-3) continue
      const nx = -dy / len, ny = dx / len
      let pos = 0
      while (pos + acc <= len) {
        pos += acc; acc = spacing
        const t = pos / len
        const lx = a.x + dx * t + nx * edgeOffset * sideFlip
        const ly = a.y + dy * t + ny * edgeOffset * sideFlip
        sideFlip = -sideFlip
        if (!inBounds(lx, ly, 26, bounds)) continue
        if (showPool) {
          const rad = z >= 0.24 ? 19 : 13
          const pool = g.createRadialGradient(lx, -ly, 0, lx, -ly, rad)
          pool.addColorStop(0, `rgba(255,212,128,${(0.32 * pal.lampGlow).toFixed(3)})`)
          pool.addColorStop(0.45, `rgba(255,194,96,${(0.11 * pal.lampGlow).toFixed(3)})`)
          pool.addColorStop(1, 'rgba(255,194,96,0)')
          g.fillStyle = pool; g.beginPath(); g.arc(lx, -ly, rad, 0, TAU); g.fill()
        }
        if (showHardware) { dot(g, lx, -ly, 0.72, '#334155'); dot(g, lx, -ly, 0.42, showPool ? '#fde68a' : '#cbd5e1') }
        else if (showPool) dot(g, lx, -ly, 0.9, '#fde68a')
      }
      acc -= len - pos
    }
  }
  g.restore()
}

function paintTree(g: Context, zone: LandsideZone, z: number, pal: LandsidePalette, solar: SolarState) {
  const r = clamp(zone.radius && zone.radius > 0 ? zone.radius : 6.2, 2.5, 18)
  const h = hash2(zone.x, zone.y, 13)
  const sh = worldShadowOffset(solar, Math.min(1.4, r * 0.16), r * 0.85)
  const sunLen = Math.max(0.01, Math.hypot(sh.dx, sh.dy))
  const sunNx = -sh.dx / sunLen, sunNy = -sh.dy / sunLen
  const cx = zone.x, cy = -zone.y
  if (solar.shadowAlpha > 0.04) {
    g.fillStyle = `rgba(4,10,6,${clamp(solar.shadowAlpha * 0.9, 0, 0.34).toFixed(3)})`
    g.beginPath(); g.arc(cx + sh.dx, cy + sh.dy, r * 1.02, 0, TAU); g.fill()
  }
  g.fillStyle = pal.treeDark
  g.beginPath(); g.arc(cx, cy, r, 0, TAU); g.fill()
  if (z >= 0.25) {
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + h * TAU
      dot(g, cx + Math.cos(a) * r * 0.56, cy + Math.sin(a) * r * 0.56, r * 0.48, i % 2 === 0 ? pal.treeDark : pal.treeMid)
    }
  }
  dot(g, cx + sunNx * r * 0.12, cy + sunNy * r * 0.12, r * 0.78, pal.treeMid)
  if (solar.daylight > 0.18) {
    dot(g, cx + sunNx * r * 0.24, cy + sunNy * r * 0.24, r * 0.52, pal.treeSun)
    if (z >= 0.28) dot(g, cx + sunNx * r * 0.32, cy + sunNy * r * 0.32, r * 0.24, pal.treeCrown)
  }
}

/* ---------------- Public Entry Points ---------------- */

/**
 * Renders the static landside infrastructure onto the base canvas in WORLD-SPACE.
 * Call inside `b.save(); b.translate(ox, oy); b.scale(z, z); paintLandsideBase(...); b.restore()`.
 */
export function paintLandsideBase(g: Context, s: SimState, c: Camera, solar: SolarState): void {
  const landside = s.landside
  if (!landside) return
  const z = c.scale
  if (!Number.isFinite(z) || z < 0.06) return

  const pal = buildPalette(solar)
  const bounds = getWorldBounds(c, 110)
  const zones = landside.zones
  const buildings = landside.buildings ?? []
  const railLines = landside.railLines ?? []

  g.save()

  // Layer 1: Landscaped grass fields
  for (const zone of zones) {
    if (zone.kind !== 'GRASS_FIELD') continue
    const pad = Math.max(finite(zone.radius, 0), finite(zone.width, 0) * 0.5, finite(zone.depth, 0) * 0.5)
    if (!inBounds(zone.x, zone.y, pad, bounds)) continue
    paintGrassField(g, zone, z, pal)
  }

  // Layer 2: Subtle underground rail corridors + elevated POD guideway
  if (railLines.length) paintRailLines(g, railLines, z, solar)

  // Layer 3: Retention ponds
  for (const zone of zones) {
    if (zone.kind !== 'POND') continue
    const pad = Math.max(finite(zone.radius, 40), finite(zone.width, 0) * 0.5, finite(zone.depth, 0) * 0.5)
    if (!inBounds(zone.x, zone.y, pad + 6, bounds)) continue
    paintPond(g, zone, z, pal)
  }

  // Layer 4: Surface short-stay car parks
  for (const zone of zones) {
    if (zone.kind !== 'CARPARK') continue
    const pad = Math.max(finite(zone.width, 0), finite(zone.depth, 0)) * 0.6
    if (!inBounds(zone.x, zone.y, pad + 10, bounds)) continue
    paintCarpark(g, zone, z, pal, solar)
  }

  // Layer 5: Surface roads + Main Airport Tunnel portals
  paintLandsideRoads(g, landside.roads, z, pal, solar)

  // Layer 6: Roundabout islands & planted medians
  for (const zone of zones) {
    if (zone.kind !== 'GRASS_ISLAND') continue
    const pad = Math.max(finite(zone.radius, 0), finite(zone.width, 0) * 0.5, finite(zone.depth, 0) * 0.5)
    if (!inBounds(zone.x, zone.y, pad + 4, bounds)) continue
    paintGrassIsland(g, zone, z, pal, solar)
  }

  // Layer 7: Raised sidewalks, curb bays & UK zebra crossings
  if (z >= 0.12) {
    for (const zone of zones) {
      if (zone.kind !== 'SIDEWALK') continue
      if (!inBounds(zone.x, zone.y, Math.max(finite(zone.width, 0), finite(zone.depth, 0)) * 0.6 + 4, bounds)) continue
      paintSidewalk(g, zone, z, pal)
    }
  }
  if (z >= 0.14) {
    for (const zone of zones) {
      if (zone.kind !== 'BUS_BAY' && zone.kind !== 'DROP_OFF') continue
      if (!inBounds(zone.x, zone.y, Math.max(finite(zone.width, 20), finite(zone.depth, 8)) * 0.7 + 6, bounds)) continue
      paintCurbBay(g, zone, z)
    }
    for (const zone of zones) {
      if (zone.kind !== 'CROSSWALK') continue
      if (!inBounds(zone.x, zone.y, 18, bounds)) continue
      paintCrosswalk(g, zone, z, pal, solar)
    }
  }

  // Layer 8: Terminal door vestibule canopies (bolted flush onto headhouse facades)
  if (z >= 0.14) {
    for (const zone of zones) {
      if (zone.kind !== 'TERMINAL_DOOR') continue
      if (!inBounds(zone.x, zone.y, 26, bounds)) continue
      paintTerminalDoor(g, zone, z, pal, solar)
    }
  }

  // Layer 9: Landside Buildings (Headhouses, MSCPs, Bus/Rail/POD Stations, Hotels)
  for (const b of buildings) {
    if (!inBounds(b.x, b.y, Math.max(b.width, b.depth) * 0.65 + 16, bounds)) continue
    paintLandsideBuilding(g, b, z, solar, pal)
  }

  // Layer 10: Boulevard street lamps & dusk/night light pools
  paintStreetLamps(g, landside.roads, bounds, z, pal)

  // Layer 11: Layered tree canopies with directional solar shadows
  if (z >= 0.09) {
    for (const zone of zones) {
      if (zone.kind !== 'TREE') continue
      if (!inBounds(zone.x, zone.y, finite(zone.radius, 8) + 8, bounds)) continue
      paintTree(g, zone, z, pal, solar)
    }
  }

  // Layer 12: Subtle crisp building rooftop badges
  paintLandsideBuildingLabels(g, buildings, bounds, z, solar)

  g.restore()
}

function drawLandsideVehicle(g: Context, v: LandsideVehicle, c: Camera, solar: SolarState, time: number) {
  if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.heading)) return
  const z = c.scale
  if (!Number.isFinite(z) || z <= 0) return
  const p = project(c, v)
  const margin = Math.max(32, finite(v.length, 6) * z * 3 + 20)
  if (p.x < -margin || p.x > c.w + margin || p.y < -margin || p.y > c.h + margin) return

  const rawW = Math.max(0.8, finite(v.width, 1.9) * z)
  const rawL = Math.max(1.6, finite(v.length, 4.6) * z)
  const w = v.parked ? Math.max(z >= 0.35 ? rawW : 1.0, rawW) : Math.max(z >= 0.55 ? rawW : 1.75, rawW)
  const l = v.parked ? Math.max(z >= 0.35 ? rawL : 2.1, rawL) : Math.max(z >= 0.55 ? rawL : 3.5, rawL)
  const parked = !!v.parked
  const braking = parked ? false : !!v.braking
  const signal: -1 | 0 | 1 = parked ? 0 : v.turnSignal

  g.save()
  g.translate(p.x, p.y)
  g.rotate(v.heading)
  switch (v.kind) {
    case 'CAR_SEDAN': paintSedanCar(g, w, l, v.color, v.accentColor, solar, braking, signal, time, parked, v.heading); break
    case 'CAR_SUV': paintSuvCar(g, w, l, v.color, v.accentColor, solar, braking, signal, time, parked, v.heading); break
    case 'TAXI_BLACK_CAB': paintLondonBlackCab(g, w, l, solar, braking, signal, time, v.passengers > 0, parked, v.heading); break
    case 'BUS_TFL': paintTflBus(g, w, l, v.color, v.accentColor, solar, braking, signal, time, v.heading); break
    case 'COACH': paintAirportCoach(g, w, l, v.color, v.accentColor, solar, braking, signal, time, v.heading); break
  }
  g.restore()
}

function drawLandsideTrain(g: Context, train: LandsideTrain, railMap: Map<string, LandsideRailLine>, c: Camera, solar: SolarState) {
  if (!Number.isFinite(train.x) || !Number.isFinite(train.y)) return
  const z = c.scale
  const cars = Math.max(1, Math.min(12, Math.round(finite(train.cars, 1))))
  const carLen = finite(train.carLength, 14)
  const carWid = finite(train.width, 2.8)
  const gap = train.kind === 'POD' ? 0 : 1.4
  const rail = railMap.get(train.lineId)
  const sampler = rail ? getRailSampler(rail) : null

  const drawW = Math.max(train.underground ? 1.8 : 2.1, carWid * z)
  const drawL = Math.max(train.underground ? 3.2 : 3.6, carLen * z)

  if (train.underground) {
    g.save()
    g.globalAlpha = solar.tacticalDark ? 0.52 : 0.44 + solar.nightFactor * 0.16
  }

  for (let i = 0; i < cars; i++) {
    let px = train.x, py = train.y, hd = finite(train.heading, 0)
    if (sampler && cars > 1) {
      const sign = train.reverse ? 1 : -1
      const sample = sampleRailAt(sampler, train.distance + sign * i * (carLen + gap))
      if (sample) { px = sample.x; py = sample.y; hd = train.reverse ? sample.heading + Math.PI : sample.heading }
    } else if (i > 0) {
      px -= Math.sin(hd) * i * (carLen + gap)
      py -= Math.cos(hd) * i * (carLen + gap)
    }
    const sc = project(c, { x: px, y: py })
    const pad = Math.max(24, drawL * 1.5)
    if (sc.x < -pad || sc.x > c.w + pad || sc.y < -pad || sc.y > c.h + pad) continue
    g.save()
    g.translate(sc.x, sc.y)
    g.rotate(hd)
    if (train.kind === 'POD') {
      paintPodCar(g, drawW, drawL, solar, hd)
    } else {
      paintRailCar(g, drawW, drawL, train.kind, train.color, train.accentColor, solar, i === 0, i === cars - 1, train.underground)
    }
    g.restore()
  }

  if (train.underground) g.restore()
}

function drawLandsidePerson(g: Context, person: LandsidePerson, c: Camera, solar: SolarState) {
  if (!Number.isFinite(person.x) || !Number.isFinite(person.y) || !Number.isFinite(person.heading)) return
  const pt = project(c, person)
  if (pt.x < -16 || pt.x > c.w + 16 || pt.y < -16 || pt.y > c.h + 16) return
  const z = c.scale
  const unit = clamp(Math.max(0.9, z * 0.58), 0.9, 3.2)
  const stride = Math.sin(finite(person.stridePhase, 0))
  const moving = person.speed > 0.15
  const swing = moving ? stride * unit * 0.55 : 0
  const cosH = Math.cos(person.heading), sinH = Math.sin(person.heading)
  const baseDx = clamp(finite(solar.shadowDx, 2) * 0.25, -unit * 1.4, unit * 1.4)
  const baseDy = clamp(finite(solar.shadowDy, 2) * 0.25, -unit * 1.4, unit * 1.4)

  g.save()
  g.translate(pt.x, pt.y)
  g.rotate(person.heading)
  if (solar.shadowAlpha > 0.05) {
    g.fillStyle = `rgba(0,0,0,${clamp(solar.shadowAlpha * 0.9, 0, 0.36).toFixed(3)})`
    g.beginPath()
    g.ellipse(baseDx * cosH + baseDy * sinH, -baseDx * sinH + baseDy * cosH, unit * 0.72, unit * 0.58, 0, 0, TAU)
    g.fill()
  }
  if (person.hasLuggage && z >= 0.55) {
    const bx = unit * 0.58, by = unit * 1.15 - (moving ? Math.abs(stride) * unit * 0.12 : 0)
    line(g, unit * 0.42, unit * 0.05, bx, by - unit * 0.25, '#475569', Math.max(0.35, unit * 0.14))
    g.fillStyle = person.bagColor || '#334155'
    g.strokeStyle = 'rgba(15,23,42,0.75)'; g.lineWidth = Math.max(0.25, unit * 0.1)
    safeRoundRect(g, bx - unit * 0.42, by - unit * 0.52, unit * 0.84, unit * 1.04, unit * 0.18)
    g.fill(); g.stroke()
  }
  if (z >= 0.65) {
    dot(g, -unit * 0.32, -swing, unit * 0.26, '#1f2937')
    dot(g, unit * 0.32, swing, unit * 0.26, '#1f2937')
  }
  g.fillStyle = person.coatColor || '#475569'
  g.beginPath(); g.ellipse(0, 0, unit * 0.72, unit * 0.46, 0, 0, TAU); g.fill()
  if (z >= 0.45) {
    dot(g, 0, -unit * 0.08, unit * 0.36, '#e7c6a5')
    dot(g, 0, -unit * 0.04, unit * 0.31, '#3b2f2f')
  }
  g.restore()
}

/**
 * Renders dynamic landside traffic, articulated underground rail consists,
 * surface PODs, and stride-animated pedestrians in SCREEN-SPACE.
 * Strictly read-only on SimState; vehicles inside underground road tunnels
 * are cleanly concealed beneath Runway 27R.
 */
export function paintLandsideTraffic(g: Context, c: Camera, s: SimState, solar: SolarState): void {
  const landside = s.landside
  if (!landside || !Number.isFinite(c.scale) || c.scale < 0.08) return

  const z = c.scale
  const time = finite(s.time, 0)
  const roads = landside.roads

  // 1. Live surface PODs (underground rail consists stay hidden below ground)
  if (landside.trains?.length) {
    const railMap = new Map<string, LandsideRailLine>()
    for (const rl of landside.railLines ?? []) railMap.set(rl.id, rl)
    for (const tr of landside.trains) {
      if (!tr.underground) drawLandsideTrain(g, tr, railMap, c, solar)
    }
  }

  // 2. Parked cars inside surface car parks
  if (z >= 0.14) {
    for (const v of landside.vehicles) {
      if (!v.parked) continue
      drawLandsideVehicle(g, v, c, solar, time)
    }
  }

  // 3. Moving surface road traffic (concealing cars inside underground tunnel bores)
  for (const v of landside.vehicles) {
    if (v.parked) continue
    if (isInsideUndergroundRoad(v.x, v.y, roads)) continue
    drawLandsideVehicle(g, v, c, solar, time)
  }

  // 4. Stride-animated walking pedestrians with rolling luggage
  if (z >= 0.28) {
    for (const person of landside.people) drawLandsidePerson(g, person, c, solar)
  }
}
