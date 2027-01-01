import type { Action, Aircraft, Phase, ReplayFrame, Result, Runway } from '../types'
import { DEG, FT, G, KT, NM, braking, canAbort, glide, norm, perf, range, thresholdHeight } from '../flight/physics'
import { checkAltitudeFeasibility, checkSpeedFeasibility } from '../flight/envelope'
import { sampleWind } from '../flight/weather-instrument'
import { opsRunwayBlocked, tickAirside } from '../surface/airside'
import { availableExit } from '../surface/exit-availability'
import { serviceBlock } from '../surface/ramp'
import { pushbackFacing } from '../surface/surface-control'
import { clearCommand, emergency, enqueue, newOperations } from '../ops/operations'
import { initTrafficConfig } from '../ops/init-traffic'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { formatAircraftCode } from '../data/aircraft-names'
import { TUTORIAL_STAND_ID, TUTORIAL_START_NM } from '../ops/tutorial'
import { syncTimetableDiverted, tickTimetableForecasts } from '../ops/timetable'
import { createDefaultOrchestratorRegistry } from './orchestrators'
import { createDefaultMeceEngineRegistry } from './mece-domains'
import { updateFlightDeckFlow } from './01-airspace/flight-deck-flow-sub'
import { igomPushbackBlockReason, updateIgomTurnState } from './03-gate-turnaround/turnaround-igom-sub'
import { createInitialDeiceState, deiceTakeoffBlockReason, stepDeicingSubEngine } from './08-airfield-integrity/winter-deicing-sub'
import { hasActiveTcasRa, updateTcasAdvisories } from '../brain/tcas'
import { dequeueArrival, rebuildQueuesFromAircraft, reconcileArrivalQueues } from '../ops/arrival-queue'
import {
  closeFlight,
  createMatchReport,
  ensureReport,
  flightReportId,
  incrementFlightDecision,
  isValidMatchReport,
  recomputeTotals,
  recordDecision,
  recordFlightScore,
  truncateTo,
  upsertFlight,
} from '../report/score-ledger'
import { recordFlowTick } from '../report/flow-sampler'
import {
  DT,
  arrivalGate,
  asWake,
  crossing,
  fail,
  heavy,
  inbound,
  lastWake,
  occupying,
  ok,
  phrase,
  pretty,
  type EngineContext,
  type Flight,
  type SessionEngine,
  type State,
} from './context'

const separation = (a: Flight, b: Flight) => Math.max((a.span + b.span) * 0.5 + 3, (a.length + b.length) * 0.5 + 5)

export function createSessionEngine(ctx: EngineContext): SessionEngine {
  function rand() {
    let x = ctx.s.rng
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    ctx.s.rng = x >>> 0
    return ctx.s.rng / 4294967296
  }

  function choice<T>(all: T[]) {
    return all[Math.floor(rand() * all.length)]
  }

  function record(apply: () => Result) {
    const result = apply()
    if (ctx.rewindable && result.ok) ctx.journal.push({ tick: ctx.s.ticks, apply })
    return result
  }

  function setPhase(a: Flight, phase: Phase) {
    a.state = phase
    a.since = ctx.s.time
  }

  function place(a: Flight, r: Runway, t: number, d = 0) {
    const x = Math.sin(r.heading),
      y = Math.cos(r.heading)
    a.x = r.start.x + t * x + d * y
    a.y = r.start.y + t * y - d * x
    a.travel = t
    a.distance = r.displaced - t
  }

  function fleet(): [string, string] {
    return ctx.airport.traffic.pickFlight(rand, ctx.s.zulu, ctx.s.maintenance)
  }

  function selectRunway(a: Flight) {
    const want = a.kind === 'departure' ? 'DEP' : 'ARR'
    return (
      ctx.s.runways.find(r => r.active === want) ||
      ctx.s.runways.find(r => r.active === 'MIX') ||
      ctx.s.runways.find(r => r.active !== 'CLOSED')!
    )
  }

  function spawn(arr: boolean, initialDistance = 0, forced?: [string, string]) {
    const s = ctx.s
    let [carrier, type] = forced || fleet()
    if (s.maintenance && heavy(perf[type].wake)) {
      type = 'A320'
      carrier = ctx.airport.traffic.defaultNarrowbodyCarrier
    }
    const p = perf[type]
    let callsign: string
    do {
      callsign = carrier + Math.floor(10 + rand() * 2970)
    } while (s.aircraft.some(a => a.callsign === callsign || a.id === callsign))
    const a: Flight = {
      ...newOperations(++s.serial, carrier, ctx.procedures.id !== 'FAA'),
      stand: '',
      nodeId: '',
      authority: null,
      edgeId: '',
      edgeProgress: 0,
      parkingBrake: false,
      clearanceLimitNodeId: '',
      route: [],
      reservedStand: '',
      reservedHold: '',
      routeDestination: '',
      parkedArrival: false,
      returning: false,
      turnUntil: 0,
      id: callsign,
      callsign,
      type,
      wake: p.wake,
      kind: arr ? 'arrival' : 'departure',
      state: 'SPAWNED',
      x: 0,
      y: 0,
      z: 0,
      ias: 0,
      tas: 0,
      gs: 0,
      heading: 0,
      track: 0,
      bank: 0,
      pitch: 0,
      length: p.length,
      span: p.span,
      runway: '',
      distance: 0,
      cleared: false,
      hold: '',
      crossRunway: '',
      exit: '',
      pending: null,
      since: s.time,
      spawned: s.time,
      fuel: (30 + 15 * rand()) * 60,
      priority: false,
      emergency: '',
      history: [],
      v1: p.v1,
      vr: p.vr,
      v2: p.v2,
      assignedHeading: 0,
      speedTarget: 0,
      expedited: false,
      travel: 0,
      offset: 0,
      ready: false,
      nextDelay: s.time + 360,
      warned: false,
      late: false,
      entered: 0,
      rolled: 0,
      rotate: 0,
      attempts: 0,
      seq: arr ? ++s.arrivals : s.departures++,
      rejoin: 0,
      offsetTime: 0,
      moveAt: 0,
      trackTarget: 0,
      exitAlong: 0,
      plannedExit: false,
      clearedAfter: false,
      minFuel: false,
      speedOverride: 0,
      waitUntil: 0,
    }
    if (s.issuedIds.has(callsign)) a.id = callsign + '-' + s.serial
    const r = selectRunway(a)
    if (arr) {
      if (ctx.o.emergencies && rand() < 0.035) {
        a.priority = true
        a.emergency = 'Hydraulic fault'
      }
      if (s.pendingMargin) {
        a.approachMargin = 5
        s.pendingMargin = false
      }
      if (!ctx.fixture && !isHeliType(a.type) && !initialDistance) {
        ctx.engines.arrivals.setupArrivalFix(a)
      } else if (!ctx.fixture && !isHeliType(a.type) && initialDistance === arrivalGate) {
        ctx.engines.arrivals.setupArrivalFix(a)
      } else {
        ctx.engines.arrivals.setupFinal(a, r, initialDistance || arrivalGate)
      }
      if (ctx.o.tutorial && !a.stand && ctx.engines.airportOps.standFree(TUTORIAL_STAND_ID, a)) {
        a.stand = TUTORIAL_STAND_ID
      }
      ctx.engines.gse.preAssignStand(a)
    } else {
      if (s.ticks !== 0 || (!ctx.fixture && (ctx.o.emptyStart || !initTrafficConfig.enabled))) {
        throw Error('Airframes must enter through Approach after t=0')
      }
      if (!ctx.engines.airportOps.setupStand(a, r)) return a
    }
    s.issuedIds.add(callsign)
    s.aircraft.push(a)
    upsertFlight(ensureReport(s.stats), {
      flightId: flightReportId(a),
      callsign: a.callsign,
      type: a.type,
      wake: a.wake,
      kind: a.kind,
      spawnedAt: s.time,
      status: 'active',
    })
    if (arr) {
      ctx.engines.comms.log(
        a.callsign,
        (a.emergency ? 'Pan-Pan, Pan-Pan, hydraulic fault — ' : '') +
          (isHeliType(a.type)
            ? `${ctx.airport.meta.towerCallsign}, inbound VFR direct helipad ${a.stand || 'HLI00'}, north corridor, 1,100 feet.`
            : !a.runway
              ? `${ctx.airport.meta.shortName} Approach, inbound ${a.arrivalFix || 'field'}, ${Math.round(a.z / FT).toLocaleString()} feet, with Information ${s.weather.atis}, awaiting runway assignment.`
              : `${ctx.airport.meta.towerCallsign}, established ILS runway ` +
                pretty(r.id) +
                (ctx.fixture ? '' : ', with Information ' + s.weather.atis) +
                '.'),
        a.emergency ? 'warning' : 'info'
      )
    }
    return a
  }

  function schedule(arr: boolean) {
    const s = ctx.s
    const tide = (s.time / 600) % 3
    const band = arr ? (tide < 1 ? 1.08 : tide < 2 ? 1.17 : 0.86) : tide < 1 ? 0.85 : tide < 2 ? 1.17 : 1.05
    const scale = ctx.o.traffic * (ctx.o.mode === 'endless' ? Math.min(2, 1 + s.time / 2700) : 1)
    const mean = ((ctx.procedures.id !== 'FAA' ? (arr ? 140 : 107) : s.weather.vmc ? (arr ? 76 : 68) : 98) * band) / Math.max(0.01, scale)
    const requested = mean * (0.68 - 0.32 * Math.log(Math.max(0.001, 1 - rand())))
    if (ctx.peak && arr && ctx.procedures.id === 'FAA' && s.weather.vmc) return s.time + Math.min(requested, 48)
    return s.time + (ctx.procedures.id !== 'FAA' && arr && scale >= 0.9 ? Math.min(115 / scale, requested) : requested)
  }

  function trafficTarget(a: Flight, arg?: string): Flight | undefined {
    const want = String(arg ?? '').trim().toUpperCase()
    const pool = ctx.s.aircraft.filter(b => b !== a && b.state !== 'HANDED_OFF' && b.z > 20 * FT)
    if (want) return pool.find(b => b.id.toUpperCase() === want || b.callsign.toUpperCase() === want)
    return pool.sort((x, y) => range(a, x) - range(a, y) || (x.id < y.id ? -1 : 1))[0]
  }

  function trafficInfo(a: Flight, b: Flight) {
    const s = ctx.s
    const dM = range(a, b)
    const bearing = Math.atan2(b.x - a.x, b.y - a.y)
    const relDeg = ((((bearing - a.heading) / DEG) % 360) + 540) % 360 - 180
    const clock = (((Math.round((((bearing - a.heading) / DEG) % 360 + 360) % 360 / 30) % 12) + 12) % 12) || 12
    const altDiffFt = Math.round((b.z - a.z) / FT / 100) * 100
    const altText = altDiffFt === 0 ? 'same altitude' : `${Math.abs(altDiffFt).toLocaleString()} feet ${altDiffFt > 0 ? 'above' : 'below'}`
    const distNm = Math.max(0.1, dM / NM)
    const maxVisM = s.weather.lvp ? 0 : Math.min(s.weather.visibility, ctx.o.night ? 8 * NM : 12 * NM)
    const inSight = s.weather.vmc && !s.weather.lvp && dM <= maxVisM && Math.abs(relDeg) <= 135
    return { clock, distNm, altText, inSight }
  }

  function actions(id: string): Action[] {
    const s = ctx.s
    const a = s.aircraft.find(x => x.id === id)
    if (!a || s.ended) return []
    if (a.pending) {
      if (a.radioStage === 'READBACK_CHECK') return ['correct', 'sayagain', ...(inbound(a) ? ['goaround' as const] : [])]
      if (emergency(a.pending)) return []
      if (inbound(a)) return ['goaround']
      if (a.state === 'TAXI_IN' || a.state === 'TAXI_OUT') return ['hold']
      if (a.state === 'TAKEOFF_ROLL' || (a.state === 'LINE_UP' && a.cleared)) return ['abort']
      return []
    }
    if (inbound(a)) {
      const list: Action[] = []
      if (ctx.engines.weather.runwayChoices(a.id).length > 0) list.push('assign')
      if (!a.cleared && a.runway) {
        const ir = ctx.engines.weather.runIfAssigned(a.runway)
        list.push('land')
        if (ir && ctx.engines.safety.landAfter(a, ir)) list.push('landafter')
        if (ir && ctx.engines.safety.lahsoPoint(a, ir)) list.push('lahso')
      }
      if (a.runway && !a.visualTraffic && ctx.engines.safety.visualTarget(a)) list.push('visual')
      if (a.z > 20 * FT && trafficTarget(a)) list.push('traffic')
      list.push('goaround')
      if (a.state !== 'FLARE') {
        list.push('speed', 'altitude')
      }
      if (a.distance > 4 * NM && !a.holdingAtFix) {
        list.push('minimum')
        if (a.distance > 6 * NM) list.push('extend')
      }
      return list
    }
    if (a.groundContactDue && a.state === 'HOLD_AFTER_VACATE') return ['handoff']
    if (a.towerContactDue && a.state === 'HOLD_SHORT' && !crossing(a)) return ['handoff']
    if (a.recoveryTow?.mode === 'ATC_REVERSE') {
      return a.recoveryTow.status === 'DISCONNECTING' ? [] : ['hold']
    }
    const revEligible =
      !isHeliType(a.type) &&
      ['TAXI_OUT', 'TAXI_IN', 'HOLD_POSITION', 'HOLD_SHORT', 'HOLD_AFTER_VACATE', 'READY_TO_TAXI'].includes(a.state) &&
      !crossing(a)
    const release =
      a.flow?.required &&
      a.kind === 'departure' &&
      ((a.state === 'HOLD_SHORT' && !a.crossRunway) || (a.state === 'LINE_UP' && !a.cleared)) &&
      ((a.flow.releaseUntil ?? 0) <= s.time || s.time > a.flow.slot + 300)
        ? ['release' as const]
        : []
    switch (a.state) {
      case 'PARKED_AT_STAND':
        return a.rampStage === 'READY_FOR_PUSHBACK' ? ['pushback'] : []
      case 'PUSHING_BACK':
      case 'CROSSING_RWY':
        return []
      case 'READY_TO_TAXI':
      case 'HOLD_AFTER_VACATE':
      case 'HOLD_POSITION':
        return ['taxi', ...(revEligible ? ['reverse' as const] : [])]
      case 'TAXI_IN':
      case 'TAXI_OUT':
        return ['hold', ...(revEligible ? ['reverse' as const] : [])]
      case 'HOLD_SHORT':
        if (crossing(a)) return ctx.engines.safety.conditionalTarget(a, 'cross') && !a.conditional ? ['cross', 'conditionalCross'] : ['cross']
        if (!ctx.engines.safety.queueHead(a)) return ['taxi', ...(revEligible ? ['reverse' as const] : [])]
        return [
          ...release,
          'lineup',
          'takeoff',
          'immediate',
          ...(revEligible ? ['reverse' as const] : []),
          ...(ctx.procedures.allowIntersectionDep && !s.maintenance && a.offset <= 165 && ctx.engines.weather.run(a.runway).holds.some(h => h.offset >= 170)
            ? ['intersection' as const]
            : []),
          ...(ctx.engines.safety.conditionalTarget(a, 'lineup') && !a.conditional ? ['conditionalLineup' as const] : []),
        ]
      case 'LINE_UP':
        return a.cleared
          ? ['abort']
          : [...release, 'takeoff', 'immediate', ...(s.changeRequired || deiceTakeoffBlockReason(s.deice, a, s.time, ctx.surface.nodes.has('DEICE_PAD')) ? ['abort' as const] : [])]
      case 'TAKEOFF_ROLL':
        return ['abort']
      case 'CLIMB_OUT': {
        const traffic = trafficTarget(a) ? (['traffic'] as const) : ([] as const)
        return a.z >= 1000 * FT ? ['handoff', 'heading', 'speed', 'altitude', ...traffic] : ['heading', 'speed', 'altitude', ...traffic]
      }
      case 'GO_AROUND':
        return ['heading', 'speed', 'altitude', ...(trafficTarget(a) ? (['traffic'] as const) : [])]
      case 'ROLLOUT':
        return [...(s.time - a.rolled < 2.8 ? ['goaround' as const] : []), ...(a.expedited ? [] : ['expedite' as const])]
      default:
        return []
    }
  }

  function veto(a: Flight, act: Action, arg?: number | string): string {
    const s = ctx.s
    if (act === 'assign') return ctx.engines.surface.assignment(a, String(arg ?? '')).reason
    if (act === 'reverse') return ctx.engines.surface.reverseVeto(a, arg !== undefined && arg !== '' ? Number(arg) : undefined)
    if (act === 'speed') return checkSpeedFeasibility(a, Number(arg ?? (Math.round(a.ias / KT) || 160)))
    if (act === 'altitude') return checkAltitudeFeasibility(a, Number(arg ?? 3000))
    if (act === 'pushback') {
      const igomStrict = ctx.o.igomStrict ?? ctx.o.difficulty !== 'practice'
      const igomBlocked = igomPushbackBlockReason(a, s.time, igomStrict)
      if (igomBlocked) return igomBlocked
      const blocked = serviceBlock(a)
      if (blocked) return blocked
      const e = ctx.engines.surface.pushEdge(a)
      if (!e) return 'Unable, no pushback arc for this stand.'
      const end = ctx.surface.nodes.get(e.target)!
      const otherPush = s.aircraft.some(b => {
        if (b === a || b.z !== 0 || (b.pending !== 'pushback' && b.state !== 'PUSHING_BACK')) return false
        const peer = ctx.engines.surface.pushEdge(b)
        const theirEnd = peer
          ? ctx.surface.nodes.get(peer.target)
          : ctx.surface.nodes.get(b.clearanceLimitNodeId || b.nodeId)
        if (!theirEnd) return false
        const ownNode = ctx.surface.nodes.get(a.stand)
        const peerNode = ctx.surface.nodes.get(b.stand)
        const isSuperOrMars =
          a.wake === 'J' || b.wake === 'J' || a.span > 65 || b.span > 65 || !!ownNode?.marsGroup || !!peerNode?.marsGroup
        const lockRadius = isSuperOrMars ? 150 : Math.min(150, separation(a, b) + 15)
        return range(end, theirEnd) < lockRadius
      })
      if (otherPush) return 'Hold position. Adjacent pushback still owns the release.'
      const sweep = ctx.surface.releaseClearance.get(end.id)
      if (sweep && s.aircraft.some(b => b !== a && b.z === 0 && (b.pendingRoute?.edges ?? b.route).some(id => (sweep.get(id) ?? Infinity) < separation(a, b)))) {
        return 'Hold position, traffic passing the pushback point.'
      }
      if (s.aircraft.some(b => b !== a && b.z === 0 && (b.clearanceLimitNodeId === e.target || range(b, end) < separation(a, b)))) {
        return 'Hold position, taxilane occupied.'
      }
      return ''
    }
    if (act === 'taxi' || act === 'hold' || act === 'intersection' || act === 'handoff' || act === 'release') return ''
    if (act === 'goaround') return a.state === 'ROLLOUT' && s.time - a.rolled >= 2.8 ? 'Unable, reverse deployed.' : ''
    if (act === 'minimum' || act === 'extend' || act === 'heading') return ''
    if (act === 'conditionalLineup' || act === 'conditionalCross') {
      return ctx.engines.safety.conditionalTarget(a, act === 'conditionalCross' ? 'cross' : 'lineup') ? '' : 'Conditional clearance unavailable.'
    }
    if (act === 'visual') return ctx.engines.safety.visualTarget(a) ? '' : 'Unable, traffic not in sight.'
    if (act === 'traffic') return trafficTarget(a, arg !== undefined ? String(arg) : undefined) ? '' : 'No airborne traffic to report.'
    if (act === 'cross' && !ctx.engines.surface.crossingEdge(a)) return 'Not at a connected runway crossing.'
    if (['land', 'landafter', 'lahso', 'visual'].includes(act) && !a.runway) return 'Assign a runway first.'
    const r = ctx.engines.weather.runIfAssigned(act === 'cross' ? a.crossRunway : a.runway)
    if (!r) return 'Runway unavailable.'
    if (['lineup', 'takeoff', 'immediate', 'cross', 'land', 'landafter', 'lahso'].includes(act) && (r.active === 'CLOSED' || opsRunwayBlocked(s.airside, r))) {
      return 'Runway closed or occupied by airside services.'
    }
    const take = act === 'takeoff' || act === 'immediate',
      launch = take || act === 'lineup',
      land = act === 'land' || act === 'landafter' || act === 'lahso'
    if ((act === 'lineup' || act === 'takeoff' || act === 'immediate' || act === 'cross') && ctx.engines.surface.protectedIls(r, a)) {
      return 'Hold outside the ILS critical area. Instrument traffic on final.'
    }
    const busy = ctx.engines.safety.blocking(r, a, act !== 'lineup')
    if (act === 'expedite' && arg && !ctx.engines.surface.canUseExit(a, r, String(arg))) return 'Unable, selected exit cannot be reached safely.'
    if (act === 'expedite' && !arg && !availableExit(a, r, s.aircraft, s.runways, ctx.surface, braking(s.weather.surface, true), a.travel, a.lahsoLimit, true)) {
      return 'Unable, rapid exit not available. Rolling to the next safe exit.'
    }
    if (act === 'lahso' && (!ctx.engines.safety.lahsoPoint(a, r) || busy)) return 'Unable game LAHSO: no suitable clear stopping distance.'
    if (act === 'abort' && !canAbort(a.ias, a.v1)) return 'Unable, past V1.'
    if (act === 'landafter' && !ctx.engines.safety.landAfter(a, r)) return 'Land after is unavailable.'
    if (land || launch) {
      const maxTailwind = s.weather.surface === 'DRY' ? 15 : 10
      if (r.headwind < -maxTailwind) return 'Unable, tailwind exceeds ' + maxTailwind + ' kt.'
      if (Math.abs(r.crosswind) > perf[a.type].limit) return 'Unable, crosswind limit exceeded.'
      if (s.weather.shear > 0 && launch) return 'Wind shear alert. Hold position.'
    }
    if (land && busy && (a.distance <= NM || (busy.state === 'LINE_UP' && !busy.cleared))) return 'Runway occupied. Continue approach.'
    if (launch) {
      if (s.changeRequired && a.state === 'HOLD_SHORT') return 'Hold for runway change.'
      if (busy) return 'Runway occupied by ' + busy.callsign + '.'
      if (ctx.procedures.id === 'FAA' && s.aircraft.some(b => (b.state === 'CROSSING_RWY' || b.pending === 'cross' || crossing(b)) && ctx.engines.safety.nearCrossing(b, r))) {
        return 'Crossing traffic in the intersection.'
      }
      if (ctx.peak) {
        const edge = a.state === 'HOLD_SHORT' ? ctx.engines.surface.entryEdge(a) : ctx.surface.edges.get(a.edgeId)
        const rail = a.ready ? 0 : Math.max(0, (edge?.length ?? 0) - (a.state === 'HOLD_SHORT' ? 0 : a.edgeProgress))
        const entry = rail / (Math.min(10, edge?.speedKt || 10) * KT) + (a.state === 'HOLD_SHORT' ? 7 : 0)
        const spool = a.ready || (act === 'takeoff' && a.state === 'HOLD_SHORT') ? 6 : 0
        const p = perf[a.type],
          roll = ((2 * p.required * 0.76) / p.vr) * (1 - (r.headwind * KT) / p.vr) + 5
        if (
          s.aircraft.some(
            b =>
              inbound(b) &&
              !isHeliType(b.type) &&
              (ctx.engines.safety.physical(r, b.runway) || ctx.engines.safety.intersect(r, b)) &&
              b.distance / Math.max(35, b.gs) < entry + spool + roll + (ctx.engines.safety.physical(r, b.runway) ? 18 : 12)
          )
        ) {
          return 'Insufficient time to enter and vacate before arriving traffic.'
        }
      }
      const remaining = lastWake(s, r, a)
      if (
        remaining > 0 &&
        (take ||
          (ctx.procedures.id === 'FAA' &&
            s.wakes.some(
              e => ctx.engines.safety.physical(r, e.runway) && s.time - e.time < 120 && ((e.wake === 'J' && !heavy(asWake(a))) || (e.wake === 'H' && asWake(a) === 'L'))
            )))
      ) {
        return 'Wake turbulence. Wait ' + Math.ceil(remaining) + ' s.'
      }
      if (take && !ctx.engines.departures.validTakeoffDistance(a, r)) return 'Unable, runway too short.'
      if (take) {
        const flow = ctx.engines.departures.departureFlow(a)
        if (flow) return flow
      }
      if (s.aircraft.some(b => b !== a && inbound(b) && !isHeliType(b.type) && ctx.engines.safety.physical(r, b.runway) && b.distance < (a.state === 'LINE_UP' ? 1.45 : act === 'lineup' ? 3.15 : 2.35) * NM)) {
        return 'Traffic on short final. Hold position.'
      }
      const hotBlocked = deiceTakeoffBlockReason(s.deice, a, s.time, ctx.surface.nodes.has('DEICE_PAD'))
      if (hotBlocked) return hotBlocked
      if (take) {
        const p = perf[a.type]
        const lineup = a.state === 'LINE_UP' ? Math.max(0, a.offsetTime - s.time + a.since) : (act === 'immediate' ? 15 : 20) + (a.lvpHold ? 18 : 0)
        const roll = ((2 * p.required * 0.76) / p.vr) * (1 - (r.headwind * KT) / p.vr) + 5
        if (s.aircraft.some(b => inbound(b) && !isHeliType(b.type) && ctx.engines.safety.physical(r, b.runway) && b.distance / b.gs < lineup + roll + 15)) {
          return 'Insufficient time before arriving traffic.'
        }
      }
      if (
        ctx.procedures.id === 'FAA' &&
        s.aircraft.some(
          b =>
            b !== a &&
            ctx.engines.safety.intersect(r, b) &&
            ((inbound(b) && !isHeliType(b.type) && b.distance <= Math.max(1.5, ((a.state === 'LINE_UP' ? 40 : 60) * b.gs) / NM) * NM) ||
              (b.state === 'ROLLOUT' && b.travel < 1650) ||
              (take && ctx.engines.safety.reservedForDeparture(b, r)))
        )
      ) {
        return 'Intersecting runway traffic. Hold position.'
      }
    }
    if (act === 'cross') {
      const beyond = ctx.surface.nodes.get(ctx.engines.surface.crossingEdge(a)!.target)!
      if (s.aircraft.some(b => b !== a && b.z === 0 && range(b, beyond) < separation(a, b))) return 'Hold short. Traffic beyond the crossing.'
      if (
        ctx.procedures.id === 'FAA' &&
        s.aircraft.some(b => {
          if (b === a || !(occupying(b) || b.pending === 'lineup' || b.pending === 'takeoff' || b.pending === 'immediate')) return false
          const br = ctx.engines.weather.runIfAssigned(b.runway)
          return !!br && ctx.engines.safety.nearCrossing(a, br)
        })
      ) {
        return 'Conflicting departure runway. Hold short.'
      }
      if (busy) return 'Runway occupied by ' + busy.callsign + '.'
      if (s.aircraft.some(b => inbound(b) && !isHeliType(b.type) && ctx.engines.safety.physical(r, b.runway) && b.distance < 1.5 * NM)) {
        return 'Traffic on final. Hold short of ' + r.id + '.'
      }
    }
    return ''
  }

  function cancel(id: string): Result {
    const s = ctx.s
    const a = s.aircraft.find(x => x.id === id)
    if (a?.conditional && !a.pending && !s.ended) {
      a.conditional = undefined
      ctx.engines.comms.log(a.callsign, 'Conditional clearance cancelled. Holding position.')
      return ok('Conditional clearance cancelled.')
    }
    if (s.ended || !a?.pending || !['QUEUED', 'ATC_TX', 'READBACK_CHECK'].includes(a.radioStage ?? '')) return fail('Cancellation window closed.')
    const transmitting = a.radioStage === 'ATC_TX'
    const old = a.pending
    a.conditional = undefined
    clearCommand(a)
    a.pendingRoute = undefined
    a.argument = undefined
    a.reservedStand = ''
    a.reservedHold = ''
    ctx.engines.comms.emit({
      time: s.time,
      aircraftId: id,
      channel: 'TWR',
      from: 'SYSTEM',
      level: 'info',
      text: a.callsign + ' · ' + old + ' ' + (transmitting ? 'transmission cancelled.' : 'removed from queue.'),
    })
    return ok('Cancelled.')
  }

  function conditionalEnqueue(a: Flight, act: Action, c: NonNullable<Aircraft['conditional']>): Result {
    const lead = ctx.s.aircraft.find(b => b.id === c.lead)!
    const msg = 'behind landing ' + formatAircraftCode(lead.type) + ' ' + lead.callsign + ', ' + phrase[act] + ' runway ' + pretty(c.runway) + ', behind'
    enqueue(ctx.s, a, act, msg)
    return ok(msg)
  }

  function command(id: string, act: Action, arg?: string | number): Result {
    const flight = ctx.s.aircraft.find(x => x.id === id)
    const res = commandInner(id, act, arg)
    const report = ensureReport(ctx.s.stats)
    recordDecision(report, {
      at: ctx.s.ticks,
      simTime: ctx.s.time,
      callsign: flight?.callsign ?? id,
      flightId: flight ? flightReportId(flight) : id,
      action: act,
      ...(arg !== undefined ? { argument: arg } : {}),
      outcome: res.ok ? 'accepted' : 'rejected',
      ...(res.message ? { resultMessage: res.message } : {}),
    })
    if (flight) incrementFlightDecision(report, flight)
    return res
  }

  function commandInner(id: string, act: Action, arg?: string | number): Result {
    const s = ctx.s
    const a = s.aircraft.find(x => x.id === id)
    if (!a || s.ended) return fail('Flight no longer on frequency.')
    const blocker = act === 'pushback' && a.state === 'PARKED_AT_STAND' ? serviceBlock(a) : ''
    if (blocker) {
      ctx.engines.comms.log(a.callsign, blocker, 'warning')
      return fail(blocker)
    }
    if (act === 'correct' || act === 'sayagain') {
      if (a.radioStage !== 'READBACK_CHECK' || !a.pending) return fail('No readback requires verification.')
      a.radioStage = 'QUEUED'
      a.radioSince = s.time
      a.radioUntil = 0
      a.readbackError = undefined
      a.readbackRetry = true
      a.readback = (act === 'correct' ? 'Negative, I say again: ' : 'Say again. ') + a.readback
      return ok('Readback requested again.')
    }
    if (act === 'taxi' && (a.state === 'TAXI_OUT' || a.state === 'HOLD_SHORT') && /^\d{2}[LRC]?(?:\s+VIA\s+.*)?$/i.test(String(arg ?? '').trim())) {
      act = 'assign'
    }
    if (a.pending) {
      if (!emergency(act) || a.pending === act) return fail('Readback pending.')
      const old = a.pending
      a.pending = null
      if (!actions(a.id).includes(act) || veto(a, act)) {
        a.pending = old
        return fail('Readback pending.')
      }
      clearCommand(a)
      a.pendingRoute = undefined
      a.reservedHold = ''
      a.reservedStand = ''
    }
    if (act === 'cross' && arg && String(arg).padStart(3, '0').toUpperCase() !== a.crossRunway) {
      return fail('Crossing clearance must match runway ' + a.crossRunway + '.')
    }
    if (['land', 'landafter', 'lahso', 'visual'].includes(act) && !a.runway) {
      return fail('Assign a runway first.')
    }
    if (act === 'assign' ? ctx.engines.weather.runwayChoices(a.id).length === 0 : !actions(id).includes(act)) {
      return fail(act === 'goaround' && a.state === 'ROLLOUT' ? 'Unable, reverse deployed.' : 'Not available in ' + a.state.replaceAll('_', ' ').toLowerCase() + '.')
    }
    const reason = veto(a, act, arg)
    if (
      reason &&
      /Unable, (tailwind|crosswind|runway too short|rapid exit|selected exit|inside 4 DME|below 400|cleared to land on glideslope|maintaining initial climb|aircraft not airborne|specify a valid|\d+ kt|\d+ ft)|^Insufficient time|^Traffic on (short final|final\.)/.test(reason)
    ) {
      a.pilotUnable = reason.replace(/^Unable, /i, '')
      const reqText =
        act === 'speed'
          ? 'maintain ' + Math.round(Number(arg) || 160) + ' knots'
          : act === 'altitude'
            ? (Number(arg) >= a.z / FT ? 'climb and maintain ' : 'descend and maintain ') + Math.round(Number(arg) || 3000) + ' feet'
            : phrase[act] + ', runway ' + pretty(act === 'cross' ? a.crossRunway : a.runway)
      enqueue(s, a, act, reqText)
      return ok('Await pilot response.')
    }
    if (reason) {
      const prev = s.radio.at(-1)
      if (!prev || prev.text !== reason || s.time - prev.time > 8) ctx.engines.comms.log(a.callsign, reason, 'warning')
      return fail(reason)
    }
    if (act === 'conditionalCross' || act === 'conditionalLineup') {
      const c = ctx.engines.safety.conditionalTarget(a, act === 'conditionalCross' ? 'cross' : 'lineup')!
      if (arg && arg !== c.callsign && arg !== c.lead) return fail('Conditional traffic must be ' + c.callsign + '.')
      a.conditional = c
      return conditionalEnqueue(a, act, c)
    }
    if (a.conditional) a.conditional = undefined
    if (act === 'visual') {
      const lead = ctx.engines.safety.visualTarget(a)!
      if (arg && arg !== lead.id && arg !== lead.callsign) return fail('Paired visual traffic must be ' + lead.callsign + '.')
      a.argument = lead.id
      enqueue(s, a, act, 'traffic ' + lead.callsign + ' in sight? Maintain visual separation behind ' + lead.callsign)
      return ok('Requesting traffic in sight.')
    }
    if (act === 'traffic') {
      const peer = trafficTarget(a, arg !== undefined ? String(arg) : undefined)
      if (!peer) return fail('No airborne traffic to report.')
      const info = trafficInfo(a, peer)
      a.argument = peer.id
      const text = `traffic ${info.clock} o'clock, ${info.distNm.toFixed(1)} miles, ${formatAircraftCode(peer.type)}, ${info.altText}, report traffic in sight`
      enqueue(s, a, act, text)
      return ok(text)
    }
    if (act === 'pushback') {
      const arc = ctx.engines.surface.pushEdge(a)!,
        face = pushbackFacing(ctx.surface.sample(arc, arc.length).heading + Math.PI)
      const direction = String(arg ?? '').trim().replace(/^FACE +/i, '').replace(/ /g, '-')
      if (direction && direction.toUpperCase() !== face.toUpperCase() && direction.toUpperCase() !== face.split('-').map(x => x[0]).join('')) {
        return fail('Unable that direction. This stand releases facing ' + face + '.')
      }
      const lane = ctx.surface.outgoing.get(arc.target)?.find(e => e.kind === 'TAXILANE' || e.kind === 'TAXIWAY')
      const text = 'pushback approved, face ' + face + (lane ? ' onto ' + lane.name : ' at ' + arc.target)
      enqueue(s, a, act, text)
      return ok(text)
    }
    if (act === 'expedite' && arg && !ctx.engines.surface.canUseExit(a, ctx.engines.weather.run(a.runway), String(arg))) {
      return fail('Unable selected exit. No compatible safe turnoff.')
    }
    if (act === 'taxi' || act === 'intersection') {
      const wanted = act === 'intersection' ? String(arg || ctx.engines.weather.run(a.runway).holds.find(h => h.offset >= 170)?.id || '') : String(arg ?? '')
      if (act === 'intersection') {
        const r = ctx.engines.weather.run(a.runway),
          hold = r.holds.find(h => h.id === wanted.toUpperCase() && h.offset >= 170)
        if (hold && (heavy(a.wake) || !ctx.engines.departures.validTakeoffDistance(a, r, hold.offset))) {
          a.pilotUnable = 'intersection departure, require full length.'
          enqueue(s, a, act, 'use intersection ' + hold.id + ' runway ' + pretty(r.id))
          return ok('Await pilot response.')
        }
      }
      const p = ctx.engines.surface.plan(a, wanted)
      if (!p) {
        const runway = wanted.trim().split(/\s+/)[0].toUpperCase()
        if (a.kind === 'departure' && ctx.engines.weather.runwayChoices(a.id).includes(runway)) {
          const rReason = ctx.engines.surface.assignment(a, wanted).reason
          if (rReason) {
            ctx.engines.comms.log(a.callsign, rReason, 'warning')
            return fail(rReason)
          }
        }
        return fail('No clear, compatible taxi route to that destination. Check stand, hold or VIA.')
      }
      a.pendingRoute = p
      if ((a.kind === 'arrival' || a.returning) && !p.progressive) a.reservedStand = p.nodeId
      else a.reservedHold = p.nodeId
    }
    const detail =
      act === 'expedite' && arg
        ? 'vacate via ' + arg
        : act === 'extend'
          ? 'make one 360 ' + (arg === 'left' ? 'left' : 'right')
          : act === 'heading'
            ? 'turn heading ' + (Number(arg) || a.assignedHeading || Math.round(norm(a.heading / DEG - s.variation + 30)))
            : act === 'speed'
              ? 'maintain ' + Math.round(Number(arg) || 160) + ' knots' + (inbound(a) ? ' until 4 DME' : '')
              : act === 'altitude'
                ? (Number(arg) >= a.z / FT ? 'climb and maintain ' : 'descend and maintain ') + Math.round(Number(arg) || 3000) + ' feet'
                : phrase[act]
    const rw = 'runway ' + pretty(act === 'cross' ? a.crossRunway : a.runway)
    const wind = act === 'land' || act === 'landafter' ? ', wind ' + s.weather.windDir + (ctx.procedures.metricWordWind ? ' degrees ' : ' at ') + s.weather.windSpeed + (ctx.procedures.metricWordWind ? ' knots' : '') : ''
    const rwyAct = ['lineup', 'takeoff', 'immediate', 'land', 'landafter', 'lahso'].includes(act)
    const p = a.pendingRoute
    const destination = p
      ? p.progressive
        ? 'holding point ' + p.nodeId
        : a.kind === 'departure' && !a.returning
          ? 'runway ' + p.runway + ' at ' + p.destination
          : p.destination
      : ''
    const msg =
      act === 'release'
        ? 'Departure, request release for ' + a.callsign
        : act === 'assign'
          ? ctx.engines.surface.assignment(a, String(arg ?? '')).phrase
          : p
            ? 'taxi to ' +
              destination +
              (p.via.length ? ' via ' + p.via.join(', ') : '') +
              (p.progressive
                ? ' · hold position'
                : p.nodeId !== p.limit
                  ? ', hold short runway ' + ctx.surface.nodes.get(p.limit)?.runway
                  : a.kind === 'departure' && !a.returning
                    ? ', hold short runway ' + p.runway
                    : '')
            : act === 'cross'
              ? 'cross ' + rw
              : rwyAct
                ? (ctx.procedures.rwyBeforeAction ? rw + ', ' + detail : detail + ', ' + rw) + wind
                : act === 'handoff' && a.state === 'CLIMB_OUT'
                  ? 'contact departure'
                  : detail
    a.argument = arg
    enqueue(s, a, act, act === 'lahso' ? msg + ', hold short of the intersection (game procedure)' : msg)
    return ok(msg)
  }

  function execute(a: Flight) {
    const s = ctx.s
    const act = a.pending!,
      arg = a.argument,
      p = a.pendingRoute
    a.pending = null
    a.pendingRoute = undefined
    a.reservedStand = ''
    a.reservedHold = ''
    const r = ctx.engines.weather.runIfAssigned(a.runway)
    if (act === 'conditionalLineup' || act === 'conditionalCross') {
      if (a.conditional) a.conditional.ready = true
      return
    }
    if (act === 'visual') {
      const b = ctx.engines.safety.visualTarget(a)
      if (!b || b.id !== arg) {
        ctx.engines.comms.log(a.callsign, 'Unable, traffic not in sight.', 'warning')
        return
      }
      a.visualTraffic = b.id
      ctx.engines.comms.log(a.callsign, 'Traffic ' + b.callsign + ' in sight, maintaining visual separation.', 'success')
      return
    }
    if (act === 'traffic') {
      const b = trafficTarget(a, arg !== undefined ? String(arg) : undefined)
      if (!b) {
        ctx.engines.comms.log(a.callsign, 'Negative contact, traffic no longer airborne.', 'warning')
        return
      }
      const info = trafficInfo(a, b)
      if (!info.inSight) {
        ctx.engines.comms.log(a.callsign, `Negative contact, looking for ${b.callsign}.`, 'warning')
        return
      }
      if (ctx.engines.safety.visualPair(a, b)) a.visualTraffic = b.id
      ctx.engines.comms.log(
        a.callsign,
        `Traffic in sight, ${b.callsign} (${formatAircraftCode(b.type)}), ${info.clock} o'clock, ${info.distNm.toFixed(1)} miles.`,
        'success'
      )
      return
    }
    if (act === 'assign' ? ctx.engines.weather.runwayChoices(a.id).length === 0 : !actions(a.id).includes(act)) {
      ctx.engines.comms.log(a.callsign, 'Unable, situation changed.', 'warning')
      return
    }
    const reason = veto(a, act, arg)
    if (reason) {
      ctx.engines.comms.log(a.callsign, reason, 'warning')
      return
    }
    switch (act) {
      case 'assign':
        ctx.engines.surface.assignRunway(a, String(arg))
        return
      case 'release': {
        const plan = a.flow
        if (!plan || !plan.required) return
        if (s.time > plan.slot + 300) plan.slot = s.time + 240
        if (s.time < plan.slot - 300) {
          ctx.engines.comms.log(a.callsign, 'Departure release not yet available; continue holding for EDCT.', 'warning')
          return
        }
        plan.releaseUntil = s.time + 150
        ctx.engines.comms.log('SYSTEM', 'Departure released ' + a.callsign + ' for 150 s. Wait for tower takeoff clearance.', 'success')
        return
      }
      case 'hold':
        if (a.recoveryTow?.mode === 'ATC_REVERSE') {
          ctx.engines.surface.cancelReverseTow(a)
          return
        }
        ctx.engines.airportOps.mechanical(a, '')
        ctx.engines.surface.resetAuthority(a, !!a.taxiTurn)
        a.amendment = undefined
        setPhase(a, 'HOLD_POSITION')
        return
      case 'reverse':
        ctx.engines.surface.requestReverseTow(a, arg !== undefined && arg !== '' ? Number(arg) : undefined)
        return
      case 'pushback': {
        const e = ctx.engines.surface.pushEdge(a)!
        a.authority = 'PUSHBACK'
        a.clearanceLimitNodeId = e.target
        a.parkingBrake = true
        if (a.acdm) {
          if (a.acdm.asrt === undefined) a.acdm.asrt = Math.round(ctx.s.time)
          if (a.acdm.asat === undefined) a.acdm.asat = Math.round(ctx.s.time)
        }
        setPhase(a, 'PUSHING_BACK')
        ctx.engines.airportOps.stage(a, 'TUG_APPROACH', heavy(a.wake) ? 14 : 10)
        const tugDispatched = ctx.engines.gse.dispatchTug(a)
        ctx.engines.comms.interphone(
          a,
          tugDispatched
            ? 'Brakes set. Compatible tug dispatched to nose gear.'
            : 'Brakes set. Holding for next compatible pushback tug.',
        )
        break
      }
      case 'taxi':
      case 'intersection': {
        if (!p || ((a.kind === 'arrival' || a.returning) && !p.progressive && !ctx.engines.airportOps.standFree(p.nodeId, a))) {
          ctx.engines.comms.log(a.callsign, 'Unable, taxi destination unavailable.', 'warning')
          return
        }
        ctx.engines.surface.issueTaxi(a, p)
        a.parkingBrake = true
        ctx.engines.airportOps.mechanical(a, 'BRAKE_RELEASE', 3 + rand() * 1.98)
        return
      }
      case 'goaround':
        ctx.engines.arrivals.goAround(a, 'Tower instruction')
        return
      case 'land':
      case 'landafter':
      case 'lahso':
        if (!r) return
        a.cleared = true
        a.authority = 'LAND'
        a.clearedAfter = act === 'landafter'
        a.lahsoLimit = act === 'lahso' ? ctx.engines.safety.lahsoPoint(a, r) : undefined
        break
      case 'lineup':
      case 'takeoff':
      case 'immediate': {
        if (a.state === 'HOLD_SHORT') a.lineupReadyAt = undefined
        a.cleared = act !== 'lineup'
        a.rolling = (act === 'immediate' || (a.state === 'LINE_UP' && act === 'takeoff')) && !a.ready
        if (a.state === 'HOLD_SHORT') {
          a.entered = s.time
          a.offsetTime = (act === 'immediate' ? 32 : 40) + (a.lvpHold ? 18 : 0)
          const entry = ctx.engines.surface.entryEdge(a)!
          a.followMe = undefined
          a.escortLead = undefined
          ctx.engines.surface.beginRail(a, ctx.engines.surface.protectedRail(a, entry), a.cleared ? 'TAKEOFF' : 'LINE_UP', 'LINE_UP', a.lvpHold ? a.edgeProgress : 0)
          a.lvpHold = undefined
          a.parkingBrake = true
          ctx.engines.airportOps.mechanical(a, 'LINEUP_RELEASE', 3 + rand() * 1.98)
        } else if (a.ready) {
          ctx.engines.departures.startRoll(a)
        } else if (a.cleared) {
          a.authority = 'TAKEOFF'
        }
        break
      }
      case 'cross':
        a.cleared = true
        a.entered = s.time
        ctx.engines.surface.beginRail(a, ctx.engines.surface.protectedRail(a, ctx.engines.surface.crossingEdge(a)!), 'CROSS_RWY', 'CROSSING_RWY', a.lvpHold ? a.edgeProgress : 0)
        a.lvpHold = undefined
        a.parkingBrake = true
        ctx.engines.airportOps.mechanical(a, 'CROSS_BREAKAWAY', 2.5 + rand() * 1.48)
        break
      case 'expedite':
        if (arg && (!r || !ctx.engines.surface.canUseExit(a, r, String(arg)))) {
          ctx.engines.comms.log(a.callsign, 'Unable selected exit. Taking next safe turnoff.', 'warning')
          return
        }
        a.requestedExit = arg ? String(arg).toUpperCase() : undefined
        a.expedited = true
        a.plannedExit = false
        break
      case 'speed':
        a.speedTarget = Math.round(Number(arg) || Math.round(a.ias / KT) || 160)
        a.speedOverride = 1
        break
      case 'altitude': {
        const targetFt = Math.round(Number(arg) || 3000)
        a.assignedAltitude = targetFt
        if (hasActiveTcasRa(a) || a.tcas?.phase === 'RA_PENDING') {
          ctx.engines.comms.log(
            a.callsign,
            `Unable, responding to TCAS RA — will resume ${targetFt} feet when clear of conflict.`,
            'warning',
            true,
          )
        } else if (inbound(a) && r) {
          const gsZ = thresholdHeight(r) + a.distance * glide(r)
          if (Math.abs(targetFt - gsZ / FT) > 500) a.cleared = false
          ctx.engines.comms.log(a.callsign, `${targetFt >= a.z / FT ? 'Climbing' : 'Descending'} to ${targetFt} feet — request further descent before 4 DME.`)
        } else {
          ctx.engines.comms.log(a.callsign, `${targetFt >= a.z / FT ? 'Climbing' : 'Descending'} to ${targetFt} feet.`)
        }
        break
      }
      case 'minimum':
        a.speedTarget = Math.round(perf[a.type].vapp / KT)
        a.speedOverride = 2
        break
      case 'heading':
        a.assignedHeading = norm(Number(arg) || a.assignedHeading || Math.round(a.track / DEG - s.variation + 30))
        a.trackTarget = (a.assignedHeading + s.variation) * DEG
        if (a.state === 'GO_AROUND') a.gaLeg = 'manual'
        break
      case 'extend': {
        const course = a.fms ?? { kind: 'INTERCEPT' as const, final: a.distance, length: 0, s: 0, z0: a.z, segments: [] }
        const radius = Math.max(a.gs, 220 * KT) ** 2 / (G * Math.tan(25 * DEG)),
          length = 2 * Math.PI * radius
        const orbit = { x: a.x, y: a.y, h: a.track, k: (arg === 'left' ? -1 : 1) / radius, length }
        let left = course.s
        const remaining = course.segments.flatMap(seg => {
          if (left >= seg.length) {
            left -= seg.length
            return []
          }
          if (!left) return [seg]
          const tail = { ...seg, x: a.x, y: a.y, h: a.track, length: seg.length - left }
          left = 0
          return [tail]
        })
        a.fms = { ...course, segments: [orbit, ...remaining], s: 0, length: length + course.length - course.s }
        a.distance = a.fms.length + course.final
        break
      }
      case 'abort':
        if (ctx.o.emergencies && a.state === 'TAKEOFF_ROLL' && a.ias >= 0.77 * a.v1 && !a.emergency) {
          a.emergency = 'Hot brakes'
          a.priority = true
          ctx.engines.comms.log(a.callsign, 'PAN PAN, hot brakes. Request airport fire services.', 'alert')
        }
        a.cleared = false
        a.returning = true
        a.plannedExit = false
        ctx.engines.airportOps.mechanical(a, '')
        if (a.state === 'LINE_UP' && !a.ready) {
          a.authority = 'LINE_UP'
          break
        }
        a.authority = 'TAKEOFF'
        a.parkingBrake = false
        setPhase(a, 'RTO')
        break
      case 'handoff':
        handoff(a)
        return
    }
  }

  function handoff(a: Flight) {
    const s = ctx.s
    const report = ensureReport(s.stats)
    if (s.time - a.moveAt <= 15) {
      s.stats.score += 10
      recordFlightScore(report, a, {
        at: s.ticks,
        simTime: s.time,
        reason: 'timelyHandoff',
        label: 'Timely handoff',
        delta: 10,
      })
    }
    a.nextHandoffCall = undefined
    if (a.groundContactDue && a.state === 'HOLD_AFTER_VACATE') {
      a.groundContactDue = false
      a.frequency = 'GND'
      ctx.engines.comms.log(a.callsign, 'Thanks, over to Ground — holding for taxi.', 'success')
      return
    }
    if (a.towerContactDue && a.state === 'HOLD_SHORT') {
      a.towerContactDue = false
      a.frequency = 'TWR'
      ctx.engines.comms.log(a.callsign, 'Over to Tower, holding short runway ' + pretty(a.runway) + ' at ' + a.hold + '.', 'success')
      return
    }
    a.frequency = 'DEP'
    ctx.engines.comms.log(a.callsign, 'Over to Departure, good day.', 'success')
    setPhase(a, 'HANDED_OFF')
    closeFlight(report, flightReportId(a), { status: a.kind === 'departure' ? 'departed' : 'handedOff', closedAt: s.time })
    a.pending = null
  }

  function movement(a: Flight) {
    const s = ctx.s
    const st = s.stats,
      rot = Math.max(0, s.time - a.entered),
      old = st.movements
    const delay = a.kind === 'departure' ? Math.max(0, a.entered - a.spawned - 60) : a.attempts * 300
    st.movements++
    st.avgRot = (st.avgRot * old + rot) / st.movements
    st.avgDelay = (st.avgDelay * old + delay) / st.movements
    if (a.kind === 'arrival') {
      st.arrivals++
      s.lastLanding = s.time
    } else {
      st.departures++
    }
    st.score += 100 + (a.priority ? 50 : 0)
    const report = ensureReport(st)
    recordFlightScore(report, a, {
      at: s.ticks,
      simTime: s.time,
      reason: 'movement',
      label: 'Movement cleared',
      delta: 100,
    })
    if (a.priority) {
      recordFlightScore(report, a, {
        at: s.ticks,
        simTime: s.time,
        reason: 'priorityMovement',
        label: 'Priority movement',
        delta: 50,
      })
    }
    const line = report.flights.find(f => f.flightId === flightReportId(a))
    if (line) {
      line.movements += 1
      line.delayS = delay
      line.rotS = rot
    }
    st.history.push({
      time: s.time,
      callsign: a.callsign,
      kind: a.kind,
      runway: a.runway,
      wake: a.wake,
      rot,
      ...(a.kind === 'departure' ? { sid: a.sid, heading: a.assignedHeading } : {}),
    })
    if (st.history.length > 2400) st.history.shift()
  }

  function advance(a: Flight) {
    const s = ctx.s
    ctx.engines.comms.cockpit(a)
    ctx.engines.airportOps.tickRamp(a)
    if (a.groundContactDue && !a.pending && s.time >= (a.nextHandoffCall ?? Infinity)) {
      ctx.engines.comms.log(a.callsign, 'Runway clear. Standing by for Ground frequency.')
      a.nextHandoffCall = s.time + 32
    }
    if (a.state === 'HANDED_OFF') return
    const rOpt = ctx.engines.weather.runIfAssigned(a.runway),
      t = s.time - a.since
    if (a.recoveryTow?.mode === 'ATC_REVERSE') {
      ctx.engines.surface.reverseTowStep(a)
      return
    }
    if (!a.authority && a.z === 0 && a.state !== 'GO_AROUND') {
      a.gs = a.ias = a.tas = 0
      a.parkingBrake = true
    }
    if (a.z === 0 && !a.authority && !inbound(a) && a.state !== 'GO_AROUND' && a.state !== 'LINE_UP' && a.state !== 'HOLD_SHORT') return
    if (a.kind === 'arrival' && (a.state === 'GO_AROUND' || inbound(a))) {
      a.fuel -= DT
      if (a.fuel < 600 && !a.minFuel) {
        a.minFuel = true
        a.priority = true
        ctx.engines.comms.log(a.callsign, 'Minimum fuel.', 'warning')
      }
      if (a.fuel < 180 && a.emergency !== 'MAYDAY fuel') {
        a.emergency = 'MAYDAY fuel'
        ctx.engines.comms.log(a.callsign, 'MAYDAY fuel.', 'alert')
      }
      if (a.fuel < 0) {
        ctx.engines.safety.penalty(a, 'Diverted on fuel', 150, 3)
        syncTimetableDiverted(s, a, 'Diverted')
        dequeueArrival(s, a.id)
        closeFlight(ensureReport(s.stats), flightReportId(a), { status: 'diverted', closedAt: s.time })
        setPhase(a, 'HANDED_OFF')
        return
      }
    }
    if (!s.options.tutorial && a.kind === 'departure' && (a.state === 'HOLD_SHORT' || a.state === 'TAXI_OUT') && s.time >= a.nextDelay) {
      ctx.engines.safety.penalty(a, 'Departure delay', 10, 0)
      a.nextDelay += 60
    }
    switch (a.state) {
      case 'PUSHING_BACK':
      case 'TAXI_OUT':
      case 'TAXI_IN':
      case 'VACATING':
      case 'CROSSING_RWY':
        ctx.engines.surface.railStep(a)
        break
      case 'APPROACH':
      case 'FINAL':
      case 'FLARE':
        ctx.engines.arrivals.approach(a, rOpt)
        break
      case 'LINE_UP':
        if (rOpt) ctx.engines.departures.align(a, rOpt, t)
        break
      case 'TAKEOFF_ROLL':
        if (rOpt) ctx.engines.departures.takeoff(a, rOpt)
        break
      case 'GO_AROUND':
      case 'CLIMB_OUT':
        if (rOpt) ctx.engines.departures.climb(a, rOpt, t)
        break
      case 'ROLLOUT':
      case 'RTO':
        if (rOpt) ctx.engines.arrivals.rollout(a, rOpt, t)
        break
    }
  }

  function capture() {
    const s = ctx.s
    const frame: ReplayFrame = {
      time: s.time,
      aircraft: s.aircraft.map(({ id, registration, callsign, x, y, z, heading }) => ({ id, registration, callsign, x, y, z, heading })),
    }
    ctx.frames.push(frame)
    if (ctx.frames.length > 16) ctx.frames.shift()
    if (s.ticks % 300 === 0) {
      ctx.telemetry.push(frame)
      if (ctx.telemetry.length > 4000) ctx.telemetry.shift()
    }
  }

  function snap() {
    if (ctx.bench) return
    const s = ctx.s
    const stats = s.stats
    const base = structuredClone({ ...s, transcript: [], radio: [], stats: { ...stats, history: [], incidents: [], separations: [] } }) as State
    base.transcript = s.transcript.slice()
    base.radio = s.radio.slice()
    base.stats.history = stats.history.slice()
    base.stats.incidents = stats.incidents.slice()
    base.stats.separations = stats.separations.slice()
    ctx.snapshots.push({ state: base, at: s.ticks, count: ctx.telemetry.length, frames: ctx.frames.slice() })
    if (ctx.snapshots.length > (ctx.rewindable ? 17 : 2)) ctx.snapshots.shift()
    while (ctx.journal.length && ctx.journal[0].tick < ctx.snapshots[0].at) ctx.journal.shift()
  }

  const orchestrators = createDefaultOrchestratorRegistry()
  const meceRegistry = createDefaultMeceEngineRegistry()

  // Wire orchestrator command intents & fact reactions strictly inside owning domain handlers.
  ctx.bus.on('CMD_DISPATCH_GSE', ({ aircraftId, standId, role }) => {
    const ac = ctx.s.aircraft.find(x => x.id === aircraftId && x.state !== 'HANDED_OFF')
    if (!ac) return
    if (role === 'TUG') ctx.engines.gse.dispatchTug(ac)
    else ctx.engines.gse.dispatchRole?.(ac, standId || ac.stand, role)
  })
  ctx.bus.on('CMD_ROUTE_DEICE', ({ aircraftId }) => {
    const ac = ctx.s.aircraft.find(x => x.id === aircraftId && x.state !== 'HANDED_OFF')
    if (!ac || !ctx.s.deice?.active) return
    ctx.engines.gse.dispatchRole?.(ac, ac.stand || ac.nodeId, 'DEICE_RIG')
  })
  ctx.bus.on('FUEL_SPILL', ({ aircraftId, standId }) => {
    const ac = ctx.s.aircraft.find(x => x.id === aircraftId)
    if (!ac) return
    ac.fuelSpillActive = true
    if (!ac.emergency) ac.emergency = 'Ramp fuel spill'
    ctx.engines.comms.interphone(ac, `Fire cover requested for fuel spill at stand ${standId || ac.stand}.`)
  })

  function tick() {
    const s = ctx.s
    s.ticks++
    s.time = s.ticks / 60
    s.zulu = (s.startClock + s.time) % 86400
    if (s.alert && s.time >= s.alertUntil) s.alert = ''
    ctx.engines.comms.tickRadio()
    if (s.ticks % 6 === 1) ctx.engines.surface.refreshGrid()
    let remove = false
    for (let i = 0; i < s.aircraft.length; i++) {
      const a = s.aircraft[i]
      if (a.conditional) ctx.engines.safety.tickConditional(a)
      advance(a)
      if (a.state === 'HANDED_OFF') remove = true
    }
    if (remove) {
      const report = ensureReport(s.stats)
      for (const a of s.aircraft) {
        if (a.state === 'HANDED_OFF') {
          dequeueArrival(s, a.id)
          const fId = flightReportId(a)
          const existing = report.flights.find(f => f.flightId === fId)
          if (existing && existing.status === 'active') {
            closeFlight(report, fId, { status: a.kind === 'departure' ? 'departed' : 'handedOff', closedAt: s.time })
          }
        }
      }
      s.aircraft = s.aircraft.filter(a => a.state !== 'HANDED_OFF')
    }
    ctx.planeBrains?.sync(s.aircraft)
    if (!s.deice) s.deice = createInitialDeiceState()
    const elevFt = ctx.data.elevationFt ?? 0
    const igomStrict = ctx.o.igomStrict ?? ctx.o.difficulty !== 'practice'
    for (let i = 0; i < s.aircraft.length; i++) {
      updateFlightDeckFlow(s.aircraft[i], s.time, elevFt)
    }
    if (s.ticks % 60 === 0) {
      for (let i = 0; i < s.aircraft.length; i++) {
        updateIgomTurnState(s.aircraft[i], s.time, igomStrict, ctx.o.turnaroundRate ?? 1, s.deice.active)
      }
      stepDeicingSubEngine(s.deice, s.weather, s.aircraft, s.time, 1, 'DEICE_PAD', ctx.surface.nodes.get('DEICE_PAD'), s.gse?.vehicles)
    }
    meceRegistry.step(s.ticks, DT)
    orchestrators.flush(ctx.bus, s)
    ctx.engines.gate.tick()
    ctx.engines.gse.tick()
    ctx.engines.landside.tick()
    ctx.realism?.enforceTick()
    if (s.ticks % 15 === 0) {
      const tcasCallouts = updateTcasAdvisories(s.aircraft, s.time, elevFt)
      for (const c of tcasCallouts) {
        ctx.engines.comms.log(c.callsign, c.text, c.level, c.level === 'alert')
      }
      if (s.airside) tickAirside(s.airside, s, ctx.engines.comms.log)
      ctx.engines.safety.status()
      ctx.engines.safety.safety()
    }
    if (s.ticks % 60 !== 0) return
    const openRunways = new Set(s.runways.filter(r => r.active !== 'CLOSED').map(r => r.id))
    reconcileArrivalQueues(s, openRunways)
    ctx.engines.comms.pilotAwareness()
    ctx.engines.weather.evolve()
    ctx.engines.safety.meter()
    if (s.ticks % 300 === 0) {
      sampleWind(s.windObservations, s.time, s.weather)
      s.wakes = s.wakes.filter(x => s.time - x.time < 185)
      for (const key in s.lastPairs) if (s.time - s.lastPairs[key] > 120) delete s.lastPairs[key]
      if (!ctx.bench) {
        for (const a of s.aircraft) {
          if (a.z > 0) {
            a.history.push({ x: a.x, y: a.y })
            if (a.history.length > 4) a.history.shift()
          }
        }
      }
    }
    if (s.maintenance && s.time >= 900 && !s.aircraft.some(occupying)) ctx.engines.weather.changeConfiguration()
    if (s.duration && s.time >= s.duration) s.ended = true
    tickTimetableForecasts(s)
    ctx.engines.arrivals.tickFeed()
    ctx.engines.safety.score()
    if (s.ticks % 900 === 0) recordFlowTick(s, s.weather.vmc ? ctx.procedures.aimMovementsPerHr : ctx.procedures.aimImcMovementsPerHr, s.ticks)
    if (!ctx.bench) capture()
    s.canRewind = ctx.rewindable && s.time >= 1
    if (s.ticks % 120 === 0) snap()
  }

  function step(seconds: number) {
    if (!Number.isFinite(seconds) || seconds <= 0 || ctx.s.ended) return
    ctx.accumulator += seconds * 60
    const ticks = Math.floor(ctx.accumulator + 1e-8)
    ctx.accumulator -= ticks
    const prevSlow = ctx.s.slowUntil
    for (let i = 0; i < ticks && !ctx.s.ended; i++) {
      tick()
      // C02/C03: Stop accelerated batch immediately on the exact tick a new alert/slowdown fires
      // and discard the stale residual backlog so 1x is authoritative at once.
      if (ctx.s.slowUntil > prevSlow) {
        ctx.accumulator = 0
        break
      }
    }
  }

  function recover() {
    const chosen = ctx.snapshots.at(-1)
    if (!chosen) return false
    ctx.s = structuredClone(chosen.state)
    ctx.s.recovered = true
    if (ctx.s.stats.report) truncateTo(ctx.s.stats.report, chosen.at)
    ctx.accumulator = 0
    ctx.frames.splice(0, ctx.frames.length, ...chosen.frames)
    ctx.telemetry.length = Math.min(ctx.telemetry.length, chosen.count)
    while (ctx.journal.length && ctx.journal.at(-1)!.tick >= chosen.at) ctx.journal.pop()
    orchestrators.reset()
    ctx.engines.gse.reset()
    ctx.planeBrains?.sync(ctx.s.aircraft)
    ctx.engines.surface.refreshGrid()
    return true
  }

  function rewind() {
    if (!ctx.s.canRewind) return false
    const target = Math.max(0, ctx.s.ticks - 1800)
    const chosen = ctx.snapshots.slice().reverse().find(f => f.at <= target)
    if (!chosen) return false
    const previouslyRecovered = ctx.s.recovered
    ctx.s = structuredClone(chosen.state)
    if (previouslyRecovered) ctx.s.recovered = true
    if (ctx.s.stats.report) truncateTo(ctx.s.stats.report, chosen.at)
    ctx.accumulator = 0
    orchestrators.reset()
    ctx.engines.gse.reset()
    ctx.planeBrains?.sync(ctx.s.aircraft)
    ctx.engines.surface.refreshGrid()
    while (ctx.snapshots.length && ctx.snapshots.at(-1)!.at > chosen.at) ctx.snapshots.pop()
    ctx.frames.splice(0, ctx.frames.length, ...chosen.frames)
    ctx.telemetry.length = Math.min(ctx.telemetry.length, chosen.count)
    while (ctx.journal.length && ctx.journal.at(-1)!.tick > target) ctx.journal.pop()
    const pending = ctx.journal.filter(row => row.tick >= chosen.at)
    let i = 0
    while (true) {
      while (i < pending.length && pending[i].tick === ctx.s.ticks) pending[i++].apply()
      if (ctx.s.ticks >= target || ctx.s.ended) break
      tick()
    }
    return true
  }

  function exportSave() {
    const s = ctx.s
    const plain = structuredClone({
      ...s,
      issuedIds: [...s.issuedIds],
      radio: s.radio.slice(-80),
      transcript: s.transcript.slice(-80),
      stats: {
        ...s.stats,
        separations: s.stats.separations.slice(-200),
      },
    }) as Record<string, unknown>
    const schemaVersion = typeof ctx.airport.data.schemaVersion === 'string' ? ctx.airport.data.schemaVersion : undefined
    const layoutHash = typeof ctx.airport.data.layoutHash === 'string' ? ctx.airport.data.layoutHash : undefined
    return {
      version: 1 as const,
      ...(schemaVersion ? { schemaVersion } : {}),
      ...(layoutHash ? { layoutHash } : {}),
      options: structuredClone(ctx.o),
      state: plain,
    }
  }

  function loadSave(saved: import('../types').SavedSession): boolean {
    if (!saved || saved.version !== 1 || !saved.state) return false
    try {
      const raw = structuredClone(saved.state) as Record<string, unknown>
      // M06: Strict airport & layout-hash isolation (a non-ADLER save can never load into ADLER or vice versa).
      const savedAirport = typeof raw.airport === 'string' ? raw.airport.toUpperCase() : saved.options?.airport?.toUpperCase()
      if (!savedAirport || savedAirport !== ctx.s.airport.toUpperCase()) return false
      const expectedSchema = typeof ctx.airport.data.schemaVersion === 'string' ? ctx.airport.data.schemaVersion : undefined
      const expectedHash = typeof ctx.airport.data.layoutHash === 'string' ? ctx.airport.data.layoutHash : undefined
      if (expectedSchema && saved.schemaVersion !== expectedSchema) return false
      if (expectedHash && saved.layoutHash !== expectedHash) return false
      if (raw.issuedIds !== undefined && !Array.isArray(raw.issuedIds)) return false
      const ids = Array.isArray(raw.issuedIds) ? (raw.issuedIds as string[]) : []
      if (ids.length > 5000 || ids.some(id => typeof id !== 'string' || id.length > 128)) return false
      if (!Array.isArray(raw.aircraft) || raw.aircraft.length > 500) return false
      if (!Array.isArray(raw.runways) || raw.runways.length === 0 || raw.runways.length > 16) return false
      if (typeof raw.time !== 'number' || !Number.isFinite(raw.time) || raw.time < 0) return false
      if (typeof raw.zulu !== 'number' || !Number.isFinite(raw.zulu)) return false
      if (typeof raw.ticks !== 'number' || !Number.isFinite(raw.ticks) || raw.ticks < 0) return false
      if (typeof raw.rng !== 'number' || !Number.isFinite(raw.rng)) return false
      const seenIds = new Set<string>()
      const occupiedStands = new Set<string>()
      // Validate aircraft bounds, uniqueness, & taxiTurn fillets on clone BEFORE mutating live ctx.s.
      for (const item of raw.aircraft) {
        if (!item || typeof item !== 'object') return false
        const a = item as Record<string, unknown>
        if (typeof a.id !== 'string' || typeof a.callsign !== 'string') return false
        if (seenIds.has(a.id)) return false
        seenIds.add(a.id)
        for (const numKey of ['x', 'y', 'z', 'heading', 'gs'] as const) {
          if (typeof a[numKey] !== 'number' || !Number.isFinite(a[numKey])) return false
        }
        if ((a.z as number) < 0 || (a.gs as number) < 0) return false
        if (a.state === 'PARKED_AT_STAND' && typeof a.stand === 'string' && a.stand) {
          if (occupiedStands.has(a.stand)) return false
          occupiedStands.add(a.stand)
        }
        const f = a.taxiTurn as Record<string, unknown> | undefined
        if (!f) continue
        const fromE = typeof f.fromEdgeId === 'string' ? ctx.surface.edges.get(f.fromEdgeId) : undefined
        const toE = typeof f.toEdgeId === 'string' ? ctx.surface.edges.get(f.toEdgeId) : undefined
        const finPt = (pt: unknown) =>
          !!pt && typeof pt === 'object' && Number.isFinite((pt as { x: number }).x) && Number.isFinite((pt as { y: number }).y)
        const valid =
          !!fromE &&
          !!toE &&
          fromE.target === toE.source &&
          typeof f.radius === 'number' && Number.isFinite(f.radius) && f.radius > 0 &&
          typeof f.arcLen === 'number' && Number.isFinite(f.arcLen) && f.arcLen > 0 &&
          typeof f.progress === 'number' && Number.isFinite(f.progress) && f.progress >= 0 && f.progress <= f.arcLen &&
          typeof f.startHeading === 'number' && Number.isFinite(f.startHeading) &&
          typeof f.endHeading === 'number' && Number.isFinite(f.endHeading) &&
          typeof f.entrySetback === 'number' && Number.isFinite(f.entrySetback) && f.entrySetback >= 0 && f.entrySetback <= fromE.length &&
          typeof f.exitOffset === 'number' && Number.isFinite(f.exitOffset) && f.exitOffset >= 0 && f.exitOffset <= toE.length &&
          finPt(f.entry) &&
          finPt(f.exit) &&
          finPt(f.center) &&
          (f.sign === 1 || f.sign === -1)
        if (!valid) a.taxiTurn = undefined
      }
      raw.issuedIds = new Set<string>(ids)
      const prevS = ctx.s
      const prevAcc = ctx.accumulator
      const prevSnapshots = ctx.snapshots.slice()
      const prevJournal = ctx.journal.slice()
      try {
        ctx.s = raw as unknown as State
        ctx.accumulator = 0
        ctx.snapshots.length = 0
        ctx.journal.length = 0
        orchestrators.reset()
        for (const a of ctx.s.aircraft) {
          if (a.tcas && (!Number.isFinite(a.tcas.targetVsFpm) || !Number.isFinite(a.tcas.currentVsFpm))) {
            a.tcas = undefined
          }
        }
        if (!ctx.s.arrivalQueues || typeof ctx.s.arrivalQueues !== 'object' || Array.isArray(ctx.s.arrivalQueues)) {
          rebuildQueuesFromAircraft(ctx.s)
        } else {
          const openRunways = new Set(ctx.s.runways.filter(r => r.active !== 'CLOSED').map(r => r.id))
          reconcileArrivalQueues(ctx.s, openRunways)
        }
        if (isValidMatchReport(ctx.s.stats.report)) {
          const t = ctx.s.stats.report.totals
          const okTotals =
            Number.isFinite(t.score) &&
            Number.isFinite(t.gainTotal) &&
            Number.isFinite(t.lossTotal) &&
            Number.isFinite(t.safetyDelta) &&
            Number.isFinite(t.eventCount) &&
            Number.isFinite(t.decisionCount)
          if (!okTotals) recomputeTotals(ctx.s.stats.report)
        } else {
          const fresh = createMatchReport()
          ctx.s.stats.report = fresh
          for (const a of ctx.s.aircraft) {
            if (a.state === 'HANDED_OFF') continue
            upsertFlight(fresh, {
              flightId: flightReportId(a),
              callsign: a.callsign,
              type: a.type,
              wake: a.wake,
              kind: a.kind,
              spawnedAt: a.spawned,
              status: 'active',
            })
          }
        }
        ctx.engines.gse.reset()
        ctx.planeBrains?.sync(ctx.s.aircraft)
        ctx.engines.surface.refreshGrid()
        ctx.engines.gate.tick()
        ctx.realism?.enforceTick()
        snap()
        return true
      } catch {
        ctx.s = prevS
        ctx.accumulator = prevAcc
        ctx.snapshots.length = 0
        ctx.snapshots.push(...prevSnapshots)
        ctx.journal.length = 0
        ctx.journal.push(...prevJournal)
        orchestrators.reset()
        ctx.engines.gse.reset()
        ctx.planeBrains?.sync(ctx.s.aircraft)
        ctx.engines.surface.refreshGrid()
        return false
      }
    } catch {
      return false
    }
  }

  function exportTelemetry() {
    const s = ctx.s
    return structuredClone({
      airport: s.airport,
      seed: s.seed,
      options: s.options,
      time: s.time,
      stats: s.stats,
      matchReport: s.stats.report ?? createMatchReport(),
      radio: s.transcript,
      positions: ctx.telemetry,
    })
  }

  function initScenario() {
    const s = ctx.s
    ctx.engines.weather.refreshWeather()
    sampleWind(s.windObservations, s.time, s.weather)
    ctx.engines.comms.log('ATIS', 'Information ' + s.weather.atis + ' · ' + s.weather.metar)
    if (ctx.fixture && ctx.o.traffic > 0) {
      const defaultCarrier = ctx.airport.traffic.defaultNarrowbodyCarrier
      const heavyCarrier = ctx.airport.traffic.carriers.find(c => c.longHaul.length > 0)?.icao ?? defaultCarrier
      spawn(false, 0, [defaultCarrier, 'A320'])
      spawn(false, 0, [defaultCarrier, 'A321'])
      spawn(false, 0, [heavyCarrier, 'B789'])
      spawn(true, 4.55 * NM, [heavyCarrier, 'B772'])
      spawn(true, (s.weather.lvp ? 11.8 : 10.3) * NM, ['RHD', 'A320'])
      const initial = ctx.peak ? 16 : 12
      for (let i = 3; i < initial; i++) {
        const before = s.aircraft.length
        spawn(false)
        if (s.aircraft.length === before) spawn(false, 0, [defaultCarrier, 'A320'])
      }
    } else if (!ctx.fixture && ctx.o.tutorial) {
      spawn(true, TUTORIAL_START_NM * NM, ['ALB', 'A320'])
    } else if (!ctx.fixture && ctx.o.traffic > 0 && !ctx.o.emptyStart && initTrafficConfig.enabled) {
      // Optional test-only warm traffic from src/model/data/init-traffic.json (disabled by default)
      const count = initTrafficConfig.parkedAtGates
      for (let i = 0; i < count; i++) {
        const forced = initTrafficConfig.featuredParked[i]
        const before = s.aircraft.length
        spawn(false, 0, forced)
        if (s.aircraft.length === before) spawn(false, 0, ['ALB', 'A320'])
      }
      for (const distNm of initTrafficConfig.initialArrivalsNm) {
        spawn(true, distNm * NM)
      }
      if (initTrafficConfig.initialArrivalsNm.length > 0) {
        s.nextArrival = schedule(true)
        if (s.arrivalFeed) {
          s.arrivalFeed.admitted += initTrafficConfig.initialArrivalsNm.length
          s.arrivalFeed.nextAt = s.nextArrival
        }
      }
    }
    ctx.engines.safety.status()
    recordFlowTick(s, s.weather.vmc ? ctx.procedures.aimMovementsPerHr : ctx.procedures.aimImcMovementsPerHr, s.ticks)
    if (!ctx.bench) capture()
    snap()
  }

  return {
    rand,
    choice,
    setPhase,
    place,
    fleet,
    selectRunway,
    spawn,
    schedule,
    actions,
    veto,
    cancel,
    command,
    execute,
    handoff,
    movement,
    record,
    tick,
    step,
    recover,
    rewind,
    exportSave,
    loadSave,
    exportTelemetry,
    initScenario,
  }
}
