import type { Aircraft, Authority, GraphEdge, GraphNode, Phase, Point, Result, RoutePreview, Runway } from '../types'
import { DEG, FT, KT, NM, along, clamp, delta, lateral, range, toward } from '../flight/physics'
import { arrivalBrake } from '../flight/arrival'
import { availableExit } from '../surface/exit-availability'
import { syncTimetableInBlock, syncTimetableRunwayChanged } from '../ops/timetable'
import { spanLimit } from '../surface/rails'
import { catHoldSetback, standService } from '../surface/ramp'
import { blastBehind, taxiDynamics, taxiLimit } from '../surface/surface-control'
import { aircraftTurnEnvelope, planTaxiTurnFillet, sampleTaxiTurnFillet, taxiCornerSpeed, type TaxiTurnFillet } from '../surface/taxi-turn-fillet'
import { coursePoints, planCourse, planHoldOrbit, runwayVeto } from '../ops/planning'
import { resolveRunwayEnd } from '../flight/runway-lookup'
import { computeQueueSlot, enqueueArrival, shouldAutoHoldForSequence } from '../ops/arrival-queue'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { isTugCompatible, requiredTugClass } from './gse-engine'
import { deiceTakeoffBlockReason } from './08-airfield-integrity/winter-deicing-sub'
import { ensureReport, recordFlightScore } from '../report/score-ledger'
import {
  DT,
  fail,
  heavy,
  inbound,
  ok,
  pretty,
  type EngineContext,
  type Flight,
  type RailPlan,
  type SurfaceEngine,
} from './context'

const separation = (a: Flight, b: Flight) => Math.max((a.span + b.span) * 0.5 + 3, (a.length + b.length) * 0.5 + 5)
/** Real-world collinear nose-to-tail taxiway following distance (center-to-center). */
const followGap = (a: Flight, b: Flight) => {
  const tailBuffer = b.wake === 'J' ? 24 : b.wake === 'H' ? 18 : 11
  return (a.length + b.length) * 0.5 + tailBuffer
}

export function createSurfaceEngine(ctx: EngineContext): SurfaceEngine {
  const surface = ctx.surface
  const knownTaxiways = ctx.knownTaxiways

  // Spatial broad phase: a fixed 3 x 3 window bounds each wingtip query
  // independently of airport size. The 192 m bins include the maximum
  // 83 m footprint, braking distance and movement in the 100 ms refresh.
  const grid = new Map<number, Flight[]>()
  const cell = (p: Point) => Math.floor(p.x / 192) + Math.floor(p.y / 192) * 4096
  const offsets = [-4097, -4096, -4095, -1, 0, 1, 4095, 4096, 4097]
  const nearby: Flight[] = []

  function resetAuthority(a: Flight, preserveFillet = false) {
    a.authority = null
    a.clearanceLimitNodeId = ''
    a.route = []
    if (!preserveFillet) a.taxiTurn = undefined
    a.parkingBrake = true
    a.gs = a.ias = a.tas = 0
    a.cleared = false
  }

  function atNode(a: Flight, node: GraphNode, heading?: number) {
    a.lvpHold = undefined
    a.x = node.x
    a.y = node.y
    a.z = 0
    a.nodeId = node.id
    a.edgeId = ''
    a.edgeProgress = 0
    a.heading = a.track = heading ?? node.heading ?? a.heading
    resetAuthority(a)
  }

  function setEdge(a: Flight, e: GraphEdge, progress: number, reverse = false) {
    const u = clamp(progress, 0, e.length),
      pt = surface.sample(e, u)
    a.edgeId = e.id
    a.edgeProgress = u
    a.nodeId = u === 0 ? e.source : u === e.length ? e.target : ''
    a.x = pt.x
    a.y = pt.y
    a.heading = pt.heading + (reverse ? Math.PI : 0)
    a.track = pt.heading
  }

  function onRunway(a: Flight, r: Runway, progress: number) {
    a.taxiTurn = undefined
    const tracks = surface.strips.get(r.id)!
    const seg = tracks.find(x => x.end >= progress) ?? tracks.at(-1)!
    const u = clamp((progress - seg.start) / (seg.end - seg.start), 0, 1)
    setEdge(a, seg.edge, u * seg.edge.length)
    a.travel = Math.min(r.length, progress)
    a.distance = r.displaced - a.travel
  }

  function releaseToAir(a: Flight) {
    a.lvpHold = undefined
    a.taxiTurn = undefined
    a.followMe = undefined
    a.escortLead = undefined
    a.nodeId = ''
    a.edgeId = ''
    a.edgeProgress = 0
    a.authority = null
    a.parkingBrake = false
    a.clearanceLimitNodeId = ''
    a.route = []
    a.routeDestination = ''
    a.reservedStand = ''
    a.stand = ''
  }

  function pushEdge(a: Flight) {
    const target = heavy(a.wake) ? 60 : 40.6
    return surface.outgoing
      .get(a.nodeId)
      ?.filter(e => e.kind === 'PUSHBACK_ARC' && e.maxSpan >= a.span)
      .sort((l, r) => Math.abs(l.length - target) - Math.abs(r.length - target))[0]
  }

  function entryEdge(a: Flight) {
    return surface.outgoing.get(a.lvpHold || a.nodeId)?.find(e => e.kind === 'RWY_ENTRY' && e.runway === a.runway && e.maxSpan >= a.span)
  }

  function crossingEdge(a: Flight) {
    return surface.outgoing.get(a.lvpHold || a.nodeId)?.find(e => e.kind === 'RWY_CROSSING' && e.runway === a.crossRunway && e.maxSpan >= a.span)
  }

  function protectedRail(a: Flight, edge: GraphEdge) {
    const prefix = a.lvpHold && surface.edges.get(a.edgeId)
    return prefix ? [prefix.id, edge.id] : [edge.id]
  }

  function protectedIls(r: Runway, a: Flight) {
    const s = ctx.s
    const w = s.weather
    if (!w.lvp && w.ceiling >= 800 && w.visibility >= 2 * 1609) return false
    return s.aircraft.some(b => {
      if (a === b || !inbound(b) || isHeliType(b.type) || !b.runway || b.distance > 5 * NM || b.distance < -500) return false
      const target = ctx.engines.weather.runIfAssigned(b.runway)
      if (!target) return false
      if (ctx.engines.safety.physical(r, target.id)) return true
      const e = crossingEdge(a)
      if (!e) return false
      const p = surface.nodes.get(e.source),
        q = surface.nodes.get(e.target)
      return (
        !!p &&
        !!q &&
        Math.min(along(target, p), along(target, q)) < target.displaced + 350 &&
        Math.max(along(target, p), along(target, q)) > target.displaced - 430 &&
        (lateral(target, p) * lateral(target, q) <= 0 || Math.min(Math.abs(lateral(target, p)), Math.abs(lateral(target, q))) < 145)
      )
    })
  }

  function arrivalExit(a: Flight, r: Runway, station: number, fast = false, name?: string, preferLast = false) {
    const s = ctx.s
    return availableExit(
      a,
      r,
      s.aircraft,
      s.runways,
      surface,
      arrivalBrake(s.weather, !!ctx.o.night, a.expedited || fast),
      station,
      a.lahsoLimit,
      fast,
      name,
      preferLast
    )
  }

  function canUseExit(a: Flight, r: Runway, name: string) {
    return !!arrivalExit(a, r, a.travel, false, name)
  }

  function exitEdge(r: Runway, id: string) {
    const direct = surface.outgoing.get(r.id + ':' + id + ':out')?.find(e => e.kind === 'RWY_EXIT' && e.runway === r.id)
    if (direct) return direct
    for (const e of surface.edges.values()) {
      if (e.kind === 'RWY_EXIT' && e.runway === r.id && e.name === id) return e
    }
    return undefined
  }

  function remainingFilletPoints(f: TaxiTurnFillet, steps = 10): Point[] {
    const pts: Point[] = []
    for (let k = 0; k <= steps; k++) {
      const pt = sampleTaxiTurnFillet(f, f.progress + ((f.arcLen - f.progress) * k) / steps)
      pts.push({ x: pt.x, y: pt.y })
    }
    return pts
  }

  function taxiPoints(
    edges: string[],
    start: number,
    aircraft?: Pick<Aircraft, 'length' | 'wake' | 'type'>,
    allowFillets = true,
  ) {
    if (!edges.length) return []
    const lastEdge = surface.edges.get(edges.at(-1)!)
    const trimEnd =
      lastEdge && ctx.s.weather.lvp && surface.nodes.get(lastEdge.target)?.kind === 'HOLD_SHORT' ? catHoldSetback(lastEdge) : 0
    const ref = aircraft ?? { length: 37.6, wake: 'M' as const, type: 'A320' }
    const fillets: (TaxiTurnFillet | null)[] = new Array(Math.max(0, edges.length - 1)).fill(null)
    if (allowFillets) {
      for (let i = 0; i < edges.length - 1; i++) {
        const e = surface.edges.get(edges[i])
        const next = surface.edges.get(edges[i + 1])
        if (!e || !next) continue
        const junction = surface.nodes.get(e.target)
        if (!junction) continue
        const f = planTaxiTurnFillet(
          ref,
          e,
          next,
          junction,
          surface.sample(e, e.length).heading,
          surface.sample(next, 0).heading,
        )
        if (!f) continue
        if (i === 0 && start > e.length - f.entrySetback + 0.01) continue
        if (i === edges.length - 2 && trimEnd > 0 && f.exitOffset > Math.max(0, next.length - trimEnd - 1)) continue
        fillets[i] = f
      }
    }
    const out: Point[] = []
    for (let i = 0; i < edges.length; i++) {
      const e = surface.edges.get(edges[i])!
      const prevF = i > 0 ? fillets[i - 1] : null
      const curF = i < fillets.length ? fillets[i] : null
      const s0 = i === 0 ? start : prevF ? prevF.exitOffset : 0
      const eEnd = i === edges.length - 1 ? Math.max(s0, e.length - trimEnd) : curF ? e.length - curF.entrySetback : e.length
      if (!out.length) out.push(surface.sample(e, s0))
      if (eEnd > s0 + 1e-4) {
        const count = e.control ? 14 : 1
        for (let k = 1; k <= count; k++) out.push(surface.sample(e, s0 + ((eEnd - s0) * k) / count))
      }
      if (curF) {
        const steps = 10
        for (let k = 1; k <= steps; k++) {
          const pt = sampleTaxiTurnFillet(curF, (curF.arcLen * k) / steps)
          out.push({ x: pt.x, y: pt.y })
        }
      }
    }
    return out
  }

  function flightPath(id: string) {
    const a = ctx.s.aircraft.find(x => x.id === id)
    if (!a) return []
    if (a.pendingRoute) {
      if (a.taxiTurn && a.pendingRoute.edges[0] === a.taxiTurn.toEdgeId) {
        const remArc = remainingFilletPoints(a.taxiTurn)
        const tail = taxiPoints(a.pendingRoute.edges, a.pendingRoute.start, a)
        return tail.length > 1 ? [...remArc, ...tail.slice(1)] : remArc
      }
      return taxiPoints(a.pendingRoute.edges, a.pendingRoute.start, a)
    }
    if (a.pending === 'assign') return assignment(a, String(a.argument)).points
    if (a.pending) {
      const edge =
        a.pending === 'pushback'
          ? pushEdge(a)
          : a.pending === 'cross'
            ? crossingEdge(a)
            : a.state === 'HOLD_SHORT' && ['lineup', 'takeoff', 'immediate'].includes(a.pending)
              ? entryEdge(a)
              : undefined
      if (edge) return surface.points(protectedRail(a, edge), a.lvpHold ? a.edgeProgress : 0)
    }
    if (inbound(a) && a.distance > 0) {
      if (!a.runway && !a.fms) {
        const dist = Math.hypot(a.x, a.y)
        if (dist > 10.5 * NM) {
          const frac = (dist - 10.5 * NM) / dist
          return [{ x: a.x, y: a.y }, { x: a.x * (1 - frac), y: a.y * (1 - frac) }]
        }
        return [{ x: a.x, y: a.y }]
      }
      return coursePoints(a, ctx.engines.weather.runIfAssigned(a.runway), a.fms)
    }
    if (a.authority && a.route.length) {
      if (a.taxiTurn) {
        const remArc = remainingFilletPoints(a.taxiTurn)
        const tail = a.route.length > 1 ? taxiPoints(a.route.slice(1), a.taxiTurn.exitOffset, a, !a.amendment) : []
        return tail.length > 1 ? [...remArc, ...tail.slice(1)] : remArc
      }
      return a.authority === 'TAXI_ROUTE' ? taxiPoints(a.route, a.edgeProgress, a, !a.amendment) : surface.points(a.route, a.edgeProgress)
    }
    return []
  }

  function projectedPlan(a: Flight, request: string) {
    if (a.state === 'PARKED_AT_STAND' || a.state === 'PUSHING_BACK') {
      const push = pushEdge(a) ?? surface.edges.get(a.edgeId)
      if (!push) return null
      return plan(a, request, push.target)
    }
    return plan(a, request)
  }

  function assignment(a: Flight, argument: string) {
    const s = ctx.s
    const request = argument.toUpperCase().trim(),
      id = request.split(/\s+/)[0]
    const result = { phrase: '', reason: '', kind: '', points: [] as Point[] }
    const knownEnd = resolveRunwayEnd(s, id)
    if (!knownEnd) {
      result.reason = 'Unable. No available runway ' + id + ' in this phase.'
      return result
    }
    const r = knownEnd,
      current = ctx.engines.weather.runIfAssigned(a.runway)
    result.reason = runwayVeto(a, r, current, s.weather)
    if (result.reason) return result
    if (!ctx.engines.weather.runwayChoices(a.id).includes(id)) {
      result.reason = 'Unable. No available runway ' + id + ' in this phase.'
      return result
    }
    if (a.kind === 'arrival') {
      if (request !== id) {
        result.reason = 'Use RWY and a runway identifier.'
        return result
      }
      const slot = isHeliType(a.type) ? undefined : computeQueueSlot(s, a, id)
      const course =
        id === a.runway && a.state !== 'GO_AROUND'
          ? a.fms
          : planCourse(a, current, r, s.weather, slot && slot.requestedFafM > 0 ? { requestedFafM: slot.requestedFafM } : undefined)
      const autoHoldPreview =
        !!slot && !!course && shouldAutoHoldForSequence(s, slot, course.length + course.final)
      result.kind = autoHoldPreview ? 'HOLD' : (course?.kind ?? 'FINAL')
      result.points = coursePoints(a, r, course)
      const seqNote = slot && slot.rank > 0 ? `, number ${slot.rank} in sequence` : ''
      result.phrase =
        'expect runway ' +
        pretty(id) +
        seqNote +
        ', ' +
        (autoHoldPreview
          ? 'hold clear until spaced'
          : result.kind === 'PATTERN'
            ? 'join downwind, base and final'
            : result.kind === 'SIDESTEP'
              ? 'sidestep'
              : 'intercept final')
    } else {
      const p = projectedPlan(a, request)
      if (!p && a.state === 'TAXI_OUT') {
        result.reason = 'Unable, no forward taxi route from the next junction.'
        return result
      }
      result.kind = 'TAXI'
      if (p) {
        if (a.taxiTurn && p.edges[0] === a.taxiTurn.toEdgeId) {
          const remArc = remainingFilletPoints(a.taxiTurn)
          const tail = taxiPoints(p.edges, p.start, a)
          result.points = tail.length > 1 ? [...remArc, ...tail.slice(1)] : remArc
        } else {
          result.points = taxiPoints(p.edges, p.start, a)
        }
      }
      result.phrase = 'departure runway ' + pretty(id)
      if (a.state === 'TAXI_OUT' && p) {
        result.phrase +=
          ', amended taxi' +
          (p.via.length ? ' via ' + p.via.join(', ') : '') +
          ', hold short runway ' +
          pretty(surface.nodes.get(p.limit)?.runway ?? id) +
          ' at ' +
          (surface.nodes.get(p.limit)?.hold ?? p.destination)
      } else {
        result.phrase += ', await taxi clearance'
      }
    }
    return result
  }

  function previewAssignment(id: string, runway: string) {
    const a = ctx.s.aircraft.find(x => x.id === id)
    return a ? assignment(a, runway) : null
  }

  function assignRunway(a: Flight, argument: string) {
    const id = argument.toUpperCase().trim().split(/\s+/)[0],
      r = ctx.engines.weather.run(id)
    if (a.kind === 'arrival') {
      if (a.runway === id && a.state !== 'GO_AROUND') return
      const slot = isHeliType(a.type) ? undefined : computeQueueSlot(ctx.s, a, id)
      const course = planCourse(
        a,
        ctx.engines.weather.runIfAssigned(a.runway),
        r,
        ctx.s.weather,
        slot && slot.requestedFafM > 0 ? { requestedFafM: slot.requestedFafM } : undefined,
      )
      const projectedDistM = course.length + course.final
      const autoHold = !!slot && shouldAutoHoldForSequence(ctx.s, slot, projectedDistM)
      if (autoHold) {
        const radius = Math.max(1850, (a.gs * a.gs) / (9.80665 * Math.tan(25 * DEG)))
        a.fms = planHoldOrbit(a, a.track, radius, Math.max(a.z, 3500 * FT), 1)
        a.distance = Math.max(a.distance, projectedDistM)
      } else {
        a.fms = course
        a.distance = projectedDistM
      }
      a.runway = id
      a.holdingAtFix = false
      a.holdReminderAt = undefined
      syncTimetableRunwayChanged(ctx.s, a, id)
      a.cleared = false
      a.clearedAfter = false
      a.lahsoLimit = undefined
      a.visualTraffic = undefined
      a.authority = null
      a.speedOverride = 0
      a.speedTarget = 0
      a.assignedAltitude = undefined
      ctx.engines.session.setPhase(a, !autoHold && a.distance <= 6 * NM ? 'FINAL' : 'APPROACH')
      if (!isHeliType(a.type)) {
        const entry = enqueueArrival(ctx.s, a, id, ctx.s.time, autoHold)
        if (autoHold && entry) {
          const lead = entry.leadId ? ctx.s.aircraft.find(x => x.id === entry.leadId) : undefined
          ctx.engines.comms.log(
            a.callsign,
            `Sequence #${entry.rank} for runway ${pretty(id)}, holding clear until spaced${lead ? ` behind ${lead.callsign}` : ''}.`,
            'warning',
          )
        } else if (entry?.holdRequired) {
          ctx.engines.comms.log(a.callsign, `Sequence #${entry.rank} exceeds ${id} ILS join — expect extended pattern/hold.`, 'warning')
        }
      }
    } else if (a.state === 'TAXI_OUT') {
      a.amendment = argument
      a.assigned = true
      const p = projectedPlan(a, argument)
      if (p) a.reservedHold = p.nodeId
      return
    } else if (a.runway !== id) {
      ctx.engines.departures.assignDeparture(a, r)
      syncTimetableRunwayChanged(ctx.s, a, r.id)
      a.routeDestination = ''
      if (a.state === 'HOLD_SHORT') {
        a.taxiTurn = undefined
        a.edgeId = ''
        a.edgeProgress = 0
        ctx.engines.session.setPhase(a, 'READY_TO_TAXI')
      }
    }
    a.assigned = true
  }

  function amend(a: Flight) {
    if (!a.amendment || !a.nodeId) return false
    const request = a.amendment
    const p = plan(a, request, a.nodeId, a.edgeId)
    a.amendment = undefined
    a.reservedHold = ''
    if (!p) {
      resetAuthority(a)
      ctx.engines.session.setPhase(a, 'HOLD_POSITION')
      a.edgeId = ''
      a.edgeProgress = 0
      ctx.engines.comms.log(a.callsign, 'Unable amended route. Holding position at ' + a.nodeId + '.', 'warning')
      return true
    }
    const turn = Math.abs(delta(surface.sample(surface.edges.get(p.edges[0])!, 0).heading - a.heading))
    issueTaxi(a, p)
    if (turn > 30 * DEG) {
      a.gs = 0
      a.parkingBrake = true
      a.turnUntil = ctx.s.time + turn / (24 * DEG)
    }
    return true
  }

  function plan(a: Flight, arg = '', startAt = '', previous = ''): RailPlan | null {
    const s = ctx.s
    const taxiStates = ['TAXI_OUT', 'READY_TO_TAXI', 'HOLD_AFTER_VACATE', 'HOLD_POSITION']
    if (!startAt && !taxiStates.includes(a.state) && !(a.state === 'HOLD_SHORT' && !a.crossRunway)) return null
    const request = arg.toUpperCase().trim().replace(/^TO\s+/, '')
    const match = request ? /^([A-Z0-9:_-]+)(?:\s+VIA\s+([A-Z0-9,_ -]+))?$/.exec(request) : null
    if (request && !match) return null
    const desired = match?.[1] || '',
      via = match?.[2]?.split(/[ ,]+/).filter(Boolean) ?? []
    const progressive = desired.startsWith('IHP:')
    if (via.length > 12 || via.some(name => !knownTaxiways.has(name))) return null
    const heldArc = !startAt && a.taxiTurn ? surface.edges.get(a.taxiTurn.toEdgeId) : undefined
    const resume =
      heldArc ||
      (!startAt && (a.state === 'HOLD_POSITION' || a.state === 'TAXI_OUT' || a.state === 'TAXI_IN' || !!a.lvpHold) && a.edgeId
        ? surface.edges.get(a.edgeId)
        : undefined)
    const resumeStart = heldArc && a.taxiTurn ? a.taxiTurn.exitOffset : resume ? a.edgeProgress : 0
    const start = startAt || resume?.target || a.nodeId
    if (!start) return null
    const candidates: { node: GraphNode; name: string; runway: string; rank: number }[] = []
    const holdBefore = progressive && desired.startsWith('IHP:BEFORE-') ? desired.slice('IHP:BEFORE-'.length) : ''
    if (holdBefore && !knownTaxiways.has(holdBefore)) return null
    if (progressive) {
      const nodes = holdBefore ? surface.graph.nodes : [surface.nodes.get(desired.slice(4))]
      for (const n of nodes) {
        if (!n || n.kind !== 'TAXI_JUNCTION') continue
        if (!(surface.outgoing.get(n.id) ?? []).some(e => e.kind === 'TAXIWAY' && (!holdBefore || e.name.toUpperCase() === holdBefore))) continue
        if (s.aircraft.some(b => b !== a && b.z === 0 && (b.nodeId === n.id || b.reservedHold === n.id || b.clearanceLimitNodeId === n.id || range(b, n) < separation(a, b)))) {
          continue
        }
        candidates.push({ node: n, name: 'IHP:' + n.id, runway: a.runway, rank: 0 })
      }
    } else if (a.kind === 'arrival' || a.returning) {
      const isBig = heavy(a.wake)
      const rankStand = ctx.airport.traffic.standAffinityRank
      const desiredSize =
        a.type === 'H135' || a.type === 'AW139' || a.type === 'S92'
          ? 'HELI'
          : isBig
            ? 'LARGE'
            : ['C172', 'C510', 'C56X', 'AT76', 'DH8D', 'CRJ9', 'E75L', 'E190'].includes(a.type)
              ? 'SMALL'
              : 'MEDIUM'
      const isCharter = a.livery === 'SLV' || a.livery === 'HLI' || a.livery === 'CHX' || desiredSize === 'HELI'
      const sizePenalty = (n: GraphNode): number => {
        if (!n.standSize) return 0
        if (n.standSize === desiredSize) return 0
        if (desiredSize === 'HELI') return n.helipad ? 0 : 2
        const ord = { SMALL: 0, MEDIUM: 1, LARGE: 2, HELI: -1 }
        const diff = ord[n.standSize] - ord[desiredSize]
        return diff > 0 ? diff : 2
      }
      for (const n of surface.stands) {
        if ((desired && desired !== n.id) || spanLimit(n) < a.span || !ctx.engines.airportOps.standFree(n.id, a)) continue
        const affinity = rankStand(n.id, a.livery, isBig)
        const termPen = n.terminalKind ? (isCharter ? (n.terminalKind === 'CHARTER' ? 0 : 3) : n.terminalKind === 'CHARTER' ? 3 : 0) : 0
        candidates.push({
          node: n,
          name: n.id,
          runway: a.runway,
          rank: a.stand && n.id === a.stand ? 0 : affinity + sizePenalty(n) + termPen + 1,
        })
      }
      if (!candidates.length && !a.nodeId.startsWith('BAY')) {
        for (const n of surface.graph.nodes) {
          if (n.kind !== 'REMOTE_BAY' || (desired && desired !== n.id) || !ctx.engines.airportOps.standFree(n.id, a)) continue
          const charterBonus = isCharter && n.terminalKind === 'CHARTER' ? 0 : isCharter ? 4 : n.terminalKind === 'CHARTER' ? 4 : 0
          const padBonus = desiredSize === 'HELI' && n.helipad ? -1 : 0
          candidates.push({ node: n, name: n.id, runway: a.runway, rank: (n.remoteOps ? 11 : 10) + charterBonus + padBonus })
        }
      }
    } else if (
      (desired === 'DEICE_PAD' ||
        (!desired &&
          s.deice?.active &&
          a.kind === 'departure' &&
          !a.returning &&
          !isHeliType(a.type) &&
          deiceTakeoffBlockReason(s.deice, a, s.time, surface.nodes.has('DEICE_PAD')))) &&
      surface.nodes.has('DEICE_PAD') &&
      a.nodeId !== 'DEICE_PAD'
    ) {
      const slotStage = s.deice?.slots[a.id]?.stage
      if (slotStage === 'TYPE_I' || slotStage === 'TYPE_IV') return null
      candidates.push({ node: surface.nodes.get('DEICE_PAD')!, name: 'DEICE_PAD', runway: a.runway, rank: 0 })
    } else {
      for (const rid of ctx.engines.weather.runwayChoices(a.id)) {
        const r = ctx.engines.weather.run(rid)
        if ((!desired && r.id !== a.runway) || runwayVeto(a, r, ctx.engines.weather.runIfAssigned(a.runway), s.weather)) continue
        for (const h of r.holds) {
          const id = r.id + ':' + h.id
          if (desired && desired !== h.id && desired !== id && desired !== r.id) continue
          if (heavy(a.wake) && h.offset !== Math.min(...r.holds.map(x => x.offset))) continue
          if (!ctx.engines.departures.validTakeoffDistance(a, r, h.offset, 70)) continue
          const node = surface.nodes.get(id)
          if (!node || !surface.outgoing.get(id)?.some(e => e.kind === 'RWY_ENTRY' && e.maxSpan >= a.span)) continue
          let queuedCount = 0
          for (const b of s.aircraft) {
            if (b === a || b.z > 0) continue
            let usesBar = false
            for (const used of [b.nodeId, b.lvpHold, b.reservedHold, b.clearanceLimitNodeId]) {
              if (!used) continue
              const bar = surface.nodes.get(used)
              if (used === id || (bar?.kind === 'HOLD_SHORT' && range(node, bar) < separation(a, b))) {
                usesBar = true
                break
              }
            }
            if (usesBar) queuedCount++
          }
          // Allow realistic departure queues behind a busy full-length hold (e.g. heavy widebody at a busy hold),
          // while still preferring unoccupied holds first so narrowbodies spread across N1/N2/N3.
          if (queuedCount >= 5) continue
          const baseRank = a.routeDestination === id ? 0 : h.offset <= 165 ? 1 : 2
          candidates.push({ node, name: h.id, runway: r.id, rank: queuedCount > 0 ? 10 + queuedCount + baseRank : baseRank })
        }
      }
    }
    const opposed = new Set<string>()
    const localOpposed = new Set<string>()
    if (holdBefore) {
      for (const e of surface.graph.edges) {
        if (e.name.toUpperCase() === holdBefore) {
          opposed.add(e.id)
          localOpposed.add(e.id)
        }
      }
    }
    const incoming = surface.edges.get(previous) || resume
    if (incoming) {
      for (const edge of surface.outgoing.get(start) ?? []) {
        if (edge.target === incoming.source || Math.abs(delta(surface.sample(incoming, incoming.length).heading - surface.sample(edge, 0).heading)) > 155 * DEG) {
          opposed.add(edge.id)
          localOpposed.add(edge.id)
        }
      }
    }
    for (const b of s.aircraft) {
      if (a === b || b.z > 0) continue
      const nearby = range(a, b) < 320
      const release =
        b.pending === 'pushback'
          ? pushEdge(b)?.target
          : b.state === 'PUSHING_BACK'
            ? b.clearanceLimitNodeId || b.nodeId
            : b.state === 'READY_TO_TAXI'
              ? b.nodeId
              : ''
      if (release) {
        for (const [id, d] of surface.releaseClearance.get(release) ?? []) {
          if (d < separation(a, b)) {
            opposed.add(id)
            if (nearby) localOpposed.add(id)
          }
        }
      }
      const route =
        b.pendingRoute?.edges ??
        (b.route.length
          ? b.route
          : b.state === 'HOLD_POSITION'
            ? b.taxiTurn
              ? [b.taxiTurn.fromEdgeId, b.taxiTurn.toEdgeId]
              : [b.edgeId]
            : [])
      for (const id of route) {
        for (const reverse of surface.opposite.get(id) ?? []) {
          opposed.add(reverse)
          if (nearby) localOpposed.add(reverse)
        }
      }
      // Prevent nose-to-nose deadlocks near runway-crossing hold links or vacated exit mouths,
      // while allowing same-direction traffic to close up in a realistic departure queue.
      if (b.state === 'HOLD_AFTER_VACATE' || b.state === 'HOLD_SHORT' || b.state === 'HOLD_POSITION') {
        for (const edge of surface.graph.edges) {
          if (edge.kind !== 'TAXIWAY') continue
          const tgt = surface.nodes.get(edge.target)
          if (!tgt || (tgt.kind !== 'HOLD_SHORT' && !tgt.id.endsWith(':app'))) continue
          const edgeHeading = surface.sample(edge, edge.length).heading
          if (Math.cos(edgeHeading - b.heading) > 0.25) continue
          if (range(b, tgt) < separation(a, b) + 6) {
            opposed.add(edge.id)
            if (nearby) localOpposed.add(edge.id)
          }
        }
      }
    }
    if (resume && localOpposed.has(resume.id)) return null
    let best: RailPlan | null = null,
      cost = Infinity
    const evaluateCandidates = (blockedEdges: Set<string>) => {
      for (const c of candidates) {
        const path = surface.route(start, c.node.id, a.span, via, true, blockedEdges)
        if (!path) continue
        const full = resume ? [resume.id, ...path] : path.slice()
        if (!full.length) continue
        const distance = full.reduce((m, id) => m + surface.edges.get(id)!.length, 0)
        const value = c.rank * 100000 + distance
        if (value >= cost) continue
        const stop = full.findIndex(id => surface.edges.get(id)!.kind === 'RWY_CROSSING')
        const edges = stop === -1 ? full : full.slice(0, stop)
        if (!edges.length) continue
        const limit = surface.edges.get(edges.at(-1)!)!.target
        const names: string[] = []
        for (const id of edges) {
          const e = surface.edges.get(id)!
          if (e.name && e.name !== names.at(-1) && e.kind === 'TAXIWAY') names.push(e.name)
        }
        best = { edges, progressive, destination: c.name, nodeId: c.node.id, runway: c.runway, limit, via: names, start: resumeStart }
        cost = value
      }
    }
    evaluateCandidates(opposed)
    // If distant opposing traffic (e.g. on the far side of a runway crossing) blocked the full route,
    // fall back to local conflict avoidance so aircraft at remote terminals (e.g. T4) aren't trapped in READY_TO_TAXI.
    if (!best) evaluateCandidates(localOpposed)
    return best
  }

  function previewRoute(id: string, arg = ''): RoutePreview | null {
    const a = ctx.s.aircraft.find(x => x.id === id)
    if (!a) return null
    const p = plan(a, arg)
    if (!p) return null
    const pts =
      a.taxiTurn && p.edges[0] === a.taxiTurn.toEdgeId
        ? (() => {
            const remArc = remainingFilletPoints(a.taxiTurn)
            const tail = taxiPoints(p.edges, p.start, a)
            return tail.length > 1 ? [...remArc, ...tail.slice(1)] : remArc
          })()
        : taxiPoints(p.edges, p.start, a)
    return { points: pts, destination: p.destination, nodeId: p.nodeId, via: p.via, limit: p.limit }
  }

  function beginRail(a: Flight, edges: string[], authority: Exclude<Authority, null>, phase: Phase, start = 0) {
    if (!edges.length) throw Error('Empty movement authority')
    const first = surface.edges.get(edges[0])!
    const continuingArc = !!a.taxiTurn && authority === 'TAXI_ROUTE' && edges[0] === a.taxiTurn.toEdgeId
    if (!(first.source === a.nodeId || first.id === a.edgeId || continuingArc)) throw Error('Disconnected movement authority')
    if (continuingArc && a.taxiTurn) {
      a.route = [a.taxiTurn.fromEdgeId, ...edges]
      a.authority = authority
      a.parkingBrake = false
      a.clearanceLimitNodeId = surface.edges.get(edges.at(-1)!)!.target
      ctx.engines.session.setPhase(a, phase)
      return
    }
    a.taxiTurn = undefined
    a.route = edges.slice()
    a.authority = authority
    a.parkingBrake = false
    a.clearanceLimitNodeId = surface.edges.get(edges.at(-1)!)!.target
    ctx.engines.session.setPhase(a, phase)
    setEdge(a, first, start, authority === 'PUSHBACK')
  }

  function issueTaxi(a: Flight, p: RailPlan) {
    a.lvpHold = undefined
    if (a.kind === 'departure' && !a.returning) {
      if (a.stand && standService(surface.nodes.get(a.stand), a).powerOut) {
        ctx.engines.airportOps.markReleasedStand(a.stand)
        a.stand = ''
      }
      const r = ctx.engines.weather.run(p.runway)
      if (a.runway !== p.runway) ctx.engines.departures.assignDeparture(a, r)
      if (!p.progressive && p.destination !== 'DEICE_PAD') {
        a.hold = p.destination
        const hMatch = r.holds.find(h => h.id === a.hold)
        if (hMatch) a.offset = hMatch.offset
      }
    } else if (!p.progressive) {
      a.stand = surface.nodes.get(p.nodeId)?.kind === 'REMOTE_BAY' ? '' : p.destination
    }
    a.reservedStand = ''
    a.reservedHold = ''
    a.routeDestination = p.nodeId
    beginRail(a, p.edges, 'TAXI_ROUTE', a.kind === 'arrival' || a.returning ? 'TAXI_IN' : 'TAXI_OUT', p.start)
  }

  function refreshGrid() {
    grid.clear()
    for (const a of ctx.s.aircraft) {
      if (a.z <= 5) {
        const k = cell(a),
          bucket = grid.get(k)
        if (bucket) bucket.push(a)
        else grid.set(k, [a])
      }
    }
  }

  function neighbours(a: Flight) {
    const k = cell(a)
    nearby.length = 0
    for (const offset of offsets) {
      const bin = grid.get(k + offset)
      if (bin) nearby.push(...bin)
    }
    return nearby
  }

  const wakeRank = (w: Flight['wake']) => (w === 'J' ? 4 : w === 'H' ? 3 : w === 'M' ? 2 : 1)

  function hasSurfacePriority(a: Flight, b: Flight): boolean {
    if (a.since !== b.since) return a.since < b.since
    const rankA = wakeRank(a.wake),
      rankB = wakeRank(b.wake)
    if (rankA !== rankB) return rankA > rankB
    return a.id < b.id
  }

  function trafficAhead(a: Flight, e: GraphEdge, remaining: number) {
    const next = surface.edges.get(a.route[1])
    let free = Infinity
    for (const b of neighbours(a)) {
      if (b === a || b.z > 0 || b.state === 'HANDED_OFF' || b.state === 'GO_AROUND') continue
      const sep = separation(a, b)
      const trailGap = followGap(a, b)
      const aligned = Math.cos(a.track - b.heading) > 0.57
      if (b.edgeId === e.id && b.edgeProgress >= a.edgeProgress) {
        free = Math.min(free, b.edgeProgress - a.edgeProgress - trailGap)
        if (!b.taxiTurn) continue
      }
      if (b.nodeId === e.target) free = Math.min(free, remaining - (aligned ? trailGap : sep))
      if (b.edgeId && b.edgeId !== e.id && b.authority === 'TAXI_ROUTE') {
        const other = surface.edges.get(b.edgeId)!
        if (other.target === e.target && !hasSurfacePriority(a, b)) {
          free = Math.min(free, remaining - sep - 3)
        }
      }
      if (next && b.edgeId === next.id) free = Math.min(free, remaining + b.edgeProgress - (aligned ? trailGap : sep))
      if (next && b.edgeId) {
        const other = surface.edges.get(b.edgeId)!
        if (other.source === next.target && other.target === next.source) free = Math.min(free, remaining - sep)
      }
      const dx = b.x - a.x,
        dy = b.y - a.y
      if (Math.abs(dx) > sep + 65 || Math.abs(dy) > sep + 65) continue
      const d = Math.hypot(dx, dy),
        ahead = dx * Math.sin(a.track) + dy * Math.cos(a.track)
      if (ahead <= 0.001) continue
      // E09 fix: if our next route edge turns away at e.target and `b` sits beyond that junction
      // (e.g. SCR1560 turning north onto N at A@12 while BSP2896 waits east at A@11), don't project
      // a straight-ahead blocking cylinder straight through the turn-off into unrelated traffic!
      if (next && b.edgeId && b.edgeId !== next.id && b.edgeId !== e.id) {
        const turnNode = surface.nodes.get(e.target)
        if (turnNode) {
          const nextH = surface.sample(next, 0).heading
          const turnAngle = Math.abs(delta(nextH - a.track))
          if (turnAngle > 40 * DEG) {
            const bx = b.x - turnNode.x,
              by = b.y - turnNode.y
            const alongNext = bx * Math.sin(nextH) + by * Math.cos(nextH)
            const distToTurn = Math.hypot(bx, by)
            if (alongNext <= 5 && distToTurn > (a.span + b.span) * 0.35 + 4) continue
          }
        }
      }
      const lateralDistance = Math.sqrt(Math.max(0, d * d - ahead * ahead))
      if (lateralDistance >= sep) continue
      const gap = ahead - Math.sqrt(sep * sep - lateralDistance * lateralDistance)
      if (gap > remaining + 2) continue
      const bYields = b.authority === 'TAXI_ROUTE' && !b.mechanical && hasSurfacePriority(a, b)
      if (!bYields || gap < 1) free = Math.min(free, gap)
    }
    return free
  }

  function finishRail(a: Flight, e: GraphEdge) {
    const s = ctx.s
    const done = a.state,
      n = surface.nodes.get(e.target)!,
      r = ctx.engines.weather.run(a.runway)
    const endHeading = a.heading
    a.nodeId = n.id
    a.route = []
    if (done === 'LINE_UP') {
      a.followMe = undefined
      a.escortLead = undefined
      a.ready = true
      a.lineupReadyAt = s.time
      a.travel = along(r, n)
      a.distance = r.displaced - a.travel
      if (a.cleared && !a.returning) {
        ctx.engines.departures.startRoll(a)
        return
      }
      resetAuthority(a)
      a.heading = a.track = r.heading
      ctx.engines.comms.log(a.callsign, 'Lined up and waiting, runway ' + pretty(r.id) + '.')
      return
    }
    resetAuthority(a)
    if (done === 'PUSHING_BACK') {
      if (a.followMe) {
        a.followMe.waiting = true
        a.escortLead = 0
      }
      ctx.engines.airportOps.markReleasedStand(a.stand)
      ctx.engines.airportOps.stage(a, 'TUG_DISCONNECT', heavy(a.wake) ? 43 : 32)
      ctx.engines.comms.interphone(a, 'Brakes set, disconnecting tug — hold engines until we’re clear.')
      return
    }
    if (done === 'CROSSING_RWY') {
      const crossed = a.crossRunway
      a.crossRunway = ''
      s.stats.crossings++
      s.stats.score += 25
      recordFlightScore(ensureReport(s.stats), a, {
        at: s.ticks,
        simTime: s.time,
        reason: 'crossing',
        label: 'Runway crossing',
        delta: 25,
      })
      ctx.engines.session.setPhase(a, a.kind === 'arrival' || a.returning ? 'HOLD_AFTER_VACATE' : 'READY_TO_TAXI')
      if (a.followMe) {
        a.followMe.waiting = true
      }
      ctx.engines.comms.log(a.callsign, 'Clear of runway ' + crossed + ', ready for onward taxi.', 'success')
      return
    }
    if (done === 'VACATING') {
      const clearDist = Math.abs(lateral(r, n)) - r.width * 0.5
      const tailClear = clearDist >= a.length + 10
      if (a.kind === 'arrival') ctx.engines.session.movement(a)
      a.moveAt = s.time
      a.crossRunway = ''
      a.routeDestination = ''
      a.frequency = 'TWR'
      ctx.engines.session.setPhase(a, 'HOLD_AFTER_VACATE')
      if (a.followMe) {
        a.followMe.waiting = true
        a.escortLead = 0
      }
      if (tailClear) {
        a.groundContactDue = true
        a.nextHandoffCall = s.time + 32
        ctx.engines.comms.log(a.callsign, 'Runway ' + pretty(r.id) + ' vacated at ' + a.exit + ', tail clear — ready for Ground.', 'success')
      } else {
        a.groundContactDue = false
        ctx.engines.comms.log(a.callsign, 'Stopped past ' + a.exit + ' — tail not yet clear of runway ' + pretty(r.id) + '; Tower retains.', 'warning')
      }
      return
    }
    if (n.kind === 'REMOTE_BAY') {
      if (n.remoteOps) {
        a.followMe = undefined
        a.escortLead = undefined
        a.stand = n.id
        a.heading = a.track = n.heading ?? endHeading
        ctx.engines.session.setPhase(a, 'PARKED_AT_STAND')
        ctx.engines.airportOps.startTurn(a)
        syncTimetableInBlock(s, a)
        ctx.engines.comms.log(a.callsign, 'On blocks at remote stand ' + n.id + ', stairs and buses requested.', 'success')
        return
      }
      a.stand = ''
      a.routeDestination = ''
      if (a.followMe) a.followMe.waiting = true
      ctx.engines.session.setPhase(a, 'HOLD_AFTER_VACATE')
      ctx.engines.comms.log(a.callsign, 'Holding at remote bay ' + n.id + ' — let us know when a stand opens up.')
      return
    }
    if (n.kind === 'STAND') {
      a.followMe = undefined
      a.escortLead = undefined
      a.stand = n.id
      a.heading = a.track = n.heading ?? endHeading
      a.moveAt = s.time
      ctx.engines.session.setPhase(a, 'PARKED_AT_STAND')
      ctx.engines.airportOps.startTurn(a)
      syncTimetableInBlock(s, a)
      ctx.engines.comms.log(a.callsign, 'On stand ' + n.id + ', shutting down. Thanks for your help.', 'success')
      return
    }
    const x = surface.outgoing.get(n.id)?.find(edge => edge.kind === 'RWY_CROSSING')
    if (x) {
      a.crossRunway = x.runway!
      a.hold = n.hold ?? x.name
      a.heading = a.track = surface.sample(x, 0).heading
    }
    if (n.kind === 'HOLD_SHORT' || x) {
      if (a.followMe) a.followMe.waiting = true
      ctx.engines.session.setPhase(a, 'HOLD_SHORT')
      if (!x && a.frequency === 'GND') {
        a.towerContactDue = true
        ctx.engines.comms.log(a.callsign, 'Holding short runway ' + pretty(r.id) + ' at ' + a.hold + ' — ready for Tower handoff.')
      } else {
        a.towerContactDue = false
        a.frequency = 'TWR'
        ctx.engines.comms.log(a.callsign, 'Holding short runway ' + pretty(a.crossRunway || r.id) + ' at ' + a.hold + '.')
      }
      return
    }
    if (a.followMe) a.followMe.waiting = true
    ctx.engines.session.setPhase(a, 'HOLD_POSITION')
  }

  function filletCurveSpeedCap(a: Flight, fromE: GraphEdge, toE: GraphEdge, radius: number): number {
    const s = ctx.s
    let limit = Math.min(taxiLimit(fromE), taxiLimit(toE))
    if (a.state === 'VACATING') limit = Math.min(20, Math.max(limit, 12))
    if (a.state === 'CROSSING_RWY') limit = Math.min(22, Math.max(limit, 12))
    if (s.weather.lvp) limit = Math.min(10, limit)
    if (a.followMe && a.authority === 'TAXI_ROUTE') limit = Math.min(limit, 12)
    const edgeCap = Math.min(
      limit,
      fromE.speedKt || limit,
      toE.speedKt || limit,
    )
    return taxiCornerSpeed(a, radius, s.weather.surface, edgeCap * KT)
  }

  function filletTrafficAhead(
    a: Flight,
    f: TaxiTurnFillet,
    fromE: GraphEdge,
    next: GraphEdge,
    baseArcS: number,
    offsetAhead = 0,
  ): number {
    const arcRem = Math.max(0, f.arcLen - baseArcS)
    const nextExitH = surface.sample(next, next.length).heading
    const myToEnd = offsetAhead + arcRem + (next.length - f.exitOffset)
    const sampleCount = clamp(Math.ceil(arcRem / 3), 6, 24)
    let free = Infinity
    for (const b of neighbours(a)) {
      if (b === a || b.z > 0 || b.state === 'HANDED_OFF' || b.state === 'GO_AROUND') continue
      const sep = separation(a, b)
      const trailGap = followGap(a, b)
      const alignedNext = Math.cos(nextExitH - b.heading) > 0.57
      if (b.edgeId === next.id) {
        free = Math.min(free, Math.max(0, offsetAhead + arcRem + (b.edgeProgress - f.exitOffset) - trailGap))
        continue
      }
      if (b.taxiTurn?.toEdgeId === next.id) {
        free = Math.min(free, Math.max(0, offsetAhead + arcRem - trailGap))
        continue
      }
      if (b.nodeId === next.target) {
        free = Math.min(free, Math.max(0, myToEnd - (alignedNext ? trailGap : sep)))
        continue
      }
      if (b.edgeId && b.edgeId !== next.id && b.edgeId !== fromE.id) {
        const other = surface.edges.get(b.edgeId)
        if (other) {
          if (other.source === next.target && other.target === next.source) {
            free = Math.min(free, Math.max(0, offsetAhead))
            continue
          }
          if (b.authority === 'TAXI_ROUTE' && other.target === next.target) {
            if (!hasSurfacePriority(a, b)) {
              free = Math.min(free, Math.max(0, myToEnd - sep - 3))
            }
          }
        }
      }
      if (b.edgeId === fromE.id && b.edgeProgress < a.edgeProgress && !b.taxiTurn) continue
      // Check swept circular arc separation so exit-side / converging-curve blockers are caught early.
      const quickDist = Math.hypot(b.x - f.center.x, b.y - f.center.y)
      if (quickDist > f.radius + sep + 12) continue
      for (let i = 0; i <= sampleCount; i++) {
        const arcS = baseArcS + (arcRem * i) / sampleCount
        const pt = sampleTaxiTurnFillet(f, arcS)
        const dx = b.x - pt.x
        const dy = b.y - pt.y
        if (i === 0 && dx * Math.sin(pt.heading) + dy * Math.cos(pt.heading) <= 0) continue
        if (Math.hypot(dx, dy) < sep) {
          const bYields = b.authority === 'TAXI_ROUTE' && !b.mechanical && hasSurfacePriority(a, b) && i > 0
          if (!bYields || offsetAhead + (arcS - baseArcS) < 1) {
            free = Math.min(free, Math.max(0, offsetAhead + (arcS - baseArcS) - 1))
          }
          break
        }
      }
    }
    return free
  }

  function smoothBrakeRate(gs: number, stop: number, brake: number): number {
    if (stop <= 0) return Math.max(brake, 3.2)
    const reqBrake = (gs * gs) / (2 * Math.max(0.5, stop))
    const excess = clamp((reqBrake - brake) / 1.5, 0, 1)
    const maxEmerg = Math.max(brake, 3.2)
    return brake + (maxEmerg - brake) * excess
  }

  function alignedLeadSpeedCap(
    a: Flight,
    e: GraphEdge,
    next: GraphEdge | undefined,
    remaining: number,
    nextExitOffset = 0,
  ): number {
    let cap = Infinity
    for (const b of neighbours(a)) {
      if (b === a || b.z > 0 || b.state === 'HANDED_OFF' || b.state === 'GO_AROUND') continue
      if (Math.cos(a.track - b.heading) <= 0.57) continue
      let gap = Infinity
      if (b.edgeId === e.id && b.edgeProgress >= a.edgeProgress) {
        gap = b.edgeProgress - a.edgeProgress - followGap(a, b)
      } else if (next && b.edgeId === next.id) {
        gap = remaining + (b.edgeProgress - nextExitOffset) - followGap(a, b)
      } else if (b.nodeId === e.target) {
        gap = remaining - followGap(a, b)
      }
      if (gap < 35) {
        const margin = Math.max(0, gap)
        cap = Math.min(cap, Math.max(0, b.gs + margin * 0.22))
      }
    }
    return cap
  }

  function railStep(a: Flight) {
    const s = ctx.s
    if (!a.authority || !a.route.length) {
      a.gs = a.ias = a.tas = 0
      a.parkingBrake = true
      return
    }
    if (a.mechanical && a.mechanical !== 'STABILISING' && a.mechanical !== 'TOGA') {
      a.gs = 0
      a.parkingBrake = true
      return
    }
    if (a.taxiTurn) {
      const f = a.taxiTurn
      const fromE = surface.edges.get(f.fromEdgeId)
      const toE = surface.edges.get(f.toEdgeId)
      if (!fromE || !toE) {
        a.taxiTurn = undefined
      } else {
        const arcRem = Math.max(0, f.arcLen - f.progress)
        const vCurve = filletCurveSpeedCap(a, fromE, toE, f.radius)
        const dynamics = taxiDynamics(a, s.weather.surface)
        const brake = a.state === 'VACATING' || a.state === 'CROSSING_RWY' ? 2.8 : dynamics.brake
        const accel = a.authority === 'TAXI_ROUTE' ? dynamics.accel : a.state === 'CROSSING_RWY' ? 2.1 : 1.5
        const nextIsLast = a.route.length === 2
        const nextRolling = a.state === 'LINE_UP' && a.cleared && a.rolling && !a.returning
        const nextBar = s.weather.lvp && nextIsLast && a.authority === 'TAXI_ROUTE' ? surface.nodes.get(toE.target) : undefined
        const nextLvpTrim = nextBar?.kind === 'HOLD_SHORT' ? catHoldSetback(toE) : 0
        const nextStopDist = (nextIsLast && !nextRolling) || nextLvpTrim > 0 ? Math.max(0, toE.length - f.exitOffset - nextLvpTrim) : Infinity
        let stop = arcRem
        if (a.state !== 'LINE_UP' && a.state !== 'CROSSING_RWY') {
          stop = Math.min(stop, filletTrafficAhead(a, f, fromE, toE, f.progress, 0))
        }
        if (a.authority === 'TAXI_ROUTE' && a.span < 24 && neighbours(a).some(b => b !== a && blastBehind(b, a))) {
          stop = 0
          if ((a.blastSince ?? -60) + 25 <= s.time) {
            a.blastSince = s.time
            ctx.engines.comms.log(a.callsign, 'Holding for jet blast from heavy aircraft.', 'warning')
          }
        }
        let target = Math.min(vCurve, Math.sqrt(2 * brake * (arcRem + nextStopDist)))
        if (a.followMe && (a.authority === 'TAXI_ROUTE' || a.authority === 'CROSS_RWY')) {
          const wanted = a.length / 2 + 21
          const previous = a.escortLead ?? 0
          const advance = (a.authority === 'CROSS_RWY' ? 22 : s.weather.lvp ? 10 : 12) * KT * DT
          const distance = Math.min(wanted, previous + advance)
          const aheadAlong = f.progress + distance
          let escort: { x: number; y: number; heading: number }
          let sidestep = 7
          if (aheadAlong <= f.arcLen) {
            escort = sampleTaxiTurnFillet(f, aheadAlong)
          } else {
            let routeAhead = f.exitOffset + (aheadAlong - f.arcLen)
            let routeEdge = toE
            for (const id of a.route.slice(2)) {
              if (routeAhead <= routeEdge.length) break
              const nextRouteEdge = surface.edges.get(id)
              if (!nextRouteEdge) break
              routeAhead -= routeEdge.length
              routeEdge = nextRouteEdge
            }
            const limitAt = routeEdge === toE && nextLvpTrim > 0 ? Math.max(f.exitOffset, toE.length - nextLvpTrim) : routeEdge.length
            escort = surface.sample(routeEdge, Math.min(routeAhead, limitAt))
            if (routeAhead >= limitAt) sidestep = 12
          }
          const blocked = neighbours(a).some(b => a !== b && b.z === 0 && b.state !== 'PARKED_AT_STAND' && range(b, escort) < b.span * 0.5 + 12)
          if (!blocked) {
            a.followMe = {
              x: escort.x + Math.cos(escort.heading) * sidestep,
              y: escort.y - Math.sin(escort.heading) * sidestep,
              heading: escort.heading,
              waiting: false,
            }
            a.escortLead = Math.max(0, distance - a.gs * DT)
          } else {
            a.followMe.waiting = true
          }
          if (!blocked && a.authority === 'TAXI_ROUTE' && distance < Math.min(wanted - 3, arcRem + nextStopDist - 5)) {
            const escortSpd = (s.weather.lvp ? 10 : 12) * KT
            const ratio = clamp((distance - wanted * 0.55) / Math.max(1, wanted * 0.45), 0, 1)
            target = Math.min(target, escortSpd * ratio)
          }
          if (blocked) stop = Math.min(stop, Math.max(0, previous - wanted * 0.62))
        }
        if (stop <= 0 && arcRem > 1e-6) {
          a.gs = 0
          a.parkingBrake = true
          return
        }
        target = Math.min(target, alignedLeadSpeedCap(a, fromE, toE, arcRem, f.exitOffset))
        if (stop < arcRem) target = Math.min(target, Math.sqrt(2 * brake * Math.max(0, stop)))
        const stepRate =
          target < a.gs
            ? smoothBrakeRate(a.gs, stop, brake)
            : accel * clamp((target - a.gs) / 1.5, 0.25, 1)
        a.gs = Math.max(0, toward(a.gs, target, DT * stepRate))
        a.parkingBrake = a.gs === 0
        const ds = Math.max(0, Math.min(arcRem, stop, a.gs * DT))
        f.progress += ds
        const pt = sampleTaxiTurnFillet(f, f.progress)
        a.x = pt.x
        a.y = pt.y
        a.heading = a.track = pt.heading
        a.nodeId = ''
        a.edgeId = fromE.id
        a.edgeProgress = clamp(
          fromE.length - f.entrySetback + (f.progress / Math.max(1e-6, f.arcLen)) * Math.max(0, f.entrySetback - 0.01),
          0,
          Math.max(0, fromE.length - 0.01),
        )
        if (arcRem - ds <= 1e-6) {
          a.taxiTurn = undefined
          a.route.shift()
          setEdge(a, toE, f.exitOffset)
        }
        return
      }
    }
    if (s.time < a.turnUntil) {
      // Fallback smooth nosewheel-steering turn for reversals/micro-segments without a circular fillet.
      const nextEdge = surface.edges.get(a.route[0])
      if (nextEdge) {
        const targetH = surface.sample(nextEdge, 0).heading
        const maxYaw = heavy(a.wake) ? 26 * DEG : 34 * DEG
        const diff = delta(targetH - a.heading)
        const yawRate = clamp(Math.abs(diff) * 2.5, 4 * DEG, maxYaw)
        a.heading += clamp(diff, -yawRate * DT, yawRate * DT)
        a.track = a.heading
      }
      a.gs = 0
      a.parkingBrake = true
      return
    }
    const e = surface.edges.get(a.route[0])!
    const remaining = Math.max(0, e.length - a.edgeProgress),
      last = a.route.length === 1
    const next = surface.edges.get(a.route[1])
    const dynamics = taxiDynamics(a, s.weather.surface)
    const brake = a.state === 'VACATING' || a.state === 'CROSSING_RWY' ? 2.8 : a.authority === 'TAXI_ROUTE' ? dynamics.brake : 1.4
    const accel = a.authority === 'TAXI_ROUTE' ? dynamics.accel : a.state === 'CROSSING_RWY' ? 2.1 : 1.5
    let limit = a.authority === 'PUSHBACK' ? 3.5 : taxiLimit(e)
    if (a.state === 'LINE_UP') limit = 10
    if (a.state === 'VACATING') limit = 20
    if (a.state === 'CROSSING_RWY') limit = 22
    if (s.weather.lvp) limit = Math.min(10, limit)
    if (a.followMe && a.authority === 'TAXI_ROUTE') limit = Math.min(limit, 12)
    let target = Math.min(limit, e.speedKt || limit) * KT
    if (a.authority === 'PUSHBACK') {
      const seconds = heavy(a.wake) ? 40 : 25
      const plateau = (2 * e.length) / (seconds + Math.sqrt(Math.max(0, seconds ** 2 - 2 * e.length * (1 / 1.5 + 1 / 1.4))))
      const startRamp = clamp(0.35 + (a.edgeProgress / 4) * 0.65, 0.35, 1)
      const endRamp = clamp(0.25 + (remaining / 6) * 0.75, 0.25, 1)
      target = Math.min(target, plateau * Math.min(startRamp, endRamp))
    }
    const bar = s.weather.lvp && last && a.authority === 'TAXI_ROUTE' ? surface.nodes.get(e.target) : undefined
    const protectedBar = bar?.kind === 'HOLD_SHORT' ? catHoldSetback(e) : 0
    const nextLvpTrim =
      s.weather.lvp && a.route.length === 2 && a.authority === 'TAXI_ROUTE' && next && surface.nodes.get(next.target)?.kind === 'HOLD_SHORT'
        ? catHoldSetback(next)
        : 0
    const canFillet =
      !!next &&
      !last &&
      e.target !== a.clearanceLimitNodeId &&
      !a.amendment &&
      (a.authority === 'TAXI_ROUTE' || a.state === 'VACATING' || a.state === 'CROSSING_RWY') &&
      a.state !== 'PUSHING_BACK' &&
      a.state !== 'LINE_UP' &&
      protectedBar === 0 &&
      next.source === e.target
    const rawFillet = canFillet
      ? planTaxiTurnFillet(
          a,
          e,
          next!,
          surface.nodes.get(e.target)!,
          surface.sample(e, e.length).heading,
          surface.sample(next!, 0).heading,
        )
      : null
    const fillet =
      rawFillet &&
      a.edgeProgress <= e.length - rawFillet.entrySetback + 0.01 &&
      (nextLvpTrim === 0 || rawFillet.exitOffset <= Math.max(0, next!.length - nextLvpTrim - 1))
        ? rawFillet
        : null
    if (fillet && next) {
      const vCurve = filletCurveSpeedCap(a, e, next, fillet.radius)
      const entryRem = Math.max(0, remaining - fillet.entrySetback)
      const nextIsLast = a.route.length === 2
      const nextRolling = a.state === 'LINE_UP' && a.cleared && a.rolling && !a.returning
      const nextStopDist = (nextIsLast && !nextRolling) || nextLvpTrim > 0 ? Math.max(0, next.length - fillet.exitOffset - nextLvpTrim) : Infinity
      target = Math.min(target, Math.sqrt(vCurve * vCurve + 2 * brake * entryRem))
      if (Number.isFinite(nextStopDist)) {
        target = Math.min(target, Math.sqrt(2 * brake * (entryRem + fillet.arcLen + nextStopDist)))
      }
    } else if (next) {
      const curveTarget = taxiLimit(next) * KT
      target = Math.min(target, Math.sqrt(curveTarget * curveTarget + 2.8 * remaining))
    }
    // 2-edge look-ahead across short connectors (< 120 m) so aircraft decelerate early for downstream turns or hold bars.
    if (next && next.length < 120 && a.route[2]) {
      const after = surface.edges.get(a.route[2])
      if (after) {
        const distToAfter = remaining + next.length
        const afterLimit = Math.min(taxiLimit(after), after.speedKt || taxiLimit(after)) * KT
        target = Math.min(target, Math.sqrt(afterLimit * afterLimit + 2 * brake * distToAfter))
        const afterNode = surface.nodes.get(after.target)
        if (afterNode?.kind === 'HOLD_SHORT' && a.authority === 'TAXI_ROUTE' && a.route.length === 3) {
          const afterLvp = s.weather.lvp ? catHoldSetback(after) : 0
          const stopDist = Math.max(0, distToAfter + after.length - afterLvp)
          target = Math.min(target, Math.sqrt(2 * brake * stopDist))
        }
      }
    }
    const turn = !fillet && next && surface.nodes.get(e.target)?.stopTurn ? Math.abs(delta(surface.sample(e, e.length).heading - surface.sample(next, 0).heading)) : 0
    const sharp = turn > 30 * DEG
    const rolling = a.state === 'LINE_UP' && a.cleared && a.rolling && !a.returning
    let stop = (last && !rolling) || sharp ? remaining : Infinity
    const lvpStop = protectedBar > 0 ? Math.max(0, remaining - protectedBar) : Infinity
    if (lvpStop < 0.006) {
      resetAuthority(a)
      a.lvpHold = e.target
      a.hold = bar?.hold ?? a.hold
      a.crossRunway = surface.outgoing.get(e.target)?.find(edge => edge.kind === 'RWY_CROSSING')?.runway ?? ''
      ctx.engines.session.setPhase(a, 'HOLD_SHORT')
      ctx.engines.comms.log(a.callsign, 'Holding at CAT II/III point for runway ' + pretty(a.crossRunway || a.runway) + '.')
      return
    }
    stop = Math.min(stop, lvpStop)
    if (a.followMe && (a.authority === 'TAXI_ROUTE' || a.authority === 'CROSS_RWY')) {
      const wanted = a.length / 2 + 21,
        previous = a.escortLead ?? 0
      const advance = (a.authority === 'CROSS_RWY' ? 22 : s.weather.lvp ? 10 : 12) * KT * DT
      const distance = Math.min(wanted, previous + advance)
      let ahead = distance + a.edgeProgress,
        routeEdge = e
      for (const id of a.route.slice(1)) {
        if (ahead <= routeEdge.length) break
        const nextRouteEdge = surface.edges.get(id)
        if (!nextRouteEdge) break
        ahead -= routeEdge.length
        routeEdge = nextRouteEdge
      }
      const limitAt = e === routeEdge ? Math.min(e.length, a.edgeProgress + Math.min(remaining, lvpStop)) : routeEdge.length
      const escort = surface.sample(routeEdge, Math.min(ahead, limitAt))
      const blocked = neighbours(a).some(b => a !== b && b.z === 0 && b.state !== 'PARKED_AT_STAND' && range(b, escort) < b.span * 0.5 + 12)
      const sidestep = routeEdge === e && ahead >= limitAt ? 12 : 7
      if (!blocked) {
        a.followMe = { x: escort.x + Math.cos(escort.heading) * sidestep, y: escort.y - Math.sin(escort.heading) * sidestep, heading: escort.heading, waiting: false }
        a.escortLead = Math.max(0, distance - a.gs * DT)
      } else {
        a.followMe.waiting = true
      }
      if (!blocked && a.authority === 'TAXI_ROUTE' && distance < Math.min(wanted - 3, remaining - 5)) {
        const escortSpd = (s.weather.lvp ? 10 : 12) * KT
        const ratio = clamp((distance - wanted * 0.55) / Math.max(1, wanted * 0.45), 0, 1)
        target = Math.min(target, escortSpd * ratio)
      }
      if (blocked) stop = Math.min(stop, Math.max(0, previous - wanted * 0.62))
    }
    if (a.state !== 'LINE_UP' && a.state !== 'CROSSING_RWY') {
      stop = Math.min(stop, trafficAhead(a, e, remaining))
      target = Math.min(target, alignedLeadSpeedCap(a, e, next, remaining))
      if (fillet && next) {
        const entryRem = Math.max(0, remaining - fillet.entrySetback)
        stop = Math.min(stop, filletTrafficAhead(a, fillet, e, next, 0, entryRem))
      }
    }

    // Deadlock recovery tug: if stopped nose-to-belly or nose-to-nose against another stopped aircraft,
    // verify a compatible tug AND clear reverse space for the full tow group before reversing along its edge.
    const reverseSpaceClear = (targetProg: number): boolean => {
      if (a.edgeProgress <= 2 || targetProg >= a.edgeProgress - 1e-4) return false
      const rearReq = a.length * 0.5 + 8
      for (const b of neighbours(a)) {
        if (b === a || b.z > 0 || b.state === 'HANDED_OFF' || b.state === 'GO_AROUND') continue
        const dx = b.x - a.x
        const dy = b.y - a.y
        const behind = -(dx * Math.sin(a.heading) + dy * Math.cos(a.heading))
        if (behind <= 0) continue
        const lat = Math.abs(dx * Math.cos(a.heading) - dy * Math.sin(a.heading))
        const latLimit = (a.span + b.span) * 0.5 + 3
        if (lat >= latLimit) continue
        const sweepBack = (a.edgeProgress - targetProg) + rearReq + b.length * 0.5
        if (behind < sweepBack) return false
      }
      return true
    }
    const pickRecoveryTug = (): string | undefined | null => {
      const gse = s.gse
      if (!gse || !gse.vehicles.some(v => v.kind === 'TUG')) return undefined
      const match = gse.vehicles.find(
        v =>
          v.kind === 'TUG' &&
          v.state === 'PARKED_IN_HANGAR' &&
          isTugCompatible(v.tugClass, a.wake) &&
          !s.aircraft.some(o => o !== a && o.recoveryTow?.tugId === v.id),
      )
      return match ? match.id : null
    }
    if (a.recoveryTow?.engaged) {
      if (!reverseSpaceClear(a.recoveryTow.targetProgress)) {
        a.gs = 0
        a.parkingBrake = true
        return
      }
      const towBack = 2.6 * DT
      const nextProg = Math.max(a.recoveryTow.targetProgress, a.edgeProgress - towBack)
      const moved = a.edgeProgress - nextProg
      const prevH = a.heading
      setEdge(a, e, nextProg, true)
      a.heading = a.track = prevH
      a.gs = moved > 1e-5 ? 2.6 : 0
      a.parkingBrake = false
      if (nextProg <= a.recoveryTow.targetProgress + 0.1 || nextProg <= 2.0) {
        a.recoveryTow = undefined
        resetAuthority(a)
        a.routeDestination = ''
        a.gs = 0
        a.parkingBrake = true
        ctx.engines.session.setPhase(a, 'HOLD_POSITION')
        ctx.engines.comms.log(a.callsign, 'Tug clear, holding position for new taxi clearance.')
      }
      return
    }
    if (a.authority === 'TAXI_ROUTE' && stop <= 0.1 && remaining > 0.0001 && a.edgeProgress > 2 && a.state !== 'LINE_UP' && a.state !== 'CROSSING_RWY') {
      const blocker = neighbours(a).find(b => {
        if (b === a || b.z > 0 || b.gs > 0.05 || (b.authority !== 'TAXI_ROUTE' && b.state !== 'HOLD_POSITION')) return false
        const sep = separation(a, b)
        const d = range(a, b)
        if (d >= sep + 12) return false
        const dx = b.x - a.x, dy = b.y - a.y
        const ahead = dx * Math.sin(a.track) + dy * Math.cos(a.track)
        if (ahead <= 2) return false
        // Only treat crossing belly or opposing nose-to-nose as deadlocks (never normal departure queues).
        if (Math.cos(a.track - b.heading) >= 0.35) return false
        return b.state === 'HOLD_POSITION' || !!b.mechanical || !hasSurfacePriority(a, b)
      })
      if (blocker) {
        const targetProgress = Math.max(2, a.edgeProgress - Math.max(22, separation(a, blocker) + 14 - range(a, blocker)))
        if (!a.recoveryTow || a.recoveryTow.blockerId !== blocker.id) {
          a.recoveryTow = {
            blockerId: blocker.id,
            startedAt: s.time,
            targetProgress,
            engaged: false,
            tugClass: requiredTugClass(a.wake),
          }
        } else if (s.time - a.recoveryTow.startedAt >= 6) {
          const tugId = pickRecoveryTug()
          if (tugId !== null && reverseSpaceClear(targetProgress)) {
            a.recoveryTow.tugId = tugId ?? undefined
            a.recoveryTow.targetProgress = targetProgress
            a.recoveryTow.engaged = true
            ctx.engines.comms.log(a.callsign, `${a.recoveryTow.tugClass} recovery tug${tugId ? ' ' + tugId : ''} connected, reversing clear of ${blocker.callsign}.`)
            return
          }
        }
      } else if (a.recoveryTow) {
        a.recoveryTow = undefined
      }
    } else if (a.recoveryTow && !a.recoveryTow.engaged) {
      a.recoveryTow = undefined
    }
    if (a.authority === 'TAXI_ROUTE' && a.span < 24 && neighbours(a).some(b => b !== a && blastBehind(b, a))) {
      stop = 0
      if ((a.blastSince ?? -60) + 25 <= s.time) {
        a.blastSince = s.time
        ctx.engines.comms.log(a.callsign, 'Holding for jet blast from heavy aircraft.', 'warning')
      }
    }
    if (stop <= 0 && remaining > 0.0001) {
      a.gs = 0
      a.parkingBrake = true
      return
    }
    target = Math.min(target, Math.sqrt(2 * brake * Math.max(0, stop)))
    const steered = a.authority === 'TAXI_ROUTE' || a.state === 'VACATING' || a.state === 'CROSSING_RWY'
    if (steered && !a.taxiTurn && a.state !== 'PUSHING_BACK' && a.state !== 'LINE_UP') {
      // Nosewheel yaw-lag cap: slow down while the fuselage is still swinging round a corner.
      const headErr = Math.abs(delta(surface.sample(e, a.edgeProgress).heading - a.heading))
      if (headErr > 4 * DEG) {
        const lagCap = 2.0 + 6.0 * clamp(1 - headErr / (60 * DEG), 0, 1)
        target = Math.min(target, lagCap)
      }
    }
    const stepRate =
      target < a.gs
        ? smoothBrakeRate(a.gs, stop, brake)
        : accel * clamp((target - a.gs) / 1.5, 0.25, 1)
    a.gs = Math.max(0, toward(a.gs, target, DT * stepRate))
    a.parkingBrake = a.gs === 0
    const ds = Math.max(0, Math.min(remaining, stop, a.gs * DT))
    if (fillet && next && a.edgeProgress + ds >= e.length - fillet.entrySetback) {
      const entryPos = e.length - fillet.entrySetback
      const entryRem = Math.max(0, entryPos - a.edgeProgress)
      const carry = Math.min(fillet.arcLen, Math.max(0, a.edgeProgress + ds - entryPos), Math.max(0, stop - entryRem))
      if (carry >= fillet.arcLen - 1e-6) {
        a.taxiTurn = undefined
        a.route.shift()
        setEdge(a, next, fillet.exitOffset)
      } else {
        a.taxiTurn = { ...fillet, progress: carry }
        const pt = sampleTaxiTurnFillet(a.taxiTurn, carry)
        a.x = pt.x
        a.y = pt.y
        a.heading = a.track = pt.heading
        a.nodeId = ''
        a.edgeId = e.id
        a.edgeProgress = clamp(
          entryPos + (carry / Math.max(1e-6, fillet.arcLen)) * Math.max(0, fillet.entrySetback - 0.01),
          0,
          Math.max(0, e.length - 0.01),
        )
      }
      return
    }
    const headBefore = a.heading
    setEdge(a, e, a.edgeProgress + ds, a.state === 'PUSHING_BACK')
    if (steered && a.state !== 'PUSHING_BACK' && a.state !== 'LINE_UP') {
      // Bicycle-model yaw limit: yawRate = v * tan(steer) / wheelbase (realistic swept corner, no heading snap).
      const env = aircraftTurnEnvelope(a)
      const steer = Math.min(env.maxSteerRad, 45 * DEG)
      const maxYaw = (Math.max(a.gs, 1.0) * Math.tan(steer)) / env.wheelbase
      const want = delta(a.heading - headBefore)
      a.heading = headBefore + clamp(want, -maxYaw * DT, maxYaw * DT)
      a.track = a.heading
    }
    if (remaining - ds > 1e-7) return
    if (a.amendment && amend(a)) return
    if (last || e.target === a.clearanceLimitNodeId) {
      finishRail(a, e)
      return
    }
    if (!next || next.source !== e.target) throw Error('Disconnected rail route')
    const prevHeading = a.heading
    if (sharp) {
      a.gs = 0
      a.parkingBrake = true
      a.turnUntil = s.time + turn / (24 * DEG)
    }
    a.route.shift()
    setEdge(a, next, 0)
    // Preserve incoming heading on sharp corners so the turn animates smoothly during turnUntil!
    if (sharp || a.authority === 'TAXI_ROUTE' || a.state === 'VACATING' || a.state === 'CROSSING_RWY') {
      if (a.state !== 'PUSHING_BACK' && a.state !== 'LINE_UP') a.heading = a.track = prevHeading
    }
  }

  const FOLLOW_ME_STATES = new Set([
    'ROLLOUT',
    'VACATING',
    'HOLD_AFTER_VACATE',
    'TAXI_IN',
    'PARKED_AT_STAND',
    'PUSHING_BACK',
    'READY_TO_TAXI',
    'TAXI_OUT',
    'HOLD_SHORT',
    'HOLD_POSITION',
    'CROSSING_RWY',
  ])

  function offsetPoint(p: { x: number; y: number }, heading: number, ahead: number, right: number) {
    return {
      x: p.x + Math.sin(heading) * ahead + Math.cos(heading) * right,
      y: p.y + Math.cos(heading) * ahead - Math.sin(heading) * right,
      heading,
    }
  }

  function followMeAnchor(a: Flight): ({ x: number; y: number; heading: number; lead: number }) | null {
    const lastId = a.route[a.route.length - 1]
    if ((a.state === 'VACATING' || a.state === 'PUSHING_BACK') && lastId) {
      const endEdge = surface.edges.get(lastId)
      if (endEdge) {
        const pt = surface.sample(endEdge, endEdge.length)
        return { ...offsetPoint(pt, pt.heading, 0, 10), lead: 0 }
      }
    }
    if (a.state === 'ROLLOUT') {
      const r = a.runway ? ctx.engines.weather.run(a.runway) : undefined
      let exit = r && a.exit ? exitEdge(r, a.exit) : undefined
      if (!exit && r) {
        // Fallback strictly to a runway exit hold clear of the runway strip — never spawn on the active runway.
        const candidates = [...surface.edges.values()].filter(e => e.kind === 'RWY_EXIT' && e.runway === r.id)
        let bestDist = Infinity
        for (const cand of candidates) {
          const entry = surface.sample(cand, 0)
          const d = Math.hypot(entry.x - a.x, entry.y - a.y)
          if (d < bestDist) {
            bestDist = d
            exit = cand
          }
        }
      }
      if (exit) {
        const pt = surface.sample(exit, exit.length)
        return { ...offsetPoint(pt, pt.heading, 0, 10), lead: 0 }
      }
      return null
    }
    if (a.state === 'PARKED_AT_STAND') {
      const push = pushEdge(a)
      if (push) {
        const pt = surface.sample(push, push.length)
        return { ...offsetPoint(pt, pt.heading, 0, 10), lead: 0 }
      }
    }
    if (a.route.length > 0 && a.edgeId) {
      const curEdge = surface.edges.get(a.edgeId)
      if (curEdge) {
        const targetAhead = a.length * 0.5 + 16
        const actualLead = Math.max(0, Math.min(curEdge.length - a.edgeProgress, targetAhead))
        const pt = surface.sample(curEdge, a.edgeProgress + actualLead)
        return { ...offsetPoint(pt, pt.heading, 0, 9), lead: a.authority === 'TAXI_ROUTE' || a.authority === 'CROSS_RWY' ? actualLead : 0 }
      }
    }
    return { ...offsetPoint(a, a.heading, a.length * 0.5 + 16, 10), lead: 0 }
  }

  const REVERSE_ELIGIBLE_STATES = new Set<Phase>([
    'TAXI_OUT',
    'TAXI_IN',
    'HOLD_POSITION',
    'HOLD_SHORT',
    'HOLD_AFTER_VACATE',
    'READY_TO_TAXI',
  ])

  const isSafeReverseEdgeKind = (kind: string) => kind === 'TAXIWAY' || kind === 'TAXILANE'
  const isBlockedReverseNodeKind = (kind: string) => kind === 'HOLD_SHORT' || kind === 'RWY_THRESHOLD' || kind === 'RWY_EXIT'

  function findPrevSafeEdge(e: GraphEdge, a: Flight): GraphEdge | undefined {
    const incomingH = surface.sample(e, 0).heading
    let best: GraphEdge | undefined
    let bestScore = -Infinity
    for (const cand of surface.edges.values()) {
      if (cand.id === e.id || cand.target !== e.source) continue
      if (!isSafeReverseEdgeKind(cand.kind)) continue
      if (cand.maxSpan < a.span) continue
      const score = Math.cos(delta(surface.sample(cand, cand.length).heading - incomingH))
      if (score >= 0.85 && score > bestScore) {
        bestScore = score
        best = cand
      }
    }
    return best
  }

  function resolveReverseEdge(a: Flight): GraphEdge | undefined {
    if (a.edgeId) {
      const e = surface.edges.get(a.edgeId)
      if (e && isSafeReverseEdgeKind(e.kind)) return e
    }
    if (a.nodeId) {
      const node = surface.nodes.get(a.nodeId)
      if (node && isBlockedReverseNodeKind(node.kind)) return undefined
      let best: GraphEdge | undefined
      let bestAlign = -Infinity
      for (const cand of surface.edges.values()) {
        if (cand.target !== a.nodeId) continue
        if (!isSafeReverseEdgeKind(cand.kind)) continue
        if (cand.maxSpan < a.span) continue
        const align = Math.cos(delta(surface.sample(cand, cand.length).heading - a.heading))
        if (align >= 0.85 && align > bestAlign) {
          bestAlign = align
          best = cand
        }
      }
      return best
    }
    return undefined
  }

  function reverseSpaceClearAt(a: Flight, rearMeters: number): boolean {
    const s = ctx.s
    const fx = Math.sin(a.heading)
    const fy = Math.cos(a.heading)
    const rx = Math.cos(a.heading)
    const ry = -Math.sin(a.heading)
    for (const b of s.aircraft) {
      if (b === a || b.z > 0 || b.state === 'HANDED_OFF' || b.state === 'GO_AROUND') continue
      const dx = b.x - a.x
      const dy = b.y - a.y
      const behind = -(dx * fx + dy * fy)
      if (behind <= 0) continue
      const lat = Math.abs(dx * rx + dy * ry)
      const peerLat = Math.max(b.span, b.length) * 0.5
      if (lat >= a.span * 0.5 + peerLat + 3) continue
      if (behind < rearMeters + (a.length + Math.max(b.length, b.span)) * 0.5 + 6) return false
    }
    if (s.gse) {
      for (const v of s.gse.vehicles) {
        if (v.state === 'PARKED_IN_HANGAR' || (v.kind === 'TUG' && v.flightId === a.id)) continue
        const dx = v.x - a.x
        const dy = v.y - a.y
        const behind = -(dx * fx + dy * fy)
        if (behind <= 0) continue
        const lat = Math.abs(dx * rx + dy * ry)
        if (lat >= a.span * 0.5 + 4) continue
        const trainExtra = v.dollyPoses?.length ? v.dollyPoses.length * 4.5 : 0
        if (behind < rearMeters + a.length * 0.5 + 8 + trainExtra) return false
      }
    }
    if (s.airside?.vehicles) {
      for (const av of s.airside.vehicles) {
        const dx = av.x - a.x
        const dy = av.y - a.y
        const behind = -(dx * fx + dy * fy)
        if (behind <= 0) continue
        const lat = Math.abs(dx * rx + dy * ry)
        if (lat >= a.span * 0.5 + 4) continue
        if (behind < rearMeters + a.length * 0.5 + 8) return false
      }
    }
    return true
  }

  function reverseVeto(a: Flight, distM?: number): string {
    if (isHeliType(a.type)) return 'Helicopters do not require tug reverse tow.'
    if (!REVERSE_ELIGIBLE_STATES.has(a.state)) {
      return 'Reverse tow is only available while taxiing or holding clear of runways.'
    }
    if (a.recoveryTow?.mode === 'ATC_REVERSE') return 'Reverse tow already active.'
    const edge = resolveReverseEdge(a)
    if (!edge) return 'Unable, no safe non-runway taxiway behind aircraft.'
    const usableBehind = a.edgeId === edge.id ? a.edgeProgress : edge.length
    if (usableBehind <= 2 && !a.taxiTurn && !findPrevSafeEdge(edge, a)) {
      return 'Unable, reached start of non-runway taxiway segment.'
    }
    const gse = ctx.s.gse
    if (gse?.vehicles.some(v => v.kind === 'TUG')) {
      const freeTug = gse.vehicles.find(
        v =>
          v.kind === 'TUG' &&
          v.state === 'PARKED_IN_HANGAR' &&
          isTugCompatible(v.tugClass, a.wake) &&
          !ctx.s.aircraft.some(o => o !== a && o.recoveryTow?.tugId === v.id),
      )
      if (!freeTug) return `Unable, no compatible ${requiredTugClass(a.wake)} tug available.`
    }
    const checkM = clamp(Number.isFinite(distM) && (distM ?? 0) > 0 ? distM! : 25, 8, 160)
    if (!reverseSpaceClearAt(a, checkM)) return 'Unable, traffic or vehicle obstructing rear tow corridor.'
    return ''
  }

  function requestReverseTow(a: Flight, distM?: number): Result {
    const s = ctx.s
    const err = reverseVeto(a, distM)
    if (err) return fail(err)
    const edge = resolveReverseEdge(a)!
    if (a.edgeId !== edge.id) {
      a.edgeId = edge.id
      a.edgeProgress = edge.length
      a.nodeId = edge.target
    }
    const escortSaved = !!a.followMe
    if (!a.followMe) {
      const rear = offsetPoint(a, a.heading, -(a.length * 0.5 + 14), 10)
      a.followMe = { x: rear.x, y: rear.y, heading: rear.heading, waiting: true }
      a.escortLead = 0
    } else {
      a.followMe.waiting = true
    }
    const defaultDist = a.taxiTurn
      ? a.taxiTurn.progress + Math.max(0, edge.length - a.taxiTurn.entrySetback - 2)
      : Math.max(12, a.edgeProgress - 2)
    const requestedDist = Number.isFinite(distM) && (distM ?? 0) > 0 ? clamp(distM!, 10, 200) : clamp(defaultDist, 10, 160)
    const tugClass = requiredTugClass(a.wake)
    a.amendment = undefined
    resetAuthority(a, !!a.taxiTurn)
    a.parkingBrake = true
    a.gs = a.ias = a.tas = 0
    // Mark mode: ATC_REVERSE before dispatchTug() so interphone logs taxiway position instead of stand id.
    a.recoveryTow = {
      blockerId: 'ATC',
      startedAt: s.time,
      targetProgress: Math.max(2, a.edgeProgress - requestedDist),
      engaged: false,
      tugClass,
      mode: 'ATC_REVERSE',
      status: 'DISPATCHING',
      escortRequired: true,
      escortSaved,
      reverseRemainingM: requestedDist,
    }
    const tugDispatched = ctx.engines.gse.dispatchTug(a)
    const assignedTug = s.gse?.vehicles.find(v => v.kind === 'TUG' && v.flightId === a.id && v.state !== 'RETURNING')
    a.recoveryTow.tugId = assignedTug?.id
    ctx.engines.session.setPhase(a, 'HOLD_POSITION')
    ctx.engines.comms.interphone(
      a,
      tugDispatched
        ? `Reverse tow requested: ${tugClass} tug${assignedTug ? ' ' + assignedTug.id : ''} dispatched, rear escort staging.`
        : 'Reverse tow requested: awaiting compatible tug and rear escort.',
    )
    return ok(`Reverse tow dispatched (${Math.round(requestedDist)} m).`)
  }

  function finishReverseTow(a: Flight) {
    const rev = a.recoveryTow
    if (!rev) return
    ctx.engines.gse.releaseTug(a.id)
    if (!rev.escortSaved) {
      a.followMe = undefined
      a.escortLead = undefined
    } else if (a.followMe) {
      a.followMe.waiting = true
    }
    const edge = surface.edges.get(a.edgeId)
    a.nodeId = edge ? (a.edgeProgress <= 2.5 ? edge.source : a.edgeProgress >= edge.length - 2.5 ? edge.target : '') : a.nodeId
    a.recoveryTow = undefined
    a.gs = a.ias = a.tas = 0
    a.parkingBrake = true
    ctx.engines.session.setPhase(a, 'HOLD_POSITION')
    ctx.engines.comms.log(
      a.callsign,
      rev.escortSaved ? 'Tug clear, escort standing by — ready for taxi.' : 'Tug clear, escort released — ready for taxi.',
      'success',
    )
  }

  function cancelReverseTow(a: Flight) {
    const rev = a.recoveryTow
    if (!rev || rev.mode !== 'ATC_REVERSE') return
    if (rev.status === 'DISCONNECTING') return
    if (rev.status === 'DISPATCHING') {
      ctx.engines.gse.releaseTug(a.id)
      if (!rev.escortSaved) {
        a.followMe = undefined
        a.escortLead = undefined
      } else if (a.followMe) {
        a.followMe.waiting = true
      }
      a.recoveryTow = undefined
      a.gs = a.ias = a.tas = 0
      a.parkingBrake = true
      ctx.engines.comms.log(a.callsign, 'Reverse tow cancelled, holding position.')
      return
    }
    rev.status = 'DISCONNECTING'
    rev.engaged = false
    rev.disconnectAt = ctx.s.time + 8
    a.gs = a.ias = a.tas = 0
    a.parkingBrake = true
    ctx.engines.comms.log(a.callsign, 'Stopping reverse tow, disconnecting tug.')
  }

  function reverseTowStep(a: Flight) {
    const s = ctx.s
    const rev = a.recoveryTow
    if (!rev || rev.mode !== 'ATC_REVERSE') return
    const edge = surface.edges.get(a.edgeId)
    if (!edge || !isSafeReverseEdgeKind(edge.kind)) {
      finishReverseTow(a)
      return
    }
    const clearNow = rev.status !== 'TOWING' || reverseSpaceClearAt(a, 8)
    const rear = offsetPoint(a, a.heading, -(a.length * 0.5 + 14), 10)
    a.followMe = { x: rear.x, y: rear.y, heading: rear.heading, waiting: rev.status !== 'TOWING' || !clearNow }
    if (rev.status === 'DISPATCHING') {
      const hasFleet = !!s.gse?.vehicles.some(v => v.kind === 'TUG')
      if (!hasFleet ? s.time - rev.startedAt >= 4 : ctx.engines.gse.tugReady(a.id)) {
        rev.status = 'CONNECTING'
        rev.startedAt = s.time
        ctx.engines.comms.interphone(a, 'Tug at nose, rear escort in position — connecting towbar.')
      }
      return
    }
    if (rev.status === 'CONNECTING') {
      if (s.time - rev.startedAt >= 6 && reverseSpaceClearAt(a, 10)) {
        rev.status = 'TOWING'
        rev.engaged = true
        a.parkingBrake = false
        ctx.engines.comms.log(a.callsign, `Tug and escort ready, reversing along ${edge.name || 'taxiway'}.`)
      }
      return
    }
    if (rev.status === 'DISCONNECTING') {
      a.gs = a.ias = a.tas = 0
      a.parkingBrake = true
      if (s.time >= (rev.disconnectAt ?? s.time)) finishReverseTow(a)
      return
    }
    // TOWING phase
    const maxTow = s.weather.lvp ? 2.0 : 2.6
    if (!clearNow) {
      a.gs = toward(a.gs, 0, 2.2 * DT)
      a.parkingBrake = a.gs === 0
      return
    }
    a.parkingBrake = false
    a.gs = toward(a.gs, maxTow, 1.4 * DT)
    const remM = rev.reverseRemainingM ?? Math.max(0, a.edgeProgress - rev.targetProgress)
    if (a.taxiTurn) {
      const f = a.taxiTurn
      const ds = Math.min(f.progress, a.gs * DT, remM)
      f.progress = Math.max(0, f.progress - ds)
      const pt = sampleTaxiTurnFillet(f, f.progress)
      a.x = pt.x
      a.y = pt.y
      a.heading = a.track = pt.heading
      a.edgeProgress = clamp(
        edge.length - f.entrySetback + (f.progress / Math.max(1e-6, f.arcLen)) * Math.max(0, f.entrySetback - 0.01),
        0,
        edge.length,
      )
      rev.reverseRemainingM = Math.max(0, remM - ds)
      if (f.progress <= 0.05) {
        a.taxiTurn = undefined
        a.edgeProgress = Math.max(2, edge.length - f.entrySetback)
      }
    } else {
      const ds = Math.min(a.gs * DT, Math.max(0, a.edgeProgress), remM)
      const nextProg = Math.max(0, a.edgeProgress - ds)
      const prevH = a.heading
      setEdge(a, edge, nextProg, true)
      // On curved taxiway edges follow tangent heading; on straight edges keep nose orientation steady.
      a.heading = a.track = edge.control ? surface.sample(edge, nextProg).heading : prevH
      rev.reverseRemainingM = Math.max(0, remM - ds)
      if (a.edgeProgress <= 0.05 && (rev.reverseRemainingM ?? 0) > 0.1) {
        const srcNode = surface.nodes.get(edge.source)
        const prevEdge = srcNode && !isBlockedReverseNodeKind(srcNode.kind) ? findPrevSafeEdge(edge, a) : undefined
        if (prevEdge && reverseSpaceClearAt(a, Math.min(12, rev.reverseRemainingM ?? 12))) {
          const carry = Math.max(0, a.gs * DT - ds)
          a.edgeId = prevEdge.id
          a.edgeProgress = Math.max(0, prevEdge.length - carry)
          const pt = surface.sample(prevEdge, a.edgeProgress)
          a.x = pt.x
          a.y = pt.y
          a.heading = a.track = edge.control || prevEdge.control ? pt.heading : prevH
        } else {
          rev.reverseRemainingM = 0
        }
      }
    }
    if ((rev.reverseRemainingM ?? 0) <= 0.1) {
      rev.status = 'DISCONNECTING'
      rev.engaged = false
      rev.disconnectAt = s.time + 8
      a.gs = a.ias = a.tas = 0
      a.parkingBrake = true
      ctx.engines.comms.log(a.callsign, 'Reverse tow complete — disconnecting tug, holding position.')
    }
  }

  function setFollowMe(id: string, enabled: boolean): Result {
    const s = ctx.s
    if (s.ended) return fail('Session ended.')
    const a = s.aircraft.find(x => x.id === id)
    if (!a) return fail('Aircraft not found.')
    if (!enabled) {
      if (!a.followMe) return ok('No follow-me assigned.')
      a.followMe = undefined
      a.escortLead = undefined
      ctx.engines.comms.interphone(a, 'Follow-me vehicle released.')
      return ok('Follow-me released.')
    }
    if (!FOLLOW_ME_STATES.has(a.state)) {
      return fail('Follow-me is available from rollout/runway exit through stand dock, or from stand through taxi-out.')
    }
    if (a.followMe) return ok('Follow-me already assigned.')
    const anchor = followMeAnchor(a)
    if (!anchor) return fail('No clear runway exit available yet to stage follow-me.')
    a.followMe = { x: anchor.x, y: anchor.y, heading: anchor.heading, waiting: anchor.lead === 0 }
    a.escortLead = anchor.lead
    const msg =
      a.state === 'ROLLOUT' || a.state === 'VACATING'
        ? 'Follow-me dispatched to runway exit to escort to stand.'
        : a.state === 'PARKED_AT_STAND' || a.state === 'PUSHING_BACK'
          ? 'Follow-me staged at pushback release to escort to runway hold.'
          : 'Follow-me vehicle dispatched. Await taxi clearance.'
    ctx.engines.comms.interphone(a, msg)
    return ok(
      a.state === 'ROLLOUT' || a.state === 'VACATING'
        ? 'Follow-me dispatched to runway exit.'
        : a.state === 'PARKED_AT_STAND' || a.state === 'PUSHING_BACK'
          ? 'Follow-me staged at stand release.'
          : 'Follow-me dispatched.',
    )
  }

  return {
    resetAuthority,
    atNode,
    onRunway,
    releaseToAir,
    pushEdge,
    entryEdge,
    crossingEdge,
    protectedRail,
    protectedIls,
    arrivalExit,
    canUseExit,
    exitEdge,
    flightPath,
    assignment,
    previewAssignment,
    assignRunway,
    plan,
    previewRoute,
    beginRail,
    issueTaxi,
    refreshGrid,
    neighbours,
    railStep,
    reverseVeto,
    requestReverseTow,
    cancelReverseTow,
    reverseTowStep,
    setFollowMe,
  }
}
