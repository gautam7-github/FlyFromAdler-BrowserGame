import type { Radio } from '../types'
import { KT, NM, lateral, range } from '../flight/physics'
import { radioTick } from '../ops/operations'
import { heavy, inbound, type CommsEngine, type EngineContext, type Flight } from './context'

export function createCommsEngine(ctx: EngineContext): CommsEngine {
  function emit(row: Radio) {
    const s = ctx.s
    s.radio.push(row)
    if (s.radio.length > 180) s.radio.shift()
    if (!ctx.bench) {
      s.transcript.push(row)
      if (s.transcript.length > 8000) s.transcript.splice(0, 500)
    }
  }

  function log(from: string, text: string, level: Radio['level'] = 'info', peer = false) {
    const s = ctx.s
    const a = s.aircraft.find(x => x.callsign === from)
    const row: Radio = { time: s.time, channel: 'TWR', from, text, level, peer, aircraftId: a?.id }
    // t=0 contains pre-shift call history, not a burst of live transmissions.
    if (!s.time || ['ATIS', 'SYSTEM', 'STCA', 'LLWAS'].includes(from)) {
      emit(row)
      return
    }
    if (s.calls.some(c => c.from === from && c.text === text)) return
    if (peer && level === 'alert') s.calls.unshift(row)
    else s.calls.push(row)
  }

  function interphone(a: Flight, text: string) {
    emit({ time: ctx.s.time, channel: 'INTPH', from: a.callsign, aircraftId: a.id, text, level: 'info' })
  }

  function cockpit(a: Flight) {
    const s = ctx.s
    if (!a.mechanical || s.time < a.mechanicalUntil) return { ok: true }
    if (a.mechanical === 'STABILISING') {
      ctx.engines.airportOps.mechanical(a, 'TOGA', a.spoolDuration - 2)
      return { ok: true }
    }
    ctx.engines.airportOps.mechanical(a, '')
    if (a.authority) a.parkingBrake = false
    return { ok: true }
  }

  function pilotAwareness() {
    const s = ctx.s
    const approaching = s.aircraft.filter(inbound).sort((a, b) => a.distance - b.distance)
    for (let i = 0; i < approaching.length; i++) {
      const a = approaching[i],
        lead = approaching[i - 1]
      if (lead && a.runway && lead.runway && !a.calledTraffic && s.weather.vmc && range(a, lead) < 5 * NM && a.distance < 10 * NM) {
        a.calledTraffic = true
        log(
          a.callsign,
          lead.callsign + ' in sight, ' + (a.runway === lead.runway ? 'following on final.' : 'parallel approach.'),
          'info',
          true
        )
      }
      const wake = s.wakes.some(e => {
        const age = s.time - e.time
        if (!heavy(e.wake) || age < 0 || age > 120) return false
        const r = ctx.engines.weather.runIfAssigned(e.runway),
          target = ctx.engines.weather.runIfAssigned(a.runway)
        if (!r || !target) return false
        if (Math.cos(r.heading - target.heading) < 0.99) return false
        // Decaying wake transported downwind through the parallel approach corridor.
        const drift = -r.crosswind * KT * age,
          strength = Math.exp(-age / (e.wake === 'J' ? 90 : 65))
        return strength > 0.2 && Math.abs(lateral(r, target.threshold) - drift) < 45 + age * 0.85
      })
      const building =
        ctx.uk && a.runway === '27L' && s.weather.windSpeed > 20 && s.weather.windDir >= 200 && s.weather.windDir <= 265
      if (!a.reported && a.distance < 4 * NM && (s.weather.shear > 0 || wake || building)) {
        a.reported = true
        log(
          a.callsign,
          'PIREP: ' +
            (s.weather.shear > 0 ? 'wind shear' : building ? 'building turbulence' : 'drifting wake') +
            ' on final. Recommend five knots extra for following traffic.',
          'warning',
          true
        )
        const next = approaching[i + 1]
        if (next) next.approachMargin = 5
        else s.pendingMargin = true
      }
    }
    for (const a of s.aircraft) {
      if (a.gaveWay || a.authority !== 'TAXI_ROUTE' || a.gs !== 0 || a.mechanical || a.turnUntil > s.time) continue
      const peer = s.aircraft.find(
        b =>
          b !== a &&
          b.z === 0 &&
          range(a, b) < 125 &&
          (b.state === 'PUSHING_BACK' || b.state === 'TAXI_IN' || b.state === 'TAXI_OUT')
      )
      if (peer) {
        a.gaveWay = true
        log(
          a.callsign,
          peer.callsign + ", we'll hold short of " + (peer.stand ? 'stand ' + peer.stand : 'the junction') + ' until you clear.',
          'info',
          true
        )
      }
    }
  }

  function acceptHeard(a: Flight) {
    // A misheard heading or valid new assignment can be followed. A mismatched
    // physical runway clearance (land, cross, launch) never obtains authority.
    const act = a.pending,
      text = a.readbackError ?? ''
    if (act !== 'heading' && act !== 'assign') return false
    if (act === 'heading') {
      const n = Number(/turn heading (\d+)/i.exec(text)?.[1])
      if (!Number.isInteger(n) || n < 1 || n > 360 || (a.state !== 'CLIMB_OUT' && a.state !== 'GO_AROUND')) return false
      a.argument = n
    } else {
      const q = /runway (\d+)( Left| Right)?/i.exec(text)
      if (!q) return false
      const r = q[1].padStart(2, '0') + (q[2]?.trim()[0] ?? '')
      if (ctx.engines.session.veto(a, 'assign', r)) return false
      a.argument = r
    }
    log(a.callsign, 'Incorrect readback was not corrected; flying the heard instruction.', 'warning')
    a.readbackError = undefined
    a.radioStage = null
    a.radioUntil = 0
    ctx.engines.session.execute(a)
    return true
  }

  function tickRadio() {
    const s = ctx.s
    radioTick<Flight>(
      s,
      ctx.engines.session.rand,
      emit,
      ctx.engines.session.execute,
      ctx.o.difficulty === 'practice' ? undefined : s.seed,
      a => {
        a.pendingRoute = undefined
        a.reservedHold = ''
        a.reservedStand = ''
        a.conditional = undefined
      },
      acceptHeard
    )
  }

  return { emit, log, interphone, cockpit, pilotAwareness, acceptHeard, tickRadio }
}
