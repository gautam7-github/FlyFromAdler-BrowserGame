import type { Result, Runway, Weather } from '../types'
import { DEG, NM, clamp, delta, makeRunways, metar, norm, toward } from '../flight/physics'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { significantAtis, weatherSensors } from '../flight/arrival'
import { migrateQueuesOnConfigChange } from '../ops/arrival-queue'
import { planCourse } from '../ops/planning'
import { crossing, fail, inbound, occupying, ok, type EngineContext, type WeatherEngine } from './context'

export const WEATHER_DRIFT_BOUNDS = {
  windMinKt: 2,
  windMaxKt: 32,
  qnhMinHpa: 990,
  qnhMaxHpa: 1034,
  ceilingMinFt: 90,
  ceilingMaxFt: 8500,
  visMinM: 220,
  visMaxM: 16093,
} as const

export function frontTargetDir(isUk: boolean, reverse: boolean): number {
  return isUk ? (reverse ? 250 : 83) : reverse ? 276 : 132
}

export function createWeatherEngine(ctx: EngineContext, initialReverse: boolean): WeatherEngine {
  // Reciprocal directions share a physical strip even when not part of
  // the preferred traffic flow. The weather vector is always live.
  const alternates = [
    ...makeRunways(ctx.o.airport, true, !!ctx.o.maintenance),
    ...makeRunways(ctx.o.airport, false, !!ctx.o.maintenance),
  ]

  function alternateRunway(id: string): Runway {
    const s = ctx.s
    const r = alternates.find(x => x.id === id)!
    if (!r) return r
    const primary = s.runways.find(x => x.reciprocal === id)
    if (primary) {
      r.wake = primary.wake
      r.status = primary.status
      r.active = primary.active
    }
    const d = (s.weather.windDir + s.variation) * DEG - r.heading
    r.headwind = s.weather.windSpeed * Math.cos(d)
    r.crosswind = s.weather.windSpeed * Math.sin(d)
    return r
  }

  function run(id: string): Runway {
    return ctx.s.runways.find(r => r.id === id) ?? alternateRunway(id)
  }

  function runIfAssigned(id: string): Runway | undefined {
    if (!id) return undefined
    return ctx.s.runways.find(r => r.id === id) ?? (alternates.find(x => x.id === id) ? alternateRunway(id) : undefined)
  }

  function runwayChoices(id: string): string[] {
    const s = ctx.s
    const a = s.aircraft.find(x => x.id === id)
    if (!a || s.ended || a.returning || a.crossRunway) return []
    if (
      a.kind === 'arrival'
        ? !['APPROACH', 'FINAL', 'GO_AROUND'].includes(a.state)
        : !['READY_TO_TAXI', 'PARKED_AT_STAND', 'PUSHING_BACK', 'HOLD_POSITION', 'HOLD_SHORT', 'TAXI_OUT'].includes(a.state)
    ) {
      return []
    }
    const open = s.runways.filter(r => r.active !== 'CLOSED')
    return [...open.map(r => r.id), ...open.map(r => r.reciprocal)]
  }

  function refreshWeather(change = false) {
    const s = ctx.s
    const w = s.weather
    const seedRvr = ctx.o.weather?.rvr
    if (!s.publishedWeather && !s.rvrOverride && seedRvr?.length === 3 && seedRvr.every(v => Number.isFinite(v) && v >= 0)) {
      s.rvrOverride = seedRvr.slice()
    }
    Object.assign(w, weatherSensors(w, s.rvrOverride))
    w.vmc = !w.lvp && w.visibility >= (ctx.uk ? 5000 : 8046) && w.ceiling >= (ctx.uk ? 1500 : 3500)
    const published = s.publishedWeather
    const update = change || !published || s.time - (s.atisAt ?? 0) >= 3600 || significantAtis(published, w)
    if (update) {
      if (published) w.atis = String.fromCharCode(((w.atis.charCodeAt(0) - 64) % 26) + 65)
      s.atisAt = s.time
      s.publishedWeather = { ...w, rvr: [...w.rvr] }
      if (published && !change) ctx.engines.comms.log('ATIS', 'Information ' + w.atis + ' · conditions updated.')
    }
    w.metar = metar(s.airport, w, s.zulu)
    s.config = (s.maintenance ? 'Single-Rwy ' : '') + (s.runways.filter(r => r.active !== 'CLOSED').map(r => r.id).join('/') || 'CLOSED')
    ctx.engines.safety.status()
    const isFaa = ctx.airport.meta.phraseology === 'FAA'
    const turning = s.front && s.reverse === initialReverse
    const opposite = makeRunways(ctx.o.airport, !s.reverse, false)
    const oppositeValid = opposite.every(
      r =>
        (r.active !== 'ARR' && r.active !== 'MIX') ||
        w.windSpeed * Math.cos((w.windDir + s.variation) * DEG - r.heading) >= -10,
    )
    const tailwindNow = s.runways.some(r => (r.active === 'ARR' || r.active === 'MIX') && r.headwind < -10)
    const need =
      (turning && oppositeValid) ||
      (tailwindNow && oppositeValid) ||
      (isFaa && !s.reverse && w.windDir >= 100 && w.windDir <= 160 && w.windSpeed > 12 && oppositeValid)
    if (need && !s.changeRequired) {
      s.changeRequired = true
      s.changeIn = 180
      s.stateChange = s.time
      ctx.engines.comms.log('ATIS', 'Runway change advised. Drain final inside 6 NM and hold departures.', 'warning')
      ctx.engines.safety.alert('RUNWAY CHANGE ADVISED')
    }
    if (!need && s.changeRequired) {
      s.changeRequired = false
      s.changeIn = 0
    }
    if (s.changeRequired) {
      s.changeIn = Math.max(0, 180 - (s.time - s.stateChange))
    }
  }

  function evolve() {
    const s = ctx.s
    const w = s.weather
    const rand = ctx.engines.session.rand
    if (ctx.o.preset === 'front' && !s.front && s.time >= (s.duration || 1800) * 0.4) {
      s.front = true
      s.targetDir = frontTargetDir(ctx.uk, s.reverse)
      s.targetWind = 19
      s.targetCeiling = 1700
      s.targetVisibility = 4800
      w.surface = 'WET'
      ctx.engines.comms.log('ATIS', 'Weather front moving in — rain picking up and a wind shift is on the way.', 'warning')
      refreshWeather(true)
    }
    if (s.time >= s.nextWeather && ctx.o.mode !== 'sandbox' && (ctx.o.mode === 'endless' || ctx.o.duration >= 30)) {
      s.targetDir = norm(s.targetDir + rand() * 22 - 11)
      s.targetWind = clamp(s.targetWind + rand() * 8 - 4, WEATHER_DRIFT_BOUNDS.windMinKt, WEATHER_DRIFT_BOUNDS.windMaxKt)
      s.targetPressure = clamp(s.targetPressure + rand() * 4 - 2, WEATHER_DRIFT_BOUNDS.qnhMinHpa, WEATHER_DRIFT_BOUNDS.qnhMaxHpa)
      s.targetCeiling = clamp(s.targetCeiling + (rand() - 0.5) * 1550, WEATHER_DRIFT_BOUNDS.ceilingMinFt, WEATHER_DRIFT_BOUNDS.ceilingMaxFt)
      s.targetVisibility = clamp(s.targetVisibility + (rand() - 0.5) * 1600, WEATHER_DRIFT_BOUNDS.visMinM, WEATHER_DRIFT_BOUNDS.visMaxM)
      s.nextWeather = s.time + 180 + 150 * rand()
      if (!s.front && !w.lvp && rand() < 0.18) w.surface = w.surface === 'WET' ? 'DAMP' : 'WET'
      refreshWeather()
    }
    if (ctx.o.difficulty === 'hardcore' && s.time >= s.stormAt && ['WET', 'CONTAMINATED'].includes(w.surface)) {
      w.shear = 90
      s.stormAt = s.time + 420
      ctx.engines.comms.log('LLWAS', 'Wind shear alert, delay departures.', 'alert')
      ctx.engines.safety.alert('WIND SHEAR')
    } else {
      w.shear = Math.max(0, w.shear - 1)
    }
    const prev = w.lvp,
      prevV = w.vmc
    s.baseDir = norm(s.baseDir + clamp(delta((s.targetDir - s.baseDir) * DEG) / DEG, -1.2, 1.2))
    s.baseWind = toward(s.baseWind, s.targetWind, 0.18)
    w.windDir = Math.round(s.baseDir) % 360
    if (w.gust > s.baseWind) {
      const gust = (t: number) => {
        const n = Math.floor(t),
          f = t - n,
          u = f * f * f * (f * (f * 6 - 15) + 10)
        const slope = (k: number) => ((Math.imul(k + ctx.o.seed.charCodeAt(0), 0x9e3779b9) >>> 7) & 1 ? 1 : -1)
        return (1 - u) * slope(n) * f + u * slope(n + 1) * (f - 1)
      }
      w.windSpeed = Math.round(s.baseWind + (w.gust - s.baseWind) * clamp(0.5 + gust(s.time / 13) + 0.35 * gust(s.time / 4), 0, 1))
    } else {
      w.windSpeed = Math.round(s.baseWind)
    }
    w.ceiling = toward(w.ceiling, s.targetCeiling, 12)
    w.visibility = toward(w.visibility, s.targetVisibility, 30)
    w.pressure = toward(w.pressure, s.targetPressure, 0.01)
    refreshWeather()
    if (s.changeRequired && s.changeIn <= 0 && !s.ended) {
      const clear = !s.aircraft.some(
        a => occupying(a) || a.pending !== null || crossing(a) || a.state === 'PUSHING_BACK' || (inbound(a) && !isHeliType(a.type) && a.distance < 6 * NM),
      )
      if (clear && !(s.front && s.reverse === initialReverse && s.time - s.stateChange < 55)) {
        changeConfiguration()
      }
    }
    if (w.lvp !== prev || prevV !== w.vmc) {
      ctx.engines.comms.log(
        'ATIS',
        w.lvp ? 'Low visibility procedures are now in force.' : w.vmc ? 'Visual approaches are now available.' : 'Instrument approaches are now in force.',
        'warning'
      )
    }
  }

  function configureWeather(p: Partial<Weather>): Result {
    if (ctx.o.mode !== 'sandbox') return fail('Weather editing is available in Sandbox.')
    const s = ctx.s
    const w = s.weather
    if (Number.isFinite(p.windSpeed)) s.targetWind = s.baseWind = w.windSpeed = clamp(p.windSpeed!, 0, 65)
    if (Number.isFinite(p.windDir)) s.targetDir = s.baseDir = w.windDir = norm(p.windDir!)
    if (Number.isFinite(p.ceiling)) s.targetCeiling = w.ceiling = clamp(p.ceiling!, 0, 30000)
    if (Number.isFinite(p.visibility)) s.targetVisibility = w.visibility = clamp(p.visibility!, 30, 60000)
    if (Number.isFinite(p.temperature)) w.temperature = clamp(p.temperature!, -5, 40)
    if (Number.isFinite(p.pressure)) s.targetPressure = w.pressure = clamp(p.pressure!, 940, 1070)
    if (Number.isFinite(p.gust)) w.gust = clamp(p.gust!, 0, 90)
    if (p.surface && ['DRY', 'DAMP', 'WET', 'CONTAMINATED'].includes(p.surface)) w.surface = p.surface
    if (p.rvr?.length === 3 && p.rvr.every(v => Number.isFinite(v) && v >= 0)) s.rvrOverride = p.rvr.map(v => clamp(v, 0, 60000))
    else if (p.rvr?.length === 0) s.rvrOverride = undefined
    if (Number.isFinite(p.shear)) {
      w.shear = clamp(p.shear!, 0, 120)
      if (w.shear) {
        ctx.engines.comms.log('LLWAS', 'Wind shear alert. Expect go-arounds.', 'alert')
        ctx.engines.safety.alert('WIND SHEAR')
      }
    }
    refreshWeather(true)
    ctx.engines.comms.log('ATIS', w.metar)
    return ok('ATIS ' + w.atis)
  }

  function changeConfiguration(): Result {
    const s = ctx.s
    if (s.ended) return fail('Shift ended.')
    if (s.front && s.reverse === initialReverse && s.time - s.stateChange < 55) {
      return fail('Runway change in progress. Let the wind shift and drain traffic.')
    }
    if (
      ctx.airport.meta.phraseology === 'FAA' &&
      s.aircraft.some(
        a =>
          a.runway === '28R' &&
          ((a.nodeId.startsWith('28R:') && a.nodeId.endsWith(':clear')) ||
            a.clearanceLimitNodeId === '28L:F:CROSS' ||
            (a.state === 'HOLD_POSITION' &&
              (ctx.surface.edges.get(a.edgeId)?.target === 'F:approach' || ctx.surface.edges.get(a.edgeId)?.target === '28L:F:CROSS')))
      )
    ) {
      return fail('Clear inbound traffic through the 28L crossing first.')
    }
    if (
      s.aircraft.some(
        a => occupying(a) || a.pending !== null || crossing(a) || a.state === 'PUSHING_BACK' || (inbound(a) && !isHeliType(a.type) && a.distance < 6 * NM)
      )
    ) {
      return fail('Drain final inside 6 NM, clear runway traffic and crossings first.')
    }
    const next = s.maintenance ? false : !s.reverse
    const strips = makeRunways(ctx.o.airport, next, false)
    if (
      strips.some(
        r => (r.active === 'ARR' || r.active === 'MIX') && s.weather.windSpeed * Math.cos((s.weather.windDir + s.variation) * DEG - r.heading) < -10
      )
    ) {
      return fail('Reciprocal runway has excessive tailwind.')
    }
    const prevRunways = s.runways
    s.reverse = next
    s.maintenance = false
    s.runways = strips
    s.changeRequired = false
    s.changeIn = 0
    for (const a of s.aircraft) {
      const r = ctx.engines.session.selectRunway(a)
      const prevR = prevRunways.find(x => ctx.engines.safety.physical(x, a.runway)) ?? r
      if (inbound(a)) {
        if (a.runway && !isHeliType(a.type)) {
          const course = planCourse(a, prevR, r, s.weather)
          a.fms = course
          a.runway = r.id
          a.cleared = false
          a.distance = course.length + course.final
        } else if (a.runway) {
          a.runway = r.id
        }
      } else if (a.kind === 'departure' && !a.returning && a.z === 0) {
        if (a.state === 'TAXI_OUT' || a.state === 'HOLD_SHORT') {
          a.amendment = undefined
          a.reservedHold = ''
          a.lvpHold = undefined
          ctx.engines.airportOps.mechanical(a, '')
          const oldPhase = a.state
          ctx.engines.surface.resetAuthority(a)
          ctx.engines.session.setPhase(a, oldPhase === 'TAXI_OUT' ? 'HOLD_POSITION' : 'READY_TO_TAXI')
          ctx.engines.comms.log(a.callsign, 'Holding position. Request taxi for the new runway.')
        }
        a.routeDestination = ''
        ctx.engines.departures.assignDeparture(a, r)
      } else {
        const match = strips.find(x => x.reciprocal === a.runway)
        a.runway = match?.id || r.id
      }
    }
    migrateQueuesOnConfigChange(s, s.runways)
    refreshWeather(true)
    ctx.engines.comms.log('ATIS', 'Runway configuration changed: ' + s.config + '. Confirm all arrival clearances.', 'success')
    return ok('Active: ' + s.config)
  }

  function setRunwayMode(runwayId: string, mode: Runway['active']): Result {
    const s = ctx.s
    if (s.ended) return fail('Session ended.')
    const r = s.runways.find(x => x.id === runwayId)
    if (!r) return fail('Unknown runway ' + runwayId + '.')
    if (r.active === mode) return ok('Runway ' + r.id + ' is already ' + mode + '.')
    if (mode === 'MIX' && s.runways.some(x => x.id !== r.id && x.active === 'MIX')) {
      return fail('Mixed mode cannot run on both parallel runways at once. Switch the other runway to ARR, DEP, or CLOSED first.')
    }
    const nextStrips = s.runways.map(x => (x.id === r.id ? { ...x, active: mode } : x))
    if (!nextStrips.some(x => x.active !== 'CLOSED')) return fail('At least one runway must remain open.')
    if (
      (mode === 'CLOSED' || mode === 'DEP') &&
      !nextStrips.some(x => x.active === 'ARR' || x.active === 'MIX') &&
      s.aircraft.some(a => inbound(a) && !isHeliType(a.type))
    ) {
      return fail('Keep at least one arrival runway open while inbound flights remain active.')
    }
    if (
      (mode === 'CLOSED' || mode === 'ARR') &&
      !nextStrips.some(x => x.active === 'DEP' || x.active === 'MIX') &&
      s.aircraft.some(a => a.kind === 'departure' && a.z === 0 && a.state !== 'HANDED_OFF')
    ) {
      return fail('Keep at least one departure runway open while departures remain active.')
    }
    if (mode === 'CLOSED') {
      const busy = s.aircraft.some(
        a =>
          ctx.engines.safety.physical(r, a.state === 'CROSSING_RWY' ? a.crossRunway : a.runway) &&
          (occupying(a) || (inbound(a) && a.distance < 3 * NM))
      )
      if (busy) return fail('Clear traffic off runway ' + r.id + ' (and short final inside 3 NM) before closing it.')
    }
    r.active = mode
    migrateQueuesOnConfigChange(s, s.runways)
    refreshWeather(true)
    const label = mode === 'CLOSED' ? 'closed' : mode === 'ARR' ? 'arrival only' : mode === 'DEP' ? 'departure only' : 'mixed operations'
    ctx.engines.comms.log('ATIS', 'Runway ' + r.id + ' is now ' + label + '.', mode === 'CLOSED' ? 'warning' : 'success')
    return ok('Runway ' + r.id + ' · ' + label)
  }

  function setRunwayDirection(runwayId: string, targetId: string): Result {
    const s = ctx.s
    if (s.ended) return fail('Session ended.')
    const idx = s.runways.findIndex(x => x.id === runwayId)
    if (idx < 0) return fail('Unknown runway ' + runwayId + '.')
    const current = s.runways[idx]
    if (current.id === targetId) return ok('Runway already set to ' + targetId + '.')
    if (current.reciprocal !== targetId) return fail(targetId + ' is not the opposite end of ' + current.id + '.')
    const busy = s.aircraft.some(
      a =>
        ctx.engines.safety.physical(current, a.state === 'CROSSING_RWY' || a.pending === 'cross' || crossing(a) ? a.crossRunway : a.runway) &&
        (occupying(a) || a.pending !== null || crossing(a) || a.state === 'PUSHING_BACK' || (inbound(a) && !isHeliType(a.type) && a.distance < 6 * NM))
    )
    if (busy) return fail('Clear traffic on runway ' + current.id + ' (and final inside 6 NM / pending clearances) before reversing it.')
    const template = alternates.find(x => x.id === targetId)
    if (!template) return fail('Runway data unavailable for ' + targetId + '.')
    const headwind = s.weather.windSpeed * Math.cos((s.weather.windDir + s.variation) * DEG - template.heading)
    const maxTailwind = s.weather.surface === 'DRY' ? 15 : 10
    if (headwind < -maxTailwind) return fail('Unable ' + targetId + ' — tailwind is ' + Math.round(-headwind) + ' kt (' + maxTailwind + ' kt limit).')
    const flipped: Runway = { ...structuredClone(template), active: current.active, status: current.active === 'CLOSED' ? 'CLOSED' : 'FREE' }
    s.runways[idx] = flipped
    s.reverse = s.runways.every((r, i) => r.id === ctx.airport.data.strips[i]?.[1]?.id)
    for (const a of s.aircraft) {
      if (!ctx.engines.safety.physical(current, a.runway)) continue
      if (inbound(a)) {
        if (!isHeliType(a.type)) {
          const course = planCourse(a, current, flipped, s.weather)
          a.fms = course
          a.runway = flipped.id
          a.cleared = false
          a.distance = course.length + course.final
        } else {
          a.runway = flipped.id
        }
      } else if (a.kind === 'departure' && !a.returning && a.z === 0) {
        if (a.state === 'TAXI_OUT' || a.state === 'HOLD_SHORT') {
          a.amendment = undefined
          a.reservedHold = ''
          a.lvpHold = undefined
          ctx.engines.airportOps.mechanical(a, '')
          const oldPhase = a.state
          ctx.engines.surface.resetAuthority(a)
          ctx.engines.session.setPhase(a, oldPhase === 'TAXI_OUT' ? 'HOLD_POSITION' : 'READY_TO_TAXI')
          ctx.engines.comms.log(a.callsign, 'Holding position. Request taxi for runway ' + flipped.id + '.')
        }
        a.routeDestination = ''
        ctx.engines.departures.assignDeparture(a, flipped)
      } else {
        a.runway = flipped.id
      }
    }
    migrateQueuesOnConfigChange(s, s.runways)
    refreshWeather(true)
    ctx.engines.comms.log('ATIS', 'Runway ' + current.id + ' reversed — now operating as runway ' + flipped.id + '.', 'success')
    return ok('Active runway end: ' + flipped.id)
  }

  return { run, runIfAssigned, alternateRunway, runwayChoices, refreshWeather, evolve, configureWeather, changeConfiguration, setRunwayMode, setRunwayDirection }
}
