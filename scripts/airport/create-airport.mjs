#!/usr/bin/env node
/**
 * TWR CTRL Modular Airport Pack Scaffolder
 *
 * Usage:
 *   npm run create:airport -- KJFK "John F. Kennedy International"
 *   npm run create:airport -- EGKK "London Gatwick" --country "United Kingdom" --phraseology UK_CAP413
 *
 * Creates a self-contained, schema-validated starter airport module under:
 *   src/model/airports/<icao>/data.json
 *   src/model/airports/<icao>/index.ts
 */

import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = dirname(fileURLToPath(import.meta.url))
const ROOT = resolve(__dirname, '../..')

const args = process.argv.slice(2)
const positional = []
const flags = {}
for (let i = 0; i < args.length; i++) {
  if (args[i].startsWith('--')) {
    const key = args[i].slice(2)
    flags[key] = args[i + 1] && !args[i + 1].startsWith('--') ? args[++i] : 'true'
  } else {
    positional.push(args[i])
  }
}

const rawIcao = (positional[0] || '').toUpperCase().replace(/[^A-Z0-9]/g, '')
const name = positional[1] || `${rawIcao} International`
const country = flags.country || 'International'
const phraseology = ['UK_CAP413', 'FAA', 'ICAO'].includes(flags.phraseology) ? flags.phraseology : 'ICAO'

if (rawIcao.length !== 4) {
  console.error('Usage: npm run create:airport -- <4-LETTER-ICAO> "<Airport Name>" [--country "..."] [--phraseology UK_CAP413|FAA|ICAO]')
  process.exit(1)
}

const slug = rawIcao.toLowerCase()
const targetDir = resolve(ROOT, 'src/model/airports', slug)
if (existsSync(targetDir) && flags.force !== 'true') {
  console.error(`Airport module directory already exists: src/model/airports/${slug} (pass --force to overwrite)`)
  process.exit(1)
}

mkdirSync(targetDir, { recursive: true })

// Build a clean, geometrically valid single-runway (27/09) + parallel taxiway A + 6 contact stands starter dataset
const R = (x, y) => ({ x: Math.round(x * 100) / 100, y: Math.round(y * 100) / 100 })
const dist = (a, b) => Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 100) / 100

const RWY_Y = 360
const TWY_Y = 180
const APRON_Y = 60
const STAND_Y = -20
const X_WEST = -1600
const X_EAST = 1600
const RWY_LEN = X_EAST - X_WEST

const nodes = []
const edges = []
const nodeMap = new Map()
let edgeSeq = 0

function addNode(n) {
  nodes.push(n)
  nodeMap.set(n.id, n)
}
function addEdge(source, target, kind, edgeName, maxSpan, speedKt, oneWay = false, extra = {}) {
  const a = nodeMap.get(source)
  const b = nodeMap.get(target)
  const length = dist(a, b)
  edges.push({ id: `E${++edgeSeq}`, source, target, kind, name: edgeName, length, maxSpan, speedKt, oneWay, ...extra })
  if (!oneWay) {
    edges.push({ id: `E${++edgeSeq}`, source: target, target: source, kind, name: edgeName, length, maxSpan, speedKt, oneWay: false, ...extra })
  }
}

// Runway 27 (East -> West) & 09 (West -> East) backbone nodes
const rwyXs = [X_EAST, 800, 0, -800, X_WEST]
const rwyIds = ['RWY_27_THR', 'RWY_X_E', 'RWY_X_M', 'RWY_X_W', 'RWY_09_THR']
rwyXs.forEach((x, i) => {
  addNode({
    id: rwyIds[i],
    kind: i === 0 || i === rwyIds.length - 1 ? 'RWY_THRESHOLD' : 'RWY_EXIT',
    x,
    y: RWY_Y,
    runway: i === 0 ? '27' : i === rwyIds.length - 1 ? '09' : undefined,
  })
})
for (let i = 0; i < rwyIds.length - 1; i++) {
  addEdge(rwyIds[i], rwyIds[i + 1], 'RUNWAY', '27', 80, 150, true, { runway: '27' })
  addEdge(rwyIds[i + 1], rwyIds[i], 'RUNWAY', '09', 80, 150, true, { runway: '09' })
}

// Parallel Taxiway A + Hold Shorts
const twyXs = [X_EAST, 800, 0, -800, X_WEST]
const twyIds = ['A1', 'A2', 'A3', 'A4', 'A5']
const holdIds = ['H1', 'H2', 'H3', 'H4', 'H5']
twyXs.forEach((x, i) => {
  addNode({ id: twyIds[i], kind: 'TAXI_JUNCTION', x, y: TWY_Y })
  addNode({ id: holdIds[i], kind: 'HOLD_SHORT', x, y: RWY_Y - 95, runway: i < 2 ? '27' : '09', hold: holdIds[i] })
  addEdge(twyIds[i], holdIds[i], 'TAXIWAY', `A${i + 1}`, 80, 18, false)
  addEdge(holdIds[i], rwyIds[i], 'RWY_ENTRY', `A${i + 1}`, 80, 15, false, { runway: i < 2 ? '27' : '09' })
})
for (let i = 0; i < twyIds.length - 1; i++) {
  addEdge(twyIds[i], twyIds[i + 1], 'TAXIWAY', 'A', 80, 22, false)
}

// Apron Taxilane + 6 Contact Stands (Terminal 1)
const standXs = [-500, -300, -100, 100, 300, 500]
const laneIds = standXs.map((_, i) => `L${i + 1}`)
standXs.forEach((x, i) => {
  addNode({ id: laneIds[i], kind: 'TAXILANE', x, y: APRON_Y })
  const standId = `T1-${i + 1}`
  addNode({
    id: standId,
    kind: 'STAND',
    x,
    y: STAND_Y,
    heading: Math.PI,
    terminal: 'Terminal 1',
    maxCode: i >= 2 && i <= 3 ? 'E' : 'C',
    bridges: i >= 2 && i <= 3 ? 2 : 1,
  })
  addEdge(laneIds[i], standId, 'TAXILANE', 'APRON', i >= 2 && i <= 3 ? 65 : 36, 10, true)
  addEdge(standId, laneIds[i], 'PUSHBACK_ARC', 'PUSH', i >= 2 && i <= 3 ? 65 : 36, 6, true)
})
for (let i = 0; i < laneIds.length - 1; i++) {
  addEdge(laneIds[i], laneIds[i + 1], 'TAXILANE', 'APRON', 65, 14, false)
}
// Connect Apron to Taxiway A at two feeder junctions
addNode({ id: 'A_APRON_W', kind: 'TAXI_JUNCTION', x: -500, y: TWY_Y })
addNode({ id: 'A_APRON_E', kind: 'TAXI_JUNCTION', x: 500, y: TWY_Y })
addEdge('A4', 'A_APRON_W', 'TAXIWAY', 'A', 80, 22, false)
addEdge('A_APRON_W', 'A3', 'TAXIWAY', 'A', 80, 22, false)
addEdge('A3', 'A_APRON_E', 'TAXIWAY', 'A', 80, 22, false)
addEdge('A_APRON_E', 'A2', 'TAXIWAY', 'A', 80, 22, false)
addEdge('A_APRON_W', laneIds[0], 'TAXIWAY', 'B1', 65, 16, false)
addEdge('A_APRON_E', laneIds[laneIds.length - 1], 'TAXIWAY', 'B2', 65, 16, false)

const dataset = {
  id: rawIcao,
  name,
  elevationFt: 100,
  variation: 0,
  arp: { lat: 51.0, lon: 0.0 },
  strips: [
    [
      {
        id: '27',
        reciprocal: '09',
        trueDeg: 270,
        length: RWY_LEN,
        width: 45,
        displaced: 0,
        tora: RWY_LEN,
        lda: RWY_LEN,
        start: R(X_EAST, RWY_Y),
        end: R(X_WEST, RWY_Y),
        threshold: R(X_EAST, RWY_Y),
        ils: { glide: 3.0, category: 'CAT III' },
        gate: R(X_EAST + 1852 * 10, RWY_Y),
        holds: [{ id: 'H1', point: R(X_EAST, RWY_Y - 95), offset: 0 }],
        exits: [
          { id: 'A2', point: R(800, RWY_Y), offset: 800, rapid: false },
          { id: 'A3', point: R(0, RWY_Y), offset: 1600, rapid: false },
          { id: 'A4', point: R(-800, RWY_Y), offset: 2400, rapid: false },
        ],
      },
      {
        id: '09',
        reciprocal: '27',
        trueDeg: 90,
        length: RWY_LEN,
        width: 45,
        displaced: 0,
        tora: RWY_LEN,
        lda: RWY_LEN,
        start: R(X_WEST, RWY_Y),
        end: R(X_EAST, RWY_Y),
        threshold: R(X_WEST, RWY_Y),
        ils: { glide: 3.0, category: 'CAT III' },
        gate: R(X_WEST - 1852 * 10, RWY_Y),
        holds: [{ id: 'H5', point: R(X_WEST, RWY_Y - 95), offset: 0 }],
        exits: [
          { id: 'A4', point: R(-800, RWY_Y), offset: 800, rapid: false },
          { id: 'A3', point: R(0, RWY_Y), offset: 1600, rapid: false },
          { id: 'A2', point: R(800, RWY_Y), offset: 2400, rapid: false },
        ],
      },
    ],
  ],
  graph: { nodes, edges },
}

const dataPath = resolve(targetDir, 'data.json')
writeFileSync(dataPath, JSON.stringify(dataset, null, 2) + '\n')

const moduleSource = `import data from './data.json'
import { defineAirport, type AirportDataset } from '../index'

export const ${slug}Airport = defineAirport({
  meta: {
    id: '${rawIcao}',
    name: ${JSON.stringify(name)},
    shortName: ${JSON.stringify(name.split(' ').slice(0, 2).join(' '))},
    country: ${JSON.stringify(country)},
    phraseology: '${phraseology}',
    towerCallsign: ${JSON.stringify(`${name} Tower`)},
    workspaceSubtitle: ${JSON.stringify(`${rawIcao} TOWER · ATC OPERATIONS`)},
    elevationFt: data.elevationFt,
    defaultSeed: '${rawIcao}2701',
    primaryFlowHeadingDeg: 270,
  },
  data: data as unknown as AirportDataset,
  airside: {
    hangars: [
      { id: 'GSE-T1', name: 'Terminal 1 GSE Garage', terminal: 'T1', x: 0, y: -150, heading: 0, width: 72, depth: 34 },
    ],
    facilities: [
      { id: 'TWR-CTRL', name: '${rawIcao} Control Tower', kind: 'TOWER', x: -320, y: -150, width: 38, depth: 38 },
      { id: 'ARFF-1', name: '${rawIcao} Fire Station', kind: 'FIRE_GARAGE', x: 320, y: -150, width: 70, depth: 34, bays: 3 },
    ],
    serviceRoads: [
      {
        id: 'T1_HEAD_ROAD',
        kind: 'HEAD_OF_STAND',
        points: [
          { x: -620, y: -110 },
          { x: 620, y: -110 },
        ],
      },
    ],
  },
  visuals: {
    pierStyles: {
      'Terminal 1': {
        label: 'TERMINAL 1',
        subtitle: 'MAIN CONCOURSE',
        accent: '#5aa5d9',
        roofDay: '#35485a',
        roofNight: '#1d2b36',
        hullDay: '#263644',
        hullNight: '#141e27',
        glassDay: '#6da4c4',
        glassNight: '#e2bc7d',
        bayPitch: 38,
      },
    },
  },
})
`

const indexPath = resolve(targetDir, 'index.ts')
writeFileSync(indexPath, moduleSource)

console.log(`Created modular airport pack for ${rawIcao}:`)
console.log(`  - src/model/airports/${slug}/data.json`)
console.log(`  - src/model/airports/${slug}/index.ts`)
console.log('')
console.log('To enable it in the simulator & Start Menu, register it in src/model/airports/index.ts:')
console.log(`  import { ${slug}Airport } from './${slug}'`)
console.log(`  registerAirport(${slug}Airport)`)
