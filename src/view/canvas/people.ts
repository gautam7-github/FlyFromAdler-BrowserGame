import { PAX_MUTED_PALETTE, PERSON_DIMENSIONS, PERSON_ROLE_BY_ID } from '../../model/surface/gse-roles'
import { PEOPLE_LAYER, type PeoplePool } from '../../model/surface/people-flow'
import { hexRgba, type SolarState } from './day-night'
import { project, TAU, type Camera, type Context } from './map'

/**
 * Read-only HiDPI renderer for ground staff, passengers, frosted jetbridge streams,
 * and subtle blurred concourse skylight silhouettes (10–15% opacity).
 * Calibrated zoom LOD (Option A #2): fades in from c.scale >= 0.45 px/m to full
 * opacity at >= 0.85 px/m with a 1.5 CSS px legibility floor.
 */

export function computePeopleLodAlpha(scalePxPerM: number): number {
  if (!Number.isFinite(scalePxPerM) || scalePxPerM < 0.45) return 0
  if (scalePxPerM >= 0.85) return 1
  return (scalePxPerM - 0.45) / (0.85 - 0.45)
}

export function paintPeopleLayer(
  g: Context,
  c: Camera,
  pool: PeoplePool,
  solar: SolarState
): void {
  const lod = computePeopleLodAlpha(c.scale)
  if (lod <= 0.01 || pool.count === 0) return

  const z = c.scale
  const sw = Math.max(1.5, PERSON_DIMENSIONS.shoulderWidthM * z)
  const sd = Math.max(1.0, PERSON_DIMENSIONS.shoulderDepthM * z)
  const hr = Math.max(0.75, PERSON_DIMENSIONS.headDiameterM * 0.5 * z)
  const drawDetails = z >= 1.1
  const drawShadow = solar.shadowAlpha > 0.04 && z >= 0.75
  const shadowColor = drawShadow ? hexRgba('#09121a', Math.min(0.32, solar.shadowAlpha)) : ''

  g.save()
  for (let i = 0; i < pool.count; i++) {
    const wx = pool.x[i]
    const wy = pool.y[i]
    if (!Number.isFinite(wx) || !Number.isFinite(wy)) continue
    const sc = project(c, { x: wx, y: wy })
    if (sc.x < -12 || sc.x > c.w + 12 || sc.y < -12 || sc.y > c.h + 12) continue

    const layer = pool.layer[i]
    const baseAlpha = pool.alpha[i] * lod
    if (baseAlpha <= 0.01) continue

    const roleSpec = PERSON_ROLE_BY_ID[pool.role[i]] ?? PERSON_ROLE_BY_ID[0]
    const torso = roleSpec.role === 'PAX' ? PAX_MUTED_PALETTE[pool.paletteIdx[i] % PAX_MUTED_PALETTE.length] : roleSpec.torsoHex
    const sway = Math.sin(pool.stridePhase[i]) * 0.14
    const heading = pool.heading[i] + sway

    g.globalAlpha = baseAlpha
    g.save()
    g.translate(sc.x, sc.y)
    g.rotate(heading)

    // Skylight interior silhouettes stay intentionally soft & muted (10–15% opacity)
    if (layer === PEOPLE_LAYER.SKYLIGHT) {
      g.fillStyle = '#0f172a'
      g.beginPath()
      g.ellipse(0, 0, sw * 0.65, sd * 0.85, 0, 0, TAU)
      g.fill()
      g.restore()
      continue
    }

    if (drawShadow) {
      g.fillStyle = shadowColor
      g.beginPath()
      g.ellipse(0.65, 0.75, sw * 0.56, sd * 0.62, 0, 0, TAU)
      g.fill()
    }

    // Top-down shoulder pill (0.55 m × 0.25 m)
    g.fillStyle = torso
    g.beginPath()
    g.ellipse(0, 0, sw * 0.5, sd * 0.5, 0, 0, TAU)
    g.fill()

    // Dual-coded marshaller / wing-walker wands
    if (drawDetails && roleSpec.wands !== 'NONE') {
      g.fillStyle = roleSpec.wands === 'AMBER' ? '#fbbf24' : '#fb923c'
      const wl = Math.max(1.5, z * 0.34)
      const wt = Math.max(0.6, z * 0.09)
      g.fillRect(-sw * 0.58, -wl, wt, wl)
      g.fillRect(sw * 0.5, -wl, wt, wl)
    }

    // Centered head circle (0.22 m) with role-coded headgear
    g.fillStyle =
      roleSpec.headgear === 'HELMET'
        ? '#f8fafc'
        : roleSpec.headgear === 'HARDHAT'
          ? '#facc15'
          : roleSpec.headgear === 'CAP'
            ? '#f8fafc'
            : '#e2c2a3'
    g.beginPath()
    g.arc(0, 0, hr, 0, TAU)
    g.fill()

    if (drawDetails && roleSpec.headgear === 'HEADSET') {
      g.fillStyle = '#0f172a'
      g.fillRect(-hr * 1.25, -hr * 0.35, hr * 0.45, hr * 0.7)
      g.fillRect(hr * 0.8, -hr * 0.35, hr * 0.45, hr * 0.7)
    }

    g.restore()
  }
  g.restore()
}
