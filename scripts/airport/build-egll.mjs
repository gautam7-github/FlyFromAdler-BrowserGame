#!/usr/bin/env node
/**
 * London Heathrow Airport (EGLL) deterministic surface graph & runway generator.
 * Local ENU coordinates in metres from ARP (51.4700 N, -0.4543 W, elev 83 ft).
 *
 * Run: node scripts/build-egll.mjs
 */

import { writeFileSync } from 'node:fs'

const rnd = v => +v.toFixed(5)
const len = (a, b) => Math.hypot(a.x - b.x, a.y - b.y)
const span = { C: 36, D: 52, E: 65, F: 80 }
const rad = Math.PI / 180
const NM = 1852

// Heathrow runway orientation: 27R/27L = 269.6° true, 09L/09R = 089.6° true
const phi = 0.4 * rad
const cos = Math.cos(phi)
const sin = Math.sin(phi)
const local = (x, y) => ({ x: rnd(x * cos - y * sin), y: rnd(x * sin + y * cos) })
const uv = ({ x, y }) => [rnd(x * cos + y * sin), rnd(-x * sin + y * cos)]
const hdg = (a, b) => Math.atan2(b.x - a.x, b.y - a.y)

function makeRunwayEnd(id, reciprocal, yLocal, xStart, xEnd, displaced, trueDeg, holds, exits) {
  const start = local(xStart, yLocal)
  const end = local(xEnd, yLocal)
  const length = Math.round(len(start, end))
  const dx = (end.x - start.x) / length
  const dy = (end.y - start.y) / length
  const threshold = { x: rnd(start.x + dx * displaced), y: rnd(start.y + dy * displaced) }
  const gate = { x: rnd(threshold.x - dx * 12.5 * NM), y: rnd(threshold.y - dy * 12.5 * NM) }
  return {
    id,
    reciprocal,
    start,
    end,
    threshold,
    length,
    width: 50,
    trueDeg,
    displaced,
    tora: length,
    lda: length - displaced,
    ils: { glide: 3, category: 'III' },
    gate,
    holds: holds.map(h => ({ ...h, point: { x: 0, y: 0 } })),
    exits: exits.map(e => ({ ...e, point: { x: 0, y: 0 } }))
  }
}

// Northern runway 27R/09L (3901m at y = +705m), Southern runway 27L/09R (3658m at y = -705m)
const r27R = makeRunwayEnd(
  '27R', '09L', 705, 1950.5, -1950.5, 0, 269.6,
  [{ id: 'N1', offset: 65 }, { id: 'N2', offset: 185 }, { id: 'N3', offset: 440 }],
  [
    { id: 'N4', offset: 1450, rapid: true },
    { id: 'N5', offset: 2050, rapid: true },
    { id: 'N6', offset: 2750, rapid: false },
    { id: 'N8', offset: 3450, rapid: false }
  ]
)
const r09L = makeRunwayEnd(
  '09L', '27R', 705, -1950.5, 1950.5, 307, 89.6,
  [{ id: 'N11', offset: 65 }, { id: 'N10', offset: 185 }, { id: 'N9', offset: 440 }],
  [
    { id: 'N5E', offset: 1450, rapid: true },
    { id: 'N4E', offset: 2050, rapid: true },
    { id: 'N2E', offset: 2750, rapid: false },
    { id: 'N1E', offset: 3250, rapid: false }
  ]
)
const r27L = makeRunwayEnd(
  '27L', '09R', -705, 1829, -1829, 0, 269.6,
  [{ id: 'S1', offset: 65 }, { id: 'S2', offset: 185 }, { id: 'S3', offset: 440 }],
  [
    { id: 'S4', offset: 1420, rapid: true },
    { id: 'S5', offset: 1980, rapid: true },
    { id: 'S6', offset: 2680, rapid: false },
    { id: 'S8', offset: 3280, rapid: false }
  ]
)
const r09R = makeRunwayEnd(
  '09R', '27L', -705, -1829, 1829, 308, 89.6,
  [{ id: 'S11', offset: 65 }, { id: 'S10', offset: 185 }, { id: 'S9', offset: 440 }],
  [
    { id: 'S5E', offset: 1420, rapid: true },
    { id: 'S4E', offset: 1980, rapid: true },
    { id: 'S2E', offset: 2620, rapid: false },
    { id: 'S1E', offset: 3050, rapid: false }
  ]
)

const strips = [
  [r27R, r09L],
  [r27L, r09R]
]

const nodes = []
const edges = []
const byId = new Map()
let seq = 0

function add(id, kind, p, info = {}) {
  if (byId.has(id)) throw new Error('Duplicate node ' + id)
  const v = { id, kind, x: p.x, y: p.y, ...info }
  nodes.push(v)
  byId.set(id, v)
  return v
}

const knot = (id, x, y, kind = 'TAXI_JUNCTION') => add(id, kind, local(x, y), { stopTurn: true })

function edge(a, b, kind, name, extra = {}) {
  if (typeof a === 'string') a = byId.get(a)
  if (typeof b === 'string') b = byId.get(b)
  if (!a || !b || len(a, b) < 0.01) throw new Error('Bad endpoints ' + (a?.id || '??') + ' ' + (b?.id || '??'))
  const c = extra.control
  let length = len(a, b)
  if (c) {
    length = 0
    let old = a
    for (let i = 1; i <= 128; i++) {
      const t = i / 128
      const k = 1 - t
      const p = {
        x: k * k * a.x + 2 * k * t * c.x + t * t * b.x,
        y: k * k * a.y + 2 * k * t * c.y + t * t * b.y
      }
      length += len(p, old)
      old = p
    }
  }
  const speedKt = {
    PUSHBACK_ARC: 3.5,
    TAXILANE: 12,
    TAXIWAY: 22,
    RWY_ENTRY: 10,
    RWY_EXIT: 9,
    RWY_CROSSING: 22,
    RUNWAY: 230
  }[kind]
  const e = {
    id: 'G' + String(++seq).padStart(4, '0'),
    source: a.id,
    target: b.id,
    kind,
    name,
    length: rnd(length),
    maxSpan: 80,
    speedKt,
    oneWay: true,
    ...extra
  }
  edges.push(e)
  return e
}

function pair(a, b, kind, name, extra = {}) {
  edge(a, b, kind, name, extra)
  edge(b, a, kind, name, extra)
}

const trunks = []
function trunk(id, a, b, name, kind = 'TAXIWAY') {
  const [x, y] = uv(a)
  const [X, Y] = uv(b)
  const hor = Math.abs(x - X) > Math.abs(y - Y)
  const axis = hor ? 0 : 1
  const t = { id, kind, name, hor, axis, x, y, X, Y, knots: [a, b] }
  trunks.push(t)
  return t
}

function tap(tr, localCoord) {
  const { x, y, X, Y, axis, hor } = tr
  const left = hor ? x : y
  const right = hor ? X : Y
  const k = Math.max(Math.min(left, right), Math.min(Math.max(left, right), localCoord))
  const hit = tr.knots.find(p => Math.abs(uv(p)[axis] - k) < 1.5)
  if (hit) return hit
  const v = knot(tr.id + '@' + tr.knots.length, hor ? k : x, hor ? y : k)
  tr.knots.push(v)
  return v
}

// Primary East-West parallel taxiways: Alpha (north CTA, y=+480) and Bravo (south CTA, y=-480)
const aW = knot('A:W', -1950, 480)
const aE = knot('A:E', 1950, 480)
const bW = knot('B:W', -1950, -480)
const bE = knot('B:E', 1950, -480)
const alpha = trunk('A', aW, aE, 'A')
const bravo = trunk('B', bW, bE, 'B')

// Central CTA inner spine & North-South connectors (Links 21-24)
const linkXs = [-1920, -640, 640, 1920]
const links = linkXs.map((x, idx) =>
  trunk('L' + (21 + idx), tap(alpha, x), tap(bravo, x), 'L' + (21 + idx))
)

function bank(terminal, prefix, x0, count, taxiY, nose, name, attachTrunk, pitch = 74, codes = ['F', 'E', 'C', 'D', 'E'], startIndex = 1) {
  const root = knot(prefix + ':WEST', x0 - 60, taxiY)
  const end = knot(prefix + ':EAST', x0 + (count - 1) * pitch + 100, taxiY)
  const row = trunk(prefix + ':lane', root, end, name, 'TAXILANE')
  pair(root, tap(attachTrunk, x0 - 60), 'TAXIWAY', name)
  pair(end, tap(attachTrunk, x0 + (count - 1) * pitch + 100), 'TAXIWAY', name)
  for (let i = 0; i < count; i++) {
    const maxCode = codes[i % codes.length]
    const limit = span[maxCode]
    const x = x0 + i * pitch
    const id = prefix + (startIndex + i)
    const push = 88
    const p = local(x, taxiY + nose * push)
    const control = local(x, taxiY)
    const bridges = limit >= 65 ? 2 : 1
    const s = add(id, 'STAND', p, { terminal, maxCode, bridges, heading: hdg(control, p), label: id })
    for (const [radius, suffix, capacity] of limit > 52 ? [[37, '', limit], [25, 'M', 52]] : [[25, '', limit]]) {
      const lateral = 88 - radius
      const release = add(id + ':release' + suffix, 'TAXILANE', local(x + radius, taxiY + nose * lateral), { terminal })
      const join = tap(row, x + radius - lateral)
      join.kind = 'TAXILANE'
      join.terminal = terminal
      edge(release, join, 'TAXILANE', name, {
        control: local(x + radius - lateral, taxiY + nose * lateral),
        maxSpan: capacity,
        speedKt: 6
      })
      edge(s, release, 'PUSHBACK_ARC', name, {
        id: id + ':push' + suffix,
        control: local(x, taxiY + nose * lateral),
        maxSpan: capacity,
        speedKt: 3.5
      })
    }
    const inbound = tap(row, x + 88)
    inbound.kind = 'TAXILANE'
    inbound.terminal = terminal
    edge(inbound, s, 'TAXILANE', name, {
      id: id + ':in',
      control: local(x, taxiY),
      maxSpan: limit,
      speedKt: 6
    })
  }
}

// Real-world London Heathrow (EGLL) gate distribution across all 4 terminals (125 contact gates + 4 remote bays):
// Terminal 5 (35 gates): T5A (18 short/medium-haul), T5C (8 widebody), T5B (9 widebody)
bank('Terminal 5A', 'T5A-', -1820, 18, 330, -1, 'U', alpha, 62, ['C', 'D', 'C', 'C', 'D'])
bank('Terminal 5C', 'T5C-', -1820, 8, -330, 1, 'V', bravo, 76, ['F', 'E', 'E', 'F'])
bank('Terminal 5B', 'T5B-', -1190, 9, -330, 1, 'V', bravo, 64, ['E', 'F', 'E', 'D'])

// Terminal 3 (30 gates): T3 North (15) + T3 South (15)
bank('Terminal 3', 'T3-', -560, 15, 330, -1, 'W', alpha, 74, ['F', 'E', 'E', 'D', 'F'], 1)
bank('Terminal 3', 'T3S-', -560, 15, -330, 1, 'W', bravo, 74, ['E', 'F', 'D', 'E', 'C'], 16)

// Terminal 2 (40 gates): T2A (24 short/medium-haul) + T2B (16 widebody satellite)
bank('Terminal 2', 'T2-', 710, 24, 330, -1, 'Q', alpha, 48, ['C', 'C', 'D', 'C'])
bank('Terminal 2B', 'T2B-', 710, 16, -330, 1, 'T', bravo, 72, ['F', 'E', 'E', 'D'])

// Active Southern Runway (27L/09R) Crossings + Terminal 4 (20 gates south of 27L)
const t4W = knot('T4:W', -1150, -960)
const t4E = knot('T4:E', 1150, -960)
const t4Trunk = trunk('T4', t4W, t4E, 'S')
bank('Terminal 4', 'T4-', -760, 20, -1110, -1, 'S', t4Trunk, 76, ['F', 'E', 'C', 'E', 'D'])

// Remote Bays 590-593 on South Apron (including remoteOps, powerOut, and pushback remote bay)
for (let i = 0; i < 4; i++) {
  const x = -840 + i * 520
  const id = 'BAY59' + i
  const isRemoteOps = i >= 2
  const powerOut = i === 2
  const bay = add(id, 'REMOTE_BAY', local(x, -860), {
    label: id,
    maxCode: 'F',
    stopTurn: true,
    ...(isRemoteOps ? { remoteOps: true, powerOut } : {})
  })
  const entry = tap(t4Trunk, x - 65)
  const exit = tap(t4Trunk, x + 65)
  edge(entry, bay, 'TAXIWAY', 'R', { speedKt: 9, control: local(x - 65, -860) })
  edge(bay, exit, 'TAXIWAY', 'R', { speedKt: 9, control: local(x + 65, -860) })
  if (isRemoteOps && !powerOut) {
    const rel = add(id + ':release', 'TAXILANE', local(x + 37, -910), { terminal: 'Remote 590s' })
    const relExit = tap(t4Trunk, x + 115)
    edge(bay, rel, 'PUSHBACK_ARC', 'R', { id: id + ':push', control: local(x, -910), maxSpan: 80, speedKt: 3.5 })
    edge(rel, relExit, 'TAXILANE', 'R', { speedKt: 6, control: local(x + 115, -910) })
  }
}

function addCrossing(runwayId, u, label, southbound) {
  const holdY = southbound ? -590 : -820
  const clearY = southbound ? -860 : -550
  const approachY = southbound ? -540 : -870
  const holdId = `${runwayId}:${label}:CROSS`
  const clearId = `${runwayId}:${label}:done`
  const appNode = knot(`${runwayId}:${label}:app`, u, approachY)
  const holdNode = add(holdId, 'HOLD_SHORT', local(u, holdY), {
    runway: runwayId,
    hold: label,
    label,
    heading: hdg(local(u, approachY), local(u, holdY))
  })
  const clearNode = add(clearId, 'CROSSING_CLEAR', local(u, clearY), { runway: runwayId, stopTurn: true })
  edge(southbound ? tap(bravo, u) : tap(t4Trunk, u), appNode, 'TAXIWAY', label)
  edge(appNode, holdNode, 'TAXIWAY', label)
  edge(holdNode, clearNode, 'RWY_CROSSING', label, { id: `${runwayId}:${label}:cross`, runway: runwayId })
  edge(clearNode, southbound ? tap(t4Trunk, u) : tap(bravo, u), 'TAXIWAY', label)
}

// Space T4 runway crossings at least 120m clear of every 27L/09R rapid exit mouth
// (S5:clear=-279, S5E:clear=+35, S4:clear=+281, S4E:clear=+595) to prevent wingtip deadlocks
addCrossing('27L', -440, 'S5X', true)
addCrossing('27L', -120, 'S4X', false)
addCrossing('09R', 155, 'S6X', true)
addCrossing('09R', 435, 'S3X', false)

// Runway rails, holds, and exits
const pAt = (r, along, side = 0) => ({
  x: rnd(r.start.x + along * Math.sin(r.trueDeg * rad) + side * Math.cos(r.trueDeg * rad)),
  y: rnd(r.start.y + along * Math.cos(r.trueDeg * rad) - side * Math.sin(r.trueDeg * rad))
})

for (const pairStrip of strips) {
  const [forward, reverse] = pairStrip
  const isNorth = forward.id === '27R'
  const tr = isNorth ? alpha : bravo
  const start = add(forward.id + ':start', 'RWY_THRESHOLD', forward.start, { runway: forward.id })
  const end = add(reverse.id + ':start', 'RWY_THRESHOLD', reverse.start, { runway: reverse.id })

  for (const r of pairStrip) {
    const pts = [
      [0, r === forward ? start : end],
      [r.length, r === forward ? end : start]
    ]
    const runway = r.id
    // Side pointing toward CTA (between the two parallel runways)
    const isWest = r.id.startsWith('27')
    const side = isNorth ? (isWest ? -1 : 1) : (isWest ? 1 : -1)

    for (const h of r.holds) {
      const k = runway + ':' + h.id
      h.point = pAt(r, h.offset, side * 115)
      const q = add(k, 'HOLD_SHORT', h.point, { runway, hold: h.id, label: h.id, stopTurn: true })
      const x = add(k + ':in', 'RWY_ENTRY', pAt(r, h.offset + 70), { runway, hold: h.id })
      pts.push([h.offset + 70, x])
      const [uCoord] = uv(q)
      const to = tap(tr, uCoord)
      q.heading = hdg(to, q)
      pair(to, q, 'TAXIWAY', h.id.slice(0, 1))
      edge(q, x, 'RWY_ENTRY', h.id, { id: k + ':enter', runway, control: pAt(r, h.offset) })
    }

    for (const e of r.exits) {
      const k = runway + ':' + e.id
      const distance = r.displaced + e.offset
      e.point = pAt(r, distance)
      const x = add(k + ':out', 'RWY_EXIT', e.point, { runway, exit: e.id })
      pts.push([distance, x])
      const extra = Math.min(e.rapid ? 132 : 70, r.length - distance - 1)
      const t = add(k + ':clear', 'HOLD_AFTER_VACATE', pAt(r, distance + extra, side * 155), {
        runway,
        exit: e.id,
        stopTurn: true
      })
      edge(x, t, 'RWY_EXIT', e.id, {
        id: k + ':vacate',
        runway,
        control: pAt(r, distance + extra),
        speedKt: e.rapid ? 25 : 9
      })
      const [uCoord] = uv(t)
      edge(t, tap(tr, uCoord), 'TAXIWAY', e.id)
    }

    pts.sort(([a], [b]) => a - b)
    for (let i = 1; i < pts.length; i++) {
      edge(pts[i - 1][1], pts[i][1], 'RUNWAY', r.id, { id: r.id + ':rail:' + i, runway })
    }
  }
}

for (const t of trunks) {
  t.knots.sort((a, b) => uv(a)[t.axis] - uv(b)[t.axis])
  for (let i = 1; i < t.knots.length; i++) {
    pair(t.knots[i - 1], t.knots[i], t.kind, t.name)
  }
}

const egll = {
  id: 'EGLL',
  arp: { lat: 51.47, lon: -0.4543 },
  variation: -0.5,
  elevationFt: 83,
  strips,
  graph: { nodes, edges }
}

const outFile = new URL('../../src/model/data/egll.json', import.meta.url)
writeFileSync(outFile, JSON.stringify(egll, null, 1) + '\n')
console.log(
  'EGLL generated:',
  nodes.length,
  'nodes,',
  edges.length,
  'edges,',
  nodes.filter(n => n.kind === 'STAND').length,
  'stands,',
  nodes.filter(n => n.kind === 'REMOTE_BAY').length,
  'remote bays.'
)
