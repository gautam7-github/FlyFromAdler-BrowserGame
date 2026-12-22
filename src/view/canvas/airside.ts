import type { Point, SimState } from '../../model/types'
import { getAirport } from '../../model/airports'
import {
  EGLL_HANGAR_APRONS,
  GSE_ROAD_HALF_WIDTH,
  GSE_ROAD_WIDTH,
  type HangarApronSpec,
  type ServiceRoadSegment,
} from '../../model/data/egll-airfield-map'
import { dot, line, project, text, type Camera, type Context } from './map'
import { paintArffTender, paintBaggageTrain, paintFollowMeCar, paintFuelTanker, paintPushbackTug } from './vehicle-models'
import { drawAlertTriangle, drawClosureSymbol, drawServiceIcon, drawVehicleSilhouette } from './map-symbols'
import { drawSvgAsset } from './svg-atlas'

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

function paintHangarApronPad(g: Context, c: Camera, apron: HangarApronSpec, hangarWidth: number) {
  const pTL = project(c, { x: apron.minX, y: apron.maxY })
  const pBR = project(c, { x: apron.maxX, y: apron.minY })
  const x = Math.min(pTL.x, pBR.x)
  const y = Math.min(pTL.y, pBR.y)
  const w = Math.abs(pBR.x - pTL.x)
  const h = Math.abs(pBR.y - pTL.y)
  if (!Number.isFinite(x) || !Number.isFinite(y) || w < 2 || h < 2) return
  if (x > c.w + 40 || x + w < -40 || y > c.h + 40 || y + h < -40) return

  g.save()
  // Concrete apron slab seamlessly meeting service road curb
  g.fillStyle = '#293847'
  g.strokeStyle = '#6b8ba6'
  g.lineWidth = Math.max(0.8, Math.min(1.6, c.scale * 1.1))
  g.fillRect(x, y, w, h)
  // Draw curb on left, right, and hangar sides only (road-facing side blends straight into road asphalt)
  const roadEdgeY = project(c, { x: apron.drivewayX, y: apron.roadY }).y
  const topIsHangar = Math.abs(y - roadEdgeY) > Math.abs(y + h - roadEdgeY)
  g.beginPath()
  g.moveTo(x, y)
  g.lineTo(x, y + h)
  g.moveTo(x + w, y)
  g.lineTo(x + w, y + h)
  if (topIsHangar) {
    g.moveTo(x, y)
    g.lineTo(x + w, y)
  } else {
    g.moveTo(x, y + h)
    g.lineTo(x + w, y + h)
  }
  g.stroke()

  if (c.scale >= 0.22) {
    // Concrete expansion joints
    g.strokeStyle = 'rgba(148, 163, 184, 0.14)'
    g.lineWidth = 0.7
    const cols = 6
    for (let i = 1; i < cols; i++) {
      const gx = x + (w * i) / cols
      line(g, gx, y, gx, y + h, 'rgba(148, 163, 184, 0.14)', 0.7)
    }

    // Crisp yellow maneuvering lane connecting all bays perpendicularly to drivewayX -> roadY
    const pLaneL = project(c, { x: apron.laneMinX, y: apron.laneY })
    const pLaneR = project(c, { x: apron.laneMaxX, y: apron.laneY })
    const pDrvLane = project(c, { x: apron.drivewayX, y: apron.laneY })
    const pDrvRoad = project(c, { x: apron.drivewayX, y: apron.roadY - apron.faceDir * GSE_ROAD_HALF_WIDTH })
    const laneLineW = Math.max(0.85, Math.min(2.2, c.scale * 1.1))
    g.strokeStyle = '#eab308cc'
    g.lineWidth = laneLineW
    g.beginPath()
    g.moveTo(pLaneL.x, pLaneL.y)
    g.lineTo(pLaneR.x, pLaneR.y)
    g.moveTo(pDrvLane.x, pDrvLane.y)
    g.lineTo(pDrvRoad.x, pDrvRoad.y)
    g.stroke()

    // Bay stall guide lines from facade onto the forecourt lane (West: BAGGAGE, East: FUEL)
    const halfW = hangarWidth * 0.5
    const maxOff = Math.max(12, halfW - 6)
    const step = Math.max(4.5, (maxOff - 6) / 4)
    for (let i = 0; i < 5; i++) {
      const bx = apron.drivewayX - maxOff + i * step
      const fx = apron.drivewayX + 6 + i * step
      const pb0 = project(c, { x: bx, y: apron.facadeY })
      const pb1 = project(c, { x: bx, y: apron.laneY })
      const pf0 = project(c, { x: fx, y: apron.facadeY })
      const pf1 = project(c, { x: fx, y: apron.laneY })
      line(g, pb0.x, pb0.y, pb1.x, pb1.y, '#eab308aa', Math.max(0.7, c.scale * 0.85))
      line(g, pf0.x, pf0.y, pf1.x, pf1.y, '#f59e0baa', Math.max(0.7, c.scale * 0.85))
    }

    // Crisp white yield bar at driveway mouth onto the service road
    const pYieldL = project(c, { x: apron.drivewayX - 5.2, y: apron.roadY - apron.faceDir * (GSE_ROAD_HALF_WIDTH + 0.8) })
    const pYieldR = project(c, { x: apron.drivewayX + 5.2, y: apron.roadY - apron.faceDir * (GSE_ROAD_HALF_WIDTH + 0.8) })
    g.setLineDash([Math.max(2, c.scale * 2), Math.max(1.5, c.scale * 1.4)])
    line(g, pYieldL.x, pYieldL.y, pYieldR.x, pYieldR.y, '#e2e8f0cc', Math.max(0.9, c.scale * 1.2))
    g.setLineDash([])
  }
  g.restore()
}

export function paintAirside(g: Context, c: Camera, s: SimState, isNight = true) {
  const ops = s.airside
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
        paintArffTender(g, Math.max(5.5, 4.5 * c.scale), Math.max(11, 11.5 * c.scale), s.time)
      } else {
        paintFollowMeCar(g, Math.max(4.5, 3.2 * c.scale), Math.max(7.5, 5.5 * c.scale), s.time)
      }
      g.restore()
      if (v.stage === 'REQUEST') {
        drawAlertTriangle(g, p.x + 9, p.y - 8, 6.2, isNight)
      } else if (v.stage === 'CROSSING') {
        drawServiceIcon(g, p.x + 9, p.y - 8, 5.2, fire ? 'ARFF' : 'OPS', undefined, isNight)
      }
    }
  }

  // Render Ground Vehicle Hangars (GSE Depots) + Apron Pads + Service Roads + Baggage & Fuel Trucks
  const gse = s.gse
  if (!gse || c.scale < 0.09) return

  // 1. Airside GSE Service Roads (13m world width matching physics half-width 6.5m + seamless corner fillets)
  if (c.scale >= 0.1) {
    const roadWidth = Math.max(4, c.scale * GSE_ROAD_WIDTH)
    const roadSegments = getAirport(s.airport).airside.serviceRoads
    const surfaceSegs = roadSegments.filter(seg => seg.kind !== 'TUNNEL' && !seg.id.startsWith('FORECOURT_'))
    const tunnelSegs = roadSegments.filter(seg => seg.kind === 'TUNNEL')
    const wedges = c.scale >= 0.16 ? findCornerWedges(surfaceSegs) : []
    const isEgll = false

    g.save()
    g.lineCap = 'round'
    g.lineJoin = 'round'

    // Pass 1: Outer white-slate service road curbs & intersection corner fillets
    g.strokeStyle = '#6b8ba6'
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
    for (const w of wedges) {
      paintCornerFillet(g, c, w, GSE_ROAD_HALF_WIDTH + 0.7, 8.5, '#6b8ba6')
    }

    // Pass 2: Inner paved dark-slate roadway asphalt & corner fillets (zero seam gaps!)
    g.strokeStyle = '#1f3040'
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
    for (const w of wedges) {
      paintCornerFillet(g, c, w, GSE_ROAD_HALF_WIDTH - 0.1, 8.6, '#1f3040')
    }

    // Pass 3: Paved concrete hangar forecourt aprons seamlessly joining garage bays to the T-junctions
    if (isEgll) {
      for (const apron of EGLL_HANGAR_APRONS) {
        const hangar = gse.hangars.find(h => h.id === apron.hangarId)
        paintHangarApronPad(g, c, apron, hangar?.width ?? 72)
      }
    }

    // Pass 4: Crisp dashed centerlines (amber on Head-of-Stand apron lanes, crisp white on spine/connectors)
    if (c.scale >= 0.16) {
      g.setLineDash([Math.max(4, c.scale * 9), Math.max(4, c.scale * 9)])
      g.lineWidth = Math.max(0.85, Math.min(2.2, c.scale * 1.15))
      for (const seg of surfaceSegs) {
        if (seg.id.startsWith('DRV_')) continue
        if (seg.points.length < 2 || !isFinitePoint(seg.points[0])) continue
        g.strokeStyle = seg.kind === 'HEAD_OF_STAND' ? '#eab30899' : '#cbd5e188'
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

    // Underground Cargo Tunnel stays hidden beneath Runway 27L (surface portals remain connected via road graph)
    g.restore()
  }

  for (const h of gse.hangars) {
    const p = project(c, h)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (p.x < -80 || p.x > c.w + 80 || p.y < -60 || p.y > c.h + 60) continue
    const w = Math.max(22, h.width * c.scale),
      d = Math.max(12, h.depth * c.scale)
    // Face concrete apron & bay doors toward the nearest service road (South for DEPOT-W, North for DEPOT-E)
    const faceNorth = Math.abs(h.heading) > Math.PI * 0.5
    const dirY = faceNorth ? -1 : 1 // canvas Y: -1 is north/up, +1 is south/down
    const apronPadH = Math.max(10, 44 * c.scale)
    g.save()
    // Concrete vehicle garage forecourt slab connecting garage doors cleanly to service-road driveway
    if (c.scale >= 0.12) {
      g.fillStyle = '#273544'
      g.strokeStyle = '#607a91'
      g.lineWidth = 1
      const padY = faceNorth ? p.y - d / 2 - apronPadH : p.y + d / 2
      g.fillRect(p.x - w * 0.52, padY, w * 1.04, apronPadH)
      g.strokeRect(p.x - w * 0.52, padY, w * 1.04, apronPadH)
    }
    // Hangar hull with unmistakable high-contrast blue-amber roof frame
    g.fillStyle = '#1b2d3f'
    g.strokeStyle = '#38bdf8'
    g.lineWidth = 1.4
    g.beginPath()
    g.roundRect(p.x - w / 2, p.y - d / 2, w, d, 3)
    g.fill()
    g.stroke()
    // Roof ribs & painted vehicle bay doors (yellow = baggage, orange = fuel, sky = tugs)
    if (w > 24) {
      g.strokeStyle = '#334d66'
      g.lineWidth = 0.8
      for (let i = 1; i < 4; i++) {
        const rx = p.x - w / 2 + (w * i) / 4
        g.beginPath()
        g.moveTo(rx, p.y - d / 2 + 2)
        g.lineTo(rx, p.y + d / 2 - 2)
        g.stroke()
      }
      const facadeCanvasY = faceNorth ? p.y - d / 2 : p.y + d / 2 - Math.max(2, d * 0.18)
      const doorColors = ['#38bdf8', '#eab308', '#eab308', '#ea580c', '#ea580c', '#38bdf8']
      const slotW = w / doorColors.length
      for (let i = 0; i < doorColors.length; i++) {
        g.fillStyle = doorColors[i]
        g.fillRect(p.x - w / 2 + i * slotW + 2, facadeCanvasY, Math.max(2, slotW - 4), Math.max(2, d * 0.18))
      }
    }
    // Always-visible compact roof chevron garage emblem (reads at overview zoom)
    g.strokeStyle = '#f8fafc'
    g.lineWidth = 1.2
    g.beginPath()
    g.moveTo(p.x - 4, p.y + 2)
    g.lineTo(p.x, p.y - 3)
    g.lineTo(p.x + 4, p.y + 2)
    g.stroke()
    const bagParked = gse.vehicles.filter(v => v.hangarId === h.id && v.kind === 'BAGGAGE' && v.state === 'PARKED_IN_HANGAR').length
    const fuelParked = gse.vehicles.filter(v => v.hangarId === h.id && v.kind === 'FUEL' && v.state === 'PARKED_IN_HANGAR').length
    const tugParked = gse.vehicles.filter(v => v.hangarId === h.id && v.kind === 'TUG' && v.state === 'PARKED_IN_HANGAR').length
    if (c.scale >= 0.18) {
      const titleY = faceNorth ? p.y + d / 2 + 8 : p.y - d / 2 - 7
      const subY = faceNorth ? p.y + d / 2 + 18 : p.y - d / 2 - 17
      text(g, h.id, p.x, titleY, '#bae6fd', 9, 'center', 800)
      if (c.scale >= 0.42) text(g, `${bagParked}B · ${fuelParked}F · ${tugParked}T`, p.x, subY, '#93c5fd', 8.5, 'center', 600)
    }
    // Suppress unused local warning while documenting facing direction
    void dirY
    g.restore()
  }

  // 2. Heathrow Control Tower (VCR) & HFRS Emergency Vehicles Garage
  for (const f of gse.facilities ?? []) {
    const p = project(c, f)
    if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) continue
    if (p.x < -90 || p.x > c.w + 90 || p.y < -70 || p.y > c.h + 70) continue

    if (f.kind === 'TOWER') {
      const r = Math.max(9, f.width * 0.5 * c.scale)
      g.save()
      // Subtle cast shadow from the 87m NATS tower mast
      g.fillStyle = 'rgba(0, 0, 0, 0.35)'
      g.beginPath()
      g.ellipse(p.x + r * 0.45, p.y + r * 0.4, r * 1.15, r * 0.85, 0.3, 0, Math.PI * 2)
      g.fill()
      // Base structural plinth
      g.fillStyle = '#152230'
      g.strokeStyle = '#4f6d86'
      g.lineWidth = 1.1
      g.beginPath()
      g.roundRect(p.x - r * 1.15, p.y - r * 0.9, r * 2.3, r * 1.8, 4)
      g.fill()
      g.stroke()
      // Octagonal/circular glass Visual Control Room (VCR) cab
      g.fillStyle = '#123146'
      g.strokeStyle = '#38bdf8'
      g.lineWidth = 1.5
      g.beginPath()
      g.arc(p.x, p.y, r * 0.78, 0, Math.PI * 2)
      g.fill()
      g.stroke()
      // Rotating Surface Movement Radar (SMR) sweep bar on tower roof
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
      // Aerodrome green/white beacon pulse
      const pulse = Math.floor(s.time * 2) % 2 === 0
      dot(g, p.x, p.y, Math.max(1.8, r * 0.18), pulse ? '#4ade80' : '#f8fafc')
      if (c.scale >= 0.42) {
        text(g, 'TWR', p.x, p.y - r - 6, '#7dd3fc', 9, 'center', 800)
      }
      g.restore()
    } else if (f.kind === 'FIRE_GARAGE') {
      const w = Math.max(22, f.width * c.scale),
        d = Math.max(12, f.depth * c.scale)
      const bays = f.bays ?? 4
      const activeArff = (s.airside?.vehicles ?? []).filter(v => v.kind === 'ARFF').length
      const standbyArff = Math.max(0, bays - activeArff)
      g.save()
      // Emergency garage footprint
      g.fillStyle = '#25151a'
      g.strokeStyle = '#ef4444'
      g.lineWidth = 1.4
      g.beginPath()
      g.roundRect(p.x - w / 2, p.y - d / 2, w, d, 3)
      g.fill()
      g.stroke()
      // Rapid-response fire bay dividers & parked red tender accents
      if (w > 28) {
        for (let i = 0; i < bays; i++) {
          const bx = p.x - w / 2 + (w * (i + 0.5)) / bays
          if (i > 0) {
            const dx = p.x - w / 2 + (w * i) / bays
            line(g, dx, p.y - d / 2 + 2, dx, p.y + d / 2 - 2, '#5c2831', 0.9)
          }
          if (i < standbyArff) {
            g.fillStyle = '#dc2626'
            g.fillRect(bx - Math.max(2, w / (bays * 3.4)), p.y - d * 0.18, Math.max(4, w / (bays * 1.7)), Math.max(3, d * 0.36))
          }
        }
      }
      // Subtle pulsing emergency station strobe
      const strobe = Math.floor(s.time * 3.5) % 2 === 0
      dot(g, p.x - w / 2 + 4, p.y - d / 2 + 4, 2, strobe ? '#ef4444' : '#fca5a5')
      // Rescue cross emblem on fire station roof (readable at all zooms)
      const cx = p.x
      const cy = p.y
      const ca = Math.max(3, Math.min(6, d * 0.28))
      const ct = Math.max(1.5, ca * 0.45)
      g.fillStyle = '#fef2f2'
      g.fillRect(cx - ct / 2, cy - ca, ct, ca * 2)
      g.fillRect(cx - ca, cy - ct / 2, ca * 2, ct)
      if (c.scale >= 0.42) {
        text(g, 'RFFS', p.x, p.y - d / 2 - 6, '#fca5a5', 9, 'center', 800)
        if (c.scale >= 0.65) text(g, `${standbyArff}/${bays} ARFF`, p.x, p.y + d / 2 + 8, '#f87171', 8, 'center', 600)
      }
      g.restore()
    } else if (f.kind === 'FUEL_FARM') {
      // Jet-A1 aviation fuel storage tank farm: concrete bund wall, 4 cylindrical tanks, manifold & loading rack
      const w = Math.max(28, f.width * c.scale)
      const d = Math.max(20, f.depth * c.scale)
      const tanks = f.tanks ?? 4
      const cols = 2
      const rows = Math.max(1, Math.ceil(tanks / cols))
      g.save()
      // Concrete secondary containment bund basin with amber flammable hazard border
      g.fillStyle = '#202b36'
      g.strokeStyle = '#f59e0b'
      g.lineWidth = 1.5
      g.beginPath()
      g.roundRect(p.x - w / 2, p.y - d / 2, w, d, 4)
      g.fill()
      g.stroke()
      if (w > 34) {
        // Inner containment dyke wall
        g.strokeStyle = '#64748b'
        g.lineWidth = 0.9
        g.strokeRect(p.x - w / 2 + 4, p.y - d / 2 + 4, w - 8, d - 8)
      }
      // Red Jet-A1 pipeline manifold connecting tanks to south tanker loading rack
      line(g, p.x, p.y - d * 0.25, p.x, p.y + d * 0.48, '#ef4444', Math.max(1.2, c.scale * 2.2))
      // Cylindrical white/silver storage tanks with directional shadows & floating-roof rings
      const tankR = Math.max(3.6, Math.min(w / (cols * 2.55), d / (rows * 2.65)))
      for (let i = 0; i < tanks; i++) {
        const col = i % cols
        const row = Math.floor(i / cols)
        const tx = p.x - w * 0.24 + col * w * 0.48
        const ty = p.y - d * 0.22 + row * d * 0.40
        // Connecting lateral pipe to central manifold
        line(g, tx, ty, p.x, ty, '#f97316', Math.max(1, c.scale * 1.4))
        // Drop shadow
        dot(g, tx + tankR * 0.22, ty + tankR * 0.24, tankR * 1.02, 'rgba(0,0,0,0.42)')
        // Tank body & domed white roof
        dot(g, tx, ty, tankR, '#e2e8f0')
        g.strokeStyle = '#334155'
        g.lineWidth = 1.0
        g.beginPath()
        g.arc(tx, ty, tankR, 0, Math.PI * 2)
        g.stroke()
        // Amber Jet-A1 band ring + inspection dome
        if (tankR > 5) {
          g.strokeStyle = '#f59e0b'
          g.lineWidth = 1.1
          g.beginPath()
          g.arc(tx, ty, tankR * 0.72, 0, Math.PI * 2)
          g.stroke()
          dot(g, tx, ty, Math.max(1.1, tankR * 0.16), '#475569')
        }
      }
      // South pump house & tanker loading gantry canopy
      if (d > 26) {
        g.fillStyle = '#0f172a'
        g.strokeStyle = '#fb923c'
        g.lineWidth = 0.9
        g.fillRect(p.x - w * 0.2, p.y + d * 0.34, w * 0.4, Math.max(4, d * 0.13))
        g.strokeRect(p.x - w * 0.2, p.y + d * 0.34, w * 0.4, Math.max(4, d * 0.13))
      }
      if (c.scale >= 0.18) {
        text(g, 'JET-A1', p.x, p.y - d / 2 - 7, '#fde68a', 9, 'center', 800)
        if (c.scale >= 0.55) text(g, `${tanks} TANKS · FUEL FARM`, p.x, p.y + d / 2 + 9, '#fb923c', 8, 'center', 600)
      }
      g.restore()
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
      v.state === 'TUG_CONNECTED' ||
      v.state === 'TOWING'

    const kindIcon = isTug ? 'TUG' : isFuel ? 'FUEL' : 'BAGGAGE'
    g.save()
    g.translate(p.x, p.y)
    g.rotate(v.heading)
    if (c.scale < 0.36) {
      drawVehicleSilhouette(g, kindIcon, s.time, activeService, isNight)
    } else if (isTug) {
      const w = Math.max(4.0, 4.2 * c.scale)
      const h = Math.max(6.8, 7.6 * c.scale)
      const key =
        v.tugClass === 'SUPER'
          ? 'vehicles/veh-tug-a380'
          : v.tugClass === 'WIDE'
            ? 'vehicles/veh-pushback-tug-wide'
            : 'vehicles/veh-tug-narrow'
      if (!drawSvgAsset(g, key, 0, 0, w, h, { zoom: c.scale })) {
        paintPushbackTug(g, w, h, s.time)
      }
    } else if (isFuel) {
      paintFuelTanker(g, Math.max(4.4, 4.6 * c.scale), Math.max(9.5, 11.5 * c.scale), s.time, activeService)
    } else {
      paintBaggageTrain(
        g,
        Math.max(3.4, 3.6 * c.scale),
        Math.max(6.2, 6.8 * c.scale),
        s.time,
        activeService,
        v.heading,
        v.dollyHeadings
      )
    }
    g.restore()

    // Shape-coded active service icon badge (replaces verbose DEBAG/LOAD/FUEL text clutter)
    if (activeService && c.scale >= 0.24) {
      drawServiceIcon(g, p.x + 9, p.y - 8, 5.2, kindIcon, v.progress > 0 && v.progress < 1 ? v.progress : undefined, isNight)
    }
  }
}
