#!/usr/bin/env node
/**
 * scripts/fetch-egll-geo.mjs
 * Fetches real-world Heathrow (EGLL) airfield & 24km x 24km surrounding geography
 * from OpenStreetMap (Overpass API), projects WGS84 to local ENU meters relative
 * to the EGLL ARP, simplifies geometry, and outputs compact JSON datasets.
 */

import { writeFile, mkdir } from 'node:fs/promises'
import { dirname, resolve } from 'node:path'

const OVERPASS_URL = 'https://overpass-api.de/api/interpreter'

// Heathrow Aerodrome Reference Point (WGS84)
const ARP = { lat: 51.470022, lon: -0.454295 }
const EARTH_RADIUS_M = 6378137
const DEG_TO_RAD = Math.PI / 180

// Bounding boxes: [south, west, north, east]
const BBOX_SURFACE = [51.454, -0.495, 51.484, -0.415]      // Tight airfield perimeter
const BBOX_SURROUNDINGS = [51.362, -0.628, 51.578, -0.280] // ~24km x 24km basin

/**
 * Project WGS84 (lat, lon) to local East-North-Up (x, y) meters relative to EGLL ARP.
 */
export function projectToENU(lat, lon) {
  const dLat = (lat - ARP.lat) * DEG_TO_RAD
  const dLon = (lon - ARP.lon) * DEG_TO_RAD
  const x = Math.round(dLon * Math.cos(ARP.lat * DEG_TO_RAD) * EARTH_RADIUS_M)
  const y = Math.round(dLat * EARTH_RADIUS_M)
  return [x, y]
}

/**
 * Douglas-Peucker polyline/polygon simplification in local meter space.
 */
export function simplify(points, tolerance) {
  if (points.length <= 2) return points
  const sqTol = tolerance * tolerance

  function sqSegDist(p, a, b) {
    let x = a[0], y = a[1]
    let dx = b[0] - x, dy = b[1] - y
    if (dx !== 0 || dy !== 0) {
      const t = ((p[0] - x) * dx + (p[1] - y) * dy) / (dx * dx + dy * dy)
      if (t > 1) { x = b[0]; y = b[1] }
      else if (t > 0) { x += dx * t; y += dy * t }
    }
    dx = p[0] - x
    dy = p[1] - y
    return dx * dx + dy * dy
  }

  function dp(pts, first, last, out) {
    let maxSqDist = sqTol
    let index = -1
    for (let i = first + 1; i < last; i++) {
      const sqDist = sqSegDist(pts[i], pts[first], pts[last])
      if (sqDist > maxSqDist) {
        index = i
        maxSqDist = sqDist
      }
    }
    if (index !== -1) {
      if (index - first > 1) dp(pts, first, index, out)
      out.push(pts[index])
      if (last - index > 1) dp(pts, index, last, out)
    }
  }

  const out = [points[0]]
  dp(points, 0, points.length - 1, out)
  out.push(points[points.length - 1])
  return out
}

async function queryOverpass(ql) {
  const res = await fetch(OVERPASS_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: `data=${encodeURIComponent(ql)}`
  })
  if (!res.ok) {
    throw new Error(`Overpass API error ${res.status}: ${await res.text()}`)
  }
  return res.json()
}

function extractCoords(el, tolerance) {
  if (!el.geometry || el.geometry.length < 2) return null
  const enu = el.geometry.map(pt => projectToENU(pt.lat, pt.lon))
  return simplify(enu, tolerance)
}

async function fetchSurface() {
  console.log('Fetching EGLL airfield surface from Overpass...')
  const [s, w, n, e] = BBOX_SURFACE
  const ql = `
    [out:json][timeout:60];
    (
      way["aeroway"~"runway|taxiway|apron|terminal|hangar|holding_position"](${s},${w},${n},${e});
      way["aeroway"="parking_position"](${s},${w},${n},${e});
      node["aeroway"~"parking_position|holding_position"](${s},${w},${n},${e});
    );
    out body geom;
  `

  const data = await queryOverpass(ql)
  const surface = {
    icao: 'EGLL',
    arp: ARP,
    runways: [],
    taxiways: [],
    aprons: [],
    terminals: [],
    hangars: [],
    stands: [],
    holdingPoints: []
  }

  for (const el of data.elements) {
    const tags = el.tags || {}
    const type = tags.aeroway

    if (el.type === 'node') {
      const [x, y] = projectToENU(el.lat, el.lon)
      if (type === 'parking_position') surface.stands.push({ ref: tags.ref || null, x, y })
      else if (type === 'holding_position') surface.holdingPoints.push({ ref: tags.ref || null, x, y })
      continue
    }

    const coords = extractCoords(el, 2)
    if (!coords) continue

    if (type === 'runway') surface.runways.push({ ref: tags.ref || null, width: Number(tags.width) || 50, coords })
    else if (type === 'taxiway') surface.taxiways.push({ ref: tags.ref || null, name: tags.name || null, coords })
    else if (type === 'apron') surface.aprons.push({ name: tags.name || null, coords })
    else if (type === 'terminal') surface.terminals.push({ name: tags.name || null, coords })
    else if (type === 'hangar') surface.hangars.push({ name: tags.name || null, coords })
  }

  return surface
}

async function fetchSurroundings() {
  console.log('Fetching EGLL 24km x 24km surroundings from Overpass...')
  const [s, w, n, e] = BBOX_SURROUNDINGS
  const ql = `
    [out:json][timeout:90];
    (
      way["natural"="water"](${s},${w},${n},${e});
      way["waterway"="riverbank"](${s},${w},${n},${e});
      way["highway"~"motorway|trunk"](${s},${w},${n},${e});
      way["landuse"~"residential|industrial"](${s},${w},${n},${e});
      node["place"~"town|suburb"](${s},${w},${n},${e});
    );
    out body geom;
  `

  const data = await queryOverpass(ql)
  const [egwuX, egwuY] = projectToENU(51.5530, -0.4182)
  const [windsorX, windsorY] = projectToENU(51.4839, -0.6044)
  const surroundings = {
    icao: 'EGLL',
    arp: ARP,
    water: [],
    motorways: [],
    urban: [],
    labels: [
      { name: 'RAF NORTHOLT (EGWU)', type: 'airport', x: egwuX, y: egwuY },
      { name: 'WINDSOR CASTLE', type: 'landmark', x: windsorX, y: windsorY }
    ]
  }

  for (const el of data.elements) {
    const tags = el.tags || {}

    if (el.type === 'node' && tags.place && tags.name) {
      const [x, y] = projectToENU(el.lat, el.lon)
      surroundings.labels.push({ name: tags.name.toUpperCase(), type: tags.place, x, y })
      continue
    }

    if (tags.natural === 'water' || tags.waterway === 'riverbank') {
      const coords = extractCoords(el, 15)
      if (coords && coords.length >= 4) surroundings.water.push({ name: tags.name || null, coords })
    } else if (tags.highway === 'motorway' || tags.highway === 'trunk') {
      const coords = extractCoords(el, 15)
      if (coords) surroundings.motorways.push({ ref: tags.ref || null, class: tags.highway, coords })
    } else if (tags.landuse === 'residential' || tags.landuse === 'industrial') {
      const coords = extractCoords(el, 40)
      if (coords && coords.length >= 4) surroundings.urban.push({ type: tags.landuse, coords })
    }
  }

  return surroundings
}

async function saveJSON(relPath, payload) {
  const fullPath = resolve(process.cwd(), relPath)
  await mkdir(dirname(fullPath), { recursive: true })
  await writeFile(fullPath, JSON.stringify(payload), 'utf8')
  console.log(`Wrote ${relPath}`)
}

async function main() {
  const surface = await fetchSurface()
  await saveJSON('src/model/egll-surface.json', surface)

  await new Promise(r => setTimeout(r, 2000))

  const surroundings = await fetchSurroundings()
  await saveJSON('src/model/egll-surroundings.json', surroundings)

  console.log('Done! EGLL surface and surrounding vector datasets are ready.')
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch(err => {
    console.error(err)
    process.exit(1)
  })
}
