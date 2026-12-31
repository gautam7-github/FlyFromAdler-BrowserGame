import type { Aircraft, Runway } from '../types'
import {
  DEG,
  FT,
  NM,
  along,
  braking,
  clamp,
  glide,
  landAfterAllowed,
  lateral,
  perf,
  range,
  thresholdHeight,
  wakeDistance,
} from '../flight/physics'
import { independentFinals, physicalOverlap, runwayIntersection, towerAirborne, wakeHold } from '../flight/safety'
import { opsRunwayBlocked } from '../surface/airside'
import { availableExit } from '../surface/exit-availability'
import { clearCommand } from '../ops/operations'
import { classifyPenaltyReason, ensureReport, flightReportId, recordFlightScore } from '../report/score-ledger'
import { getArrivalQueueEntry } from '../ops/arrival-queue'
import { syncTimetableCollision } from '../ops/timetable'
import { isHeliType } from '../airports/shared/aircraft-rules'
import {
  apair,
  asWake,
  heavy,
  inbound,
  occupying,
  type EngineContext,
  type Flight,
  type SafetyEngine,
} from './context'

export function createSafetyEngine(ctx: EngineContext): SafetyEngine {
  function alert(text: string, seconds = 8) {
    const s = ctx.s
    s.alert = text
    s.alertUntil = s.time + seconds
    s.slowUntil = s.time + 1.25
  }

  function penalty(a: Flight, text: string, cost: number, loss: number, cap = false) {
    const s = ctx.s
    const st = s.stats
    st.score -= cost
    st.safety = Math.max(0, st.safety - loss)
    s.gradeCap ||= cap
    const evt = recordFlightScore(ensureReport(st), a, {
      at: s.ticks,
      simTime: s.time,
      reason: classifyPenaltyReason(text),
      label: text,
      delta: -cost,
      ...(loss ? { safetyDelta: -loss } : {}),
    })
    st.incidents.push({
      callsign: a.callsign,
      text,
      time: s.time,
      penalty: cost,
      replay: ctx.bench ? [] : ctx.frames.slice(),
      flightId: flightReportId(a),
      eventId: evt.id,
    })
    if (st.incidents.length > 350) st.incidents.shift()
    ctx.engines.comms.log('SYSTEM', a.callsign + ' · ' + text + ' (−' + cost + ')', loss >= 5 ? 'alert' : 'warning')
    if (loss >= 5) alert(text + ' · ' + a.callsign)
  }

  function physical(r: Runway, id: string) {
    return r.id === id || r.reciprocal === id
  }

  function status() {
    const s = ctx.s
    const w = s.weather
    for (const r of s.runways) {
      const d = (w.windDir + s.variation) * DEG - r.heading
      r.headwind = w.windSpeed * Math.cos(d)
      r.crosswind = w.windSpeed * Math.sin(d)
      r.wake = wakeHold(s.wakes, s.runways, r, 'M', r.displaced, s.time)
      r.status = r.active === 'CLOSED' ? 'CLOSED' : r.wake > 0 ? 'WAKE' : 'FREE'
      for (const a of s.aircraft) {
        if (occupying(a) && physical(r, a.state === 'CROSSING_RWY' ? a.crossRunway : a.runway)) {
          r.status = a.state === 'LINE_UP' ? 'LUAW' : 'OCCUPIED'
        }
      }
      if (opsRunwayBlocked(s.airside, r)) {
        r.status =
          s.airside?.incident?.runway && physical(r, s.airside.incident.runway) && s.airside.incident.phase !== 'STANDBY'
            ? 'CLOSED'
            : 'OCCUPIED'
      }
    }
  }

  function queueHead(a: Flight) {
    return !!ctx.engines.surface.entryEdge(a) && (a.lvpHold || a.nodeId) === a.runway + ':' + a.hold
  }

  function blocking(r: Runway, a: Flight, includeClimb = true) {
    return ctx.s.aircraft.find(
      b =>
        b !== a &&
        physical(r, b.state === 'CROSSING_RWY' || b.pending === 'cross' ? b.crossRunway : b.runway) &&
        (occupying(b) ||
          b.pending === 'lineup' ||
          b.pending === 'takeoff' ||
          b.pending === 'immediate' ||
          b.pending === 'cross' ||
          (b.state === 'CLIMB_OUT' && b.travel < 1800 && (includeClimb || b.z < 80 * FT)))
    )
  }

  function intersect(r: Runway, b: Flight) {
    const t = ctx.engines.weather.runIfAssigned(b.runway)
    if (!t) return false
    return ctx.procedures.id === 'FAA' && Math.abs(Math.sin(r.heading - t.heading)) > 0.6
  }

  function nearCrossing(a: Flight, r: Runway) {
    if (!a.crossRunway) return false
    const cross = ctx.engines.weather.run(a.crossRunway)
    if (!cross || Math.abs(Math.sin(cross.heading - r.heading)) < 0.5) return false
    return Math.abs(lateral(r, a)) < 137 + a.span / 2 && along(r, a) > -150 && along(r, a) < r.length + 150
  }

  function reservedForDeparture(b: Flight, r: Runway) {
    if (b.kind !== 'departure') return false
    if (b.pending === 'takeoff' || b.pending === 'immediate' || (b.state === 'LINE_UP' && b.cleared)) return true
    if (b.state !== 'TAKEOFF_ROLL' && b.state !== 'RTO' && b.state !== 'CLIMB_OUT') return false
    if (b.z > 75) return false
    const br = ctx.engines.weather.runIfAssigned(b.runway)
    if (!br) return false
    const direction = Math.sin(br.heading - r.heading)
    return lateral(r, b) * Math.sign(direction) < 137 + b.length / 2
  }

  function landAfter(a: Flight, r: Runway) {
    const lead = blocking(r, a)
    return !!lead && lead.state === 'ROLLOUT' && landAfterAllowed(ctx.s.airport, ctx.s.weather, !!ctx.o.night, -lead.distance)
  }

  function conditionalTarget(a: Flight, kind: 'lineup' | 'cross'): Aircraft['conditional'] {
    const s = ctx.s
    if (!ctx.procedures.allowConditionalClearances || ctx.o.night || s.weather.lvp || !s.weather.vmc || s.weather.visibility < 5000 || s.changeRequired || a.state !== 'HOLD_SHORT') {
      return undefined
    }
    const e = kind === 'cross' ? ctx.engines.surface.crossingEdge(a) : ctx.engines.surface.entryEdge(a),
      r = ctx.engines.weather.runIfAssigned(kind === 'cross' ? a.crossRunway : a.runway)
    if (!e || !r || r.active === 'CLOSED' || opsRunwayBlocked(s.airside, r) || (kind === 'lineup' && !queueHead(a))) return undefined
    const first = s.aircraft.filter(b => b !== a && b.runway === r.id && inbound(b) && !isHeliType(b.type) && b.state !== 'FLARE').sort((x, y) => x.distance - y.distance)[0]
    if (!first?.cleared || first.distance > 2.6 * NM || range(a, first) > s.weather.visibility) return undefined
    if (s.aircraft.some(b => b !== a && physical(r, b.runway) && occupying(b))) return undefined
    return { action: kind, lead: first.id, callsign: first.callsign, runway: r.id, edge: e.id, at: s.time, ready: false }
  }

  function tickConditional(a: Flight) {
    const s = ctx.s
    const c = a.conditional
    if (!c) return
    const e = c.action === 'cross' ? ctx.engines.surface.crossingEdge(a) : ctx.engines.surface.entryEdge(a),
      r = ctx.engines.weather.run(c.runway),
      lead = s.aircraft.find(b => b.id === c.lead)
    const point = e && (c.action === 'lineup' ? ctx.surface.nodes.get(e.target) : ctx.surface.sample(e, e.length * 0.5))
    if (
      !r ||
      !e ||
      e.id !== c.edge ||
      !point ||
      a.state !== 'HOLD_SHORT' ||
      s.changeRequired ||
      s.weather.lvp ||
      !s.weather.vmc ||
      s.weather.visibility < 5000 ||
      s.time - c.at > 150 ||
      (lead && (lead.runway !== c.runway || lead.state === 'GO_AROUND')) ||
      (!lead && !c.passed)
    ) {
      a.conditional = undefined
      if (a.pending === 'conditionalLineup' || a.pending === 'conditionalCross') clearCommand(a)
      ctx.engines.comms.log(a.callsign, 'Conditional clearance cancelled; holding position.', 'warning')
      return
    }
    if (
      lead &&
      ['ROLLOUT', 'VACATING', 'HOLD_AFTER_VACATE', 'TAXI_IN', 'PARKED_AT_STAND'].includes(lead.state) &&
      along(r, lead) > along(r, point) + lead.length * 0.5
    ) {
      c.passed = true
    }
    if (!c.ready || !c.passed || (lead && occupying(lead)) || a.pending) return
    if (ctx.engines.session.veto(a, c.action)) return
    a.conditional = undefined
    a.pending = c.action
    a.argument = undefined
    ctx.engines.session.execute(a)
  }

  function lahsoPoint(a: Flight, r: Runway) {
    const s = ctx.s
    if (
      !ctx.procedures.allowLahso ||
      ctx.o.mode !== 'sandbox' ||
      ctx.o.night ||
      !s.weather.vmc ||
      s.weather.lvp ||
      s.weather.surface !== 'DRY' ||
      a.priority ||
      a.emergency ||
      r.active === 'CLOSED' ||
      !['APPROACH', 'FINAL'].includes(a.state) ||
      a.distance < 2 * NM
    ) {
      return undefined
    }
    const limits = s.runways
      .filter(t => t.active !== 'CLOSED' && intersect(r, { runway: t.id } as Flight))
      .map(t => runwayIntersection(r, t))
      .filter(Boolean)
      .map(p => along(r, p!) - 120)
      .filter(station => station > r.displaced)
    const limit = Math.min(...limits)
    if (!Number.isFinite(limit)) return undefined
    const touchdown = r.displaced + (2 * thresholdHeight(r)) / (glide(r) + 0.011)
    if (touchdown + Math.max(a.gs, perf[a.type].vapp) ** 2 / (2 * braking(s.weather.surface, false)) + 85 > limit) return undefined
    return availableExit(a, r, s.aircraft, s.runways, ctx.surface, braking(s.weather.surface, false), touchdown, limit) ? limit : undefined
  }

  function visualPair(a: Flight, b: Flight) {
    const s = ctx.s
    const r = ctx.engines.weather.runIfAssigned(a.runway),
      t = ctx.engines.weather.runIfAssigned(b.runway)
    return (
      ctx.procedures.allowVisualParallel &&
      !ctx.o.night &&
      s.weather.vmc &&
      !s.weather.lvp &&
      s.weather.visibility >= 6000 &&
      a.z > 300 * FT &&
      b.z > 300 * FT &&
      a.state === 'FINAL' &&
      b.state === 'FINAL' &&
      !a.priority &&
      !b.priority &&
      !a.emergency &&
      !b.emergency &&
      !heavy(asWake(a)) &&
      !heavy(asWake(b)) &&
      b.distance < a.distance &&
      range(a, b) <= s.weather.visibility &&
      !!r &&
      !!t &&
      independentFinals(a, b, r, t)
    )
  }

  function visualTarget(a: Flight) {
    return ctx.s.aircraft.filter(b => b !== a && visualPair(a, b)).sort((x, y) => y.distance - x.distance)[0]
  }

  function meter() {
    const s = ctx.s
    for (const b of s.aircraft) {
      if (!inbound(b) || isHeliType(b.type) || !b.runway) continue
      b.metered = 0
      if (b.distance < 2.95 * NM) continue
      let cap = Infinity
      // Cap speed against assigned queue leader (prevents pre-final #2/#3 overtaking #1).
      const qEntry = getArrivalQueueEntry(s, b.id)
      if (qEntry?.leadId && b.fms?.kind !== 'HOLD') {
        const qLead = s.aircraft.find(x => x.id === qEntry.leadId)
        if (qLead && inbound(qLead) && qLead.runway === b.runway) {
          const reqQ = qEntry.spacingNm * NM
          const marginQ = b.distance - qLead.distance - reqQ
          if (marginQ <= 2.5 * NM) {
            const dvQ = clamp((marginQ - 320) / 70, -14, 25)
            cap = Math.min(cap, b.ias + (qLead.gs - b.gs + dvQ) * 0.85)
          }
        }
      }
      for (const a of s.aircraft) {
        if (a === b || !inbound(a) || isHeliType(a.type) || !a.runway || a.distance >= b.distance) continue
        const req = (a.runway === b.runway ? wakeDistance(asWake(a), b.wake, false, s.weather.lvp) : s.weather.lvp ? 6 : s.weather.vmc ? 1.5 : 1.8) * NM
        const margin = b.distance - a.distance - req
        if (margin > 2.5 * NM) continue
        const dv = clamp((margin - 320) / 70, -8, 25)
        cap = Math.min(cap, b.ias + (a.gs - b.gs + dv) * 0.72)
      }
      if (Number.isFinite(cap)) b.metered = Math.max(perf[b.type].vapp, cap)
    }
  }

  function safety() {
    const s = ctx.s
    const list = s.aircraft
    for (const a of list) {
      if (a.visualTraffic && !list.some(b => b.id === a.visualTraffic && visualPair(a, b))) {
        a.visualTraffic = undefined
        ctx.engines.comms.log(a.callsign, 'Traffic no longer in sight; normal separation resumes.', 'warning')
      }
    }
    for (const offender of list) {
      if (offender.z > 0 || !offender.edgeId || offender.incursionReported || offender.state === 'HANDED_OFF') continue
      const edge = ctx.surface.edges.get(offender.edgeId)!
      if (edge.kind === 'RWY_CROSSING' && offender.nodeId === edge.target) continue
      if (edge.kind !== 'RWY_ENTRY' && edge.kind !== 'RWY_CROSSING' && edge.kind !== 'RUNWAY') continue
      if (
        (offender.state === 'LINE_UP' && offender.ready && !offender.gs) ||
        (offender.authority && ['TAKEOFF', 'LAND', 'LINE_UP', 'CROSS_RWY'].includes(offender.authority))
      ) {
        continue
      }
      offender.incursionReported = true
      const peer = list.find(b => b !== offender && b.state !== 'PARKED_AT_STAND' && range(b, offender) < 3 * NM)
      ctx.engines.comms.log((peer ?? offender).callsign, 'Stop! ' + offender.callsign + ' past the hold short on runway ' + edge.runway + '.', 'alert', true)
      penalty(offender, 'Runway incursion', 400, 20, true)
      alert('RUNWAY INCURSION · ' + offender.callsign)
    }
    let min = Infinity
    for (let i = 0; i < list.length; i++) {
      const a = list[i]
      if (a.state === 'HANDED_OFF') continue
      for (let j = i + 1; j < list.length; j++) {
        const b = list[j]
        if (b.state === 'HANDED_OFF') continue
        const h = Math.abs(a.z - b.z),
          dx = a.x - b.x,
          dy = a.y - b.y
        if (h > 1100 * FT) continue
        const bothFlying = towerAirborne(a) && towerAirborne(b),
          nearGround = a.z < 15 && b.z < 15
        if (!bothFlying && !nearGround) continue
        if (nearGround && !bothFlying && (Math.abs(dx) > 180 || Math.abs(dy) > 180)) continue
        const d = Math.hypot(dx, dy)
        const key = apair(a, b),
          recent = s.lastPairs[key] !== undefined && s.lastPairs[key] > s.time - 90
        if (!recent && occupying(a) && occupying(b) && d < 180 && h < 15 && a.state !== 'VACATING' && b.state !== 'VACATING') {
          const tag = 'incursion:' + key
          if (!s.lastPairs[tag] || s.time - s.lastPairs[tag] > 90) {
            s.lastPairs[tag] = s.time
            ctx.engines.comms.log(a.callsign, 'Stop! Traffic ahead, ' + b.callsign + ' on the runway.', 'alert', true)
            alert('RUNWAY CONFLICT · ' + a.callsign + ' / ' + b.callsign)
          }
        }
        if (physicalOverlap(a, b)) {
          penalty(a, 'Collision with ' + b.callsign, 1000, 100, true)
          syncTimetableCollision(s, a, b)
          s.lastPairs[key] = s.time
          if (ctx.o.mode === 'shift' && ctx.o.difficulty !== 'practice') {
            s.ended = true
            return
          }
          ctx.engines.session.setPhase(a, 'HANDED_OFF')
          ctx.engines.session.setPhase(b, 'HANDED_OFF')
          break
        }
        if (!bothFlying) continue
        const ra = ctx.engines.weather.runIfAssigned(a.runway),
          rb = ctx.engines.weather.runIfAssigned(b.runway)
        const sameEnd = !!a.runway && a.runway === b.runway
        const arr = inbound(a) && inbound(b) && !isHeliType(a.type) && !isHeliType(b.type)
        const parallelDistinct =
          !!ra && !!rb && ra.id !== rb.id && ra.id !== rb.reciprocal && Math.cos(ra.heading - rb.heading) > 0.98
        const sidestepping = a.fms?.kind === 'SIDESTEP' || b.fms?.kind === 'SIDESTEP'
        const vx = a.gs * Math.sin(a.track) - b.gs * Math.sin(b.track),
          vy = a.gs * Math.cos(a.track) - b.gs * Math.cos(b.track)
        const closing = dx * vx + dy * vy < 0
        let needed = 3,
          wakeMin = 0
        if (arr && sameEnd && !a.fms && !b.fms) {
          const lead = a.distance < b.distance ? a : b,
            trail = lead === a ? b : a
          const reduced = s.stats.avgRot > 0 && s.stats.avgRot < 50 && s.weather.surface === 'DRY'
          needed = wakeDistance(asWake(lead), asWake(trail), reduced, s.weather.lvp)
          wakeMin = wakeDistance(asWake(lead), asWake(trail), reduced) > 3 ? wakeDistance(asWake(lead), asWake(trail), reduced) : 0
        } else if (arr && ra && rb && (independentFinals(a, b, ra, rb) || (parallelDistinct && sidestepping && !closing))) {
          const authorized = (a.visualTraffic === b.id && visualPair(a, b)) || (b.visualTraffic === a.id && visualPair(b, a))
          needed = s.weather.lvp ? 6 : authorized ? 1.1 : 1.5
        } else if (arr && sidestepping && !closing && d >= 1.5 * NM) {
          // Diverging lateral sidestep / realignment well clear of the other aircraft's corridor
          needed = 1.5
        }
        min = Math.min(min, d / NM)
        if (recent) continue
        if (d < needed * NM && h < 1000 * FT) {
          const wake = wakeMin > 3 && d >= 3 * NM && d < wakeMin * NM
          penalty(a, (wake ? 'Wake violation' : 'Loss of separation') + ' · ' + b.callsign, wake ? 150 : 250, wake ? 4 : 10, !wake)
          s.lastPairs[key] = s.time
        } else if (h < 1000 * FT && d < (Math.max(needed, 1.5) + 0.5) * NM && s.alertUntil < s.time) {
          // Skip false-positive linear STCA when two VMC arrivals fly to distinct parallel runways
          // and neither has overshot its own strip toward the peer runway.
          let parallelApproachSafe = false
          if (arr && parallelDistinct && !s.weather.lvp && !sidestepping && d >= 1.5 * NM && ra && rb) {
            const raToRb = Math.sign(lateral(ra, rb.threshold))
            const aSideOk = Math.abs(lateral(ra, a)) < 0.3 * NM || Math.sign(lateral(ra, a)) !== raToRb
            const bSideOk = Math.abs(lateral(rb, b)) < 0.3 * NM || Math.sign(lateral(rb, b)) === raToRb
            parallelApproachSafe = aSideOk && bSideOk
          }
          if (!parallelApproachSafe) {
            const t = clamp(-(dx * vx + dy * vy) / (vx * vx + vy * vy + 0.001), 0, 45)
            if (t > 0 && Math.hypot(dx + t * vx, dy + t * vy) < Math.max(needed, 1.5) * NM) {
              alert('PROXIMITY · ' + a.callsign + ' / ' + b.callsign, 5)
              ctx.engines.comms.log('STCA', s.alert, 'warning')
            }
          }
        }
      }
    }
    if (s.ticks % 300 === 0 && Number.isFinite(min)) {
      s.stats.separations.push(min)
      if (s.stats.separations.length > 2500) s.stats.separations.shift()
    }
  }

  function score() {
    const s = ctx.s
    const st = s.stats
    let n = 0
    for (let i = st.history.length - 1; i >= 0 && st.history[i].time >= s.time - 900; i--) n++
    st.rate = n * 4
    const aim = s.weather.vmc ? ctx.procedures.aimMovementsPerHr : ctx.procedures.aimImcMovementsPerHr
    const avg = (st.movements * 3600) / Math.max(120, s.time)
    st.grade =
      st.safety < 50
        ? 'F'
        : s.gradeCap || st.safety < 75
          ? 'C'
          : st.safety >= 98 && avg >= aim
            ? 'S'
            : st.safety >= 90 && avg >= aim * 0.77
              ? 'A'
              : st.safety >= 80 && avg >= aim * 0.55
                ? 'B'
                : 'C'
  }

  return {
    alert,
    penalty,
    status,
    queueHead,
    physical,
    blocking,
    intersect,
    nearCrossing,
    reservedForDeparture,
    landAfter,
    conditionalTarget,
    tickConditional,
    lahsoPoint,
    visualPair,
    visualTarget,
    meter,
    safety,
    score,
  }
}
