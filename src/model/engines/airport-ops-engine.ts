import type { Aircraft, Runway } from '../types'
import { range } from '../flight/physics'
import { initTrafficConfig } from '../ops/init-traffic'
import { applyIgomTurnPolicy, computeLoadsheet, createInitialIgomState } from './03-gate-turnaround/turnaround-igom-sub'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { spanLimit } from '../surface/rails'
import { fuelEvent, standService } from '../surface/ramp'
import { tutorialTurnaroundPlan } from '../ops/tutorial'
import { findInboundTimetableMovement, syncTimetableOffBlock, syncTimetableOutboundReady, syncTimetableTobt } from '../ops/timetable'
import { resolveTurnaroundPolicy, type TurnaroundPolicy } from '../ops/turnaround-policy'
import { buildTurnaroundJobs, initAcdmState, syncTurnaroundDag } from '../surface/turnaround-jobs'
import { closeFlight, ensureReport, flightReportId, upsertFlight } from '../report/score-ledger'
import { heavy, type AirportOpsEngine, type EngineContext, type Flight } from './context'

const separation = (a: Flight, b: Flight) => Math.max((a.span + b.span) * 0.5 + 3, (a.length + b.length) * 0.5 + 5)

function turnPolicyFor(ctx: EngineContext, a: Flight, fuelDelay: TurnaroundPolicy['fuelDelay'] = null): TurnaroundPolicy {
  const rate = ctx.o.turnaroundRate ?? 1
  const standNode = ctx.surface.nodes.get(a.stand)
  const inbound = findInboundTimetableMovement(ctx.s, a)
  return resolveTurnaroundPolicy({
    catalogue: ctx.airport.routeCatalogue,
    origin: inbound?.origin,
    type: a.type,
    wake: a.wake,
    livery: a.livery,
    registration: a.registration,
    standId: a.stand,
    standNode,
    rate,
    fuelDelay,
  })
}

export function createAirportOpsEngine(ctx: EngineContext): AirportOpsEngine {
  function stage(a: Flight, value: Aircraft['rampStage'], duration = 0) {
    a.rampStage = value
    a.rampSince = ctx.s.time
    a.rampUntil = duration ? ctx.s.time + duration : 0
  }

  function mechanical(a: Flight, value: Aircraft['mechanical'], duration = 0) {
    a.mechanical = value
    a.mechanicalSince = ctx.s.time
    a.mechanicalUntil = duration ? ctx.s.time + duration : 0
  }

  function bankReady() {
    if (!ctx.fixture && !ctx.o.emptyStart && initTrafficConfig.enabled) {
      return initTrafficConfig.readyForPushback
    }
    return ctx.peak ? (ctx.procedures.id === 'FAA' ? 9 : 6) : 3
  }

  function markReleasedStand(id: string) {
    if (!id) return
    ;(ctx.s.standBuffers ??= {})[id] = ctx.s.time + 300
  }

  function standFree(id: string, own: Flight) {
    const s = ctx.s
    if ((s.standBuffers?.[id] ?? 0) > s.time) return false
    const node = ctx.surface.nodes.get(id)!
    const conflictIds = node.marsConflictIds
    if (conflictIds?.length) {
      for (const cid of conflictIds) {
        if ((s.standBuffers?.[cid] ?? 0) > s.time) return false
        if (s.aircraft.some(b => b !== own && b.state !== 'HANDED_OFF' && (b.stand === cid || b.nodeId === cid || b.reservedStand === cid || b.routeDestination === cid))) {
          return false
        }
      }
    }
    const releases = ctx.surface.outgoing.get(id)?.filter(e => e.kind === 'PUSHBACK_ARC') ?? []
    return !s.aircraft.some(
      b =>
        b !== own &&
        b.state !== 'HANDED_OFF' &&
        (b.stand === id ||
          b.nodeId === id ||
          b.reservedStand === id ||
          (b.routeDestination === id && node.kind === 'REMOTE_BAY') ||
          releases.some(e => e.target === b.nodeId) ||
          (b.z === 0 && range(b, node) < separation(own, b)))
    )
  }

  function nextTurn(a: Flight) {
    const s = ctx.s
    const task = a.turnPlan.shift()
    if (task) {
      const prev = a.rampStage
      stage(a, task.stage, task.seconds)
      if (task.stage === 'FUEL_DELAY') ctx.engines.comms.interphone(a, 'Still refuelling here — holding boarding until the hose is off.')
      if (task.stage === 'FUEL_SPILL') {
        a.emergency = 'Ramp fuel spill'
        a.fuelSpillActive = true
        ctx.bus.queueFact('FUEL_SPILL', { aircraftId: a.id, standId: a.stand })
        ctx.engines.comms.log(a.callsign, 'Tower, we’ve got a fuel spill on stand ' + a.stand + '. Fuel’s shut off, boarding held — requesting fire cover.', 'warning')
      }
      if (prev === 'FUEL_SPILL' && a.emergency === 'Ramp fuel spill') {
        a.emergency = ''
        a.fuelSpillActive = false
        ctx.engines.comms.interphone(a, 'Spill’s contained — just waiting for the vehicles to clear.')
      }

      if (task.stage === 'BRIDGE_EXTENDING') ctx.engines.comms.interphone(a, 'Chocks are in — bringing the jetbridge onto the door.')
      if (task.stage === 'DEBOARDING') ctx.engines.comms.interphone(a, 'Bridge is docked, doors open for deboarding.')
      if (task.stage === 'STAIRS_APPROACHING') ctx.engines.comms.interphone(a, 'Chocks are in — positioning front and rear stairs now.')
      if (task.stage === 'PAX_BUS_ARRIVAL' || task.stage === 'PAX_BUS_DEPARTURE') {
        ctx.engines.comms.interphone(a, standService(ctx.surface.nodes.get(a.stand), a).buses + ' apron buses shuttling passengers to the terminal.')
      }
      if (task.stage === 'BRIDGE_RETRACTING' || task.stage === 'STAIRS_CLEAR') {
        ctx.engines.comms.interphone(
          a,
          task.stage === 'BRIDGE_RETRACTING' ? 'All doors closed — pulling the jetbridge back now.' : 'Everyone’s aboard — pulling the stairs clear.'
        )
      }
      if (task.stage === 'SERVICE_CLEAR') ctx.engines.comms.interphone(a, 'Fuelling complete — disconnecting hoses and clearing vehicles.')

      if (task.stage === 'GROUND_SERVICING') ctx.engines.comms.interphone(a, 'Ramp crew on stand — fuel, bags, and catering underway.')
      if (task.stage === 'DISPATCH_WAIT') ctx.engines.comms.interphone(a, 'Servicing’s wrapped up — waiting on outbound crew and dispatch.')
      if (task.stage === 'BOARDING_AND_LOAD') ctx.engines.comms.interphone(a, 'Boarding and final load sheet in progress.')
      return
    }
    const report = ensureReport(s.stats)
    closeFlight(report, flightReportId(a), { status: 'arrived', closedAt: s.time })
    const rand = ctx.engines.session.rand
    let next: string
    do {
      next = a.livery + Math.floor(10 + rand() * 2970)
    } while (s.aircraft.some(b => b.callsign === next || b.id === next))
    a.callsign = next
    a.kind = 'departure'
    a.parkedArrival = false
    a.returning = false
    a.seq = s.departures++
    a.nextDelay = s.time + 360
    a.ready = false
    a.assigned = false
    a.amendment = undefined
    a.warned = false
    a.late = false
    a.priority = false
    a.emergency = ''
    a.expedited = false
    a.attempts = 0
    a.fuel = (30 + 15 * rand()) * 60
    a.minFuel = false
    a.exit = ''
    a.plannedExit = false
    a.routeDestination = ''
    a.approachMargin = 0
    a.gaveWay = false
    a.calledTraffic = false
    a.reported = false
    a.turnaroundEnd = s.time
    a.fuelSpillActive = false
    if (a.turnaroundJobs) {
      for (const j of a.turnaroundJobs) {
        if (j.role !== 'TUG' && j.state !== 'DONE' && j.state !== 'SKIPPED') {
          if (j.progress >= 0.99 || !j.vehicleId) {
            j.state = 'DONE'
            j.progress = 1
            j.completedAt = s.time
          }
        }
      }
    }
    const service = standService(ctx.surface.nodes.get(a.stand), a)
    if (!service.powerOut && !isHeliType(a.type)) {
      ctx.bus.queueFact('GSE_ERA_CLEARED', { aircraftId: a.id, standId: a.stand })
    }
    upsertFlight(report, {
      flightId: flightReportId(a),
      callsign: a.callsign,
      type: a.type,
      wake: a.wake,
      kind: 'departure',
      spawnedAt: s.time,
      status: 'active',
    })
    ctx.engines.departures.assignDeparture(a, ctx.engines.session.selectRunway(a))
    a.sid = ctx.engines.departures.sid(a)
    stage(a, 'READY_FOR_PUSHBACK')
    syncTimetableOutboundReady(s, a)
    // A subset of actual turned flights gets a seeded flow slot and APPREQ.
    // Distribution is keyed to identity, not the flight-dynamics RNG.
    const slotHash = [...(s.seed + a.registration + a.callsign)].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0
    a.flow = !ctx.o.tutorial && s.time > 0 && ctx.o.traffic > 0 && slotHash % 4 === 0 ? { required: true, slot: s.time + 480 + (slotHash % 180) } : undefined
    if (service.powerOut) {
      const seconds = heavy(a.wake) ? 25 : 15
      stage(a, 'ENGINE_START', seconds)
      a.turnaroundEnd = s.time + seconds
      a.beacon = true
      if (a.acdm) a.acdm.aobt = Math.round(s.time)
      ctx.engines.comms.interphone(a, 'Stand’s clear for start — no pushback needed here.')
    } else {
      ctx.engines.comms.interphone(
        a,
        service.remote ? 'Buses, stairs, and tanker are clear — ready for tow-back.' : 'Doors closed, bridge is back — ready for pushback.'
      )
      ctx.engines.comms.log(a.callsign, `${ctx.airport.meta.shortName} Ground, on stand ${a.stand}, ready for pushback, ${a.sid} departure.`)
    }
  }

  function startTurn(a: Flight, preflight = false) {
    const s = ctx.s
    const rand = ctx.engines.session.rand
    a.kind = 'arrival'
    a.parkedArrival = true
    a.beacon = false
    a.sid = ''
    a.serviceAdvisory = false
    a.fuelSpillActive = false
    a.pinShown = false
    a.towMode = undefined
    const rate = ctx.o.turnaroundRate ?? 1
    if (ctx.o.tutorial) {
      a.turnPlan = tutorialTurnaroundPlan()
      a.turnaroundJobs = buildTurnaroundJobs({
        type: a.type,
        wake: a.wake,
        livery: a.livery,
        standId: a.stand,
        standNode: ctx.surface.nodes.get(a.stand),
        routeClass: 'DOMESTIC',
        isCargo: false,
        rate,
      })
      const tot = a.turnPlan.reduce((n, step) => n + step.seconds, 0)
      a.acdm = initAcdmState(s.time, tot, s.seed, a.id)
    } else {
      const delayRoll = fuelEvent(s.seed, a.id + '|' + a.callsign, ctx.o.emergencies === true && !preflight && !a.emergency)
      const policy = turnPolicyFor(ctx, a, delayRoll)
      a.turnPlan = policy.tasks
      a.igom = applyIgomTurnPolicy(a, policy, rate)
      a.turnaroundJobs = buildTurnaroundJobs({
        type: a.type,
        wake: a.wake,
        livery: a.livery,
        standId: a.stand,
        standNode: ctx.surface.nodes.get(a.stand),
        routeClass: policy.routeClass,
        isCargo: policy.isCargo,
        rate,
        deiceRequired: !!s.deice?.active && !isHeliType(a.type),
        fuelDelay: delayRoll,
      })
      a.acdm = initAcdmState(s.time, policy.targetDurationS, s.seed, a.id)
    }
    if (!preflight) {
      ctx.bus.queueFact('ON_BLOCK_BEACON_OFF', { aircraftId: a.id, standId: a.stand, time: s.time })
    }
    // Pre-shift turns started before the clock: retain their real stage
    // durations and distribute their remaining times over the opening bank.
    const total = a.turnPlan.reduce((n, step) => n + step.seconds, 0)
    const remaining = preflight
      ? Math.min(total, ((a.seq - bankReady()) * (ctx.peak ? (ctx.procedures.id === 'FAA' ? 69 : 105) : 93) + 30 + rand() * 55) / (ctx.o.turnaroundRate ?? 1))
      : total
    let done = total - remaining
    while (a.turnPlan.length > 1 && done >= a.turnPlan[0].seconds) done -= a.turnPlan.shift()!.seconds
    a.turnaroundEnd = s.time + remaining
    if (!preflight) ctx.engines.comms.interphone(a, 'Chocks in, clear to shut down. Beacon off.')
    nextTurn(a)
    a.rampSince -= done
    a.rampUntil -= done
  }

  function tickRamp(a: Flight) {
    const s = ctx.s
    const big = heavy(a.wake),
      now = s.time
    if (a.state === 'PARKED_AT_STAND') {
      if (a.rampStage === 'ENGINE_START' && now >= a.rampUntil) {
        stage(a, null)
        ctx.engines.session.setPhase(a, 'READY_TO_TAXI')
        syncTimetableOffBlock(s, a)
        ctx.engines.comms.log(a.callsign, 'Ready to taxi from remote stand ' + a.stand + '.')
        return
      }
      const vehicleStage =
        a.rampStage === 'GROUND_SERVICING' ||
        a.rampStage === 'FUEL_DELAY' ||
        a.rampStage === 'FUEL_SPILL' ||
        a.rampStage === 'SERVICE_CLEAR' ||
        a.rampStage === 'STAIRS_APPROACHING' ||
        a.rampStage === 'STAIRS_CLEAR' ||
        a.rampStage === 'PAX_BUS_ARRIVAL' ||
        a.rampStage === 'PAX_BUS_DEPARTURE'
      if (vehicleStage && s.ticks % 15 === 0) {
        const nearbyTraffic = ctx.engines.surface.neighbours(a).some(b => {
          if (a === b || b.z !== 0 || b.gs <= 0.15) return false
          const dx = a.x - b.x
          const dy = a.y - b.y
          const behind = -(dx * Math.sin(b.heading) + dy * Math.cos(b.heading))
          const lat = Math.abs(dx * Math.cos(b.heading) - dy * Math.sin(b.heading))
          const blastHit =
            behind > 0 &&
            behind < (b.beacon ? 55 : 35) + b.length * 0.5 &&
            lat < Math.max(18, b.span * 0.45)
          const tightSweep = range(a, b) < (a.span + b.span) * 0.5 + 6
          return blastHit || tightSweep
        })
        if (nearbyTraffic) {
          a.rampUntil += 0.25
          a.turnaroundEnd += 0.25
        }
      }
      if (s.ticks % 60 === 0 && a.turnaroundJobs?.length) {
        syncTurnaroundDag(a, now, ((s.zulu % 86400) + 86400) % 86400)
        syncTimetableTobt(s, a)
      }
      if (a.parkedArrival && a.rampUntil && now >= a.rampUntil) nextTurn(a)
      else if (a.rampStage === 'GROUND_SERVICING' && !a.serviceAdvisory && a.rampUntil - now < 90) {
        a.serviceAdvisory = true
        ctx.engines.comms.interphone(a, 'Last bags delayed. Stand by for load sheet before boarding.')
      }
      return
    }
    if (a.state !== 'PUSHING_BACK') return
    if (a.rampStage === 'TUG_APPROACH' && now >= a.rampUntil && ctx.engines.gse.tugReady(a.id)) {
      stage(a, 'TUG_CONNECT', big ? 12 : 8)
      a.beacon = true
      a.towMode = big ? 'TLT' : 'TOWBAR'
      a.pinShown = false
      ctx.engines.comms.interphone(a, 'Tug’s on the nose gear. Brakes set, beacon on.')
    } else if (a.rampStage === 'TUG_CONNECT' && now >= a.rampUntil) {
      const edge = ctx.engines.surface.pushEdge(a)!
      ctx.engines.surface.beginRail(a, [edge.id], 'PUSHBACK', 'PUSHING_BACK')
      stage(a, 'PUSHING_BACK', big ? 40 : 25)
      if (a.acdm) a.acdm.aobt = Math.round(now)
      syncTimetableOffBlock(s, a)
      ctx.engines.comms.interphone(
        a,
        a.towMode === 'TLT' ? 'TLT cradle locked, bypass pin in — commencing pushback.' : 'Towbar & bypass pin in — commencing pushback.'
      )
    } else if (a.rampStage === 'TUG_DISCONNECT' && now >= a.rampUntil) {
      a.pinShown = true
      ctx.bus.queueFact('BYPASS_PIN_CLEARED', { aircraftId: a.id, standId: a.stand })
      ctx.engines.gse.releaseTug(a.id)
      stage(a, 'ENGINE_START', big ? 25 : 15)
      ctx.engines.comms.interphone(a, 'Tug and pin clear on the left — good to start two and one.')
    } else if (a.rampStage === 'ENGINE_START' && now >= a.rampUntil) {
      ctx.engines.comms.interphone(a, 'Engines stable, brakes set.')
      stage(a, null)
      a.stand = ''
      a.pinShown = false
      ctx.engines.session.setPhase(a, 'READY_TO_TAXI')
      ctx.engines.comms.log(a.callsign, a.callsign + ', ready to taxi.')
    }
  }

  function setupStand(a: Flight, r: Runway) {
    const available = ctx.surface.stands.filter(n => spanLimit(n) >= a.span && standFree(n.id, a))
    if (!available.length) return false
    // Prefer airport terminal/pier affinity, then tightest span fit.
    const isBig = heavy(a.wake)
    const rankStand = ctx.airport.traffic.standAffinityRank
    const bestAffinity = Math.min(...available.map(n => rankStand(n.id, a.livery, isBig)))
    const preferred = available.filter(n => rankStand(n.id, a.livery, isBig) === bestAffinity)
    const tight = Math.min(...preferred.map(spanLimit))
    const best = preferred.filter(n => spanLimit(n) === tight),
      n = best[(a.seq * 5) % best.length]
    a.stand = n.id
    ctx.engines.surface.atNode(a, n)
    ctx.engines.session.setPhase(a, 'PARKED_AT_STAND')
    ctx.engines.departures.assignDeparture(a, r)
    a.beacon = false
    a.sid = ctx.engines.departures.sid(a)
    if (a.seq >= bankReady()) startTurn(a, true)
    else {
      stage(a, 'READY_FOR_PUSHBACK')
      const policy = turnPolicyFor(ctx, a)
      const ig = createInitialIgomState(a, ctx.o.turnaroundRate ?? 1, { policy })
      const cargo = policy.isCargo
      const heli = isHeliType(a.type)
      const ls = computeLoadsheet(a.type, a.wake)
      a.igom = {
        ...ig,
        phase: 'DOOR_CLOSE_ARM',
        isCargo: cargo,
        chocksPlaced: true,
        walkAroundDone: true,
        apuRunning: true,
        aaaBagMatchDone: true,
        loadsheetSigned: true,
        zfwKg: ls.zfwKg,
        towKg: ls.towKg,
        macPct: ls.macPct,
        slidesArmed: !cargo && !heli,
        doorSynoptic: 'GREEN',
        eraClear: true,
      }
      syncTimetableOutboundReady(ctx.s, a)
      ctx.engines.comms.log(a.callsign, 'At stand ' + a.stand + ', ready for pushback.')
    }
    return true
  }

  return { stage, mechanical, nextTurn, bankReady, startTurn, tickRamp, markReleasedStand, standFree, setupStand }
}
