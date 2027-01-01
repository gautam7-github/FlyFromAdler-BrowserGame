import type { Aircraft } from '../../model/types'
import { getAircraftDoorsLocal, getAircraftServicePointsLocal } from '../../model/data/aircraft-doors'
import { getAirlineLivery } from '../../model/data/airlines'
import { dot, line, type Context } from './map'
import { localShadowOffset, type SolarState } from './day-night'

type WingTipType = 'RAKE' | 'SHARKLET' | 'SCIMITAR' | 'FENCE' | 'WINGLET' | 'NONE'
type CockpitStyle = 'ZORRO' | 'SUPER4' | 'RAKED' | 'HUMP4' | 'TWIN6B' | 'TWIN6A' | 'REGIONAL' | 'TURBOPROP'

interface AirframeSpec {
  engines: 1 | 2 | 4
  prop?: boolean
  rotor?: boolean
  rearEngines?: boolean
  tTail?: boolean
  hump?: boolean
  chevrons?: boolean
  satcom?: boolean
  bellyScale?: number
  flapCanoes: 0 | 2 | 3 | 4
  tip: WingTipType
  cockpit: CockpitStyle
  fuselageW: number   // fraction of length (kept before wingRootY for door test parser)
  wingSweep: number   // sweep aft at tip (fraction of length)
  wingRootY: number   // leading edge root offset from center (+y aft, fraction of length)
  wingRootChord: number
  wingTipChord: number
  tailSpan: number    // fraction of wingspan
  engineY: number     // fraction of length
  engineSpan: number[] // spanwise offsets (fraction of half-span)
  engineLen: number   // fraction of length
  engineWid: number   // fraction of length
  winglet?: boolean
}

const AIRFRAMES: Record<string, AirframeSpec> = {
  A388: {
    engines: 4, bellyScale: 1.28, satcom: true, flapCanoes: 4, tip: 'FENCE', cockpit: 'SUPER4',
    fuselageW: 0.115, wingSweep: 0.25, wingRootY: -0.14, wingRootChord: 0.27, wingTipChord: 0.065,
    tailSpan: 0.38, engineY: -0.02, engineSpan: [0.32, 0.59], engineLen: 0.105, engineWid: 0.048, winglet: true,
  },
  B744: {
    engines: 4, hump: true, bellyScale: 1.15, satcom: true, flapCanoes: 4, tip: 'WINGLET', cockpit: 'HUMP4',
    fuselageW: 0.095, wingSweep: 0.28, wingRootY: -0.14, wingRootChord: 0.24, wingTipChord: 0.046,
    tailSpan: 0.34, engineY: -0.02, engineSpan: [0.35, 0.65], engineLen: 0.098, engineWid: 0.044, winglet: true,
  },
  B748: {
    engines: 4, hump: true, chevrons: true, bellyScale: 1.15, satcom: true, flapCanoes: 4, tip: 'RAKE', cockpit: 'HUMP4',
    fuselageW: 0.09, wingSweep: 0.29, wingRootY: -0.14, wingRootChord: 0.23, wingTipChord: 0.042,
    tailSpan: 0.33, engineY: -0.02, engineSpan: [0.35, 0.65], engineLen: 0.096, engineWid: 0.044, winglet: false,
  },
  A346: {
    engines: 4, bellyScale: 1.14, satcom: true, flapCanoes: 4, tip: 'FENCE', cockpit: 'TWIN6A',
    fuselageW: 0.078, wingSweep: 0.24, wingRootY: -0.12, wingRootChord: 0.19, wingTipChord: 0.042,
    tailSpan: 0.32, engineY: -0.03, engineSpan: [0.31, 0.6], engineLen: 0.09, engineWid: 0.04, winglet: true,
  },
  B77W: {
    engines: 2, bellyScale: 1.18, satcom: true, flapCanoes: 4, tip: 'RAKE', cockpit: 'TWIN6B',
    fuselageW: 0.088, wingSweep: 0.24, wingRootY: -0.13, wingRootChord: 0.21, wingTipChord: 0.048,
    tailSpan: 0.34, engineY: -0.04, engineSpan: [0.33], engineLen: 0.105, engineWid: 0.052, winglet: false,
  },
  B772: {
    engines: 2, bellyScale: 1.16, satcom: true, flapCanoes: 3, tip: 'NONE', cockpit: 'TWIN6B',
    fuselageW: 0.098, wingSweep: 0.24, wingRootY: -0.13, wingRootChord: 0.22, wingTipChord: 0.05,
    tailSpan: 0.35, engineY: -0.04, engineSpan: [0.34], engineLen: 0.11, engineWid: 0.054, winglet: false,
  },
  B788: {
    engines: 2, chevrons: true, bellyScale: 1.18, satcom: true, flapCanoes: 3, tip: 'RAKE', cockpit: 'RAKED',
    fuselageW: 0.1, wingSweep: 0.26, wingRootY: -0.13, wingRootChord: 0.21, wingTipChord: 0.042,
    tailSpan: 0.35, engineY: -0.04, engineSpan: [0.34], engineLen: 0.105, engineWid: 0.05, winglet: false,
  },
  B789: {
    engines: 2, chevrons: true, bellyScale: 1.18, satcom: true, flapCanoes: 3, tip: 'RAKE', cockpit: 'RAKED',
    fuselageW: 0.092, wingSweep: 0.26, wingRootY: -0.13, wingRootChord: 0.2, wingTipChord: 0.04,
    tailSpan: 0.34, engineY: -0.04, engineSpan: [0.34], engineLen: 0.1, engineWid: 0.048, winglet: false,
  },
  B78X: {
    engines: 2, chevrons: true, bellyScale: 1.18, satcom: true, flapCanoes: 3, tip: 'RAKE', cockpit: 'RAKED',
    fuselageW: 0.086, wingSweep: 0.26, wingRootY: -0.13, wingRootChord: 0.19, wingTipChord: 0.038,
    tailSpan: 0.33, engineY: -0.04, engineSpan: [0.34], engineLen: 0.095, engineWid: 0.046, winglet: false,
  },
  B763: {
    engines: 2, bellyScale: 1.08, flapCanoes: 3, tip: 'WINGLET', cockpit: 'TWIN6B',
    fuselageW: 0.092, wingSweep: 0.22, wingRootY: -0.12, wingRootChord: 0.19, wingTipChord: 0.046,
    tailSpan: 0.36, engineY: -0.03, engineSpan: [0.34], engineLen: 0.1, engineWid: 0.046, winglet: true,
  },
  A359: {
    engines: 2, bellyScale: 1.2, satcom: true, flapCanoes: 3, tip: 'SHARKLET', cockpit: 'ZORRO',
    fuselageW: 0.09, wingSweep: 0.25, wingRootY: -0.13, wingRootChord: 0.2, wingTipChord: 0.042,
    tailSpan: 0.33, engineY: -0.04, engineSpan: [0.33], engineLen: 0.102, engineWid: 0.048, winglet: true,
  },
  A35K: {
    engines: 2, bellyScale: 1.2, satcom: true, flapCanoes: 3, tip: 'SHARKLET', cockpit: 'ZORRO',
    fuselageW: 0.084, wingSweep: 0.25, wingRootY: -0.13, wingRootChord: 0.19, wingTipChord: 0.04,
    tailSpan: 0.33, engineY: -0.04, engineSpan: [0.33], engineLen: 0.098, engineWid: 0.046, winglet: true,
  },
  A333: {
    engines: 2, bellyScale: 1.15, satcom: true, flapCanoes: 3, tip: 'FENCE', cockpit: 'TWIN6A',
    fuselageW: 0.09, wingSweep: 0.23, wingRootY: -0.13, wingRootChord: 0.2, wingTipChord: 0.046,
    tailSpan: 0.33, engineY: -0.04, engineSpan: [0.33], engineLen: 0.098, engineWid: 0.046, winglet: true,
  },
  A339: {
    engines: 2, bellyScale: 1.15, satcom: true, flapCanoes: 3, tip: 'SHARKLET', cockpit: 'ZORRO',
    fuselageW: 0.09, wingSweep: 0.24, wingRootY: -0.13, wingRootChord: 0.2, wingTipChord: 0.042,
    tailSpan: 0.33, engineY: -0.04, engineSpan: [0.33], engineLen: 0.1, engineWid: 0.048, winglet: true,
  },
  A321: {
    engines: 2, bellyScale: 1.12, satcom: true, flapCanoes: 3, tip: 'FENCE', cockpit: 'TWIN6A',
    fuselageW: 0.09, wingSweep: 0.2, wingRootY: -0.11, wingRootChord: 0.17, wingTipChord: 0.045,
    tailSpan: 0.35, engineY: -0.03, engineSpan: [0.33], engineLen: 0.095, engineWid: 0.044, winglet: true,
  },
  A21N: {
    engines: 2, bellyScale: 1.14, satcom: true, flapCanoes: 3, tip: 'SHARKLET', cockpit: 'TWIN6A',
    fuselageW: 0.09, wingSweep: 0.2, wingRootY: -0.11, wingRootChord: 0.17, wingTipChord: 0.045,
    tailSpan: 0.35, engineY: -0.03, engineSpan: [0.33], engineLen: 0.098, engineWid: 0.047, winglet: true,
  },
  A320: {
    engines: 2, bellyScale: 1.12, satcom: true, flapCanoes: 3, tip: 'FENCE', cockpit: 'TWIN6A',
    fuselageW: 0.105, wingSweep: 0.21, wingRootY: -0.11, wingRootChord: 0.19, wingTipChord: 0.05,
    tailSpan: 0.36, engineY: -0.03, engineSpan: [0.33], engineLen: 0.105, engineWid: 0.048, winglet: true,
  },
  A20N: {
    engines: 2, bellyScale: 1.12, satcom: true, flapCanoes: 3, tip: 'SHARKLET', cockpit: 'TWIN6A',
    fuselageW: 0.105, wingSweep: 0.21, wingRootY: -0.11, wingRootChord: 0.19, wingTipChord: 0.05,
    tailSpan: 0.36, engineY: -0.03, engineSpan: [0.33], engineLen: 0.108, engineWid: 0.052, winglet: true,
  },
  A319: {
    engines: 2, bellyScale: 1.1, flapCanoes: 3, tip: 'FENCE', cockpit: 'TWIN6A',
    fuselageW: 0.114, wingSweep: 0.21, wingRootY: -0.11, wingRootChord: 0.2, wingTipChord: 0.052,
    tailSpan: 0.37, engineY: -0.03, engineSpan: [0.33], engineLen: 0.11, engineWid: 0.05, winglet: true,
  },
  B738: {
    engines: 2, bellyScale: 1.06, flapCanoes: 3, tip: 'WINGLET', cockpit: 'TWIN6B',
    fuselageW: 0.098, wingSweep: 0.22, wingRootY: -0.11, wingRootChord: 0.185, wingTipChord: 0.044,
    tailSpan: 0.36, engineY: -0.04, engineSpan: [0.32], engineLen: 0.105, engineWid: 0.046, winglet: true,
  },
  B38M: {
    engines: 2, chevrons: true, bellyScale: 1.08, satcom: true, flapCanoes: 3, tip: 'SCIMITAR', cockpit: 'TWIN6B',
    fuselageW: 0.098, wingSweep: 0.22, wingRootY: -0.11, wingRootChord: 0.185, wingTipChord: 0.044,
    tailSpan: 0.36, engineY: -0.04, engineSpan: [0.32], engineLen: 0.108, engineWid: 0.049, winglet: true,
  },
  B739: {
    engines: 2, bellyScale: 1.08, flapCanoes: 3, tip: 'WINGLET', cockpit: 'TWIN6B',
    fuselageW: 0.092, wingSweep: 0.22, wingRootY: -0.11, wingRootChord: 0.175, wingTipChord: 0.042,
    tailSpan: 0.36, engineY: -0.04, engineSpan: [0.32], engineLen: 0.1, engineWid: 0.044, winglet: true,
  },
  B752: {
    engines: 2, bellyScale: 1.08, flapCanoes: 3, tip: 'WINGLET', cockpit: 'TWIN6B',
    fuselageW: 0.082, wingSweep: 0.21, wingRootY: -0.11, wingRootChord: 0.165, wingTipChord: 0.04,
    tailSpan: 0.37, engineY: -0.03, engineSpan: [0.33], engineLen: 0.095, engineWid: 0.042, winglet: true,
  },
  E190: {
    engines: 2, bellyScale: 1.06, flapCanoes: 2, tip: 'RAKE', cockpit: 'REGIONAL',
    fuselageW: 0.088, wingSweep: 0.18, wingRootY: -0.1, wingRootChord: 0.165, wingTipChord: 0.046,
    tailSpan: 0.37, engineY: -0.02, engineSpan: [0.33], engineLen: 0.095, engineWid: 0.042, winglet: true,
  },
  E75L: {
    engines: 2, bellyScale: 1.06, flapCanoes: 2, tip: 'RAKE', cockpit: 'REGIONAL',
    fuselageW: 0.096, wingSweep: 0.18, wingRootY: -0.1, wingRootChord: 0.175, wingTipChord: 0.048,
    tailSpan: 0.38, engineY: -0.02, engineSpan: [0.33], engineLen: 0.1, engineWid: 0.044, winglet: true,
  },
  CRJ9: {
    engines: 2, rearEngines: true, tTail: true, flapCanoes: 2, tip: 'WINGLET', cockpit: 'REGIONAL',
    fuselageW: 0.078, wingSweep: 0.19, wingRootY: -0.04, wingRootChord: 0.145, wingTipChord: 0.042,
    tailSpan: 0.34, engineY: 0.28, engineSpan: [0.16], engineLen: 0.11, engineWid: 0.036, winglet: true,
  },
  DH8D: {
    engines: 2, prop: true, tTail: true, flapCanoes: 0, tip: 'NONE', cockpit: 'TURBOPROP',
    fuselageW: 0.086, wingSweep: 0.03, wingRootY: -0.1, wingRootChord: 0.125, wingTipChord: 0.065,
    tailSpan: 0.32, engineY: -0.12, engineSpan: [0.27], engineLen: 0.14, engineWid: 0.038,
  },
  AT76: {
    engines: 2, prop: true, tTail: true, flapCanoes: 0, tip: 'NONE', cockpit: 'TURBOPROP',
    fuselageW: 0.096, wingSweep: 0.02, wingRootY: -0.08, wingRootChord: 0.13, wingTipChord: 0.068,
    tailSpan: 0.34, engineY: -0.1, engineSpan: [0.28], engineLen: 0.135, engineWid: 0.04,
  },
  C56X: {
    engines: 2, rearEngines: true, tTail: true, flapCanoes: 0, tip: 'WINGLET', cockpit: 'REGIONAL',
    fuselageW: 0.108, wingSweep: 0.15, wingRootY: -0.04, wingRootChord: 0.18, wingTipChord: 0.06,
    tailSpan: 0.38, engineY: 0.24, engineSpan: [0.19], engineLen: 0.13, engineWid: 0.045, winglet: true,
  },
  C510: {
    engines: 2, rearEngines: true, tTail: true, flapCanoes: 0, tip: 'NONE', cockpit: 'REGIONAL',
    fuselageW: 0.115, wingSweep: 0.12, wingRootY: -0.04, wingRootChord: 0.18, wingTipChord: 0.065,
    tailSpan: 0.4, engineY: 0.24, engineSpan: [0.2], engineLen: 0.135, engineWid: 0.048,
  },
  C172: {
    engines: 1, prop: true, flapCanoes: 0, tip: 'NONE', cockpit: 'REGIONAL',
    fuselageW: 0.132, wingSweep: 0.02, wingRootY: -0.14, wingRootChord: 0.2, wingTipChord: 0.15,
    tailSpan: 0.34, engineY: -0.45, engineSpan: [0], engineLen: 0.08, engineWid: 0.06,
  },
  H135: {
    engines: 2, rotor: true, flapCanoes: 0, tip: 'NONE', cockpit: 'REGIONAL',
    fuselageW: 0.19, wingSweep: 0, wingRootY: -0.12, wingRootChord: 0.18, wingTipChord: 0.08,
    tailSpan: 0.28, engineY: -0.05, engineSpan: [0], engineLen: 0.1, engineWid: 0.08,
  },
  AW139: {
    engines: 2, rotor: true, flapCanoes: 0, tip: 'NONE', cockpit: 'REGIONAL',
    fuselageW: 0.18, wingSweep: 0, wingRootY: -0.1, wingRootChord: 0.2, wingTipChord: 0.09,
    tailSpan: 0.3, engineY: -0.04, engineSpan: [0], engineLen: 0.12, engineWid: 0.09,
  },
  S92: {
    engines: 2, rotor: true, flapCanoes: 0, tip: 'NONE', cockpit: 'REGIONAL',
    fuselageW: 0.175, wingSweep: 0, wingRootY: -0.1, wingRootChord: 0.22, wingTipChord: 0.1,
    tailSpan: 0.32, engineY: -0.04, engineSpan: [0], engineLen: 0.13, engineWid: 0.1,
  },
}

/**
 * Ultra-detailed top-down CAD aircraft renderer modelled on standard
 * airliner Airport Planning Manual planforms:
 *   - Cylindrical 3D fuselage shading, nose radome dielectric seam, APU exhaust soot cone
 *   - Contoured wing-body belly fairing, leading-edge chrome slats, fuel tank boxes, spoiler & flap lines
 *   - Streamlined flap-track canoes, raked/sharklet/scimitar/fence wingtips, static wicks
 *   - Pylons, metallic fan intake lips, exhaust cones, serrated noise chevrons, 6-blade turboprops
 *   - Per-type cockpit glazing (wrap-around mask, upper-deck hump, 4-pane superheavy, raked glass)
 *   - SATCOM radomes, VHF antennas, overwing exits, cabin windows, and synced L1/L2 doors
 *   - Solid grounded rendering (parked airframes never bleed stop-bar markings through hulls)
 *
 * Strictly read-only on SimState / Aircraft.
 */
export function paintAircraftModel(
  g: Context,
  x: number,
  y: number,
  a: Aircraft,
  scale: number,
  now: number,
  accentColor: string,
  picked: boolean,
  quiet: boolean,
  night: boolean,
  solar?: SolarState
) {
  const spec = AIRFRAMES[a.type] ?? AIRFRAMES.A320
  const livery = getAirlineLivery(a.callsign)
  const hiDetail = scale >= 0.45
  const ultraDetail = scale >= 0.9

  const len = Math.max(15, a.length * scale)
  const span = Math.max(14, a.span * scale)
  const halfLen = len * 0.5
  const halfSpan = span * 0.5
  const fuseW = Math.max(2.6, len * spec.fuselageW)
  const halfFuse = fuseW * 0.5

  const wingRootY = len * spec.wingRootY
  const wingRootChord = len * spec.wingRootChord
  const wingTipY = wingRootY + len * spec.wingSweep
  const wingTipChord = len * spec.wingTipChord
  const tailHalfSpan = halfSpan * spec.tailSpan

  g.save()
  g.translate(x, y)
  g.rotate(a.heading)

  // World-space sun drop shadow rotated into aircraft frame so every plane shares one sun.
  const altScale = a.z > 0 ? Math.min(2.6, 0.8 + a.z * 0.0022) : 0.42
  const sunSh = solar ? localShadowOffset(solar, a.heading, altScale, a.z > 0 ? 22 : 6) : null
  const shDx = sunSh ? sunSh.dx : (a.z > 0 ? Math.min(20, 4 + a.z * 0.02) : 2.0) * 0.85
  const shDy = sunSh ? sunSh.dy : (a.z > 0 ? Math.min(20, 4 + a.z * 0.02) : 2.0) * 1.05
  const shAlpha = sunSh ? (a.z > 0 ? sunSh.alpha * 0.62 : sunSh.alpha * 1.05) : a.z > 0 ? 0.22 : 0.4

  if (spec.rotor) {
    // Dedicated top-down rotorcraft silhouette (skids, teardrop cabin, tail boom, spinning main rotor).
    const rotorR = Math.max(8.5, halfSpan * 1.02)
    const hubY = -halfLen * 0.12
    const spin = a.gs > 0.2 || a.z > 0 ? (now * 18) % (Math.PI * 2) : 0.45
    // Drop shadow aligned to world sun vector
    if (shAlpha > 0.005) {
      g.save()
      g.translate(shDx, shDy)
      g.fillStyle = `rgba(0,0,0,${Math.min(0.42, shAlpha).toFixed(3)})`
      g.beginPath()
      g.arc(0, hubY, rotorR * 0.92, 0, Math.PI * 2)
      g.fill()
      g.restore()
    }
    // Landing skids
    g.strokeStyle = '#334155'
    g.lineWidth = Math.max(1.2, 0.9 * scale)
    g.beginPath()
    g.moveTo(-halfFuse * 1.15, -halfLen * 0.56)
    g.lineTo(-halfFuse * 1.15, halfLen * 0.06)
    g.moveTo(halfFuse * 1.15, -halfLen * 0.56)
    g.lineTo(halfFuse * 1.15, halfLen * 0.06)
    g.stroke()
    // Tail boom & horizontal stabilizers
    g.fillStyle = livery.fuselage
    g.strokeStyle = quiet ? '#475569' : '#0f172a'
    g.lineWidth = Math.max(0.9, 0.55 * scale)
    g.beginPath()
    g.moveTo(-halfFuse * 0.45, halfLen * 0.08)
    g.lineTo(-halfFuse * 0.2, halfLen * 0.94)
    g.lineTo(halfFuse * 0.2, halfLen * 0.94)
    g.lineTo(halfFuse * 0.45, halfLen * 0.08)
    g.closePath()
    g.fill()
    g.stroke()
    g.fillStyle = livery.tail
    g.fillRect(-halfFuse * 1.15, halfLen * 0.72, halfFuse * 2.3, halfLen * 0.14)
    // Teardrop cabin fuselage
    g.fillStyle = livery.fuselage
    g.beginPath()
    g.ellipse(0, -halfLen * 0.18, halfFuse * 1.08, halfLen * 0.42, 0, 0, Math.PI * 2)
    g.fill()
    g.stroke()
    // Cockpit glass & livery stripe
    g.fillStyle = '#1e293b'
    g.beginPath()
    g.ellipse(0, -halfLen * 0.36, halfFuse * 0.82, halfLen * 0.19, 0, Math.PI, Math.PI * 2)
    g.fill()
    g.fillStyle = livery.tail
    g.fillRect(-halfFuse * 0.45, -halfLen * 0.04, halfFuse * 0.9, halfLen * 0.28)
    // Rotor blur disc + 4 blades
    g.strokeStyle = a.gs > 0.2 || a.z > 0 ? 'rgba(226,232,240,0.42)' : 'rgba(15,23,42,0.22)'
    g.lineWidth = 1
    g.beginPath()
    g.arc(0, hubY, rotorR, 0, Math.PI * 2)
    g.stroke()
    g.strokeStyle = '#1f2937'
    g.lineWidth = Math.max(1.5, 0.85 * scale)
    for (let i = 0; i < 4; i++) {
      const ang = spin + (i * Math.PI) / 2
      g.beginPath()
      g.moveTo(0, hubY)
      g.lineTo(Math.cos(ang) * rotorR, hubY + Math.sin(ang) * rotorR)
      g.stroke()
    }
    g.fillStyle = livery.accent
    g.beginPath()
    g.arc(0, hubY, Math.max(1.8, halfFuse * 0.35), 0, Math.PI * 2)
    g.fill()
    if (picked) {
      g.strokeStyle = accentColor
      g.lineWidth = 1.6
      g.beginPath()
      g.arc(0, hubY, rotorR + 4, 0, Math.PI * 2)
      g.stroke()
    }
    g.restore()
    return
  }

  // 1. World-space sun drop shadow (altitude-responsive, independent of aircraft heading)
  if (shAlpha > 0.005) {
    g.save()
    g.translate(shDx, shDy)
    g.fillStyle = `rgba(0, 0, 0, ${Math.min(0.42, shAlpha).toFixed(3)})`
    g.beginPath()
    g.moveTo(0, wingRootY)
    g.lineTo(halfSpan, wingTipY)
    g.lineTo(halfSpan, wingTipY + wingTipChord)
    g.lineTo(0, wingRootY + wingRootChord)
    g.lineTo(-halfSpan, wingTipY + wingTipChord)
    g.lineTo(-halfSpan, wingTipY)
    g.closePath()
    g.roundRect(-halfFuse, -halfLen, fuseW, len, halfFuse)
    g.fill()
    g.restore()
  }

  // 2. Landing / Taxi Headlight Cones
  const lightsOn =
    !quiet &&
    (a.state === 'TAXI_OUT' ||
      a.state === 'TAXI_IN' ||
      a.state === 'LINE_UP' ||
      a.state === 'TAKEOFF_ROLL' ||
      a.state === 'FINAL' ||
      a.state === 'FLARE' ||
      a.state === 'ROLLOUT')
  if (lightsOn && len >= 18) {
    const beamLen = a.state === 'TAKEOFF_ROLL' || a.state === 'FINAL' || a.state === 'FLARE' ? len * 1.45 : len * 0.85
    const beamSpread = beamLen * 0.30
    g.fillStyle = night ? 'rgba(255, 248, 214, 0.14)' : 'rgba(255, 248, 214, 0.06)'
    g.beginPath()
    g.moveTo(-halfFuse * 0.38, -halfLen)
    g.lineTo(-beamSpread, -halfLen - beamLen)
    g.lineTo(beamSpread, -halfLen - beamLen)
    g.lineTo(halfFuse * 0.38, -halfLen)
    g.closePath()
    g.fill()
    g.fillStyle = night ? 'rgba(255, 248, 214, 0.20)' : 'rgba(255, 248, 214, 0.08)'
    g.beginPath()
    g.moveTo(-halfFuse * 0.30, -halfLen)
    g.lineTo(-beamSpread * 0.56, -halfLen - beamLen * 0.58)
    g.lineTo(beamSpread * 0.56, -halfLen - beamLen * 0.58)
    g.lineTo(halfFuse * 0.30, -halfLen)
    g.closePath()
    g.fill()
  }

  // Keep parked airframes opaque & grounded (subtle saturation cue only via lighting, no ghosting)
  if (quiet) g.globalAlpha = 0.96

  // 3. Underwing / Rear-Mounted Engines with Pylons, Intake Lips, Exhaust Cones & Chevrons
  const engLen = Math.max(2.6, len * spec.engineLen)
  const engWid = Math.max(1.5, len * spec.engineWid)
  const drawEngines = () => {
    for (const frac of spec.engineSpan) {
      const ex = halfSpan * frac
      // Forward-mounted high-bypass turbofan nacelle on BR8M variant
      const fwdShift = a.type === 'B38M' ? -engLen * 0.34 : -engLen * 0.22
      const ey = spec.rearEngines ? len * spec.engineY : wingRootY + (wingTipY - wingRootY) * frac + fwdShift
      for (const side of [-1, 1]) {
        const px = side * ex
        // Pylon strut attaching nacelle to wing spar / aft fuselage
        g.fillStyle = '#475569'
        if (spec.rearEngines) {
          g.fillRect(Math.min(0, px), ey - engWid * 0.22, Math.abs(px), engWid * 0.44)
        } else {
          g.fillRect(px - engWid * 0.18, ey + engLen * 0.1, engWid * 0.36, engLen * 0.56)
        }

        // Turbine exhaust tailcone (aft of nacelle)
        g.fillStyle = '#334155'
        g.beginPath()
        g.moveTo(px - engWid * 0.34, ey + engLen * 0.42)
        g.lineTo(px + engWid * 0.34, ey + engLen * 0.42)
        g.lineTo(px + engWid * 0.12, ey + engLen * 0.72)
        g.lineTo(px - engWid * 0.12, ey + engLen * 0.72)
        g.closePath()
        g.fill()

        // Main cowling with flat cylindrical shading bands (zero gradient allocation per frame)
        g.fillStyle = livery.engine
        g.strokeStyle = '#1e293b'
        g.lineWidth = Math.max(0.45, scale * 0.28)
        g.beginPath()
        g.roundRect(px - engWid * 0.5, ey - engLen * 0.48, engWid, engLen * 0.94, engWid * 0.42)
        g.fill()
        g.fillStyle = 'rgba(15, 23, 42, 0.22)'
        g.fillRect(px - engWid * 0.48, ey - engLen * 0.42, engWid * 0.24, engLen * 0.82)
        g.fillStyle = 'rgba(255, 255, 255, 0.22)'
        g.fillRect(px - engWid * 0.08, ey - engLen * 0.42, engWid * 0.28, engLen * 0.82)
        g.stroke()

        // Brushed-aluminum or airline-accented intake lip + dark compressor face
        g.fillStyle = livery.engineLip ?? '#cbd5e1'
        g.fillRect(px - engWid * 0.44, ey - engLen * 0.5, engWid * 0.88, Math.max(0.65, engLen * 0.14))
        g.fillStyle = '#0f172a'
        g.fillRect(px - engWid * 0.34, ey - engLen * 0.5, engWid * 0.68, Math.max(0.5, engLen * 0.1))

        // Thrust-reverser cowl seam & serrated noise chevrons
        if (hiDetail) {
          line(g, px - engWid * 0.48, ey + engLen * 0.08, px + engWid * 0.48, ey + engLen * 0.08, '#0f172a88', 0.45)
          if (spec.chevrons) {
            g.fillStyle = '#94a3b8'
            for (let c = -2; c <= 2; c++) {
              const cx = px + c * engWid * 0.16
              g.beginPath()
              g.moveTo(cx - engWid * 0.07, ey + engLen * 0.42)
              g.lineTo(cx, ey + engLen * 0.53)
              g.lineTo(cx + engWid * 0.07, ey + engLen * 0.42)
              g.closePath()
              g.fill()
            }
          }
        }

        // 6-Blade turboprop disc & spinner cone (HV80 / TR74)
        if (spec.prop) {
          const propW = Math.max(3.8, engWid * 2.95)
          const propY = ey - engLen * 0.56
          g.fillStyle = '#1e293b'
          g.beginPath()
          g.moveTo(px - engWid * 0.25, ey - engLen * 0.48)
          g.lineTo(px, propY - engWid * 0.32)
          g.lineTo(px + engWid * 0.25, ey - engLen * 0.48)
          g.closePath()
          g.fill()
          if (a.beacon) {
            const spin = (now * 28 + side) % Math.PI
            g.strokeStyle = 'rgba(226, 232, 240, 0.58)'
            g.lineWidth = Math.max(1.1, scale * 0.55)
            g.beginPath()
            g.moveTo(px - propW * 0.5, propY)
            g.lineTo(px + propW * 0.5, propY)
            g.stroke()
            if (Math.sin(spin) > 0) {
              g.strokeStyle = 'rgba(255, 255, 255, 0.34)'
              g.beginPath()
              g.moveTo(px - propW * 0.34, propY - 0.6)
              g.lineTo(px + propW * 0.34, propY + 0.6)
              g.stroke()
            }
          } else {
            // Static feathered blades visible when parked!
            g.strokeStyle = '#334155'
            g.lineWidth = Math.max(0.8, scale * 0.42)
            for (const ang of [0.18, 1.22, 2.26]) {
              const bx = Math.cos(ang) * propW * 0.5
              const by = Math.sin(ang) * propW * 0.14
              g.beginPath()
              g.moveTo(px - bx, propY - by)
              g.lineTo(px + bx, propY + by)
              g.stroke()
            }
          }
        }
      }
    }
  }
  if (!spec.rearEngines) drawEngines()

  // 4. Swept Main Wings (compound root + optional raked wingtip sweep, solid tone with crisp specular strip)
  const drawWingHalf = (side: -1 | 1) => {
    const k = spec.tip === 'RAKE' ? 0.84 : 1
    const kneeX = side * halfSpan * k
    const kneeY = wingRootY + (wingTipY - wingRootY) * (spec.tip === 'RAKE' ? 0.72 : k)
    const kneeChord = wingRootChord + (wingTipChord - wingRootChord) * (spec.tip === 'RAKE' ? 0.72 : k)
    // Reset wing base fill & outline on each half so starboard wingtip color never bleeds onto port wing!
    g.fillStyle = livery.wing
    g.strokeStyle = '#334155'
    g.lineWidth = Math.max(0.55, scale * 0.35)
    g.beginPath()
    g.moveTo(0, wingRootY)
    if (spec.tip === 'RAKE') {
      g.lineTo(kneeX, kneeY)
      g.lineTo(side * halfSpan, wingTipY + wingTipChord * 0.32)
      g.lineTo(side * halfSpan, wingTipY + wingTipChord * 0.96)
      g.lineTo(kneeX, kneeY + kneeChord)
    } else {
      g.lineTo(side * halfSpan, wingTipY)
      g.lineTo(side * halfSpan, wingTipY + wingTipChord)
    }
    g.lineTo(0, wingRootY + wingRootChord)
    g.closePath()
    g.fill()
    g.stroke()

    // Brushed metallic leading-edge slat / anti-ice strip
    if (hiDetail) {
      g.strokeStyle = 'rgba(241, 245, 249, 0.78)'
      g.lineWidth = Math.max(0.7, scale * 0.55)
      g.beginPath()
      g.moveTo(side * halfFuse, wingRootY + (wingTipY - wingRootY) * (halfFuse / halfSpan))
      if (spec.tip === 'RAKE') {
        g.lineTo(kneeX, kneeY)
        g.lineTo(side * halfSpan, wingTipY + wingTipChord * 0.32)
      } else {
        g.lineTo(side * halfSpan, wingTipY)
      }
      g.stroke()
    }

    // Center fuel-box / wing spar shading panel + Fowler flap/spoiler/aileron seams
    if (len >= 20) {
      const boxOuter = side * halfSpan * 0.62
      const boxLE = wingRootY + (wingTipY - wingRootY) * 0.62
      const boxTE = wingRootY + wingRootChord + (wingTipY + wingTipChord - (wingRootY + wingRootChord)) * 0.62
      g.fillStyle = 'rgba(51, 65, 85, 0.14)'
      g.beginPath()
      g.moveTo(side * halfFuse * 0.95, wingRootY + wingRootChord * 0.24)
      g.lineTo(boxOuter, boxLE + wingTipChord * 0.35)
      g.lineTo(boxOuter, boxTE - wingTipChord * 0.38)
      g.lineTo(side * halfFuse * 0.95, wingRootY + wingRootChord * 0.74)
      g.closePath()
      g.fill()

      // Flap & aileron hinge line
      line(
        g,
        side * halfFuse * 1.05,
        wingRootY + wingRootChord * 0.74,
        side * halfSpan * 0.92,
        wingTipY + wingTipChord * 0.7,
        'rgba(30, 41, 59, 0.48)',
        0.55
      )
      // Spoiler bays (inboard/outboard segments)
      if (ultraDetail) {
        for (let sp = 0; sp < 4; sp++) {
          const f0 = 0.16 + sp * 0.12
          const f1 = f0 + 0.095
          const sy0 = wingRootY + wingRootChord * 0.68 + (wingTipY + wingTipChord * 0.68 - (wingRootY + wingRootChord * 0.68)) * f0
          const sy1 = wingRootY + wingRootChord * 0.68 + (wingTipY + wingTipChord * 0.68 - (wingRootY + wingRootChord * 0.68)) * f1
          line(g, side * halfSpan * f0, sy0, side * halfSpan * f1, sy1, 'rgba(30, 41, 59, 0.35)', 0.45)
        }
      }
    }

    // Streamlined underwing Flap Track Canoes protruding aft of trailing edge!
    if (spec.flapCanoes > 0 && hiDetail) {
      g.fillStyle = '#94a3b8'
      g.strokeStyle = '#334155'
      g.lineWidth = 0.4
      for (let i = 0; i < spec.flapCanoes; i++) {
        const f = spec.flapCanoes === 2 ? 0.28 + i * 0.22 : 0.19 + (i / (spec.flapCanoes - 1)) * 0.46
        const cx = side * halfSpan * f
        const teY = wingRootY + wingRootChord + (wingTipY + wingTipChord - (wingRootY + wingRootChord)) * f
        const cLen = Math.max(2.0, len * (0.048 - i * 0.005))
        const cWid = Math.max(0.65, cLen * 0.28)
        g.beginPath()
        g.roundRect(cx - cWid * 0.5, teY - cLen * 0.35, cWid, cLen, cWid * 0.45)
        g.fill()
        g.stroke()
      }
    }

    // Distinct Wingtip Signature (Sharklet, Fence, Split-Scimitar, Winglet) in real airline color
    if (len >= 20 && spec.tip !== 'NONE' && spec.tip !== 'RAKE') {
      g.fillStyle = livery.wingtip ?? livery.tail
      if (spec.tip === 'SHARKLET') {
        g.beginPath()
        g.moveTo(side * (halfSpan - 1.6), wingTipY)
        g.lineTo(side * (halfSpan + 0.8), wingTipY + wingTipChord * 0.55)
        g.lineTo(side * (halfSpan + 0.3), wingTipY + wingTipChord * 1.15)
        g.lineTo(side * (halfSpan - 1.6), wingTipY + wingTipChord)
        g.closePath()
        g.fill()
      } else if (spec.tip === 'SCIMITAR') {
        g.fillStyle = livery.wingtip ?? livery.tailAccent
        g.beginPath()
        g.moveTo(side * (halfSpan - 1.3), wingTipY - 0.3)
        g.lineTo(side * (halfSpan + 1.0), wingTipY + wingTipChord * 0.45)
        g.lineTo(side * (halfSpan + 0.6), wingTipY + wingTipChord * 1.2)
        g.lineTo(side * (halfSpan - 1.3), wingTipY + wingTipChord)
        g.closePath()
        g.fill()
      } else if (spec.tip === 'FENCE') {
        g.fillRect(side > 0 ? halfSpan - 1.3 : -halfSpan, wingTipY - 0.3, 1.3, Math.max(2.0, wingTipChord + 0.6))
      } else {
        g.fillRect(side > 0 ? halfSpan - 1.1 : -halfSpan, wingTipY, 1.1, Math.max(1.8, wingTipChord))
      }
    }
  }

  g.fillStyle = livery.wing
  g.strokeStyle = '#334155'
  g.lineWidth = Math.max(0.55, scale * 0.35)
  drawWingHalf(1)
  drawWingHalf(-1)

  if (spec.rearEngines) drawEngines()

  // 5. Horizontal Tailplane (Stabilizer) with elevator trim seam
  const tailY = halfLen * 0.63
  const tailTipY = tailY + len * (spec.tTail ? 0.11 : 0.135)
  const tailChord = len * 0.11
  g.fillStyle = livery.wing
  g.strokeStyle = '#334155'
  g.lineWidth = Math.max(0.5, scale * 0.3)
  g.beginPath()
  g.moveTo(0, tailY)
  g.lineTo(tailHalfSpan, tailTipY)
  g.lineTo(tailHalfSpan, tailTipY + tailChord * 0.55)
  g.lineTo(0, tailY + tailChord)
  g.lineTo(-tailHalfSpan, tailTipY + tailChord * 0.55)
  g.lineTo(-tailHalfSpan, tailTipY)
  g.closePath()
  g.fill()
  g.stroke()
  if (hiDetail) {
    line(g, 0, tailY + tailChord * 0.68, tailHalfSpan * 0.94, tailTipY + tailChord * 0.38, 'rgba(30,41,59,0.45)', 0.45)
    line(g, 0, tailY + tailChord * 0.68, -tailHalfSpan * 0.94, tailTipY + tailChord * 0.38, 'rgba(30,41,59,0.45)', 0.45)
  }

  // 5b. Aerodynamic Wing-Body Belly Fairing (blended contour beneath wing root!)
  if (hiDetail && !spec.prop) {
    const bScale = spec.bellyScale ?? 1.08
    g.fillStyle = livery.wing
    g.strokeStyle = '#47556988'
    g.lineWidth = 0.45
    g.beginPath()
    g.ellipse(0, wingRootY + wingRootChord * 0.48, halfFuse * bScale, wingRootChord * 0.72, 0, 0, Math.PI * 2)
    g.fill()
    g.stroke()
  }

  // 6. Fuselage Cylinder with clipped cross-width shading bands (zero gradient allocation per frame)
  g.fillStyle = livery.fuselage
  g.strokeStyle = picked ? accentColor : '#2c3a47'
  g.lineWidth = picked ? 1.4 : Math.max(0.6, scale * 0.36)
  g.beginPath()
  g.moveTo(0, -halfLen)
  g.quadraticCurveTo(halfFuse * 1.04, -halfLen + fuseW * 0.88, halfFuse, -halfLen + fuseW * 1.68)
  g.lineTo(halfFuse, halfLen * 0.56)
  g.quadraticCurveTo(halfFuse * 0.72, halfLen * 0.88, 0, halfLen)
  g.quadraticCurveTo(-halfFuse * 0.72, halfLen * 0.88, -halfFuse, halfLen * 0.56)
  g.lineTo(-halfFuse, -halfLen + fuseW * 1.68)
  g.quadraticCurveTo(-halfFuse * 1.04, -halfLen + fuseW * 0.88, 0, -halfLen)
  g.closePath()
  g.fill()
  // Overlay subtle cylindrical shading bands inside fuselage silhouette
  g.save()
  g.clip()
  g.fillStyle = 'rgba(100, 116, 139, 0.20)'
  g.fillRect(-halfFuse, -halfLen, halfFuse * 0.36, len)
  g.fillRect(halfFuse * 0.64, -halfLen, halfFuse * 0.36, len)
  g.fillStyle = 'rgba(255, 255, 255, 0.32)'
  g.fillRect(-halfFuse * 0.22, -halfLen, halfFuse * 0.44, len)
  g.restore()
  g.stroke()

  // Dielectric nose radome seam arc
  if (hiDetail) {
    g.strokeStyle = 'rgba(51, 65, 85, 0.38)'
    g.lineWidth = 0.45
    g.beginPath()
    g.arc(0, -halfLen + fuseW * 0.46, halfFuse * 0.72, Math.PI * 1.15, Math.PI * 1.85)
    g.stroke()
  }

  // Quad-jet upper-deck hump contour
  if (spec.hump && len >= 20) {
    g.fillStyle = 'rgba(255, 255, 255, 0.28)'
    g.strokeStyle = 'rgba(51, 65, 85, 0.28)'
    g.lineWidth = 0.45
    g.beginPath()
    g.roundRect(-halfFuse * 0.68, -halfLen + fuseW * 0.75, fuseW * 0.68, len * 0.28, halfFuse * 0.5)
    g.fill()
    g.stroke()
  }

  // Distinctive aft fuselage wrap / sweep / chevron / faceted geometric tail
  if (livery.aftWrap && len >= 18) {
    g.fillStyle = livery.aftWrap
    if (livery.aftStyle === 'CHEVRON') {
      g.beginPath()
      g.moveTo(-halfFuse * 0.94, halfLen * 0.46)
      g.lineTo(0, halfLen * 0.34)
      g.lineTo(halfFuse * 0.94, halfLen * 0.46)
      g.lineTo(halfFuse * 0.8, halfLen * 0.74)
      g.lineTo(-halfFuse * 0.8, halfLen * 0.74)
      g.closePath()
      g.fill()
    } else if (livery.aftStyle === 'FACETS') {
      g.fillRect(-halfFuse * 0.94, halfLen * 0.36, fuseW * 0.94, halfLen * 0.38)
      g.fillStyle = livery.tailAccent
      g.beginPath()
      g.moveTo(-halfFuse * 0.9, halfLen * 0.44)
      g.lineTo(0, halfLen * 0.34)
      g.lineTo(halfFuse * 0.3, halfLen * 0.56)
      g.closePath()
      g.fill()
      g.fillStyle = livery.tail
      g.beginPath()
      g.moveTo(halfFuse * 0.9, halfLen * 0.46)
      g.lineTo(0, halfLen * 0.6)
      g.lineTo(halfFuse * 0.5, halfLen * 0.72)
      g.closePath()
      g.fill()
    } else if (livery.aftStyle === 'SWEEP') {
      g.beginPath()
      g.moveTo(-halfFuse * 0.94, halfLen * 0.24)
      g.quadraticCurveTo(0, halfLen * 0.42, halfFuse * 0.94, halfLen * 0.24)
      g.lineTo(halfFuse * 0.84, halfLen * 0.76)
      g.lineTo(-halfFuse * 0.84, halfLen * 0.76)
      g.closePath()
      g.fill()
    } else {
      g.fillRect(-halfFuse * 0.94, halfLen * 0.38, fuseW * 0.94, halfLen * 0.36)
    }
  }

  // Forward airline title/crown accent stripe (identifies carrier directly from top-down!)
  if (livery.crownStripe && len >= 22) {
    g.fillStyle = livery.crownStripe
    g.globalAlpha *= 0.85
    g.fillRect(-halfFuse * 0.9, -halfLen * 0.46, fuseW * 0.14, len * 0.18)
    g.fillRect(halfFuse * 0.76, -halfLen * 0.46, fuseW * 0.14, len * 0.18)
    g.globalAlpha = quiet ? 0.96 : 1
  }

  // Airline accent cheatline / livery band
  if (livery.cheatline && len >= 18) {
    g.fillStyle = livery.cheatline
    g.fillRect(-halfFuse * 0.94, halfLen * 0.34, fuseW * 0.94, Math.max(1.2, len * 0.032))
  }

  // Dorsal fuselage details at medium/high zoom: passenger window strips, SATCOM blister, overwing exits, APU cone
  if (hiDetail) {
    // SATCOM Wi-Fi radome teardrop blister on crown
    if (spec.satcom) {
      g.fillStyle = '#e2e8f0'
      g.strokeStyle = '#64748b'
      g.lineWidth = 0.38
      g.beginPath()
      g.ellipse(0, len * 0.14, Math.max(0.7, fuseW * 0.16), Math.max(1.4, len * 0.026), 0, 0, Math.PI * 2)
      g.fill()
      g.stroke()
    }
    // Overwing emergency exit hatches (port & starboard)
    g.strokeStyle = 'rgba(30, 41, 59, 0.48)'
    g.lineWidth = 0.42
    for (const side of [-1, 1]) {
      g.strokeRect(
        side > 0 ? halfFuse * 0.68 : -halfFuse * 0.92,
        wingRootY + wingRootChord * 0.34,
        fuseW * 0.12,
        Math.max(1.0, len * 0.024)
      )
    }
    // Tailcone APU exhaust pipe & subtle soot tint
    g.fillStyle = '#1e293b'
    g.beginPath()
    g.arc(0, halfLen * 0.97, Math.max(0.6, fuseW * 0.11), 0, Math.PI * 2)
    g.fill()
  }

  // Tiny passenger cabin window beads on close zoom
  if (ultraDetail) {
    g.fillStyle = night ? 'rgba(254, 240, 138, 0.72)' : 'rgba(15, 23, 42, 0.42)'
    const winStart = -halfLen + fuseW * 2.1
    const winEnd = halfLen * 0.46
    const step = Math.max(2.0, len * 0.036)
    for (let wy = winStart; wy < winEnd; wy += step) {
      g.fillRect(-halfFuse * 0.94, wy, 0.55, 0.85)
      g.fillRect(halfFuse * 0.94 - 0.55, wy, 0.55, 0.85)
    }
    // Dorsal VHF blade antennas
    g.fillStyle = '#475569'
    g.fillRect(-0.35, -halfLen * 0.25, 0.7, 2.0)
    g.fillRect(-0.35, halfLen * 0.28, 0.7, 1.8)
  }

  // 6a. Type-Specific Cockpit Glazing (wrap-around mask, raccoon mask, upper-deck hump, etc.)
  const glassY = -halfLen + fuseW * (spec.hump ? 0.92 : 0.72)
  if (spec.cockpit === 'ZORRO' || livery.raccoonMask) {
    g.fillStyle = '#090d16'
    g.beginPath()
    g.ellipse(0, glassY + fuseW * 0.1, halfFuse * 0.82, fuseW * 0.26, 0, Math.PI, Math.PI * 2)
    g.quadraticCurveTo(halfFuse * 0.72, glassY + fuseW * 0.4, 0, glassY + fuseW * 0.18)
    g.quadraticCurveTo(-halfFuse * 0.72, glassY + fuseW * 0.4, -halfFuse * 0.82, glassY + fuseW * 0.1)
    g.closePath()
    g.fill()
    g.strokeStyle = '#38bdf844'
    g.lineWidth = 0.4
    g.stroke()
  } else {
    g.fillStyle = '#0f172a'
    g.beginPath()
    g.moveTo(0, glassY - fuseW * 0.2)
    g.quadraticCurveTo(halfFuse * 0.8, glassY, halfFuse * 0.7, glassY + fuseW * 0.36)
    g.lineTo(0, glassY + fuseW * 0.16)
    g.lineTo(-halfFuse * 0.7, glassY + fuseW * 0.36)
    g.quadraticCurveTo(-halfFuse * 0.8, glassY, 0, glassY - fuseW * 0.2)
    g.closePath()
    g.fill()
    if (ultraDetail) {
      // Crisp cockpit center pillar + window pane mullions
      g.strokeStyle = livery.fuselage
      g.lineWidth = 0.38
      line(g, 0, glassY - fuseW * 0.18, 0, glassY + fuseW * 0.16, livery.fuselage, 0.38)
      line(g, -halfFuse * 0.36, glassY - fuseW * 0.06, -halfFuse * 0.42, glassY + fuseW * 0.28, livery.fuselage, 0.32)
      line(g, halfFuse * 0.36, glassY - fuseW * 0.06, halfFuse * 0.42, glassY + fuseW * 0.28, livery.fuselage, 0.32)
    }
  }

  // 6b. Real-World Port-Side Passenger Boarding Doors (L1 / L2 — synced with stands.ts!)
  if (len >= 12) {
    const doors = getAircraftDoorsLocal(a.type, len)
    const doorOpen =
      a.state === 'PARKED_AT_STAND' &&
      ['DEBOARDING', 'GROUND_SERVICING', 'FUEL_DELAY', 'FUEL_SPILL', 'DISPATCH_WAIT', 'SERVICE_CLEAR', 'BOARDING_AND_LOAD'].includes(
        a.rampStage ?? ''
      )
    const doorH = Math.max(1.5, Math.min(2.8, len * 0.042))
    const doorW = Math.max(0.7, Math.min(1.5, fuseW * 0.24))
    for (const d of doors) {
      g.fillStyle = doorOpen ? '#fef3c7' : '#334155'
      g.strokeStyle = doorOpen ? '#10b981' : '#0f172a'
      g.lineWidth = Math.max(0.35, scale * 0.22)
      g.beginPath()
      g.roundRect(d.x - 0.12, d.y - doorH * 0.5, doorW, doorH, 0.35)
      g.fill()
      g.stroke()
      if (doorOpen) {
        g.fillStyle = '#34d399'
        g.fillRect(d.x - 0.42, d.y - doorH * 0.32, 0.32, doorH * 0.64)
      }
    }

    // 6c. Starboard Service Doors, Cargo Hatches & Utility Panels driven by live turnaroundJobs
    const svc = getAircraftServicePointsLocal(a.type, len, a.span || len * 0.95)
    const jobs = a.turnaroundJobs
    const isRoleActive = (roles: readonly string[]): boolean => {
      if (a.state !== 'PARKED_AT_STAND') return false
      if (jobs && jobs.length > 0) {
        return jobs.some(j => roles.includes(j.role) && j.state === 'ACTIVE')
      }
      return ['GROUND_SERVICING', 'FUEL_DELAY', 'FUEL_SPILL'].includes(a.rampStage ?? '')
    }
    const caterOpen = isRoleActive(['CATERING'])
    const cargoOpen = isRoleActive(['BAGGAGE', 'CARGO'])
    const fuelOpen = isRoleActive(['FUEL'])
    const waterOpen = isRoleActive(['WATER'])
    const lavOpen = isRoleActive(['LAV'])
    const hatchLw = Math.max(0.32, scale * 0.2)
    for (const pt of svc.points) {
      if (pt.id === 'R1' || pt.id === 'R2') {
        g.fillStyle = caterOpen ? '#fef3c7' : '#334155'
        g.strokeStyle = caterOpen ? '#f59e0b' : '#0f172a'
        g.lineWidth = hatchLw
        g.beginPath()
        g.roundRect(pt.x - doorW + 0.12, pt.y - doorH * 0.46, doorW, doorH * 0.92, 0.3)
        g.fill()
        g.stroke()
      } else if (pt.id === 'FWD_CARGO' || pt.id === 'AFT_CARGO' || pt.id === 'BULK_CARGO') {
        const ch = pt.id === 'BULK_CARGO' ? doorH * 0.7 : doorH * 1.05
        const cw = Math.max(0.65, doorW * 0.92)
        g.fillStyle = cargoOpen ? '#fef3c7' : '#475569'
        g.strokeStyle = cargoOpen ? '#0ea5e9' : '#0f172a'
        g.lineWidth = hatchLw
        g.beginPath()
        g.roundRect(pt.x - cw + 0.1, pt.y - ch * 0.5, cw, ch, 0.25)
        g.fill()
        g.stroke()
      } else if (pt.id === 'FUEL') {
        if (fuelOpen || a.fuelSpillActive) {
          dot(g, pt.x, pt.y, Math.max(0.65, doorW * 0.65), a.fuelSpillActive ? '#ef4444' : '#f59e0b')
        }
      } else if (pt.id === 'WATER' && waterOpen) {
        dot(g, pt.x, pt.y, Math.max(0.55, doorW * 0.5), '#38bdf8')
      } else if (pt.id === 'LAV' && lavOpen) {
        dot(g, pt.x, pt.y, Math.max(0.55, doorW * 0.5), '#a78bfa')
      }
    }
  }

  // 7. Vertical Tail Fin (two-tone airline livery, rudder hinge, world-aligned cast shadow)
  const finLen = len * 0.23
  const finWid = Math.max(1.4, fuseW * 0.29)
  const finSh = solar ? localShadowOffset(solar, a.heading, 0.22, 3.2) : { dx: finWid * 0.45, dy: 0, alpha: 0.24 }
  if (finSh.alpha > 0.005) {
    g.fillStyle = `rgba(0, 0, 0, ${Math.min(0.32, finSh.alpha).toFixed(3)})`
    g.fillRect(-finWid * 0.5 + finSh.dx, halfLen * 0.52 + finSh.dy, finWid * 1.15, finLen * 0.92)
  }
  g.fillStyle = livery.tail
  g.strokeStyle = '#1e293b'
  g.lineWidth = 0.45
  g.beginPath()
  g.roundRect(-finWid * 0.5, halfLen * 0.52, finWid, finLen, finWid * 0.42)
  g.fill()
  g.stroke()
  g.fillStyle = livery.tailAccent
  g.fillRect(-finWid * 0.42, halfLen * 0.52 + finLen * 0.42, finWid * 0.84, Math.max(1.2, finLen * 0.24))

  // 8. Exterior Aviation Lighting (Red/Green Nav, Double-Flash Strobes, Dorsal Anti-Collision Beacon)
  if (!quiet) {
    const navR = Math.max(1.0, Math.min(2.2, scale * 0.95))
    dot(g, -halfSpan, wingTipY + wingTipChord * 0.25, navR, '#ef4444')
    dot(g, halfSpan, wingTipY + wingTipChord * 0.25, navR, '#22c55e')
    const strobeActive = a.z > 0 || a.state === 'TAKEOFF_ROLL' || a.state === 'LINE_UP' || a.state === 'ROLLOUT'
    const phase = (now + (a.id.charCodeAt(a.id.length - 1) || 0) * 0.17) % 1.4
    if (strobeActive && (phase < 0.08 || (phase > 0.16 && phase < 0.24))) {
      dot(g, -halfSpan, wingTipY + wingTipChord * 0.7, navR * 1.7, '#ffffff')
      dot(g, halfSpan, wingTipY + wingTipChord * 0.7, navR * 1.7, '#ffffff')
    }
    if (a.beacon && (now % 1.25) < 0.22) {
      dot(g, 0, -len * 0.06, Math.max(1.3, navR * 1.25), '#ff3b30')
    }
  }

  g.restore()
}
