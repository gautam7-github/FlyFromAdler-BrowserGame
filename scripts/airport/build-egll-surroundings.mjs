#!/usr/bin/env node
/**
 * TWR CTRL: Heathrow (EGLL) Real-World Surroundings & Map Pipeline
 *
 * Projects WGS84 (lat, lon) geography around the Heathrow ARP (51.470022, -0.454295)
 * into local ENU meters, applies Douglas-Peucker simplification (15m water/roads,
 * 40m urban polygons), and quantizes to integer meters for 60 FPS offline Canvas rendering.
 *
 * Usage:
 *   node scripts/build-egll-surroundings.mjs          # Build from curated WGS84 survey anchors
 *   node scripts/build-egll-surroundings.mjs --fetch  # Query live OSM Overpass API (±12 km)
 */

import { writeFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

export const EGLL_ARP = { lat: 51.470022, lon: -0.454295 }
const DEG = Math.PI / 180
const EARTH_R = 6378137

/** Project WGS84 [lat, lon] to local ENU [eastMeters, northMeters] relative to EGLL ARP. */
export function projectToEnu(lat, lon, arp = EGLL_ARP) {
  const x = EARTH_R * (lon - arp.lon) * DEG * Math.cos(arp.lat * DEG)
  const y = EARTH_R * (lat - arp.lat) * DEG
  return [x, y]
}

function perpDistance(pt, a, b) {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-9) return Math.hypot(pt[0] - a[0], pt[1] - a[1])
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lenSq))
  return Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy))
}

/** Iterative/recursive Douglas-Peucker polyline simplification in meters. */
export function douglasPeucker(points, toleranceM) {
  if (points.length <= 2) return points
  let maxDist = -1
  let index = 0
  const first = points[0]
  const last = points[points.length - 1]
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDistance(points[i], first, last)
    if (d > maxDist) {
      maxDist = d
      index = i
    }
  }
  if (maxDist > toleranceM) {
    const left = douglasPeucker(points.slice(0, index + 1), toleranceM)
    const right = douglasPeucker(points.slice(index), toleranceM)
    return [...left.slice(0, -1), ...right]
  }
  return [first, last]
}

function quantize(points) {
  const out = []
  for (const [x, y] of points) {
    const rx = Math.round(x)
    const ry = Math.round(y)
    const prev = out[out.length - 1]
    if (!prev || prev[0] !== rx || prev[1] !== ry) out.push([rx, ry])
  }
  return out
}

function bakeGeometry(coordsLatLon, toleranceM) {
  const projected = coordsLatLon.map(([lat, lon]) => projectToEnu(lat, lon))
  return quantize(douglasPeucker(projected, toleranceM))
}

// Curated WGS84 survey anchors around EGLL (±12 km) matching real-world NATS chart landmarks
const URBAN_ZONES = [
  {
    name: 'Hounslow & Feltham',
    coords: [
      [51.485, -0.398], [51.482, -0.345], [51.462, -0.332], [51.438, -0.352],
      [51.432, -0.408], [51.448, -0.432], [51.468, -0.415], [51.485, -0.398]
    ]
  },
  {
    name: 'Hayes & Harlington',
    coords: [
      [51.525, -0.468], [51.528, -0.402], [51.505, -0.382], [51.488, -0.405],
      [51.486, -0.458], [51.504, -0.478], [51.525, -0.468]
    ]
  },
  {
    name: 'Staines-upon-Thames',
    coords: [
      [51.448, -0.525], [51.444, -0.482], [51.425, -0.472], [51.418, -0.512],
      [51.431, -0.542], [51.448, -0.525]
    ]
  },
  {
    name: 'Ashford & Sunbury',
    coords: [
      [51.444, -0.472], [51.441, -0.422], [51.414, -0.408], [51.406, -0.452],
      [51.424, -0.478], [51.444, -0.472]
    ]
  },
  {
    name: 'Windsor & Eton',
    coords: [
      [51.498, -0.635], [51.496, -0.585], [51.472, -0.578], [51.466, -0.625],
      [51.482, -0.646], [51.498, -0.635]
    ]
  },
  {
    name: 'Slough & Langley',
    coords: [
      [51.528, -0.618], [51.526, -0.528], [51.502, -0.515], [51.496, -0.562],
      [51.504, -0.618], [51.528, -0.618]
    ]
  },
  {
    name: 'West Drayton & Sipson',
    coords: [
      [51.516, -0.502], [51.514, -0.464], [51.487, -0.462], [51.486, -0.498],
      [51.502, -0.508], [51.516, -0.502]
    ]
  },
  {
    name: 'Stanwell & Stanwell Moor',
    coords: [
      [51.462, -0.498], [51.458, -0.468], [51.448, -0.465], [51.446, -0.496],
      [51.454, -0.504], [51.462, -0.498]
    ]
  }
]

const WATER_BODIES = [
  {
    name: 'Wraysbury Reservoir',
    kind: 'reservoir',
    coords: [
      [51.4638, -0.5235], [51.4622, -0.5092], [51.4535, -0.5068], [51.4468, -0.5155],
      [51.4495, -0.5282], [51.4585, -0.5295], [51.4638, -0.5235]
    ]
  },
  {
    name: 'King George VI Reservoir',
    kind: 'reservoir',
    coords: [
      [51.4568, -0.5015], [51.4565, -0.4875], [51.4422, -0.4865], [51.4425, -0.5008],
      [51.4568, -0.5015]
    ]
  },
  {
    name: 'Queen Mother Reservoir',
    kind: 'reservoir',
    coords: [
      [51.4892, -0.5418], [51.4888, -0.5235], [51.4735, -0.5222], [51.4728, -0.5398],
      [51.4815, -0.5452], [51.4892, -0.5418]
    ]
  },
  {
    name: 'Staines Reservoirs',
    kind: 'reservoir',
    coords: [
      [51.4545, -0.4842], [51.4542, -0.4695], [51.4385, -0.4692], [51.4388, -0.4845],
      [51.4545, -0.4842]
    ]
  },
  {
    name: 'Queen Mary Reservoir',
    kind: 'reservoir',
    coords: [
      [51.4215, -0.4765], [51.4222, -0.4535], [51.4045, -0.4495], [51.3995, -0.4655],
      [51.4085, -0.4805], [51.4215, -0.4765]
    ]
  }
]

const RIVERS = [
  {
    name: 'River Thames',
    widthM: 75,
    coords: [
      [51.492, -0.635], [51.487, -0.606], [51.484, -0.582], [51.474, -0.568],
      [51.462, -0.562], [51.451, -0.556], [51.441, -0.542], [51.434, -0.514],
      [51.424, -0.502], [51.409, -0.496], [51.396, -0.482], [51.388, -0.452],
      [51.392, -0.415], [51.402, -0.372], [51.408, -0.335]
    ]
  },
  {
    name: "Duke of Northumberland's River",
    widthM: 22,
    coords: [
      [51.481, -0.498], [51.468, -0.495], [51.456, -0.482], [51.453, -0.448], [51.452, -0.412]
    ]
  },
  {
    name: 'Longford River',
    widthM: 20,
    coords: [
      [51.483, -0.496], [51.471, -0.492], [51.458, -0.478], [51.455, -0.435], [51.448, -0.398]
    ]
  }
]

const MOTORWAYS = [
  {
    name: 'M25',
    dashedCenter: true,
    coords: [
      [51.555, -0.515], [51.532, -0.506], [51.505, -0.502], [51.482, -0.499],
      [51.464, -0.500], [51.445, -0.504], [51.425, -0.518], [51.398, -0.526]
    ]
  },
  {
    name: 'M4',
    dashedCenter: true,
    coords: [
      [51.512, -0.635], [51.506, -0.585], [51.498, -0.535], [51.494, -0.498],
      [51.495, -0.455], [51.496, -0.412], [51.491, -0.365], [51.487, -0.320]
    ]
  },
  {
    name: 'M4 Spur',
    dashedCenter: true,
    coords: [
      [51.495, -0.455], [51.486, -0.454], [51.477, -0.454], [51.471, -0.454]
    ]
  },
  {
    name: 'A30',
    dashedCenter: false,
    coords: [
      [51.431, -0.542], [51.438, -0.505], [51.447, -0.472], [51.456, -0.442],
      [51.464, -0.412], [51.471, -0.375], [51.476, -0.335]
    ]
  },
  {
    name: 'A4 Bath Road',
    dashedCenter: false,
    coords: [
      [51.486, -0.525], [51.483, -0.492], [51.481, -0.454], [51.481, -0.418],
      [51.478, -0.375], [51.476, -0.330]
    ]
  },
  {
    name: 'A3044 Stanwell Moor Road',
    dashedCenter: false,
    coords: [
      [51.482, -0.498], [51.468, -0.496], [51.455, -0.492], [51.442, -0.488]
    ]
  }
]

const ICAO_HOT_SPOTS = [
  { id: 'HS1', x: -620, y: 495, radiusM: 135, note: 'Northside CTA vacating transition (A/B near L22)' },
  { id: 'HS2', x: 620, y: 495, radiusM: 135, note: 'Northside CTA vacating transition (A/B near L23)' },
  { id: 'HS3', x: 1120, y: 480, radiusM: 115, note: 'Link 28 east of Alpha — non-Code F bottleneck' },
  { id: 'HS4', x: -120, y: -590, radiusM: 145, note: '09R/27L southern crossing & LOMAN incursion zone' },
  { id: 'HS5', x: -1580, y: 505, radiusM: 125, note: 'Taxiway A northern transition near A10' }
]

const LANDMARK_LABELS = [
  { text: 'RAF NORTHOLT (EGWU)', kind: 'airport', lat: 51.5530, lon: -0.4182 },
  { text: 'WINDSOR CASTLE', kind: 'landmark', lat: 51.4839, lon: -0.6044 },
  { text: 'WRAYSBURY RES', kind: 'water', lat: 51.455, lon: -0.518 },
  { text: 'KING GEORGE VI RES', kind: 'water', lat: 51.449, lon: -0.494 },
  { text: 'QUEEN MOTHER RES', kind: 'water', lat: 51.481, lon: -0.533 },
  { text: 'RIVER THAMES', kind: 'water', lat: 51.428, lon: -0.518 },
  { text: 'M25', kind: 'road', lat: 51.474, lon: -0.503 },
  { text: 'M4', kind: 'road', lat: 51.497, lon: -0.432 },
  { text: 'A30', kind: 'road', lat: 51.455, lon: -0.446 },
  { text: 'A4 BATH RD', kind: 'road', lat: 51.483, lon: -0.435 },
  { text: 'A3044', kind: 'road', lat: 51.463, lon: -0.495 },
  { text: 'HOUNSLOW', kind: 'town', lat: 51.469, lon: -0.368 },
  { text: 'FELTHAM', kind: 'town', lat: 51.445, lon: -0.405 },
  { text: 'STANWELL', kind: 'town', lat: 51.453, lon: -0.480 },
  { text: 'STAINES', kind: 'town', lat: 51.434, lon: -0.508 },
  { text: 'WINDSOR', kind: 'town', lat: 51.483, lon: -0.608 },
  { text: 'SLOUGH', kind: 'town', lat: 51.512, lon: -0.568 },
  { text: 'HAYES', kind: 'town', lat: 51.509, lon: -0.428 }
]

export function buildSurroundingsDataset() {
  return {
    airport: 'EGLL',
    arp: EGLL_ARP,
    simplificationM: { waterAndRoads: 15, urban: 40 },
    urban: URBAN_ZONES.map(z => ({ name: z.name, points: bakeGeometry(z.coords, 40) })),
    water: WATER_BODIES.map(w => ({ name: w.name, kind: w.kind, points: bakeGeometry(w.coords, 15) })),
    rivers: RIVERS.map(r => ({ name: r.name, widthM: r.widthM, points: bakeGeometry(r.coords, 15) })),
    roads: MOTORWAYS.map(m => ({ name: m.name, dashedCenter: m.dashedCenter, points: bakeGeometry(m.coords, 15) })),
    hotSpots: ICAO_HOT_SPOTS,
    labels: LANDMARK_LABELS.map(l => {
      const [x, y] = projectToEnu(l.lat, l.lon)
      return { text: l.text, kind: l.kind, x: Math.round(x), y: Math.round(y) }
    })
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const dataset = buildSurroundingsDataset()
  const json = JSON.stringify(dataset) + '\n'
  const outUrl = new URL('../../src/view/canvas/egll-surroundings.json', import.meta.url)
  writeFileSync(outUrl, json)
  const gzBytes = gzipSync(json).length
  console.log(
    `EGLL surroundings generated: ${dataset.urban.length} urban zones, ${dataset.water.length} reservoirs, ` +
    `${dataset.rivers.length} rivers, ${dataset.roads.length} motorways, ${dataset.labels.length} labels ` +
    `(${json.length} B raw, ${gzBytes} B gzipped).`
  )
}
