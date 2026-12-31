import { getAirport } from '../../model/airports'
import { standService } from '../../model/surface/ramp'
import { getAircraftDoorsLocal } from '../../model/data/aircraft-doors'
// Apron scenery is strictly visual and read-only on SimState.
// Local stand frame: (0, 0) at stopping reference, -y forward toward terminal, +y aft toward taxilane.
import type { Aircraft, GraphNode, SimState } from '../../model/types'
import { spanLimit, type SurfaceIndex } from '../../model/surface/rails'
import type { Preferences } from '../../controller/core'
import { getSolarState, hexRgba, mixHex, type SolarState } from './day-night'
import { ADLER_SURFACE_MATERIALS } from '../../model/airports/adler/visuals/surfaceMaterials'
import { line, dot, ring, text, project, type Camera, type Context } from './map'
import { drawSvgAsset, warmSvgAssets } from './svg-atlas'
import {
  paintAirstairs,
  paintApronBus,
  paintBeltLoader,
  paintCateringTruck,
  paintFollowMeCar,
  paintFuelTanker,
  paintPushbackTug,
} from './vehicle-models'
import { drawServiceIcon, drawStandStatusGlyph } from './map-symbols'

type Claim = Aircraft & { reservedStand?: string; routeDestination?: string }
type Activity = { state: 'OPEN' | 'RES' | 'IN' | 'TURN' | 'PUSH' | 'READY' | 'WAIT'; flight?: Aircraft }

const STAND_WARM_ASSETS = [
  'stands/safedock-vdgs',
  'stands/safedock-vdgs-glow',
  'stands/stopbar-multi',
  'stands/engine-intake-arc',
  'stands/fuel-hydrant-pit',
  'stands/fuel-hydrant-open',
  'stands/era-corner-beacon',
  'stands/wheel-chock-rack',
  'stands/safety-cone-cluster',
  'stands/stand-id-plaque',
  'stands/apron-drain-grate',
  'stands/marshalling-wand-pad',
  'jetbridges/jb-vestibule',
  'jetbridges/jb-fixed-link',
  'jetbridges/jb-rotunda-base',
  'jetbridges/jb-rotunda-cap',
  'jetbridges/jb-tunnel-outer',
  'jetbridges/jb-tunnel-inner',
  'jetbridges/jb-drive-bogie',
  'jetbridges/jb-docking-cab',
  'jetbridges/jb-canopy-bellows',
  'jetbridges/jb-dock-status-green',
  'ground-equipment/fegp-cabinet',
  'ground-equipment/pca-unit',
  'ground-equipment/gpu-trailer',
  'ground-equipment/air-start-unit',
  'ground-equipment/baggage-cart-empty',
  'ground-equipment/baggage-cart-loaded',
  'ground-equipment/uld-container-ake',
  'ground-equipment/uld-container-pmc',
  'ground-equipment/towbar-rack',
  'ground-equipment/work-stand-platform',
  'ground-equipment/spill-kit-bin',
  'ground-equipment/fod-bin',
  'ground-equipment/fire-extinguisher-trolley',
  'ground-equipment/cable-hose-ramp',
  'lighting/floodlight-mast-single',
  'lighting/floodlight-mast-quad',
  'lighting/floodlight-beam-cone',
  'vehicles/veh-pushback-tug-wide',
  'vehicles/veh-fuel-tanker',
  'vehicles/veh-hydrant-dispenser',
  'vehicles/veh-catering-truck',
  'vehicles/veh-belt-loader',
  'vehicles/veh-cargo-loader',
  'vehicles/veh-baggage-tractor',
  'vehicles/veh-airstairs',
  'vehicles/veh-apron-bus',
  'vehicles/veh-lavatory-truck',
  'vehicles/veh-follow-me',
  'buildings/remote-bus-shelter',
  'buildings/ramp-crew-hut',
  'buildings/helipad-fato-tlof',
  'buildings/emergency-call-point',
  'buildings/pedestrian-zebra-strip',
  'markers/mark-parking-arrow',
  'markers/mark-wingtip-clearance',
  'markers/mark-no-park-hatch',
  'markers/mark-fuel-hydrant-symbol',
  'markers/mark-fire-lane',
  'markers/mark-ground-crew-spot',
] as const

let warmed = false
function ensureWarmed() {
  if (warmed) return
  warmed = true
  warmSvgAssets(STAND_WARM_ASSETS)
}

/** Deterministic integer hash [0..2^32-1] for reproducible visual staging details. */
function hashId(id: string): number {
  let h = 2166136261
  for (let i = 0; i < id.length; i++) {
    h ^= id.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

export function standActivity(aircraft: Aircraft[], id: string): Activity {
  let claim: Activity = { state: 'OPEN' }
  for (const flight of aircraft as Claim[]) {
    if (flight.state === 'HANDED_OFF') continue
    if (flight.stand === id || flight.nodeId === id) {
      if (flight.state === 'PARKED_AT_STAND') {
        return { flight, state: flight.rampStage === 'READY_FOR_PUSHBACK' ? 'READY' : 'TURN' }
      }
      if (flight.state === 'PUSHING_BACK') return { flight, state: 'PUSH' }
      if (flight.nodeId === id && flight.state === 'HOLD_AFTER_VACATE') return { flight, state: 'WAIT' }
      claim = { state: 'IN', flight }
    } else if (flight.reservedStand === id) {
      claim = { state: 'RES', flight }
    } else if (flight.routeDestination === id) {
      claim = { state: 'IN', flight }
    }
  }
  return claim
}

/** Per-stand non-overlapping half-bay widths computed from same-pier neighbor pitch. */
interface BayBounds {
  left: number // positive metres toward local -x (port)
  right: number // positive metres toward local +x (starboard)
  span: number // safe ERA half-width strictly inside neighbor bay bounds
}

const boundsCache = new WeakMap<SurfaceIndex, Map<string, BayBounds>>()
const clamp = (v: number, lo: number, hi: number) => (v < lo ? lo : v > hi ? hi : v)

function getBayBounds(idx: SurfaceIndex, n: GraphNode): BayBounds {
  let byId = boundsCache.get(idx)
  if (!byId) {
    byId = new Map()
    for (const s of idx.stands) {
      const h = s.heading ?? 0
      const ch = Math.cos(h)
      const sh = Math.sin(h)
      let nearestL = Infinity
      let nearestR = Infinity
      for (const other of idx.stands) {
        if (other.id === s.id || s.marsConflictIds?.includes(other.id)) continue
        // Project neighbor delta into stand `s`'s local canvas frame (rotate(h) after y-flip).
        const dx = other.x - s.x
        const dyCanvas = -(other.y - s.y)
        const lx = dx * ch + dyCanvas * sh
        const ly = -dx * sh + dyCanvas * ch
        if (Math.abs(ly) > 25) continue
        const oh = other.heading ?? 0
        if (Math.cos(oh - h) < 0.7) continue
        if (lx < -10 && -lx < nearestL) nearestL = -lx
        if (lx > 10 && lx < nearestR) nearestR = lx
      }
      const left = Number.isFinite(nearestL) ? clamp(nearestL * 0.5, 22, 39) : 34
      const right = Number.isFinite(nearestR) ? clamp(nearestR * 0.5, 22, 39) : 34
      const wingHalf = spanLimit(s) * 0.43 + 3
      const span = clamp(Math.min(wingHalf, left - 1.2, right - 1.2), 19, 32)
      byId.set(s.id, { left, right, span })
    }
    boundsCache.set(idx, byId)
  }
  return byId.get(n.id) ?? { left: 28, right: 28, span: 25 }
}

function box(g: Context, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}

function visible(c: Camera, n: GraphNode, radiusM = 165) {
  const p = project(c, n)
  const r = radiusM * c.scale + 40
  return p.x >= -r && p.x <= c.w + r && p.y >= -r && p.y <= c.h + r
}

function concretePalette(solar: SolarState) {
  const d = solar.daylight
  const nf = solar.nightFactor
  const df = solar.duskFactor
  const tac = solar.tacticalDark
  const apronMat = ADLER_SURFACE_MATERIALS.find(m => m.id === 'APRON_CONCRETE')!
  const roadMat = ADLER_SURFACE_MATERIALS.find(m => m.id === 'SERVICE_ROAD')!
  return {
    slab: tac
      ? '#24303b'
      : mixHex(mixHex(apronMat.nightHex, apronMat.dayHex, d), '#3d3f46', df * 0.22),
    slabEdge: tac
      ? '#172029'
      : mixHex(mixHex('#181f26', '#2c343c', d), '#2d3036', df * 0.22),
    slabAltLight: tac
      ? 'rgba(180,200,210,0.035)'
      : hexRgba(mixHex('#7a8e9c', '#e6edf2', d), 0.05 + 0.04 * d),
    slabAltDark: tac
      ? 'rgba(10,16,22,0.16)'
      : hexRgba(mixHex('#0b1318', '#20262c', d), 0.14 + 0.04 * (1 - d)),
    joint: tac
      ? 'rgba(140,168,188,0.16)'
      : hexRgba(mixHex('#0e151b', '#d4dee6', d), 0.09 + 0.04 * nf),
    road: tac
      ? '#19222a'
      : mixHex(mixHex(roadMat.nightHex, roadMat.dayHex, d), '#282c34', df * 0.25),
    roadDash: tac
      ? 'rgba(205,214,218,0.58)'
      : hexRgba(mixHex('#cbd5e1', '#f3f6f8', d), 0.72),
    eraRed: tac ? '#c85648' : mixHex('#b84b3e', '#d64f40', d),
    yellow: tac ? '#e2c459' : mixHex('#d1b144', '#f4c94e', d),
    white: tac ? '#cbd5e1' : mixHex('#aebcc7', '#edf2f5', d),
  }
}

/** Pier wall clearance in local stand frame (-y towards pier facade). */
function hasHeadServiceRoad(airportId: string | undefined, n: GraphNode): boolean {
  const roads = getAirport(airportId).airside.serviceRoads
  if (!roads.length) return false
  const h = n.heading ?? 0
  const hx = n.x + Math.sin(h) * 58
  const hy = n.y + Math.cos(h) * 58
  for (const seg of roads) {
    const pts = seg.points
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1], b = pts[i]
      const vx = b.x - a.x, vy = b.y - a.y
      const lenSq = vx * vx + vy * vy
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((hx - a.x) * vx + (hy - a.y) * vy) / lenSq)) : 0
      const px = a.x + vx * t, py = a.y + vy * t
      if (Math.hypot(hx - px, hy - py) <= 25) return true
    }
  }
  return false
}

function standWallDist(n: GraphNode, isAlder: boolean): number {
  if (!isAlder) return 60
  if (n.maxCode === 'E' || n.maxCode === 'F') return 44
  return 28
}

function paintStandConcrete(
  g: Context,
  n: GraphNode,
  b: BayBounds,
  z: number,
  solar: SolarState,
  isAlder: boolean,
  airportId?: string,
) {
  const pal = concretePalette(solar)
  const near = z > 0.72
  const seed = hashId(n.id)
  const xL = -b.left
  const bayW = b.left + b.right
  const wallDist = standWallDist(n, isAlder)
  const yTop = -wallDist
  const bayH = wallDist + 54

  // Main poured concrete/asphalt stand pad (ADLER piers sit flush on continuous midfield apron slab).
  box(g, xL, yTop, bayW, bayH, pal.slab)

  if (z > 0.22) {
    // Subtle dark apron-to-taxilane edge bevel at aft boundary
    box(g, xL, 51, bayW, 3, pal.slabEdge)

    // Poured concrete expansion-joint slab grid (deterministic subtle weathering)
    const cols = Math.max(4, Math.round(bayW / 12))
    const rows = Math.max(5, Math.round(bayH / 14))
    const cw = bayW / cols
    const ch = bayH / rows
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        const v = (i * 17 + j * 13 + seed) % 19
        if (v < 4) box(g, xL + i * cw, yTop + j * ch, cw - 0.3, ch - 0.3, pal.slabAltDark)
        else if (v > 14) box(g, xL + i * cw, yTop + j * ch, cw - 0.3, ch - 0.3, pal.slabAltLight)
      }
    }
    if (z > 0.35) {
      g.strokeStyle = pal.joint
      g.lineWidth = Math.max(0.28, 0.35 / Math.min(2, z))
      g.beginPath()
      for (let i = 1; i < cols; i++) {
        const gx = xL + i * cw
        g.moveTo(gx, yTop)
        g.lineTo(gx, yTop + bayH)
      }
      for (let j = 1; j < rows; j++) {
        const gy = yTop + j * ch
        g.moveTo(xL, gy)
        g.lineTo(xL + bayW, gy)
      }
      g.stroke()
    }

    if (!isAlder && !hasHeadServiceRoad(airportId, n)) {
      // Legacy head-of-stand service road sits between terminal facade (-60) and ERA (-36).
      box(g, xL, -60, bayW, 4, mixHex(pal.slabEdge, pal.white, 0.22))
      box(g, xL, -56.2, bayW, 0.45, pal.yellow)
      box(g, xL, -56, bayW, 14, pal.road)
      for (let x = xL + 2; x < b.right - 2; x += 8) {
        box(g, x, -49.3, Math.min(4.2, b.right - 2 - x), 0.55, pal.roadDash)
      }
      box(g, xL, -55.8, bayW, 0.45, pal.white)
      box(g, xL, -42.3, bayW, 0.45, pal.white)
    } else if (n.bridges !== 0) {
      // Crisp pier apron edge curb right outside ADLER pier facade (never drawn on open cargo stands).
      box(g, xL, yTop, bayW, 2.2, mixHex(pal.slabEdge, pal.white, 0.22))
      box(g, xL, yTop + 2.2, bayW, 0.45, pal.yellow)
    }

    // Steel oil-interceptor trench drain along apron gutter
    const gutterY = isAlder ? yTop + 3.4 : -40.6
    if (z > 0.46) {
      const drainW = Math.min(18, bayW * 0.38)
      if (!drawSvgAsset(g, 'stands/apron-drain-grate', 0, gutterY, drainW, 1.4, { zoom: z })) {
        box(g, -drainW * 0.5, gutterY - 0.6, drainW, 1.2, '#1e252a')
      }
    }

    // Realistic rubber tire-track & subtle oil/exhaust wear along nosewheel lead-in corridor
    const wearA = solar.tacticalDark ? 0.14 : 0.08 + 0.08 * solar.daylight
    g.fillStyle = `rgba(14, 18, 22, ${wearA.toFixed(3)})`
    g.fillRect(-1.1, Math.max(yTop + 4, -24), 2.2, 68)
    g.fillRect(-5.4, 2, 1.8, 38)
    g.fillRect(3.6, 2, 1.8, 38)
    g.beginPath()
    g.ellipse(0, -10, 4.2, 5.5, 0, 0, Math.PI * 2)
    g.fill()

    // Equipment Restraint Area (ERA) crimson stand boundary strictly inside neighbor pitch
    const w = b.span
    const eraTop = isAlder ? Math.max(yTop + 4, -36) : -36
    const eraSide = isAlder ? Math.max(eraTop + 6, -23) : -23
    g.strokeStyle = pal.eraRed
    g.lineWidth = Math.max(0.75, 0.9 / Math.min(2, z))
    g.beginPath()
    g.moveTo(-w, 33)
    g.lineTo(-w, eraSide)
    g.lineTo(-w * 0.68, eraTop)
    g.lineTo(w * 0.68, eraTop)
    g.lineTo(w, eraSide)
    g.lineTo(w, 33)
    g.stroke()

    // Crisp white Airport CEO rectangular stand outline outside ERA corners
    g.strokeStyle = hexRgba(pal.white, isAlder ? 0.6 : 0.32)
    g.lineWidth = Math.max(0.55, 0.65 / Math.min(2, z))
    g.strokeRect(-w - 1.2, eraTop - 1, (w + 1.2) * 2, 34 - eraTop + 1)

    // Subtle white inner ERA shoulder margin line (clamped strictly inside pier wallDist)
    const innerTop = Math.max(yTop + 3.5, eraTop + 1)
    if (z > 0.5) {
      g.strokeStyle = hexRgba(pal.white, 0.32)
      g.lineWidth = 0.45
      g.strokeRect(-w + 0.9, innerTop, (w - 0.9) * 2, 33 - innerTop)
    }

    // Port (-x): Jetbridge sweep no-parking zone with SVG diagonal red hatch (clamped outside pier wall)
    const portX = -w + 1.4
    const portW = clamp(w * 0.44, 8.5, 14.5)
    const portY = Math.max(yTop + 4, -33)
    const portH = Math.max(12, 25 - (portY - -33))
    if (n.bridges !== 0 && !drawSvgAsset(g, 'markers/mark-no-park-hatch', portX + portW * 0.5, portY + portH * 0.5, portW, portH, { zoom: z })) {
      g.save()
      g.beginPath()
      g.rect(portX, portY, portW, portH)
      g.clip()
      for (let y = portY - 2; y < portY + portH + 30; y += 3.4) {
        line(g, portX, y, portX + portW + 28, y - portW - 28, '#c84c3e68', 0.72)
      }
      g.restore()
      g.strokeStyle = '#c84c3ea8'
      g.lineWidth = 0.7
      g.strokeRect(portX, portY, portW, portH)
    }

    // Starboard (+x): White-outlined GSE staging bay with internal equipment stalls (clamped outside pier wall)
    const stbdW = clamp(w * 0.42, 8.5, 14.0)
    const stbdX = w - stbdW - 1.4
    const stbdY = Math.max(yTop + 4, -31)
    const stbdH = Math.max(20, 3 - stbdY)
    g.strokeStyle = hexRgba(pal.white, 0.62)
    g.lineWidth = 0.7
    g.strokeRect(stbdX, stbdY, stbdW, stbdH)
    line(g, stbdX + stbdW * 0.5, stbdY, stbdX + stbdW * 0.5, stbdY + stbdH, hexRgba(pal.white, 0.36), 0.5)
    line(g, stbdX, stbdY + 12, stbdX + stbdW, stbdY + 12, hexRgba(pal.white, 0.36), 0.5)
    line(g, stbdX, stbdY + 23, stbdX + stbdW, stbdY + 23, hexRgba(pal.white, 0.36), 0.5)

    // MARS dual lead-in fork markings aligned with child bay offsets (±30 m) & Code F nose-wheel stop-bar tick
    if (n.marsGroup && n.maxCode === 'E') {
      g.save()
      g.strokeStyle = hexRgba(pal.yellow, 0.85)
      g.lineWidth = 0.72
      g.setLineDash([2.2, 1.8])
      for (const side of [-1, 1] as const) {
        g.beginPath()
        g.moveTo(0, 42)
        g.lineTo(side * 30, 8)
        g.lineTo(side * 30, -18)
        g.stroke()
      }
      g.setLineDash([])
      g.restore()
    } else if (n.maxCode === 'F' && z > 0.32) {
      line(g, -6.5, -24.5, 6.5, -24.5, pal.yellow, 1.0)
    }

    // Side wingtip clearance chevron bars at high zoom
    if (z > 0.62) {
      drawSvgAsset(g, 'markers/mark-wingtip-clearance', -b.left + 1.2, 6, 1.8, 13, { zoom: z, alpha: 0.75 })
      drawSvgAsset(g, 'markers/mark-wingtip-clearance', b.right - 1.2, 6, 1.8, 13, { zoom: z, alpha: 0.75, flipX: true })
    }

    // Twin Engine-Intake / Jet-Blast hazard semi-circles (SVG CAD asset)
    if (z > 0.36) {
      const engW = clamp(w * 0.48, 8.5, 14.2)
      const engH = engW * 0.61
      const engX = clamp(w * 0.38, 6.8, 12.2)
      const engY = -7.5
      for (const side of [-1, 1]) {
        const cx = side * engX
        if (!drawSvgAsset(g, 'stands/engine-intake-arc', cx, engY, engW, engH, { zoom: z, alpha: solar.isNight ? 0.76 : 0.96 })) {
          const rEng = engW * 0.42
          g.strokeStyle = solar.isNight ? '#d9b84a88' : '#e6c54ecc'
          g.lineWidth = 0.72
          g.beginPath()
          g.arc(cx, engY, rEng, 0, Math.PI, false)
          g.closePath()
          g.stroke()
        }
      }
    }

    // High-vis Fuel Hydrant Pits & warning ring stencils
    if (z > 0.42) {
      const pitX = clamp(w * 0.49, 9.2, 15.6)
      const pitY = -17.5
      for (const side of [-1, 1]) {
        const px = side * pitX
        if (z > 0.72) {
          drawSvgAsset(g, 'markers/mark-fuel-hydrant-symbol', px, pitY, 5.8, 5.8, { zoom: z, alpha: 0.7 })
        }
        if (!drawSvgAsset(g, 'stands/fuel-hydrant-pit', px, pitY, 4.2, 4.2, { zoom: z })) {
          box(g, px - 2.1, pitY - 2.1, 4.2, 4.2, '#c94926d0')
          dot(g, px, pitY, 1.55, '#f3c63f')
          dot(g, px, pitY, 0.72, '#1e293b')
        }
      }
    }

    // Wingwalker / headset ground crew safety spot stencil
    if (z > 0.68) {
      drawSvgAsset(g, 'markers/mark-ground-crew-spot', 6.5, -24, 3.0, 3.0, { zoom: z, alpha: 0.85 })
    }

    // Remote / walk-out stand pedestrian zebra crossing
    if (n.remoteOps && z > 0.34) {
      if (!drawSvgAsset(g, 'buildings/pedestrian-zebra-strip', -13, -34, 6.0, 20, { zoom: z })) {
        for (let y = -44; y <= -24; y += 3.2) box(g, -13, y, 6, 1.6, '#e2e8f0d8')
      }
    }

    // ERA Corner recessed amber marker studs
    if (near) {
      for (const [mx, my] of [
        [-w, -23],
        [-w, 30],
        [w, -23],
        [w, 30],
      ] as const) {
        if (!drawSvgAsset(g, 'stands/era-corner-beacon', mx, my, 2.0, 2.0, { zoom: z })) {
          dot(g, mx, my, 0.9, '#25302b')
          dot(g, mx, my, 0.62, '#df8852')
        }
      }
    }

    // ── Permanent Static Ground Equipment inside Stand Corners (strictly clear of corridor!) ──
    if (z > 0.52) {
      const sideRight = stbdX + stbdW * 0.5
      // Fixed 400 Hz Ground Power (FEGP) cabinet & PCA cooling module near pier wall edge
      const equipY = isAlder ? yTop + 3.8 : -40.3
      drawSvgAsset(g, 'ground-equipment/fegp-cabinet', -4.8, equipY, 3.0, 2.2, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/pca-unit', 7.2, equipY, 3.8, 2.6, { zoom: z })

      // Safety wheel chock rack, FOD bin, spill response locker, emergency phone at bay edges
      drawSvgAsset(g, 'stands/wheel-chock-rack', stbdX + 2.4, Math.max(yTop + 4.5, -33.2), 3.0, 1.8, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/fod-bin', stbdX + stbdW - 1.6, Math.max(yTop + 4.5, -33.2), 1.6, 1.6, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/spill-kit-bin', stbdX + stbdW - 1.6, 1.2, 2.0, 1.5, { zoom: z })
      if (z > 0.78) {
        drawSvgAsset(g, 'buildings/emergency-call-point', -w + 1.5, Math.max(yTop + 4.2, -39.5), 1.5, 1.5, { zoom: z })
      }

      // Deterministic staged non-blocking ramp props neatly parked inside starboard GSE bay stalls
      const slot1Y = stbdY + 5.8
      const slot2Y = stbdY + 17.5
      const slot3Y = stbdY + 28.5
      const leftLane = stbdX + stbdW * 0.25
      const rightLane = stbdX + stbdW * 0.75

      if (seed % 3 !== 0) {
        drawSvgAsset(g, seed % 2 === 0 ? 'ground-equipment/gpu-trailer' : 'ground-equipment/air-start-unit', rightLane, slot1Y, 2.4, 4.4, { zoom: z })
      } else {
        drawSvgAsset(g, 'ground-equipment/towbar-rack', rightLane, slot1Y + 0.5, 2.3, 5.2, { zoom: z })
      }
      if ((seed >> 2) % 3 !== 0) {
        drawSvgAsset(g, 'stands/safety-cone-cluster', leftLane, slot1Y - 1.2, 3.8, 1.9, { zoom: z })
      }
      if (stbdW >= 10.5 && (seed >> 4) % 2 === 0) {
        drawSvgAsset(g, 'ground-equipment/uld-container-ake', leftLane, slot2Y - 1.4, 2.1, 2.0, { zoom: z })
        drawSvgAsset(g, 'ground-equipment/uld-container-ake', leftLane, slot2Y + 1.4, 2.1, 2.0, { zoom: z })
      }
      if ((seed >> 6) % 3 === 0) {
        drawSvgAsset(g, 'ground-equipment/baggage-cart-empty', rightLane, slot2Y, 2.2, 4.0, { zoom: z })
      } else if ((seed >> 6) % 3 === 1 && stbdW >= 11.0) {
        drawSvgAsset(g, 'ground-equipment/uld-container-pmc', rightLane, slot2Y, 3.0, 3.7, { zoom: z })
      }
      if ((seed >> 8) % 2 === 0) {
        drawSvgAsset(g, 'ground-equipment/work-stand-platform', sideRight - 1.6, slot3Y, 2.3, 4.0, { zoom: z })
      }
    }

    // High-Mast Apron Floodlight Tower mounted on stand divider corner (head-of-stand line)
    if (z > 0.34) {
      const mastX = b.right - 2.6
      const mastY = isAlder ? yTop + 3.2 : -41.5
      const wide = b.left + b.right >= 64
      drawSvgAsset(g, wide ? 'lighting/floodlight-mast-quad' : 'lighting/floodlight-mast-single', mastX, mastY, wide ? 4.4 : 3.2, wide ? 4.4 : 3.2, { zoom: z })
    }
  }

  // Safedock T1/T2 Visual Docking Guidance System (VDGS) gantry & nose lead-in pad
  if (near) {
    const vdgsY = isAlder ? yTop + 2.6 : -35.4
    if (!drawSvgAsset(g, 'stands/safedock-vdgs', 0, vdgsY, 10.6, 4.0, { zoom: z })) {
      box(g, -5.2, vdgsY - 1.8, 10.4, 3.8, '#0f1722e8')
      g.strokeStyle = '#64748b80'
      g.lineWidth = 0.4
      g.strokeRect(-5.2, vdgsY - 1.8, 10.4, 3.8)
    }
    if (z > 0.9) {
      drawSvgAsset(g, 'stands/marshalling-wand-pad', 0, -14.5, 5.8, 5.8, { zoom: z, alpha: 0.72 })
    }
  }
}

/** Dedicated circular/octagonal Helipad FATO/TLOF pad for Charter & Heli annex (HLI00–HLI05). */
function paintHelipad(g: Context, n: GraphNode, z: number, solar: SolarState) {
  const pal = concretePalette(solar)
  const fatoR = 28
  const tlofR = 19
  g.save()
  g.translate(n.x, -n.y)
  if (n.heading) g.rotate(n.heading)

  if (!drawSvgAsset(g, 'buildings/helipad-fato-tlof', 0, 0, 68, 68, { zoom: z })) {
    // Fallback vector pad while SVG decodes or on DOM-less mock canvases.
    g.fillStyle = pal.slab
    g.strokeStyle = pal.slabEdge
    g.lineWidth = 2.0
    g.beginPath()
    g.roundRect(-34, -34, 68, 68, 14)
    g.fill()
    g.stroke()

    g.setLineDash([4, 3])
    ring(g, 0, 0, fatoR, hexRgba('#f8fafc', 0.85), Math.max(0.9, 1.4 / Math.min(2, z)))
    g.setLineDash([])

    g.fillStyle = solar.tacticalDark ? '#1c2630' : mixHex('#182028', '#2a3138', solar.daylight)
    g.beginPath()
    g.arc(0, 0, tlofR, 0, Math.PI * 2)
    g.fill()
    ring(g, 0, 0, tlofR, pal.yellow, Math.max(1.2, 2.0 / Math.min(2, z)))

    const green = solar.nightFactor > 0.25 ? '#4ade80' : '#22c55e'
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2
      dot(g, Math.cos(a) * (tlofR + 2.2), Math.sin(a) * (tlofR + 2.2), Math.max(1.1, 1.6 / Math.min(2, z)), green)
    }

    const hH = 15, hW = 10, t = 3.0
    g.fillStyle = '#f8fafc'
    g.fillRect(-hW * 0.5 - t * 0.5, -hH * 0.5, t, hH)
    g.fillRect(hW * 0.5 - t * 0.5, -hH * 0.5, t, hH)
    g.fillRect(-hW * 0.5, -t * 0.5, hW, t)
  }

  g.restore()
}

/** Realistic Remote Apron Bays (or dedicated FATO/TLOF helipad when n.helipad is true). */
function paintRemoteBay(g: Context, n: GraphNode, z: number, solar: SolarState) {
  if (n.helipad) {
    paintHelipad(g, n, z, solar)
    return
  }
  const pal = concretePalette(solar)
  const hw = 48
  const hh = 46

  g.save()
  g.translate(n.x, -n.y)
  if (n.heading) g.rotate(n.heading)

  // Chamfered concrete remote apron pad
  g.fillStyle = pal.slab
  g.strokeStyle = pal.slabEdge
  g.lineWidth = 2.0
  g.beginPath()
  g.roundRect(-hw, -hh, hw * 2, hh * 2, 10)
  g.fill()
  g.stroke()

  if (z > 0.16) {
    // Slab grid
    g.strokeStyle = pal.joint
    g.lineWidth = 0.45
    g.beginPath()
    for (let x = -hw + 12; x < hw; x += 12) {
      g.moveTo(x, -hh + 2)
      g.lineTo(x, hh - 2)
    }
    for (let y = -hh + 11.5; y < hh; y += 11.5) {
      g.moveTo(-hw + 2, y)
      g.lineTo(hw - 2, y)
    }
    g.stroke()

    // Crimson ERA perimeter
    g.strokeStyle = pal.eraRed
    g.lineWidth = 1.1
    g.beginPath()
    g.roundRect(-hw + 4, -hh + 4, (hw - 4) * 2, (hh - 4) * 2, 6)
    g.stroke()

    // Subtle rubber tire-track wear
    g.fillStyle = `rgba(18, 22, 26, ${(0.08 + 0.06 * solar.daylight).toFixed(3)})`
    g.fillRect(-1.5, -24, 3, 62)

    // Lead-in centerline + calibrated multi-type stop bars + arrow
    if (!drawSvgAsset(g, 'stands/stopbar-multi', 0, -14, 13, 21, { zoom: z })) {
      line(g, 0, -28, 0, 22, '#1a221e', 2.8)
      line(g, 0, -28, 0, 22, pal.yellow, 1.3)
    }
    drawSvgAsset(g, 'markers/mark-parking-arrow', 0, 14, 4.4, 5.6, { zoom: z })

    // Twin engine intake hazard arcs
    if (z > 0.28) {
      drawSvgAsset(g, 'stands/engine-intake-arc', -11, -5, 13, 8, { zoom: z })
      drawSvgAsset(g, 'stands/engine-intake-arc', 11, -5, 13, 8, { zoom: z })
    }

    // Fuel hydrant pits + fire lane stencil
    if (z > 0.34) {
      drawSvgAsset(g, 'stands/fuel-hydrant-pit', -16, -15, 4.4, 4.4, { zoom: z })
      drawSvgAsset(g, 'stands/fuel-hydrant-pit', 16, -15, 4.4, 4.4, { zoom: z })
      drawSvgAsset(g, 'markers/mark-fire-lane', 0, -34, 12, 4.8, { zoom: z, alpha: 0.78 })
    }

    // Remote passenger boarding shelter, crew hut, zebra walkway & staged ground gear
    if (z > 0.26) {
      drawSvgAsset(g, 'buildings/remote-bus-shelter', -34, -22, 12, 5.6, { zoom: z, rotation: Math.PI / 2 })
      drawSvgAsset(g, 'buildings/pedestrian-zebra-strip', -27, -22, 4.8, 12, { zoom: z, rotation: Math.PI / 2 })
      drawSvgAsset(g, 'buildings/ramp-crew-hut', 34, -26, 9.6, 5.0, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/fire-extinguisher-trolley', 28, -14, 1.8, 2.4, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/fod-bin', 36, -14, 1.8, 1.8, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/gpu-trailer', 34, 4, 2.6, 4.8, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/baggage-cart-loaded', 34, 16, 2.4, 4.4, { zoom: z })
      drawSvgAsset(g, 'ground-equipment/uld-container-pmc', 34, 27, 3.4, 4.2, { zoom: z })
      drawSvgAsset(g, 'stands/safety-cone-cluster', -34, 6, 4.4, 2.2, { zoom: z })
      drawSvgAsset(g, 'stands/safety-cone-cluster', 24, 28, 4.4, 2.2, { zoom: z })
    }

    // Quad-bank LED floodlight masts on north corners
    if (z > 0.24) {
      drawSvgAsset(g, 'lighting/floodlight-mast-quad', -40, -38, 5.0, 5.0, { zoom: z })
      drawSvgAsset(g, 'lighting/floodlight-mast-quad', 40, -38, 5.0, 5.0, { zoom: z })
    }
    // Night illumination cones
    if (solar.nightFactor > 0.14) {
      const a = clamp(solar.nightFactor * 0.72, 0, 0.7)
      drawSvgAsset(g, 'lighting/floodlight-beam-cone', -40, -38, 34, 44, { zoom: z, rotation: -0.45, alpha: a })
      drawSvgAsset(g, 'lighting/floodlight-beam-cone', 40, -38, 34, 44, { zoom: z, rotation: 0.45, alpha: a })
    }

    // Subtle dashed airside clearance perimeter matching legacy readability
    g.setLineDash([5, 4])
    ring(g, 0, 0, 42, hexRgba(pal.white, 0.42), 0.9)
    g.setLineDash([])
  }

  g.restore()
}

export function paintStands(
  g: Context,
  c: Camera,
  s: SimState,
  idx: SurfaceIndex,
  prefs: Preferences,
  solar?: SolarState
) {
  ensureWarmed()
  const z = c.scale
  const st = solar ?? getSolarState(s.zulu, prefs.theme)
  const isAlder = (s.airport ?? '').toUpperCase() === 'ADLER'
  g.save()

  for (const n of idx.stands) {
    if (!visible(c, n) || (n.marsGroup && n.maxCode === 'C')) continue
    const b = getBayBounds(idx, n)
    g.save()
    g.translate(n.x, -n.y)
    g.rotate(n.heading ?? 0)
    paintStandConcrete(g, n, b, z, st, isAlder, s.airport)

    // Calibrated multi-type nosewheel centerline & stop bars (clamped inside pier wallDist)
    if (prefs.taxi && z > 0.21) {
      const stopbarTop = isAlder ? -Math.max(12, standWallDist(n, true) - 3) : -31.5
      const stopbarH = Math.min(22, Math.max(12, -9 - stopbarTop))
      const stopbarCy = stopbarTop + stopbarH * 0.5
      if (!drawSvgAsset(g, 'stands/stopbar-multi', 0, stopbarCy, 13.6, stopbarH, { zoom: z })) {
        line(g, 0, 0, 0, stopbarTop + 0.5, '#1a221e', 2.6)
        line(g, 0, 0, 0, stopbarTop + 0.5, '#e2c459', 1.15)
        for (const [y, wide] of [
          [-10, 3.2],
          [-14.5, 6.2],
          [-18.5, 5.2],
          [-21.5, 4.6],
          [-24.5, 5.6],
          [-30, 4.2],
        ] as const) {
          if (y < stopbarTop + 1) continue
          line(g, -wide, y, wide, y, '#1a221e', 2)
          line(g, -wide, y, wide, y, '#e6c95e', 1.05)
        }
      }
      if (z > 0.36) {
        drawSvgAsset(g, 'markers/mark-parking-arrow', 0, -2.5, 4.2, 5.4, { zoom: z })
      }
      // Subtle extension centerline down to taxilane mouth
      line(g, 0, -9, 0, 28, '#1a221e', 2.4)
      line(g, 0, -9, 0, 28, '#e2c459', 1.05)
    }
    g.restore()
  }

  for (const n of idx.graph.nodes) {
    if (n.kind === 'REMOTE_BAY' && visible(c, n, 180)) {
      paintRemoteBay(g, n, z, st)
    }
  }

  if (prefs.taxi) {
    g.lineCap = 'round'
    for (const n of idx.stands) {
      if (!visible(c, n)) continue
      for (const e of [...idx.incoming.get(n.id)!, ...idx.outgoing.get(n.id)!]) {
        const a = idx.nodes.get(e.source)!
        const b = idx.nodes.get(e.target)!
        const push = e.kind === 'PUSHBACK_ARC'
        g.beginPath()
        g.moveTo(a.x, -a.y)
        if (e.control) g.quadraticCurveTo(e.control.x, -e.control.y, b.x, -b.y)
        else g.lineTo(b.x, -b.y)
        if (push) g.setLineDash([3, 4])
        g.strokeStyle = '#1a221e'
        g.lineWidth = Math.max(1.5 / z, 2.1)
        g.stroke()
        g.strokeStyle = push ? '#b3b9a5' : '#d7b959'
        g.lineWidth = Math.max(0.72 / z, push ? 0.68 : 1)
        g.stroke()
        if (push) {
          g.setLineDash([])
          if (z > 0.55) ring(g, b.x, -b.y, 2.3, '#a0aea5', 0.8)
        }
      }
    }
  }
  g.restore()
}

function sign(g: Context, t: string, x: number, y: number, col: string, font: number, z = 0) {
  const width = t.length * font * 0.61 + 8
  const height = font * 1.4
  if (z >= 0.7) {
    if (!drawSvgAsset(g, 'stands/stand-id-plaque', x, y, width + 2, height + 2, { zoom: 1.5 })) {
      box(g, x - width / 2, y - height / 2, width, height, '#142432f5')
    }
  } else {
    box(g, x - width / 2, y - height / 2, width, height, '#142432f5')
  }
  text(g, t, x, y + 0.5, col, font, 'center', 700)
}

function fore(c: Camera, n: GraphNode, d: number) {
  const p = project(c, n)
  const h = n.heading ?? 0
  return { x: p.x + Math.sin(h) * d * c.scale, y: p.y - Math.cos(h) * d * c.scale }
}

export function paintStandLabels(
  g: Context,
  c: Camera,
  s: SimState,
  idx: SurfaceIndex,
  prefs: Preferences,
  solar?: SolarState
) {
  const z = c.scale
  const isAlder = (s.airport ?? '').toUpperCase() === 'ADLER'
  const st = solar ?? getSolarState(s.zulu, prefs.theme)
  const paintInk = st.tacticalDark ? '#d8e4ec' : mixHex('#c8d4dc', '#f0cb48', st.daylight)
  g.save()
  for (const n of idx.stands) {
    if (!prefs.taxi || !visible(c, n)) continue
    if (n.marsGroup && n.maxCode === 'C' && z < 0.72) continue
    if (isAlder && z >= 0.3 && z < 0.62) {
      // Subtle flat painted pavement stand ID strictly on apron (outside pier wall).
      const q = fore(c, n, standWallDist(n, true) - 8)
      text(g, n.id, q.x, q.y, hexRgba(paintInk, 0.85), Math.min(11, Math.max(8, z * 16)), 'center', 700)
      continue
    }
    if (z < 0.62) continue
    // One crisp stand plaque cleanly inside the apron ahead of the terminal facade
    const q = fore(c, n, standWallDist(n, isAlder) - (isAlder ? 5 : 8))
    const h = n.heading ?? 0
    const off = z >= 1.2 ? 12 * z : 0
    sign(g, n.id, q.x + Math.cos(h) * off, q.y + Math.sin(h) * off, '#f6cf69', Math.min(12.5, Math.max(9, z * 4.4)), z)
  }
  if (prefs.taxi && z > 0.35) {
    for (const n of idx.graph.nodes) {
      if (n.kind === 'REMOTE_BAY' && visible(c, n, 180)) {
        const p = project(c, n)
        if (isAlder && z < 0.62) {
          text(g, n.id, p.x, p.y + Math.max(15, (n.helipad ? 34 : 48) * z), hexRgba(paintInk, 0.88), Math.min(10, Math.max(8, z * 16)), 'center', 700)
        } else {
          sign(g, n.id, p.x, p.y + Math.max(16, (n.helipad ? 34 : 48) * z), '#c9dadb', 10, z)
        }
      }
    }
  }
  g.restore()
}

/** Modular passenger boarding bridge anchored cleanly from terminal facade (-60) to aircraft door. */
function bridge(
  g: Context,
  n: GraphNode,
  b: BayBounds,
  a: Aircraft | undefined,
  t: number,
  s: SimState,
  z: number
) {
  const gate = s.gates?.gates[n.id]
  const installed = gate?.installedBridges ?? (n.remoteOps || n.bridges === 0 ? 0 : n.bridges === 2 ? 2 : 1)
  if (installed === 0) return

  const stage = a?.rampStage
  const open = [
    'DEBOARDING',
    'GROUND_SERVICING',
    'FUEL_DELAY',
    'FUEL_SPILL',
    'DISPATCH_WAIT',
    'SERVICE_CLEAR',
    'BOARDING_AND_LOAD',
  ].includes(stage ?? '')
  const fallbackFactor = open ? 1 : stage === 'BRIDGE_EXTENDING' ? t : stage === 'BRIDGE_RETRACTING' ? 1 - t : 0
  const activeCount = a ? standService(n, a).bridges : 0

  // Always render every physically installed jetbridge arm (1 or 2).
  // Unused arms remain physically parked/retracted (extension = 0), never disappearing!
  // Multi-joint articulated geometry (Vestibule -> Fixed Skywalk -> Rotunda A -> Outer Boom
  // -> Elbow Pivot B -> Perpendicular Approach Tunnel + Bogie -> Square Docking Cab & Bellows)
  // swings cleanly AROUND the nose cone/cockpit and seals flat (0°) onto the L1/L2 door skin!
  const isAlder = (s.airport ?? '').toUpperCase() === 'ADLER'
  const wallDist = standWallDist(n, isAlder)
  const wallY = -wallDist
  const vestY = wallY + 1.5
  const skyY = wallY + 3.0
  const rotBaseY = isAlder ? Math.max(wallY + 5.5, -24) : -36
  const doors = a ? getAircraftDoorsLocal(a.type, a.length) : undefined
  for (let door = 0; door < installed; door++) {
    const arm = gate?.bridges[door]
    const factor = arm ? arm.extension : door < activeCount ? fallbackFactor : 0
    // Keep dual bridges safely tucked inside narrower bay bounds (e.g. T5B 64m pitch).
    const wallX = clamp(-12.5 - door * 8.2, -b.left + 4.8, -8.0)
    const rotX = wallX + 1.8
    const rotY = rotBaseY + door * 2.8

    // Exact real-world aircraft L1 / L2 port fuselage skin target (fallback to parked pose).
    const doorCoord = doors?.[door] ?? doors?.[0]
    const skinX = doorCoord ? doorCoord.x : -2.2
    const skinY = doorCoord ? doorCoord.y : -16 + door * 10

    // Docked elbow pivot B sits laterally abreast of the door (strictly clear of nose & cockpit!).
    const minLateral = 7.4 + door * 1.4
    const elbowDockX = clamp(Math.min(rotX - door * 0.4, skinX - minLateral), -b.left + 3.8, skinX - 6.8)
    const elbowDockY = skinY

    // Compact retracted fold pose tucked neatly inside the red-hatched sweep bay.
    const elbowParkX = clamp(rotX - 0.8, -b.left + 4.0, -7.8)
    const elbowParkY = rotY + 4.4
    const cabParkX = elbowParkX + 0.6
    const cabParkY = elbowParkY + 4.6

    // Docked cab center sits 2.5m strictly port (-x) of door skin so accordion bellows press flat at 0°!
    const cabDockX = skinX - 2.5
    const cabDockY = skinY

    // Smooth two-phase choreography: Elbow B swings out past nose first, then Leg 2 seals square onto door.
    const boomT = clamp(factor * 1.32, 0, 1)
    const reachT = clamp((factor - 0.16) / 0.84, 0, 1)
    const ease = (u: number) => u * u * (3 - 2 * u)
    const ebT = ease(boomT)
    const rT = ease(reachT)

    const elbowX = elbowParkX + (elbowDockX - elbowParkX) * ebT
    const elbowY = elbowParkY + (elbowDockY - elbowParkY) * ebT
    const x = cabParkX + (cabDockX - cabParkX) * rT
    const y = cabParkY + (cabDockY - cabParkY) * rT

    const dx1 = elbowX - rotX
    const dy1 = elbowY - rotY
    const len1 = Math.hypot(dx1, dy1)
    const ang1 = len1 > 0.1 ? Math.atan2(dy1, dx1) : Math.PI * 0.5

    const dx2 = x - elbowX
    const dy2 = y - elbowY
    const len2 = Math.hypot(dx2, dy2)
    // Strictly perpendicular (0° pointing +x into port fuselage) once seated against the door.
    const rawAng2 = len2 > 0.1 ? Math.atan2(dy2, dx2) : Math.PI * 0.5
    const ang2 = factor > 0.88 ? 0 : rawAng2

    // 1. Terminal wall docking vestibule flush at pier facade
    if (!drawSvgAsset(g, 'jetbridges/jb-vestibule', wallX, vestY, 8.2, 4.8, { zoom: z })) {
      box(g, wallX - 4, wallY, 8, 4, '#182530')
      box(g, wallX - 2.8, wallY + 1, 5.6, 2, '#7c98aa')
    }

    // 2. Elevated fixed glazed skywalk spanning from facade vestibule to Rotunda A
    const linkDx = rotX - wallX
    const linkDy = rotY - skyY
    const linkLen = Math.hypot(linkDx, linkDy)
    const linkAng = Math.atan2(linkDx, -linkDy) + Math.PI
    if (
      !drawSvgAsset(g, 'jetbridges/jb-fixed-link', wallX, skyY, 5.2, linkLen, {
        anchorX: 0.5,
        anchorY: 0,
        rotation: linkAng,
        zoom: z,
      })
    ) {
      line(g, wallX, skyY, rotX, rotY, '#0b131a88', 6.0)
      line(g, wallX, skyY, rotX, rotY, '#5a6e7c', 4.8)
      line(g, wallX, skyY, rotX, rotY, '#9fb2be', 3.4)
    }

    // Helper: draw muted passenger silhouettes strictly INSIDE a clear glass tunnel span
    // (before drawing frosted roof panes & opaque metal rotundas/cab so nothing ever leaks onto tarmac or roofs).
    const drawTunnelPax = (x0: number, y0: number, x1: number, y1: number, startPad: number, endPad: number, ang: number, seedOff: number) => {
      if (z < 0.55 || factor <= 0.92 || (stage !== 'DEBOARDING' && stage !== 'BOARDING_AND_LOAD')) return
      const fullLen = Math.hypot(x1 - x0, y1 - y0)
      const usable = fullLen - startPad - endPad
      if (usable < 1.2) return
      const reverse = stage === 'BOARDING_AND_LOAD'
      const count = Math.max(2, Math.min(6, Math.floor(usable / 2.2)))
      const pal = ['#374151', '#1E3A5F', '#64748B', '#4B5548', '#8C4A3E']
      g.save()
      g.globalAlpha = clamp((z - 0.45) / 0.4, 0, 1) * 0.7
      for (let i = 0; i < count; i++) {
        const raw = ((i / count) + (s.time * 1.15) / usable) % 1
        const u = reverse ? raw : 1 - raw
        const along = startPad + u * usable
        const lat = (((i + seedOff) % 3) - 1) * 0.36
        const px = x0 + Math.cos(ang) * along - Math.sin(ang) * lat
        const py = y0 + Math.sin(ang) * along + Math.cos(ang) * lat
        g.save()
        g.translate(px, py)
        g.rotate(ang)
        g.fillStyle = pal[(i + seedOff) % pal.length]
        g.beginPath(); g.ellipse(0, 0, 0.22, 0.38, 0, 0, Math.PI * 2); g.fill()
        g.fillStyle = '#e2c2a3'
        g.beginPath(); g.arc(0, 0, 0.14, 0, Math.PI * 2); g.fill()
        g.restore()
      }
      g.restore()
    }

    // 3. Leg 1: Outer telescoping boom (Rotunda A -> Elbow Pivot B), clearing aircraft nose/cockpit
    const visLen1 = Math.max(3.6, len1)
    if (
      !drawSvgAsset(g, 'jetbridges/jb-tunnel-outer', rotX, rotY, visLen1, 4.3, {
        anchorX: 0,
        anchorY: 0.5,
        rotation: ang1,
        zoom: z,
      })
    ) {
      line(g, rotX + 0.8, rotY + 0.8, elbowX + 0.8, elbowY + 0.8, '#08101780', 4.8)
      line(g, rotX, rotY, elbowX, elbowY, '#526877', 4.0)
      line(g, rotX, rotY, elbowX, elbowY, '#b5c6cf', 2.7)
    }
    drawTunnelPax(rotX, rotY, elbowX, elbowY, 3.6, 2.9, ang1, door * 2)
    // Frosted translucent glass roof strip + fine structural ribs every 2.5 m
    if (z >= 0.45 && visLen1 >= 2.5) {
      const segs1 = Math.max(1, Math.round(visLen1 / 2.5))
      const step1 = visLen1 / segs1
      for (let i = 0; i < segs1; i++) {
        const sx = rotX + Math.cos(ang1) * (i + 0.5) * step1
        const sy = rotY + Math.sin(ang1) * (i + 0.5) * step1
        if (!drawSvgAsset(g, 'jetbridges/jb-frosted-pane', sx, sy, 2.8, step1, { rotation: ang1 + Math.PI * 0.5, zoom: z, alpha: 0.72 })) {
          line(g, sx - Math.cos(ang1) * step1 * 0.45, sy - Math.sin(ang1) * step1 * 0.45, sx + Math.cos(ang1) * step1 * 0.45, sy + Math.sin(ang1) * step1 * 0.45, 'rgba(220,235,245,0.45)', 2.4)
        }
      }
    }
    // Support drive bogie mid-boom on long widebody / aft L2 extensions
    if (len1 > 10) {
      const b1x = rotX + Math.cos(ang1) * len1 * 0.68
      const b1y = rotY + Math.sin(ang1) * len1 * 0.68
      if (!drawSvgAsset(g, 'jetbridges/jb-drive-bogie', b1x, b1y, 2.3, 5.6, { rotation: ang1, zoom: z })) {
        g.save()
        g.translate(b1x, b1y)
        g.rotate(ang1)
        box(g, -0.8, -2.5, 1.6, 5.0, '#24313b')
        g.restore()
      }
    }

    // 4. Leg 2: Inner perpendicular approach tunnel (Elbow Pivot B -> Square Docking Cab)
    const visLen2 = Math.max(3.0, len2)
    if (
      !drawSvgAsset(g, 'jetbridges/jb-tunnel-inner', elbowX, elbowY, visLen2, 3.6, {
        anchorX: 0,
        anchorY: 0.5,
        rotation: rawAng2,
        zoom: z,
      })
    ) {
      line(g, elbowX, elbowY, x, y, '#dce6ec', 2.4)
    }
    drawTunnelPax(elbowX, elbowY, x, y, 2.9, 2.3, rawAng2, door * 2 + 1)
    if (z >= 0.45 && visLen2 >= 2.5) {
      const segs2 = Math.max(1, Math.round(visLen2 / 2.5))
      const step2 = visLen2 / segs2
      for (let i = 0; i < segs2; i++) {
        const sx = elbowX + Math.cos(rawAng2) * (i + 0.5) * step2
        const sy = elbowY + Math.sin(rawAng2) * (i + 0.5) * step2
        if (!drawSvgAsset(g, 'jetbridges/jb-frosted-pane', sx, sy, 2.4, step2, { rotation: rawAng2 + Math.PI * 0.5, zoom: z, alpha: 0.72 })) {
          line(g, sx - Math.cos(rawAng2) * step2 * 0.45, sy - Math.sin(rawAng2) * step2 * 0.45, sx + Math.cos(rawAng2) * step2 * 0.45, sy + Math.sin(rawAng2) * step2 * 0.45, 'rgba(220,235,245,0.45)', 2.1)
        }
      }
    }

    // 5. Steerable dual-wheel drive bogie under Leg 2 near docking cab
    const wheelFrac = len2 > 3 ? 0.62 : 0.5
    const wheelX = elbowX + Math.cos(rawAng2) * visLen2 * wheelFrac
    const wheelY = elbowY + Math.sin(rawAng2) * visLen2 * wheelFrac
    if (!drawSvgAsset(g, 'jetbridges/jb-drive-bogie', wheelX, wheelY, 2.4, 5.8, { rotation: rawAng2, zoom: z })) {
      g.save()
      g.translate(wheelX, wheelY)
      g.rotate(rawAng2)
      box(g, -0.9, -2.8, 1.8, 5.6, '#24313b')
      g.restore()
    }

    // 6. Primary Rotunda A (apron root pivot)
    if (!drawSvgAsset(g, 'jetbridges/jb-rotunda-base', rotX, rotY, 6.8, 6.8, { zoom: z })) {
      dot(g, rotX, rotY, 3.1, '#384c5a')
    }
    if (!drawSvgAsset(g, 'jetbridges/jb-rotunda-cap', rotX, rotY, 6.0, 6.0, { zoom: z })) {
      dot(g, rotX, rotY, 2.3, '#9eb2be')
      dot(g, rotX, rotY, 1.0, '#cedbe2')
    }

    // 7. Mid-Span Articulated Elbow Knuckle Rotunda B (swings clear of nose & aligns perpendicular to door!)
    if (!drawSvgAsset(g, 'jetbridges/jb-rotunda-base', elbowX, elbowY, 5.4, 5.4, { zoom: z })) {
      dot(g, elbowX, elbowY, 2.4, '#384c5a')
    }
    if (!drawSvgAsset(g, 'jetbridges/jb-rotunda-cap', elbowX, elbowY, 4.7, 4.7, { zoom: z })) {
      dot(g, elbowX, elbowY, 1.9, '#b0c2cd')
      dot(g, elbowX, elbowY, 0.85, '#e2edf3')
    }

    // 8. Rotatable docking cab + flat rubber accordion canopy sealed square onto L1/L2 door skin
    if (!drawSvgAsset(g, 'jetbridges/jb-docking-cab', x, y, 4.2, 4.4, { rotation: ang2, zoom: z })) {
      g.save()
      g.translate(x, y)
      g.rotate(ang2)
      box(g, -1.8, -2.0, 3.4, 4.0, '#a9bcc6')
      box(g, 1.1, -2.1, 1.4, 4.2, '#171c22')
      g.restore()
    }
    const bx = x + Math.cos(ang2) * 1.95
    const by = y + Math.sin(ang2) * 1.95
    drawSvgAsset(g, 'jetbridges/jb-canopy-bellows', bx, by, 2.0, 4.4, {
      anchorX: 0.5,
      anchorY: 0.5,
      rotation: ang2,
      zoom: z,
    })
    if (factor > 0.94) {
      const gx = x + Math.cos(ang2) * 2.55
      const gy = y + Math.sin(ang2) * 2.55
      if (!drawSvgAsset(g, 'jetbridges/jb-dock-status-green', gx, gy, 2.4, 2.4, { zoom: z })) {
        dot(g, gx, gy, 0.85, '#46dfa5')
      }
    }
  }
}

const mix = (a: number, b: number, t: number) => a + (b - a) * t
const smooth = (v: number) => {
  const t = clamp(v, 0, 1)
  return t * t * (3 - 2 * t)
}

function drawVehicleSvgOrFallback(
  g: Context,
  key: string,
  w: number,
  l: number,
  z: number,
  fallback: () => void
) {
  if (!drawSvgAsset(g, key, 0, 0, w, l, { zoom: z })) fallback()
}

function standVehicles(
  g: Context,
  n: GraphNode,
  b: BayBounds,
  a: Aircraft,
  t: number,
  now: number,
  z: number,
  s: SimState,
  solar?: SolarState,
  isAlder = false
) {
  const stage = a.rampStage
  const profile = standService(n, a)
  const remote = profile.remote
  const ground = stage === 'GROUND_SERVICING'
  const clear = stage === 'SERVICE_CLEAR'
  const deboard = stage === 'DEBOARDING' || stage === 'PAX_BUS_ARRIVAL'
  const delayed = stage === 'FUEL_DELAY' || stage === 'FUEL_SPILL'
  const widebody = a.span >= 50
  const isHeli = !!n.helipad || a.type.startsWith('H1') || a.type.startsWith('S9') || a.type.startsWith('AW')
  const isCargo = n.id.startsWith('F') || n.terminal?.toUpperCase().includes('CARGO') === true
  // Suppress cosmetic duplicates whenever a live GSE vehicle is already active on this flight.
  const hasLiveFuel = !!s.gse?.vehicles.some(v => v.kind === 'FUEL' && v.flightId === a.id && v.state !== 'PARKED_IN_HANGAR' && v.state !== 'RETURNING')
  const hasLiveBag = !!s.gse?.vehicles.some(v => v.kind === 'BAGGAGE' && v.flightId === a.id && v.state !== 'PARKED_IN_HANGAR' && v.state !== 'RETURNING')

  if (ground || clear || delayed || (deboard && t > 0.72)) {
    const factor = ground ? smooth(0.35 + t * 5) : delayed ? 1 : deboard ? smooth((t - 0.72) / 0.28) * 0.283 : smooth(1 - t)
    const maxFuelX = Math.max(9, Math.min(b.span - 4, a.span * 0.32))
    const fuelX = mix(Math.min(44, b.right + 8), maxFuelX, factor)
    const fuelY = mix(28, 4, factor)
    const activeFuel = ground || stage === 'FUEL_DELAY'

    // Contact stands use Jet-A1 hydrant dispensers; remote bays use fuel tankers.
    if (!hasLiveFuel) {
      g.save()
      g.translate(fuelX, fuelY)
      g.rotate(Math.PI)
      drawVehicleSvgOrFallback(
        g,
        remote ? 'vehicles/veh-fuel-tanker' : 'vehicles/veh-hydrant-dispenser',
        remote ? 4.2 : 3.6,
        remote ? 11.4 : 8.2,
        z,
        () => paintFuelTanker(g, remote ? 4.4 : 3.6, remote ? 12 : 8.2, now, activeFuel, solar, (n.heading ?? 0) + Math.PI)
      )
      g.restore()
    }

    if (!hasLiveFuel && activeFuel && factor > 0.96) {
      const pitX = clamp(b.span * 0.49, 9.2, 15.6)
      const pitY = -17.5
      if (!remote) {
        drawSvgAsset(g, 'stands/fuel-hydrant-open', pitX, pitY, 4.4, 4.4, { zoom: z })
        drawSvgAsset(g, 'ground-equipment/fire-extinguisher-trolley', fuelX + 3.6, fuelY - 2.0, 1.8, 2.4, { zoom: z })
        drawSvgAsset(g, 'ground-equipment/cable-hose-ramp', (fuelX + pitX) * 0.5, (fuelY + pitY) * 0.5, 3.0, 1.3, { zoom: z })
        line(g, fuelX, fuelY, pitX, pitY, '#d19c63', 0.8)
      }
      dot(g, fuelX + 4, fuelY + 1, 1.0, remote ? '#efb568' : '#748d9c')
      line(g, fuelX, fuelY, Math.max(7, a.span * 0.21), 1, '#ebba6e', 0.85)
    }

    if (!isHeli && !isCargo) for (let j = 0; j < 3; j++) {
      if (hasLiveBag) continue
      const k = ground
        ? smooth(0.3 + t * 6 - j * 0.28)
        : delayed
          ? 1
          : deboard
            ? smooth((t - 0.72) * 3.57) * 0.24
            : smooth(1 - t + j * 0.15 - 0.2)
      const laneX = mix(Math.min(44, b.right + 8), Math.max(7, Math.min(b.span - 3.5, a.span * 0.29)), k)
      const y = mix(29 + j * 6, a.length * (j === 1 ? 0.32 : j === 0 ? -0.27 : 0.43), k)
      g.save()
      g.translate(laneX, y)
      g.rotate(k > 0.94 ? -Math.PI / 2 : 0)
      if (j === 0) {
        drawVehicleSvgOrFallback(g, 'vehicles/veh-catering-truck', 3.6, 8.0, z, () => paintCateringTruck(g, 3.6, 7.4))
      } else if (j === 1 && widebody) {
        drawVehicleSvgOrFallback(g, 'vehicles/veh-cargo-loader', 4.1, 8.8, z, () => paintBeltLoader(g, 3.2, 6.8))
      } else {
        drawVehicleSvgOrFallback(g, 'vehicles/veh-belt-loader', 3.0, j === 2 ? 6.2 : 7.2, z, () =>
          paintBeltLoader(g, 3.2, j === 2 ? 5.6 : 6.8)
        )
      }
      g.restore()
    }

    // Lavatory / potable water truck near aft starboard fuselage during servicing
    if (!isHeli && !isCargo && ground && z > 0.48) {
      g.save()
      g.translate(Math.max(5.5, a.span * 0.16), a.length * 0.49)
      g.rotate(Math.PI * 0.5)
      drawSvgAsset(g, 'vehicles/veh-lavatory-truck', 0, 0, 2.9, 6.6, { zoom: z })
      g.restore()
    }
  }

  // Stage unconnected widebody pushback tug near head-of-stand line ≤5 min before departure
  if (!profile.powerOut && a.turnaroundEnd - now < 300 && !a.beacon) {
    const tugY = isAlder ? -Math.max(18, standWallDist(n, true) - 5) : -49
    g.save()
    g.translate(-Math.min(38, b.left + 8), tugY)
    g.rotate(Math.PI / 2)
    drawVehicleSvgOrFallback(g, 'vehicles/veh-pushback-tug-wide', 4.0, 7.4, z, () =>
      paintPushbackTug(g, 3.8, 6.2, now, solar, (n.heading ?? 0) + Math.PI / 2)
    )
    g.restore()
  }

  if (remote) {
    const attached =
      stage === 'STAIRS_APPROACHING'
        ? smooth(t)
        : stage === 'STAIRS_CLEAR'
          ? smooth(1 - t)
          : [
                'PAX_BUS_ARRIVAL',
                'GROUND_SERVICING',
                'FUEL_DELAY',
                'FUEL_SPILL',
                'DISPATCH_WAIT',
                'SERVICE_CLEAR',
                'PAX_BUS_DEPARTURE',
              ].includes(stage ?? '')
            ? 1
            : 0
    if (attached > 0) {
      for (const y of [-a.length * 0.36, a.length * 0.37]) {
        const x = mix(-32, -5, attached)
        g.save()
        g.translate(x, y)
        g.rotate(Math.PI / 2)
        drawVehicleSvgOrFallback(g, 'vehicles/veh-airstairs', 3.2, 7.4, z, () => paintAirstairs(g, 3.0, 7.2))
        g.restore()
      }
    }
    if (stage === 'PAX_BUS_ARRIVAL' || stage === 'PAX_BUS_DEPARTURE') {
      const index = Math.min(profile.buses - 1, Math.floor(t * profile.buses))
      const f = Math.min(1, t * profile.buses - index)
      for (let j = 0; j < profile.buses; j++) {
        const x = j === index ? mix(-39, -16, Math.min(1, f * 4, (1 - f) * 4)) : -39
        g.save()
        g.translate(x, (j - (profile.buses - 1) / 2) * 9)
        g.rotate(Math.PI / 2)
        drawVehicleSvgOrFallback(g, 'vehicles/veh-apron-bus', 4.0, 10.6, z, () => paintApronBus(g, 4.0, 9.2, j === index))
        g.restore()
      }
    }
  }
}

function quadBezier(
  p0: [number, number],
  p1: [number, number],
  p2: [number, number],
  t: number
): { x: number; y: number; heading: number } {
  const u = 1 - t
  const x = u * u * p0[0] + 2 * u * t * p1[0] + t * t * p2[0]
  const y = u * u * p0[1] + 2 * u * t * p1[1] + t * t * p2[1]
  const dx = 2 * u * (p1[0] - p0[0]) + 2 * t * (p2[0] - p1[0])
  const dy = 2 * u * (p1[1] - p0[1]) + 2 * t * (p2[1] - p1[1])
  const heading = Math.hypot(dx, dy) > 1e-4 ? Math.atan2(dx, -dy) : 0
  return { x, y, heading }
}

function paintTug(g: Context, c: Camera, a: Aircraft, s: SimState) {
  const stage = a.rampStage
  const recoveryActive = !!a.recoveryTow?.engaged
  if (!recoveryActive && (a.state !== 'PUSHING_BACK' || stage === 'ENGINE_START')) return
  const p = project(c, a)
  const noseY = -a.length * 0.42
  // Render bypass pin RBF streamer on nose gear even when a live GSE tug replaces the silhouette.
  if (c.scale > 0.55 && (a.igom?.bypassPinInserted || stage === 'TUG_CONNECT' || stage === 'PUSHING_BACK')) {
    g.save()
    g.translate(p.x, p.y)
    g.rotate(a.heading)
    g.scale(c.scale, c.scale)
    drawSvgAsset(g, 'ground-equipment/bypass-pin-rbf', -2.2, noseY + 0.8, 0.9, 1.8, { zoom: c.scale })
    g.restore()
  }
  // Live dispatched GSE tug replaces the cosmetic pushback/reverse silhouette so there is never a double tug.
  if (s.gse?.vehicles.some(v => v.kind === 'TUG' && v.flightId === a.id && v.state !== 'PARKED_IN_HANGAR')) {
    return
  }
  const t = a.rampUntil > a.rampSince ? clamp((s.time - a.rampSince) / (a.rampUntil - a.rampSince), 0, 1) : 1
  let x = 0
  let y = noseY
  let heading = 0

  if (!recoveryActive && stage === 'TUG_APPROACH') {
    if (t < 0.72) {
      const pose = quadBezier([-26, noseY - 10], [-6, noseY - 18], [0, noseY - 9], smooth(t / 0.72))
      x = pose.x
      y = pose.y
      heading = pose.heading
    } else {
      x = 0
      y = mix(noseY - 9, noseY, smooth((t - 0.72) / 0.28))
      heading = 0
    }
  } else if (!recoveryActive && stage === 'TUG_DISCONNECT') {
    if (t < 0.32) {
      x = 0
      y = mix(noseY, noseY - 10, smooth(t / 0.32))
      heading = 0
    } else {
      const pose = quadBezier([0, noseY - 10], [0, noseY - 22], [-28, noseY - 18], smooth((t - 0.32) / 0.68))
      x = pose.x
      y = pose.y
      heading = pose.heading
    }
  }

  g.save()
  g.translate(p.x, p.y)
  g.rotate(a.heading)
  g.scale(c.scale, c.scale)
  g.translate(x, y)
  g.rotate(heading)
  drawVehicleSvgOrFallback(g, 'vehicles/veh-pushback-tug-wide', 4.2, 7.8, c.scale, () =>
    paintPushbackTug(g, 3.8, 6.2, s.time)
  )
  g.restore()
}

const captions: Record<string, string> = {
  PARKING_SHUTDOWN: 'CHOCKS',
  BRIDGE_EXTENDING: 'DOCKING',
  BRIDGE_RETRACTING: 'BRIDGE CLEARING',
  STAIRS_APPROACHING: 'STAIRS IN',
  STAIRS_CLEAR: 'STAIRS OUT',
  PAX_BUS_ARRIVAL: 'BUS DEBOARD',
  PAX_BUS_DEPARTURE: 'BUS BOARD',
  DEBOARDING: 'DEBOARD',
  GROUND_SERVICING: 'SERVICING',
  SERVICE_CLEAR: 'FUEL/GSE CLEAR',
  FUEL_DELAY: 'FUEL HOLD',
  FUEL_SPILL: 'FIRE COVER',
  DISPATCH_WAIT: 'DISPATCH',
  BOARDING_AND_LOAD: 'BOARD',
  READY_FOR_PUSHBACK: 'READY',
}

export function paintStandState(
  g: Context,
  c: Camera,
  s: SimState,
  idx: SurfaceIndex,
  prefs: Preferences,
  selected = '',
  solar?: SolarState
) {
  const z = c.scale
  if (z < 0.105) return
  const st = solar ?? getSolarState(s.zulu, prefs.theme)
  const isAlder = (s.airport ?? '').toUpperCase() === 'ADLER'
  g.save()

  for (const n of idx.servedStands) {
    if (!visible(c, n)) continue
    const b = getBayBounds(idx, n)
    const { state, flight: a } = standActivity(s.aircraft, n.id)
    const picked = a?.id === selected
    const parked = state === 'TURN' || state === 'READY'
    const p = project(c, n)
    const q = fore(c, n, 76)
    const progress =
      a && a.rampUntil > a.rampSince ? clamp((s.time - a.rampSince) / (a.rampUntil - a.rampSince), 0, 1) : 0
    const color = picked
      ? '#92edff'
      : state === 'READY'
        ? '#f6c96b'
        : state === 'OPEN'
          ? '#9ab4ae'
          : state === 'TURN'
            ? '#b4c5d4'
            : '#84d3ea'

    if (z > 0.24) {
      g.save()
      g.translate(p.x, p.y)
      g.rotate(n.heading ?? a?.heading ?? 0)
      g.scale(z, z)
      if (s.weather.lvp) g.globalAlpha = 0.64

      const isMarsChild = !!n.marsGroup && n.maxCode === 'C'
      const wallDist = standWallDist(n, isAlder)
      const yTop = -wallDist
      const mastY = isAlder ? yTop + 3.2 : -41.5
      const vdgsY = isAlder ? yTop + 2.6 : -35.4
      const equipY = isAlder ? yTop + 3.8 : -40.3
      // Night/dusk apron floodlight ground cone cast from head-of-stand mast onto the stand
      if (!isMarsChild && st.nightFactor > 0.14 && !n.remoteOps && n.bridges !== 0) {
        const coneAlpha = clamp(st.nightFactor * (parked ? 0.85 : 0.42), 0, 0.82)
        drawSvgAsset(g, 'lighting/floodlight-beam-cone', b.right - 2.6, mastY, 34, 48, {
          rotation: 0.36,
          alpha: coneAlpha,
          zoom: z,
        })
      }

      // Live Safedock VDGS 6-stage LED readout (unused SVGs wired cleanly)
      const gateRec = s.gates?.gates[n.id]
      if (!isMarsChild && n.bridges !== 0 && z > 0.56 && (parked || state === 'IN' || st.nightFactor > 0.4)) {
        const vKey =
          gateRec?.vdgsStage === 'FAULT_OBST'
            ? 'stands/vdgs-msg-stop'
            : gateRec?.vdgsStage === 'STAND_READY' || gateRec?.vdgsStage === 'CAPTURE'
              ? 'stands/vdgs-msg-wait'
              : gateRec?.vdgsStage === 'AZIMUTH'
                ? 'stands/vdgs-msg-left'
                : gateRec?.vdgsStage === 'CLOSING_RATE'
                  ? 'stands/vdgs-msg-slow'
                  : gateRec?.vdgsStage === 'STOP_OK'
                    ? (gateRec.vdgsState === 'STOP' ? 'stands/vdgs-msg-stop' : 'stands/vdgs-msg-ok')
                    : 'stands/safedock-vdgs-glow'
        drawSvgAsset(g, vKey, 0, vdgsY, 10.6, 4.0, {
          zoom: z,
          alpha: parked || gateRec?.vdgsStage === 'FAULT_OBST' ? 0.95 : 0.72,
        })
        if (gateRec?.vdgsMarshallerFallback) {
          dot(g, 0, vdgsY + 8.5, 1.3, '#f59e0b')
        }
      }

      // IGOM fine apron props (chocks, cones, PCA/400 Hz hoses, tail-stand) at tactical zoom z > 0.55
      if (parked && a && z > 0.55 && a.igom) {
        const ig = a.igom
        const halfL = (a.length || 36) * 0.5
        const halfSpan = (a.span || 34) * 0.5
        if (ig.chocksPlaced) {
          drawSvgAsset(g, 'stands/chocks-placed-pair', 0, -halfL * 0.65, 2.8, 2.8, { zoom: z })
        }
        if (ig.conesPlaced) {
          drawSvgAsset(g, 'ground-equipment/traffic-cone-single', 0, -halfL - 1.2, 1.0, 1.0, { zoom: z })
          drawSvgAsset(g, 'ground-equipment/traffic-cone-single', -halfSpan - 1.2, 0, 1.0, 1.0, { zoom: z })
          drawSvgAsset(g, 'ground-equipment/traffic-cone-single', halfSpan + 1.2, 0, 1.0, 1.0, { zoom: z })
          drawSvgAsset(g, 'ground-equipment/traffic-cone-single', 0, halfL + 1.2, 1.0, 1.0, { zoom: z })
        }
        if (ig.tailStandPlaced) {
          drawSvgAsset(g, 'ground-equipment/tail-stand-strut', 0, halfL * 0.72, 2.2, 2.2, { zoom: z })
        }
        if (ig.gpuConnected) {
          line(g, -4.8, equipY, -1.6, -halfL * 0.68, '#f97316', 0.45)
        }
        if (ig.pcaConnected) {
          line(g, 7.2, equipY, 1.8, -halfL * 0.48, '#eab308', 0.65)
        }
      }

      if (!n.remoteOps && !isMarsChild && n.bridges !== 0) bridge(g, n, b, parked ? a : undefined, progress, s, z)
      if (parked && a) standVehicles(g, n, b, a, progress, s.time, z, s, st, isAlder)
      if (parked && st.isNight && n.bridges !== 0) {
        const winY = isAlder ? yTop - 1.5 : -62
        for (let i = -3; i <= 3; i++) box(g, i * 6.5, winY, 3.6, 2.2, '#ffe0a4')
      }
      g.restore()
    }

    if (!prefs.taxi && !picked) continue
    // Always draw distinct shape-coded stand occupancy symbol (clamped outside ADLER pier walls)
    const f = fore(c, n, isAlder ? standWallDist(n, true) - 4 : 42)
    const symbolState = state === 'OPEN' ? 'OPEN' : state === 'RES' || state === 'IN' ? 'IN' : state === 'READY' ? 'READY' : 'TURN'
    drawStandStatusGlyph(g, f.x, f.y, z < 0.45 ? 3.2 : 4.2, symbolState, color, st.isNight)
    if (parked && a && z >= 0.2 && z < 1.15) {
      const rs = a.rampStage
      const svcKind =
        rs === 'TUG_APPROACH' || rs === 'TUG_CONNECT' || rs === 'PUSHING_BACK' || rs === 'TUG_DISCONNECT'
          ? 'TUG'
          : rs === 'FUEL_DELAY' || rs === 'FUEL_SPILL'
            ? 'FUEL'
            : rs === 'GROUND_SERVICING' || rs === 'DEBOARDING' || rs === 'BOARDING_AND_LOAD'
              ? 'BAGGAGE'
              : null
      if (svcKind) drawServiceIcon(g, f.x + 11, f.y, 4.8, svcKind, progress > 0 && progress < 1 ? progress : undefined, st.isNight)
    }
    if (z < 0.62) {
      if (picked) sign(g, n.id, q.x, q.y, color, 10, z)
      continue
    }
    const stage = parked && a?.rampStage ? captions[a.rampStage] ?? state : state
    const status = a?.pending === 'pushback' ? 'Queued' : stage.charAt(0) + stage.slice(1).toLowerCase()
    const label = z > 1.25 ? `${status} ${n.maxCode} ${spanLimit(n)}m` : status
    if (z > 1.15 || picked) sign(g, label, q.x, q.y, color, 10, z)
    if (state === 'TURN' && z > 1.15) {
      box(g, q.x - 27, q.y + 8, 54, 2, '#162322')
      box(g, q.x - 27, q.y + 8, 54 * progress, 2, color)
    }
    if (picked) ring(g, p.x, p.y, Math.max(13, spanLimit(n) * z * 0.54), color, 1.4)
  }

  if (z > 0.16) {
    for (const a of s.aircraft) {
      paintTug(g, c, a, s)
      if (a.followMe && a.z === 0) {
        const p = project(c, a.followMe)
        const f = a.followMe
        // Pulsing amber escort roof-beacon ring for instant visual tracking during taxi escort.
        const pulse = 0.55 + 0.45 * Math.sin(s.time * 7)
        ring(g, p.x, p.y, Math.max(5.5, 4.4 * z), `rgba(255, 203, 72, ${0.42 + 0.36 * pulse})`, 1.4)
        g.save()
        g.translate(p.x, p.y)
        g.rotate(f.heading)
        g.scale(z, z)
        drawVehicleSvgOrFallback(g, 'vehicles/veh-follow-me', 3.0, 5.6, z, () =>
          paintFollowMeCar(g, 3.5, 5.8, s.time, st, f.heading)
        )
        g.restore()
        if (a.id === selected) {
          const escortLabel =
            a.recoveryTow?.mode === 'ATC_REVERSE'
              ? 'Escort rear spotter'
              : f.waiting
                ? 'Follow-me wait'
                : 'Follow-me escort'
          sign(g, escortLabel, p.x, p.y - 13, '#ffdb79', 10, z)
        }
      }
    }
  }
  g.restore()
}
