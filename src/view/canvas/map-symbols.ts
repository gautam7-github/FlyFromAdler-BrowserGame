import type { Wake } from '../../model/types'
import { dot, line, ring, type Context } from './map'

export type ServiceIconKind = 'TUG' | 'FUEL' | 'BAGGAGE' | 'ARFF' | 'OPS'
export type RunwayModeSymbol = 'ARR' | 'DEP' | 'MIX' | 'CLOSED'
export type StandSymbolState = 'OPEN' | 'IN' | 'TURN' | 'READY'

/**
 * Pure read-only Canvas 2D icon-first symbology for Alder Estuary.
 * Every state and vehicle class is encoded by BOTH geometric shape AND colour
 * with a contrasting halo so symbols remain unambiguous at night or in monochrome.
 */

export function drawClosureSymbol(g: Context, x: number, y: number, r: number, isNight = true) {
  g.save()
  g.translate(x, y)
  // Bold octagon silhouette (distinct from circles/diamonds/triangles)
  const k = r * 0.42
  g.beginPath()
  g.moveTo(-k, -r)
  g.lineTo(k, -r)
  g.lineTo(r, -k)
  g.lineTo(r, k)
  g.lineTo(k, r)
  g.lineTo(-k, r)
  g.lineTo(-r, k)
  g.lineTo(-r, -k)
  g.closePath()
  g.fillStyle = isNight ? '#3d1016f2' : '#991b1bf0'
  g.fill()
  g.strokeStyle = isNight ? '#fca5a5' : '#fff5f5'
  g.lineWidth = Math.max(1.2, r * 0.2)
  g.stroke()
  // Crisp inner diagonal cross (X)
  const d = r * 0.46
  line(g, -d, -d, d, d, '#ffffff', Math.max(1.4, r * 0.24))
  line(g, -d, d, d, -d, '#ffffff', Math.max(1.4, r * 0.24))
  g.restore()
}

export function drawAlertTriangle(g: Context, x: number, y: number, r: number, isNight = true) {
  g.save()
  g.translate(x, y)
  g.beginPath()
  g.moveTo(0, -r)
  g.lineTo(r * 0.96, r * 0.78)
  g.lineTo(-r * 0.96, r * 0.78)
  g.closePath()
  g.fillStyle = isNight ? '#450a0af5' : '#dc2626f5'
  g.fill()
  g.strokeStyle = isNight ? '#fecaca' : '#ffffff'
  g.lineWidth = Math.max(1.2, r * 0.18)
  g.stroke()
  // Inner exclamation stem + dot
  line(g, 0, -r * 0.42, 0, r * 0.2, '#ffffff', Math.max(1.4, r * 0.22))
  dot(g, 0, r * 0.48, Math.max(0.9, r * 0.13), '#ffffff')
  g.restore()
}

export function drawStandStatusGlyph(
  g: Context,
  x: number,
  y: number,
  r: number,
  state: StandSymbolState,
  color: string,
  isNight = true,
) {
  const halo = isNight ? '#071119e8' : '#0f172ad8'
  g.save()
  g.translate(x, y)
  if (state === 'OPEN') {
    // Empty stand: hollow circle
    ring(g, 0, 0, r + 0.8, halo, Math.max(1.8, r * 0.55))
    ring(g, 0, 0, r, color, Math.max(1.1, r * 0.34))
  } else if (state === 'IN') {
    // Inbound reserved: hollow diamond
    g.beginPath()
    g.moveTo(0, -r * 1.15)
    g.lineTo(r * 1.15, 0)
    g.lineTo(0, r * 1.15)
    g.lineTo(-r * 1.15, 0)
    g.closePath()
    g.fillStyle = halo
    g.fill()
    g.strokeStyle = color
    g.lineWidth = Math.max(1.2, r * 0.38)
    g.stroke()
  } else if (state === 'READY') {
    // Occupied & ready for pushback: solid upward triangle
    g.beginPath()
    g.moveTo(0, -r * 1.2)
    g.lineTo(r * 1.15, r * 0.9)
    g.lineTo(-r * 1.15, r * 0.9)
    g.closePath()
    g.fillStyle = color
    g.fill()
    g.strokeStyle = halo
    g.lineWidth = Math.max(1, r * 0.3)
    g.stroke()
  } else {
    // Occupied / servicing (TURN): solid filled circle with bright outer ring
    dot(g, 0, 0, r + 1.0, halo)
    dot(g, 0, 0, r, color)
    dot(g, 0, 0, Math.max(0.7, r * 0.36), isNight ? '#0a1924' : '#ffffff')
  }
  g.restore()
}

export function drawServiceIcon(
  g: Context,
  x: number,
  y: number,
  r: number,
  kind: ServiceIconKind,
  progress?: number,
  isNight = true,
) {
  const palette: Record<ServiceIconKind, { bg: string; stroke: string; ink: string }> = {
    TUG: { bg: '#2c2208f0', stroke: '#f59e0b', ink: '#fde68a' },
    FUEL: { bg: '#301d07f0', stroke: '#fb923c', ink: '#ffedd5' },
    BAGGAGE: { bg: '#0d2638f0', stroke: '#38bdf8', ink: '#e0f2fe' },
    ARFF: { bg: '#3b0e13f5', stroke: '#ef4444', ink: '#ffffff' },
    OPS: { bg: '#1e293bf0', stroke: '#facc15', ink: '#fef08a' },
  }
  const col = palette[kind]
  g.save()
  g.translate(x, y)

  // Distinct outer badge backing
  g.fillStyle = col.bg
  g.strokeStyle = isNight ? col.ink : col.stroke
  g.lineWidth = 1.05
  if (kind === 'ARFF') {
    // Shield / square badge for rescue
    g.beginPath()
    g.roundRect(-r, -r, r * 2, r * 2, r * 0.35)
    g.fill()
    g.stroke()
  } else if (kind === 'OPS') {
    // Diamond badge for ops inspection
    g.beginPath()
    g.moveTo(0, -r * 1.1)
    g.lineTo(r * 1.1, 0)
    g.lineTo(0, r * 1.1)
    g.lineTo(-r * 1.1, 0)
    g.closePath()
    g.fill()
    g.stroke()
  } else {
    g.beginPath()
    g.arc(0, 0, r, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  }

  // Optional radial progress ring around active servicing badge
  if (typeof progress === 'number' && progress > 0 && progress < 1) {
    g.beginPath()
    g.arc(0, 0, r + 1.8, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * progress)
    g.strokeStyle = col.stroke
    g.lineWidth = 1.6
    g.stroke()
  }

  // Distinct inner shape glyph
  g.fillStyle = col.ink
  g.strokeStyle = col.ink
  if (kind === 'TUG') {
    // Tow-bar double bracket + nose pin
    line(g, -r * 0.45, -r * 0.25, r * 0.45, -r * 0.25, col.ink, 1.3)
    line(g, -r * 0.45, r * 0.25, r * 0.45, r * 0.25, col.ink, 1.3)
    line(g, 0, -r * 0.25, 0, r * 0.48, col.ink, 1.3)
  } else if (kind === 'FUEL') {
    // Fuel droplet silhouette
    g.beginPath()
    g.moveTo(0, -r * 0.56)
    g.quadraticCurveTo(r * 0.5, r * 0.06, 0, r * 0.52)
    g.quadraticCurveTo(-r * 0.5, r * 0.06, 0, -r * 0.56)
    g.fill()
  } else if (kind === 'BAGGAGE') {
    // Suitcase / cargo crate with handle
    g.fillRect(-r * 0.46, -r * 0.18, r * 0.92, r * 0.62)
    g.lineWidth = 1.1
    g.strokeRect(-r * 0.22, -r * 0.46, r * 0.44, r * 0.28)
  } else if (kind === 'ARFF') {
    // Bold Maltese / medical-rescue cross
    const a = r * 0.58
    const t = Math.max(1.4, r * 0.34)
    g.fillRect(-t / 2, -a, t, a * 2)
    g.fillRect(-a, -t / 2, a * 2, t)
  } else {
    // Upward chevron for follow-me / ops
    line(g, -r * 0.38, r * 0.18, 0, -r * 0.32, col.ink, 1.4)
    line(g, 0, -r * 0.32, r * 0.38, r * 0.18, col.ink, 1.4)
  }
  g.restore()
}

export function drawRunwayModeSymbol(
  g: Context,
  x: number,
  y: number,
  r: number,
  mode: RunwayModeSymbol,
  color: string,
) {
  g.save()
  g.translate(x, y)
  if (mode === 'CLOSED') {
    drawClosureSymbol(g, 0, 0, r * 1.05, true)
    g.restore()
    return
  }
  g.strokeStyle = color
  g.fillStyle = color
  g.lineWidth = 1.4
  if (mode === 'ARR') {
    // Downward landing arrow
    line(g, 0, -r * 0.85, 0, r * 0.6, color, 1.5)
    g.beginPath()
    g.moveTo(-r * 0.55, r * 0.12)
    g.lineTo(0, r * 0.85)
    g.lineTo(r * 0.55, r * 0.12)
    g.closePath()
    g.fill()
  } else if (mode === 'DEP') {
    // Upward departure arrow
    line(g, 0, r * 0.85, 0, -r * 0.6, color, 1.5)
    g.beginPath()
    g.moveTo(-r * 0.55, -r * 0.12)
    g.lineTo(0, -r * 0.85)
    g.lineTo(r * 0.55, -r * 0.12)
    g.closePath()
    g.fill()
  } else {
    // MIX: twin vertical chevrons
    line(g, -r * 0.36, -r * 0.72, -r * 0.36, r * 0.72, color, 1.3)
    line(g, -r * 0.7, r * 0.3, -r * 0.36, r * 0.72, color, 1.3)
    line(g, r * 0.36, r * 0.72, r * 0.36, -r * 0.72, color, 1.3)
    line(g, r * 0.02, -r * 0.3, r * 0.36, -r * 0.72, color, 1.3)
  }
  g.restore()
}

/** Distinct exaggerated top-down vehicle silhouettes readable at mid/far zoom & night. */
export function drawVehicleSilhouette(
  g: Context,
  kind: ServiceIconKind,
  time: number,
  active: boolean,
  isNight: boolean,
) {
  const outline = isNight ? '#f8fafce6' : '#0f172ae6'
  g.save()
  if (kind === 'TUG') {
    // Wide stubby pentagon pushback wedge with nose tow-bar prong
    g.beginPath()
    g.moveTo(0, -5.8)
    g.lineTo(3.5, -2.5)
    g.lineTo(3.5, 4.4)
    g.lineTo(-3.5, 4.4)
    g.lineTo(-3.5, -2.5)
    g.closePath()
    g.fillStyle = active ? '#fbbf24' : '#f59e0b'
    g.fill()
    g.strokeStyle = outline
    g.lineWidth = 1.0
    g.stroke()
    line(g, 0, -5.6, 0, -8.2, '#fef08a', 1.5)
  } else if (kind === 'FUEL') {
    // Elongated rounded tanker capsule with orange hazard band
    g.beginPath()
    g.roundRect(-3.1, -6.4, 6.2, 12.8, 3.1)
    g.fillStyle = '#e2e8f0'
    g.fill()
    g.strokeStyle = outline
    g.lineWidth = 1.0
    g.stroke()
    g.fillStyle = active ? '#fb923c' : '#ea580c'
    g.fillRect(-2.6, -2.2, 5.2, 5.2)
    dot(g, 0, 0.4, 1.15, '#fff7ed')
  } else if (kind === 'BAGGAGE') {
    // Compact tractor square + two hitched tiny trailing dollies
    g.fillStyle = '#38bdf8'
    g.strokeStyle = outline
    g.lineWidth = 0.9
    g.fillRect(-2.3, -4.4, 4.6, 3.8)
    g.strokeRect(-2.3, -4.4, 4.6, 3.8)
    for (const dy of [0.8, 4.4]) {
      line(g, 0, dy - 1.4, 0, dy, '#cbd5e1', 0.9)
      g.fillStyle = active ? '#7dd3fc' : '#94a3b8'
      g.fillRect(-1.9, dy, 3.8, 2.6)
      g.strokeRect(-1.9, dy, 3.8, 2.6)
    }
  } else if (kind === 'ARFF') {
    // Broad armored rescue tender with bold white cross & flashing roof beacon
    const flash = Math.floor(time * 4) % 2 === 0
    g.beginPath()
    g.moveTo(0, -6.6)
    g.lineTo(4.0, -3.5)
    g.lineTo(4.0, 5.8)
    g.lineTo(-4.0, 5.8)
    g.lineTo(-4.0, -3.5)
    g.closePath()
    g.fillStyle = '#dc2626'
    g.fill()
    g.strokeStyle = outline
    g.lineWidth = 1.1
    g.stroke()
    // High-contrast roof rescue cross
    g.fillStyle = '#ffffff'
    g.fillRect(-0.85, -2.6, 1.7, 5.2)
    g.fillRect(-2.6, -0.85, 5.2, 1.7)
    dot(g, 0, -4.6, 1.25, flash ? '#fde047' : '#ffffff')
  } else {
    // OPS / Follow-me diamond-chevron coupe
    g.beginPath()
    g.moveTo(0, -4.8)
    g.lineTo(2.7, -1.2)
    g.lineTo(2.4, 4.2)
    g.lineTo(-2.4, 4.2)
    g.lineTo(-2.7, -1.2)
    g.closePath()
    g.fillStyle = '#facc15'
    g.fill()
    g.strokeStyle = outline
    g.lineWidth = 0.9
    g.stroke()
    line(g, -2.0, -0.8, 2.0, -0.8, '#0f172a', 1.3)
  }
  g.restore()
}

/** Distinct aircraft category silhouettes for mid/far zoom (never generic triangles). */
export function drawAircraftCategoryIcon(
  g: Context,
  x: number,
  y: number,
  heading: number,
  size: number,
  wake: Wake,
  type: string,
  color: string,
  isNight: boolean,
) {
  const s = Math.max(10, size) / 24
  const isHeli = type === 'H135' || type === 'AW139' || type === 'S92'
  const isProp = type === 'C172' || type === 'AT76' || type === 'DH8D'
  const isQuad = type === 'A388' || type === 'B748' || type === 'B744' || type === 'A346'
  const isWide = wake === 'H' || wake === 'J'
  g.save()
  g.translate(x, y)
  g.rotate(heading)
  g.scale(s, s)
  g.lineJoin = 'round'
  g.strokeStyle = isNight ? '#061018ee' : '#0f172acc'
  g.lineWidth = 1.6 / Math.max(0.6, s)
  g.fillStyle = color

  if (isHeli) {
    // Distinct X-rotor helicopter silhouette for icon-first radar & overview map.
    g.beginPath()
    g.ellipse(0, -1.5, 3.2, 5.2, 0, 0, Math.PI * 2)
    g.moveTo(0, 3.5)
    g.lineTo(0, 11.5)
    g.moveTo(-3.2, 10.5)
    g.lineTo(3.2, 10.5)
    g.fill()
    g.stroke()
    g.strokeStyle = color
    g.lineWidth = 2.0 / Math.max(0.6, s)
    g.beginPath()
    g.moveTo(-9, -9.5)
    g.lineTo(9, 6.5)
    g.moveTo(9, -9.5)
    g.lineTo(-9, 6.5)
    g.stroke()
    g.restore()
    return
  }

  g.beginPath()
  if (isProp) {
    // Straight high-wing light GA / turboprop silhouette
    g.moveTo(0, -11)
    g.lineTo(1.7, -4)
    g.lineTo(12, -3.5)
    g.lineTo(12, 0.2)
    g.lineTo(1.6, 0.4)
    g.lineTo(1.3, 8)
    g.lineTo(4.8, 10)
    g.lineTo(4.8, 11.4)
    g.lineTo(0, 10.3)
    g.lineTo(-4.8, 11.4)
    g.lineTo(-4.8, 10)
    g.lineTo(-1.3, 8)
    g.lineTo(-1.6, 0.4)
    g.lineTo(-12, 0.2)
    g.lineTo(-12, -3.5)
    g.lineTo(-1.7, -4)
    g.closePath()
  } else if (isWide) {
    // Broad widebody / superheavy swept silhouette
    g.moveTo(0, -13)
    g.lineTo(2.4, -7)
    g.lineTo(2.5, -2.5)
    g.lineTo(14.5, 4.2)
    g.lineTo(14.2, 6.2)
    g.lineTo(2.4, 2.2)
    g.lineTo(1.9, 9.2)
    g.lineTo(6.2, 12.2)
    g.lineTo(6.0, 13.8)
    g.lineTo(0, 12.0)
    g.lineTo(-6.0, 13.8)
    g.lineTo(-6.2, 12.2)
    g.lineTo(-1.9, 9.2)
    g.lineTo(-2.4, 2.2)
    g.lineTo(-14.2, 6.2)
    g.lineTo(-14.5, 4.2)
    g.lineTo(-2.5, -2.5)
    g.lineTo(-2.4, -7)
    g.closePath()
  } else {
    // Narrowbody / regional jet silhouette
    g.moveTo(0, -12)
    g.lineTo(1.8, -6)
    g.lineTo(1.8, -2)
    g.lineTo(11.8, 3.6)
    g.lineTo(11.4, 5.2)
    g.lineTo(1.7, 1.5)
    g.lineTo(1.4, 8.6)
    g.lineTo(4.6, 11.2)
    g.lineTo(4.4, 12.6)
    g.lineTo(0, 11.0)
    g.lineTo(-4.4, 12.6)
    g.lineTo(-4.6, 11.2)
    g.lineTo(-1.4, 8.6)
    g.lineTo(-1.7, 1.5)
    g.lineTo(-11.4, 5.2)
    g.lineTo(-11.8, 3.6)
    g.lineTo(-1.8, -2)
    g.lineTo(-1.8, -6)
    g.closePath()
  }
  g.fill()
  g.stroke()

  // Distinct engine/propeller ticks (helps separate C172, twinjet, and 4-engine superheavy)
  if (type === 'C172') {
    line(g, -3.2, -11.4, 3.2, -11.4, '#fef08a', 1.4)
  } else if (isQuad) {
    for (const ex of [-9.0, -5.2, 5.2, 9.0]) dot(g, ex, Math.abs(ex) > 7 ? 1.8 : -0.4, 1.15, isNight ? '#fef08a' : '#0f172a')
  }
  g.restore()
}
