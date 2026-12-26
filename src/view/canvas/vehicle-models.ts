import { dot, line, type Context } from './map'
import { localShadowOffset, type SolarState } from './day-night'

function gseShadow(solar: SolarState | undefined, heading: number, fx: number, fy: number): { dx: number; dy: number; alpha: number } {
  if (!solar) return { dx: fx, dy: fy, alpha: 0.42 }
  const s = localShadowOffset(solar, heading, 0.22, 3.0)
  return { dx: s.dx, dy: s.dy, alpha: Math.min(0.45, s.alpha * 1.1) }
}

/**
 * Shared realism-maxxed top-down CAD ground vehicle model library for Heathrow (EGLL).
 * Strictly read-only canvas drawing helpers shared by airside.ts, stands.ts, and Scope.tsx.
 * Local frame: centered at (0, 0), nose pointing -y, width along x, length along y.
 */

export function paintFuelTanker(
  g: Context,
  w: number,
  l: number,
  now: number,
  activeService: boolean,
  solar?: SolarState,
  heading = 0
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const blink = Math.floor(now * 4) % 2 === 0
  const sh = gseShadow(solar, heading, 0.9, 1.0)

  // Soft cast shadow aligned to world sun vector
  if (sh.alpha > 0.005) {
    g.fillStyle = `rgba(0, 0, 0, ${sh.alpha.toFixed(3)})`
    g.beginPath()
    g.roundRect(-hw + sh.dx, -hl + sh.dy, w, l, Math.min(2, w * 0.35))
    g.fill()
  }

  // Chassis base
  g.fillStyle = '#252f3a'
  g.beginPath()
  g.roundRect(-hw, -hl, w, l, Math.min(2, w * 0.35))
  g.fill()

  // Forward white cab
  const cabLen = l * 0.3
  g.fillStyle = '#e2e8f0'
  g.beginPath()
  g.roundRect(-hw * 0.94, -hl, w * 0.94, cabLen, Math.min(1.6, w * 0.3))
  g.fill()

  // Wrap-around cab windshield
  g.fillStyle = '#1e3a52'
  g.fillRect(-hw * 0.78, -hl + cabLen * 0.14, w * 0.78, Math.max(0.8, cabLen * 0.34))

  // Twin headlights
  g.fillStyle = '#fef08a'
  g.fillRect(-hw * 0.76, -hl - 0.15, Math.max(0.5, w * 0.22), Math.max(0.45, l * 0.05))
  g.fillRect(hw * 0.54, -hl - 0.15, Math.max(0.5, w * 0.22), Math.max(0.45, l * 0.05))

  // Metallic Jet-A1 cylindrical tanker body
  const tankTop = -hl + cabLen + Math.max(0.35, l * 0.04)
  const tankLen = l - cabLen - Math.max(0.7, l * 0.08)
  g.fillStyle = '#d99b38'
  g.strokeStyle = '#925b14'
  g.lineWidth = Math.max(0.35, w * 0.1)
  g.beginPath()
  g.roundRect(-hw * 0.92, tankTop, w * 0.92, tankLen, Math.min(2, w * 0.35))
  g.fill()
  g.stroke()

  // Top metallic specular highlight & red flammable hazard stripe
  g.fillStyle = '#f6d28b88'
  g.fillRect(-hw * 0.28, tankTop + tankLen * 0.08, w * 0.28, tankLen * 0.84)
  g.fillStyle = '#dc2626cc'
  g.fillRect(-hw * 0.9, tankTop + tankLen * 0.72, w * 0.9, Math.max(0.5, tankLen * 0.1))

  // Tank baffle ribs
  g.fillStyle = '#78480f88'
  g.fillRect(-hw * 0.9, tankTop + tankLen * 0.32, w * 0.9, Math.max(0.3, l * 0.035))
  g.fillRect(-hw * 0.9, tankTop + tankLen * 0.6, w * 0.9, Math.max(0.3, l * 0.035))

  // Rear brake lights
  g.fillStyle = '#ef4444'
  g.fillRect(-hw * 0.8, hl - 0.4, Math.max(0.5, w * 0.22), Math.max(0.4, l * 0.045))
  g.fillRect(hw * 0.58, hl - 0.4, Math.max(0.5, w * 0.22), Math.max(0.4, l * 0.045))

  // Rooftop beacon
  if (blink || activeService) {
    dot(g, 0, -hl + cabLen * 0.72, Math.max(0.65, w * 0.2), activeService ? '#4ade80' : '#fde047')
  }
}

export function paintBaggageTrain(
  g: Context,
  w: number,
  l: number,
  now: number,
  activeService: boolean,
  tractorHeading = 0,
  dollyHeadings?: [number, number],
  solar?: SolarState
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const blink = Math.floor(now * 4) % 2 === 0
  const sh = gseShadow(solar, tractorHeading, 0.8, 0.9)

  // Tractor shadow aligned to world sun vector
  if (sh.alpha > 0.005) {
    g.fillStyle = `rgba(0, 0, 0, ${sh.alpha.toFixed(3)})`
    g.beginPath()
    g.roundRect(-hw + sh.dx, -hl + sh.dy, w, l, Math.min(1.5, w * 0.3))
    g.fill()
  }

  // High-vis yellow baggage tractor
  g.fillStyle = '#d9b44a'
  g.strokeStyle = '#6b571d'
  g.lineWidth = Math.max(0.3, w * 0.1)
  g.beginPath()
  g.roundRect(-hw, -hl, w, l, Math.min(1.5, w * 0.3))
  g.fill()
  g.stroke()

  // Recessed cab glass
  g.fillStyle = '#1e293b'
  g.fillRect(-hw * 0.78, -hl + l * 0.22, w * 0.78, Math.max(0.7, l * 0.32))
  g.fillStyle = '#38bdf866'
  g.fillRect(-hw * 0.72, -hl + l * 0.25, w * 0.72, Math.max(0.45, l * 0.16))

  // Twin headlights
  g.fillStyle = '#fef9c3'
  g.fillRect(-hw * 0.72, -hl - 0.12, Math.max(0.45, w * 0.22), Math.max(0.35, l * 0.06))
  g.fillRect(hw * 0.5, -hl - 0.12, Math.max(0.45, w * 0.22), Math.max(0.35, l * 0.06))

  if (blink || activeService) {
    dot(g, 0, -hl + l * 0.68, Math.max(0.55, w * 0.2), activeService ? '#4ade80' : '#fde047')
  }

  // 2 articulated trailing ULD/luggage dollies pivoted at each hitch pin
  const dollyLen = l * 0.76
  const dollyWid = w * 0.9
  const gap = Math.max(1.1, l * 0.26)
  const h1 = dollyHeadings ? dollyHeadings[0] : tractorHeading
  const h2 = dollyHeadings ? dollyHeadings[1] : tractorHeading
  const relAngles = [h1 - tractorHeading, h2 - h1]

  g.save()
  g.translate(0, hl)
  for (let d = 0; d < 2; d++) {
    g.rotate(relAngles[d])
    line(g, 0, 0, 0, gap, '#94a3b8', Math.max(0.45, w * 0.14))

    const dSh = gseShadow(solar, d === 0 ? h1 : h2, 0.6, 0.7)
    if (dSh.alpha > 0.005) {
      g.fillStyle = `rgba(0, 0, 0, ${(dSh.alpha * 0.85).toFixed(3)})`
      g.fillRect(-dollyWid * 0.5 + dSh.dx, gap + dSh.dy, dollyWid, dollyLen)
    }

    g.fillStyle = '#334155'
    g.strokeStyle = '#64748b'
    g.lineWidth = Math.max(0.3, w * 0.09)
    g.fillRect(-dollyWid * 0.5, gap, dollyWid, dollyLen)
    g.strokeRect(-dollyWid * 0.5, gap, dollyWid, dollyLen)

    g.fillStyle = d === 0 ? '#cbd5e1' : '#94a3b8'
    g.fillRect(-dollyWid * 0.38, gap + dollyLen * 0.14, dollyWid * 0.76, dollyLen * 0.72)
    g.fillStyle = '#0284c788'
    g.fillRect(-dollyWid * 0.38, gap + dollyLen * 0.43, dollyWid * 0.76, dollyLen * 0.14)

    g.translate(0, gap + dollyLen)
  }
  g.restore()
}

/** Realistic Goldhofer / Schopf Towbarless Pushback Tractor */
export function paintPushbackTug(g: Context, w: number, l: number, now: number, solar?: SolarState, heading = 0) {
  const hw = w * 0.5
  const hl = l * 0.5
  const blink = Math.floor(now * 3.2) % 2 === 0
  const sh = gseShadow(solar, heading, 0.6, 0.7)

  if (sh.alpha > 0.005) {
    g.fillStyle = `rgba(0, 0, 0, ${sh.alpha.toFixed(3)})`
    g.beginPath()
    g.roundRect(-hw + sh.dx, -hl + sh.dy, w, l, w * 0.22)
    g.fill()
  }

  // Wide low-profile high-vis yellow/amber tractor hull
  g.fillStyle = '#e5a93b'
  g.strokeStyle = '#785012'
  g.lineWidth = Math.max(0.25, w * 0.08)
  g.beginPath()
  g.roundRect(-hw, -hl, w, l, w * 0.22)
  g.fill()
  g.stroke()

  // Recessed U-shaped nose-gear cradle at aft end
  g.fillStyle = '#1e293b'
  g.fillRect(-hw * 0.52, hl * 0.12, w * 0.52, hl * 0.84)

  // Panoramic low-slung forward operator cab
  g.fillStyle = '#0f172a'
  g.beginPath()
  g.roundRect(-hw * 0.82, -hl + l * 0.1, w * 0.82, l * 0.32, w * 0.12)
  g.fill()
  g.fillStyle = '#38bdf855'
  g.fillRect(-hw * 0.74, -hl + l * 0.14, w * 0.74, l * 0.14)

  // Warning chevron bumper
  g.fillStyle = '#1e293b'
  g.fillRect(-hw * 0.88, -hl, w * 0.88, l * 0.07)

  // Headlights & amber strobe
  g.fillStyle = '#fef9c3'
  g.fillRect(-hw * 0.76, -hl - 0.1, w * 0.2, l * 0.06)
  g.fillRect(hw * 0.56, -hl - 0.1, w * 0.2, l * 0.06)
  if (blink) dot(g, 0, -hl + l * 0.48, Math.max(0.5, w * 0.16), '#facc15')
}

/** Realistic Heathrow Yellow/Black Checkerboard Follow-Me Operations SUV */
export function paintFollowMeCar(g: Context, w: number, l: number, now: number, solar?: SolarState, heading = 0) {
  const hw = w * 0.5
  const hl = l * 0.5
  const blink = Math.floor(now * 5) % 2 === 0
  const sh = gseShadow(solar, heading, 0.5, 0.6)

  if (sh.alpha > 0.005) {
    g.fillStyle = `rgba(0, 0, 0, ${sh.alpha.toFixed(3)})`
    g.beginPath()
    g.roundRect(-hw + sh.dx, -hl + sh.dy, w, l, w * 0.28)
    g.fill()
  }

  // High-vis airport operations yellow body
  g.fillStyle = '#facc15'
  g.strokeStyle = '#854d0e'
  g.lineWidth = Math.max(0.25, w * 0.08)
  g.beginPath()
  g.roundRect(-hw, -hl, w, l, w * 0.28)
  g.fill()
  g.stroke()

  // Windshield & rear glass
  g.fillStyle = '#1e293b'
  g.fillRect(-hw * 0.78, -hl + l * 0.2, w * 0.78, l * 0.2)
  g.fillRect(-hw * 0.72, hl - l * 0.24, w * 0.72, l * 0.14)

  // Black checkerboard roof accents
  g.fillStyle = '#0f172a'
  g.fillRect(-hw * 0.6, -hl + l * 0.44, w * 0.3, l * 0.14)
  g.fillRect(0, -hl + l * 0.58, w * 0.3, l * 0.14)

  // Roof LED FOLLOW-ME lightbar
  g.fillStyle = blink ? '#ffedd5' : '#f59e0b'
  g.fillRect(-hw * 0.68, -hl + l * 0.46, w * 0.68, l * 0.1)

  // Headlights
  g.fillStyle = '#ffffff'
  g.fillRect(-hw * 0.72, -hl - 0.1, w * 0.22, l * 0.06)
  g.fillRect(hw * 0.5, -hl - 0.1, w * 0.22, l * 0.06)
}

/** Realistic Heathrow HFRS Rosenbauer Panther 8x8 ARFF Crash Tender */
export function paintArffTender(g: Context, w: number, l: number, now: number, solar?: SolarState, heading = 0) {
  const hw = w * 0.5
  const hl = l * 0.5
  const phase = Math.floor(now * 6) % 2 === 0
  const sh = gseShadow(solar, heading, 1.0, 1.1)

  if (sh.alpha > 0.005) {
    g.fillStyle = `rgba(0, 0, 0, ${sh.alpha.toFixed(3)})`
    g.beginPath()
    g.roundRect(-hw + sh.dx, -hl + sh.dy, w, l, Math.min(2.2, w * 0.3))
    g.fill()
  }

  // High-vis red fire tender hull
  g.fillStyle = '#dc2626'
  g.strokeStyle = '#7f1d1d'
  g.lineWidth = Math.max(0.4, w * 0.1)
  g.beginPath()
  g.roundRect(-hw, -hl, w, l, Math.min(2.2, w * 0.3))
  g.fill()
  g.stroke()

  // Panoramic curved Rosenbauer glass cockpit
  g.fillStyle = '#0f172a'
  g.beginPath()
  g.roundRect(-hw * 0.86, -hl + l * 0.06, w * 0.86, l * 0.26, Math.min(1.5, w * 0.25))
  g.fill()

  // High-vis lime-yellow safety side chevrons
  g.fillStyle = '#bef264'
  g.fillRect(-hw * 0.94, -hl + l * 0.38, w * 0.14, l * 0.48)
  g.fillRect(hw * 0.8, -hl + l * 0.38, w * 0.14, l * 0.48)

  // Roof foam/water cannon turret boom
  g.fillStyle = '#e2e8f0'
  g.fillRect(-w * 0.1, -hl + l * 0.22, w * 0.2, l * 0.38)
  dot(g, 0, -hl + l * 0.48, Math.max(0.8, w * 0.22), '#cbd5e1')

  // Alternating Red/Blue emergency LED lightbar
  dot(g, -hw * 0.55, -hl + l * 0.28, Math.max(0.9, w * 0.22), phase ? '#38bdf8' : '#ef4444')
  dot(g, hw * 0.55, -hl + l * 0.28, Math.max(0.9, w * 0.22), phase ? '#ef4444' : '#38bdf8')
}

/** Realistic Scissor-Lift Catering Hi-Loader */
export function paintCateringTruck(g: Context, w: number, l: number) {
  const hw = w * 0.5
  const hl = l * 0.5
  g.fillStyle = 'rgba(0, 0, 0, 0.38)'
  g.fillRect(-hw + 0.5, -hl + 0.6, w, l)
  // White insulated refrigerated box
  g.fillStyle = '#e2e8f0'
  g.strokeStyle = '#64748b'
  g.lineWidth = Math.max(0.25, w * 0.08)
  g.fillRect(-hw, -hl, w, l)
  g.strokeRect(-hw, -hl, w, l)
  // Forward bridge dock platform & cab glass
  g.fillStyle = '#334155'
  g.fillRect(-hw * 0.85, -hl + l * 0.08, w * 0.85, l * 0.16)
  // Brand accent stripe
  g.fillStyle = '#0ea5e9aa'
  g.fillRect(-hw * 0.92, -hl + l * 0.45, w * 0.92, l * 0.1)
}

/** Realistic Baggage Conveyor Belt Loader */
export function paintBeltLoader(g: Context, w: number, l: number) {
  const hw = w * 0.5
  const hl = l * 0.5
  g.fillStyle = 'rgba(0, 0, 0, 0.35)'
  g.fillRect(-hw + 0.4, -hl + 0.5, w, l)
  // Compact chassis
  g.fillStyle = '#cbd5e1'
  g.fillRect(-hw, -hl + l * 0.2, w, l * 0.65)
  // Long dark rubber conveyor boom along centerline
  g.fillStyle = '#1e293b'
  g.strokeStyle = '#f59e0b'
  g.lineWidth = Math.max(0.25, w * 0.09)
  g.fillRect(-hw * 0.45, -hl, w * 0.45, l)
  g.strokeRect(-hw * 0.45, -hl, w * 0.45, l)
}

/** Realistic Self-Propelled Passenger Boarding Airstairs */
export function paintAirstairs(g: Context, w: number, l: number) {
  const hw = w * 0.5
  const hl = l * 0.5
  g.fillStyle = 'rgba(0, 0, 0, 0.36)'
  g.fillRect(-hw + 0.4, -hl + 0.5, w, l)
  g.fillStyle = '#e2e8f0'
  g.strokeStyle = '#475569'
  g.lineWidth = Math.max(0.25, w * 0.08)
  g.fillRect(-hw, -hl, w, l)
  g.strokeRect(-hw, -hl, w, l)
  // Step treads
  g.fillStyle = '#64748b'
  for (let i = 1; i <= 5; i++) {
    g.fillRect(-hw * 0.72, -hl + (l * i) / 6.5, w * 0.72, l * 0.05)
  }
}

/** Realistic Cobus 3000 Wide-Body Apron Shuttle Bus */
export function paintApronBus(g: Context, w: number, l: number, active: boolean) {
  const hw = w * 0.5
  const hl = l * 0.5
  g.fillStyle = 'rgba(0, 0, 0, 0.4)'
  g.beginPath()
  g.roundRect(-hw + 0.5, -hl + 0.6, w, l, w * 0.2)
  g.fill()
  g.fillStyle = active ? '#bae6fd' : '#cbd5e1'
  g.strokeStyle = active ? '#0284c7' : '#475569'
  g.lineWidth = Math.max(0.3, w * 0.08)
  g.beginPath()
  g.roundRect(-hw, -hl, w, l, w * 0.2)
  g.fill()
  g.stroke()
  // Windshield & roof HVAC pods
  g.fillStyle = '#1e293b'
  g.fillRect(-hw * 0.82, -hl + l * 0.06, w * 0.82, l * 0.12)
  g.fillStyle = '#94a3b8'
  g.fillRect(-hw * 0.55, -hl + l * 0.3, w * 0.55, l * 0.2)
  g.fillRect(-hw * 0.55, -hl + l * 0.6, w * 0.55, l * 0.2)
}

/* ============================================================================
 * LANDSIDE CAD VEHICLE MODELS (EGLL roads, drop-offs, car parks, TfL buses)
 * Local frame: centered at (0, 0), nose pointing -y, width along x, length y.
 * Harmonized with SolarState day/night cycle, headlight cones, brake lights,
 * and blinking amber turn indicators.
 * ============================================================================ */

const vClamp = (v: number, lo: number, hi: number): number =>
  Number.isFinite(v) ? Math.max(lo, Math.min(hi, v)) : lo

const vFinite = (v: number, fallback = 0): number => (Number.isFinite(v) ? v : fallback)

function vRoundRect(g: Context, x: number, y: number, w: number, h: number, r: number) {
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return
  if (w <= 0 || h <= 0) return
  const rr = vClamp(r, 0, Math.min(w, h) * 0.5)
  g.beginPath()
  g.roundRect(x, y, w, h, rr)
}

function localShadow(
  solar: SolarState,
  w: number,
  heading?: number
): { dx: number; dy: number; alpha: number } {
  const alpha = vClamp(vFinite(solar.shadowAlpha, 0.22), 0, 0.42)
  const scale = vClamp(w * 0.14, 0.25, 1.35)
  const cap = Math.max(0.6, w * 0.55)
  const sx = vClamp(vFinite(solar.shadowDx, 2.2) * scale, -cap, cap)
  const sy = vClamp(vFinite(solar.shadowDy, 2.2) * scale, -cap, cap)
  if (heading !== undefined && Number.isFinite(heading)) {
    const ch = Math.cos(heading)
    const sh = Math.sin(heading)
    return { dx: sx * ch + sy * sh, dy: -sx * sh + sy * ch, alpha }
  }
  return { dx: sx, dy: sy, alpha }
}

function paintWheelsAndMirrors(g: Context, w: number, l: number, large: boolean) {
  const hw = w * 0.5
  const hl = l * 0.5
  if (w < 2.6 || l < 5) return
  const tireW = Math.max(0.45, w * 0.11)
  const tireL = Math.max(0.95, l * (large ? 0.11 : 0.17))
  const axleOffsets = large ? [-hl * 0.58, hl * 0.54] : [-hl * 0.58, hl * 0.56]
  g.fillStyle = '#0d1117'
  for (const ay of axleOffsets) {
    vRoundRect(g, -hw - tireW * 0.28, ay - tireL * 0.5, tireW, tireL, tireW * 0.35)
    g.fill()
    vRoundRect(g, hw - tireW * 0.72, ay - tireL * 0.5, tireW, tireL, tireW * 0.35)
    g.fill()
  }
  // Wing mirrors
  const mw = Math.max(0.32, w * 0.14)
  const mh = Math.max(0.28, l * (large ? 0.032 : 0.06))
  const my = large ? -hl * 0.84 : -hl * 0.34
  g.fillStyle = '#1f2937'
  vRoundRect(g, -hw - mw * 0.78, my, mw, mh, Math.min(mw, mh) * 0.35)
  g.fill()
  vRoundRect(g, hw - mw * 0.22, my, mw, mh, Math.min(mw, mh) * 0.35)
  g.fill()
}

function paintHeadlightCones(
  g: Context,
  w: number,
  l: number,
  solar: SolarState,
  parked: boolean,
  isHeavy: boolean
) {
  const nf = vClamp(vFinite(solar.nightFactor, 0), 0, 1)
  if (parked || nf <= 0.25) return
  const hw = w * 0.5
  const hl = l * 0.5
  const beamLen = Math.max(isHeavy ? 14 : 9, l * (isHeavy ? 2.1 : 2.9))
  const spread = w * (isHeavy ? 0.95 : 1.15)
  const intensity = vClamp((nf - 0.25) / 0.75, 0, 1) * (isHeavy ? 0.28 : 0.24)
  if (!Number.isFinite(beamLen) || !Number.isFinite(spread) || beamLen <= 1) return

  const grad = g.createLinearGradient(0, -hl, 0, -hl - beamLen)
  grad.addColorStop(0, `rgba(255,248,214,${intensity.toFixed(3)})`)
  grad.addColorStop(0.45, `rgba(255,244,196,${(intensity * 0.42).toFixed(3)})`)
  grad.addColorStop(1, 'rgba(255,244,196,0)')

  g.fillStyle = grad
  for (const side of [-1, 1]) {
    const sx = side * hw * 0.56
    g.beginPath()
    g.moveTo(sx - w * 0.14, -hl)
    g.lineTo(sx + w * 0.14, -hl)
    g.lineTo(sx + side * spread * 0.45 + w * 0.36, -hl - beamLen)
    g.lineTo(sx + side * spread * 0.45 - w * 0.36, -hl - beamLen)
    g.closePath()
    g.fill()
  }
}

function paintVehicleLights(
  g: Context,
  w: number,
  l: number,
  solar: SolarState,
  braking: boolean,
  turnSignal: -1 | 0 | 1,
  time: number,
  parked: boolean,
  includeChmsl: boolean
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const nf = vClamp(vFinite(solar.nightFactor, 0), 0, 1)
  const lw = Math.max(0.45, w * 0.22)
  const lh = Math.max(0.32, Math.min(1.2, l * 0.055))

  // Front headlights
  if (!parked) {
    const headAlpha = vClamp(0.75 + nf * 0.25, 0, 1)
    g.fillStyle = nf > 0.25 ? `rgba(255,250,224,${headAlpha.toFixed(3)})` : 'rgba(241,245,249,0.86)'
    vRoundRect(g, -hw * 0.84, -hl - lh * 0.15, lw, lh, lh * 0.35)
    g.fill()
    vRoundRect(g, hw * 0.84 - lw, -hl - lh * 0.15, lw, lh, lh * 0.35)
    g.fill()
  }

  // Rear taillights & glowing brake lights
  const tailY = hl - lh * 0.85
  if (braking && !parked) {
    // Soft red brake glow halo
    g.fillStyle = `rgba(239,68,68,${(0.34 + nf * 0.26).toFixed(3)})`
    g.beginPath()
    g.arc(-hw * 0.68, hl, Math.max(0.9, w * 0.36), 0, Math.PI * 2)
    g.arc(hw * 0.68, hl, Math.max(0.9, w * 0.36), 0, Math.PI * 2)
    g.fill()
  }
  const tailColor = braking && !parked ? '#ff3b3b' : nf > 0.25 && !parked ? '#ef4444' : '#991b1b'
  g.fillStyle = tailColor
  vRoundRect(g, -hw * 0.86, tailY, lw, lh, lh * 0.3)
  g.fill()
  vRoundRect(g, hw * 0.86 - lw, tailY, lw, lh, lh * 0.3)
  g.fill()

  // High-mounted center brake bar (CHMSL)
  if (includeChmsl && braking && !parked && w >= 2.2) {
    g.fillStyle = '#ff4d4d'
    g.fillRect(-w * 0.22, hl - l * 0.13, w * 0.44, Math.max(0.32, l * 0.025))
  }

  // Blinking amber turn indicators synchronized to 2Hz clock
  if (!parked && turnSignal !== 0 && Math.floor(vFinite(time, 0) * 2) % 2 === 0) {
    const sx = turnSignal < 0 ? -hw * 0.88 : hw * 0.88
    const r = Math.max(0.45, Math.min(1.4, w * 0.17))
    g.fillStyle = 'rgba(251,191,36,0.42)'
    g.beginPath()
    g.arc(sx, -hl + l * 0.05, r * 1.9, 0, Math.PI * 2)
    g.arc(sx, hl - l * 0.05, r * 1.9, 0, Math.PI * 2)
    g.fill()
    dot(g, sx, -hl + l * 0.05, r, '#fbbf24')
    dot(g, sx, hl - l * 0.05, r, '#fbbf24')
  }
}

/** Realistic top-down CAD Passenger Sedan */
export function paintSedanCar(
  g: Context,
  w: number,
  l: number,
  color: string,
  accent: string,
  solar: SolarState,
  braking: boolean,
  turnSignal: -1 | 0 | 1,
  time: number,
  parked = false,
  heading?: number
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const sh = solar ? localShadow(solar, w, heading) : { dx: 0.4, dy: 0.4, alpha: 0.16 }
  const glass = solar.isNight ? '#17283a' : '#243c52'
  const rad = Math.min(w * 0.34, l * 0.18)

  paintHeadlightCones(g, w, l, solar, parked, false)

  // Directional drop shadow
  if (sh.alpha > 0.03) {
    g.fillStyle = `rgba(0,0,0,${sh.alpha.toFixed(3)})`
    vRoundRect(g, -hw + sh.dx, -hl + sh.dy, w, l, rad)
    g.fill()
  }

  paintWheelsAndMirrors(g, w, l, false)

  // Sculpted chassis body
  g.fillStyle = color || '#64748b'
  vRoundRect(g, -hw, -hl, w, l, rad)
  g.fill()
  if (w >= 2.2) {
    g.strokeStyle = 'rgba(15,23,42,0.58)'
    g.lineWidth = Math.max(0.28, w * 0.06)
    g.stroke()
  }

  // Hood crease lines
  if (w >= 3) {
    line(g, -hw * 0.42, -hl + l * 0.1, -hw * 0.5, -hl + l * 0.3, 'rgba(255,255,255,0.18)', Math.max(0.2, w * 0.04))
    line(g, hw * 0.42, -hl + l * 0.1, hw * 0.5, -hl + l * 0.3, 'rgba(255,255,255,0.18)', Math.max(0.2, w * 0.04))
  }

  // Windshield + rear glass + side windows
  g.fillStyle = glass
  vRoundRect(g, -hw * 0.78, -hl + l * 0.25, w * 0.78, l * 0.18, Math.min(0.8, w * 0.16))
  g.fill()
  vRoundRect(g, -hw * 0.74, hl - l * 0.26, w * 0.74, l * 0.14, Math.min(0.7, w * 0.14))
  g.fill()
  if (w >= 2.6) {
    g.fillRect(-hw * 0.84, -hl + l * 0.42, w * 0.1, l * 0.31)
    g.fillRect(hw * 0.74, -hl + l * 0.42, w * 0.1, l * 0.31)
  }

  // Sculpted cabin roof & metallic reflection strip
  g.fillStyle = accent || color || '#94a3b8'
  vRoundRect(g, -hw * 0.7, -hl + l * 0.4, w * 0.7, l * 0.35, Math.min(0.9, w * 0.18))
  g.fill()
  if (w >= 2.2) {
    g.fillStyle = `rgba(255,255,255,${(0.16 + vClamp(solar.daylight, 0, 1) * 0.2).toFixed(3)})`
    vRoundRect(g, -hw * 0.22, -hl + l * 0.43, w * 0.22, l * 0.28, w * 0.08)
    g.fill()
  }

  paintVehicleLights(g, w, l, solar, braking, turnSignal, time, parked, true)
}

/** Realistic top-down CAD Compact/Full-Size SUV */
export function paintSuvCar(
  g: Context,
  w: number,
  l: number,
  color: string,
  accent: string,
  solar: SolarState,
  braking: boolean,
  turnSignal: -1 | 0 | 1,
  time: number,
  parked = false,
  heading?: number
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const sh = solar ? localShadow(solar, w, heading) : { dx: 0.4, dy: 0.4, alpha: 0.16 }
  const glass = solar.isNight ? '#17283a' : '#243c52'
  const rad = Math.min(w * 0.26, l * 0.14)

  paintHeadlightCones(g, w, l, solar, parked, false)

  if (sh.alpha > 0.03) {
    g.fillStyle = `rgba(0,0,0,${sh.alpha.toFixed(3)})`
    vRoundRect(g, -hw + sh.dx, -hl + sh.dy, w, l, rad)
    g.fill()
  }

  paintWheelsAndMirrors(g, w, l, false)

  // Wider boxier SUV body
  g.fillStyle = color || '#334155'
  vRoundRect(g, -hw, -hl, w, l, rad)
  g.fill()
  if (w >= 2.2) {
    g.strokeStyle = 'rgba(15,23,42,0.62)'
    g.lineWidth = Math.max(0.28, w * 0.06)
    g.stroke()
  }

  // Windshield & rear tailgate glass
  g.fillStyle = glass
  vRoundRect(g, -hw * 0.82, -hl + l * 0.22, w * 0.82, l * 0.16, Math.min(0.7, w * 0.14))
  g.fill()
  vRoundRect(g, -hw * 0.78, hl - l * 0.14, w * 0.78, l * 0.09, Math.min(0.5, w * 0.1))
  g.fill()
  if (w >= 2.6) {
    g.fillRect(-hw * 0.86, -hl + l * 0.37, w * 0.1, l * 0.46)
    g.fillRect(hw * 0.76, -hl + l * 0.37, w * 0.1, l * 0.46)
  }

  // Extended SUV roof panel, sunroof tint, & roof rails
  g.fillStyle = accent || color || '#475569'
  vRoundRect(g, -hw * 0.75, -hl + l * 0.35, w * 0.75, l * 0.5, Math.min(0.8, w * 0.15))
  g.fill()
  if (w >= 2.8) {
    g.fillStyle = glass
    vRoundRect(g, -hw * 0.46, -hl + l * 0.44, w * 0.46, l * 0.18, Math.min(0.5, w * 0.1))
    g.fill()
    // Brushed roof rails
    g.fillStyle = 'rgba(203,213,225,0.58)'
    g.fillRect(-hw * 0.66, -hl + l * 0.39, Math.max(0.25, w * 0.06), l * 0.42)
    g.fillRect(hw * 0.6, -hl + l * 0.39, Math.max(0.25, w * 0.06), l * 0.42)
    g.fillStyle = `rgba(255,255,255,${(0.14 + vClamp(solar.daylight, 0, 1) * 0.16).toFixed(3)})`
    g.fillRect(-hw * 0.2, -hl + l * 0.64, w * 0.2, l * 0.17)
  }

  paintVehicleLights(g, w, l, solar, braking, turnSignal, time, parked, true)
}

/** Iconic Heathrow London Black Cab (TX4 / LEVC TX) with silver grille & amber TAXI sign */
export function paintLondonBlackCab(
  g: Context,
  w: number,
  l: number,
  solar: SolarState,
  braking: boolean,
  turnSignal: -1 | 0 | 1,
  time: number,
  occupied = true,
  parked = false,
  heading?: number
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const sh = solar ? localShadow(solar, w, heading) : { dx: 0.4, dy: 0.4, alpha: 0.16 }
  const glass = solar.isNight ? '#132232' : '#263a4f'
  const rad = Math.min(w * 0.4, l * 0.18)

  paintHeadlightCones(g, w, l, solar, parked, false)

  if (sh.alpha > 0.03) {
    g.fillStyle = `rgba(0,0,0,${sh.alpha.toFixed(3)})`
    vRoundRect(g, -hw + sh.dx, -hl + sh.dy, w, l, rad)
    g.fill()
  }

  paintWheelsAndMirrors(g, w, l, false)

  // Glossy obsidian body with rounded TX4 bonnet
  g.fillStyle = '#141920'
  vRoundRect(g, -hw, -hl, w, l, rad)
  g.fill()
  if (w >= 2.2) {
    g.strokeStyle = 'rgba(148,163,184,0.34)'
    g.lineWidth = Math.max(0.28, w * 0.055)
    g.stroke()
  }

  // Iconic chrome/silver front radiator grille
  g.fillStyle = '#cbd5e1'
  vRoundRect(g, -hw * 0.36, -hl + l * 0.02, w * 0.36, Math.max(0.45, l * 0.055), Math.min(0.4, w * 0.08))
  g.fill()

  // Upright windshield & rear passenger glass
  g.fillStyle = glass
  vRoundRect(g, -hw * 0.78, -hl + l * 0.25, w * 0.78, l * 0.16, Math.min(0.7, w * 0.14))
  g.fill()
  vRoundRect(g, -hw * 0.74, hl - l * 0.22, w * 0.74, l * 0.12, Math.min(0.6, w * 0.12))
  g.fill()

  // Tall boxy cabin roof & glossy reflection
  g.fillStyle = '#1e2530'
  vRoundRect(g, -hw * 0.74, -hl + l * 0.38, w * 0.74, l * 0.42, Math.min(0.75, w * 0.15))
  g.fill()
  if (w >= 2.2) {
    g.fillStyle = `rgba(226,232,240,${(0.14 + vClamp(solar.daylight, 0, 1) * 0.16).toFixed(3)})`
    vRoundRect(g, -hw * 0.26, -hl + l * 0.43, w * 0.26, l * 0.3, w * 0.08)
    g.fill()
  }

  // Iconic amber TAXI roof lamp (illuminates brightly when for-hire or at dusk/night)
  const signLit = !occupied || solar.nightFactor > 0.2 || solar.duskFactor > 0.25
  const signW = Math.max(0.85, w * 0.46)
  const signH = Math.max(0.45, l * 0.08)
  const signY = -hl + l * 0.32
  if (signLit && !parked) {
    const glow = 0.28 + solar.nightFactor * 0.35
    g.fillStyle = `rgba(251,191,36,${vClamp(glow, 0, 0.65).toFixed(3)})`
    g.beginPath()
    g.arc(0, signY + signH * 0.5, Math.max(1.2, w * 0.45), 0, Math.PI * 2)
    g.fill()
  }
  g.fillStyle = signLit && !parked ? '#fbbf24' : '#78350f'
  vRoundRect(g, -signW * 0.5, signY, signW, signH, signH * 0.35)
  g.fill()

  paintVehicleLights(g, w, l, solar, braking, turnSignal, time, parked, true)
}

/** Iconic Red London TfL Double-Decker Bus with AC pods, destination blind & side markers */
export function paintTflBus(
  g: Context,
  w: number,
  l: number,
  color: string,
  accent: string,
  solar: SolarState,
  braking: boolean,
  turnSignal: -1 | 0 | 1,
  time: number,
  heading?: number
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const sh = localShadow(solar, w * 1.18, heading)
  const rad = Math.min(w * 0.24, l * 0.07)

  paintHeadlightCones(g, w, l, solar, false, true)

  if (sh.alpha > 0.03) {
    g.fillStyle = `rgba(0,0,0,${vClamp(sh.alpha * 1.08, 0, 0.44).toFixed(3)})`
    vRoundRect(g, -hw + sh.dx, -hl + sh.dy, w, l, rad)
    g.fill()
  }

  paintWheelsAndMirrors(g, w, l, true)

  // Signature London Transport red chassis
  g.fillStyle = color || '#c8102e'
  vRoundRect(g, -hw, -hl, w, l, rad)
  g.fill()
  if (w >= 2.2) {
    g.strokeStyle = 'rgba(85,12,24,0.72)'
    g.lineWidth = Math.max(0.32, w * 0.055)
    g.stroke()
  }

  // Cream/white heritage roundel waist accent stripe along roof edges
  if (w >= 2.4) {
    g.fillStyle = accent || '#f5efe6'
    g.fillRect(-hw + w * 0.08, -hl + l * 0.14, w * 0.08, l * 0.72)
    g.fillRect(hw - w * 0.16, -hl + l * 0.14, w * 0.08, l * 0.72)
  }

  // Upper-deck gloss tinted windshield & white destination blind strip
  g.fillStyle = solar.isNight ? '#112233' : '#1f364a'
  vRoundRect(g, -hw * 0.84, -hl + l * 0.02, w * 0.84, l * 0.09, Math.min(0.6, w * 0.14))
  g.fill()
  g.fillStyle = solar.nightFactor > 0.25 ? '#fef3c7' : '#f1f5f9'
  g.fillRect(-hw * 0.62, -hl + l * 0.032, w * 0.62, Math.max(0.35, l * 0.028))

  // Roof deck gloss sheen
  if (w >= 2.4) {
    g.fillStyle = `rgba(255,255,255,${(0.11 + vClamp(solar.daylight, 0, 1) * 0.14).toFixed(3)})`
    vRoundRect(g, -hw * 0.56, -hl + l * 0.14, w * 0.56, l * 0.74, w * 0.14)
    g.fill()
  }

  // Roof HVAC / AC pods & emergency escape hatch
  if (w >= 2.8) {
    g.fillStyle = '#e2e8f0'
    g.strokeStyle = '#94a3b8'
    g.lineWidth = Math.max(0.22, w * 0.035)
    vRoundRect(g, -hw * 0.48, -hl + l * 0.22, w * 0.48, l * 0.15, Math.min(0.6, w * 0.12))
    g.fill()
    g.stroke()
    vRoundRect(g, -hw * 0.48, hl - l * 0.28, w * 0.48, l * 0.16, Math.min(0.6, w * 0.12))
    g.fill()
    g.stroke()
    // Center emergency escape hatch
    g.fillStyle = '#cbd5e1'
    vRoundRect(g, -hw * 0.28, -l * 0.05, w * 0.28, l * 0.09, 0.35)
    g.fill()
    g.stroke()
  }

  // Amber side marker lamps
  if (l >= 6 && (solar.nightFactor > 0.2 || solar.duskFactor > 0.25)) {
    const r = Math.max(0.35, w * 0.075)
    for (const fy of [-0.62, 0, 0.62]) {
      dot(g, -hw * 0.96, hl * fy, r, '#f59e0b')
      dot(g, hw * 0.96, hl * fy, r, '#f59e0b')
    }
  }

  paintVehicleLights(g, w, l, solar, braking, turnSignal, time, false, true)
}

/** Sleek Heathrow Express / National Express Long-Haul Airport Coach */
export function paintAirportCoach(
  g: Context,
  w: number,
  l: number,
  color: string,
  accent: string,
  solar: SolarState,
  braking: boolean,
  turnSignal: -1 | 0 | 1,
  time: number,
  heading?: number
) {
  const hw = w * 0.5
  const hl = l * 0.5
  const sh = localShadow(solar, w * 1.12, heading)
  const rad = Math.min(w * 0.3, l * 0.08)

  paintHeadlightCones(g, w, l, solar, false, true)

  if (sh.alpha > 0.03) {
    g.fillStyle = `rgba(0,0,0,${sh.alpha.toFixed(3)})`
    vRoundRect(g, -hw + sh.dx, -hl + sh.dy, w, l, rad)
    g.fill()
  }

  paintWheelsAndMirrors(g, w, l, true)

  // Sleek white/blue long-haul coach hull
  g.fillStyle = color || '#f1f5f9'
  vRoundRect(g, -hw, -hl, w, l, rad)
  g.fill()
  if (w >= 2.2) {
    g.strokeStyle = 'rgba(30,58,95,0.62)'
    g.lineWidth = Math.max(0.3, w * 0.05)
    g.stroke()
  }

  // Sweeping brand livery accent stripes along both flanks
  g.fillStyle = accent || '#1d4ed8'
  g.fillRect(-hw + w * 0.06, -hl + l * 0.14, w * 0.11, l * 0.72)
  g.fillRect(hw - w * 0.17, -hl + l * 0.14, w * 0.11, l * 0.72)

  // Panoramic curved front windshield
  g.fillStyle = solar.isNight ? '#0f2133' : '#1f3b56'
  vRoundRect(g, -hw * 0.86, -hl + l * 0.015, w * 0.86, l * 0.11, Math.min(0.8, w * 0.18))
  g.fill()

  // Twin panoramic roof skylights & baggage locker seams
  if (w >= 2.6) {
    g.fillStyle = solar.isNight ? '#1c3246' : '#3d6382'
    vRoundRect(g, -hw * 0.52, -hl + l * 0.2, w * 0.52, l * 0.2, Math.min(0.6, w * 0.14))
    g.fill()
    vRoundRect(g, -hw * 0.52, -hl + l * 0.46, w * 0.52, l * 0.2, Math.min(0.6, w * 0.14))
    g.fill()

    // Baggage locker seam ticks along coach sides
    g.strokeStyle = 'rgba(30,41,59,0.42)'
    g.lineWidth = Math.max(0.2, w * 0.03)
    for (const fy of [-0.26, -0.02, 0.22, 0.46]) {
      const sy = hl * fy
      line(g, -hw + w * 0.02, sy, -hw + w * 0.16, sy, 'rgba(30,41,59,0.42)', g.lineWidth)
      line(g, hw - w * 0.16, sy, hw - w * 0.02, sy, 'rgba(30,41,59,0.42)', g.lineWidth)
    }

    // Rear engine bay vent louvers
    g.fillStyle = '#334155'
    for (let i = 0; i < 3; i++) {
      g.fillRect(-hw * 0.52, hl - l * (0.14 - i * 0.03), w * 0.52, Math.max(0.24, l * 0.016))
    }
  }

  // Amber side marker lamps
  if (l >= 6 && (solar.nightFactor > 0.2 || solar.duskFactor > 0.25)) {
    const r = Math.max(0.35, w * 0.07)
    for (const fy of [-0.58, 0.02, 0.58]) {
      dot(g, -hw * 0.96, hl * fy, r, '#f59e0b')
      dot(g, hw * 0.96, hl * fy, r, '#f59e0b')
    }
  }

  paintVehicleLights(g, w, l, solar, braking, turnSignal, time, false, true)
}

/** Realistic single articulated carriage for Heathrow Express, Elizabeth Line, or Piccadilly Line */
export function paintRailCar(
  g: Context,
  w: number,
  l: number,
  kind: 'HEATHROW_EXPRESS' | 'ELIZABETH_LINE' | 'PICCADILLY_LINE',
  color: string,
  accent: string,
  solar: SolarState,
  isLead: boolean,
  isTail: boolean,
  underground: boolean
) {
  if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return
  const hw = w * 0.5
  const hl = l * 0.5
  const noseR = isLead || isTail ? Math.min(hw, l * 0.24) : Math.min(w * 0.14, l * 0.08)
  const nf = vClamp(vFinite(solar.nightFactor, 0), 0, 1)

  // Translucent X-ray silhouette when travelling in deep Heathrow tunnel beneath runways
  if (underground) {
    g.fillStyle = color || (kind === 'ELIZABETH_LINE' ? '#6950a1' : kind === 'PICCADILLY_LINE' ? '#0019a8' : '#1e3a8a')
    vRoundRect(g, -hw, -hl, w, l, noseR)
    g.fill()
    // Contrasting livery stripe / iconic red Piccadilly cab front
    if (isLead && kind === 'PICCADILLY_LINE') {
      g.fillStyle = '#dc2626'
      vRoundRect(g, -hw * 0.92, -hl, w * 0.92, Math.max(1.2, l * 0.22), noseR * 0.85)
      g.fill()
    } else if (accent) {
      g.fillStyle = accent
      g.fillRect(-hw * 0.26, -hl + l * 0.08, w * 0.26, l * 0.84)
    }
    // Crisp window bead line
    if (l >= 4 && w >= 1.2) {
      g.fillStyle = nf > 0.2 ? 'rgba(254,243,199,0.78)' : 'rgba(226,232,240,0.65)'
      const wins = Math.max(2, Math.min(5, Math.floor(l / 4.2)))
      const step = (l * 0.74) / wins
      for (let i = 0; i < wins; i++) {
        g.fillRect(-hw * 0.82, -hl + l * 0.13 + i * step, w * 0.14, Math.max(0.6, step * 0.56))
        g.fillRect(hw * 0.68, -hl + l * 0.13 + i * step, w * 0.14, Math.max(0.6, step * 0.56))
      }
    }
    // Subtle lead headlight or tail red marker
    if (isLead) {
      dot(g, -hw * 0.48, -hl + 0.3, Math.max(0.35, w * 0.16), '#fef08a')
      dot(g, hw * 0.48, -hl + 0.3, Math.max(0.35, w * 0.16), '#fef08a')
    } else if (isTail) {
      dot(g, -hw * 0.48, hl - 0.3, Math.max(0.3, w * 0.14), '#ef4444')
      dot(g, hw * 0.48, hl - 0.3, Math.max(0.3, w * 0.14), '#ef4444')
    }
    return
  }

  // Surface solid rail carriage (if any line emerges above ground)
  g.fillStyle = color || '#1e3a8a'
  vRoundRect(g, -hw, -hl, w, l, noseR)
  g.fill()
  g.strokeStyle = 'rgba(15,23,42,0.7)'
  g.lineWidth = Math.max(0.25, w * 0.06)
  g.stroke()
  if (accent) {
    g.fillStyle = accent
    g.fillRect(-hw * 0.9, -hl + l * 0.1, w * 0.16, l * 0.8)
    g.fillRect(hw * 0.74, -hl + l * 0.1, w * 0.16, l * 0.8)
  }
}

/** Realistic Heathrow T5 ULTra Personal Rapid Transit (PRT) driverless white/cyan POD */
export function paintUltraPod(
  g: Context,
  w: number,
  l: number,
  solar: SolarState,
  heading?: number
) {
  if (!Number.isFinite(w) || !Number.isFinite(l) || w <= 0 || l <= 0) return
  const hw = w * 0.5
  const hl = l * 0.5
  const sh = localShadow(solar, w * 0.95, heading)
  const rad = Math.min(hw * 0.88, l * 0.32)
  const nf = vClamp(vFinite(solar.nightFactor, 0), 0, 1)

  if (sh.alpha > 0.03) {
    g.fillStyle = `rgba(0,0,0,${sh.alpha.toFixed(3)})`
    vRoundRect(g, -hw + sh.dx, -hl + sh.dy, w, l, rad)
    g.fill()
  }

  // Glossy white autonomous pod shell
  g.fillStyle = '#f1f5f9'
  vRoundRect(g, -hw, -hl, w, l, rad)
  g.fill()
  g.strokeStyle = '#0ea5e9'
  g.lineWidth = Math.max(0.28, w * 0.1)
  g.stroke()

  // Panoramic wrap-around dark glass canopy
  g.fillStyle = nf > 0.3 ? '#0c4a6e' : '#1e3a5f'
  vRoundRect(g, -hw * 0.76, -hl + l * 0.16, w * 0.76, l * 0.56, rad * 0.65)
  g.fill()

  // Glowing cyan autonomous PRT status strip & roof sensor dome
  dot(g, 0, -hl + l * 0.44, Math.max(0.32, w * 0.18), '#38bdf8')
  g.fillStyle = nf > 0.2 ? '#fef9c3' : '#e0f2fe'
  g.fillRect(-hw * 0.45, -hl - 0.1, w * 0.9, Math.max(0.25, l * 0.07))
  if (nf > 0.25) {
    const beamLen = Math.max(4.5, l * 1.8)
    const grad = g.createLinearGradient(0, -hl, 0, -hl - beamLen)
    grad.addColorStop(0, `rgba(186,230,253,${(0.3 * nf).toFixed(3)})`)
    grad.addColorStop(1, 'rgba(186,230,253,0)')
    g.fillStyle = grad
    g.beginPath()
    g.moveTo(-hw * 0.5, -hl)
    g.lineTo(hw * 0.5, -hl)
    g.lineTo(hw * 1.1, -hl - beamLen)
    g.lineTo(-hw * 1.1, -hl - beamLen)
    g.closePath()
    g.fill()
  }
}

/** Procedural top-down PRM Ambulift scissor-van (zero extra SVG file; preserves <= 700 cap). */
export function paintAmbulift(g: Context, w: number, l: number, heading = 0, solar?: SolarState) {
  const hw = w * 0.5
  const hl = l * 0.5
  const sh = solar ? localShadow(solar, w, heading) : { dx: 0.4, dy: 0.4, alpha: 0.16 }
  if (sh.alpha > 0.03) {
    g.fillStyle = `rgba(0,0,0,${sh.alpha.toFixed(3)})`
    vRoundRect(g, -hw + sh.dx, -hl + sh.dy, w, l, 0.45)
    g.fill()
  }
  g.fillStyle = '#f8fafc'
  g.strokeStyle = '#1e3a8a'
  g.lineWidth = Math.max(0.18, w * 0.07)
  vRoundRect(g, -hw, -hl, w, l, 0.4)
  g.fill()
  g.stroke()
  // Blue accessibility PRM stripe & forward scissor cab platform
  g.fillStyle = '#0284c7'
  g.fillRect(-hw + w * 0.12, -hl + l * 0.25, w * 0.76, l * 0.58)
  g.fillStyle = '#0f172a'
  vRoundRect(g, -hw * 0.75, -hl + l * 0.08, w * 0.75, l * 0.12, 0.2)
  g.fill()
  g.fillStyle = '#fef08a'
  g.fillRect(-hw * 0.75, -hl, w * 0.3, Math.max(0.2, l * 0.04))
  g.fillRect(hw * 0.45, -hl, w * 0.3, Math.max(0.2, l * 0.04))
}
