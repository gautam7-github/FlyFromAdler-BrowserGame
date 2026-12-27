export type SolarPhase =
  | 'NIGHT'
  | 'PREDAWN'
  | 'DAWN'
  | 'MORNING'
  | 'DAY'
  | 'GOLDEN'
  | 'DUSK'
  | 'BLUE_HOUR'

export interface SolarState {
  phase: SolarPhase
  daylight: number // 0 deep night .. 1 bright noon
  nightFactor: number // 0 bright day .. 1 full night (lamps, headlights, windows)
  duskFactor: number // 0..1 warm amber glow peak at dawn/dusk
  elevationDeg: number // solar elevation deg (-30..+62)
  azimuthDeg: number // solar azimuth clockwise from north (0..360)
  shadowDx: number // canvas shadow offset x (east +x, scaled by elevation, capped cleanly)
  shadowDy: number // canvas shadow offset y (south +y, capped cleanly)
  shadowAlpha: number // 0..0.38
  ambientTint: string // rgba(...) subtle atmospheric wash
  backdrop: string // sky/turf outer backdrop color
  cacheBucket: string // discrete bucket string so static base canvas smoothly re-bakes
  isNight: boolean // nightFactor >= 0.55
  tacticalDark: boolean // true only for explicit 'Obsidian' tactical mode
}

const DEG = Math.PI / 180
const RAD = 180 / Math.PI
const DAY_SECONDS = 86400

// Mid-latitude (~51.47°N) with playable late-spring/summer declination (+19.5°)
// giving sunrise ~05:00Z, solar noon ~12:45Z (elev ~58°), golden hour ~18:45–20:15Z,
// sunset ~20:30Z, blue hour ~21:00–22:00Z, deep night ~22:00–03:30Z.
const AIRPORT_LAT_RAD = 51.47 * DEG
const SOLAR_DECL_RAD = 19.5 * DEG
const SOLAR_NOON_HOURS = 12.75

const SIN_LAT = Math.sin(AIRPORT_LAT_RAD)
const COS_LAT = Math.cos(AIRPORT_LAT_RAD)
const SIN_DEC = Math.sin(SOLAR_DECL_RAD)
const COS_DEC = Math.cos(SOLAR_DECL_RAD)

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v
}

function smoothstep(edge0: number, edge1: number, x: number): number {
  const t = clamp((x - edge0) / (edge1 - edge0), 0, 1)
  return t * t * (3 - 2 * t)
}

function parseHex(hex: string): [number, number, number] {
  const clean = hex.charCodeAt(0) === 35 ? hex.slice(1) : hex
  const full = clean.length === 3
    ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
    : clean
  const n = parseInt(full.slice(0, 6), 16)
  if (!Number.isFinite(n)) return [0, 0, 0]
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
}

/** Linearly blend two #rrggbb colors with clamped t in [0, 1]. */
export function mixHex(a: string, b: string, t: number): string {
  const k = clamp(Number.isFinite(t) ? t : 0, 0, 1)
  if (k <= 0) return a
  if (k >= 1) return b
  const [r0, g0, b0] = parseHex(a)
  const [r1, g1, b1] = parseHex(b)
  const r = Math.round(r0 + (r1 - r0) * k)
  const g = Math.round(g0 + (g1 - g0) * k)
  const bl = Math.round(b0 + (b1 - b0) * k)
  return '#' + ((1 << 24) | (r << 16) | (g << 8) | bl).toString(16).slice(1)
}

/** Convert a #rrggbb hex color and alpha [0, 1] into an rgba(...) string. */
export function hexRgba(hex: string, alpha: number): string {
  const [r, g, b] = parseHex(hex)
  const a = clamp(Number.isFinite(alpha) ? alpha : 0, 0, 1)
  return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`
}

function solarAnglesForHour(hours: number): { elevationDeg: number; azimuthDeg: number } {
  const haRad = (hours - SOLAR_NOON_HOURS) * 15 * DEG
  const sinEl = clamp(SIN_LAT * SIN_DEC + COS_LAT * COS_DEC * Math.cos(haRad), -1, 1)
  const elRad = Math.asin(sinEl)
  const cosEl = Math.max(0.001, Math.cos(elRad))
  const sinAz = (-COS_DEC * Math.sin(haRad)) / cosEl
  const cosAz = (SIN_DEC - SIN_LAT * sinEl) / (COS_LAT * cosEl)
  const azDeg = ((Math.atan2(sinAz, cosAz) * RAD) + 360) % 360
  return {
    elevationDeg: clamp(elRad * RAD, -30, 62),
    azimuthDeg: Number.isFinite(azDeg) ? azDeg : 180,
  }
}

function shadowFromAngles(elevationDeg: number, azimuthDeg: number): {
  shadowDx: number
  shadowDy: number
  shadowAlpha: number
} {
  const vis = smoothstep(-4, 14, elevationDeg)
  if (vis <= 0.001) {
    return { shadowDx: 0, shadowDy: 0, shadowAlpha: 0 }
  }
  // Shadow casts away from the sun; canvas coordinates are +x east, +y south.
  const azRad = azimuthDeg * DEG
  const dirX = -Math.sin(azRad)
  const dirY = Math.cos(azRad)
  const elClamp = Math.max(9, elevationDeg)
  const length = clamp(5.8 / Math.tan(elClamp * DEG), 2.8, 10.5) * vis
  const lowSunBoost = 1 - clamp(elevationDeg / 62, 0, 1)
  const shadowAlpha = clamp(0.36 * vis * (0.72 + 0.28 * lowSunBoost), 0, 0.38)
  return {
    shadowDx: dirX * length,
    shadowDy: dirY * length,
    shadowAlpha,
  }
}

function classifyPhase(elevationDeg: number, morning: boolean): SolarPhase {
  if (elevationDeg < -10) return 'NIGHT'
  if (morning) {
    if (elevationDeg < -3) return 'PREDAWN'
    if (elevationDeg < 5) return 'DAWN'
    if (elevationDeg < 16) return 'MORNING'
    return 'DAY'
  }
  if (elevationDeg >= 16) return 'DAY'
  if (elevationDeg >= 2) return 'GOLDEN'
  if (elevationDeg >= -4) return 'DUSK'
  return 'BLUE_HOUR'
}

function buildAmbientTint(daylight: number, nightFactor: number, duskFactor: number): string {
  if (duskFactor >= 0.08 && nightFactor < 0.92) {
    // Warm dawn / golden-hour / dusk amber wash blended subtly with twilight blue.
    const r = Math.round(238 - 96 * nightFactor)
    const g = Math.round(162 - 62 * nightFactor)
    const b = Math.round(92 + 58 * nightFactor)
    const a = clamp(0.03 + 0.095 * duskFactor, 0, 0.14)
    return `rgba(${r}, ${g}, ${b}, ${a.toFixed(3)})`
  }
  if (nightFactor > 0.08) {
    const a = clamp(0.24 * nightFactor, 0, 0.26)
    return `rgba(6, 14, 28, ${a.toFixed(3)})`
  }
  // Subtle crisp sunlit tint in full daylight.
  const a = clamp(0.025 * daylight, 0, 0.03)
  return `rgba(255, 250, 232, ${a.toFixed(3)})`
}

function buildBackdrop(daylight: number, duskFactor: number): string {
  // Deep night -> blue hour -> warm dusk/dawn slate -> Airport CEO muted olive-sage turf.
  const base = mixHex('#03080e', '#566d3b', daylight)
  return mixHex(base, '#2c2f3b', duskFactor * 0.58 * (1 - daylight * 0.45))
}

function computeAutoSolar(zuluSeconds: number, cachePrefix: string): SolarState {
  const safeSeconds = Number.isFinite(zuluSeconds) ? zuluSeconds : 12 * 3600
  const wrapped = ((safeSeconds % DAY_SECONDS) + DAY_SECONDS) % DAY_SECONDS
  const hours = wrapped / 3600
  const morning = hours < SOLAR_NOON_HOURS
  const { elevationDeg, azimuthDeg } = solarAnglesForHour(hours)

  const daylight = clamp(smoothstep(-10, 22, elevationDeg), 0, 1)
  const nightFactor = clamp(1 - smoothstep(-10, 12, elevationDeg), 0, 1)
  const duskBell = Math.exp(-Math.pow((elevationDeg - 2) / 10, 2))
  const duskEnv = smoothstep(-14, -7, elevationDeg) * (1 - smoothstep(18, 28, elevationDeg))
  const duskFactor = clamp(duskBell * duskEnv, 0, 1)

  const phase = classifyPhase(elevationDeg, morning)
  const { shadowDx, shadowDy, shadowAlpha } = shadowFromAngles(elevationDeg, azimuthDeg)
  const backdrop = buildBackdrop(daylight, duskFactor)
  const ambientTint = buildAmbientTint(daylight, nightFactor, duskFactor)
  const cacheBucket = `${cachePrefix}:${phase}:${Math.round(daylight * 20) * 5}:${Math.round(duskFactor * 10) * 10}:s:${Math.round(shadowDx)}:${Math.round(shadowDy)}`

  return {
    phase,
    daylight,
    nightFactor,
    duskFactor,
    elevationDeg,
    azimuthDeg,
    shadowDx,
    shadowDy,
    shadowAlpha,
    ambientTint,
    backdrop,
    cacheBucket,
    isNight: nightFactor >= 0.55,
    tacticalDark: false,
  }
}

export function getSolarState(zuluSeconds: number, theme?: string): SolarState {
  if (theme === 'Night') {
    return {
      phase: 'NIGHT',
      daylight: 0,
      nightFactor: 1,
      duskFactor: 0,
      elevationDeg: -22,
      azimuthDeg: 0,
      shadowDx: 0,
      shadowDy: 0,
      shadowAlpha: 0,
      ambientTint: 'rgba(6, 14, 28, 0.240)',
      backdrop: '#03080e',
      cacheBucket: 'Night:NIGHT:0:0',
      isNight: true,
      tacticalDark: false,
    }
  }

  if (theme === 'Dusk') {
    const duskShadow = shadowFromAngles(5, 282)
    return {
      phase: 'DUSK',
      daylight: 0.38,
      nightFactor: 0.55,
      duskFactor: 0.95,
      elevationDeg: 4,
      azimuthDeg: 282,
      shadowDx: duskShadow.shadowDx,
      shadowDy: duskShadow.shadowDy,
      shadowAlpha: clamp(duskShadow.shadowAlpha, 0, 0.24),
      ambientTint: 'rgba(218, 128, 78, 0.095)',
      backdrop: '#1c2130',
      cacheBucket: 'Dusk:DUSK:40:95',
      isNight: true,
      tacticalDark: false,
    }
  }

  if (theme === 'Obsidian') {
    const tacticalShadow = shadowFromAngles(40, 222)
    return {
      phase: 'BLUE_HOUR',
      daylight: 0.45,
      nightFactor: 0.35,
      duskFactor: 0,
      elevationDeg: 40,
      azimuthDeg: 222,
      shadowDx: tacticalShadow.shadowDx * 0.72,
      shadowDy: tacticalShadow.shadowDy * 0.72,
      shadowAlpha: 0.22,
      ambientTint: '',
      backdrop: '#0B0F14',
      cacheBucket: 'Obsidian:BLUE_HOUR:45:0',
      isNight: false,
      tacticalDark: true,
    }
  }

  if (theme === 'Day') {
    const noonAngles = solarAnglesForHour(12)
    const noonShadow = shadowFromAngles(noonAngles.elevationDeg, noonAngles.azimuthDeg)
    return {
      phase: 'DAY',
      daylight: 1,
      nightFactor: 0,
      duskFactor: 0,
      elevationDeg: noonAngles.elevationDeg,
      azimuthDeg: noonAngles.azimuthDeg,
      shadowDx: noonShadow.shadowDx,
      shadowDy: noonShadow.shadowDy,
      shadowAlpha: clamp(noonShadow.shadowAlpha, 0.24, 0.32),
      ambientTint: 'rgba(255, 250, 232, 0.025)',
      backdrop: '#566d3b',
      cacheBucket: 'Day:DAY:100:0',
      isNight: false,
      tacticalDark: false,
    }
  }

  return computeAutoSolar(zuluSeconds, 'Auto')
}

/**
 * Shared world-space drop-shadow vector (canvas +x east, +y south).
 * Ensures buildings, tanks, tower, aircraft, and GSE all cast shadows from one sun.
 */
export function worldShadowVector(
  solar: SolarState,
  scale = 1,
  maxDist = 28,
): { dx: number; dy: number; alpha: number } {
  if (solar.shadowAlpha <= 0.005 || (solar.shadowDx === 0 && solar.shadowDy === 0)) {
    return { dx: 0, dy: 0, alpha: 0 }
  }
  let dx = solar.shadowDx * scale
  let dy = solar.shadowDy * scale
  const mag = Math.hypot(dx, dy)
  if (mag > maxDist && mag > 0) {
    const k = maxDist / mag
    dx *= k
    dy *= k
  }
  return { dx, dy, alpha: solar.shadowAlpha }
}

/**
 * Transform world sun shadow vector into an entity's local frame (nose pointing -y,
 * rotated clockwise by headingRad in canvas space).
 */
export function localShadowOffset(
  solar: SolarState,
  headingRad: number,
  scale = 1,
  maxDist = 18,
): { dx: number; dy: number; alpha: number } {
  const ws = worldShadowVector(solar, scale, maxDist)
  if (ws.alpha <= 0) return ws
  const c = Math.cos(headingRad)
  const s = Math.sin(headingRad)
  return {
    dx: ws.dx * c + ws.dy * s,
    dy: -ws.dx * s + ws.dy * c,
    alpha: ws.alpha,
  }
}
