import type { GraphNode, SimState } from '../../model/types'
import type { SurfaceIndex } from '../../model/surface/rails'
import { getAirport, type ExclusionBox, type PierStyle } from '../../model/airports'
import { ADLER_GRID, adlerToWorld } from '../../model/airports/adler/visuals/layout'
import { ADLER_ROOF_ACCENTS } from '../../model/airports/adler/visuals/surfaceMaterials'
import type { Preferences } from '../../controller/core'
import { getSolarState, hexRgba, mixHex, worldShadowVector, type SolarState } from './day-night'
import { paintBuildingDepth, paintCorrugatedDeck, paintPierCutaway, roofSvgAlpha } from './building-style'
import { dot, project, ring, text, type Camera, type Context } from './map'
import { drawSvgAsset, warmSvgAssets } from './svg-atlas'

let terminalsWarmed = false
function ensureTerminalsWarmed() {
  if (terminalsWarmed) return
  terminalsWarmed = true
  warmSvgAssets([
    'buildings/solar-panel-array',
    'buildings/t5-roof-hvac',
    'buildings/rooftop-duct-bank',
    'buildings/cooling-tower-pair',
    'buildings/cargo-shed-roof',
  ])
}

interface TerminalPier {
  key: string
  label: string
  subtitle: string
  cx: number
  cy: number
  heading: number
  length: number
  yFront: number
  depth: number
  accent: string
  roofDay: string
  roofNight: string
  hullDay: string
  hullNight: string
  glassDay: string
  glassNight: string
  bayPitch: number
}

const DEFAULT_STYLE: PierStyle = {
  label: 'TERMINAL',
  subtitle: 'CONCOURSE',
  accent: '#829bb0',
  roofDay: '#364755',
  roofNight: '#1d2932',
  hullDay: '#263440',
  hullNight: '#141d24',
  glassDay: '#799fb3',
  glassNight: '#dfb97c',
  bayPitch: 36,
}

function pierKey(n: GraphNode): string {
  const base = n.terminal ?? 'Apron'
  if (base === 'Terminal 3') {
    return n.y >= 0 ? 'Terminal 3N' : 'Terminal 3S'
  }
  return base
}

function derivePiers(
  idx: SurfaceIndex,
  pierStyles: Record<string, PierStyle>,
  exclusionZones: readonly ExclusionBox[] = [],
): TerminalPier[] {
  const groups = new Map<string, GraphNode[]>()
  for (const n of idx.stands) {
    const key = pierKey(n)
    const list = groups.get(key) ?? []
    list.push(n)
    groups.set(key, list)
  }

  const piers: TerminalPier[] = []
  for (const [key, nodes] of groups) {
    if (!nodes.length) continue
    const sorted = [...nodes].sort((a, b) => a.x - b.x)
    const first = sorted[0]
    const last = sorted[sorted.length - 1]
    const cx = (first.x + last.x) * 0.5
    const cy = (first.y + last.y) * 0.5
    const heading = first.heading ?? 0
    const span = Math.hypot(last.x - first.x, last.y - first.y)
    const length = span + 68
    // Derive terminal setback and depth from declared TERMINAL exclusion zones when present.
    let yFront = 60
    let depth = key === 'Terminal 4' ? 50 : 62
    const behindDir = Math.cos(heading)
    const zone = exclusionZones.find(z => {
      if (z.kind !== 'TERMINAL') return false
      if (cx < z.minX - 40 || cx > z.maxX + 40) return false
      const midY = (z.minY + z.maxY) * 0.5
      return (midY - cy) * behindDir > 0
    })
    if (zone) {
      const distA = Math.abs(zone.minY - cy)
      const distB = Math.abs(zone.maxY - cy)
      yFront = Math.max(40, Math.min(distA, distB))
      depth = Math.max(24, Math.abs(zone.maxY - zone.minY))
    }
    const style = pierStyles[key] ?? { ...DEFAULT_STYLE, label: key.toUpperCase() }

    piers.push({
      key,
      ...style,
      cx,
      cy,
      heading,
      length,
      yFront,
      depth,
    })
  }
  return piers
}

function pierVisible(c: Camera, pier: TerminalPier): boolean {
  const p = project(c, { x: pier.cx, y: pier.cy })
  const margin = (pier.length * 0.6 + 120) * c.scale + 40
  return p.x >= -margin && p.x <= c.w + margin && p.y >= -margin && p.y <= c.h + margin
}

function fillRect(g: Context, x: number, y: number, w: number, h: number, color: string) {
  g.fillStyle = color
  g.fillRect(x, y, w, h)
}

/** Rotate a canvas-space shadow offset vector into a pier's local heading frame. */
function localShadow(dx: number, dy: number, heading: number): [number, number] {
  const c = Math.cos(heading)
  const s = Math.sin(heading)
  return [dx * c + dy * s, -dx * s + dy * c]
}

/**
 * Renders cohesive architectural terminal buildings (T5A, T5B, T5C,
 * T3 North/South, T2A, T2B, T4) in world-space right behind the head-of-stand line.
 * Strictly read-only on SimState; cached onto the static base canvas.
 */
function paintAlderPiers(
  g: Context,
  c: Camera,
  pierStyles: Record<string, PierStyle>,
  st: SolarState,
  cutaway: boolean,
) {
  const z = c.scale
  const tac = st.tacticalDark
  const d = st.daylight
  const nf = st.nightFactor
  const df = st.duskFactor
  const shadowColor = st.shadowAlpha > 0.005 ? hexRgba('#09121a', st.shadowAlpha) : ''
  void shadowColor
  const specs: { key: string; box: { minX: number; maxX: number; minY: number; maxY: number }; roof: 'northlight' | 'lantern' | 'breakwater' }[] = [
    { key: 'Pier A · Northlight', box: ADLER_GRID.pierA, roof: 'northlight' },
    { key: 'Pier B · Lantern', box: ADLER_GRID.pierB, roof: 'lantern' },
    { key: 'Pier C · Breakwater', box: ADLER_GRID.pierC, roof: 'breakwater' },
  ]
  for (const spec of specs) {
    const style = pierStyles[spec.key] ?? { ...DEFAULT_STYLE, label: spec.key.toUpperCase() }
    const cx = (spec.box.minX + spec.box.maxX) * 0.5
    const cy = (spec.box.minY + spec.box.maxY) * 0.5
    const w = spec.box.maxX - spec.box.minX
    const h = spec.box.maxY - spec.box.minY
    const centre = adlerToWorld(cx, cy)
    const scr = project(c, centre)
    const margin = Math.max(w, h) * 0.65 * z + 40
    if (scr.x < -margin || scr.x > c.w + margin || scr.y < -margin || scr.y > c.h + margin) continue

    const parapet = tac ? '#4b657a' : mixHex(ADLER_ROOF_ACCENTS.parapetNight, '#b8bec5', d)
    const hullColor = tac ? style.hullDay : mixHex(ADLER_ROOF_ACCENTS.membraneLightNight, '#c8ccd2', d)
    const roofColor = tac ? style.roofDay : mixHex(mixHex(style.roofNight, '#d6d8dc', d), '#695f5b', df * 0.12)
    const seamAlt = tac ? mixHex(style.roofDay, '#334857', 0.25) : mixHex('#24323f', '#c8ccd2', d)
    const seamHex = tac ? '#1b2733' : mixHex('#101922', '#9aa3ad', d)
    const seamLine = hexRgba(seamHex, tac ? 0.5 : 0.34)
    const seamSub = hexRgba(seamHex, tac ? 0.28 : 0.19)
    const accentBand = tac ? style.accent : mixHex(spec.roof === 'breakwater' ? ADLER_ROOF_ACCENTS.terracottaNight : ADLER_ROOF_ACCENTS.timberNight, spec.roof === 'breakwater' ? ADLER_ROOF_ACCENTS.terracottaDay : ADLER_ROOF_ACCENTS.timberDay, d)
    const solarFill = tac ? '#172a3d' : mixHex(ADLER_ROOF_ACCENTS.solarNight, ADLER_ROOF_ACCENTS.solarCellDay, d)
    const solarFrame = tac ? '#3b5875' : mixHex('#1e2d3d', ADLER_ROOF_ACCENTS.solarFrameDay, d)
    const hvacFill = tac ? '#465868' : mixHex(ADLER_ROOF_ACCENTS.hvacNight, ADLER_ROOF_ACCENTS.hvacDay, d)
    const mechPit = tac ? '#1c2935' : mixHex('#111821', '#4b5563', d)
    const walkway = tac ? '#364654' : mixHex(ADLER_ROOF_ACCENTS.walkwayNight, ADLER_ROOF_ACCENTS.walkwayDay, d)
    const borderColor = tac ? '#4b657a' : mixHex(mixHex('#32485a', '#8c949c', d), '#9e7d63', df * 0.22)
    const glassColor = tac ? style.glassDay : mixHex(style.glassDay, style.glassNight, nf * 0.92 + df * 0.28)
    const skylightFill = tac ? '#456a82' : mixHex('#dcebf5', '#e2be8a', nf * 0.72 + df * 0.26)
    const ribColor = tac ? '#22313d88' : hexRgba(mixHex('#0f1821', '#64748b', d), 0.42)
    const x0 = centre.x - w * 0.5
    const y0 = -centre.y - h * 0.5
    const sh = worldShadowVector(st, 1.35, 22)

    // Structural concourse outer parapet hull with contact AO + sunlit/shadow parapet bevel
    paintBuildingDepth(g, x0, y0, w, h, 8, st, {
      fill: parapet,
      stroke: borderColor,
      lineWidth: 1.2,
      shadowOffsetOverride: sh,
    })

    // Recessed deck: either SimAirport-inspired schematic cutaway or Airport CEO exterior standing-seam roof
    if (cutaway) {
      paintPierCutaway(g, x0 + 6, y0 + 6, w - 12, h - 12, z, st, true)
    } else {
      fillRect(g, x0 + 6, y0 + 6, w - 12, h - 12, hullColor)
      fillRect(g, x0 + 12, y0 + 12, w - 24, h - 24, roofColor)
      if (z >= 0.14) {
        const bayStep = 16
        for (let py = y0 + 12; py < y0 + h - 12; py += bayStep) {
          const bandH = Math.min(bayStep, y0 + h - 12 - py)
          if (Math.floor((py - y0) / bayStep) % 2 === 1) fillRect(g, x0 + 12, py, w - 24, bandH, seamAlt)
          fillRect(g, x0 + 12, py, w - 24, 1, seamLine)
        }
        if (z >= 0.35) {
          for (let px = x0 + 12; px < x0 + w - 12; px += bayStep) {
            fillRect(g, px, y0 + 12, 0.8, h - 24, seamSub)
          }
        }
      }
    }

    // Gate rotundas tucked cleanly along west & east airside walls (clear of A321 nose)
    if (z >= 0.18) {
      const rotStep = 48
      for (let py = y0 + 54; py < y0 + h - 42; py += rotStep) {
        for (const side of [0, 1] as const) {
          const rx = side === 0 ? x0 + 1.0 : x0 + w - 1.0
          dot(g, rx, py, 4.2, parapet)
          dot(g, rx, py, 3.0, roofColor)
          dot(g, rx, py, 1.5, glassColor)
        }
      }
    }

    // Warm architectural end-cap bands
    fillRect(g, x0 + 12, y0 + 12, w - 24, 16, accentBand)
    fillRect(g, x0 + 12, y0 + h - 28, w - 24, 16, accentBand)

    // West & east glazed departure-lounge curtain walls facing parked aircraft
    const edgeColor = mixHex('#1d2a34', '#0d151d', nf)
    fillRect(g, x0 + 2, y0 + 16, 4.5, h - 32, edgeColor)
    fillRect(g, x0 + w - 6.5, y0 + 16, 4.5, h - 32, edgeColor)
    fillRect(g, x0 + 1.2, y0 + 14, 1.8, h - 28, style.accent)
    fillRect(g, x0 + w - 3, y0 + 14, 1.8, h - 28, style.accent)
    if (z >= 0.2) {
      const paneStep = 24
      for (let py = y0 + 22; py < y0 + h - 30; py += paneStep) {
        fillRect(g, x0 + 3, py, 2.5, paneStep - 8, glassColor)
        fillRect(g, x0 + w - 5.5, py, 2.5, paneStep - 8, glassColor)
      }
    }

    // Exterior skylight spine, mechanical wells & solar arrays (hidden in cutaway mode)
    const skyW = Math.min(20, Math.max(12, w * 0.22))
    const skyX = x0 + (w - skyW) * 0.5
    const skyY = y0 + 32
    const skyH = Math.max(20, h - 64)
    if (!cutaway) {
      fillRect(g, skyX - 1.5, skyY, skyW + 3, skyH, walkway)
      g.save()
      g.globalAlpha = tac ? 0.8 : 0.72 + nf * 0.16
      fillRect(g, skyX, skyY, skyW, skyH, skylightFill)
      g.restore()
      if (z >= 0.18) {
        for (let my = skyY; my <= skyY + skyH; my += 12) {
          fillRect(g, skyX, my, skyW, 0.9, ribColor)
        }
      }

      // Grouped mechanical wells (2 recessed dark-grey chiller pits per concourse)
      const wellW = Math.max(18, Math.min(28, (w - skyW) * 0.34))
      const wellH = 52
      const wellYs = [y0 + h * 0.26, y0 + h * 0.68]
      for (let wi = 0; wi < wellYs.length; wi++) {
        const wy = wellYs[wi]
        const wx = x0 + w - wellW - 14
        fillRect(g, wx, wy - wellH * 0.5, wellW, wellH, mechPit)
        g.strokeStyle = borderColor
        g.lineWidth = 0.8
        g.strokeRect(wx, wy - wellH * 0.5, wellW, wellH)
        const mechKey = wi === 1 ? 'buildings/cooling-tower-pair' : 'buildings/rooftop-duct-bank'
        const drewMech = z >= 0.2 && drawSvgAsset(g, mechKey, wx + wellW * 0.5, wy, wellW - 4, wellH - 8, { zoom: z, alpha: roofSvgAlpha(st) })
        if (!drewMech) {
          for (let cy = wy - wellH * 0.36; cy < wy + wellH * 0.32; cy += 15) {
            fillRect(g, wx + 3, cy, wellW - 6, 11, hvacFill)
            if (z >= 0.38) {
              dot(g, wx + wellW * 0.34, cy + 5.5, 3, '#1d2732')
              dot(g, wx + wellW * 0.68, cy + 5.5, 3, '#1d2732')
            }
          }
        }
      }

      // Clean solar array blocks flanking skylight spine (skipping mechanical wells)
      for (let py = y0 + 52; py < y0 + h - 78; py += 68) {
        const sw = Math.max(18, (skyX - x0) - 18)
        if (!(z >= 0.16 && drawSvgAsset(g, 'buildings/solar-panel-array', x0 + 14 + sw * 0.5, py + 12, sw, 24, { zoom: z, alpha: roofSvgAlpha(st) }))) {
          fillRect(g, x0 + 14, py, sw, 24, solarFrame)
          for (let sx = 0; sx < 4; sx++) {
            const cellW = (sw - 10) / 4
            fillRect(g, x0 + 16 + sx * (cellW + 2), py + 2, cellW, 20, solarFill)
          }
        }
      }
    }

    // Subtle stenciled concourse end marker (A / B / C) clear of apron stand labels
    if (z >= 0.25) {
      const letter = spec.roof === 'northlight' ? 'A' : spec.roof === 'lantern' ? 'B' : 'C'
      text(g, letter, x0 + w * 0.5, y0 + 20, tac ? '#e2e8f0' : '#f8fafc', Math.min(11, Math.max(7.5, z * 16)), 'center', 700)
    }

    // Subtle night apron downlight pools along both airside stand edges (guarded for mock canvases)
    if (!tac && nf >= 0.22 && z >= 0.22 && typeof g.createRadialGradient === 'function') {
      const poolAlpha = Math.min(0.24, 0.2 * nf)
      for (let py = y0 + 70; py < y0 + h - 50; py += 110) {
        for (const px of [x0 - 4, x0 + w + 4]) {
          const pool = g.createRadialGradient(px, py, 0, px, py, 32)
          if (pool && typeof pool.addColorStop === 'function') {
            pool.addColorStop(0, hexRgba('#ffdc88', poolAlpha))
            pool.addColorStop(1, 'rgba(255, 220, 136, 0)')
            g.fillStyle = pool
            g.fillRect(px - 32, py - 32, 64, 64)
          }
        }
      }
    }
  }
}

export function paintTerminals(
  g: Context,
  c: Camera,
  s: SimState,
  idx: SurfaceIndex,
  prefs: Preferences,
  solar?: SolarState
) {
  const z = c.scale
  ensureTerminalsWarmed()
  const st = solar ?? getSolarState(s.zulu, prefs.theme)
  const d = st.daylight
  const nf = st.nightFactor
  const df = st.duskFactor
  const tac = st.tacticalDark
  const mod = getAirport(s.airport)
  const shadowColor = st.shadowAlpha > 0.005 ? hexRgba('#09121a', st.shadowAlpha) : ''
  void shadowColor

  const cutaway = prefs.roofView === 'cutaway'
  g.save()

  if (s.airport.toUpperCase() === 'ADLER') {
    paintAlderPiers(g, c, mod.visuals.pierStyles, st, cutaway)
  } else {
    const piers = derivePiers(idx, mod.visuals.pierStyles, mod.airside.exclusionZones)
    for (const pier of piers) {
    if (!pierVisible(c, pier)) continue
    const halfW = pier.length * 0.5
    // Keep terminal facade aligned with declared exclusion zones (behind head-of-stand service road).
    const yFront = -pier.yFront
    const yBack = yFront - pier.depth

    // Smooth solar-responsive architectural palette blending SimAirport daylight silver/slate
    // roofs with warm illuminated night interiors while preserving each pier's identity tint.
    const dayHull = tac ? pier.hullDay : mixHex(pier.hullDay, '#aeb8c2', 0.62)
    const dayRoof = tac ? pier.roofDay : mixHex(pier.roofDay, '#ced6de', 0.68)
    const duskTint = '#5a5054'
    const hullColor = tac
      ? pier.hullDay
      : mixHex(mixHex(dayHull, pier.hullNight, nf), duskTint, df * 0.22)
    const roofColor = tac
      ? pier.roofDay
      : mixHex(mixHex(dayRoof, pier.roofNight, nf), '#6b5e5d', df * 0.18)
    const hullBorder = tac
      ? '#4b657a'
      : mixHex(mixHex('#6f7e8a', '#32485a', nf), '#9e7d63', df * 0.35)
    const glassDayTone = tac ? pier.glassDay : mixHex(pier.glassDay, '#9ad0eb', 0.45)
    const glassColor = tac
      ? pier.glassDay
      : mixHex(glassDayTone, pier.glassNight, nf * 0.95 + df * 0.25)
    const skylightFrame = tac
      ? '#4a6578'
      : mixHex(mixHex('#7692a6', '#273c4d', nf), '#8d7f7c', df * 0.25)
    const skylightGlass = tac
      ? '#65889e'
      : mixHex(mixHex('#9ecbe0', '#36546a', nf), '#e2be8a', nf * 0.35 + df * 0.32)
    const ribColor = tac
      ? '#22313d88'
      : hexRgba(mixHex('#7f8d98', '#111b24', nf), 0.55)

    g.save()
    g.translate(pier.cx, -pier.cy)
    g.rotate(pier.heading)

    // 1-2. Contact AO + solar drop shadow + structural concourse hull with parapet bevel
    const [sdx, sdy] = localShadow(st.shadowDx * 1.15, st.shadowDy * 1.15, pier.heading)
    paintBuildingDepth(g, -halfW, yBack, pier.length, pier.depth, 6, st, {
      fill: hullColor,
      stroke: hullBorder,
      lineWidth: 1.6,
      shadowOffsetOverride: { dx: sdx, dy: sdy, alpha: st.shadowAlpha },
    })

    // 3. Inner deck: cutaway schematic interior or exterior roof deck
    const inset = 4
    if (cutaway) {
      paintPierCutaway(g, -halfW + inset, yBack + inset, pier.length - inset * 2, pier.depth - inset * 2 - 5, z, st, false)
    } else {
      g.fillStyle = roofColor
      g.beginPath()
      g.roundRect(-halfW + inset, yBack + inset, pier.length - inset * 2, pier.depth - inset * 2 - 5, 4)
      g.fill()
    }

    // Subtle sunlit roof sheen strip opposite the shadow side in bright daylight / golden hour
    if (!tac && d > 0.25 && z >= 0.16) {
      const sheenCol = df > 0.15 ? mixHex('#fff8e6', '#ffcb88', df * 0.65) : '#f4f8fc'
      fillRect(g, -halfW + 6, yBack + 6, pier.length - 12, 3, hexRgba(sheenCol, 0.22 * d + 0.16 * df))
    }

    // 4. Terminal identity accent stripe along airside cornice
    fillRect(g, -halfW + 2, yFront - 3, pier.length - 4, 2.2, pier.accent)

    // 4b. Finished landside rear cornice & glazing fascia (aligns visually with
    // T5A West, East CTA, and T4 South landside headhouses — zero raw cut edges).
    const rearGlassH = 3.2
    const rearTrimColor = tac
      ? '#3d5466'
      : mixHex(mixHex('#7a8996', '#2a3d4c', nf), '#8d7666', df * 0.28)
    fillRect(g, -halfW + 2, yBack + 0.8, pier.length - 4, 1.8, rearTrimColor)
    if (z >= 0.16) {
      const rearFrameCol = mixHex('#1e2a33', '#0e1720', nf)
      fillRect(g, -halfW + 6, yBack + 2.6, pier.length - 12, rearGlassH, rearFrameCol)
      if (z >= 0.22) {
        const paneStep = 14
        for (let x = -halfW + 9; x < halfW - 14; x += paneStep) {
          fillRect(g, x, yBack + 3.1, paneStep - 3, rearGlassH - 1.1, glassColor)
        }
      }
      // End-wall glazed caps so T5A/T5C west ends & T2/T2B east ends read finished
      for (const endX of [-halfW + 2, halfW - 5.2]) {
        fillRect(g, endX, yBack + 6, 3.2, pier.depth - 12, rearFrameCol)
        fillRect(g, endX + 0.7, yBack + 9, 1.8, pier.depth - 18, glassColor)
        fillRect(g, endX < 0 ? -halfW + 0.8 : halfW - 2.2, yBack + 4, 1.4, pier.depth - 8, pier.accent)
      }
      // T4 South landside headhouse apron alignment bay strip (strictly within roof footprint).
      // Terminal 4 rotates 180deg so world dx = -20 (T4-HEADHOUSE x=-50 vs pier cx=-30) is local x=+20.
      if (pier.key === 'Terminal 4') {
        const bayW = Math.min(pier.length - 80, 760)
        const bayX = 20 - bayW * 0.5
        fillRect(g, bayX, yBack + 0.5, bayW, 2.2, pier.accent)
        if (!tac && nf >= 0.22 && z >= 0.28) {
          const glowCol = hexRgba('#ffdc88', Math.min(0.24, 0.2 * nf))
          for (let x = bayX + 44; x < bayX + bayW - 36; x += 96) {
            dot(g, x, yBack + 1.1, 1.1, hexRgba('#ffe6b8', Math.min(1, nf * 1.05)))
            fillRect(g, x - 8, yBack - 1.2, 16, 2.4, glowCol)
          }
        }
      }
    }

    // 5. Airside glazed departure lounge curtain wall (faces the stands)
    fillRect(g, -halfW + 3, yFront - 8.5, pier.length - 6, 4.8, mixHex('#1e2a33', '#0e1720', nf))
    if (z >= 0.18) {
      const paneStep = 10
      const glowWindow = !tac && nf > 0.25
      for (let x = -halfW + 6; x < halfW - 10; x += paneStep) {
        if (glowWindow && z >= 0.28) {
          fillRect(g, x - 0.8, yFront - 8.6, paneStep - 0.6, 4.8, hexRgba('#ffcf78', 0.18 * nf))
        }
        fillRect(g, x, yFront - 7.8, paneStep - 2.2, 3.2, glassColor)
      }
    }

    // 6-7. Exterior skylight spine, roof ribs & HVAC units (hidden in cutaway mode)
    if (!cutaway && z >= 0.16) {
      const skyY = yBack + pier.depth * 0.42
      const skyH = Math.max(8, pier.depth * 0.2)
      fillRect(g, -halfW + 14, skyY - skyH * 0.5, pier.length - 28, skyH, skylightFrame)
      fillRect(g, -halfW + 16, skyY - skyH * 0.3, pier.length - 32, skyH * 0.6, skylightGlass)

      // Structural roof bay ribs
      for (let x = -halfW + pier.bayPitch; x < halfW - 12; x += pier.bayPitch) {
        fillRect(g, x, yBack + inset, 1.8, pier.depth - inset * 2 - 5, ribColor)
      }
    }

    if (!cutaway && z >= 0.38) {
      const unitStep = 110
      const hvacBody = tac ? '#4f6370' : mixHex(mixHex('#8e9aa3', '#2b3c47', nf), '#5d5b60', df * 0.2)
      const [hdx, hdy] = localShadow(st.shadowDx * 0.35, st.shadowDy * 0.35, pier.heading)
      for (let x = -halfW + 55; x < halfW - 55; x += unitStep) {
        const uy = yBack + 10
        if (shadowColor) {
          fillRect(g, x - 12 + hdx, uy + hdy, 22, 11, hexRgba('#091118', st.shadowAlpha * 0.85))
        }
        if (!drawSvgAsset(g, 'buildings/cooling-tower-pair', x - 1, uy + 5.5, 22, 11, { zoom: z, alpha: roofSvgAlpha(st) })) {
          fillRect(g, x - 12, uy, 22, 11, hvacBody)
          if (z >= 0.65) {
            for (const q of [-5, 5]) {
              dot(g, x + q, uy + 5.5, 3.2, '#1d2a32')
              ring(g, x + q, uy + 5.5, 2.7, '#6f8591', 0.6)
            }
          }
        }
      }
    }

    // 8. Smoothly scaling dusk/night warm concourse canopy downlight pools onto head-of-stand apron
    if (!tac && nf >= 0.22 && z >= 0.28 && typeof g.createRadialGradient === 'function') {
      const poolAlpha = Math.min(0.28, 0.24 * nf)
      for (let x = -halfW + 40; x < halfW - 30; x += 84) {
        const pool = g.createRadialGradient(x, yFront + 4, 0, x, yFront + 4, 34)
        if (pool && typeof pool.addColorStop === 'function') {
          pool.addColorStop(0, hexRgba('#ffdc88', poolAlpha))
          pool.addColorStop(1, 'rgba(255, 220, 136, 0)')
          g.fillStyle = pool
          g.fillRect(x - 34, yFront - 30, 68, 68)
        }
        dot(g, x, yFront - 1, 1.15, hexRgba('#ffe6b8', Math.min(1, nf * 1.1)))
      }
    }

    g.restore()
  }
  }

  // Render major airside support buildings (APOC, hangars, cargo, etc.)
  const supHull = tac
    ? '#263646'
    : mixHex(mixHex('#9ba8b4', '#16232e', nf), '#56555c', df * 0.2)
  const supBay = tac
    ? '#1b2936'
    : mixHex(mixHex('#72808c', '#0e1720', nf), '#3d3e45', df * 0.2)
  for (const b of mod.airside.supportBuildings) {
    const p = project(c, b)
    const margin = (b.width * 0.6 + 60) * z + 30
    if (p.x < -margin || p.x > c.w + margin || p.y < -margin || p.y > c.h + margin) continue

    const x0 = b.x - b.width * 0.5
    const y0 = -b.y - b.depth * 0.5

    // Building parapet hull + contact AO + solar shadow + inner recessed corrugated/cargo membrane
    const supSh = worldShadowVector(st, 1.25, 20)
    const supParapet = tac ? '#3b4e5e' : mixHex(ADLER_ROOF_ACCENTS.parapetNight, ADLER_ROOF_ACCENTS.parapetDay, d)
    paintBuildingDepth(g, x0, y0, b.width, b.depth, 5, st, {
      fill: supParapet,
      stroke: b.accent + 'aa',
      lineWidth: 1.4,
      shadowOffsetOverride: supSh,
    })
    fillRect(g, x0 + 5, y0 + 5, b.width - 10, b.depth - 10, supHull)
    if (b.kind === 'CARGO') {
      if (!(z >= 0.16 && drawSvgAsset(g, 'buildings/cargo-shed-roof', x0 + b.width * 0.5, y0 + b.depth * 0.5, Math.max(20, b.width - 14), Math.max(20, b.depth - 14), { zoom: z, alpha: roofSvgAlpha(st) }))) {
        paintCorrugatedDeck(g, x0 + 5, y0 + 5, b.width - 10, b.depth - 10, z, st, { step: 14, horizontal: b.depth > b.width })
      }
    } else {
      paintCorrugatedDeck(g, x0 + 5, y0 + 5, b.width - 10, b.depth - 10, z, st, { step: 16 })
    }

    // Roof bay architecture + HVAC units + solar rows
    if (z >= 0.16) {
      const bays = b.kind === 'CARGO' ? 6 : b.kind === 'HANGAR' ? 4 : 3
      for (let i = 1; i < bays; i++) {
        const bx = x0 + (b.width * i) / bays
        fillRect(g, bx, y0 + 5, 1.8, b.depth - 10, supBay)
      }
      // Accent fascia strip
      fillRect(g, x0 + 4, y0 + 4, b.width - 8, 3, b.accent)
      if (z >= 0.24) {
        const hvacCol = tac ? '#425464' : mixHex(ADLER_ROOF_ACCENTS.hvacNight, ADLER_ROOF_ACCENTS.hvacDay, d)
        const solarCol = tac ? '#172a3d' : mixHex(ADLER_ROOF_ACCENTS.solarNight, ADLER_ROOF_ACCENTS.solarCellDay, d)
        for (let i = 0; i < bays; i++) {
          const cx = x0 + ((i + 0.5) * b.width) / bays
          const cy = y0 + b.depth * 0.28
          fillRect(g, cx - 12, cy - 8, 24, 16, hvacCol)
          dot(g, cx - 5, cy, 3.2, '#1d2732')
          dot(g, cx + 5, cy, 3.2, '#1d2732')
          if (b.depth > 120) {
            fillRect(g, cx - 16, y0 + b.depth * 0.62, 32, 22, solarCol)
          }
        }
      }
      // Cargo loading dock aprons & roll-up bays along airside west wall
      if (b.kind === 'CARGO') {
        for (let i = 0; i < bays; i++) {
          const by = y0 + ((i + 0.5) * b.depth) / bays
          fillRect(g, x0 - 12, by - 16, 12, 32, mixHex(supBay, '#4b5563', 0.45))
          fillRect(g, x0 + 1, by - 12, 4, 24, !tac && nf >= 0.25 ? '#f5c26b' : '#1f2937')
        }
      }
      // Subtle night bay doorway illumination
      if (!tac && nf >= 0.3 && z >= 0.24) {
        const doorGlow = hexRgba('#ffda88', Math.min(0.32, 0.28 * nf))
        for (let i = 0; i < bays; i++) {
          const bx = x0 + ((i + 0.5) * b.width) / bays
          fillRect(g, bx - 6, y0 + b.depth - 2.4, 12, 2.2, doorGlow)
        }
      }
    }
  }

  g.restore()
}

/**
 * Renders crisp, centered rooftop terminal nameplates directly onto each
 * terminal concourse roof (zero overlap with stand ID plaques).
 */
export function paintTerminalLabels(
  g: Context,
  c: Camera,
  idx: SurfaceIndex,
  prefs: Preferences,
  airportId?: string,
  solar?: SolarState
) {
  const z = c.scale
  if (z < 0.45) return
  const st = solar ?? getSolarState(6 * 3600, prefs.theme)
  const mod = getAirport(airportId)
  const piers = derivePiers(idx, mod.visuals.pierStyles, mod.airside.exclusionZones)
  const badgeBg = hexRgba(mixHex('#122230', '#0b1621', st.nightFactor), 0.9)
  const placed: { x: number; y: number; w: number; h: number }[] = []
  const collides = (x: number, y: number, w: number, h: number) =>
    placed.some(b => x < b.x + b.w + 6 && x + w + 6 > b.x && y < b.y + b.h + 4 && y + h + 4 > b.y)

  g.save()
  if ((airportId ?? '').toUpperCase() === 'ADLER') {
    const adlerSpecs = [
      { key: 'Pier A · Northlight', box: ADLER_GRID.pierA },
      { key: 'Pier B · Lantern', box: ADLER_GRID.pierB },
      { key: 'Pier C · Breakwater', box: ADLER_GRID.pierC },
    ]
    for (const spec of adlerSpecs) {
      const style = mod.visuals.pierStyles[spec.key] ?? { ...DEFAULT_STYLE, label: spec.key.toUpperCase() }
      const p = project(c, adlerToWorld((spec.box.minX + spec.box.maxX) * 0.5, (spec.box.minY + spec.box.maxY) * 0.5))
      if (p.x < -120 || p.x > c.w + 120 || p.y < -60 || p.y > c.h + 60) continue
      const font = Math.min(13, Math.max(9.5, z * 28))
      const w = style.label.length * font * 0.64 + 16
      const h = font * 1.65
      const bx = p.x - w * 0.5
      const by = p.y - h * 0.5
      if (collides(bx, by, w, h)) continue
      placed.push({ x: bx, y: by, w, h })
      g.fillStyle = badgeBg
      g.strokeStyle = style.accent + 'cc'
      g.lineWidth = 1
      g.beginPath()
      g.roundRect(bx, by, w, h, 4)
      g.fill()
      g.stroke()
      text(g, style.label, p.x, p.y + 0.5, '#e6f0f8', font, 'center', 800)
      if (z >= 0.65 && prefs.taxi) {
        text(g, style.subtitle, p.x, p.y + h * 0.5 + 8, style.accent, 8.5, 'center', 700)
      }
    }
    // Reserve HLI00–HLI05 helipad circles (drawn directly by stands.ts paintHelipad) so "CHARTER & HELI" never covers them.
    const padR = Math.max(7, 28 * z)
    for (let i = 0; i < 6; i++) {
      const padP = project(c, adlerToWorld(1320, 2480 + i * 110))
      if (padP.x >= -60 && padP.x <= c.w + 60 && padP.y >= -60 && padP.y <= c.h + 60) {
        placed.push({ x: padP.x - padR - 4, y: padP.y - padR - 4, w: (padR + 4) * 2, h: (padR + 4) * 2 })
      }
    }
    const fboBox = ADLER_GRID.westRemote
    const fboP = project(c, adlerToWorld((fboBox.minX + fboBox.maxX) * 0.5, fboBox.minY + 42))
    if (fboP.x >= -140 && fboP.x <= c.w + 140 && fboP.y >= -60 && fboP.y <= c.h + 60) {
      const fboLabel = 'CHARTER & HELI'
      const fboFont = Math.min(12, Math.max(9, z * 24))
      const fboW = fboLabel.length * fboFont * 0.64 + 16
      const fboH = fboFont * 1.65
      const bx = fboP.x - fboW * 0.5
      const by = fboP.y - fboH * 0.5
      if (!collides(bx, by, fboW, fboH)) {
        placed.push({ x: bx, y: by, w: fboW, h: fboH })
        g.fillStyle = badgeBg
        g.strokeStyle = '#f59e0bcc'
        g.lineWidth = 1.2
        g.beginPath()
        g.roundRect(bx, by, fboW, fboH, 4)
        g.fill()
        g.stroke()
        text(g, fboLabel, fboP.x, fboP.y + 0.5, '#fef3c7', fboFont, 'center', 800)
      }
    }
  } else for (const pier of piers) {
    if (!pierVisible(c, pier)) continue
    // Project point centered on the terminal building roof (local y = -(yFront + depth * 0.5))
    const roofDist = pier.yFront + pier.depth * 0.5
    const wx = pier.cx + Math.sin(pier.heading) * roofDist
    const wy = pier.cy + Math.cos(pier.heading) * roofDist
    const p = project(c, { x: wx, y: wy })

    const font = Math.min(13, Math.max(9.5, z * 28))
    const w = pier.label.length * font * 0.64 + 16
    const h = font * 1.65

    g.fillStyle = badgeBg
    g.strokeStyle = pier.accent + 'cc'
    g.lineWidth = 1
    g.beginPath()
    g.roundRect(p.x - w * 0.5, p.y - h * 0.5, w, h, 4)
    g.fill()
    g.stroke()

    text(g, pier.label, p.x, p.y + 0.5, '#e6f0f8', font, 'center', 800)

    if (z >= 0.58 && prefs.taxi) {
      text(g, pier.subtitle, p.x, p.y + h * 0.5 + 8, pier.accent, 8.5, 'center', 700)
    }
  }

  // Labels for airside support buildings (high-zoom only + collision-checked to avoid ghost overlaps)
  if (z >= 0.45) {
    for (const b of mod.airside.supportBuildings) {
      const p = project(c, b)
      if (p.x < -80 || p.x > c.w + 80 || p.y < -50 || p.y > c.h + 50) continue
      const font = Math.min(11, Math.max(8.5, z * 22))
      const bw = b.label.length * font * 0.62 + 8
      const bh = font + (z >= 0.65 ? 10 : 4)
      if (collides(p.x - bw * 0.5, p.y - bh * 0.5, bw, bh)) continue
      placed.push({ x: p.x - bw * 0.5, y: p.y - bh * 0.5, w: bw, h: bh })
      const labelInk = st.tacticalDark ? '#dbe8f4' : mixHex('#18242e', '#dbe8f4', st.nightFactor)
      text(g, b.label, p.x, p.y - 1, labelInk, font, 'center', 800)
      if (z >= 0.65) {
        text(g, b.subtitle, p.x, p.y + font + 1, b.accent, 8, 'center', 700)
      }
    }
  }
  g.restore()
}
