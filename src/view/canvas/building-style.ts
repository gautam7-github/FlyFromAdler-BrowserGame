import type { GraphEdge, GraphNode, Point, Runway, SurfaceGraph } from '../../model/types'
import type { ExclusionBox } from '../../model/airports/types'
import { hexRgba, mixHex, worldShadowVector, type SolarState } from './day-night'

type Context = CanvasRenderingContext2D

/**
 * Attenuate daylight-palette static building/roof SVGs in Night / Obsidian modes
 * so aircraft, taxi routes, stop bars, and runway markings remain highest contrast.
 */
export function roofSvgAlpha(st: SolarState): number {
  if (st.tacticalDark) return 0.42
  if (st.nightFactor > 0.25) return Math.max(0.45, 1 - st.nightFactor * 0.5)
  return 1
}

export interface BuildingObstacleBox {
  x: number
  y: number
  width: number
  depth: number
}

export interface SensorPoint {
  kind: 'anemometer' | 'noise-monitor'
  x: number
  y: number
}

function pointToSegmentDist(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const vx = bx - ax
  const vy = by - ay
  const l2 = vx * vx + vy * vy
  if (l2 < 1e-6) return Math.hypot(px - ax, py - ay)
  const t = Math.max(0, Math.min(1, ((px - ax) * vx + (py - ay) * vy) / l2))
  return Math.hypot(px - (ax + vx * t), py - (ay + vy * t))
}

function isSafeSensorPoint(
  pt: Point,
  runways: readonly Runway[],
  nodes: readonly GraphNode[],
  edges: readonly GraphEdge[],
  nodeById: Map<string, GraphNode>,
  exclusionBoxes: readonly ExclusionBox[],
  buildings: readonly BuildingObstacleBox[],
): boolean {
  // 1. Outside every runway strip (160 m lateral clears both 140 m ICAO Amd 14 and 150 m legacy/CAP 168) + 90 m RESA/strip end.
  for (const r of runways) {
    const dx = r.end.x - r.start.x
    const dy = r.end.y - r.start.y
    const len = Math.hypot(dx, dy)
    if (len < 1) continue
    const ux = dx / len
    const uy = dy / len
    const rx = pt.x - r.start.x
    const ry = pt.y - r.start.y
    const along = rx * ux + ry * uy
    const cross = Math.abs(rx * -uy + ry * ux)
    if (along >= -90 && along <= len + 90 && cross < 160) return false
  }
  // 2. Outside all exclusion boxes (+20 m margin) and building footprints (+20 m margin).
  for (const box of exclusionBoxes) {
    if (pt.x >= box.minX - 20 && pt.x <= box.maxX + 20 && pt.y >= box.minY - 20 && pt.y <= box.maxY + 20) return false
  }
  for (const b of buildings) {
    const hw = b.width * 0.5 + 20
    const hd = b.depth * 0.5 + 20
    if (Math.abs(pt.x - b.x) <= hw && Math.abs(pt.y - b.y) <= hd) return false
  }
  // 3. Clear of stands, holds, taxiway nodes (45 m) and taxiway/apron edges (55 m).
  for (const n of nodes) {
    if (Math.hypot(pt.x - n.x, pt.y - n.y) < 45) return false
  }
  for (const e of edges) {
    const a = nodeById.get(e.source)
    const b = nodeById.get(e.target)
    if (!a || !b) continue
    if (pointToSegmentDist(pt.x, pt.y, a.x, a.y, b.x, b.y) < 55) return false
  }
  return true
}

/**
 * Pure all-airport perimeter sensor siting helper.
 * Tests both sides of every deduplicated runway strip against all runway strips/RESA,
 * surface graph nodes/edges, exclusion boxes, and buildings; skips if neither side is clear.
 */
export function computePerimeterSensorPoints(
  runways: readonly Runway[],
  graph?: SurfaceGraph,
  exclusionBoxes: readonly ExclusionBox[] = [],
  buildings: readonly BuildingObstacleBox[] = [],
): SensorPoint[] {
  const nodes = graph?.nodes ?? []
  const edges = graph?.edges ?? []
  const nodeById = new Map<string, GraphNode>()
  for (const n of nodes) nodeById.set(n.id, n)

  const seenStrips = new Set<string>()
  const out: SensorPoint[] = []
  for (const r of runways) {
    const stripKey = [r.id, r.reciprocal].sort().join(':')
    if (seenStrips.has(stripKey)) continue
    seenStrips.add(stripKey)
    const dx = r.end.x - r.start.x
    const dy = r.end.y - r.start.y
    const len = Math.hypot(dx, dy)
    if (len < 1) continue
    const ux = dx / len
    const uy = dy / len
    const midW = { x: (r.start.x + r.end.x) * 0.5, y: (r.start.y + r.end.y) * 0.5 }
    // Prefer outward normal pointing away from airport origin (0, 0), fallback to opposite side.
    let ox = -uy
    let oy = ux
    if (ox * midW.x + oy * midW.y < 0) {
      ox = -ox
      oy = -oy
    }
    const sides: [number, number][] = [[ox, oy], [-ox, -oy]]

    const alongOffset = Math.min(450, len * 0.14)
    for (const [sx, sy] of sides) {
      const anem = { x: midW.x - ux * alongOffset + sx * 165, y: midW.y - uy * alongOffset + sy * 165 }
      if (isSafeSensorPoint(anem, runways, nodes, edges, nodeById, exclusionBoxes, buildings)) {
        out.push({ kind: 'anemometer', x: anem.x, y: anem.y })
        break
      }
    }

    for (const [endW, sign] of [[r.start, -1], [r.end, 1]] as const) {
      for (const [sx, sy] of sides) {
        const nm = { x: endW.x + ux * sign * 190 + sx * 175, y: endW.y + uy * sign * 190 + sy * 175 }
        if (isSafeSensorPoint(nm, runways, nodes, edges, nodeById, exclusionBoxes, buildings)) {
          out.push({ kind: 'noise-monitor', x: nm.x, y: nm.y })
          break
        }
      }
    }
  }
  return out
}

function safeRoundRect(g: Context, x: number, y: number, w: number, h: number, r: number) {
  g.beginPath()
  if (typeof g.roundRect === 'function') {
    g.roundRect(x, y, w, h, r)
  } else {
    g.rect(x, y, w, h)
  }
}

export interface BuildingDepthOptions {
  heightScale?: number
  maxShadowM?: number
  shadowScale?: number
  fill: string
  stroke: string
  lineWidth?: number
  aoExpand?: number
  shadowOffsetOverride?: { dx: number; dy: number; alpha: number }
}

/**
 * Draw Airport CEO-style 2.5D exterior depth:
 * 1) Long solar directional cast shadow
 * 2) Tight contact ambient-occlusion skirt grounding the hull onto pavement
 * 3) Rounded parapet hull + sun-facing rim highlight + shadow-side inner bevel
 */
export function paintBuildingDepth(
  g: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
  st: SolarState,
  opts: BuildingDepthOptions,
): void {
  const sh = opts.shadowOffsetOverride ?? (() => {
    const vec = worldShadowVector(st, opts.heightScale ?? 1.2, opts.maxShadowM ?? 18)
    const sc = opts.shadowScale ?? 1
    return { dx: vec.dx * sc, dy: vec.dy * sc, alpha: vec.alpha }
  })()

  if (sh.alpha > 0.005) {
    // Long directional solar cast shadow
    g.fillStyle = hexRgba('#09121a', sh.alpha)
    safeRoundRect(g, x + sh.dx, y + sh.dy, w, h, r)
    g.fill()

    // Tight contact AO skirt directly beneath footprint so building sits grounded
    const ao = opts.aoExpand ?? Math.min(3.5, Math.max(1.2, Math.min(w, h) * 0.04))
    g.fillStyle = hexRgba('#050a10', Math.min(0.28, sh.alpha * 0.95 + 0.06))
    safeRoundRect(g, x - ao * 0.35 + sh.dx * 0.14, y - ao * 0.35 + sh.dy * 0.14, w + ao * 0.7, h + ao * 0.7, r + ao * 0.35)
    g.fill()
  }

  g.fillStyle = opts.fill
  g.strokeStyle = opts.stroke
  g.lineWidth = opts.lineWidth ?? 1.2
  safeRoundRect(g, x, y, w, h, r)
  g.fill()
  g.stroke()

  // Stepped sunlit parapet highlight opposite the shadow vector & subtle opposite dark bevel
  if (!st.tacticalDark && st.daylight > 0.18 && w >= 12 && h >= 12) {
    const rim = Math.max(0.8, Math.min(2.2, Math.min(w, h) * 0.03))
    const hiAlpha = 0.28 * st.daylight + 0.14 * st.duskFactor
    const loAlpha = 0.2 * st.daylight
    const sunCol = st.duskFactor > 0.15 ? mixHex('#f8fafc', '#fde68a', st.duskFactor * 0.6) : '#f8fafc'
    const shadeCol = '#09121a'
    const sunFromTop = sh.dy >= 0
    const sunFromLeft = sh.dx >= 0
    g.fillStyle = hexRgba(sunCol, hiAlpha)
    g.fillRect(x + r * 0.6, sunFromTop ? y + 0.8 : y + h - rim - 0.8, Math.max(0, w - r * 1.2), rim)
    g.fillRect(sunFromLeft ? x + 0.8 : x + w - rim - 0.8, y + r * 0.6, rim, Math.max(0, h - r * 1.2))
    g.fillStyle = hexRgba(shadeCol, loAlpha)
    g.fillRect(x + r * 0.6, sunFromTop ? y + h - rim - 0.8 : y + 0.8, Math.max(0, w - r * 1.2), rim)
    g.fillRect(sunFromLeft ? x + w - rim - 0.8 : x + 0.8, y + r * 0.6, rim, Math.max(0, h - r * 1.2))
  }
}

/** Draw zoom-gated corrugated steel / standing-seam ribs across industrial roofs. */
export function paintCorrugatedDeck(
  g: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom: number,
  st: SolarState,
  opts?: { step?: number; horizontal?: boolean; altColor?: string },
): void {
  if (zoom < 0.14 || w < 6 || h < 6) return
  const step = Math.max(3, opts?.step ?? 10)
  const ribHex = st.tacticalDark ? '#1b2733' : mixHex('#101922', '#64748b', st.daylight)
  const ribAlpha = st.tacticalDark ? 0.36 : 0.24
  const altCol = opts?.altColor ?? hexRgba(ribHex, 0.08)
  const horiz = opts?.horizontal ?? false
  const span = horiz ? h : w
  let idx = 0
  for (let pos = 0; pos < span; pos += step) {
    const band = Math.min(step, span - pos)
    if (idx % 2 === 1) {
      g.fillStyle = altCol
      if (horiz) g.fillRect(x, y + pos, w, band)
      else g.fillRect(x + pos, y, band, h)
    }
    g.fillStyle = hexRgba(ribHex, ribAlpha)
    if (horiz) g.fillRect(x, y + pos, w, Math.max(0.55, band * 0.1))
    else g.fillRect(x + pos, y, Math.max(0.55, band * 0.1), h)
    idx++
  }
}

/**
 * SimAirport-inspired read-only schematic terminal interior cutaway.
 * Pure static geometric zones (no simulated rooms, queues, or AI cost).
 */
export function paintPierCutaway(
  g: Context,
  x: number,
  y: number,
  w: number,
  h: number,
  zoom: number,
  st: SolarState,
  vertical: boolean,
): void {
  const tac = st.tacticalDark
  const nf = st.nightFactor
  const floorBase = tac ? '#1e2c3a' : mixHex('#27333e', '#b9c0c6', st.daylight * 0.9)
  const concourseCol = tac ? '#25384a' : mixHex('#2d3d4c', '#aeb5bc', st.daylight * 0.9)
  const secureTint = tac ? 'rgba(56,189,248,0.14)' : nf > 0.35 ? 'rgba(253,224,138,0.14)' : 'rgba(29,91,138,0.10)'
  const loungeCol = tac ? '#334c63' : mixHex('#3b4e5f', '#a0a8b0', st.daylight * 0.85)
  const seatCol = tac ? '#4d6b85' : mixHex('#536b80', '#708394', st.daylight * 0.7)
  const beltCol = tac ? '#16202a' : mixHex('#18212b', '#475569', st.daylight * 0.65)
  const wallCol = tac ? '#4b657a' : mixHex('#4b5d6d', '#949aa0', st.daylight * 0.8)

  // Terrazzo terminal floor slab
  g.fillStyle = floorBase
  g.fillRect(x, y, w, h)

  if (vertical) {
    // Central walkway spine + baggage conveyor strip + flanking airside gate lounges
    const spineW = w * 0.32
    const spineX = x + (w - spineW) * 0.5
    g.fillStyle = concourseCol
    g.fillRect(spineX, y + 6, spineW, h - 12)
    g.fillStyle = secureTint
    g.fillRect(x + 3, y + 6, w - 6, h - 12)

    // Central moving walkway / baggage belt spine
    const beltW = Math.max(3, spineW * 0.24)
    g.fillStyle = beltCol
    g.fillRect(x + (w - beltW) * 0.5, y + 18, beltW, Math.max(8, h - 36))

    // Gate lounge bays & schematic seat rows along both airside walls
    if (zoom >= 0.16) {
      const bayPitch = Math.max(24, Math.min(54, h / Math.max(3, Math.floor(h / 46))))
      for (let py = y + 24; py < y + h - 24; py += bayPitch) {
        g.fillStyle = wallCol
        g.fillRect(x + 3, py, w - 6, 0.9)
        const loungeW = Math.max(4, (spineX - x) - 6)
        const loungeH = Math.max(6, bayPitch * 0.56)
        // West and east holdrooms
        g.fillStyle = loungeCol
        g.fillRect(x + 4, py + 4, loungeW, loungeH)
        g.fillRect(spineX + spineW + 2, py + 4, loungeW, loungeH)
        // Security/desk divider bar at head of holdroom
        g.fillStyle = seatCol
        if (zoom >= 0.3) {
          for (let row = 0; row < 3; row++) {
            const sy = py + 7 + row * ((loungeH - 6) / 3)
            g.fillRect(x + 6, sy, Math.max(2, loungeW - 4), 1.6)
            g.fillRect(spineX + spineW + 4, sy, Math.max(2, loungeW - 4), 1.6)
          }
        }
      }
    }
  } else {
    const spineH = h * 0.36
    const spineY = y + (h - spineH) * 0.5
    g.fillStyle = concourseCol
    g.fillRect(x + 6, spineY, w - 12, spineH)
    g.fillStyle = secureTint
    g.fillRect(x + 6, y + 2, w - 12, h - 4)

    const beltH = Math.max(2.4, spineH * 0.25)
    g.fillStyle = beltCol
    g.fillRect(x + 16, y + (h - beltH) * 0.5, Math.max(8, w - 32), beltH)

    if (zoom >= 0.16) {
      const bayPitch = Math.max(28, Math.min(64, w / Math.max(3, Math.floor(w / 52))))
      for (let px = x + 24; px < x + w - 24; px += bayPitch) {
        g.fillStyle = wallCol
        g.fillRect(px, y + 2, 0.9, h - 4)
        const loungeW = Math.max(6, bayPitch * 0.58)
        const loungeH = Math.max(3, (spineY - y) - 4)
        g.fillStyle = loungeCol
        g.fillRect(px + 4, y + 3, loungeW, loungeH)
        g.fillRect(px + 4, spineY + spineH + 1, loungeW, loungeH)
        if (zoom >= 0.3) {
          g.fillStyle = seatCol
          for (let col = 0; col < 3; col++) {
            const sx = px + 6 + col * ((loungeW - 4) / 3)
            g.fillRect(sx, y + 4.5, 1.5, Math.max(2, loungeH - 3))
            g.fillRect(sx, spineY + spineH + 2.5, 1.5, Math.max(2, loungeH - 3))
          }
        }
      }
    }
  }
}
