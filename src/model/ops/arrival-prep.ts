import type { Aircraft, GraphNode, Result } from '../types'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { spanLimit } from '../surface/rails'
import { syncTimetableStandAssigned } from './timetable'
import type { EngineContext, Flight } from '../engines/context'

const PRE_LANDING_STAND_PHASES = new Set<Aircraft['state']>(['APPROACH', 'FINAL', 'FLARE', 'HOLD_AFTER_VACATE'])
const EXIT_PREF_PHASES = new Set<Aircraft['state']>(['APPROACH', 'FINAL', 'ROLLOUT'])

/** Formats an operational stand description from graph metadata without hardcoded stand-prefix guesses. */
export function formatStandSummary(node?: GraphNode | null, fallbackId?: string): string {
  const id = node?.id ?? fallbackId ?? ''
  if (!id) return ''
  if (!node) return id
  if (node.terminalKind === 'CHARTER' || node.helipad) return `${id} (Charter & Heli)`
  if (node.terminalKind === 'CARGO') {
    return `${id} (Cargo${node.maxCode ? ` Code ${node.maxCode}` : ''})`
  }
  if (node.remoteOps) {
    return `${id} (Remote${node.maxCode ? ` Code ${node.maxCode}` : ''})`
  }
  if (node.marsGroup && node.maxCode === 'E') return `${id} (Code E MARS)`
  if (node.maxCode) return `${id} (Code ${node.maxCode})`
  return id
}

/** Lists compatible free stand IDs (excluding MARS-conflicting, buffered, or incompatible stands). */
export function getStandChoices(ctx: EngineContext, id: string): string[] {
  const a = ctx.s.aircraft.find(x => x.id === id)
  if (!a || a.kind !== 'arrival') return []
  const heli = isHeliType(a.type)
  const out: string[] = []
  for (const node of ctx.surface.servedStands) {
    if (heli && !node.helipad) continue
    if (!heli && node.helipad && a.livery !== 'SLV' && a.livery !== 'CHX' && a.livery !== 'HLI') continue
    if (node.terminalKind === 'CARGO' && a.livery !== 'FRT') continue
    if (node.maxCode && spanLimit(node) < a.span) continue
    const free = node.id === a.stand || ctx.engines.airportOps.standFree(node.id, a)
    if (!free) continue
    out.push(node.id)
  }
  return out.sort((x, y) => {
    const nx = ctx.surface.nodes.get(x)
    const ny = ctx.surface.nodes.get(y)
    const rx = ctx.airport.traffic.standAffinityRank(x, a.livery, a.wake === 'H' || a.wake === 'J')
    const ry = ctx.airport.traffic.standAffinityRank(y, a.livery, a.wake === 'H' || a.wake === 'J')
    if (rx !== ry) return rx - ry
    const sx = nx ? spanLimit(nx) : 0
    const sy = ny ? spanLimit(ny) : 0
    if (sx !== sy) return sx - sy
    return x.localeCompare(y)
  })
}

/** Instant ramp coordination stand reassignment (emits INTPH; triggers GSE auto-recall/re-dispatch). */
export function assignArrivalStand(ctx: EngineContext, id: string, standId: string): Result {
  if (ctx.s.ended) return { ok: false, message: 'Shift has ended.' }
  const a = ctx.s.aircraft.find(x => x.id === id)
  if (!a || a.kind !== 'arrival') return { ok: false, message: 'Stand reassignment applies to arrivals only.' }
  if (!PRE_LANDING_STAND_PHASES.has(a.state)) {
    return { ok: false, message: 'Stand can only be reassigned before landing or after vacating.' }
  }
  const target = standId.trim().toUpperCase()
  const node = ctx.surface.nodes.get(target)
  if (!node || (node.kind !== 'STAND' && !(node.kind === 'REMOTE_BAY' && node.remoteOps === true))) {
    return { ok: false, message: `Unknown or unserved stand ${target}.` }
  }
  if (a.stand === target) return { ok: true, message: `${a.callsign} already assigned ${target}.` }
  const heli = isHeliType(a.type)
  if (heli && !node.helipad) {
    return { ok: false, message: `${a.type} requires a helipad stand.` }
  }
  if (!heli && node.helipad && !['SLV', 'CHX', 'HLI'].includes(a.livery)) {
    return { ok: false, message: `Stand ${target} is reserved for charter and helicopter traffic.` }
  }
  if (node.terminalKind === 'CARGO' && a.livery !== 'FRT') {
    return { ok: false, message: `Stand ${target} is reserved for cargo operations.` }
  }
  if (node.maxCode && spanLimit(node) < a.span) {
    return { ok: false, message: `Stand ${target} too small for ${a.type}.` }
  }
  if (!ctx.engines.airportOps.standFree(target, a as Flight)) {
    return { ok: false, message: `Stand ${target} occupied, reserved, or blocked by MARS conflict.` }
  }
  a.stand = target
  syncTimetableStandAssigned(ctx.s, a as Flight, target)
  ctx.engines.comms.interphone(a as Flight, `Ramp updated stand assignment to ${formatStandSummary(node, target)}.`)
  return { ok: true, message: `${a.callsign} assigned stand ${target}.` }
}

/** Pre-stages arrival exit preference (`auto`, `early` rapid vacate, or `full` last safe exit). */
export function setArrivalExitPreference(
  ctx: EngineContext,
  id: string,
  mode: 'auto' | 'early' | 'full',
): Result {
  if (ctx.s.ended) return { ok: false, message: 'Shift has ended.' }
  const a = ctx.s.aircraft.find(x => x.id === id)
  if (!a || a.kind !== 'arrival') return { ok: false, message: 'Exit preference applies to arrivals only.' }
  if (isHeliType(a.type)) return { ok: false, message: 'Helicopters land direct to helipad.' }
  if (!EXIT_PREF_PHASES.has(a.state)) {
    return { ok: false, message: 'Exit preference is only available on approach, final, or rollout.' }
  }
  if (mode === 'early' && a.emergency === 'Hydraulic fault') {
    return { ok: false, message: 'Unable rapid exit with hydraulic fault — rolling to last safe exit.' }
  }
  a.exitMode = mode
  a.expedited = mode === 'early'
  if (mode !== 'early') (a as Flight).requestedExit = undefined
  if (a.state === 'ROLLOUT') (a as Flight).plannedExit = false
  const label = mode === 'early' ? 'early rapid exit' : mode === 'full' ? 'full-length rollout' : 'auto vacate'
  ctx.engines.comms.interphone(a as Flight, `Arrival exit preference set to ${label}.`)
  return { ok: true, message: `${a.callsign} exit mode: ${label}.` }
}
