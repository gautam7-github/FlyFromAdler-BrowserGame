import type { GseHangar, Point } from '../../types'
import type { AirportModule, ExclusionBox } from '../types'

export interface HangarBaySlotConfig {
  /** Fixed lateral offset in metres per vehicle kind. */
  columnOffsets: Record<'BAGGAGE' | 'FUEL' | 'TUG', number>
  /** Alternating lateral jitter per slot index. */
  jitterX: number
  /** Distance in front of the hangar face for row 0. */
  depthOffsetM: number
  /** Additional depth per pair of slots. */
  rowSpacingM: number
}

export interface AirsideHelperConfig {
  baySlot?: HangarBaySlotConfig
}

export type AirsideCore = Pick<
  AirportModule['airside'],
  'hangars' | 'facilities' | 'supportBuildings' | 'serviceRoads' | 'exclusionZones'
>

export type ServiceRoadRouter = (start: Point, target: Point) => Point[]

const dist = (a: Point, b: Point) => Math.hypot(b.x - a.x, b.y - a.y)

function roadDistanceTo(p: Point, airside: Pick<AirportModule['airside'], 'serviceRoads'>): number {
  let best = Infinity
  for (const seg of airside.serviceRoads) {
    for (let i = 1; i < seg.points.length; i++) {
      const a = seg.points[i - 1]
      const b = seg.points[i]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const lenSq = dx * dx + dy * dy
      const t = lenSq > 1e-6 ? Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq)) : 0
      const d = Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy))
      if (d < best) best = d
    }
  }
  return best
}

export function defaultHangarBaySlot(
  hangar: GseHangar,
  kind: 'BAGGAGE' | 'FUEL' | 'TUG',
  slotIdx: number,
): { x: number; y: number; heading: number } {
  const dir = hangar.y > 0 ? 1 : -1
  const col = (kind === 'BAGGAGE' ? -1 : kind === 'FUEL' ? 1 : 0) * Math.min(28, Math.max(12, hangar.width * 0.3))
  return {
    x: hangar.x + col + ((slotIdx - 1) % 2 === 0 ? -6 : 6),
    y: hangar.y + dir * (hangar.depth * 0.5 + 8 + Math.floor((slotIdx - 1) / 2) * 14),
    heading: hangar.heading,
  }
}

export function createHangarBaySlot(config?: HangarBaySlotConfig) {
  if (!config) return defaultHangarBaySlot
  return function hangarBaySlot(
    hangar: GseHangar,
    kind: 'BAGGAGE' | 'FUEL' | 'TUG',
    slotIdx: number,
  ): { x: number; y: number; heading: number } {
    const dir = hangar.y > 0 ? 1 : -1
    const slot = Math.max(1, Math.floor(slotIdx))
    return {
      x: hangar.x + config.columnOffsets[kind] + ((slot - 1) % 2 === 0 ? -config.jitterX : config.jitterX),
      y: hangar.y + dir * (hangar.depth * 0.5 + config.depthOffsetM + Math.floor((slot - 1) / 2) * config.rowSpacingM),
      heading: hangar.heading,
    }
  }
}

export function defaultHangarApron(
  airside: Pick<AirportModule['airside'], 'hangars' | 'serviceRoads'>,
  hangarOrId: GseHangar | string,
): { minX: number; maxX: number; minY: number; maxY: number; roadY: number; drivewayX: number } | undefined {
  const h = typeof hangarOrId === 'string' ? airside.hangars.find(x => x.id === hangarOrId) : hangarOrId
  if (!h) return undefined
  let roadY = h.y
  let best = Infinity
  const spines = airside.serviceRoads.filter(seg => seg.kind === 'SPINE')
  for (const seg of spines.length ? spines : airside.serviceRoads) {
    for (const pt of seg.points) {
      const d = Math.abs(pt.y - h.y)
      if (d < best) {
        best = d
        roadY = pt.y
      }
    }
  }
  return {
    minX: h.x - h.width * 0.5 - 6,
    maxX: h.x + h.width * 0.5 + 6,
    minY: Math.min(h.y - h.depth * 0.5 - 12, roadY),
    maxY: Math.max(h.y + h.depth * 0.5 + 12, roadY),
    roadY,
    drivewayX: h.x,
  }
}

export function defaultDistanceToServiceRoad(p: Point, airside: Pick<AirportModule['airside'], 'serviceRoads'>): number {
  return roadDistanceTo(p, airside)
}

export function defaultIsPointInHangarApron(
  airside: Pick<AirportModule['airside'], 'hangars' | 'serviceRoads'>,
  p: Point,
  margin = 2,
): boolean {
  for (const h of airside.hangars) {
    const a = defaultHangarApron(airside, h)
    if (a && p.x >= a.minX - margin && p.x <= a.maxX + margin && p.y >= a.minY - margin && p.y <= a.maxY + margin) {
      return true
    }
  }
  return false
}

export function defaultNearestSafeY(p: Point, box: ExclusionBox): number {
  const midY = (box.minY + box.maxY) * 0.5
  return p.y >= midY ? box.maxY + 12 : box.minY - 12
}

export function defaultRouteGse(start: Point, target: Point): Point[] {
  const mid: Point = { x: target.x, y: start.y }
  if (dist(mid, target) < 5) return [{ x: target.x, y: target.y }]
  return [mid, { x: target.x, y: target.y }]
}

interface Box {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

function pointInBox(p: Point, b: Box): boolean {
  return p.x >= b.minX && p.x <= b.maxX && p.y >= b.minY && p.y <= b.maxY
}

function segmentsIntersect(a: Point, b: Point, c: Point, d: Point): boolean {
  const orient = (p: Point, q: Point, r: Point) => (q.x - p.x) * (r.y - p.y) - (q.y - p.y) * (r.x - p.x)
  const o1 = orient(a, b, c)
  const o2 = orient(a, b, d)
  const o3 = orient(c, d, a)
  const o4 = orient(c, d, b)
  return o1 * o2 < -1e-9 && o3 * o4 < -1e-9
}

function segmentCrossesBox(a: Point, b: Point, box: Box): boolean {
  if (pointInBox(a, box) || pointInBox(b, box)) return true
  const corners: Point[] = [
    { x: box.minX, y: box.minY },
    { x: box.maxX, y: box.minY },
    { x: box.maxX, y: box.maxY },
    { x: box.minX, y: box.maxY },
  ]
  for (let i = 0; i < 4; i++) {
    if (segmentsIntersect(a, b, corners[i], corners[(i + 1) % 4])) return true
  }
  return false
}

function airsideBlocks(airside: AirsideCore): Box[] {
  const boxes: Box[] = []
  for (const h of airside.hangars) {
    boxes.push({ minX: h.x - h.width / 2, maxX: h.x + h.width / 2, minY: h.y - h.depth / 2, maxY: h.y + h.depth / 2 })
  }
  for (const f of airside.facilities) {
    boxes.push({ minX: f.x - f.width / 2, maxX: f.x + f.width / 2, minY: f.y - f.depth / 2, maxY: f.y + f.depth / 2 })
  }
  for (const b of airside.supportBuildings) {
    boxes.push({ minX: b.x - b.width / 2, maxX: b.x + b.width / 2, minY: b.y - b.depth / 2, maxY: b.y + b.depth / 2 })
  }
  for (const z of airside.exclusionZones) {
    boxes.push({ minX: z.minX, maxX: z.maxX, minY: z.minY, maxY: z.maxY })
  }
  return boxes
}

interface NetNode {
  x: number
  y: number
}

interface NetEdge {
  a: number
  b: number
  len: number
}

function buildRoadNetwork(airside: Pick<AirportModule['airside'], 'serviceRoads'>): { nodes: NetNode[]; edges: NetEdge[] } {
  const rawSegments: [Point, Point][] = []
  for (const seg of airside.serviceRoads) {
    for (let i = 1; i < seg.points.length; i++) {
      rawSegments.push([seg.points[i - 1], seg.points[i]])
    }
  }
  const nodes: NetNode[] = []
  const keyToId = new Map<string, number>()
  const nodeId = (p: Point) => {
    const key = `${Math.round(p.x * 1000)},${Math.round(p.y * 1000)}`
    const existing = keyToId.get(key)
    if (existing !== undefined) return existing
    const id = nodes.length
    nodes.push({ x: p.x, y: p.y })
    keyToId.set(key, id)
    return id
  }
  // Collect candidate split points: all raw endpoints lying on each segment + proper crossings.
  const splits: Point[][] = rawSegments.map(() => [])
  rawSegments.forEach(([a, b], i) => {
    splits[i].push(a, b)
    for (let j = 0; j < rawSegments.length; j++) {
      const [c, d] = rawSegments[j]
      for (const q of [c, d]) {
        const dx = b.x - a.x
        const dy = b.y - a.y
        const lenSq = dx * dx + dy * dy
        if (lenSq < 1e-9) continue
        const t = ((q.x - a.x) * dx + (q.y - a.y) * dy) / lenSq
        if (t > 1e-6 && t < 1 - 1e-6) {
          const proj = { x: a.x + t * dx, y: a.y + t * dy }
          if (Math.hypot(proj.x - q.x, proj.y - q.y) < 1e-3) splits[i].push(q)
        }
      }
      if (j > i && segmentsIntersect(a, b, c, d)) {
        const r = { x: b.x - a.x, y: b.y - a.y }
        const s = { x: d.x - c.x, y: d.y - c.y }
        const denom = r.x * s.y - r.y * s.x
        if (Math.abs(denom) > 1e-9) {
          const t = ((c.x - a.x) * s.y - (c.y - a.y) * s.x) / denom
          const u = ((c.x - a.x) * r.y - (c.y - a.y) * r.x) / denom
          if (t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6) {
            const q = { x: a.x + t * r.x, y: a.y + t * r.y }
            splits[i].push(q)
            splits[j].push(q)
          }
        }
      }
    }
  })
  const edges: NetEdge[] = []
  const seen = new Set<string>()
  rawSegments.forEach(([a, b], i) => {
    const dx = b.x - a.x
    const dy = b.y - a.y
    const lenSq = dx * dx + dy * dy
    const uniq: Point[] = []
    for (const q of splits[i]) {
      const t = lenSq > 1e-9 ? ((q.x - a.x) * dx + (q.y - a.y) * dy) / lenSq : 0
      if (!uniq.some(u => Math.hypot(u.x - q.x, u.y - q.y) < 1e-3)) uniq.push(q)
      void t
    }
    uniq.sort((p, q) => {
      if (lenSq < 1e-9) return 0
      const tp = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq
      const tq = ((q.x - a.x) * dx + (q.y - a.y) * dy) / lenSq
      return tp - tq
    })
    for (let k = 1; k < uniq.length; k++) {
      const u = nodeId(uniq[k - 1])
      const v = nodeId(uniq[k])
      if (u === v) continue
      const key = u < v ? `${u}:${v}` : `${v}:${u}`
      if (seen.has(key)) continue
      seen.add(key)
      edges.push({ a: u, b: v, len: dist(nodes[u], nodes[v]) })
    }
  })
  return { nodes, edges }
}

function filletPolyline(points: Point[], radius: number): Point[] {
  if (points.length <= 2 || radius <= 0) return points
  const out: Point[] = [points[0]]
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]
    const cur = points[i]
    const next = points[i + 1]
    const lenIn = dist(prev, cur)
    const lenOut = dist(cur, next)
    const cross = (cur.x - prev.x) * (next.y - cur.y) - (cur.y - prev.y) * (next.x - cur.x)
    if (lenIn < 1e-3 || lenOut < 1e-3 || Math.abs(cross) < 1e-3) {
      out.push(cur)
      continue
    }
    const r = Math.min(radius, lenIn * 0.45, lenOut * 0.45)
    const before = { x: cur.x + ((prev.x - cur.x) / lenIn) * r, y: cur.y + ((prev.y - cur.y) / lenIn) * r }
    const after = { x: cur.x + ((next.x - cur.x) / lenOut) * r, y: cur.y + ((next.y - cur.y) / lenOut) * r }
    out.push(before, after)
  }
  out.push(points[points.length - 1])
  // Drop near-duplicate consecutive points
  return out.filter((p, i) => i === 0 || dist(p, out[i - 1]) > 0.01)
}

/**
 * Deterministic service-road router: snaps start and target onto the declared service-road
 * network (preferring clear lines of sight), takes a shortest path along the network,
 * and rounds corners. Falls back to the simple two-leg route when no roads are declared.
 */
export function createServiceRoadRouter(airside: AirsideCore): ServiceRoadRouter {
  const network = buildRoadNetwork(airside)
  const blocks = airsideBlocks(airside)
  if (network.nodes.length === 0) {
    return (start, target) => defaultRouteGse(start, target)
  }

  interface Snap {
    edgeIdx: number
    point: Point
    dist: number
    t: number
  }

  function lineClear(a: Point, b: Point): boolean {
    for (const box of blocks) {
      // Allow a vehicle to exit the building/exclusion box it starts inside.
      if (pointInBox(a, box)) continue
      // Never finish a road snap on/inside another building or exclusion box.
      if (pointInBox(b, box)) return false
      if (segmentCrossesBox(a, b, box)) return false
    }
    return true
  }

  function polylineClear(points: Point[]): boolean {
    for (let i = 1; i < points.length; i++) {
      const a = points[i - 1]
      const b = points[i]
      for (const box of blocks) {
        if (i === 1 && pointInBox(a, box)) continue
        if (i === points.length - 1 && pointInBox(b, box)) continue
        if (segmentCrossesBox(a, b, box)) return false
      }
    }
    return true
  }

  function nearestSnap(p: Point): Snap | undefined {
    const out: Snap[] = []
    for (let i = 0; i < network.edges.length; i++) {
      const e = network.edges[i]
      const a = network.nodes[e.a]
      const b = network.nodes[e.b]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const lenSq = dx * dx + dy * dy
      if (lenSq < 1e-9) continue
      const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq))
      const q = { x: a.x + t * dx, y: a.y + t * dy }
      out.push({ edgeIdx: i, point: q, dist: dist(p, q), t })
    }
    out.sort((x, y) => x.dist - y.dist)
    return out.find(s => lineClear(p, s.point))
  }

  return function route(start: Point, target: Point): Point[] {
    const startSnap = nearestSnap(start)
    const targetSnap = nearestSnap(target)
    if (!startSnap || !targetSnap) return []

    // Augmented graph: network nodes plus two snap nodes. Each snapped edge is split at
    // its snap point(s) so vehicles travel along the road rather than back to edge ends.
    const n = network.nodes.length
    const sIdx = n
    const tIdx = n + 1
    const total = n + 2
    const coords: Point[] = network.nodes.map(nd => ({ x: nd.x, y: nd.y }))
    coords.push({ x: startSnap.point.x, y: startSnap.point.y })
    coords.push({ x: targetSnap.point.x, y: targetSnap.point.y })
    const adj: { to: number; len: number }[][] = Array.from({ length: total }, () => [])
    const link = (u: number, v: number, len: number) => {
      if (u === v) return
      adj[u].push({ to: v, len })
      adj[v].push({ to: u, len })
    }
    const splitsByEdge = new Map<number, { t: number; idx: number }[]>()
    const addSplit = (snap: Snap, idx: number) => {
      const list = splitsByEdge.get(snap.edgeIdx) ?? []
      list.push({ t: snap.t, idx })
      splitsByEdge.set(snap.edgeIdx, list)
    }
    addSplit(startSnap, sIdx)
    addSplit(targetSnap, tIdx)
    network.edges.forEach((e, i) => {
      const splits = splitsByEdge.get(i)
      if (!splits) {
        link(e.a, e.b, e.len)
        return
      }
      splits.sort((x, y) => x.t - y.t)
      let prevIdx = e.a
      let prevPt = network.nodes[e.a]
      for (const split of splits) {
        const pt = coords[split.idx]
        link(prevIdx, split.idx, dist(prevPt, pt))
        prevIdx = split.idx
        prevPt = pt
      }
      link(prevIdx, e.b, dist(prevPt, network.nodes[e.b]))
    })

    const source = { x: start.x, y: start.y }
    const sink = { x: target.x, y: target.y }
    const distances = new Array<number>(total).fill(Infinity)
    const prev = new Array<number>(total).fill(-1)
    const visited = new Array<boolean>(total).fill(false)
    distances[sIdx] = 0
    for (let iter = 0; iter < total; iter++) {
      let u = -1
      let best = Infinity
      for (let i = 0; i < total; i++) {
        if (!visited[i] && distances[i] < best) {
          best = distances[i]
          u = i
        }
      }
      if (u < 0) break
      visited[u] = true
      for (const edge of adj[u]) {
        const nd = distances[u] + edge.len
        if (nd < distances[edge.to]) {
          distances[edge.to] = nd
          prev[edge.to] = u
        }
      }
    }
    if (!Number.isFinite(distances[tIdx])) return []
    const chain: number[] = []
    for (let cur = tIdx; cur >= 0; cur = prev[cur]) chain.push(cur)
    chain.reverse()
    const pts: Point[] = [source]
    for (const idx of chain) {
      const c = coords[idx]
      if (dist(pts[pts.length - 1], c) > 0.05) pts.push({ x: c.x, y: c.y })
    }
    if (dist(pts[pts.length - 1], sink) > 0.05) pts.push(sink)
    const candidate = filletPolyline(pts, 10)
    const rounded = polylineClear(candidate) ? candidate : pts
    // Waypoints exclude the start point (the engine prepends the vehicle's current pose).
    return rounded.slice(dist(rounded[0], source) < 0.5 ? 1 : 0)
  }
}

export function createNearestSafeY(airside: Pick<AirportModule['airside'], 'serviceRoads' | 'exclusionZones'>) {
  const spineYs = Array.from(
    new Set(
      airside.serviceRoads
        .filter(s => s.kind === 'SPINE')
        .flatMap(s => s.points.map(p => p.y)),
    ),
  ).sort((a, b) => a - b)
  return function nearestSafeY(p: Point, box: ExclusionBox): number {
    const midY = (box.minY + box.maxY) * 0.5
    const inside = p.y >= box.minY && p.y <= box.maxY
    if (!inside && spineYs.length) {
      if (p.y > box.maxY) {
        const above = spineYs.filter(y => y > box.maxY).sort((a, b) => a - b)
        if (above.length) return above[0]
      } else {
        const below = spineYs.filter(y => y < box.minY).sort((a, b) => b - a)
        if (below.length) return below[0]
      }
    }
    if (inside && spineYs.length) {
      const outside = spineYs
        .filter(y => y < box.minY || y > box.maxY)
        .sort((a, b) => Math.abs(a - p.y) - Math.abs(b - p.y))
      if (outside.length) return outside[0]
    }
    return p.y >= midY ? box.maxY + 12 : box.minY - 12
  }
}
