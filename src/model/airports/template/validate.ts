import type { GraphEdge, GraphNode, Point } from '../../types'
import type { RunwayEndSpec, RunwayRole } from '../types'
import { computeLayoutHash } from './hash'
import type {
  AirportTemplatePack,
  StandAffinityConfig,
  StandAffinityRule,
} from './types'
import { MAX_TEMPLATE_NUMBER } from './parse'

const ROLE_VALUES = new Set<RunwayRole>(['ARR', 'DEP', 'MIX', 'CLOSED'])
const PHRASEOLOGIES = new Set(['UK_CAP413', 'FAA', 'ICAO'])
const PORT_RE = /^[A-Z0-9]{4}$/
const ICAO_RE = /^[A-Z0-9]{3,8}$/
const RUNWAY_ID_RE = /^[A-Z0-9]{2,8}$/
const CARRIER_RE = /^[A-Z0-9]{2,4}$/
const HASH_RE = /^[0-9a-f]{8}$/

type Obj = Record<string, unknown>

function edgeArcLength(a: Point, c: Point, b: Point): number {
  const speed = (t: number) =>
    2 * Math.hypot((1 - t) * (c.x - a.x) + t * (b.x - c.x), (1 - t) * (c.y - a.y) + t * (b.y - c.y))
  let total = speed(0) + speed(1)
  for (let i = 1; i < 128; i++) total += (i % 2 ? 4 : 2) * speed(i / 128)
  return total / 384
}

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v) && Math.abs(v) <= MAX_TEMPLATE_NUMBER
}

function isStr(v: unknown, max = 500): v is string {
  return typeof v === 'string' && v.length > 0 && v.length <= max
}

function isPoint(v: unknown): v is Point {
  return isObj(v) && isNum(v.x) && isNum(v.y)
}

function checkArray(errors: string[], path: string, value: unknown): unknown[] {
  if (!Array.isArray(value)) {
    errors.push(`${path} must be an array.`)
    return []
  }
  return value
}

function checkPoints(errors: string[], path: string, value: unknown, min = 2): Point[] {
  const arr = checkArray(errors, path, value)
  if (arr.length < min) errors.push(`${path} must contain at least ${min} points.`)
  const out: Point[] = []
  arr.forEach((p, i) => {
    if (!isPoint(p)) errors.push(`${path}[${i}] must be a finite point.`)
    else out.push(p)
  })
  return out
}

function validateMeta(errors: string[], meta: unknown): void {
  if (!isObj(meta)) {
    errors.push('manifest.meta must be an object.')
    return
  }
  if (!isStr(meta.id, 8) || !ICAO_RE.test(meta.id)) errors.push('manifest.meta.id must be a 3-8 character uppercase code.')
  if (!isStr(meta.name, 200)) errors.push('manifest.meta.name is required.')
  for (const key of ['shortName', 'country', 'towerCallsign', 'workspaceSubtitle', 'description', 'defaultSeed'] as const) {
    if (meta[key] !== undefined && !isStr(meta[key], 500)) errors.push(`manifest.meta.${key} must be a non-empty string.`)
  }
  if (meta.phraseology !== undefined && !PHRASEOLOGIES.has(String(meta.phraseology))) {
    errors.push('manifest.meta.phraseology must be UK_CAP413, FAA, or ICAO.')
  }
  if (!isNum(meta.elevationFt) || meta.elevationFt! < -2000 || meta.elevationFt! > 30000) {
    errors.push('manifest.meta.elevationFt must be a finite elevation in feet.')
  }
  if (!isNum(meta.primaryFlowHeadingDeg) || meta.primaryFlowHeadingDeg! < 0 || meta.primaryFlowHeadingDeg! > 360) {
    errors.push('manifest.meta.primaryFlowHeadingDeg must be between 0 and 360.')
  }
  if (meta.highlights !== undefined) {
    const list = checkArray(errors, 'manifest.meta.highlights', meta.highlights)
    if (list.length > 50) errors.push('manifest.meta.highlights exceeds the 50-entry limit.')
    list.forEach((h, i) => {
      if (!isStr(h, 200)) errors.push(`manifest.meta.highlights[${i}] must be a non-empty string.`)
    })
  }
}

function validateDataset(errors: string[], dataset: unknown): void {
  if (!isObj(dataset)) {
    errors.push('manifest.dataset must be an object.')
    return
  }
  if (!isNum(dataset.variation) || dataset.variation! < -180 || dataset.variation! > 180) {
    errors.push('manifest.dataset.variation must be between -180 and 180.')
  }
  if (!isObj(dataset.arp) || !isNum(dataset.arp.lat) || !isNum(dataset.arp.lon)) {
    errors.push('manifest.dataset.arp must contain finite lat/lon.')
  } else if (Math.abs(dataset.arp.lat) > 90 || Math.abs(dataset.arp.lon) > 180) {
    errors.push('manifest.dataset.arp lat/lon out of range.')
  }
  if (dataset.schemaVersion !== undefined && !isStr(dataset.schemaVersion, 100)) {
    errors.push('manifest.dataset.schemaVersion must be a non-empty string.')
  }
  if (dataset.layoutHash !== undefined && (typeof dataset.layoutHash !== 'string' || !HASH_RE.test(dataset.layoutHash))) {
    errors.push('manifest.dataset.layoutHash must be an 8-character lowercase hex hash.')
  }
}

function validateRunways(errors: string[], pack: AirportTemplatePack): RunwayEndSpec[][] {
  const stripsRaw = pack.runways?.strips
  const strips = checkArray(errors, 'runways.strips', stripsRaw)
  const endsByPair: RunwayEndSpec[][] = []
  if (strips.length === 0) errors.push('runways.strips must contain at least one runway.')
  if (strips.length > 8) errors.push('runways.strips exceeds the 8-strip limit.')
  const seenIds = new Set<string>()
  strips.forEach((pair, pi) => {
    if (!Array.isArray(pair) || pair.length !== 2) {
      errors.push(`runways.strips[${pi}] must be a pair of runway ends.`)
      return
    }
    const validPair: RunwayEndSpec[] = []
    pair.forEach((end: unknown, ei: number) => {
      const path = `runways.strips[${pi}][${ei}]`
      if (!isObj(end)) {
        errors.push(`${path} must be an object.`)
        return
      }
      if (!isStr(end.id, 8) || !RUNWAY_ID_RE.test(end.id)) errors.push(`${path}.id must be a short uppercase runway designator.`)
      else if (seenIds.has(end.id)) errors.push(`${path}.id duplicates "${end.id}".`)
      else seenIds.add(end.id)
      if (!isStr(end.reciprocal, 8)) errors.push(`${path}.reciprocal is required.`)
      for (const key of ['trueDeg', 'length', 'width', 'displaced', 'tora', 'lda'] as const) {
        if (!isNum(end[key])) errors.push(`${path}.${key} must be a finite number.`)
      }
      if (isNum(end.length) && end.length! <= 0) errors.push(`${path}.length must be positive.`)
      if (isNum(end.width) && end.width! <= 0) errors.push(`${path}.width must be positive.`)
      for (const key of ['start', 'end', 'threshold', 'gate'] as const) {
        if (end[key] !== undefined && !isPoint(end[key])) errors.push(`${path}.${key} must be a finite point.`)
      }
      if (!isPoint(end.start)) errors.push(`${path}.start must be a finite point.`)
      if (!isPoint(end.end)) errors.push(`${path}.end must be a finite point.`)
      if (!isPoint(end.threshold)) errors.push(`${path}.threshold must be a finite point.`)
      if (!isObj(end.ils) || !isNum(end.ils.glide) || end.ils.glide! < 0 || end.ils.glide! > 9) {
        errors.push(`${path}.ils.glide must be a finite glide slope between 0 and 9.`)
      }
      const holds = checkArray(errors, `${path}.holds`, end.holds)
      if (holds.length < 1 || holds.length > 24) errors.push(`${path}.holds must contain 1-24 entries.`)
      holds.forEach((h, i) => {
        if (!isObj(h) || !isStr(h.id, 24) || !isPoint(h.point) || !isNum(h.offset)) {
          errors.push(`${path}.holds[${i}] is invalid.`)
        }
      })
      const exits = checkArray(errors, `${path}.exits`, end.exits)
      if (exits.length < 1 || exits.length > 24) errors.push(`${path}.exits must contain 1-24 entries.`)
      exits.forEach((x, i) => {
        if (!isObj(x) || !isStr(x.id, 24) || !isPoint(x.point) || !isNum(x.offset) || typeof x.rapid !== 'boolean') {
          errors.push(`${path}.exits[${i}] is invalid.`)
        }
      })
      if (isStr(end.id) && isPoint(end.start) && isPoint(end.end) && isPoint(end.threshold) && isObj(end.ils)) {
        validPair.push(end as unknown as RunwayEndSpec)
      }
    })
    if (validPair.length === 2) {
      endsByPair.push(validPair)
      if (validPair[0].reciprocal !== validPair[1].id || validPair[1].reciprocal !== validPair[0].id) {
        errors.push(`runways.strips[${pi}] reciprocal designators must match each other.`)
      }
    }
  })
  return endsByPair
}

function validateGraph(errors: string[], pack: AirportTemplatePack): { nodes: GraphNode[]; edges: GraphEdge[] } {
  const nodesRaw = pack.graph?.nodes
  const edgesRaw = pack.graph?.edges
  const nodes = checkArray(errors, 'graph.nodes', nodesRaw)
  const edges = checkArray(errors, 'graph.edges', edgesRaw)
  if (nodes.length === 0) errors.push('graph.nodes must not be empty.')
  if (nodes.length > 900) errors.push('graph.nodes exceeds the 900-node limit.')
  if (edges.length > 1500) errors.push('graph.edges exceeds the 1500-edge limit.')
  const nodeIds = new Set<string>()
  const goodNodes: GraphNode[] = []
  nodes.forEach((n, i) => {
    if (!isObj(n)) {
      errors.push(`graph.nodes[${i}] must be an object.`)
      return
    }
    if (!isStr(n.id, 64)) errors.push(`graph.nodes[${i}].id is required.`)
    else if (nodeIds.has(n.id)) errors.push(`graph.nodes[${i}].id duplicates "${n.id}".`)
    else nodeIds.add(n.id)
    if (!isStr(n.kind, 40)) errors.push(`graph.nodes[${i}].kind is required.`)
    if (!isNum(n.x) || !isNum(n.y)) errors.push(`graph.nodes[${i}] must have finite x/y coordinates.`)
    if (n.heading !== undefined && !isNum(n.heading)) errors.push(`graph.nodes[${i}].heading must be finite.`)
    if (isStr(n.id) && isStr(n.kind) && isNum(n.x) && isNum(n.y)) goodNodes.push(n as unknown as GraphNode)
  })
  if (!nodes.some(n => isObj(n) && (n.kind === 'STAND' || n.kind === 'REMOTE_BAY'))) {
    errors.push('graph must contain at least one STAND or REMOTE_BAY node.')
  }
  const nodeById = new Map<string, GraphNode>()
  for (const n of goodNodes) nodeById.set(n.id, n)
  const edgeIds = new Set<string>()
  const goodEdges: GraphEdge[] = []
  edges.forEach((e, i) => {
    const path = `graph.edges[${i}]`
    if (!isObj(e)) {
      errors.push(`${path} must be an object.`)
      return
    }
    if (!isStr(e.id, 64)) errors.push(`${path}.id is required.`)
    else if (edgeIds.has(e.id)) errors.push(`${path}.id duplicates "${e.id}".`)
    else edgeIds.add(e.id)
    if (!isStr(e.source, 64) || !isStr(e.target, 64)) errors.push(`${path} must reference source and target node ids.`)
    else if (!nodeIds.has(e.source) || !nodeIds.has(e.target)) errors.push(`${path} references an unknown node.`)
    if (!isStr(e.kind, 40)) errors.push(`${path}.kind is required.`)
    if (!isStr(e.name, 100)) errors.push(`${path}.name is required.`)
    if (!isNum(e.length) || e.length <= 0 || e.length > 10000) errors.push(`${path}.length must be between 0 and 10000 m.`)
    if (!isNum(e.maxSpan) || e.maxSpan < 0 || e.maxSpan > 200) errors.push(`${path}.maxSpan must be between 0 and 200 m.`)
    if (!isNum(e.speedKt) || e.speedKt < 0 || e.speedKt > 400) errors.push(`${path}.speedKt must be between 0 and 400 kt.`)
    if (typeof e.oneWay !== 'boolean') errors.push(`${path}.oneWay must be a boolean.`)
    if (e.control !== undefined && !isPoint(e.control)) errors.push(`${path}.control must be a finite point.`)
    if (isStr(e.source) && isStr(e.target) && nodeIds.has(e.source) && nodeIds.has(e.target)) {
      const src = nodeById.get(e.source)
      const tgt = nodeById.get(e.target)
      if (src && tgt && (e.control === undefined || isPoint(e.control))) {
        const actual = e.control
          ? edgeArcLength(src, e.control as Point, tgt)
          : Math.hypot(tgt.x - src.x, tgt.y - src.y)
        if (isNum(e.length) && Math.abs(e.length - actual) > Math.max(0.045, actual * 0.0005)) {
          errors.push(`${path} edge length does not match geometry.`)
        }
      }
      goodEdges.push(e as unknown as GraphEdge)
    }
  })
  if (pack.graph?.standMeta !== undefined) {
    if (!isObj(pack.graph.standMeta)) errors.push('graph.standMeta must be an object.')
    else {
      for (const [id, meta] of Object.entries(pack.graph.standMeta)) {
        if (!nodeIds.has(id)) errors.push(`graph.standMeta.${id} references an unknown node.`)
        if (!isObj(meta)) errors.push(`graph.standMeta.${id} must be an object.`)
        else {
          if (meta.zone !== undefined && !isStr(meta.zone, 32)) errors.push(`graph.standMeta.${id}.zone is invalid.`)
          if (meta.enabledInGreybox !== undefined && typeof meta.enabledInGreybox !== 'boolean') {
            errors.push(`graph.standMeta.${id}.enabledInGreybox must be a boolean.`)
          }
          if (meta.isMarsChild !== undefined && typeof meta.isMarsChild !== 'boolean') {
            errors.push(`graph.standMeta.${id}.isMarsChild must be a boolean.`)
          }
        }
      }
    }
  }
  return { nodes: goodNodes, edges: goodEdges }
}

function validatePrefixRanks(errors: string[], path: string, value: unknown): void {
  const list = checkArray(errors, path, value)
  list.forEach((pr, i) => {
    if (!isObj(pr) || !isStr(pr.prefix, 32) || !isNum(pr.rank)) errors.push(`${path}[${i}] is invalid.`)
  })
}

function validateStandAffinity(errors: string[], value: unknown): StandAffinityConfig | undefined {
  if (!isObj(value)) {
    errors.push('traffic.standAffinity must be an object.')
    return undefined
  }
  const rules = checkArray(errors, 'traffic.standAffinity.rules', value.rules)
  if (rules.length > 32) errors.push('traffic.standAffinity.rules exceeds the 32-entry limit.')
  rules.forEach((rule: unknown, i: number) => {
    const path = `traffic.standAffinity.rules[${i}]`
    if (!isObj(rule)) {
      errors.push(`${path} must be an object.`)
      return
    }
    const r = rule as unknown as StandAffinityRule
    if (r.carriers !== undefined) {
      const list = checkArray(errors, `${path}.carriers`, r.carriers)
      list.forEach((c, j) => {
        if (!isStr(c, 8)) errors.push(`${path}.carriers[${j}] is invalid.`)
      })
    }
    if (r.preferences !== undefined) {
      const list = checkArray(errors, `${path}.preferences`, r.preferences)
      list.forEach((c, j) => {
        if (!isStr(c, 16)) errors.push(`${path}.preferences[${j}] is invalid.`)
      })
    }
    if (r.heavy !== undefined && typeof r.heavy !== 'boolean') errors.push(`${path}.heavy must be a boolean.`)
    validatePrefixRanks(errors, `${path}.prefixRanks`, r.prefixRanks)
    if (!isNum(r.fallback)) errors.push(`${path}.fallback must be a finite number.`)
  })
  validatePrefixRanks(errors, 'traffic.standAffinity.defaultPrefixRanks', value.defaultPrefixRanks)
  if (!isNum(value.defaultFallback)) errors.push('traffic.standAffinity.defaultFallback must be a finite number.')
  if (value.carrierTerminalRank !== undefined && !isNum(value.carrierTerminalRank)) {
    errors.push('traffic.standAffinity.carrierTerminalRank must be finite.')
  }
  return value as unknown as StandAffinityConfig
}

function validateProcedures(errors: string[], pack: AirportTemplatePack, stripCount: number): void {
  if (!pack.procedures) return
  const p = pack.procedures
  if (!isObj(p)) {
    errors.push('procedures shard must contain an object.')
    return
  }
  if (p.sids !== undefined) {
    if (!isObj(p.sids)) errors.push('procedures.sids must be an object.')
    else {
      for (const [key, list] of Object.entries(p.sids)) {
        if (!isStr(key, 16)) errors.push('procedures.sids key is invalid.')
        const arr = checkArray(errors, `procedures.sids.${key}`, list)
        arr.forEach((sid, i) => {
          if (!isStr(sid, 32)) errors.push(`procedures.sids.${key}[${i}] must be a non-empty string.`)
        })
      }
    }
  }
  if (p.arrivalFixes !== undefined) {
    const fixes = checkArray(errors, 'procedures.arrivalFixes', p.arrivalFixes)
    if (fixes.length > 200) errors.push('procedures.arrivalFixes exceeds the 200-entry limit.')
    const seen = new Set<string>()
    fixes.forEach((fx, i) => {
      const path = `procedures.arrivalFixes[${i}]`
      if (!isObj(fx)) {
        errors.push(`${path} must be an object.`)
        return
      }
      if (!isStr(fx.id, 16)) errors.push(`${path}.id is required.`)
      else if (seen.has(fx.id)) errors.push(`${path}.id duplicates "${fx.id}".`)
      else seen.add(fx.id)
      for (const key of ['bearingDeg', 'distanceNm', 'altitudeFt', 'x', 'y'] as const) {
        if (!isNum(fx[key])) errors.push(`${path}.${key} must be a finite number.`)
      }
    })
  }
  if (p.runwayRoles !== undefined) {
    if (!isObj(p.runwayRoles)) errors.push('procedures.runwayRoles must be an object.')
    else {
      for (const mode of ['normal', 'reversed', 'maintenance'] as const) {
        const roles = checkArray(errors, `procedures.runwayRoles.${mode}`, p.runwayRoles[mode])
        if (roles.length !== stripCount) {
          errors.push(`procedures.runwayRoles.${mode} must contain one role per runway strip (${stripCount}).`)
        }
        roles.forEach((role, i) => {
          if (!ROLE_VALUES.has(role as RunwayRole)) {
            errors.push(`procedures.runwayRoles.${mode}[${i}] must be ARR, DEP, MIX, or CLOSED.`)
          }
        })
      }
    }
  }
}

function validateAirside(errors: string[], pack: AirportTemplatePack): void {
  if (!pack.airside) return
  const a = pack.airside
  if (!isObj(a)) {
    errors.push('airside shard must contain an object.')
    return
  }
  if (a.hangars !== undefined) {
    const arr = checkArray(errors, 'airside.hangars', a.hangars)
    if (arr.length > 100) errors.push('airside.hangars exceeds the 100-entry limit.')
    arr.forEach((h, i) => {
      if (!isObj(h) || !isStr(h.id, 64) || !isStr(h.name, 120) || !isNum(h.x) || !isNum(h.y) || !isNum(h.heading) || !isNum(h.width) || !isNum(h.depth) || h.width! <= 0 || h.depth! <= 0) {
        errors.push(`airside.hangars[${i}] is invalid.`)
      }
    })
  }
  const exclusionZones = Array.isArray(a.exclusionZones) ? a.exclusionZones.filter(isObj) : []
  if (a.facilities !== undefined) {
    const arr = checkArray(errors, 'airside.facilities', a.facilities)
    if (arr.length > 200) errors.push('airside.facilities exceeds the 200-entry limit.')
    arr.forEach((f, i) => {
      if (!isObj(f) || !isStr(f.id, 64) || !isStr(f.name, 120) || !isStr(f.kind, 40) || !isNum(f.x) || !isNum(f.y) || !isNum(f.width) || !isNum(f.depth) || f.width! <= 0 || f.depth! <= 0) {
        errors.push(`airside.facilities[${i}] is invalid.`)
      } else if (f.gantryPoint !== undefined) {
        if (!isPoint(f.gantryPoint)) {
          errors.push(`airside.facilities[${i}].gantryPoint must be a finite point.`)
        } else {
          const gp = f.gantryPoint
          for (const z of exclusionZones) {
            if (isNum(z.minX) && isNum(z.maxX) && isNum(z.minY) && isNum(z.maxY) && gp.x > z.minX && gp.x < z.maxX && gp.y > z.minY && gp.y < z.maxY) {
              errors.push(`airside.facilities[${i}].gantryPoint lies inside exclusion zone ${String(z.id)}.`)
            }
          }
        }
      }
    })
  }
  if (a.supportBuildings !== undefined) {
    const arr = checkArray(errors, 'airside.supportBuildings', a.supportBuildings)
    if (arr.length > 200) errors.push('airside.supportBuildings exceeds the 200-entry limit.')
    arr.forEach((b, i) => {
      if (!isObj(b) || !isStr(b.id, 64) || !isStr(b.label, 120) || !isNum(b.x) || !isNum(b.y) || !isNum(b.width) || !isNum(b.depth) || b.width! <= 0 || b.depth! <= 0) {
        errors.push(`airside.supportBuildings[${i}] is invalid.`)
      }
    })
  }
  if (a.serviceRoads !== undefined) {
    const arr = checkArray(errors, 'airside.serviceRoads', a.serviceRoads)
    if (arr.length > 200) errors.push('airside.serviceRoads exceeds the 200-entry limit.')
    let totalRoadPoints = 0
    arr.forEach((r, i) => {
      if (!isObj(r) || !isStr(r.id, 64) || !isStr(r.kind, 32)) errors.push(`airside.serviceRoads[${i}] is invalid.`)
      else {
        checkPoints(errors, `airside.serviceRoads[${i}].points`, r.points)
        if (Array.isArray(r.points)) {
          if (r.points.length > 128) errors.push(`airside.serviceRoads[${i}].points exceeds the 128-point limit.`)
          totalRoadPoints += r.points.length
        }
      }
    })
    if (totalRoadPoints > 2000) errors.push('airside.serviceRoads total points exceed the 2000-point limit.')
  }
  if (a.exclusionZones !== undefined) {
    const arr = checkArray(errors, 'airside.exclusionZones', a.exclusionZones)
    if (arr.length > 200) errors.push('airside.exclusionZones exceeds the 200-entry limit.')
    arr.forEach((z, i) => {
      if (!isObj(z) || !isStr(z.id, 64) || (z.kind !== 'TERMINAL' && z.kind !== 'RUNWAY_SURFACE') || !isNum(z.minX) || !isNum(z.maxX) || !isNum(z.minY) || !isNum(z.maxY) || z.minX! > z.maxX! || z.minY! > z.maxY!) {
        errors.push(`airside.exclusionZones[${i}] is invalid.`)
      }
    })
  }
  if (a.gseFleetPerHangar !== undefined) {
    if (!isObj(a.gseFleetPerHangar)) errors.push('airside.gseFleetPerHangar must be an object.')
    else {
      if (Object.keys(a.gseFleetPerHangar).length > 100) errors.push('airside.gseFleetPerHangar exceeds the 100-entry limit.')
      for (const [k, v] of Object.entries(a.gseFleetPerHangar)) {
        if (!isStr(k, 64) || !isNum(v) || v < 0 || v > 50 || !Number.isInteger(v)) {
          errors.push(`airside.gseFleetPerHangar.${k} must be an integer between 0 and 50.`)
        }
      }
    }
  }
  if (a.baySlot !== undefined) {
    const bs = a.baySlot
    if (!isObj(bs) || !isObj(bs.columnOffsets) || !isNum(bs.jitterX) || !isNum(bs.depthOffsetM) || !isNum(bs.rowSpacingM)) {
      errors.push('airside.baySlot config is invalid.')
    } else {
      for (const kind of ['BAGGAGE', 'FUEL', 'TUG'] as const) {
        if (!isNum(bs.columnOffsets[kind])) errors.push(`airside.baySlot.columnOffsets.${kind} must be finite.`)
      }
    }
  }
}

function validateLandside(errors: string[], pack: AirportTemplatePack): void {
  if (!pack.landside) return
  if (!isObj(pack.landside) || !isObj(pack.landside.map)) {
    errors.push('landside shard must contain a map object.')
    return
  }
  const map = pack.landside.map
  for (const key of ['roads', 'lanes', 'zones', 'buildings', 'railLines', 'railStops', 'curbStops', 'crosswalks', 'parkingSpots', 'pedestrianWalks'] as const) {
    checkArray(errors, `landside.map.${key}`, map[key])
  }
  for (const key of ['roads', 'lanes', 'railLines'] as const) {
    const arr = Array.isArray(map[key]) ? map[key] : []
    arr.forEach((item, i) => {
      const path = `landside.map.${key}[${i}]`
      if (!isObj(item) || !isStr(item.id, 64)) {
        errors.push(`${path} must be an object with an id.`)
      } else {
        checkPoints(errors, `${path}.points`, item.points, 2)
      }
    })
  }
  const buildings = Array.isArray(map.buildings) ? map.buildings : []
  buildings.forEach((item, i) => {
    const path = `landside.map.buildings[${i}]`
    if (
      !isObj(item) ||
      !isStr(item.id, 64) ||
      !isNum(item.x) ||
      !isNum(item.y) ||
      !isNum(item.width) ||
      item.width <= 0 ||
      !isNum(item.depth) ||
      item.depth <= 0
    ) {
      errors.push(`${path} is invalid (requires id, finite x/y, positive width/depth).`)
    }
  })
  const zones = Array.isArray(map.zones) ? map.zones : []
  zones.forEach((item, i) => {
    const path = `landside.map.zones[${i}]`
    if (!isObj(item) || !isStr(item.id, 64) || !isNum(item.x) || !isNum(item.y)) {
      errors.push(`${path} is invalid (requires id and finite x/y).`)
    }
  })
}

function validateVisuals(errors: string[], pack: AirportTemplatePack): void {
  if (!pack.visuals) return
  if (!isObj(pack.visuals)) {
    errors.push('visuals shard must contain an object.')
    return
  }
  if (pack.visuals.pierStyles !== undefined) {
    if (!isObj(pack.visuals.pierStyles)) {
      errors.push('visuals.pierStyles must be an object.')
    } else {
      for (const [key, style] of Object.entries(pack.visuals.pierStyles)) {
        const path = `visuals.pierStyles.${key}`
        if (!isObj(style)) {
          errors.push(`${path} must be an object.`)
          continue
        }
        for (const field of ['label', 'accent', 'roofDay', 'roofNight', 'hullDay', 'hullNight', 'glassDay', 'glassNight'] as const) {
          if (!isStr(style[field], 120)) errors.push(`${path}.${field} must be a non-empty string.`)
        }
        if (!isNum(style.bayPitch) || style.bayPitch <= 0) {
          errors.push(`${path}.bayPitch must be a positive finite number.`)
        }
      }
    }
  }
  if (pack.visuals.surroundings !== undefined) {
    if (!isObj(pack.visuals.surroundings)) {
      errors.push('visuals.surroundings must be an object.')
    } else {
      for (const key of ['urban', 'water', 'rivers', 'roads', 'labels'] as const) {
        if (pack.visuals.surroundings[key] !== undefined) {
          checkArray(errors, `visuals.surroundings.${key}`, pack.visuals.surroundings[key])
        }
      }
    }
  }
}

function validateTraffic(errors: string[], pack: AirportTemplatePack): void {
  if (!pack.traffic) return
  const t = pack.traffic
  if (!isObj(t)) {
    errors.push('traffic shard must contain an object.')
    return
  }
  if (t.carriers !== undefined) {
    const arr = checkArray(errors, 'traffic.carriers', t.carriers)
    if (arr.length === 0) errors.push('traffic.carriers must contain at least one carrier.')
    if (arr.length > 64) errors.push('traffic.carriers exceeds the 64-entry limit.')
    const seen = new Set<string>()
    arr.forEach((c, i) => {
      const path = `traffic.carriers[${i}]`
      if (!isObj(c)) {
        errors.push(`${path} must be an object.`)
        return
      }
      if (!isStr(c.icao, 8) || !CARRIER_RE.test(c.icao)) errors.push(`${path}.icao is invalid.`)
      else if (seen.has(c.icao)) errors.push(`${path}.icao duplicates "${c.icao}".`)
      else seen.add(c.icao)
      if (!isStr(c.name, 120)) errors.push(`${path}.name is required.`)
      if (!isStr(c.terminal, 32)) errors.push(`${path}.terminal is required.`)
      if (!isNum(c.weight) || c.weight! <= 0) errors.push(`${path}.weight must be positive.`)
      let typeCount = 0
      for (const key of ['shortHaul', 'longHaul'] as const) {
        const list = checkArray(errors, `${path}.${key}`, c[key])
        typeCount += list.length
        list.forEach((x, j) => {
          if (!isStr(x, 16)) errors.push(`${path}.${key}[${j}] is invalid.`)
        })
      }
      if (typeCount === 0) {
        errors.push(`${path} must declare at least one shortHaul or longHaul aircraft type.`)
      }
    })
    if (t.defaultNarrowbodyCarrier !== undefined) {
      if (!isStr(t.defaultNarrowbodyCarrier, 8)) errors.push('traffic.defaultNarrowbodyCarrier must be a carrier ICAO.')
      else if (seen.size > 0 && !seen.has(t.defaultNarrowbodyCarrier)) {
        errors.push('traffic.defaultNarrowbodyCarrier must exist in traffic.carriers.')
      }
    }
  }
  if (t.standAffinity !== undefined) validateStandAffinity(errors, t.standAffinity)
}

function validateRoutes(errors: string[], pack: AirportTemplatePack): void {
  if (!pack.routes) return
  const r = pack.routes
  if (!isObj(r) || !isObj(r.routeCatalogue)) {
    errors.push('routes shard must contain a routeCatalogue object.')
    return
  }
  const cat = r.routeCatalogue
  const seen = new Set<string>()
  for (const key of ['domesticPorts', 'intlClosePorts', 'intlFarPorts', 'cargoPorts'] as const) {
    const list = checkArray(errors, `routes.routeCatalogue.${key}`, cat[key])
    list.forEach((port, i) => {
      if (!isStr(port, 8) || !PORT_RE.test(port)) {
        errors.push(`routes.routeCatalogue.${key}[${i}] must be a 4-character uppercase port code.`)
      } else if (seen.has(port)) {
        errors.push(`routes.routeCatalogue duplicates port "${port}".`)
      } else {
        seen.add(port)
      }
    })
  }
}

export function validateAirportTemplate(pack: AirportTemplatePack): string[] {
  const errors: string[] = []
  if (!isObj(pack)) return ['Airport template pack must be an object.']
  if (!isObj(pack.manifest)) return ['Airport template manifest is missing.']
  if (pack.manifest.templateVersion !== 1) errors.push('Unsupported airport templateVersion (expected 1).')
  validateMeta(errors, pack.manifest.meta)
  validateDataset(errors, pack.manifest.dataset)

  if (!isObj(pack.runways)) errors.push('runways shard is missing.')
  if (!isObj(pack.graph)) errors.push('graph shard is missing.')
  const strips = isObj(pack.runways) ? validateRunways(errors, pack) : []
  const stripCount = Array.isArray(pack.runways?.strips) ? pack.runways.strips.length : 0
  const graph = isObj(pack.graph) ? validateGraph(errors, pack) : { nodes: [], edges: [] }

  validateProcedures(errors, pack, stripCount)
  validateAirside(errors, pack)
  validateLandside(errors, pack)
  validateVisuals(errors, pack)
  validateTraffic(errors, pack)
  validateRoutes(errors, pack)

  if (strips.length === stripCount && graph.nodes.length === pack.graph?.nodes?.length && graph.edges.length === pack.graph?.edges?.length) {
    const schema = typeof pack.manifest.dataset?.schemaVersion === 'string' ? pack.manifest.dataset.schemaVersion : 'template-v1'
    const computed = computeLayoutHash(schema, graph.nodes, graph.edges)
    const declared = pack.manifest.dataset?.layoutHash
    if (typeof declared === 'string' && HASH_RE.test(declared) && declared !== computed) {
      errors.push(`manifest.dataset.layoutHash mismatch: declared ${declared}, computed ${computed}.`)
    }
  }

  return errors
}
