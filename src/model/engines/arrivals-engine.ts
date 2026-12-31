import type { Runway, Wake } from '../types'
import {
  DEG,
  FT,
  KT,
  NM,
  along,
  clamp,
  delta,
  glide,
  lateral,
  perf,
  thresholdHeight,
  toward,
  trueSpeed,
  wakeDistance,
} from '../flight/physics'
import { arrivalBrake, touchdownSpan, unstableReason } from '../flight/arrival'
import { feasibleSpeedRange } from '../flight/envelope'
import { towerAirborne } from '../flight/safety'
import { opsRunwayBlocked } from '../surface/airside'
import { exitClear } from '../surface/exit-availability'
import { ensureReport, recordFlightScore } from '../report/score-ledger'
import { clearCommand } from '../ops/operations'
import { advanceCourse, planCourse, planHoldOrbit } from '../ops/planning'
import type { ArrivalFixSpec } from '../airports/adler/compat/procedures'
import {
  nextScheduledArrival,
  syncTimetableAdmitted,
  syncTimetableGoAround,
  syncTimetableInBlock,
  syncTimetableTouchdown,
} from '../ops/timetable'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { completeTcasRecovery, hasActiveTcasRa, stepTcasVertical } from '../brain/tcas'
import {
  ILS_QUEUE_RELEASE_GAP_NM,
  canReleaseQueueHold,
  dequeueArrival,
  getArrivalQueueEntry,
  recommendedMeterSpeedMps,
  releaseQueueHold,
} from '../ops/arrival-queue'
import {
  DT,
  arrivalGate,
  asWake,
  heavy,
  inbound,
  occupying,
  type ArrivalsEngine,
  type EngineContext,
  type Flight,
} from './context'

export function createArrivalsEngine(ctx: EngineContext): ArrivalsEngine {
  function smoothstep(t: number) {
    const u = clamp(t, 0, 1)
    return u * u * (3 - 2 * u)
  }

  function approachSpeed(a: Flight) {
    const nm = a.distance / NM,
      w = ctx.s.weather
    const v = perf[a.type].vapp + Math.max(0, w.gust - w.windSpeed) * KT * 0.5 + a.approachMargin * KT
    const base =
      nm >= 12
        ? 210 * KT
        : nm >= 8
          ? (180 + smoothstep((nm - 8) / 4) * 30) * KT
          : nm >= 5
            ? (160 + smoothstep((nm - 5) / 3) * 20) * KT
            : nm > 3
              ? v + smoothstep((nm - 3) / 2) * (160 * KT - v)
              : v
    if (a.speedOverride === 1) {
      // Blend speed override back to nominal profile across 4.0–4.6 NM instead of stepping off at 4.0 NM.
      const ov = a.speedTarget * KT
      if (nm >= 4.6) return ov
      if (nm > 4) return base + smoothstep((nm - 4) / 0.6) * (ov - base)
    }
    if (a.speedOverride === 2) return v
    if (a.speedOverride === 3 && ctx.s.time < a.waitUntil) return Math.max(v, 135 * KT)
    return base
  }

  function smoothCaptureZ(z: number, targetZ: number, climbRate: number, descendRate: number, dt: number): number {
    const dz = targetZ - z
    const maxRate = dz >= 0 ? climbRate : descendRate
    const gain = clamp(Math.abs(dz) / (250 * FT), 0.12, 1)
    const rate = Math.max(Math.min(maxRate, 0.5), maxRate * gain)
    return toward(z, targetZ, rate * dt)
  }

  function heliPadNode(a?: Flight) {
    if (a?.stand) {
      const assigned = ctx.surface.graph.nodes.find(n => n.id === a.stand && n.helipad)
      if (assigned) return assigned
    }
    const pads = ctx.surface.graph.nodes.filter(n => n.helipad)
    const free = a ? pads.find(n => ctx.engines.airportOps.standFree(n.id, a)) : undefined
    return (
      free ??
      pads.find(n => n.id === 'HLI00') ??
      pads[0] ??
      ctx.surface.stands.find(n => n.terminalKind === 'CHARTER')
    )
  }

  function setupHeliPattern(a: Flight, r: Runway) {
    const pad = heliPadNode(a)
    const padX = pad?.x ?? r.threshold.x
    const padY = pad?.y ?? r.threshold.y
    // Distinct north-northwest VFR rotorcraft corridor — completely clear of E/W jet ILS approaches.
    const slot = ((a.seq || 1) % 3) - 1 // -1, 0, +1 fan spread
    const bearingFromPad = (-25 + slot * 18) * DEG
    const distM = (2.6 + (a.seq % 2) * 0.5) * NM
    a.fms = undefined
    a.authority = null
    a.clearanceLimitNodeId = ''
    a.parkingBrake = false
    a.groundContactDue = false
    a.frequency = 'TWR'
    a.nextHandoffCall = undefined
    a.runway = r.id
    a.stand = pad?.id ?? ''
    a.x = padX + Math.sin(bearingFromPad) * distM
    a.y = padY + Math.cos(bearingFromPad) * distM
    a.heading = a.track = Math.atan2(padX - a.x, padY - a.y)
    a.z = 1100 * FT
    a.distance = distM
    a.travel = 0
    a.cleared = true
    a.pending = null
    a.speedOverride = 0
    a.speedTarget = 0
    a.assignedAltitude = undefined
    a.bank = 0
    a.pitch = -0.08
    a.ias = Math.min(95 * KT, Math.max(55 * KT, perf[a.type].vapp * 1.45))
    a.tas = trueSpeed(a.ias, a.z + ctx.elev, ctx.s.weather.temperature)
    a.gs = a.tas
    ctx.engines.session.setPhase(a, 'APPROACH')
  }

  function heliApproach(a: Flight, r: Runway) {
    const s = ctx.s
    const pad = heliPadNode(a)
    const padX = pad?.x ?? r.threshold.x
    const padY = pad?.y ?? r.threshold.y
    const dx = padX - a.x
    const dy = padY - a.y
    const distM = Math.hypot(dx, dy)
    const dir = Math.atan2(dx, dy)
    const padFree = !pad || ctx.engines.airportOps.standFree(pad.id, a)

    // Hold in low hover clear of pad if another aircraft/heli occupies it.
    if (!padFree && distM < 0.2 * NM) {
      a.gs = toward(a.gs, 0, 4 * DT)
      a.ias = a.tas = a.gs
      a.z = toward(a.z, 180 * FT, 4 * DT)
      a.track += clamp(delta(dir - a.track), -42 * DEG * DT, 42 * DEG * DT)
      a.heading = a.track
      a.bank = toward(a.bank, 0, 10 * DEG * DT)
      a.pitch = toward(a.pitch, 0, 4 * DEG * DT)
      a.distance = distM
      return
    }

    const vCruise = Math.min(95 * KT, Math.max(55 * KT, perf[a.type].vapp * 1.45))
    let targetSpeed =
      distM > 1.2 * NM ? vCruise : distM > 0.35 * NM ? Math.max(35 * KT, (distM / (1.2 * NM)) * vCruise) : Math.max(12 * KT, distM * 0.45)
    let targetZ = distM <= 18 ? 0 : Math.min(1200 * FT, 90 * FT + distM * 0.16)
    let steerDir = dir

    // VFR rotorcraft see-and-avoid + TCAS TA response (helicopters are TA-only, no automated RA):
    // Lower distance-to-pad (tie-broken by id) holds right-of-way so yielding traffic never deadlocks.
    let threat: Flight | undefined
    let threatDist = Infinity
    for (const b of s.aircraft) {
      if (b === a || b.state === 'HANDED_OFF' || b.z <= 20 * FT) continue
      const bdx = b.x - a.x
      const bdy = b.y - a.y
      const dM = Math.hypot(bdx, bdy)
      const dzM = Math.abs(b.z - a.z)
      if (dM >= 0.95 * NM || dzM >= 500 * FT) continue
      const isTcasIntruder = a.tcas?.intruderId === b.id && a.tcas.phase === 'TA'
      const relVx = Math.sin(b.track) * b.gs - Math.sin(a.track) * a.gs
      const relVy = Math.cos(b.track) * b.gs - Math.cos(a.track) * a.gs
      const closing = dM > 1e-3 ? -((bdx * relVx + bdy * relVy) / dM) : 0
      if (!isTcasIntruder && closing < -2 && dM > 0.45 * NM) continue
      const otherDist = isHeliType(b.type) ? b.distance : -1
      const aHasPriority =
        isHeliType(b.type) && (distM < otherDist - 5 || (Math.abs(distM - otherDist) <= 5 && a.id < b.id))
      if (aHasPriority) continue
      if (dM < threatDist) {
        threat = b
        threatDist = dM
      }
    }

    if (threat) {
      const dzThreat = Math.abs(threat.z - a.z)
      targetZ = Math.min(1400 * FT, Math.max(targetZ, threat.z + 350 * FT))
      if (threatDist < 0.5 * NM && dzThreat < 350 * FT) {
        // Right-of-way break to the right (ICAO Annex 2) + hover/slow to let lead land clear.
        targetSpeed = threatDist < 0.35 * NM ? 0 : Math.min(targetSpeed, 20 * KT)
        steerDir = dir + (threatDist < 0.25 * NM ? 80 : 50) * DEG
        if (threatDist < 0.22 * NM && dzThreat < 250 * FT && a.state === 'FINAL') {
          ctx.engines.session.setPhase(a, 'APPROACH')
        }
      } else {
        targetSpeed = Math.min(targetSpeed, 30 * KT)
        steerDir = dir + 20 * DEG
      }
      if (a.tcas && !a.tcas.announced) {
        a.tcas.announced = true
        ctx.engines.comms.log(a.callsign, `Traffic in sight (${threat.callsign}), breaking right and climbing for spacing.`, 'warning')
      }
    }

    const desiredSpeed = threat ? targetSpeed : a.speedOverride === 1 && a.speedTarget > 0 ? clamp(a.speedTarget, 35, 145) * KT : targetSpeed
    a.ias = toward(a.ias, desiredSpeed, DT * (threat ? 6.0 : 3.5))
    a.tas = trueSpeed(a.ias, a.z + ctx.elev, s.weather.temperature)
    a.gs = a.tas
    const turnErr = delta(steerDir - a.track)
    const maxYaw = (threat ? 65 : 42) * DEG
    const yawStep = clamp(turnErr, -maxYaw * DT, maxYaw * DT)
    a.track += yawStep
    a.heading = a.track
    const targetBank = clamp((yawStep / DT) * 0.45, -18 * DEG, 18 * DEG)
    a.bank = toward(a.bank, targetBank, 12 * DEG * DT)
    const stepM = threat ? a.gs * DT : Math.min(distM, a.gs * DT)
    a.x += Math.sin(a.track) * stepM
    a.y += Math.cos(a.track) * stepM
    const remM = Math.hypot(padX - a.x, padY - a.y)
    a.distance = remM
    const flareScale = remM < 120 ? clamp(remM / 120, 0.2, 1) : 1
    const climbRate =
      targetZ > a.z
        ? clamp((targetZ - a.z) * 0.45 + 3.0, 2.5, 7.6)
        : clamp(((a.z - targetZ) * 0.35 + 2.0) * flareScale, 1.2, 5.1)
    const prevHeliZ = a.z
    a.z = toward(a.z, targetZ, climbRate * DT)
    const desiredPitch = remM <= 12 && targetZ === 0 ? 0 : clamp(Math.atan2(a.z - prevHeliZ, Math.max(2, a.gs * DT)), -0.1, 0.1)
    a.pitch = toward(a.pitch, desiredPitch, 4 * DEG * DT)
    if (!threat && remM < 1.2 * NM && a.state === 'APPROACH') ctx.engines.session.setPhase(a, 'FINAL')

    if (!threat && remM <= 8 && padFree && a.z > 25 * FT) {
      // Hover over the pad while descending smoothly instead of snapping down to z = 0.
      a.gs = toward(a.gs, 0, 5 * DT)
      a.ias = a.tas = a.gs
      return
    }

    if (!threat && remM <= 8 && padFree && a.z <= 25 * FT) {
      a.x = padX
      a.y = padY
      a.z = 0
      a.gs = a.ias = a.tas = 0
      a.pitch = 0
      a.bank = 0
      a.nodeId = pad?.id ?? ''
      a.stand = pad?.id ?? ''
      a.heading = a.track = pad?.heading ?? dir
      a.parkingBrake = true
      a.authority = null
      a.cleared = false
      a.moveAt = s.time
      ctx.engines.session.movement(a)
      syncTimetableTouchdown(s, a)
      ctx.engines.session.setPhase(a, 'PARKED_AT_STAND')
      ctx.engines.airportOps.startTurn(a)
      syncTimetableInBlock(s, a)
      ctx.engines.comms.log(a.callsign, `Landed direct helipad ${pad?.id ?? 'H'}, rotors winding down at Charter & Heli Terminal.`, 'success')
    }
  }

  function setupFinal(a: Flight, r: Runway, d: number) {
    if (isHeliType(a.type)) {
      setupHeliPattern(a, r)
      return
    }
    const s = ctx.s
    a.fms = undefined
    a.authority = null
    a.clearanceLimitNodeId = ''
    a.parkingBrake = false
    a.groundContactDue = false
    a.frequency = 'TWR'
    a.nextHandoffCall = undefined
    a.runway = r.id
    a.heading = a.track = r.heading
    a.z = d * glide(r) + thresholdHeight(r)
    a.distance = d
    a.cleared = false
    a.pending = null
    a.speedOverride = 0
    a.speedTarget = 0
    a.assignedAltitude = undefined
    a.clearedAfter = false
    a.lahsoLimit = undefined
    a.visualTraffic = undefined
    a.requestedExit = undefined
    a.expedited = false
    a.exitMode = 'auto'
    a.exitIntentReported = undefined
    a.bank = 0
    a.pitch = -Math.atan(glide(r))
    a.ias = approachSpeed(a)
    a.tas = trueSpeed(a.ias, a.z + ctx.elev, s.weather.temperature)
    a.gs = Math.max(15, a.tas - r.headwind * KT)
    ctx.engines.session.place(a, r, r.displaced - d)
    ctx.engines.session.setPhase(a, d <= 6 * NM ? 'FINAL' : 'APPROACH')
  }

  function arrivalFixes(): readonly ArrivalFixSpec[] {
    const raw = (ctx.airport.data.star as { arrivalFixes?: readonly ArrivalFixSpec[] } | undefined)?.arrivalFixes
    return Array.isArray(raw) ? raw : []
  }

  const MAX_STACK_ALT_FT = 15000

  function isAirspaceSlotClear(x: number, y: number, altFt: number, exclude?: Flight): boolean {
    return !ctx.s.aircraft.some(b => {
      if (b === exclude || !towerAirborne(b) || isHeliType(b.type)) return false
      return Math.hypot(b.x - x, b.y - y) < 4 * NM && Math.abs(b.z / FT - altFt) < 1050
    })
  }

  function lowestFreeStackAltFt(fixId: string, baseAltFt: number, exclude?: Flight, allowAbove = false): number | null {
    let altFt = baseAltFt
    const fix = arrivalFixes().find(f => f.id === fixId)
    const sameFixPeers = ctx.s.aircraft.filter(
      b => b !== exclude && towerAirborne(b) && !isHeliType(b.type) && b.arrivalFix === fixId,
    )
    const blocked = (levelFt: number) =>
      sameFixPeers.some(b => Math.abs(b.z / FT - levelFt) < 1050) ||
      (!!fix && !isAirspaceSlotClear(fix.x, fix.y, levelFt, exclude))
    while (altFt <= MAX_STACK_ALT_FT && blocked(altFt)) altFt += 1000
    if (altFt <= MAX_STACK_ALT_FT) return altFt
    if (!allowAbove) return null
    while (blocked(altFt)) altFt += 1000
    return altFt
  }

  function setupArrivalFix(a: Flight) {
    if (isHeliType(a.type)) {
      setupHeliPattern(a, ctx.engines.session.selectRunway(a))
      return
    }
    const fixes = arrivalFixes()
    if (!fixes.length) {
      setupFinal(a, ctx.engines.session.selectRunway(a), arrivalGate)
      return
    }
    const s = ctx.s
    const fix = fixes[Math.max(0, (a.seq || 1) - 1) % fixes.length]
    const targetAltFt = lowestFreeStackAltFt(fix.id, fix.altitudeFt, a, true)!
    const env = feasibleSpeedRange(a.type)
    const speedKt = clamp(195, env.minKt, env.maxKt)
    const bearingToField = Math.atan2(-fix.x, -fix.y)
    a.fms = undefined
    a.authority = null
    a.clearanceLimitNodeId = ''
    a.parkingBrake = false
    a.groundContactDue = false
    a.frequency = 'TWR'
    a.nextHandoffCall = undefined
    a.runway = ''
    a.arrivalFix = fix.id
    a.holdingAtFix = false
    a.holdReminderAt = undefined
    a.x = fix.x
    a.y = fix.y
    a.z = targetAltFt * FT
    a.heading = a.track = bearingToField
    a.distance = Math.hypot(fix.x, fix.y)
    a.travel = 0
    a.cleared = false
    a.pending = null
    a.speedOverride = 0
    a.speedTarget = 0
    a.assignedAltitude = undefined
    a.clearedAfter = false
    a.lahsoLimit = undefined
    a.visualTraffic = undefined
    a.requestedExit = undefined
    a.expedited = false
    a.exitMode = 'auto'
    a.exitIntentReported = undefined
    a.bank = 0
    a.pitch = 0
    a.ias = speedKt * KT
    a.tas = trueSpeed(a.ias, a.z + ctx.elev, s.weather.temperature)
    a.gs = a.tas
    ctx.engines.session.setPhase(a, 'APPROACH')
  }

  function unassignedApproach(a: Flight) {
    const s = ctx.s
    const w = s.weather
    const env = feasibleSpeedRange(a.type)
    if (a.fms?.kind === 'HOLD') {
      const prevZ = a.z
      const prevPitch = a.pitch
      advanceCourse(a, a.fms, undefined, w, s.variation, ctx.elev, DT)
      const ra = stepTcasVertical({ ...a, z: prevZ, pitch: prevPitch }, DT, s.time)
      if (ra.active && ra.nextZ !== undefined) {
        a.z = ra.nextZ
        if (ra.nextPitch !== undefined) a.pitch = ra.nextPitch
      } else if (a.tcas?.phase === 'CLEAR_OF_CONFLICT') {
        const rate = Math.min(perf[a.type].climb, (1500 * FT) / 60)
        a.z = toward(prevZ, a.fms.z0, rate * DT)
        if (Math.abs(a.z - a.fms.z0) < 60 * FT) completeTcasRecovery(a)
      }
      if (a.holdReminderAt !== undefined && s.time >= a.holdReminderAt) {
        a.holdReminderAt = s.time + 60
        ctx.engines.comms.log(
          a.callsign,
          `Holding ${a.arrivalFix || 'inbound'} at ${Math.round(a.z / FT).toLocaleString()} feet — request runway assignment.`,
          'warning',
        )
      }
      return
    }
    if (a.fms) {
      const prevZ = a.z
      const prevPitch = a.pitch
      const fmsZ0 = a.fms.z0
      const done = advanceCourse(a, a.fms, undefined, w, s.variation, ctx.elev, DT)
      const ra = stepTcasVertical({ ...a, z: prevZ, pitch: prevPitch }, DT, s.time)
      if (ra.active && ra.nextZ !== undefined) {
        a.z = ra.nextZ
        if (ra.nextPitch !== undefined) a.pitch = ra.nextPitch
      } else if (a.tcas?.phase === 'CLEAR_OF_CONFLICT') {
        const rate = Math.min(perf[a.type].climb, (1500 * FT) / 60)
        a.z = toward(prevZ, fmsZ0, rate * DT)
        if (Math.abs(a.z - fmsZ0) < 60 * FT) completeTcasRecovery(a)
      }
      if (done) {
        a.fms = undefined
        a.distance = Math.hypot(a.x, a.y)
      }
      return
    }
    const dir = Math.atan2(-a.x, -a.y)
    const distM = Math.hypot(a.x, a.y)
    const nominalKt = clamp(195, env.minKt, env.maxKt)
    const desiredKt = a.speedOverride === 1 && a.speedTarget > 0 ? clamp(a.speedTarget, env.minKt, env.maxKt) : a.speedOverride === 2 ? Math.round(perf[a.type].vapp / KT) : nominalKt
    a.ias = toward(a.ias, desiredKt * KT, DT * 1.1)
    a.tas = trueSpeed(a.ias, a.z + ctx.elev, w.temperature)
    const wxDir = (w.windDir + s.variation) * DEG
    const wxSpd = w.windSpeed * KT
    const xw = wxSpd * Math.sin(wxDir - dir)
    a.heading = dir + Math.asin(clamp(xw / Math.max(10, a.tas), -0.99, 0.99))
    a.track = dir
    a.gs = Math.max(15, Math.sqrt(Math.max(0, a.tas * a.tas - xw * xw)) - wxSpd * Math.cos(wxDir - dir))
    a.x += Math.sin(dir) * a.gs * DT
    a.y += Math.cos(dir) * a.gs * DT
    a.distance = Math.hypot(a.x, a.y)
    const targetZ = a.assignedAltitude !== undefined ? a.assignedAltitude * FT : Math.max(3000 * FT, a.z)
    const oldZ = a.z
    const ra = stepTcasVertical(a, DT, s.time)
    if (ra.active && ra.nextZ !== undefined) {
      a.z = ra.nextZ
      if (ra.nextPitch !== undefined) a.pitch = ra.nextPitch
    } else {
      a.z = toward(a.z, targetZ, ((600 * FT) / 60) * DT)
      a.pitch = Math.atan2(a.z - oldZ, Math.max(1, a.gs * DT))
      if (a.tcas?.phase === 'CLEAR_OF_CONFLICT' && Math.abs(a.z - targetZ) < 60 * FT) {
        completeTcasRecovery(a)
      }
    }
    a.bank = 0
    if (distM <= 10.5 * NM) {
      const holdBaseFt = Math.max(3500, Math.round(a.z / FT / 500) * 500)
      const holdAltFt = lowestFreeStackAltFt(a.arrivalFix || '', holdBaseFt, a, true)!
      const holdZ = holdAltFt * FT
      const radius = Math.max(1850, (a.gs * a.gs) / (9.80665 * Math.tan(25 * DEG)))
      a.fms = planHoldOrbit(a, a.track, radius, holdZ, 1)
      a.holdingAtFix = true
      a.holdReminderAt = s.time + 60
      ctx.engines.comms.log(
        a.callsign,
        `Entering hold at ${a.arrivalFix || 'IAF'}, ${holdAltFt.toLocaleString()} feet — awaiting runway assignment.`,
        'warning',
      )
    }
  }

  function openForArrival(distance: number, incoming?: Flight, admittedWake: Wake = 'M') {
    const s = ctx.s
    const seq = incoming?.seq ?? s.arrivals + 1
    const fixes = !ctx.fixture ? arrivalFixes() : []
    if (!ctx.fixture && fixes.length && !incoming) {
      const nextFix = fixes[Math.max(0, seq - 1) % fixes.length]
      const targetAltFt = lowestFreeStackAltFt(nextFix.id, nextFix.altitudeFt)
      if (targetAltFt === null) return false
      return isAirspaceSlotClear(nextFix.x, nextFix.y, targetAltFt)
    }
    const next = s.runways.find(r => r.active === 'ARR' || r.active === 'MIX') ?? s.runways[0]
    return !s.aircraft.some(a => {
      if (!inbound(a) || isHeliType(a.type) || a === incoming || !a.runway) return false
      const gap =
        a.runway === next.id
          ? wakeDistance(asWake(a), incoming?.wake || admittedWake, false, s.weather.lvp)
          : s.weather.lvp
            ? 6
            : s.weather.vmc
              ? 1.5
              : 2.15
      const gate =
        ctx.peak && s.weather.vmc
          ? ctx.procedures.id === 'FAA'
            ? seq % 2
              ? 8.4
              : 2.7
            : ctx.procedures.peakSingleGateNm
          : ctx.procedures.id !== 'FAA' && ctx.o.traffic <= 1 && ctx.o.mode !== 'endless'
            ? 6.4
            : 0
      const buffer = ctx.peak && s.weather.vmc ? gap * 1.09 + 0.26 : gap * 1.33 + 0.6
      return distance - a.distance < Math.max(gate, buffer) * NM
    })
  }

  function goAround(a: Flight, why: string) {
    const s = ctx.s
    const rand = ctx.engines.session.rand
    a.fms = undefined
    a.arrivalFix = undefined
    a.holdingAtFix = false
    a.holdReminderAt = undefined
    a.visualTraffic = undefined
    a.lahsoLimit = undefined
    const r = ctx.engines.weather.runIfAssigned(a.runway) ?? ctx.engines.session.selectRunway(a)
    if (a.distance < 0.8 * NM && a.z <= 250 * FT && heavy(asWake(a))) {
      s.wakes.push({ time: s.time, runway: r.id, wake: asWake(a), heading: a.track, low: true, source: 'low' })
    }
    ctx.engines.surface.releaseToAir(a)
    dequeueArrival(s, a.id)
    a.cleared = false
    a.exitMode = 'auto'
    a.expedited = false
    a.requestedExit = undefined
    a.exitIntentReported = undefined
    clearCommand(a)
    a.attempts++
    a.priority = true
    a.entered = 0
    a.rejoin = s.time + 150 + rand() * 50
    a.trackTarget = r.heading
    a.gaLeg = 'initial'
    a.assignedHeading = s.reverse ? 160 : 180
    a.z = Math.max(a.z, 0.5)
    a.speedOverride = 0
    a.speedTarget = 0
    a.assignedAltitude = undefined
    const used = new Set(s.aircraft.filter(b => b !== a && b.state === 'GO_AROUND').map(b => b.missedLevel))
    let level = Math.max(ctx.procedures.missedAltFt, Math.ceil(a.z / (1000 * FT)) * 1000)
    while (used.has(level)) level += 1000
    a.missedLevel = level
    ctx.engines.session.setPhase(a, 'GO_AROUND')
    syncTimetableGoAround(s, a)
    s.stats.goArounds++
    a.spoolDuration = 2.5 + rand() * 0.98
    a.goAroundDrop = (30 + rand() * 20) * FT
    ctx.engines.airportOps.mechanical(a, 'GA_SPOOL', a.spoolDuration)
    if (why !== 'Wind limits' && why !== 'Wind shear' && why !== 'Bird strike' && why !== 'TCAS RA recovery') {
      ctx.engines.safety.penalty(a, 'Go-around: ' + why, 50, why === 'No clearance' ? 2 : 0)
    }
    if (why.includes('occupied') || why === 'Runway incursion') {
      ctx.engines.comms.log(a.callsign, 'Traffic on runway ' + r.id + '! Going around. Hold short.', 'alert', true)
    } else {
      ctx.engines.comms.log(a.callsign, 'Going around, ' + why.toLowerCase() + '.', 'warning')
    }
    ctx.engines.safety.alert('GO AROUND · ' + a.callsign)
  }

  function approach(a: Flight, r?: Runway) {
    if (isHeliType(a.type)) {
      heliApproach(a, r ?? ctx.engines.session.selectRunway(a))
      return
    }
    if (!r || !a.runway) {
      unassignedApproach(a)
      return
    }
    const s = ctx.s
    if (a.fms) {
      const prevZ = a.z
      const prevPitch = a.pitch
      let fmsKind = a.fms.kind
      let fmsZ0 = a.fms.z0
      // Auto-release queue-gated holding orbits at 1 Hz using projected course distance (rank #1 always releases; never mid-RA).
      if (fmsKind === 'HOLD' && s.ticks % 60 === 0 && !hasActiveTcasRa(a) && a.tcas?.phase !== 'RA_PENDING') {
        const qEntry = getArrivalQueueEntry(s, a.id)
        const shouldCheck = !!qEntry && (!!qEntry.queueHold || qEntry.rank === 1)
        if (shouldCheck && canReleaseQueueHold(s, a, qEntry!, r)) {
          releaseQueueHold(s, a.id)
          const lead = qEntry!.leadId ? s.aircraft.find(x => x.id === qEntry!.leadId) : undefined
          const ilsFloorM =
            lead && lead.fms?.kind !== 'HOLD' ? lead.distance + Math.max(ILS_QUEUE_RELEASE_GAP_NM, qEntry!.spacingNm) * NM : 0
          const targetFafM = Math.max(qEntry!.requestedFafM, ilsFloorM)
          const requestedFafM = targetFafM > 0 ? targetFafM : undefined
          const entryIas = a.ias
          const entryBank = a.bank
          a.fms = planCourse(a, undefined, r, s.weather, requestedFafM ? { requestedFafM } : undefined)
          a.ias = entryIas
          a.bank = entryBank
          a.distance = a.fms.length + a.fms.final
          fmsKind = a.fms.kind
          fmsZ0 = a.fms.z0
          ctx.engines.comms.log(
            a.callsign,
            `Leaving hold, joining runway ${r.id} approach number ${qEntry!.rank}${lead ? ` behind ${lead.callsign}` : ''}.`,
            'info',
          )
        }
      }
      const completed = advanceCourse(a, a.fms, r, s.weather, s.variation, ctx.elev, DT)
      if ((fmsKind !== 'HOLD' && a.distance < 4 * NM) || (a.speedOverride === 3 && s.time > a.waitUntil)) {
        a.speedOverride = 0
        a.speedTarget = 0
      }
      if (fmsKind !== 'HOLD' && a.distance < 4 * NM && a.assignedAltitude !== undefined && !hasActiveTcasRa(a)) {
        const gsZ = thresholdHeight(r) + a.distance * glide(r)
        if (Math.abs(a.z - gsZ) <= 450 * FT) {
          a.assignedAltitude = undefined
        } else {
          goAround(a, 'Unable glideslope intercept')
          return
        }
      }
      // Sync RA phase/timers cleanly from pre-advance altitude so advanceCourse never double-integrates VS.
      const ra = stepTcasVertical({ ...a, z: prevZ, pitch: prevPitch }, DT, s.time)
      if (ra.active && ra.nextZ !== undefined) {
        a.z = ra.nextZ
        if (ra.nextPitch !== undefined) a.pitch = ra.nextPitch
      } else if (a.tcas?.phase === 'CLEAR_OF_CONFLICT') {
        const heldAlt = a.assignedAltitude !== undefined && a.distance >= 4 * NM
        const targetZ = heldAlt
          ? a.assignedAltitude! * FT
          : fmsKind === 'PATTERN' || fmsKind === 'HOLD'
            ? fmsZ0
            : thresholdHeight(r) + a.distance * glide(r)
        if (!heldAlt && fmsKind !== 'PATTERN' && fmsKind !== 'HOLD' && Math.abs(prevZ - targetZ) > 450 * FT) {
          goAround(a, 'TCAS RA recovery')
          return
        }
        const rate = Math.min(perf[a.type].climb, (1500 * FT) / 60)
        a.z = smoothCaptureZ(prevZ, targetZ, rate, rate, DT)
        a.pitch = toward(prevPitch, Math.atan2(a.z - prevZ, Math.max(1, a.gs * DT)), 3 * DEG * DT)
        if (Math.abs(a.z - targetZ) < 60 * FT) completeTcasRecovery(a)
      }
      a.travel = along(r, a)
      if (fmsKind !== 'HOLD' && a.distance < 6 * NM && a.state === 'APPROACH') ctx.engines.session.setPhase(a, 'FINAL')
      if (completed) {
        a.distance = a.fms.final
        a.travel = r.displaced - a.distance
        if (Math.abs(a.bank) < 0.01) a.bank = 0
        if (Math.abs(delta(r.heading - a.track)) < 0.01) a.track = r.heading
        a.fms = undefined
      }
      return
    }
    const w = s.weather,
      gs = glide(r),
      th = thresholdHeight(r)
    if (a.state === 'APPROACH' && a.distance <= 6 * NM) ctx.engines.session.setPhase(a, 'FINAL')
    if (a.distance < 4 * NM || (a.speedOverride === 3 && s.time > a.waitUntil)) {
      a.speedOverride = 0
      a.speedTarget = 0
    }
    if (a.distance < 4 * NM && a.assignedAltitude !== undefined && !hasActiveTcasRa(a)) {
      const gsZ = th + a.distance * gs
      if (Math.abs(a.z - gsZ) <= 450 * FT) {
        a.assignedAltitude = undefined
      } else {
        goAround(a, 'Unable glideslope intercept')
        return
      }
    }
    const qEntry = getArrivalQueueEntry(s, a.id)
    const qLead = qEntry?.leadId && !a.speedOverride ? s.aircraft.find(x => x.id === qEntry.leadId) : undefined
    const qMeter =
      qLead && !qLead.fms && qEntry
        ? recommendedMeterSpeedMps(qLead, a, qEntry.spacingNm, perf[a.type].vapp)
        : undefined
    const effectiveMeter =
      a.metered && qMeter ? Math.min(a.metered, qMeter) : (qMeter ?? a.metered)
    const nominal = approachSpeed(a)
    const targetIas = a.speedOverride || !effectiveMeter ? nominal : Math.min(nominal, effectiveMeter)
    a.ias = toward(a.ias, targetIas, DT * (a.ias < targetIas ? 0.85 : 1.25))
    a.tas = trueSpeed(a.ias, a.z + ctx.elev, w.temperature)
    const shear = clamp((a.z / FT - 300) / 1700, 0, 1)
    const wind = (w.windDir + s.variation + 15 * shear) * DEG,
      speed = (w.windSpeed + 10 * shear) * KT
    const xw = speed * Math.sin(wind - r.heading)
    a.heading = r.heading + Math.asin(clamp(xw / a.tas, -0.99, 0.99))
    a.gs = Math.max(12, Math.sqrt(Math.max(0, a.tas * a.tas - xw * xw)) - speed * Math.cos(wind - r.heading))
    const prev = a.distance
    ctx.engines.session.place(a, r, a.travel + a.gs * DT)
    if (a.distance >= 0) {
      const gsZ = th + a.distance * gs
      const ra = stepTcasVertical(a, DT, s.time)
      const heldAlt = a.assignedAltitude !== undefined && a.distance >= 4 * NM
      const targetZ = heldAlt ? a.assignedAltitude! * FT : gsZ
      const climbRate = perf[a.type].climb * clamp(1 - (w.temperature - 15) * 0.005, 0.78, 1.12)
      const descendRate = Math.min(climbRate, (1500 * FT) / 60)
      let nextZ = gsZ
      let raPitch: number | undefined
      if (ra.active && ra.nextZ !== undefined) {
        nextZ = ra.nextZ
        raPitch = ra.nextPitch
      } else {
        if (a.tcas?.phase === 'CLEAR_OF_CONFLICT') {
          if (!heldAlt && (Math.abs(a.z - gsZ) > 450 * FT || (a.distance < 4 * NM && Math.abs(a.z - gsZ) > 200 * FT))) {
            goAround(a, 'TCAS RA recovery')
            return
          }
          nextZ = smoothCaptureZ(a.z, targetZ, climbRate, descendRate, DT)
          raPitch = toward(a.pitch, Math.atan2(nextZ - a.z, Math.max(1, a.gs * DT)), 3 * DEG * DT)
          if (Math.abs(nextZ - targetZ) < 60 * FT) completeTcasRecovery(a)
        } else if (heldAlt) {
          nextZ = smoothCaptureZ(a.z, targetZ, climbRate, descendRate, DT)
          a.pitch = toward(a.pitch, Math.atan2(nextZ - a.z, Math.max(1, a.gs * DT)), 3 * DEG * DT)
        } else if (Math.abs(a.z - gsZ) > 100 * FT) {
          // Never snap vertically after an RA drops below 1,000 ft AGL: slew smoothly or go around if low.
          if (a.z / FT < 1000 && a.distance < 4 * NM) {
            goAround(a, 'Unstable glideslope after TCAS')
            return
          }
          nextZ = smoothCaptureZ(a.z, gsZ, climbRate, descendRate, DT)
          raPitch = toward(a.pitch, Math.atan2(nextZ - a.z, Math.max(1, a.gs * DT)), 3 * DEG * DT)
        }
      }
      const target = perf[a.type].vapp + Math.max(0, w.gust - w.windSpeed) * KT * 0.5 + a.approachMargin * KT
      const reason = heldAlt || ra.active || a.tcas?.phase === 'CLEAR_OF_CONFLICT' ? '' : unstableReason(a, gsZ, target)
      if (reason) {
        goAround(a, reason)
        return
      }
      a.z = nextZ
      if (raPitch !== undefined) a.pitch = raPitch
      const maxTailwind = w.surface === 'DRY' ? 15 : 10
      if (a.z <= 1000 * FT && (w.shear > 0 || r.headwind < -maxTailwind || Math.abs(r.crosswind) > perf[a.type].limit)) {
        goAround(a, w.shear > 0 ? 'Wind shear' : 'Wind limits')
        return
      }
      if (a.z <= 1000 * FT && !a.fms) {
        const reduced = s.stats.avgRot > 0 && s.stats.avgRot < 50 && s.weather.surface === 'DRY'
        const lead = s.aircraft.find(
          b =>
            b !== a &&
            inbound(b) &&
            !isHeliType(b.type) &&
            !b.fms &&
            b.runway === r.id &&
            b.distance < a.distance &&
            a.distance - b.distance < wakeDistance(asWake(b), asWake(a), reduced, w.lvp) * NM
        )
        if (lead) {
          goAround(a, 'Compressed final behind ' + lead.callsign)
          return
        }
      }
      if (a.z <= 200 * FT) {
        if (a.lahsoLimit !== undefined && (!w.vmc || w.lvp || w.surface !== 'DRY')) {
          goAround(a, 'Game LAHSO conditions lost')
          return
        }
        if (!a.cleared) {
          goAround(a, 'No clearance')
          return
        }
        const trespass = s.aircraft.find(
          b => b !== a && b.z === 0 && !occupying(b) && !b.authority && Math.abs(lateral(r, b)) < r.width / 2 && along(r, b) > 0 && along(r, b) < r.length
        )
        if (trespass) {
          goAround(a, 'Runway incursion')
          return
        }
        if (opsRunwayBlocked(s.airside, r)) {
          goAround(a, 'Airside services occupying runway')
          return
        }
        const touchdown = r.displaced + touchdownSpan(a, r, w)
        const preferLast = a.exitMode === 'full' && !a.requestedExit && !a.expedited
        const exit = ctx.engines.surface.arrivalExit(a, r, touchdown, a.exitMode === 'early', undefined, preferLast)
        if (!exit) {
          goAround(a, 'No clear runway exit')
          return
        }
        if (!a.exitIntentReported) {
          a.exitIntentReported = exit.id
          ctx.engines.comms.log(a.callsign, 'Expect to vacate via ' + exit.id + '.')
        }
        const busy = ctx.engines.safety.blocking(r, a)
        if (busy && !(a.clearedAfter && ['ROLLOUT', 'VACATING'].includes(busy.state) && a.z > 70 * FT)) {
          goAround(a, 'Runway occupied')
          return
        }
        if (
          ctx.procedures.id === 'FAA' &&
          s.aircraft.some(b => ctx.engines.safety.intersect(r, b) && b.state === 'TAKEOFF_ROLL' && b.travel + b.gs * (a.distance / a.gs) < 1550)
        ) {
          goAround(a, 'Intersection occupied')
          return
        }
      }
    } else {
      if (hasActiveTcasRa(a) || Math.abs(a.z - th) > 100 * FT) {
        goAround(a, hasActiveTcasRa(a) ? 'TCAS RA recovery' : 'Unstable threshold height')
        return
      }
      if (prev >= 0) {
        a.entered = s.time
        ctx.engines.session.setPhase(a, 'FLARE')
      }
      const d = -a.distance,
        span = touchdownSpan(a, r, w)
      a.z = Math.max(0, th - d * gs + (0.5 * (gs - 0.011) * d * d) / span)
      a.pitch = -Math.atan(gs - ((gs - 0.011) * d) / span)
      if (d >= span) {
        if (heavy(asWake(a))) {
          s.wakes.push({ time: s.time, runway: r.id, wake: asWake(a), heading: r.heading, low: false, source: 'arrival', station: a.travel })
        }
        ctx.engines.surface.onRunway(a, r, a.travel)
        a.z = 0
        a.pitch = 0
        a.heading = a.track = r.heading
        a.rolled = s.time
        a.plannedExit = false
        dequeueArrival(s, a.id)
        ctx.engines.session.setPhase(a, 'ROLLOUT')
        syncTimetableTouchdown(s, a)
      }
    }
  }

  function rollout(a: Flight, r: Runway, t: number) {
    const s = ctx.s
    const b = arrivalBrake(s.weather, !!ctx.o.night, a.expedited),
      rto = a.state === 'RTO'
    const scene = s.airside?.incident
    const casualty = scene?.flightId === a.id && ctx.engines.safety.physical(r, scene.runway)
    const tow = casualty && scene.phase === 'TOW' && s.time >= scene.deadline
    if (casualty && !tow && (scene.phase === 'ATTENDING' || scene.phase === 'TOW' || a.gs <= 35 * KT)) {
      a.gs = Math.max(0, a.gs - b * DT)
      a.ias = Math.max(0, a.gs)
      ctx.engines.surface.onRunway(a, r, Math.min(r.length - 0.25, a.travel + a.gs * DT))
      a.parkingBrake = a.gs === 0
      a.plannedExit = false
      return
    }
    if (rto && !tow && !a.plannedExit && a.gs > 0) {
      a.gs = Math.max(0, a.gs - DT * 4)
      a.ias = Math.max(0, a.gs + r.headwind * KT)
      ctx.engines.surface.onRunway(a, r, a.travel + a.gs * DT)
      if (a.gs === 0) ctx.engines.comms.log(a.callsign, 'Rejected takeoff. Stopped, clearing by next exit.', 'warning')
      return
    }
    if (a.plannedExit && (s.ticks % 15 === 0 || a.exitAlong - a.travel < 12)) {
      const selected = r.exits.find(e => e.id === a.exit)
      if (!selected || !exitClear(a, r, selected, s.aircraft, s.runways, ctx.surface)) {
        a.plannedExit = false
        a.clearanceLimitNodeId = ''
        ctx.engines.comms.log(a.callsign, 'Unable ' + a.exit + ', exit now blocked. Remaining on runway.', 'warning')
      }
    }
    if (!a.plannedExit) {
      const requested = a.requestedExit && ctx.engines.surface.arrivalExit(a, r, a.travel, false, a.requestedExit)
      if (a.requestedExit && !requested) {
        ctx.engines.comms.log(a.callsign, 'Unable ' + a.requestedExit + ', proceeding to next safe exit.', 'warning')
        a.requestedExit = undefined
      }
      const rapid = a.expedited && !a.requestedExit && ctx.engines.surface.arrivalExit(a, r, a.travel, true)
      if (a.expedited && !rapid && !requested) {
        a.expedited = false
        ctx.engines.comms.log(a.callsign, 'Unable rapid exit. Rolling to the next safe exit.', 'warning')
      }
      const preferLast = a.exitMode === 'full' && !a.requestedExit && !a.expedited
      const exit = requested || rapid || ctx.engines.surface.arrivalExit(a, r, a.travel, false, undefined, preferLast)
      if (!exit) {
        if (!a.warned) {
          ctx.engines.comms.log(a.callsign, 'Runway exits blocked. Braking on runway ' + r.id + '.', 'warning')
          a.warned = true
        }
        if (rto && !casualty && a.towWaitAt === undefined) a.towWaitAt = s.time + 30
        const waitAt = a.towWaitAt
        const towBackReady = tow || (rto && !casualty && waitAt !== undefined && s.time >= waitAt)
        if (!towBackReady) {
          a.gs = Math.max(0, a.gs - DT * b)
          a.ias = Math.max(0, a.gs + r.headwind * KT)
          ctx.engines.surface.onRunway(a, r, Math.min(a.lahsoLimit ?? Infinity, a.travel + a.gs * DT))
          if (a.lahsoLimit !== undefined && a.travel >= a.lahsoLimit) a.gs = a.ias = 0
          a.parkingBrake = a.gs === 0
          return
        }
        if (towBackReady && a.gs > 2.7) {
          a.gs = Math.max(0, a.gs - DT * b)
          a.ias = Math.max(0, a.gs + r.headwind * KT)
          ctx.engines.surface.onRunway(a, r, Math.min(a.lahsoLimit ?? Infinity, a.travel + a.gs * DT))
          return
        }
        if (towBackReady) {
          let fallbackExit: { id: string; ee: NonNullable<ReturnType<typeof ctx.engines.surface.exitEdge>>; along: number } | undefined
          let bestDist = Infinity
          for (const ex of r.exits) {
            const ee = ctx.engines.surface.exitEdge(r, ex.id)
            const srcNode = ee ? ctx.surface.nodes.get(ee.source) : undefined
            if (!ee || !srcNode || ee.maxSpan < a.span) continue
            if (!exitClear(a, r, ex, s.aircraft, s.runways, ctx.surface)) continue
            const exAlong = along(r, srcNode)
            const d = Math.abs(exAlong - a.travel)
            if (d < bestDist) {
              bestDist = d
              fallbackExit = { id: ex.id, ee, along: exAlong }
            }
          }
          if (fallbackExit) {
            const lo = Math.min(a.travel, fallbackExit.along)
            const hi = Math.max(a.travel, fallbackExit.along)
            const pathBlocked = s.aircraft.some(other => {
              if (other === a || other.z !== 0) return false
              if (!ctx.engines.safety.physical(r, other.state === 'CROSSING_RWY' ? other.crossRunway : other.runway)) return false
              const st = along(r, other)
              const pad = (other.length + a.length) * 0.5 + 2
              return st >= lo - pad && st <= hi + pad
            })
            if (!pathBlocked) {
              const targetSpd = Math.abs(fallbackExit.along - a.travel) > 2 ? 2.6 : 0.8
              a.gs = toward(a.gs, targetSpd, DT * 0.9)
              const nextTravel = toward(a.travel, fallbackExit.along, a.gs * DT)
              ctx.engines.surface.onRunway(a, r, nextTravel)
              a.parkingBrake = false
              if (Math.abs(nextTravel - fallbackExit.along) <= 1.5) {
                a.towWaitAt = undefined
                a.exit = fallbackExit.id
                a.exitAlong = fallbackExit.along
                a.plannedExit = true
                a.clearanceLimitNodeId = fallbackExit.ee.target
                ctx.engines.surface.onRunway(a, r, fallbackExit.along)
                a.nodeId = fallbackExit.ee.source
                ctx.engines.surface.beginRail(a, [fallbackExit.ee.id], rto ? 'TAKEOFF' : 'LAND', 'VACATING')
                ctx.engines.comms.log(a.callsign, 'Towing clear of runway ' + r.id + ' via ' + fallbackExit.id + '.', 'warning')
              }
            } else {
              a.gs = 0
              a.parkingBrake = true
            }
          }
        }
        return
      }
      a.towWaitAt = undefined
      a.parkingBrake = false
      a.exit = exit.id
      const ee = ctx.engines.surface.exitEdge(r, exit.id)!
      a.exitAlong = along(r, ctx.surface.nodes.get(ee.source)!)
      a.plannedExit = true
      a.clearanceLimitNodeId = ee.target
    }
    const exit = r.exits.find(x => x.id === a.exit)!,
      v = (exit.rapid ? 43 : 13) * KT
    const rem = a.exitAlong - a.travel
    const req = (a.gs * a.gs - v * v) / Math.max(0.01, 2 * rem)
    const excessRatio = a.gs > v ? clamp((b - req) / 0.8, 0, 1) * clamp((rem - 15) / 25, 0, 1) : 0
    const taper = 1 - excessRatio * (1 - clamp((a.gs - v) / (15 * KT), 0.35, 1))
    const dec = Math.min(b + (a.gs > 60 * KT && t > 2.8 ? 0.28 : 0), Math.max(0.25, req) * taper)
    a.gs = tow
      ? Math.min(7.5 * KT, a.gs + DT)
      : rto
        ? Math.min(9 * KT, a.gs + DT)
        : a.gs < v
          ? Math.min(v, a.gs + DT)
          : Math.max(v, a.gs - DT * dec)
    a.ias = Math.max(0, a.gs + r.headwind * KT)
    const ds = Math.min(Math.max(0, rem), a.gs * DT)
    ctx.engines.surface.onRunway(a, r, a.travel + ds)
    if (rem <= ds + 1e-6) {
      if (exit.rapid && !a.expedited && !rto) {
        s.stats.score += 15
        recordFlightScore(ensureReport(s.stats), a, {
          at: s.ticks,
          simTime: s.time,
          reason: 'rapidExit',
          label: 'Rapid exit bonus',
          delta: 15,
        })
      }
      const edge = ctx.engines.surface.exitEdge(r, exit.id)!
      a.nodeId = edge.source
      ctx.engines.surface.beginRail(a, [edge.id], rto ? 'TAKEOFF' : 'LAND', 'VACATING')
      ctx.engines.comms.log(a.callsign, (tow ? 'Under tow via ' : 'Vacating via ') + a.exit + '.')
    }
  }

  function setArrivalsEnabled(enabled: boolean) {
    const s = ctx.s
    if (s.ended) return { ok: false, message: 'Session ended.' }
    s.arrivalsPaused = !enabled
    if (enabled) {
      if (s.nextArrival < s.time) s.nextArrival = s.time + 5
      if (s.arrivalFeed) s.arrivalFeed.nextAt = s.nextArrival
      ctx.engines.comms.log('SYSTEM', `${ctx.airport.meta.shortName} Approach: arrival stream resumed.`, 'info')
      return { ok: true, message: 'Arrivals resumed.' }
    }
    if (s.arrivalFeed) {
      s.arrivalFeed.nextAt = null
      s.arrivalFeed.pending = 0
    }
    ctx.engines.comms.log('SYSTEM', `${ctx.airport.meta.shortName} Approach: arrival stream held — no new inbounds.`, 'warning')
    return { ok: true, message: 'Arrivals paused.' }
  }

  function tickFeed() {
    const s = ctx.s
    const hasArrivalRunway = s.runways.some(r => r.active === 'ARR' || r.active === 'MIX')
    const allowArrivals = ctx.o.traffic > 0 && !s.ended && !s.arrivalsPaused && hasArrivalRunway
    if (ctx.fixture) {
      if (allowArrivals && s.aircraft.length < 45 && s.time >= s.nextArrival && !s.changeRequired && openForArrival(arrivalGate)) {
        ctx.engines.session.spawn(true)
        s.nextArrival = ctx.engines.session.schedule(true)
      }
    } else if (s.arrivalFeed) {
      const feed = s.arrivalFeed
      if (s.timetable?.length) {
        const nextRow = nextScheduledArrival(s)
        if (allowArrivals && nextRow && nextRow.admitAt !== null) {
          if (s.time >= nextRow.admitAt) {
            const isHeli = isHeliType(nextRow.type)
            const wake = s.maintenance && heavy(perf[nextRow.type].wake) ? 'M' : perf[nextRow.type].wake
            if (s.aircraft.length < 45 && !s.changeRequired && (isHeli || openForArrival(arrivalGate, undefined, wake))) {
              const spawned = ctx.engines.session.spawn(true, arrivalGate, [nextRow.carrier, nextRow.type])
              spawned.movementId = nextRow.movementId
              syncTimetableAdmitted(s, nextRow, spawned)
              feed.admitted++
              const following = nextScheduledArrival(s)
              s.nextArrival = following?.admitAt ?? Infinity
            }
          }
          const upcoming = nextScheduledArrival(s)
          feed.nextAt = upcoming?.admitAt ?? null
          feed.pending = upcoming && upcoming.admitAt !== null && s.time >= upcoming.admitAt ? 1 : 0
        } else {
          feed.nextAt = null
          feed.pending = 0
        }
        return
      }
      if (allowArrivals) {
        if (s.time >= s.nextArrival) {
          const demand = s.inboundDemand ?? (s.inboundDemand = ctx.engines.session.fleet())
          const wake = s.maintenance && heavy(perf[demand[1]].wake) ? 'M' : perf[demand[1]].wake
          if (s.aircraft.length < 45 && !s.changeRequired && openForArrival(arrivalGate, undefined, wake)) {
            ctx.engines.session.spawn(true, arrivalGate, demand)
            feed.admitted++
            s.nextArrival = ctx.engines.session.schedule(true)
            s.inboundDemand = undefined
          }
        }
        feed.nextAt = s.nextArrival
        feed.pending = s.inboundDemand ? 1 : 0
      } else {
        feed.nextAt = null
        feed.pending = 0
      }
    }
  }

  return { setupFinal, setupArrivalFix, openForArrival, goAround, approach, rollout, tickFeed, setArrivalsEnabled }
}
