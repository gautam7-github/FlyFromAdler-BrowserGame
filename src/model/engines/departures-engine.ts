import type { Runway } from '../types'
import { DEG, FT, G, KT, NM, along, clamp, delta, perf, toward, trueSpeed, wakeDistance, windTriangle } from '../flight/physics'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { opsRunwayBlocked } from '../surface/airside'
import { declaredDistances, headingDiverges, takeoffLength } from '../surface/surface-control'
import { feasibleSpeedRange } from '../flight/envelope'
import { enqueueArrival } from '../ops/arrival-queue'
import { planCourse, planHoldOrbit } from '../ops/planning'
import { syncTimetableTakeoff } from '../ops/timetable'
import { deiceTakeoffBlockReason } from './08-airfield-integrity/winter-deicing-sub'
import { completeTcasRecovery, hasActiveTcasRa, stepTcasVertical } from '../brain/tcas'
import {
  DT,
  asWake,
  inbound,
  lastWake,
  pretty,
  type DeparturesEngine,
  type EngineContext,
  type Flight,
} from './context'

export function createDeparturesEngine(ctx: EngineContext): DeparturesEngine {
  function sid(a: Flight) {
    const custom = ctx.airport.data.sids?.[a.runway]
    if (custom?.length) return custom[a.seq % custom.length]
    const sids = ['ESTRY', 'TIDAL', 'REEDY', 'GULLS', 'MARSH', 'SHORE', 'BEACN']
    return sids[a.seq % sids.length] + String(1 + (a.seq % 4))
  }

  function assignDeparture(a: Flight, r: Runway) {
    a.runway = r.id
    a.ready = false
    a.sid = sid(a)
    const full = r.holds.filter(h => h.offset < 170),
      h = full[a.seq % Math.max(1, full.length)] ?? r.holds[0]
    a.hold = h.id
    a.offset = h.offset
    a.assignedHeading = ctx.s.reverse
      ? ctx.engines.session.choice([40, 80, 130])
      : ctx.engines.session.choice([220, 270, 310])
  }

  function departureFlow(a: Flight) {
    const s = ctx.s
    if (a.flow?.required) {
      if (s.time < a.flow.slot - 300) return 'EDCT not open. Hold ' + Math.ceil(a.flow.slot - 300 - s.time) + ' s.'
      if (s.time > a.flow.slot + 300) return 'EDCT missed. Request a new departure release.'
      if ((a.flow.releaseUntil ?? 0) <= s.time) return 'Departure release required. Request APPREQ.'
    }
    if (ctx.o.difficulty !== 'practice' && a.sid) {
      let maxWait = 0
      let waitSid = ''
      for (const m of s.stats.history.slice(-24)) {
        if (m.kind !== 'departure' || m.callsign === a.callsign || !m.sid || m.heading === undefined) continue
        const spacing = m.sid === a.sid ? 180 : headingDiverges(a.assignedHeading, m.heading) ? 60 : 120
        const wait = spacing - (s.time - m.time)
        if (wait > maxWait) {
          maxWait = wait
          waitSid = m.sid
        }
      }
      if (maxWait > 0) return 'Departure spacing ' + Math.ceil(maxWait) + ' s · ' + waitSid + '.'
    }
    return ''
  }

  function validTakeoffDistance(a: Flight, r: Runway, offset = a.offset, margin = 0) {
    const d = declaredDistances(r, offset + margin)
    return Math.min(d.tora, d.asda) >= takeoffLength(perf[a.type].required, r, offset, ctx.s.weather)
  }

  function startRoll(a: Flight) {
    const s = ctx.s
    const r = ctx.engines.weather.run(a.runway)
    if (
      !r ||
      r.active === 'CLOSED' ||
      opsRunwayBlocked(s.airside, r) ||
      lastWake(s, r, a) > 0 ||
      ctx.engines.safety.blocking(r, a) ||
      departureFlow(a) ||
      deiceTakeoffBlockReason(s.deice, a, s.time, ctx.surface.nodes.has('DEICE_PAD')) ||
      !validTakeoffDistance(a, r)
    ) {
      a.authority = 'LINE_UP'
      a.cleared = false
      a.rolling = false
      a.gs = 0
      a.parkingBrake = true
      a.ready = true
      ctx.engines.comms.log(a.callsign, 'Unable to start takeoff roll; runway or wake constraint changed.', 'warning')
      return
    }
    a.authority = 'TAKEOFF'
    a.clearanceLimitNodeId = ctx.surface.strips.get(a.runway)!.at(-1)!.edge.target
    a.route = []
    a.parkingBrake = !a.rolling
    a.rotate = 0
    a.gs = a.rolling ? a.gs : 0
    a.ias = a.rolling ? a.gs : 0
    a.ready = true
    ctx.engines.session.setPhase(a, 'TAKEOFF_ROLL')
    if (!a.rolling) {
      a.spoolDuration = 4.5 + ctx.engines.session.rand() * 1.47
      ctx.engines.airportOps.mechanical(a, 'STABILISING', 2)
    }
    ctx.engines.comms.log(a.callsign, 'Rolling, ' + a.runway + '.')
  }

  function align(a: Flight, _r: Runway, _t: number) {
    const s = ctx.s
    if (!a.ready) ctx.engines.surface.railStep(a)
    if (a.ready && a.returning) {
      ctx.engines.session.setPhase(a, 'RTO')
      a.authority = 'TAKEOFF'
      a.parkingBrake = false
      return
    }
    if (!a.cleared) {
      if (a.ready && s.time - (a.lineupReadyAt ?? a.since) >= 60 && !a.warned) {
        a.warned = true
        ctx.engines.safety.alert('LINE UP 60s · ' + a.callsign, 8)
        ctx.engines.comms.log(a.callsign, 'Tower, lined up for one minute on runway ' + pretty(a.runway) + '.', 'warning')
      }
      if (a.ready && s.time - (a.lineupReadyAt ?? a.since) > 120 && !a.late) {
        a.late = true
        ctx.engines.safety.penalty(a, 'Line-up over 120 s', 25, 1)
      }
    }
  }

  function takeoff(a: Flight, r: Runway) {
    const s = ctx.s
    if (a.mechanical === 'STABILISING' || a.mechanical === 'TOGA') {
      a.gs = 0
      a.parkingBrake = true
      return
    }
    const p = perf[a.type],
      ratio = 1 / trueSpeed(1, ctx.elev, s.weather.temperature)
    const base = (p.vr * p.vr) / (2 * (p.required * 0.76))
    const accel = base * ratio + 0.35 - 0.015 * G - 0.000068 * a.ias * a.ias
    a.gs += accel * DT
    a.tas = Math.max(0, a.gs + r.headwind * KT)
    a.ias = a.tas * ratio
    ctx.engines.surface.onRunway(a, r, a.travel + a.gs * DT)
    if (a.ias >= a.vr && !a.rotate) a.rotate = s.time
    if (a.rotate) {
      a.pitch = Math.min(10 * DEG, (s.time - a.rotate) * 3 * DEG)
      if (s.time - a.rotate >= 3.1) {
        ctx.engines.surface.releaseToAir(a)
        a.z = 0.5
        a.trackTarget = (a.assignedHeading + s.variation) * DEG
        ctx.engines.session.setPhase(a, 'CLIMB_OUT')
        syncTimetableTakeoff(s, a)
        a.moveAt = 0
        a.late = false
        s.wakes.push({
          runway: r.id,
          time: s.time,
          wake: asWake(a),
          heading: a.assignedHeading,
          low: false,
          source: 'departure',
          station: a.travel - a.gs * 3.1,
        })
        ctx.engines.session.movement(a)
        if (ctx.o.emergencies && ctx.engines.session.rand() < 0.025) {
          a.emergency = 'Bird strike'
          a.priority = true
          ctx.engines.comms.log(a.callsign, 'MAYDAY, bird strike. Returning to field.', 'alert')
          a.kind = 'arrival'
          ctx.engines.arrivals.goAround(a, 'Bird strike')
        }
      }
    }
    if (a.travel >= r.length && a.state === 'TAKEOFF_ROLL') {
      ctx.engines.safety.penalty(a, 'Runway excursion', 400, 12, true)
      ctx.engines.session.setPhase(a, 'HANDED_OFF')
    }
  }

  function climb(a: Flight, r: Runway, t: number) {
    const s = ctx.s
    const ga = a.state === 'GO_AROUND',
      p = perf[a.type],
      w = s.weather
    const top = (a.assignedAltitude ?? (ga ? (a.missedLevel ?? ctx.procedures.missedAltFt) : ctx.procedures.missedAltFt)) * FT
    const climbRate = p.climb * clamp(1 - (w.temperature - 15) * 0.005, 0.78, 1.12)
    const descendRate = Math.min(climbRate, (1200 * FT) / 60)
    if (ga && t < a.spoolDuration) {
      a.z = Math.max(0.5, a.z - (a.goAroundDrop * DT) / a.spoolDuration)
    } else {
      const ra = stepTcasVertical(a, DT, s.time)
      if (ra.active && ra.nextZ !== undefined) {
        a.z = ra.nextZ
        if (ra.nextPitch !== undefined) a.pitch = ra.nextPitch
      } else {
        if (a.z < top) {
          a.z = Math.min(top, a.z + DT * climbRate)
        } else if (a.z > top) {
          a.z = Math.max(top, a.z - DT * descendRate)
        }
        if (a.tcas?.phase === 'CLEAR_OF_CONFLICT' && Math.abs(a.z - top) < 60 * FT) {
          completeTcasRecovery(a)
        }
      }
    }
    const climbTurnT = ctx.procedures.climbTurnS
    const downwindT = 110
    const crosswindHdg = (a.assignedHeading + s.variation) * DEG
    const downwindHdg = delta(r.heading + Math.PI)
    const sameTrack = (x: number, y: number) => Math.abs(delta(x - y)) < 1e-4
    if (ga) {
      const leg = a.gaLeg ?? 'initial'
      if (leg === 'initial' && t > climbTurnT) {
        if (sameTrack(a.trackTarget, r.heading)) {
          a.trackTarget = crosswindHdg
          a.gaLeg = 'crosswind'
        } else {
          a.gaLeg = 'manual'
        }
      } else if (leg === 'crosswind' && t > downwindT) {
        if (sameTrack(a.trackTarget, crosswindHdg)) {
          a.trackTarget = downwindHdg
          a.gaLeg = 'downwind'
        } else {
          a.gaLeg = 'manual'
        }
      }
    }
    const target = ga ? a.trackTarget : a.z > 500 * FT ? a.trackTarget : r.heading
    const env = feasibleSpeedRange(a.type)
    const phaseBlend = clamp((a.z / FT - 300) / 700, 0, 1)
    const smoothPhase = phaseBlend * phaseBlend * (3 - 2 * phaseBlend)
    const climbTargetIas = Math.min(
      env.maxKt * KT,
      ga ? 185 * KT : a.v2 + 10 * KT + (250 * KT - (a.v2 + 10 * KT)) * smoothPhase,
    )
    const desiredIas =
      a.speedOverride === 1 && a.speedTarget > 0
        ? clamp(a.speedTarget, env.minKt, env.maxKt) * KT
        : a.z < 300 * FT
          ? a.v2 + 10 * KT
          : climbTargetIas
    a.ias = toward(a.ias, desiredIas, DT * (a.ias < desiredIas ? 1.1 : 1.0))
    a.tas = trueSpeed(a.ias, ctx.elev + a.z, w.temperature)
    const wanted = clamp(delta(target - a.track) * 1.6, -25 * DEG, 25 * DEG)
    a.bank = toward(a.bank, wanted, 4 * DEG * DT)
    a.track += (G * Math.tan(a.bank) * DT) / Math.max(1, a.tas)
    const wind = windTriangle(a.tas, a.track, (w.windDir + s.variation) * DEG, w.windSpeed * KT)
    a.heading = wind.heading
    a.gs = wind.gs
    if (!a.tcas || a.tcas.phase !== 'RA_ACTIVE') {
      const targetPitch = Math.abs(a.z - top) < 2 ? 0 : a.z < top ? Math.atan(climbRate / Math.max(20, a.tas)) : -Math.atan(descendRate / Math.max(20, a.tas))
      a.pitch = toward(a.pitch, targetPitch, 3 * DEG * DT)
    }
    a.x += Math.sin(a.track) * a.gs * DT
    a.y += Math.cos(a.track) * a.gs * DT
    a.travel = along(r, a)
    if (ga) {
      const dist = Math.hypot(a.x, a.y)
      const toField = Math.atan2(-a.x, -a.y)
      const leg = a.gaLeg ?? 'initial'
      const autoLeg = leg === 'initial' || leg === 'crosswind' || leg === 'downwind'
      const readyToRejoin =
        s.time >= a.rejoin &&
        s.ticks % 60 === 0 &&
        !a.pending &&
        a.mechanical !== 'GA_SPOOL' &&
        !hasActiveTcasRa(a)
      if (readyToRejoin) {
        const targetRunway = ctx.engines.session.selectRunway(a)
        const wasManual = leg === 'manual'
        if (isHeliType(a.type)) {
          const pads = ctx.surface.graph.nodes.filter(n => n.helipad)
          const currentPad = pads.find(n => n.id === a.stand)
          const freePad =
            (currentPad && ctx.engines.airportOps.standFree(currentPad.id, a) ? currentPad : undefined) ??
            pads.find(n => ctx.engines.airportOps.standFree(n.id, a)) ??
            currentPad ??
            pads[0]
          a.gaLeg = undefined
          a.missedLevel = undefined
          a.fms = undefined
          a.authority = null
          a.cleared = true
          a.pending = null
          a.speedOverride = 0
          a.speedTarget = 0
          a.assignedAltitude = undefined
          a.entered = 0
          a.runway = targetRunway.id
          if (freePad) a.stand = freePad.id
          a.distance = Math.hypot(
            (freePad?.x ?? targetRunway.threshold.x) - a.x,
            (freePad?.y ?? targetRunway.threshold.y) - a.y,
          )
          ctx.engines.session.setPhase(a, 'APPROACH')
          ctx.engines.comms.log(a.callsign, 'Back with you, rejoining helipad pattern.')
          return
        }
        const canSlot = ctx.engines.arrivals.openForArrival(12 * NM, a)
        const forceRejoin = s.time >= a.rejoin + 60
        if (canSlot || forceRejoin) {
          let requestedFafM = 0
          for (const b of s.aircraft) {
            if (
              b === a ||
              b.kind !== 'arrival' ||
              !inbound(b) ||
              isHeliType(b.type) ||
              b.runway !== targetRunway.id ||
              b.fms?.kind === 'HOLD'
            ) {
              continue
            }
            if (b.distance > 20 * NM) continue
            const sepNm = Math.max(6, wakeDistance(asWake(b), asWake(a), false, s.weather.lvp))
            requestedFafM = Math.max(requestedFafM, b.distance + sepNm * NM)
          }
          a.runway = targetRunway.id
          a.gaLeg = undefined
          a.missedLevel = undefined
          a.cleared = false
          a.speedOverride = 0
          a.speedTarget = 0
          a.assignedAltitude = undefined
          a.entered = 0
          ctx.engines.session.setPhase(a, 'APPROACH')
          if (requestedFafM > 12.5 * NM) {
            const radius = Math.max(1850, (a.gs * a.gs) / (G * Math.tan(25 * DEG)))
            const turnDir: 1 | -1 = delta(toField - a.track) >= 0 ? 1 : -1
            const holdFloorFt = ctx.procedures.holdFloorFt
            a.fms = planHoldOrbit(a, a.track, radius, Math.max(holdFloorFt * FT, a.z), turnDir)
            a.distance = a.fms.length + a.fms.final
            enqueueArrival(s, a, targetRunway.id, s.time, true)
            ctx.engines.comms.log(a.callsign, 'Back with you, holding for runway ' + a.runway + ' sequence.')
          } else {
            a.fms = planCourse(
              a,
              undefined,
              targetRunway,
              s.weather,
              requestedFafM > 0 ? { requestedFafM: Math.max(6 * NM, requestedFafM) } : undefined,
            )
            a.distance = a.fms.length + a.fms.final
            enqueueArrival(s, a, targetRunway.id, s.time, false)
            ctx.engines.comms.log(
              a.callsign,
              (wasManual ? 'Leaving assigned heading, ' : 'Back with you, ') +
                'vectoring for runway ' +
                a.runway +
                '.',
            )
          }
          return
        }
      }
      if (dist > 14 * NM) {
        if (leg === 'manual') {
          ctx.engines.comms.log(a.callsign, 'Reaching radar boundary, turning inbound.', 'warning')
        }
        a.assignedHeading = Math.round(((toField / DEG - s.variation) % 360 + 360) % 360) || 360
        a.trackTarget = toField
        a.gaLeg = 'return'
      } else if (autoLeg && dist > 10.5 * NM) {
        a.trackTarget = toField
        a.gaLeg = 'return'
      } else if (leg === 'return' && dist <= 5.5 * NM && s.time < a.rejoin) {
        a.trackTarget = downwindHdg
        a.gaLeg = 'downwind'
      }
    } else if (a.z >= 1000 * FT) {
      if (!a.moveAt) {
        a.moveAt = s.time
        a.nextHandoffCall = s.time
      }
      if (!a.pending && s.time >= (a.nextHandoffCall ?? Infinity)) {
        ctx.engines.comms.log(
          a.callsign,
          a.z >= top - 1 ? 'Level at initial altitude. Request Departure frequency again.' : 'Passing 1,000 feet. Request Departure.'
        )
        a.nextHandoffCall = s.time + 32
      }
      if (s.time - a.moveAt > 40 && !a.late) {
        a.late = true
        ctx.engines.safety.penalty(a, 'Late departure handoff', 15, 0)
      }
      if (Math.hypot(a.x, a.y) > 17 * NM) {
        ctx.engines.comms.log(a.callsign, 'Leaving coverage; contacting Departure.', 'warning')
        ctx.engines.session.handoff(a)
      }
    }
  }

  return { sid, assignDeparture, departureFlow, validTakeoffDistance, startRoll, align, takeoff, climb }
}
