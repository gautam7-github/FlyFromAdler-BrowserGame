import { mixHex, type SolarState } from './day-night'

type Context = CanvasRenderingContext2D
const TAU = Math.PI * 2

/** Deterministic FNV-style float in [0, 1) — zero Math.random(), zero flicker. */
function hash01(seed: number): number {
  let x = (seed * 374761393 + 668265263) | 0
  x = ((x ^ (x >> 13)) * 1274126177) | 0
  return ((x ^ (x >> 16)) >>> 0) / 4294967296
}

function drawTreeCluster(
  g: Context,
  cx: number,
  cy: number,
  r: number,
  seed: number,
  shadowCol: string,
  darkCol: string,
  midCol: string,
  hiCol: string,
) {
  const lobes = 4 + Math.floor(hash01(seed + 1) * 3)
  // Soft directional SE ground shadow
  g.fillStyle = shadowCol
  g.beginPath()
  g.arc(cx + r * 0.34, cy + r * 0.38, r * 1.02, 0, TAU)
  g.fill()
  // Base dark canopy silhouette
  g.fillStyle = darkCol
  g.beginPath()
  for (let i = 0; i < lobes; i++) {
    const a = (i / lobes) * TAU + hash01(seed + i * 7) * 0.65
    const ox = Math.cos(a) * r * (0.28 + hash01(seed + i * 11) * 0.22)
    const oy = Math.sin(a) * r * (0.28 + hash01(seed + i * 13) * 0.22)
    const lr = r * (0.52 + hash01(seed + i * 17) * 0.22)
    g.moveTo(cx + ox + lr, cy + oy)
    g.arc(cx + ox, cy + oy, lr, 0, TAU)
  }
  g.fill()
  // Mid foliage crown
  g.fillStyle = midCol
  g.beginPath()
  g.arc(cx - r * 0.08, cy - r * 0.08, r * 0.72, 0, TAU)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + hash01(seed + 40 + i) * 0.8
    const ox = Math.cos(a) * r * 0.26 - r * 0.08
    const oy = Math.sin(a) * r * 0.26 - r * 0.08
    g.moveTo(cx + ox + r * 0.44, cy + oy)
    g.arc(cx + ox, cy + oy, r * 0.44, 0, TAU)
  }
  g.fill()
  // Sunlit NW crown highlight
  g.fillStyle = hiCol
  g.beginPath()
  g.arc(cx - r * 0.26, cy - r * 0.26, r * 0.36, 0, TAU)
  g.fill()
}

function drawWetlandPond(
  g: Context,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  d: number,
  df: number,
  tac: boolean,
) {
  const bankCol = tac ? '#182421' : mixHex(mixHex('#141f1c', '#6e7652', d), '#3b4232', df * 0.4)
  const reedCol = tac ? '#1c3326' : mixHex(mixHex('#14281d', '#587842', d), '#36452e', df * 0.42)
  const shallowCol = tac ? '#113042' : mixHex(mixHex('#0d2433', '#3f96a6', d), '#2a4d5f', df * 0.4)
  const deepCol = tac ? '#0a2030' : mixHex(mixHex('#071724', '#1d5d7a', d), '#193246', df * 0.42)
  const glintCol = tac ? 'rgba(148,210,232,0.12)' : d > 0.35 ? 'rgba(220,248,255,0.28)' : 'rgba(140,196,224,0.1)'

  const traceOrganic = (scaleX: number, scaleY: number) => {
    const pts = 18
    g.beginPath()
    for (let i = 0; i <= pts; i++) {
      const a = (i / pts) * TAU
      const wobble = 0.88 + hash01(seed + (i % pts) * 19) * 0.24
      const x = cx + Math.cos(a) * rx * scaleX * wobble
      const y = cy + Math.sin(a) * ry * scaleY * wobble
      if (i === 0) g.moveTo(x, y)
      else g.lineTo(x, y)
    }
    g.closePath()
  }

  // Mud/sedge rim -> shallow shelf -> deep basin -> specular sheen
  g.fillStyle = bankCol
  traceOrganic(1.16, 1.18)
  g.fill()
  g.fillStyle = shallowCol
  traceOrganic(1.0, 1.0)
  g.fill()
  g.fillStyle = deepCol
  traceOrganic(0.68, 0.66)
  g.fill()

  // Subtle surface ripple glint streaks
  g.strokeStyle = glintCol
  g.lineWidth = Math.max(2.5, rx * 0.025)
  for (let i = -2; i <= 2; i++) {
    const gy = cy + i * ry * 0.22
    const gw = rx * (0.28 + hash01(seed + 70 + i * 3) * 0.26)
    g.beginPath()
    g.moveTo(cx - gw * 0.6 + i * 8, gy)
    g.lineTo(cx + gw * 0.5 + i * 8, gy)
    g.stroke()
  }

  // Reed/marsh clumps ringing edges
  g.fillStyle = reedCol
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * TAU + hash01(seed + 90 + i) * 0.4
    if (hash01(seed + 110 + i) < 0.35) continue
    const px = cx + Math.cos(a) * rx * 1.02
    const py = cy + Math.sin(a) * ry * 1.02
    g.beginPath()
    g.arc(px, py, Math.max(10, Math.min(rx, ry) * 0.14), 0, TAU)
    g.fill()
  }
}

function drawOffshoreIslet(
  g: Context,
  cx: number,
  cy: number,
  rx: number,
  ry: number,
  seed: number,
  solar: SolarState,
  z: number,
) {
  const d = solar.daylight, df = solar.duskFactor, tac = solar.tacticalDark
  const shoal = tac ? '#123346' : mixHex(mixHex('#0d2638', '#419cae', d), '#2a4f63', df * 0.42)
  const foam = tac ? 'rgba(148,210,232,0.14)' : d > 0.35 ? 'rgba(232,248,252,0.34)' : 'rgba(148,198,224,0.14)'
  const sand = tac ? '#2d312e' : mixHex(mixHex('#1d201d', '#c7ba97', d), '#6c6352', df * 0.42)
  const turf = tac ? '#14231d' : mixHex(mixHex('#0e1a15', '#527841', d), '#36432e', df * 0.42)
  const tShadow = 'rgba(0,0,0,0.28)'
  const tDark = tac ? '#0d1a16' : mixHex(mixHex('#08120e', '#2f4e29', d), '#222d20', df * 0.4)
  const tMid = tac ? '#132620' : mixHex(mixHex('#0d1c16', '#466f38', d), '#2f3d28', df * 0.4)
  const tHi = tac ? '#1b352c' : mixHex(mixHex('#12241c', '#68934e', d), '#455437', df * 0.38)

  const organic = (sx: number, sy: number) => {
    const n = 16
    g.beginPath()
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * TAU
      const w = 0.8 + hash01(seed + (i % n) * 23) * 0.36
      const px = cx + Math.cos(a) * rx * sx * w
      const py = cy + Math.sin(a) * ry * sy * w
      if (i === 0) g.moveTo(px, py)
      else g.lineTo(px, py)
    }
    g.closePath()
  }

  g.fillStyle = shoal
  organic(1.42, 1.48)
  g.fill()
  g.strokeStyle = foam
  g.lineWidth = Math.max(12, 1.6 / z)
  organic(1.14, 1.18)
  g.stroke()
  g.fillStyle = sand
  organic(1.0, 1.0)
  g.fill()
  g.fillStyle = turf
  organic(0.76, 0.72)
  g.fill()

  // Clustered coastal pines on the islet interior
  const count = Math.min(10, Math.max(3, Math.floor((rx * ry) / 48000)))
  for (let i = 0; i < count; i++) {
    const ang = hash01(seed + 200 + i * 5) * TAU
    const dist = hash01(seed + 240 + i * 7) * 0.48
    const tx = cx + Math.cos(ang) * rx * dist
    const ty = cy + Math.sin(ang) * ry * dist
    drawTreeCluster(g, tx, ty, 32 + hash01(seed + 300 + i) * 24, seed + i * 31, tShadow, tDark, tMid, tHi)
  }
}

function drawVesselWake(g: Context, x: number, y: number, heading: number, len: number, solar: SolarState, z: number) {
  const tac = solar.tacticalDark, d = solar.daylight
  const hull = tac ? '#2d3b46' : d > 0.35 ? '#3b4a56' : '#24313c'
  const deck = tac ? '#405361' : d > 0.35 ? '#b35542' : '#583834'
  const wakeCol = tac ? 'rgba(148,210,232,0.16)' : d > 0.35 ? 'rgba(232,248,255,0.38)' : 'rgba(155,205,232,0.16)'

  g.save()
  g.translate(x, y)
  g.rotate(heading)
  // Trailing V-wake foam behind stern
  g.strokeStyle = wakeCol
  g.lineWidth = Math.max(10, 1.4 / z)
  g.beginPath()
  g.moveTo(-len * 0.45, -len * 0.1)
  g.lineTo(-len * 3.1, -len * 0.85)
  g.moveTo(-len * 0.45, len * 0.1)
  g.lineTo(-len * 3.1, len * 0.85)
  g.stroke()
  g.lineWidth = Math.max(5, 0.9 / z)
  g.beginPath()
  g.moveTo(-len * 0.45, 0)
  g.lineTo(-len * 2.1, 0)
  g.stroke()
  // Hull silhouette + cargo deck + white bridge house
  g.fillStyle = hull
  g.beginPath()
  g.moveTo(len * 0.55, 0)
  g.quadraticCurveTo(len * 0.32, -len * 0.14, -len * 0.45, -len * 0.12)
  g.lineTo(-len * 0.5, len * 0.12)
  g.quadraticCurveTo(len * 0.32, len * 0.14, len * 0.55, 0)
  g.closePath()
  g.fill()
  g.fillStyle = deck
  g.fillRect(-len * 0.25, -len * 0.08, len * 0.52, len * 0.16)
  g.fillStyle = d > 0.35 && !tac ? '#f1f5f9' : '#94a3b8'
  g.fillRect(-len * 0.4, -len * 0.09, len * 0.12, len * 0.18)
  g.restore()
}

/** Layers deep ocean bathymetry, wave crests, offshore islets, distant mainland shore, and ships. */
export function paintEstuaryWaterAndCoast(
  g: Context,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  fr: number,
  z: number,
  solar: SolarState,
) {
  const d = solar.daylight, df = solar.duskFactor, tac = solar.tacticalDark
  const oceanDeep = tac ? '#071420' : mixHex(mixHex('#05101b', '#174966', d), '#14273a', df * 0.45)
  const oceanMid = tac ? '#0b2234' : mixHex(mixHex('#081b2b', '#23698a', d), '#1c374f', df * 0.45)
  const oceanShallow = tac ? '#12364a' : mixHex(mixHex('#0e2b3d', '#3ea0b4', d), '#285266', df * 0.42)
  const oceanRim = tac ? '#19465a' : mixHex(mixHex('#12374a', '#63bcc6', d), '#326377', df * 0.38)
  const foamColor = tac ? 'rgba(155,218,236,0.20)' : d > 0.35 ? 'rgba(235,250,255,0.44)' : 'rgba(155,205,230,0.20)'

  // Stratified radial ocean gradient for rich depth off the island shelf (guarded for minimal test canvases).
  const grad = typeof g.createRadialGradient === 'function' ? g.createRadialGradient(0, 0, 1800, 0, 0, 18000) : null
  if (grad && typeof grad.addColorStop === 'function') {
    grad.addColorStop(0, oceanMid)
    grad.addColorStop(0.55, oceanDeep)
    grad.addColorStop(1, tac ? '#050d16' : mixHex('#030912', '#10344b', d))
    g.fillStyle = grad
  } else {
    g.fillStyle = oceanDeep
  }
  g.fillRect(-32000, -32000, 64000, 64000)

  // Multi-frequency choppy wave crests + sunlit shimmer glints.
  g.save()
  const waveCol = tac ? 'rgba(128,188,218,0.09)' : d > 0.35 ? 'rgba(210,242,252,0.18)' : 'rgba(116,168,200,0.09)'
  g.strokeStyle = waveCol
  g.lineWidth = Math.max(7, 0.9 / z)
  for (let wy = -12500; wy <= 12500; wy += 440) {
    g.beginPath()
    for (let wx = -15000; wx <= 15000; wx += 720) {
      const wave =
        Math.sin((wx + wy * 0.65) * 0.00095) * 58 +
        Math.cos((wx * 0.4 - wy) * 0.0018) * 28
      if (wx === -15000) g.moveTo(wx, wy + wave)
      else g.lineTo(wx, wy + wave)
    }
    g.stroke()
  }
  // Short sparkling crest highlights scattered deterministically
  g.strokeStyle = tac ? 'rgba(170,224,242,0.11)' : d > 0.35 ? 'rgba(255,255,255,0.28)' : 'rgba(180,220,240,0.11)'
  g.lineWidth = Math.max(5, 0.8 / z)
  for (let i = 0; i < 160; i++) {
    const sx = (hash01(i * 17 + 3) - 0.5) * 22000
    const sy = (hash01(i * 29 + 7) - 0.5) * 14000
    if (sx > fx - 700 && sx < fx + fw + 700 && sy > fy - 700 && sy < fy + fh + 700) continue
    const len = 110 + hash01(i * 41) * 180
    g.beginPath()
    g.moveTo(sx - len * 0.5, sy)
    g.quadraticCurveTo(sx, sy - 14, sx + len * 0.5, sy)
    g.stroke()
  }
  g.restore()

  // Graded 3-tier coastal shoal shelf hugging the reclaimed island.
  for (const [pad, col] of [
    [920, oceanMid],
    [480, oceanShallow],
    [220, oceanRim],
  ] as const) {
    g.fillStyle = col
    g.beginPath()
    g.roundRect(fx - pad, fy - pad, fw + pad * 2, fh + pad * 2, fr + pad * 0.62)
    g.fill()
  }

  // Twin breaking surf lines around the seawall.
  g.strokeStyle = foamColor
  g.lineWidth = Math.max(22, 2.0 / z)
  g.setLineDash([140, 68, 70, 56])
  g.beginPath()
  g.roundRect(fx - 134, fy - 134, fw + 268, fh + 268, fr + 92)
  g.stroke()
  g.lineWidth = Math.max(10, 1.1 / z)
  g.setLineDash([65, 95])
  g.beginPath()
  g.roundRect(fx - 210, fy - 210, fw + 420, fh + 420, fr + 135)
  g.stroke()
  g.setLineDash([])

  // Natural offshore estuary sandbars & wooded islets (clear of final approaches).
  const islets: [number, number, number, number, number][] = [
    [-5650, -3450, 760, 320, 11],
    [-4800, 3550, 580, 260, 23],
    [5450, -3150, 820, 350, 37],
    [6100, 3200, 690, 290, 53],
    [-1950, -4150, 520, 210, 71],
    [2450, 3850, 640, 230, 89],
  ]
  for (const [ix, iy, rx, ry, seed] of islets) {
    drawOffshoreIslet(g, ix, iy, rx, ry, seed, solar, z)
  }

  // Distant southern mainland coastline anchoring the causeway bridge.
  const landTop = 5800
  const coastSand = tac ? '#292d2a' : mixHex(mixHex('#1a1d1a', '#cbbd98', d), '#6a604f', df * 0.42)
  const coastTurf = tac ? '#121f1a' : mixHex(mixHex('#0c1713', '#496b3c', d), '#323f2c', df * 0.42)
  g.fillStyle = oceanShallow
  g.beginPath()
  g.moveTo(-32000, 32000)
  for (let cx = -32000; cx <= 32000; cx += 1200) {
    const sy = landTop - 360 + Math.sin(cx * 0.00038) * 320 + Math.cos(cx * 0.00095) * 140
    g.lineTo(cx, sy)
  }
  g.lineTo(32000, 32000)
  g.closePath()
  g.fill()

  g.fillStyle = coastSand
  g.beginPath()
  g.moveTo(-32000, 32000)
  for (let cx = -32000; cx <= 32000; cx += 1200) {
    const sy = landTop + Math.sin(cx * 0.00038) * 320 + Math.cos(cx * 0.00095) * 140
    g.lineTo(cx, sy)
  }
  g.lineTo(32000, 32000)
  g.closePath()
  g.fill()

  g.fillStyle = coastTurf
  g.beginPath()
  g.moveTo(-32000, 32000)
  for (let cx = -32000; cx <= 32000; cx += 1200) {
    const sy = landTop + 170 + Math.sin(cx * 0.00038) * 320 + Math.cos(cx * 0.00095) * 140
    g.lineTo(cx, sy)
  }
  g.lineTo(32000, 32000)
  g.closePath()
  g.fill()

  // Deep-channel estuary shipping traffic well clear of the island & piers.
  drawVesselWake(g, -2200, -2950, 0.06, 260, solar, z)
  drawVesselWake(g, 2900, 2950, Math.PI + 0.08, 220, solar, z)
  drawVesselWake(g, -4300, 2450, -0.35, 140, solar, z)
}

/** Scattered armor-stone boulders along the riprap apron and northern breakwater. */
export function paintRiprapRocks(
  g: Context,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  solar: SolarState,
) {
  const d = solar.daylight, df = solar.duskFactor, tac = solar.tacticalDark
  const stoneDark = tac ? '#1e2830' : mixHex(mixHex('#12181d', '#495259', d), '#2d3238', df * 0.38)
  const stoneLight = tac ? '#35414c' : mixHex(mixHex('#20282f', '#899299', d), '#4f555c', df * 0.38)

  // Northern wave-break armor stones
  for (let x = fx - 240; x <= fx + fw + 240; x += 68) {
    const seed = Math.round(x * 0.3)
    const ox = (hash01(seed + 1) - 0.5) * 26
    const oy = (hash01(seed + 2) - 0.5) * 22
    const r = 12 + hash01(seed + 3) * 11
    g.fillStyle = stoneDark
    g.beginPath()
    g.arc(x + ox + 4, fy - 340 + oy + 4, r, 0, TAU)
    g.fill()
    g.fillStyle = stoneLight
    g.beginPath()
    g.arc(x + ox, fy - 340 + oy, r * 0.85, 0, TAU)
    g.fill()
  }

  // Island perimeter riprap stones (north & south embankments)
  for (const ry of [fy - 68, fy + fh + 68]) {
    for (let x = fx + 40; x <= fx + fw - 40; x += 110) {
      const s = Math.round(x + ry)
      g.fillStyle = hash01(s) > 0.45 ? stoneLight : stoneDark
      g.beginPath()
      g.arc(x, ry + (hash01(s + 5) - 0.5) * 18, 12 + hash01(s + 9) * 10, 0, TAU)
      g.fill()
    }
  }
}

/** Organic soil/clover texture patches, retention ponds, and lush perimeter shelterbelt trees. */
export function paintIslandNatureAndGround(
  g: Context,
  fx: number,
  fy: number,
  fw: number,
  fh: number,
  solar: SolarState,
) {
  const d = solar.daylight, df = solar.duskFactor, tac = solar.tacticalDark

  // Subtle organic turf/clover mottled patches across the island inside the clip.
  const patchDark = tac ? 'rgba(8,18,14,0.22)' : d > 0.35 ? 'rgba(42,68,30,0.16)' : 'rgba(6,16,12,0.20)'
  const patchWarm = tac ? 'rgba(26,46,36,0.18)' : d > 0.35 ? 'rgba(136,158,82,0.16)' : 'rgba(20,38,30,0.14)'
  for (let i = 0; i < 65; i++) {
    const px = fx + 80 + hash01(i * 13 + 101) * (fw - 160)
    const py = fy + 80 + hash01(i * 29 + 103) * (fh - 160)
    const rx = 140 + hash01(i * 37 + 107) * 260
    const ry = 80 + hash01(i * 43 + 109) * 150
    g.fillStyle = i % 2 === 0 ? patchDark : patchWarm
    g.beginPath()
    g.ellipse(px, py, rx, ry, hash01(i * 53) * Math.PI, 0, TAU)
    g.fill()
  }

  // Perimeter limestone service ring road accent (crisp embankment detail inside fence).
  const ringCol = tac ? 'rgba(58,72,82,0.42)' : d > 0.35 ? 'rgba(182,184,174,0.42)' : 'rgba(48,60,70,0.42)'
  g.strokeStyle = ringCol
  g.lineWidth = 22
  g.beginPath()
  g.roundRect(fx + 54, fy + 54, fw - 108, fh - 108, 145)
  g.stroke()

  // Safe stormwater retention ponds in wide grass zones clear of all ALDER runways/taxiways/stands.
  drawWetlandPond(g, 2940, -560, 210, 140, 501, d, df, tac)
  drawWetlandPond(g, 2910, 440, 195, 130, 607, d, df, tac)
  drawWetlandPond(g, -2960, 1460, 185, 86, 709, d, df, tac)
  drawWetlandPond(g, 2180, -1505, 165, 68, 811, d, df, tac)

  // Lush multi-layer shelterbelt tree groves along safe outer embankments & east meadow.
  const tShadow = tac ? 'rgba(0,0,0,0.34)' : 'rgba(12,24,14,0.28)'
  const tDark = tac ? '#0d1a16' : mixHex(mixHex('#07120e', '#2c4a26', d), '#202b1e', df * 0.4)
  const tMid = tac ? '#142820' : mixHex(mixHex('#0d1c16', '#466f37', d), '#313f29', df * 0.4)
  const tHi = tac ? '#1c382c' : mixHex(mixHex('#12251d', '#6d9b4f', d), '#4a5a3a', df * 0.38)

  // North seawall shelterbelt (y ∈ -1610..-1490, strictly clear of 08L/26R at -1300)
  for (let x = -3220; x <= 3180; x += 155) {
    if (x > 1950 && x < 2400) continue // clear of north-east pond
    const s = Math.round(x + 9999)
    if (hash01(s) < 0.18) continue
    drawTreeCluster(
      g,
      x + (hash01(s + 3) - 0.5) * 56,
      -1545 + (hash01(s + 7) - 0.5) * 62,
      26 + hash01(s + 11) * 20,
      s,
      tShadow, tDark, tMid, tHi,
    )
  }

  // South seawall shelterbelt (y ∈ +1395..+1595, strictly clear of 08R/26L at +1200)
  for (let x = -3220; x <= 3180; x += 150) {
    if (x > -240 && x < 160) continue // clear of causeway bridge road entry
    if (x < -2740) continue // clear of south-west pond
    const s = Math.round(x + 4444)
    if (hash01(s) < 0.16) continue
    drawTreeCluster(
      g,
      x + (hash01(s + 5) - 0.5) * 52,
      1495 + (hash01(s + 9) - 0.5) * 78,
      28 + hash01(s + 13) * 22,
      s,
      tShadow, tDark, tMid, tHi,
    )
  }

  // East coastal park meadow (x ∈ +2680..+3250, strictly east of N1/S1 at +2470)
  for (let i = 0; i < 38; i++) {
    const tx = 2690 + hash01(i * 19 + 901) * 540
    const ty = -1180 + hash01(i * 23 + 907) * 2360
    if (Math.hypot(tx - 2940, ty + 560) < 250 || Math.hypot(tx - 2910, ty - 440) < 235) continue
    drawTreeCluster(g, tx, ty, 24 + hash01(i * 31 + 911) * 24, i * 47 + 900, tShadow, tDark, tMid, tHi)
  }
}
