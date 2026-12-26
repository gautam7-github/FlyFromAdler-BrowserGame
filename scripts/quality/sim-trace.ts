#!/usr/bin/env node
/**
 * Deterministic headless simulation trace slicer for deadlock & NaN debugging.
 * Replaces ad-hoc console.log instrumentation with compact, filtered state transitions.
 *
 * Usage:
 *   npm run trace -- --seed=s1 --airport=ALDER --to=300
 *   npm run trace -- --seed=s1 --airport=EGLL --from=60 --to=240 --filter=BAW --gse
 *   Flags: --seed=<s>, --airport=ALDER|EGLL, --preset=calm|crosswind|front|fog,
 *          --from=<sec>, --to=<sec>, --stuck=<sec>, --filter=<substr>,
 *          --gse, --max=<N>, --json
 */

import { createSimulation, type Airport, type Phase, type Preset } from '../../src/model/index'

function getArg(prefix: string): string | undefined {
  return process.argv.find(a => a.startsWith(`${prefix}=`))?.slice(prefix.length + 1)
}
function getNum(prefix: string, fallback: number): number {
  const raw = getArg(prefix)
  const n = raw !== undefined ? Number(raw) : NaN
  return Number.isFinite(n) && n >= 0 ? n : fallback
}

const seed = getArg('--seed') || 'trace-1'
const airport = (getArg('--airport') || 'ALDER') as Airport
const presetRaw = getArg('--preset') || 'calm'
const preset = (['calm', 'crosswind', 'front', 'fog'].includes(presetRaw) ? presetRaw : 'calm') as Preset
const fromSec = getNum('--from', 0)
const toSec = Math.max(fromSec + 1, getNum('--to', 180))
const stuckSec = getNum('--stuck', 60)
const maxLines = Math.max(5, getNum('--max', 80))
const filter = (getArg('--filter') || '').toUpperCase()
const trackGse = process.argv.includes('--gse')
const jsonMode = process.argv.includes('--json')

const sim = createSimulation({
  airport,
  mode: 'shift',
  difficulty: 'ranked',
  duration: 30,
  seed,
  preset,
  traffic: 6,
  emergencies: true
})

const watchStuck = new Set<Phase>([
  'HOLD_SHORT',
  'HOLD_POSITION',
  'HOLD_AFTER_VACATE',
  'LINE_UP',
  'READY_TO_TAXI',
  'PARKED_AT_STAND'
])

interface TrackedAc {
  phase: Phase
  ramp: string
  since: number
  callsign: string
  stallReported: boolean
}
const prevAc = new Map<string, TrackedAc>()
const prevGse = new Map<string, string>()
const events: { t: number; kind: string; id: string; msg: string }[] = []
const nanErrors: { t: number; kind: string; id: string; fields: string }[] = []
const stalls: { id: string; callsign: string; phase: string; dur: number; stand: string }[] = []

function matchFilter(...parts: (string | undefined)[]): boolean {
  if (!filter) return true
  return parts.some(p => p && p.toUpperCase().includes(filter))
}

const dt = 1 / 60
const totalTicks = Math.ceil(toSec * 60)
let prevIncidentCount = 0

for (let tick = 0; tick <= totalTicks; tick++) {
  if (tick > 0) sim.step(dt)
  // Sample state at 4 Hz for trace compactness (still stepping at full 60 Hz).
  if (tick % 15 !== 0) continue

  const s = sim.state
  const t = Number(s.time.toFixed(2))
  const inWindow = t >= fromSec && t <= toSec

  for (const a of s.aircraft) {
    const bad: string[] = []
    if (!Number.isFinite(a.x)) bad.push('x')
    if (!Number.isFinite(a.y)) bad.push('y')
    if (!Number.isFinite(a.z)) bad.push('z')
    if (!Number.isFinite(a.gs)) bad.push('gs')
    if (!Number.isFinite(a.heading)) bad.push('heading')
    if (bad.length && nanErrors.length < 30) {
      nanErrors.push({ t, kind: 'aircraft', id: a.callsign, fields: bad.join(',') })
    }

    const ramp = a.rampStage || ''
    const prev = prevAc.get(a.id)
    if (!prev) {
      prevAc.set(a.id, { phase: a.state, ramp, since: t, callsign: a.callsign, stallReported: false })
      if (inWindow && matchFilter(a.id, a.callsign, a.stand)) {
        events.push({ t, kind: 'spawn', id: a.callsign, msg: `${a.kind} ${a.state}${a.stand ? ` stand:${a.stand}` : ''}` })
      }
      continue
    }

    if (prev.phase !== a.state || (filter && prev.ramp !== ramp)) {
      if (inWindow && matchFilter(a.id, a.callsign, a.stand)) {
        const rampStr = prev.ramp !== ramp && ramp ? ` ramp:${ramp}` : ''
        events.push({ t, kind: 'phase', id: a.callsign, msg: `${prev.phase} -> ${a.state}${rampStr}` })
      }
      prev.phase = a.state
      prev.ramp = ramp
      prev.since = t
      prev.stallReported = false
    } else if (watchStuck.has(a.state) && !prev.stallReported && t - prev.since >= stuckSec) {
      prev.stallReported = true
      stalls.push({ id: a.id, callsign: a.callsign, phase: a.state, dur: Number((t - prev.since).toFixed(1)), stand: a.stand || '-' })
      if (inWindow && matchFilter(a.id, a.callsign, a.stand)) {
        events.push({ t, kind: 'stall', id: a.callsign, msg: `${a.state} for ${(t - prev.since).toFixed(1)}s${a.stand ? ` stand:${a.stand}` : ''}` })
      }
    }
  }

  if (trackGse && s.gse) {
    for (const v of s.gse.vehicles) {
      const bad: string[] = []
      if (!Number.isFinite(v.x)) bad.push('x')
      if (!Number.isFinite(v.y)) bad.push('y')
      if (!Number.isFinite(v.heading)) bad.push('heading')
      if (!Number.isFinite(v.speed)) bad.push('speed')
      if (bad.length && nanErrors.length < 30) {
        nanErrors.push({ t, kind: 'gse', id: v.id, fields: bad.join(',') })
      }
      const prevState = prevGse.get(v.id)
      if (prevState !== v.state) {
        if (prevState !== undefined && inWindow && matchFilter(v.id, v.standId, v.flightId, v.kind)) {
          events.push({ t, kind: 'gse', id: v.id, msg: `${v.kind} ${prevState} -> ${v.state}${v.standId ? ` stand:${v.standId}` : ''}` })
        }
        prevGse.set(v.id, v.state)
      }
    }
  }

  if (s.stats.incidents.length > prevIncidentCount) {
    for (let i = prevIncidentCount; i < s.stats.incidents.length; i++) {
      const inc = s.stats.incidents[i]
      if (inWindow && matchFilter(inc.callsign, inc.text)) {
        events.push({ t, kind: 'incident', id: inc.callsign, msg: `${inc.text} (${inc.penalty})` })
      }
    }
    prevIncidentCount = s.stats.incidents.length
  }
}

const final = sim.state
const summary = {
  airport,
  seed,
  preset,
  window: `${fromSec}..${toSec}s`,
  aircraft: final.aircraft.length,
  movements: final.stats.movements,
  goArounds: final.stats.goArounds,
  incidents: final.stats.incidents.length,
  nanErrors: nanErrors.length,
  stalls: stalls.length,
  eventsTotal: events.length
}

if (jsonMode) {
  console.log(JSON.stringify({ summary, nanErrors, stalls, events: events.slice(0, maxLines) }, null, 2))
} else {
  console.log(`TRACE ${airport} seed=${seed} preset=${preset} t=${fromSec}..${toSec}s | ac:${summary.aircraft} mov:${summary.movements} ga:${summary.goArounds} inc:${summary.incidents} nan:${summary.nanErrors} stalls:${summary.stalls}`)
  if (nanErrors.length) {
    console.log(`NaN/Inf (${nanErrors.length}):`)
    for (const e of nanErrors.slice(0, 10)) console.log(`  t=${e.t}s ${e.kind} ${e.id} bad=[${e.fields}]`)
  }
  const shown = events.slice(0, maxLines)
  for (const ev of shown) {
    console.log(`  ${ev.t.toFixed(1).padStart(6)}s [${ev.kind.padEnd(8)}] ${ev.id.padEnd(10)} ${ev.msg}`)
  }
  if (events.length > maxLines) {
    console.log(`  ... +${events.length - maxLines} more events (narrow with --from/--to/--filter or raise --max)`)
  }
}

sim.dispose?.()
process.exit(nanErrors.length > 0 ? 1 : 0)
