import type { Point, SimState } from '../../model/types'
import { getAirport } from '../../model/airports'
import {
  GSE_ROAD_HALF_WIDTH,
  GSE_ROAD_WIDTH,
  type ServiceRoadSegment,
} from '../../model/airports/layout-types'
import { getSolarState, hexRgba, mixHex, worldShadowVector, type SolarState } from './day-night'
import { computePerimeterSensorPoints, paintBuildingDepth, paintCorrugatedDeck, roofSvgAlpha } from './building-style'
import { ADLER_SURFACE_MATERIALS } from '../../model/airports/adler/visuals/surfaceMaterials'
import { ADLER_GRID, adlerToWorld } from '../../model/airports/adler/visuals/layout'
import { dot, line, project, text, type Camera, type Context } from './map'
import { paintArffTender, paintBaggageTrain, paintFollowMeCar, paintFuelTanker, paintPushbackTug } from './vehicle-models'
import { drawAlertTriangle, drawClosureSymbol, drawServiceIcon, drawVehicleSilhouette } from './map-symbols'
import { defaultRoleForCoreGse, GSE_ROLE_SPECS, roleSvgKey } from '../../model/surface/gse-roles'
import { drawSvgAsset, warmSvgAssets } from './svg-atlas'

let airsideWarmed = false
function ensureAirsideWarmed() {
  if (airsideWarmed) return
  airsideWarmed = true
  warmSvgAssets([
    'buildings/fuel-tank-large',
    'buildings/fuel-tank-med',
    'buildings/fuel-tank-small',
    'buildings/fuel-bund-wall',
    'buildings/cargo-shed-roof',
    'buildings/atc-cab-top',
    'buildings/radar-tower-base',
    'buildings/fire-station-bay',
    'buildings/hangar-bay-door',
    'buildings/radar-dish-smr',
    'buildings/windsock-mast',
    'buildings/anemometer-mast',
    'buildings/noise-monitor-post',
    'buildings/substation-box',
    'buildings/security-gatehouse',
    'buildings/cctv-mast',
    'buildings/acoustic-wall',
    'buildings/deice-control-booth',
    'ground-equipment/deice-fluid-tote',
    'stands/apron-drain-grate',
  ])
}

interface CornerWedge {
  jx: number
  jy: number
  sx: 1 | -1
  sy: 1 | -1
}

function isFinitePoint(p: Point): boolean {
  return Number.isFinite(p.x) && Number.isFinite(p.y)
}

/**
 * Finds all axis-aligned road intersection quadrants so paved corner fillets
 * (`R_flare = 8.5m`) fill smoothly around every L-bend & T-junction, matching
 * the physical `R = 14m` Ackermann turning envelope.
 */
function findCornerWedges(segs: ServiceRoadSegment[]): CornerWedge[] {
  interface AxisSpan { x1: number; x2: number; y1: number; y2: number }
  const horiz: AxisSpan[] = []
  const vert: AxisSpan[] = []

  for (const seg of segs) {
    if (seg.id.startsWith('FORECOURT_')) continue
    for (let i = 1; i < seg.points.length; i++) {
      const a = seg.points[i - 1]
      const b = seg.points[i]
      if (!isFinitePoint(a) || !isFinitePoint(b)) continue
      if (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.x - a.x) > 4) {
        horiz.push({ x1: Math.min(a.x, b.x), x2: Math.max(a.x, b.x), y1: a.y, y2: a.y })
      } else if (Math.abs(a.x - b.x) < 0.5 && Math.abs(b.y - a.y) > 4) {
        vert.push({ x1: a.x, x2: a.x, y1: Math.min(a.y, b.y), y2: Math.max(a.y, b.y) })
      }
    }
  }

  const wedges: CornerWedge[] = []
  const seen = new Set<string>()
  const tol = 2
  for (const h of horiz) {
    for (const v of vert) {
      const jx = v.x1
      const jy = h.y1
      if (jx < h.x1 - tol || jx > h.x2 + tol || jy < v.y1 - tol || jy > v.y2 + tol) continue
      const hasE = h.x2 > jx + tol
      const hasW = h.x1 < jx - tol
      const hasN = v.y2 > jy + tol
      const hasS = v.y1 < jy - tol
      const dirsX: (1 | -1)[] = []
      const dirsY: (1 | -1)[] = []
      if (hasE) dirsX.push(1)
      if (hasW) dirsX.push(-1)
      if (hasN) dirsY.push(1)
      if (hasS) dirsY.push(-1)
      for (const sx of dirsX) {
        for (const sy of dirsY) {
          const key = `${Math.round(jx)},${Math.round(jy)},${sx},${sy}`
          if (seen.has(key)) continue
          seen.add(key)
          wedges.push({ jx, jy, sx, sy })
        }
      }
    }
  }
  return wedges
}

function paintCornerFillet(g: Context, c: Camera, w: CornerWedge, hw: number, flare: number, fillStyle: string) {
  // Concave quadrant corner gusset centered at (jx + sx*(hw+flare), jy + sy*(hw+flare))
  const pOuter = project(c, { x: w.jx + w.sx * (hw - 0.3), y: w.jy + w.sy * (hw - 0.3) })
  const pArmX = project(c, { x: w.jx + w.sx * (hw + flare), y: w.jy + w.sy * hw })
  const pArmY = project(c, { x: w.jx + w.sx * hw, y: w.jy + w.sy * (hw + flare) })
  const pCenter = project(c, { x: w.jx + w.sx * (hw + flare), y: w.jy + w.sy * (hw + flare) })
  const rPx = Math.abs(pArmX.x - pCenter.x) + Math.abs(pArmY.y - pCenter.y)
  if (!Number.isFinite(pOuter.x) || !Number.isFinite(pCenter.x) || rPx < 0.8) return
  const aStart = Math.atan2(pArmX.y - pCenter.y, pArmX.x - pCenter.x)
  const aEnd = Math.atan2(pArmY.y - pCenter.y, pArmY.x - pCenter.x)
  let diff = aEnd - aStart
  while (diff > Math.PI) diff -= Math.PI * 2
  while (diff < -Math.PI) diff += Math.PI * 2
  g.fillStyle = fillStyle
  g.beginPath()
  g.moveTo(pOuter.x, pOuter.y)
  g.lineTo(pArmX.x, pArmX.y)
  g.arc(pCenter.x, pCenter.y, rPx, aStart, aStart + diff, diff < 0)
  g.lineTo(pOuter.x, pOuter.y)
  g.closePath()
  g.fill()
}

const wedgeCache = new WeakMap<readonly ServiceRoadSegment[], CornerWedge[]>()

function cachedCornerWedges(segs: readonly ServiceRoadSegment[]): CornerWedge[] {
  let cached = wedgeCache.get(segs)
  if (!cached) {
    cached = findCornerWedges(segs as ServiceRoadSegment[])
    wedgeCache.set(segs, cached)
  }
  return cached
}

/**
 * Static airside service roads, cached corner fillets, zebra crossings, GSE hangars,
 * cylindrical Jet-A1 fuel farm, ARFF crash bays, and ATC tower plinth.
 * Drawn once onto the offscreen `bg` canvas so per-frame foreground stays cheap.
 */
export function paintAirsideBase(g: Context, c: Camera, s: SimState, solar?: SolarState) {
  ensureAirsideWarmed()
  const gse = s.gse
  if (!gse || c.scale < 0.09) return
  const st = solar ?? getSolarState(s.zulu, 'Day')
  const d = st.daylight
  const tac = st.tacticalDark
  const roadMat = ADLER_SURFACE_MATERIALS.find(m => m.id === 'SERVICE_ROAD')!
  const apronMat = ADLER_SURFACE_MATERIALS.find(m => m.id === 'APRON_CONCRETE')!
  const curbCol = tac ? '#4a6073' : mixHex('#3c464f', '#cbd5e1', d)
  const asphaltCol = tac ? '#1e2833' : mixHex(roadMat.nightHex, roadMat.dayHex, d)
  const apronCol = tac ? '#25313c' : mixHex(apronMat.nightHex, apronMat.dayHex, d)
  const sh = worldShadowVector(st, 1.0, 18)
  const svgAlpha = roofSvgAlpha(st)

  // 1. Airside GSE Service Roads (cached corner fillets + taxilane zebra crossings).
  if (c.scale >= 0.1) {
    const roadWidth = Math.max(4, c.scale * GSE_ROAD_WIDTH)
    const roadSegments = getAirport(s.airport).airside.serviceRoads
    const surfaceSegs = roadSegments.filter(seg => seg.kind !== 'TUNNEL' && !seg.id.startsWith('FORECOURT_'))
    const wedges = c.scale >= 0.16 ? cachedCornerWedges(roadSegments) : []

    g.save()
    g.lineCap = 'round'
    g.lineJoin = 'round'

    g.strokeStyle = curbCol
    g.lineWidth = roadWidth + Math.max(1.5, c.scale * 1.4)
    for (const seg of surfaceSegs) {
      if (seg.points.length < 2 || !isFinitePoint(seg.points[0])) continue
      g.beginPath()
      const p0 = project(c, seg.points[0])
      g.moveTo(p0.x, p0.y)
      for (let i = 1; i < seg.points.length; i++) {
        if (!isFinitePoint(seg.points[i])) continue
        const pi = project(c, seg.points[i])
        g.lineTo(pi.x, pi.y)
      }
      g.stroke()
    }
    for (const w of wedges) paintCornerFillet(g, c, w, GSE_ROAD_HALF_WIDTH + 0.7, 8.5, curbCol)

    g.strokeStyle = asphaltCol
    g.lineWidth = roadWidth
    for (const seg of surfaceSegs) {
      if (seg.points.length < 2 || !isFinitePoint(seg.points[0])) continue
      g.beginPath()
      const p0 = project(c, seg.points[0])
      g.moveTo(p0.x, p0.y)
      for (let i = 1; i < seg.points.length; i++) {
        if (!isFinitePoint(seg.points[i])) continue
        const pi = project(c, seg.points[i])
        g.lineTo(pi.x, pi.y)
      }
      g.stroke()
    }
    for (const w of wedges) paintCornerFillet(g, c, w, GSE_ROAD_HALF_WIDTH - 0.1, 8.6, asphaltCol)

    if (c.scale >= 0.16) {
      g.setLineDash([Math.max(4, c.scale * 9), Math.max(4, c.scale * 9)])
      g.lineWidth = Math.max(0.85, Math.min(2.2, c.scale * 1.15))
      for (const seg of surfaceSegs) {
        if (seg.id.startsWith('DRV_')) continue
        if (seg.points.length < 2 || !isFinitePoint(seg.points[0])) continue
        g.strokeStyle = seg.kind === 'HEAD_OF_STAND' ? '#eab308cc' : 'rgba(241,245,249,0.72)'
        g.beginPath()
        const p0 = project(c, seg.points[0])
        g.moveTo(p0.x, p0.y)
        for (let i = 1; i < seg.points.length; i++) {
          if (!isFinitePoint(seg.points[i])) continue
          const pi = project(c, seg.points[i])
          g.lineTo(pi.x, pi.y)
        }
        g.stroke()
      }
      g.setLineDash([])
    }

    // Road-side yield/give-way markings strictly on the service road edges outside taxiway width (aircraft right-of-way).
    if ((s.airport ?? '').toUpperCase() === 'ADLER' && c.scale >= 0.22) {
      const barT = Math.max(1.2, 2.0 * c.scale)
      g.fillStyle = hexRgba('#f1f5f9', tac ? 0.56 : 0.78)
      for (const gx of ADLER_GRID.feedersX) {
        for (const gy of [3540, 2160]) {
          for (const side of [-1, 1] as const) {
            const cp = project(c, adlerToWorld(gx + side * 23, gy))
            if (cp.x < -30 || cp.x > c.w + 30 || cp.y < -30 || cp.y > c.h + 30) continue
            g.fillRect(cp.x - barT * 0.5, cp.y - roadWidth * 0.5, barT, roadWidth)
          }
        }
      }
      // Code F DEICE_PAD taxiway crossing across ADLER_NORTH_SVC at x=1400.
      for (const side of [-1, 1] as const) {
        const cp = project(c, adlerToWorld(1400 + side * 42, 3540))
        if (cp.x >= -30 && cp.x <= c.w + 30 && cp.y >= -30 && cp.y <= c.h + 30) {
          g.fillRect(cp.x - barT * 0.5, cp.y - roadWidth * 0.5, barT, roadWidth)
        }
      }
    }
    g.restore()
  }

  // 2. Ground Vehicle Garages (4 distinct operational archetypes).
  const hangarRoof = tac ? '#253647' : mixHex('#1e2a36', '#c8ccd2', d)
  const hangarParapet = tac ? '#3b5064' : mixHex('#303d49', '#94a3b8', d)
  for (const h of gse.hangars) {
    const p = project(c, h)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (p.x < -80 || p.x > c.w + 80 || p.y < -60 || p.y > c.h + 60) continue
    const w = Math.max(22, h.width * c.scale)
    const dep = Math.max(12, h.depth * c.scale)
    const faceNorth = Math.abs(h.heading) > Math.PI * 0.5
    const apronPadH = Math.max(10, 44 * c.scale)
    const isCater = h.id === 'DEPOT-CATER'
    const isRemote = h.id === 'DEPOT-REMOTE'
    const isFuelDepot = h.id === 'FUEL-DEPOT'
    const padY = faceNorth ? p.y - dep / 2 - apronPadH : p.y + dep / 2
    g.save()
    if (c.scale >= 0.12) {
      g.fillStyle = apronCol
      g.strokeStyle = curbCol
      g.lineWidth = 1
      g.fillRect(p.x - w * 0.52, padY, w * 1.04, apronPadH)
      g.strokeRect(p.x - w * 0.52, padY, w * 1.04, apronPadH)
      if (isCater && c.scale >= 0.25) {
        // Subtle oil-drip stall tint, IN/OUT guidance & yellow pedestrian walkway
        g.fillStyle = hexRgba('#0f172a', 0.16)
        for (let i = 0; i < 6; i++) {
          const sx = p.x - w * 0.45 + (i + 0.5) * (w * 0.9 / 6)
          g.fillRect(sx - 2.2 * c.scale, padY + apronPadH * 0.28, 4.4 * c.scale, apronPadH * 0.4)
        }
        g.fillStyle = '#eab308'
        g.fillRect(p.x - w * 0.5, faceNorth ? p.y - dep / 2 - 2.2 : p.y + dep / 2 + 0.5, w, 1.8)
      } else if ((isRemote || !isFuelDepot) && c.scale >= 0.22) {
        // Painted yellow numbered staging stalls, wheel stops & EV bollards
        const bays = isRemote ? 5 : 4
        g.strokeStyle = '#eab308aa'
        g.lineWidth = 0.85
        for (let i = 0; i <= bays; i++) {
          const sx = p.x - w * 0.46 + (i * w * 0.92) / bays
          line(g, sx, padY + 2, sx, padY + apronPadH - 2, '#eab308aa', 0.85)
        }
        if (c.scale >= 0.35) {
          for (let i = 0; i < bays; i++) {
            const cx = p.x - w * 0.46 + ((i + 0.5) * w * 0.92) / bays
            dot(g, cx, faceNorth ? p.y - dep / 2 - 3 : p.y + dep / 2 + 3, 1.2, '#22c55e')
          }
        }
      }
      if (isFuelDepot && c.scale >= 0.25) {
        // Two-lane drive-through chevron strip
        g.strokeStyle = '#f59e0b'
        g.lineWidth = 1.0
        for (const lane of [-0.22, 0.22]) {
          const lx = p.x + w * lane
          line(g, lx, padY + 2, lx, padY + apronPadH - 2, '#f59e0baa', 1.1)
        }
      }
    }
    const shHang = { dx: sh.dx * 0.8, dy: sh.dy * 0.8, alpha: sh.alpha }
    if (isCater) {
      // Corrugated pale-grey Central Ramp & Catering warehouse with 6 roll-up shutter bays
      paintBuildingDepth(g, p.x - w / 2, p.y - dep / 2, w, dep, 2.5, st, {
        fill: hangarParapet,
        stroke: tac ? '#38bdf8' : mixHex('#2b4a63', '#64748b', d),
        lineWidth: 1.2,
        shadowOffsetOverride: shHang,
      })
      g.fillStyle = hangarRoof
      g.fillRect(p.x - w / 2 + 2.5, p.y - dep / 2 + 2.5, Math.max(2, w - 5), Math.max(2, dep - 5))
      if (!(c.scale >= 0.16 && drawSvgAsset(g, 'buildings/cargo-shed-roof', p.x, p.y, Math.max(8, w - 6), Math.max(6, dep - 6), { zoom: c.scale, alpha: svgAlpha }))) {
        paintCorrugatedDeck(g, p.x - w / 2 + 2.5, p.y - dep / 2 + 2.5, Math.max(2, w - 5), Math.max(2, dep - 5), c.scale, st, { step: Math.max(4, w / 8) })
      }
      const doorY = faceNorth ? p.y - dep / 2 : p.y + dep / 2 - Math.max(2.2, dep * 0.2)
      const slotW = (w - 8) / 6
      for (let i = 0; i < 6; i++) {
        const bx = p.x - w / 2 + 4 + i * slotW
        g.fillStyle = i % 2 === 0 ? '#475569' : '#64748b'
        g.fillRect(bx + 1, doorY, Math.max(2, slotW - 2), Math.max(2.2, dep * 0.2))
      }
    } else if (isFuelDepot) {
      // Fuel depot bay canopy framing nose-out tankers
      paintBuildingDepth(g, p.x - w / 2, p.y - dep / 2, w, dep, 3, st, {
        fill: tac ? '#202b36' : mixHex('#1d2732', '#64748b', d),
        stroke: '#f59e0b',
        lineWidth: 1.3,
        shadowOffsetOverride: shHang,
      })
      g.fillStyle = tac ? '#1e293b' : mixHex('#273340', '#94a3b8', d)
      g.fillRect(p.x - w / 2 + 3, p.y - dep / 2 + 3, Math.max(2, w - 6), Math.max(2, dep - 6))
      paintCorrugatedDeck(g, p.x - w / 2 + 3, p.y - dep / 2 + 3, Math.max(2, w - 6), Math.max(2, dep - 6), c.scale, st, { step: Math.max(4, w / 6) })
      line(g, p.x, p.y - dep / 2 + 2, p.x, p.y + dep / 2 - 2, '#f59e0b', 1.1)
    } else if (isRemote) {
      // Open-sided Remote Bus & Airstairs steel canopy
      paintBuildingDepth(g, p.x - w / 2, p.y - dep / 2, w, dep, 3, st, {
        fill: tac ? '#243547' : mixHex('#22303c', '#cbd5e1', d),
        stroke: '#38bdf8',
        lineWidth: 1.1,
        shadowOffsetOverride: shHang,
      })
      paintCorrugatedDeck(g, p.x - w / 2 + 2, p.y - dep / 2 + 2, Math.max(2, w - 4), Math.max(2, dep - 4), c.scale, st, { step: Math.max(4, w / 5) })
    } else {
      paintBuildingDepth(g, p.x - w / 2, p.y - dep / 2, w, dep, 3, st, {
        fill: hangarParapet,
        stroke: tac ? '#38bdf8' : mixHex('#2b4a63', '#495a6a', d),
        lineWidth: 1.1,
        shadowOffsetOverride: shHang,
      })
      if (!(c.scale >= 0.16 && drawSvgAsset(g, 'buildings/hangar-bay-door', p.x, p.y, w - 2, dep - 2, { zoom: c.scale, alpha: svgAlpha, rotation: faceNorth ? Math.PI : 0 }))) {
        g.fillStyle = hangarRoof
        g.fillRect(p.x - w / 2 + 2.5, p.y - dep / 2 + 2.5, Math.max(2, w - 5), Math.max(2, dep - 5))
        paintCorrugatedDeck(g, p.x - w / 2 + 2.5, p.y - dep / 2 + 2.5, Math.max(2, w - 5), Math.max(2, dep - 5), c.scale, st, { step: Math.max(4, w / 4) })
      }
    }
    // Perimeter utilities tucked strictly inside depot rear edge (all airports, zero apron obstruction).
    if (c.scale >= 0.3) {
      const rearY = faceNorth ? p.y + dep / 2 - Math.min(4, dep * 0.25) : p.y - dep / 2 + Math.min(4, dep * 0.25)
      if (isCater || isRemote) {
        const gx = p.x + w * 0.38
        const gy = padY + (faceNorth ? apronPadH - 4 : 4)
        const gw = Math.min(10, w * 0.2)
        const gh = Math.min(6.5, apronPadH * 0.45)
        if (!drawSvgAsset(g, 'buildings/security-gatehouse', gx, gy, gw, gh, { zoom: c.scale, alpha: svgAlpha })) {
          g.fillStyle = tac ? '#334155' : mixHex('#2b3844', '#cbd5e1', d)
          g.fillRect(gx - gw * 0.5, gy - gh * 0.5, gw, gh)
        }
      }
      if (!isFuelDepot && !isRemote) {
        const sx = p.x - w * 0.42
        const sw = Math.min(9, w * 0.18)
        const shBox = Math.min(6.5, dep * 0.42)
        if (!drawSvgAsset(g, 'buildings/substation-box', sx, rearY, sw, shBox, { zoom: c.scale, alpha: svgAlpha })) {
          g.fillStyle = tac ? '#3b4a59' : mixHex('#303d49', '#94a3b8', d)
          g.fillRect(sx - sw * 0.5, rearY - shBox * 0.5, sw, shBox)
        }
      }
      const aw = w * 0.65
      const ah = Math.max(2, dep * 0.14)
      const ay = faceNorth ? p.y + dep / 2 - 1 : p.y - dep / 2 + 1
      if (!drawSvgAsset(g, 'buildings/acoustic-wall', p.x, ay, aw, ah, { zoom: c.scale, alpha: svgAlpha })) {
        g.fillStyle = tac ? '#475569' : mixHex('#334155', '#94a3b8', d)
        g.fillRect(p.x - aw * 0.5, ay - ah * 0.5, aw, ah)
      }
    }
    g.restore()
  }

  // 3. Static ATC Tower plinth, RFFS fire stations & white cylindrical Jet-A1 Fuel Farm tanks.
  for (const f of gse.facilities ?? []) {
    const p = project(c, f)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (p.x < -90 || p.x > c.w + 90 || p.y < -70 || p.y > c.h + 70) continue

    if (f.kind === 'TOWER') {
      const r = Math.max(9, f.width * 0.5 * c.scale)
      g.save()
      if (sh.alpha > 0.005) {
        // Two-tier ATC tower shadow (shaft + wider octagonal cab crown) so vertical height reads clearly.
        g.fillStyle = hexRgba('#09121a', sh.alpha * 0.72)
        g.beginPath()
        g.ellipse(p.x + sh.dx * 1.1, p.y + sh.dy * 1.1, r * 0.65, r * 0.52, 0.25, 0, Math.PI * 2)
        g.fill()
        g.fillStyle = hexRgba('#09121a', sh.alpha * 0.92)
        g.beginPath()
        g.ellipse(p.x + sh.dx * 1.95, p.y + sh.dy * 1.95, r * 0.96, r * 0.82, 0.25, 0, Math.PI * 2)
        g.fill()
      }
      paintBuildingDepth(g, p.x - r * 1.15, p.y - r * 0.9, r * 2.3, r * 1.8, 4, st, {
        fill: tac ? '#152230' : mixHex('#182430', '#cbd5e1', d),
        stroke: tac ? '#4f6d86' : mixHex('#3c4a58', '#64748b', d),
        lineWidth: 1.1,
        shadowOffsetOverride: { dx: 0, dy: 0, alpha: 0 },
      })
      if (c.scale >= 0.3) {
        if (!drawSvgAsset(g, 'buildings/radar-tower-base', p.x - r * 0.78, p.y - r * 0.58, r * 0.52, r * 0.52, { zoom: c.scale, alpha: svgAlpha })) {
          g.strokeStyle = tac ? '#4f6d86' : '#64748b'
          g.lineWidth = 0.8
          g.strokeRect(p.x - r * 1.04, p.y - r * 0.84, r * 0.52, r * 0.52)
        }
        if (!drawSvgAsset(g, 'buildings/cctv-mast', p.x + r * 0.86, p.y + r * 0.62, Math.max(3, r * 0.32), Math.max(3, r * 0.32), { zoom: c.scale, alpha: svgAlpha })) {
          dot(g, p.x + r * 0.86, p.y + r * 0.62, Math.max(1.2, r * 0.1), '#94a3b8')
        }
      }
      // Crisp circular ATC dome (reusable local SVG asset)
      if (!(c.scale >= 0.16 && drawSvgAsset(g, 'buildings/atc-cab-top', p.x, p.y, r * 1.72, r * 1.72, { zoom: c.scale, alpha: svgAlpha }))) {
        g.fillStyle = tac ? '#123146' : mixHex('#1a3040', '#e2e8f0', d)
        g.strokeStyle = tac ? '#38bdf8' : mixHex('#38bdf8', '#334155', d)
        g.lineWidth = 1.5
        g.beginPath()
        g.arc(p.x, p.y, r * 0.78, 0, Math.PI * 2)
        g.fill()
        g.stroke()
      }
      g.restore()
    } else if (f.kind === 'FIRE_GARAGE') {
      const w = Math.max(22, f.width * c.scale)
      const dep = Math.max(12, f.depth * c.scale)
      const bays = f.bays ?? 4
      g.save()
      // Red/white hatched KEEP CLEAR crash-response apron directly in front of doors
      if (c.scale >= 0.16) {
        const apronH = Math.max(6, 18 * c.scale)
        const apronY = p.y + dep / 2
        g.fillStyle = hexRgba('#dc2626', 0.18)
        g.fillRect(p.x - w / 2, apronY, w, apronH)
        g.strokeStyle = hexRgba('#fef2f2', 0.55)
        g.lineWidth = 0.8
        for (let hx = p.x - w / 2; hx < p.x + w / 2; hx += Math.max(5, 8 * c.scale)) {
          line(g, hx, apronY, Math.min(p.x + w / 2, hx + apronH * 0.6), apronY + apronH, hexRgba('#fef2f2', 0.45), 0.8)
        }
      }
      paintBuildingDepth(g, p.x - w / 2, p.y - dep / 2, w, dep, 3, st, {
        fill: tac ? '#25151a' : mixHex('#25151a', '#8f2d2d', d),
        stroke: tac ? '#ef4444' : mixHex('#b91c1c', '#f1f5f9', d),
        lineWidth: 1.4,
        shadowOffsetOverride: { dx: sh.dx * 0.85, dy: sh.dy * 0.85, alpha: sh.alpha },
      })
      if (!(c.scale >= 0.16 && drawSvgAsset(g, 'buildings/fire-station-bay', p.x, p.y, Math.max(10, w - 4), Math.max(8, dep - 3), { zoom: c.scale, alpha: svgAlpha }))) {
        if (w > 22) {
          const doorW = (w - 6) / bays
          for (let i = 0; i < bays; i++) {
            const dx = p.x - w / 2 + 3 + i * doorW
            g.fillStyle = '#334155'
            g.fillRect(dx + 1, p.y + dep / 2 - Math.max(2.5, dep * 0.24), Math.max(2, doorW - 2), Math.max(2.5, dep * 0.22))
            if (i > 0) line(g, dx, p.y - dep / 2 + 2, dx, p.y + dep / 2 - 2, 'rgba(255,240,240,0.3)', 0.8)
          }
        }
      }
      if (c.scale >= 0.3) {
        if (!drawSvgAsset(g, 'buildings/cctv-mast', p.x + w / 2 - 3, p.y - dep / 2 + 3, Math.max(3, dep * 0.22), Math.max(3, dep * 0.22), { zoom: c.scale, alpha: svgAlpha })) {
          dot(g, p.x + w / 2 - 3, p.y - dep / 2 + 3, 1.2, '#94a3b8')
        }
      }
      const ca = Math.max(3, Math.min(5.5, dep * 0.24))
      const ct = Math.max(1.4, ca * 0.45)
      g.fillStyle = '#fef2f2'
      g.fillRect(p.x - ct / 2, p.y - ca - dep * 0.08, ct, ca * 2)
      g.fillRect(p.x - ca, p.y - ct / 2 - dep * 0.08, ca * 2, ct)
      g.restore()
    } else if (f.kind === 'FUEL_FARM') {
      const w = Math.max(28, f.width * c.scale)
      const dep = Math.max(20, f.depth * c.scale)
      const tanks = f.tanks ?? 4
      const cols = 2
      const rows = Math.max(1, Math.ceil(tanks / cols))
      g.save()
      paintBuildingDepth(g, p.x - w / 2, p.y - dep / 2, w, dep, 4, st, {
        fill: tac ? '#202b36' : mixHex('#1d2732', '#68737e', d),
        stroke: '#f59e0b',
        lineWidth: 1.5,
        shadowOffsetOverride: { dx: sh.dx * 0.7, dy: sh.dy * 0.7, alpha: sh.alpha },
      })
      if (!(c.scale >= 0.16 && drawSvgAsset(g, 'buildings/fuel-bund-wall', p.x, p.y - dep * 0.08, Math.max(12, w - 6), Math.max(10, dep * 0.72), { zoom: c.scale, alpha: svgAlpha }))) {
        if (w > 34) {
          g.strokeStyle = '#cbd5e1'
          g.lineWidth = 0.9
          g.strokeRect(p.x - w / 2 + 4, p.y - dep / 2 + 4, w - 8, dep - 8)
        }
      }
      line(g, p.x, p.y - dep * 0.25, p.x, p.y + dep * 0.48, '#dc2626', Math.max(1.2, c.scale * 2.2))
      const tankR = Math.max(3.4, Math.min(w / (cols * 2.7), dep / (rows * 3.15)))
      for (let i = 0; i < tanks; i++) {
        const col = i % cols
        const row = Math.floor(i / cols)
        const tx = p.x - w * 0.24 + col * w * 0.48
        const ty = p.y - dep * 0.25 + row * dep * 0.34
        line(g, tx, ty, p.x, ty, '#f97316', Math.max(1, c.scale * 1.4))
        const scaleTier = i === 0 ? 1 : i === tanks - 1 && tanks >= 3 ? 0.74 : 0.88
        const tr = tankR * scaleTier
        const tankKey = scaleTier >= 0.95 ? 'buildings/fuel-tank-large' : scaleTier >= 0.82 ? 'buildings/fuel-tank-med' : 'buildings/fuel-tank-small'
        if (sh.alpha > 0.005) {
          dot(g, tx + sh.dx * 0.55, ty + sh.dy * 0.55, tr * 1.03, hexRgba('#09121a', sh.alpha))
        }
        if (!(c.scale >= 0.16 && drawSvgAsset(g, tankKey, tx, ty, tr * 2.15, tr * 2.15, { zoom: c.scale, alpha: svgAlpha }))) {
          dot(g, tx, ty, tr, tac ? '#cbd5e1' : mixHex('#8f9aa5', '#f4f6f8', d))
          g.strokeStyle = '#334155'
          g.lineWidth = 1.0
          g.beginPath(); g.arc(tx, ty, tr, 0, Math.PI * 2); g.stroke()
          if (tr > 5) {
            g.strokeStyle = '#f59e0b'
            g.lineWidth = 1.1
            g.beginPath(); g.arc(tx, ty, tr * 0.72, 0, Math.PI * 2); g.stroke()
            dot(g, tx, ty, Math.max(1.1, tr * 0.16), '#475569')
          }
        }
      }
      if (c.scale >= 0.3) {
        if (!drawSvgAsset(g, 'buildings/cctv-mast', p.x - w / 2 + 3.5, p.y - dep / 2 + 3.5, Math.max(3, dep * 0.14), Math.max(3, dep * 0.14), { zoom: c.scale, alpha: svgAlpha })) {
          dot(g, p.x - w / 2 + 3.5, p.y - dep / 2 + 3.5, 1.2, '#94a3b8')
        }
      }
      if (dep > 24) {
        // 2-lane drive-through nose-out tanker loading gantry inside bund footprint
        const gantryY = p.y + dep * 0.34
        g.fillStyle = '#1e293b'
        g.strokeStyle = '#94a3b8'
        g.lineWidth = 1.0
        g.fillRect(p.x - w * 0.32, gantryY, w * 0.64, Math.max(4, dep * 0.14))
        g.strokeRect(p.x - w * 0.32, gantryY, w * 0.64, Math.max(4, dep * 0.14))
        line(g, p.x - w * 0.3, gantryY + Math.max(2, dep * 0.07), p.x + w * 0.3, gantryY + Math.max(2, dep * 0.07), '#cbd5e1', 0.9)
        line(g, p.x - w * 0.15, gantryY, p.x - w * 0.15, gantryY + Math.max(4, dep * 0.14), '#f59e0b', 0.9)
        line(g, p.x + w * 0.15, gantryY, p.x + w * 0.15, gantryY + Math.max(4, dep * 0.14), '#f59e0b', 0.9)
      }
      g.restore()
    }
  }

  // 4. Unified perimeter environmental sensors outside ICAO/CAP 168 runway strips (all airports).
  if (c.scale >= 0.35) {
    const mod = getAirport(s.airport)
    const buildings = [
      ...gse.hangars.map(h => ({ x: h.x, y: h.y, width: h.width, depth: h.depth })),
      ...(gse.facilities ?? []).map(f => ({ x: f.x, y: f.y, width: f.width, depth: f.depth })),
      ...mod.airside.supportBuildings.map(b => ({ x: b.x, y: b.y, width: b.width, depth: b.depth })),
    ]
    const sensors = computePerimeterSensorPoints(
      s.runways,
      mod.data.graph,
      mod.airside.exclusionZones,
      buildings,
    )
    for (const sp of sensors) {
      const pt = project(c, { x: sp.x, y: sp.y })
      if (pt.x < -24 || pt.x > c.w + 24 || pt.y < -24 || pt.y > c.h + 24) continue
      const isAnem = sp.kind === 'anemometer'
      const sz = Math.max(3, Math.min(12, (isAnem ? 10 : 9) * c.scale))
      const key = isAnem ? 'buildings/anemometer-mast' : 'buildings/noise-monitor-post'
      if (!drawSvgAsset(g, key, pt.x, pt.y, sz, sz, { zoom: c.scale, alpha: svgAlpha })) {
        dot(g, pt.x, pt.y, sz * 0.35, isAnem ? '#38bdf8' : '#f59e0b')
      }
    }
  }
}

export function paintAirside(g: Context, c: Camera, s: SimState, isNight = true, solar?: SolarState) {
  const st = solar ?? getSolarState(s.zulu, isNight ? 'Night' : 'Day')
  const ops = s.airside
  // Animated SMR surface-movement radar dish atop Control Tower + wind-aligned windsocks at runway ends (all airports).
  if (c.scale >= 0.16) {
    const tower = (s.gse?.facilities ?? []).find(f => f.kind === 'TOWER')
    if (tower) {
      const twrP = project(c, { x: tower.x, y: tower.y })
      const smrSize = Math.max(8, 12 * c.scale)
      g.save()
      g.translate(twrP.x, twrP.y)
      g.rotate((s.time * Math.PI) % (Math.PI * 2))
      if (!drawSvgAsset(g, 'buildings/radar-dish-smr', 0, 0, smrSize, smrSize, { zoom: c.scale, alpha: roofSvgAlpha(st) })) {
        line(g, -smrSize * 0.35, 0, smrSize * 0.35, 0, '#bae6fd', 1.2)
      }
      g.restore()
    }

    const windRad = ((s.weather.windDir + s.variation + 180) * Math.PI) / 180
    const sockSize = Math.max(7, 10 * c.scale)
    const sockPts: { x: number; y: number }[] = []
    for (const r of s.runways) {
      const dx = r.end.x - r.start.x
      const dy = r.end.y - r.start.y
      const len = Math.max(1, Math.hypot(dx, dy))
      const ux = dx / len, uy = dy / len
      const px = -uy, py = ux
      const side = (r.start.y + r.end.y) * 0.5 >= 0 ? 1 : -1
      const off = Math.max(115, r.width * 0.5 + 85) * side
      sockPts.push({ x: r.start.x + ux * 180 + px * off, y: r.start.y + uy * 180 + py * off })
      sockPts.push({ x: r.end.x - ux * 180 + px * off, y: r.end.y - uy * 180 + py * off })
    }
    for (const pt of sockPts) {
      const sp = project(c, pt)
      if (sp.x < -30 || sp.x > c.w + 30 || sp.y < -30 || sp.y > c.h + 30) continue
      g.save()
      g.translate(sp.x, sp.y)
      g.rotate(windRad)
      if (!drawSvgAsset(g, 'buildings/windsock-mast', 0, 0, sockSize, sockSize, { zoom: c.scale, alpha: roofSvgAlpha(st) })) {
        line(g, -sockSize * 0.35, 0, sockSize * 0.35, 0, '#f97316', 1.4)
      }
      g.restore()
    }
  }
  if (ops && c.scale >= 0.1) {
    if (c.scale > 0.24) {
      for (const path of ops.roads) {
        for (let i = 1; i < path.length; i++) {
          const a = project(c, path[i - 1]),
            b = project(c, path[i])
          line(g, a.x, a.y, b.x, b.y, '#354650', Math.max(1.25, c.scale * 6))
          line(g, a.x, a.y, b.x, b.y, '#65767f', 0.55)
        }
      }
      if (c.scale >= 0.42) {
        for (const q of ops.stations) {
          const at = project(c, q)
          drawServiceIcon(g, at.x, at.y, 5.5, 'ARFF', undefined, isNight)
        }
      }
    }
    if (ops.incident) {
      const casualty = s.aircraft.find(a => a.id === ops.incident!.flightId)
      const incRwy = s.runways.find(r => r.id === ops.incident!.runway || r.reciprocal === ops.incident!.runway)
      const pt = casualty ?? (incRwy ? { x: (incRwy.start.x + incRwy.end.x) * 0.5, y: (incRwy.start.y + incRwy.end.y) * 0.5 } : undefined)
      if (pt) {
        const inc = project(c, pt)
        if (Number.isFinite(inc.x) && Number.isFinite(inc.y)) {
          drawClosureSymbol(g, inc.x, inc.y, Math.max(7, Math.min(12, 9 * c.scale)), isNight)
        }
      }
    }
    for (const v of ops.vehicles) {
      const p = project(c, v)
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
      if (p.x < -32 || p.x > c.w + 32 || p.y < -32 || p.y > c.h + 32) continue
      const fire = v.kind === 'ARFF'
      const nextPt = v.path?.[Math.min(v.path.length - 1, v.target)]
      const heading = nextPt ? Math.atan2(nextPt.x - v.x, nextPt.y - v.y) : 0
      g.save()
      g.translate(p.x, p.y)
      g.rotate(heading)
      if (c.scale < 0.36) {
        drawVehicleSilhouette(g, fire ? 'ARFF' : 'OPS', s.time, v.stage === 'CROSSING' || v.stage === 'REQUEST', isNight)
      } else if (fire) {
        paintArffTender(g, Math.max(5.5, 4.5 * c.scale), Math.max(11, 11.5 * c.scale), s.time, st, heading)
      } else {
        paintFollowMeCar(g, Math.max(4.5, 3.2 * c.scale), Math.max(7.5, 5.5 * c.scale), s.time, st, heading)
      }
      g.restore()
      if (v.stage === 'REQUEST') {
        drawAlertTriangle(g, p.x + 9, p.y - 8, 6.2, isNight)
      } else if (v.stage === 'CROSSING') {
        drawServiceIcon(g, p.x + 9, p.y - 8, 5.2, fire ? 'ARFF' : 'OPS', undefined, isNight)
      }
    }
  }

  // Dynamic overlays only (static roads, hangars, fuel farm, tower plinth & fire stations are cached on `bg`).
  const gse = s.gse
  if (!gse || c.scale < 0.09) return

  // Single-pass O(V) counts so hangar/RFFS labels stay O(H + V) even at high traffic.
  const hangarCounts = new Map<string, { bag: number; fuel: number; tug: number }>()
  for (const v of gse.vehicles) {
    if (v.state !== 'PARKED_IN_HANGAR') continue
    let entry = hangarCounts.get(v.hangarId)
    if (!entry) {
      entry = { bag: 0, fuel: 0, tug: 0 }
      hangarCounts.set(v.hangarId, entry)
    }
    if (v.kind === 'BAGGAGE') entry.bag++
    else if (v.kind === 'FUEL') entry.fuel++
    else if (v.kind === 'TUG') entry.tug++
  }
  let activeArff = 0
  for (const v of s.airside?.vehicles ?? []) {
    if (v.kind === 'ARFF') activeArff++
  }

  for (const h of gse.hangars) {
    if (c.scale < 0.42) continue
    const p = project(c, h)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (p.x < -80 || p.x > c.w + 80 || p.y < -60 || p.y > c.h + 60) continue
    const d = Math.max(12, h.depth * c.scale)
    const faceNorth = Math.abs(h.heading) > Math.PI * 0.5
    const cnt = hangarCounts.get(h.id)
    const bagParked = cnt?.bag ?? 0
    const fuelParked = cnt?.fuel ?? 0
    const tugParked = cnt?.tug ?? 0
    const titleY = faceNorth ? p.y + d / 2 + 8 : p.y - d / 2 - 7
    const subY = faceNorth ? p.y + d / 2 + 18 : p.y - d / 2 - 17
    text(g, h.id, p.x, titleY, '#bae6fd', 9, 'center', 800)
    text(g, `${bagParked}B ${fuelParked}F ${tugParked}T`, p.x, subY, '#93c5fd', 8.5, 'center', 600)
  }

  for (const f of gse.facilities ?? []) {
    const p = project(c, f)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (p.x < -90 || p.x > c.w + 90 || p.y < -70 || p.y > c.h + 70) continue

    if (f.kind === 'TOWER') {
      const r = Math.max(9, f.width * 0.5 * c.scale)
      g.save()
      const angle = s.time * 2.2
      line(
        g,
        p.x - Math.cos(angle) * r * 0.55,
        p.y - Math.sin(angle) * r * 0.55,
        p.x + Math.cos(angle) * r * 0.55,
        p.y + Math.sin(angle) * r * 0.55,
        '#bae6fd',
        1.4
      )
      const pulse = Math.floor(s.time * 2) % 2 === 0
      dot(g, p.x, p.y, Math.max(1.8, r * 0.18), pulse ? '#4ade80' : '#f8fafc')
      if (c.scale >= 0.42) text(g, 'TWR', p.x, p.y - r - 6, '#e2e8f0', 9, 'center', 800)
      g.restore()
    } else if (f.kind === 'FIRE_GARAGE') {
      const w = Math.max(22, f.width * c.scale)
      const d = Math.max(12, f.depth * c.scale)
      const bays = f.bays ?? 4
      const standbyArff = Math.max(0, bays - activeArff)
      g.save()
      if (w > 28) {
        for (let i = 0; i < bays; i++) {
          const bx = p.x - w / 2 + (w * (i + 0.5)) / bays
          const occupied = i < standbyArff
          g.fillStyle = occupied ? '#dc2626' : '#0f172a'
          g.fillRect(bx - Math.max(2, w / (bays * 3.4)), p.y - d * 0.18, Math.max(4, w / (bays * 1.7)), Math.max(3, d * 0.36))
          // Dual-coded bay door indicator (solid bright dot = appliance standby, amber = bay deployed)
          dot(g, bx, p.y + d * 0.44, Math.max(1.2, Math.min(2.2, c.scale * 1.4)), occupied ? '#22c55e' : '#f59e0b')
        }
      }
      const strobe = Math.floor(s.time * 3.5) % 2 === 0
      dot(g, p.x - w / 2 + 4, p.y - d / 2 + 4, 2, strobe ? '#ef4444' : '#fca5a5')
      if (c.scale >= 0.42) {
        text(g, 'RFFS', p.x, p.y - d / 2 - 6, '#fca5a5', 9, 'center', 800)
        if (c.scale >= 0.65) text(g, `${standbyArff}/${bays} ARFF`, p.x, p.y + d / 2 + 8, '#f87171', 8, 'center', 600)
      }
      g.restore()
    } else if (f.kind === 'FUEL_FARM' && c.scale >= 0.42) {
      const d = Math.max(20, f.depth * c.scale)
      const tanks = f.tanks ?? 4
      text(g, 'Jet-A1', p.x, p.y - d / 2 - 7, '#fde68a', 9, 'center', 800)
      if (c.scale >= 0.55) text(g, `${tanks} tanks Fuel farm`, p.x, p.y + d / 2 + 9, '#fb923c', 8, 'center', 600)
    }
  }

  for (const v of gse.vehicles) {
    if (v.state === 'PARKED_IN_HANGAR') continue
    if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.heading)) continue
    const p = project(c, v)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (p.x < -36 || p.x > c.w + 36 || p.y < -36 || p.y > c.h + 36) continue

    const isFuel = v.kind === 'FUEL'
    const isTug = v.kind === 'TUG'
    const activeService =
      v.state === 'DEBOARDING_BAGS' ||
      v.state === 'LOADING_BAGS' ||
      v.state === 'FUELING' ||
      v.state === 'SERVICING' ||
      v.state === 'REFUELING_AT_FARM' ||
      v.state === 'TUG_CONNECTED' ||
      v.state === 'TOWING'

    const role = v.role ?? defaultRoleForCoreGse(v.kind, v.tugClass)
    const spec = GSE_ROLE_SPECS[role]
    const kindIcon = isTug ? 'TUG' : isFuel ? 'FUEL' : 'BAGGAGE'
    g.save()
    g.translate(p.x, p.y)
    g.rotate(v.heading)
    if (c.scale < 0.36) {
      drawVehicleSilhouette(g, kindIcon, s.time, activeService, isNight)
    } else if (role !== 'BAG_TRAIN' && role !== 'ULD_TRAIN') {
      const w = Math.max(3.4, spec.widthM * c.scale)
      const h = Math.max(5.8, spec.lengthM * c.scale)
      if (!drawSvgAsset(g, roleSvgKey(role, v.tugClass), 0, 0, w, h, { zoom: c.scale })) {
        if (isTug) paintPushbackTug(g, w, h, s.time, st, v.heading)
        else if (isFuel) paintFuelTanker(g, Math.max(4.4, w), Math.max(9.5, h), s.time, activeService, st, v.heading)
        else paintFollowMeCar(g, w, h, s.time, st, v.heading)
      }
      // Dynamic pulsing roof beacon & reverse light cone (phase keyed to stable vehicle ID, never pan p.x)
      const phaseSeed = v.id.charCodeAt(v.id.length - 1) || 0
      if ((activeService || v.speed > 0.2) && Math.floor(s.time * 4 + phaseSeed) % 2 === 0) {
        dot(g, 0, -h * 0.14, Math.max(1.1, c.scale * 0.65), spec.roofBeaconColor)
      }
      if (v.dockingMode === 'REV' && v.state === 'STAGED_AT_STAND' && v.speed < 0) {
        dot(g, -w * 0.26, h * 0.5, Math.max(0.9, c.scale * 0.45), '#f8fafc')
        dot(g, w * 0.26, h * 0.5, Math.max(0.9, c.scale * 0.45), '#f8fafc')
      }
      // De-ice spray plume (Type I orange / Type IV green)
      if (v.deiceFluidType && activeService && c.scale >= 0.34) {
        const sprayColor = v.deiceFluidType === 'TYPE_IV' ? 'rgba(52, 211, 153, 0.34)' : 'rgba(251, 146, 60, 0.36)'
        const reach = Math.max(8, 13 * c.scale)
        g.fillStyle = sprayColor
        g.beginPath()
        g.moveTo(0, -h * 0.45)
        g.lineTo(-reach * 0.55, -h * 0.45 - reach)
        g.lineTo(reach * 0.55, -h * 0.45 - reach)
        g.closePath()
        g.fill()
      }
    } else if (role === 'ULD_TRAIN') {
      const w = Math.max(3.4, spec.widthM * c.scale)
      const h = Math.max(5.8, spec.lengthM * c.scale)
      if (!drawSvgAsset(g, roleSvgKey(role, v.tugClass), 0, 0, w, h, { zoom: c.scale })) {
        paintBaggageTrain(g, w, h * 2, s.time, activeService, v.heading, v.dollyHeadings, st)
      }
      const dollyKey = spec.dollySvgKey ?? 'ground-equipment/uld-container-ake'
      const dw = Math.max(2.6, spec.dollyWidthM * c.scale)
      const dl = Math.max(3.8, spec.dollyLengthM * c.scale)
      const gap = Math.max(1.1, (spec.drawbarLengthM * c.scale) - dl)
      let prevHeading = v.heading
      g.save()
      g.translate(0, h * 0.5)
      for (let di = 1; di <= spec.dollyCount; di++) {
        const dollyHeading = v.dollyHeadings?.[di - 1] ?? prevHeading
        g.rotate(dollyHeading - prevHeading)
        line(g, 0, 0, 0, gap, '#94a3b8', Math.max(0.45, w * 0.14))
        drawSvgAsset(g, dollyKey, 0, gap + dl * 0.5, dw, dl, { zoom: c.scale })
        g.translate(0, gap + dl)
        prevHeading = dollyHeading
      }
      g.restore()
    } else {
      paintBaggageTrain(
        g,
        Math.max(3.4, spec.widthM * c.scale),
        Math.max(6.2, spec.lengthM * 2 * c.scale),
        s.time,
        activeService,
        v.heading,
        v.dollyHeadings,
        st
      )
    }
    g.restore()

    // Shape-coded active service icon badge & live progress ring (plus gantry queue badge)
    if (activeService && c.scale >= 0.24) {
      drawServiceIcon(g, p.x + 9, p.y - 8, 5.2, kindIcon, v.progress > 0 && v.progress < 1 ? v.progress : undefined, isNight)
    }
    if (v.gantryQueued && c.scale >= 0.28) {
      dot(g, p.x - 8, p.y - 8, 4.4, '#f59e0b')
      text(g, 'Q', p.x - 8, p.y - 5.2, '#0f172a', 6.5, 'center', 800)
    }
  }
}
