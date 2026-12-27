/**
 * Repeatable workload rather than an automated player used by the game.
 * Run with npm run stress -- --count=100. --offset shards without reusing seeds.
 */
import { performance } from 'node:perf_hooks'
import { createSimulation, wakeDistance, type Aircraft, type Airport, type Phase, type Preset, type Simulation, type SimState } from '../../src/model/index'

const NM = 1852
const stoppedPhases = new Set<Phase>(['PARKED_AT_STAND','READY_TO_TAXI','HOLD_AFTER_VACATE','HOLD_SHORT','HOLD_POSITION'])
const rollingPhases = new Set<Phase>(['PUSHING_BACK','TAXI_OUT','CROSSING_RWY','LINE_UP','TAKEOFF_ROLL','RTO','ROLLOUT','VACATING','TAXI_IN'])
const getNumber = (flag: string, fallback: number) => {
  const arg = process.argv.find((value) => value.startsWith(flag + '='))
  const n = Number(arg?.split('=')[1])
  return Number.isInteger(n) && n >= 0 ? n : fallback
}
const count = Math.max(1, getNumber('--count', 100))
const offset = getNumber('--offset', 0)
const duration = [15, 30, 60].includes(getNumber('--duration', 60)) ? getNumber('--duration', 60) as 15|30|60 : 60
const peak = process.argv.includes('--peak')
const details = process.argv.includes('--details')
const interactiveState = process.argv.includes('--interactive-state')
const requested = process.argv.find((value) => value.startsWith('--airport='))?.split('=')[1]
if (requested && requested !== 'ALDER') throw new Error('Use --airport=ALDER')
const selected: Airport[] = ['ALDER']

function arrivalWindow(state: SimState, runway: string, nm: number) {
  const target = state.runways.find((r) => r.id === runway)
  return state.aircraft.some((a) => {
    if (a.kind !== 'arrival' || !['APPROACH','FINAL','FLARE'].includes(a.state)) return false
    const arrivingOn = state.runways.find((r) => r.id === a.runway)
    const intersects = target && arrivingOn && Math.abs(Math.sin(target.heading - arrivingOn.heading)) > 0.5
    return (a.runway === runway || intersects) && a.distance <= nm * NM
  })
}

function spacingControl(sim: Simulation, candidate: Aircraft) {
  if (candidate.kind !== 'arrival' || candidate.distance < 4.2 * NM || candidate.speedTarget !== 0) return false
  const lead = sim.state.aircraft
    .filter((other) => other.kind === 'arrival' && other.runway === candidate.runway &&
      ['APPROACH','FINAL','FLARE'].includes(other.state) && other.distance > 0 && other.distance < candidate.distance)
    .sort((a, b) => b.distance - a.distance)[0]
  if (!lead) return false
  const weather = sim.state.weather
  const minimum = wakeDistance(lead.type === 'B752' ? 'H' : lead.wake, candidate.wake, false, weather.lvp) * NM
  const lookahead = Math.min(52, lead.distance / Math.max(45, lead.gs))
  const expectedGap = candidate.distance - lead.distance - Math.max(0, candidate.gs - lead.gs) * lookahead
  return expectedGap < minimum + 0.40 * NM
}

function missedDepartureConflict(state: SimState, runway: string) {
  const target = state.runways.find(r => r.id === runway)
  return !!target && state.aircraft.some(a => a.state === 'GO_AROUND' &&
    state.time - a.since < 29 && a.z < 243.84 &&
    Math.hypot(a.x-target.end.x, a.y-target.end.y) < 2.35 * NM)
}

function order(a: Aircraft) {
  if (a.state === 'FLARE' || a.state === 'FINAL') return a.distance / NM
  if (a.state === 'CLIMB_OUT') return 8
  if (a.crossRunway || a.state === 'LINE_UP') return 10
  if (a.state === 'HOLD_SHORT') return 14 + a.spawned / 3600
  if (a.state === 'HOLD_AFTER_VACATE' || (a.state === 'HOLD_POSITION' && a.kind === 'arrival')) return 16
  if (a.state === 'READY_TO_TAXI' || a.state === 'HOLD_POSITION') return 20 + a.spawned / 3600
  if (a.kind === 'arrival') return 24
  return 28 + a.spawned / 3600
}

function play(sim: Simulation) {
  if (sim.state.changeRequired) sim.changeConfiguration()
  const aircraft = [...sim.state.aircraft].sort((a, b) => order(a) - order(b))
  let groundCommands = 0
  // Meter pushbacks so the scripted controller doesn't fill both sides of
  // the same apron/taxiway before the leading aircraft exits the junction.
  const departingInTransit = sim.state.aircraft.filter(a => a.kind==='departure' &&
    (a.pending==='pushback'||['PUSHING_BACK','READY_TO_TAXI','TAXI_OUT','HOLD_POSITION'].includes(a.state))).length
  let pushbacks = 0
  for (const a of aircraft) {
    if (a.radioStage === 'READBACK_CHECK') { sim.command(a.id, 'correct'); continue }
    if (a.pending) continue
    const actions = sim.actions(a.id)
    if (actions.includes('handoff')) { sim.command(a.id, 'handoff'); continue }
    if (!a.cleared && actions.includes('land') && a.distance < 7 * NM) {
      sim.command(a.id, 'land')
      continue
    }
    if (actions.includes('minimum') && spacingControl(sim, a)) {
      sim.command(a.id, 'minimum')
      continue
    }
    if (actions.includes('cross') && !arrivalWindow(sim.state, a.crossRunway || a.runway, 1.9)) {
      sim.command(a.id, 'cross')
      continue
    }
    const launchWindow = a.state === 'LINE_UP' ? 1.6 : 2.35
    if (actions.includes('takeoff') && !missedDepartureConflict(sim.state,a.runway) && !arrivalWindow(sim.state, a.runway, launchWindow)) {
      const instruction = actions.includes('immediate') && a.state === 'HOLD_SHORT' ? 'immediate' : 'takeoff'
      const worked = sim.command(a.id, instruction).ok
      if (worked) continue
    }
    if (actions.includes('lineup') && !arrivalWindow(sim.state, a.runway, 4.2)) {
      if (sim.command(a.id, 'lineup').ok) continue
    }
    if (groundCommands < 2 && actions.includes('taxi') &&
      ['READY_TO_TAXI', 'HOLD_AFTER_VACATE', 'HOLD_POSITION'].includes(a.state)) {
      // Read-only previews are also the engine's recommended clearance, not a shortcut.
      if (sim.previewRoute(a.id) && sim.command(a.id, 'taxi').ok) groundCommands++
    }
    if (groundCommands < 2 && pushbacks===0 && departingInTransit<(peak ? 4 : 2) &&
      actions.includes('pushback') && a.kind === 'departure' && a.state === 'PARKED_AT_STAND') {
      if (sim.command(a.id, 'pushback').ok) { groundCommands++; pushbacks++ }
    }
  }
}
let issue = false
for (const airport of selected) {
  const start = performance.now()
  let statesChecked = 0, finiteErrors = 0, aborted = 0, incidentShifts = 0, movements = 0, vms = 0, holdStalls = 0, movementWithoutClearance = 0, offGraphMotion = 0, brakeViolations = 0
  const transitions: Partial<Record<Phase,number>> = {}
  const radioTransitions: Record<string,number> = {}, rampTransitions: Record<string,number> = {}
  let airborneEntries = 0, postStartSurfaceEntries = 0, recycledInboundAirframes = 0, identityViolations = 0, standOverlapSamples = 0
  let authorizedStopSignals = 0, retiredCallsignReuses = 0
  const reusedCallsigns:{seed:string;id:string;time:number;previousRegistration:string;registration:string}[]=[]
  const authorizedStopExamples: {seed:string;time:number;callsign:string;phase:Phase;edge:string;limit:string}[] = []
  let minimumInitialStands = Infinity, maximumInitialStands = 0
  let nonEmptyStarts = 0, noArrivalShifts = 0, earliestInbound = Infinity, latestInbound = 0
  const earlyEnds: {seed:string;preset:Preset;time:number;incident:string}[] = []
  let min = Infinity, max = 0, maxAircraft = 0, slowestStepMs = 0
  const byType: Record<string, number> = {}
  const byPreset: Record<string, {shifts:number;movements:number;peakRate:number}> = {}
  const examples: {seed:string;preset:Preset;time:number;incident:string}[] = []
  for (let i = offset; i < offset + count; i++) {
    const seed = ('TWR' + i.toString(36).toUpperCase().padStart(5, '0')).slice(-8)
    const preset: Preset = peak ? 'calm' : (['calm', 'crosswind', 'front', 'fog'] as const)[i % 4]
    const sim = createSimulation({airport, seed, mode:'shift', difficulty:'ranked', duration, preset, traffic: peak ? 1.25 : 1}, {benchmark:!interactiveState})
    const previousStops=authorizedStopSignals
    let halfHour=0, finishedAt=0, firstInbound: number | null = null
    if (sim.state.aircraft.length) { nonEmptyStarts++; issue = true }
    let lastMovement = 0
    const previous = new Map<string,{phase:Phase;x:number;y:number;pending:boolean;radio:string|null;ramp:string|null}>()
    const airframes = new Map<string,{inbound:boolean;registration:string;livery:string;type:string;recycled:boolean}>()
    const stalledSince = new Map<string,number>(), reportedStops = new Set<string>()
    const record = (a:Aircraft) => {
      const inbound = a.kind === 'arrival' && a.z > 0
      airframes.set(a.id,{inbound,registration:a.registration,livery:a.livery,type:a.type,recycled:false})
      return inbound
    }
    for (const a of sim.state.aircraft) record(a)
    const initialStands = sim.state.aircraft.filter(a => a.state==='PARKED_AT_STAND').length
    minimumInitialStands = Math.min(minimumInitialStands, initialStands)
    maximumInitialStands = Math.max(maximumInitialStands, initialStands)
    let stall = false
    let lastTrace = -1
    let phaseTraces = 0
    for (let second = 0; second < duration * 60 + 4 && !sim.state.ended; second++) {
      play(sim)
      const before = performance.now()
      sim.step(1)
      const elapsed = performance.now() - before
      slowestStepMs = Math.max(slowestStepMs, elapsed)
      const state = sim.state
      if(state.time<=1800)halfHour=state.stats.movements
      if (process.argv.includes('--trace-ground') && second%90===0) {
        const flights = state.aircraft.filter(a=>a.kind==='departure').slice(0,8)
          .map(a=>({id:a.callsign,state:a.state,runway:a.runway,edge:a.edgeId,at:+a.edgeProgress.toFixed(1),limit:a.clearanceLimitNodeId,gs:+a.gs.toFixed(1),
            nearest:state.aircraft.filter(b=>b!==a&&b.z<5).map(b=>({id:b.callsign,state:b.state,edge:b.edgeId,node:b.nodeId,distance:Math.hypot(a.x-b.x,a.y-b.y)}))
              .sort((x,y)=>x.distance-y.distance).slice(0,3).map(x=>({...x,distance:+x.distance.toFixed(1)}))}))
        console.log(JSON.stringify({ground:{airport,seed,time:state.time,flights}}))
      }
      if (process.argv.includes('--trace')) {
        for (const event of state.stats.incidents.filter((item) => item.time > lastTrace && item.penalty >= 150)) {
          const involved = [event.callsign,event.text.split(' · ').at(-1),event.text.split(' with ').at(-1)]
          console.log(JSON.stringify({trace:{seed,time:event.time,incident:event.text,flights:state.aircraft.filter(a=>involved.includes(a.callsign)).map(({callsign,type,state,runway,assignedHeading,distance,z,pending})=>({callsign,type,state,runway,assignedHeading,distance,z,pending}))}}))
        }
        lastTrace = state.time
      }
      maxAircraft = Math.max(maxAircraft, state.aircraft.length)
      if (state.stats.movements !== lastMovement) {
        lastMovement = state.stats.movements; finishedAt = state.time
      }
      // A long movement drought under load is a heuristic signal, not proof of graph deadlock.
      if (state.aircraft.filter((a) => a.kind==='departure' && stoppedPhases.has(a.state)).length >= 4 && state.time - finishedAt > 360) stall = true
      const liveIds = new Set(state.aircraft.map(a=>a.id))
      if(liveIds.size!==state.aircraft.length){ identityViolations++; issue=true }
      for(const id of previous.keys())if(!liveIds.has(id)){
        previous.delete(id); stalledSince.delete(id); reportedStops.delete(id)
      }
      const parked = new Set<string>()
      for (const a of state.aircraft) {
        statesChecked++
        const last = previous.get(a.id)
        let registered = airframes.get(a.id)
        // A removed flight's original callsign can be assigned again. This is
        // only a new lifecycle after an observed absence and an airborne entry.
        if (registered && !last && a.kind==='arrival' && a.z>0 && second>0) {
          retiredCallsignReuses++
          if(reusedCallsigns.length<8)reusedCallsigns.push({seed,id:a.id,time:state.time,previousRegistration:registered.registration,registration:a.registration})
          registered=undefined
        }
        if (!registered) {
          if (record(a)) {
            airborneEntries++
            if (firstInbound === null) firstInbound = state.time
          }
          else { postStartSurfaceEntries++; issue = true }
        } else {
          if (registered.registration!==a.registration || registered.livery!==a.livery || registered.type!==a.type) {
            identityViolations++; issue = true
          }
          if (registered.inbound && !registered.recycled && a.kind==='departure') {
            registered.recycled = true; recycledInboundAirframes++
          }
        }
        if (a.state==='PARKED_AT_STAND' && a.stand) {
          if (parked.has(a.stand)) { standOverlapSamples++; issue = true }
          parked.add(a.stand)
        }
        if (a.radioStage && last?.radio !== a.radioStage) radioTransitions[a.radioStage] = (radioTransitions[a.radioStage] || 0) + 1
        if (a.rampStage && last?.ramp !== a.rampStage) rampTransitions[a.rampStage] = (rampTransitions[a.rampStage] || 0) + 1
        if (a.z===0 && a.authority && rollingPhases.has(a.state) && a.gs<=.01) {
          const began=stalledSince.get(a.id)??state.time
          stalledSince.set(a.id,began)
          if(state.time-began>=180&&!reportedStops.has(a.id)){
            authorizedStopSignals++; reportedStops.add(a.id)
            if(authorizedStopExamples.length<8)authorizedStopExamples.push({seed,time:state.time,callsign:a.callsign,phase:a.state,edge:a.edgeId,limit:a.clearanceLimitNodeId})
          }
        } else { stalledSince.delete(a.id); reportedStops.delete(a.id) }
        if (last?.phase !== a.state) {
          transitions[a.state] = (transitions[a.state] || 0) + 1
          if (process.argv.includes('--trace-surface') && phaseTraces < 50 && (stoppedPhases.has(a.state)||rollingPhases.has(a.state))) {
            phaseTraces++
            console.log(JSON.stringify({surface:{airport,seed,time:state.time,call:a.callsign,phase:a.state,authority:a.authority,node:a.nodeId,edge:a.edgeId,limit:a.clearanceLimitNodeId}}))
          }
        }
        if (stoppedPhases.has(a.state) && !a.authority && (!a.parkingBrake || Math.abs(a.gs) > .001)) {
          brakeViolations++; issue = true
        }
        if (rollingPhases.has(a.state) && a.z < .01 && a.gs > .001 && (!a.edgeId || !a.authority)) {
          offGraphMotion++; issue = true
        }
        if (last && last.phase === a.state && stoppedPhases.has(a.state) && !last.pending && !a.pending &&
          Math.hypot(a.x-last.x, a.y-last.y) > .001) {
          movementWithoutClearance++; issue = true
        }
        previous.set(a.id,{phase:a.state,x:a.x,y:a.y,pending:!!a.pending,radio:a.radioStage,ramp:a.rampStage})
        if (![a.x, a.y, a.z, a.heading, a.track, a.gs, a.ias, a.tas].every(Number.isFinite)) {
          finiteErrors++; issue = true
        }
      }
    }
    if (firstInbound === null) { noArrivalShifts++; issue = true }
    else { earliestInbound = Math.min(earliestInbound, firstInbound); latestInbound = Math.max(latestInbound, firstInbound) }
    if (sim.state.time + 1 < duration * 60) {
      aborted++
      if(earlyEnds.length < 8) earlyEnds.push({seed,preset,time:Math.floor(sim.state.time),incident:sim.state.stats.incidents.at(-1)?.text ?? 'unknown'})
    }
    const serious = sim.state.stats.incidents.filter((e) => e.penalty >= 150)
    if (serious.length) incidentShifts++
    for (const incident of serious) {
      const name = incident.text.split(' · ')[0].split(' with ')[0]
      byType[name] = (byType[name] || 0) + 1
      if (examples.length < 6) examples.push({seed,preset,time:Math.floor(incident.time),incident:incident.text})
    }
    if (details) console.log(JSON.stringify({shift:{seed,airport,preset,duration,peak,interactiveState,
      seconds:sim.state.time,firstInbound,movements:sim.state.stats.movements,firstHalfHour:halfHour,
      arrivals:sim.state.stats.arrivals,departures:sim.state.stats.departures,
      grade:sim.state.stats.grade,safety:sim.state.stats.safety,incidents:sim.state.stats.incidents.length,serious:serious.length,
      stall,stops:authorizedStopSignals-previousStops,
      activeAtEnd:[...stalledSince].filter(([,began])=>sim.state.time-began>=180).length
    }}))
    if (stall) holdStalls++
    const rate = sim.state.stats.movements / (duration / 60)
    const group = byPreset[preset] ??= {shifts:0,movements:0,peakRate:0}
    group.shifts++; group.movements += sim.state.stats.movements; group.peakRate = Math.max(group.peakRate,rate)
    min = Math.min(min, rate)
    max = Math.max(max, rate)
    movements += sim.state.stats.movements
    if (sim.state.weather.vmc) vms++
  }
  const airportSummary = {
    airport, shifts: count, offset, durationMinutes: duration, shiftsEndingVmc: vms,
    aircraftStateChecks: statesChecked, nonFiniteStates: finiteErrors, stoppedMovementViolations: movementWithoutClearance, offGraphMotion, brakeViolations, earlyEnds: aborted, earlyEndExamples: earlyEnds,
    seriousIncidentShifts: incidentShifts, movementStallSignals: holdStalls, seriousTypes: byType, examples, transitions,
    minimumInitialStands, maximumInitialStands, nonEmptyStarts, noArrivalShifts,
    firstInboundSeconds: { earliest: Number.isFinite(earliestInbound) ? earliestInbound : null, latest: latestInbound || null },
    airborneEntries, postStartSurfaceEntries, recycledInboundAirframes,
    identityViolations, retiredCallsignReuses, reusedCallsigns, standOverlapSamples, radioTransitions, rampTransitions, authorizedStopSignals, authorizedStopExamples,
    byPreset: Object.fromEntries(Object.entries(byPreset).map(([name,g]) => [name, {shifts:g.shifts, meanRate:+((g.movements / g.shifts) * (60 / duration)).toFixed(1), peakRate:g.peakRate}])),
    meanMovementsPerHour: +((movements / count) * (60 / duration)).toFixed(1),
    minMovementsPerHour: min, maxMovementsPerHour: max, maxTraffic: maxAircraft,
    slowestSimulatedSecondMs: +slowestStepMs.toFixed(1), elapsedSeconds: +((performance.now() - start) / 1000).toFixed(1),
  }
  console.log(JSON.stringify(airportSummary))
}
if (issue) process.exitCode = 1
