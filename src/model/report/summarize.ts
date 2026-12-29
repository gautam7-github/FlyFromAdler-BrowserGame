// Match Event Report — pure read-only selectors, narrative summary, and grade-gate math.
// Shared by telemetry export, shift history, Debrief UI, and live in-shift panel.
import type { Incident, Stats } from '../types'
import type {
  BottleneckKind,
  DecisionRecord,
  FlightScoreLine,
  MatchReport,
  ScoreEvent,
  ScoreReason,
} from './types'

export const SCORE_REASON_LABELS: Record<ScoreReason, string> = {
  movement: 'Movement cleared',
  priorityMovement: 'Priority movement',
  rapidExit: 'Rapid exit bonus',
  crossing: 'Runway crossing',
  timelyHandoff: 'Timely handoff',
  lateHandoff: 'Late departure handoff',
  departureDelay: 'Departure delay',
  goAround: 'Go-around',
  fuelDiverted: 'Diverted on fuel',
  lineUpExcess: 'Line-up over 120 s',
  runwayExcursion: 'Runway excursion',
  runwayIncursion: 'Runway incursion',
  collision: 'Collision',
  wakeViolation: 'Wake violation',
  lossOfSeparation: 'Loss of separation',
  other: 'Other adjustment',
}

export const BOTTLENECK_LABELS: Record<BottleneckKind, string> = {
  RUNWAY: 'Runway saturation',
  STANDS: 'Stand capacity',
  TAXI: 'Taxi congestion',
  ARRIVAL_STACK: 'Arrival queue',
  WEATHER_LVP: 'Weather / LVP',
  TURNAROUND: 'Departure delay',
  BALANCED: 'Balanced flow',
}

export interface ReasonGroup {
  reason: ScoreReason
  label: string
  count: number
  total: number
}

export interface ScoreBreakdown {
  net: number
  gainTotal: number
  lossTotal: number
  safetyDelta: number
  gains: ReasonGroup[]
  losses: ReasonGroup[]
  topGains: ScoreEvent[]
  topLosses: ScoreEvent[]
}

export function topDrivers(report: MatchReport, limit = 5): { gains: ScoreEvent[]; losses: ScoreEvent[] } {
  const gains: ScoreEvent[] = []
  const losses: ScoreEvent[] = []
  for (const e of report.events) {
    if (e.delta >= 0) gains.push(e)
    else losses.push(e)
  }
  gains.sort((a, b) => b.delta - a.delta || b.at - a.at)
  losses.sort((a, b) => a.delta - b.delta || b.at - a.at)
  return { gains: gains.slice(0, limit), losses: losses.slice(0, limit) }
}

export function summarizeScoreBreakdown(report: MatchReport): ScoreBreakdown {
  const gainMap = new Map<ScoreReason, ReasonGroup>()
  const lossMap = new Map<ScoreReason, ReasonGroup>()
  for (const e of report.events) {
    const map = e.delta >= 0 ? gainMap : lossMap
    const prev = map.get(e.reason)
    if (prev) {
      prev.count += 1
      prev.total += e.delta
    } else {
      map.set(e.reason, {
        reason: e.reason,
        label: SCORE_REASON_LABELS[e.reason] ?? e.label,
        count: 1,
        total: e.delta,
      })
    }
  }
  const gains = [...gainMap.values()].sort((a, b) => b.total - a.total || a.label.localeCompare(b.label))
  const losses = [...lossMap.values()].sort((a, b) => a.total - b.total || a.label.localeCompare(b.label))
  const drivers = topDrivers(report, 6)
  return {
    net: report.totals.score,
    gainTotal: report.totals.gainTotal,
    lossTotal: report.totals.lossTotal,
    safetyDelta: report.totals.safetyDelta,
    gains,
    losses,
    topGains: drivers.gains,
    topLosses: drivers.losses,
  }
}

export type FlightFilter = 'all' | 'arrival' | 'departure' | 'penalized'
export type FlightSort = 'impact' | 'callsign' | 'delay'

export function flightScoreTable(
  report: MatchReport,
  filter: FlightFilter = 'all',
  sort: FlightSort = 'impact',
): FlightScoreLine[] {
  const list = report.flights.filter(f => {
    if (filter === 'arrival') return f.kind === 'arrival'
    if (filter === 'departure') return f.kind === 'departure'
    if (filter === 'penalized') return f.penalties > 0 || f.lossTotal > 0
    return true
  })
  return [...list].sort((a, b) => {
    if (sort === 'callsign') return a.callsign.localeCompare(b.callsign)
    if (sort === 'delay') return b.delayS - a.delayS || a.callsign.localeCompare(b.callsign)
    return Math.abs(b.scoreDelta) - Math.abs(a.scoreDelta) || b.lossTotal - a.lossTotal || a.callsign.localeCompare(b.callsign)
  })
}

export function flightEvents(report: MatchReport, flightId: string): ScoreEvent[] {
  return report.events.filter(e => e.flightId === flightId)
}

export function flightDecisions(report: MatchReport, flightId: string): DecisionRecord[] {
  return report.decisions.filter(d => d.flightId === flightId)
}

export interface FlowKpis {
  sampleCount: number
  peakCongestion: number
  peakAtSimTime: number
  peakHoldShort: number
  peakBottleneck: BottleneckKind
  avgCongestion: number
  dominantBottleneck: BottleneckKind
  lvpSamples: number
  bottleneckShares: Array<{ kind: BottleneckKind; label: string; count: number; pct: number }>
}

export function flowKpis(report: MatchReport): FlowKpis {
  let peakCongestion = 0
  let peakAtSimTime = 0
  let peakHoldShort = 0
  let peakBottleneck: BottleneckKind = 'BALANCED'
  let sumCong = 0
  let lvpSamples = 0
  for (const s of report.flow) {
    sumCong += s.congestionIndex
    if (s.lvp) lvpSamples += 1
    if (s.congestionIndex >= peakCongestion) {
      peakCongestion = s.congestionIndex
      peakAtSimTime = s.simTime
      peakHoldShort = s.holdShortCount
      if (s.bottleneck) peakBottleneck = s.bottleneck
    }
  }
  const counts = Object.entries(report.bottleneckCounts) as Array<[BottleneckKind, number]>
  const totalCount = counts.reduce((acc, [, n]) => acc + n, 0)
  counts.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
  const dominantBottleneck = counts[0] && counts[0][1] > 0 ? counts[0][0] : 'BALANCED'
  const bottleneckShares = counts
    .filter(([, n]) => n > 0)
    .map(([kind, count]) => ({
      kind,
      label: BOTTLENECK_LABELS[kind],
      count,
      pct: totalCount > 0 ? Math.round((count / totalCount) * 100) : 0,
    }))
  return {
    sampleCount: report.flow.length,
    peakCongestion,
    peakAtSimTime,
    peakHoldShort,
    peakBottleneck,
    avgCongestion: report.flow.length > 0 ? Math.round(sumCong / report.flow.length) : 0,
    dominantBottleneck,
    lvpSamples,
    bottleneckShares,
  }
}

function fmtZulu(secSinceMidnight: number): string {
  const s = ((Math.floor(secSinceMidnight) % 86400) + 86400) % 86400
  const hh = String(Math.floor(s / 3600)).padStart(2, '0')
  const mm = String(Math.floor((s % 3600) / 60)).padStart(2, '0')
  return `${hh}:${mm}Z`
}

export function buildNarrativeBullets(report: MatchReport, startClock = 21600): string[] {
  const bullets: string[] = []
  const breakdown = summarizeScoreBreakdown(report)
  const kpis = flowKpis(report)

  if (report.events.length === 0 && kpis.sampleCount === 0) {
    return ['No scored events or flow samples recorded yet.']
  }

  if (breakdown.gains.length > 0 || breakdown.losses.length > 0) {
    const topGain = breakdown.gains[0]
    const topLoss = breakdown.losses[0]
    const parts = [`Net ${breakdown.net >= 0 ? '+' : '−'}${Math.abs(breakdown.net)} pts (+${breakdown.gainTotal} / −${breakdown.lossTotal}).`]
    if (topGain) parts.push(`Largest gain: ${topGain.label} (+${topGain.total}).`)
    if (topLoss) parts.push(`Largest loss: ${topLoss.label} (−${Math.abs(topLoss.total)}).`)
    bullets.push(parts.join(' '))
  }

  if (kpis.sampleCount > 0) {
    const label = BOTTLENECK_LABELS[kpis.peakBottleneck].toLowerCase()
    const holdText = kpis.peakHoldShort > 0 ? `, ${kpis.peakHoldShort} holding short` : ''
    bullets.push(
      `Peak congestion ${kpis.peakCongestion}/100 at ${fmtZulu(startClock + kpis.peakAtSimTime)} — ${label}${holdText}.`,
    )
    if (kpis.lvpSamples > 0) {
      bullets.push(`Low Visibility Procedures recorded in ${kpis.lvpSamples} of ${kpis.sampleCount} flow samples.`)
    }
  }

  if (report.totals.decisionCount > 0) {
    const rejected = report.decisions.filter(d => d.outcome === 'rejected').length
    bullets.push(
      rejected > 0
        ? `${report.totals.decisionCount} ATC commands logged (${rejected} rejected or unable).`
        : `${report.totals.decisionCount} ATC commands logged, all accepted.`,
    )
  }

  return bullets.slice(0, 4)
}

export interface CompactReportSummary {
  gainTotal: number
  lossTotal: number
  peakCongestion: number
  dominantBottleneck: BottleneckKind
  decisionCount: number
}

export function buildCompactReportSummary(report: MatchReport | undefined): CompactReportSummary | undefined {
  if (!report) return undefined
  const kpis = flowKpis(report)
  return {
    gainTotal: report.totals.gainTotal,
    lossTotal: report.totals.lossTotal,
    peakCongestion: kpis.peakCongestion,
    dominantBottleneck: kpis.dominantBottleneck,
    decisionCount: report.totals.decisionCount,
  }
}

export interface GradeGateInfo {
  grade: Stats['grade']
  safety: number
  avgRate: number
  aimRate: number
  gradeCap: boolean
  hint: string
}

/** Mirror of `safety-engine.ts:score()` grading thresholds for transparent debrief display. */
export function gradeGateStatus(
  stats: Stats,
  uk: boolean,
  vmc: boolean,
  timeS: number,
  gradeCap: boolean,
): GradeGateInfo {
  const aimRate = uk ? 50 : vmc ? 80 : 55
  const avgRate = Math.round((stats.movements * 3600) / Math.max(120, timeS))
  let hint = 'Top grade reached.'
  if (stats.safety < 50) hint = 'Safety below 50% locks grade F.'
  else if (gradeCap) hint = 'Safety incident capped grade at C.'
  else if (stats.safety < 75) hint = 'Keep safety at or above 75% to clear grade C.'
  else if (stats.grade === 'C') hint = `Need safety 80%+ and ${Math.ceil(aimRate * 0.55)} mv/h for B.`
  else if (stats.grade === 'B') hint = `Need safety 90%+ and ${Math.ceil(aimRate * 0.77)} mv/h for A.`
  else if (stats.grade === 'A') hint = `Need safety 98%+ and ${aimRate} mv/h for S.`
  return { grade: stats.grade, safety: stats.safety, avgRate, aimRate, gradeCap, hint }
}

export interface IncidentGroup {
  key: string
  text: string
  pairLabel: string
  count: number
  firstTime: number
  lastTime: number
  totalPenalty: number
  worstIndex: number
  worstPenalty: number
  hasReplay: boolean
  items: { event: Incident; index: number }[]
}

function parseIncidentIdentity(callsign: string, text: string): { key: string; label: string; baseText: string } {
  let baseText = text.trim()
  const extraTokens: string[] = []
  const dotIdx = baseText.indexOf(' · ')
  if (dotIdx > 0) {
    const suffix = baseText.slice(dotIdx + 3).trim()
    if (/^[A-Z0-9-]+$/.test(suffix)) {
      baseText = baseText.slice(0, dotIdx).trim()
      extraTokens.push(suffix)
    }
  }
  const tokens = [...callsign.split(/[\s/,]+/), ...extraTokens]
    .map(t => t.trim())
    .filter(Boolean)
  const uniqueSorted = Array.from(new Set(tokens)).sort((a, b) => a.localeCompare(b))
  const label = uniqueSorted.length === 0 ? callsign.trim() || 'Airfield' : uniqueSorted.join(' · ')
  const key = `${baseText.toLowerCase()}::${uniqueSorted.join('|')}`
  return { key, label, baseText }
}

/** Deterministic debrief grouping: folds recurring (incident text, sorted callsign pair) entries. */
export function groupIncidents(incidents: readonly Incident[]): IncidentGroup[] {
  const map = new Map<string, IncidentGroup>()
  for (let i = 0; i < incidents.length; i++) {
    const event = incidents[i]
    const id = parseIncidentIdentity(event.callsign, event.text)
    const absPen = Math.abs(event.penalty)
    const hasReplay = event.replay.length > 0
    const existing = map.get(id.key)
    if (!existing) {
      map.set(id.key, {
        key: id.key,
        text: id.baseText,
        pairLabel: id.label,
        count: 1,
        firstTime: event.time,
        lastTime: event.time,
        totalPenalty: absPen,
        worstIndex: hasReplay ? i : -1,
        worstPenalty: absPen,
        hasReplay,
        items: [{ event, index: i }],
      })
    } else {
      existing.count += 1
      existing.firstTime = Math.min(existing.firstTime, event.time)
      existing.lastTime = Math.max(existing.lastTime, event.time)
      existing.totalPenalty += absPen
      existing.items.push({ event, index: i })
      if (hasReplay && (!existing.hasReplay || absPen > existing.worstPenalty)) {
        existing.worstIndex = i
        existing.worstPenalty = absPen
        existing.hasReplay = true
      }
    }
  }
  return Array.from(map.values())
}

export interface DebriefLead {
  displayGrade: string
  isIncomplete: boolean
  headline: string
  takeaways: string[]
  nextStep: string
}

/** Lesson-first debrief hero & coaching summary; never mutates raw stats or history grade. */
export function buildDebriefLead(
  stats: Stats,
  report: MatchReport,
  completed: boolean,
  startClock: number,
  gate: GradeGateInfo,
  groups: readonly IncidentGroup[],
): DebriefLead {
  const accepted = report.decisions.filter(d => d.outcome === 'accepted').length
  const isIncomplete = !completed && stats.movements === 0
  const displayGrade = isIncomplete ? '—' : stats.grade
  const safetyPct = Math.round(stats.safety)
  const headline = isIncomplete
    ? accepted > 0
      ? `${accepted} command${accepted === 1 ? '' : 's'} accepted · 0 completed movements · ${safetyPct}% safety`
      : `Ended before first completed movement · ${safetyPct}% safety`
    : `${stats.movements} movement${stats.movements === 1 ? '' : 's'} · ${safetyPct}% safety`
  const takeaways = buildNarrativeBullets(report, startClock)
  const topGroup = groups.slice().sort((a, b) => b.totalPenalty - a.totalPenalty || b.count - a.count)[0]
  let nextStep = gate.hint
  if (topGroup && topGroup.count > 1) {
    nextStep = `Focus on ${topGroup.pairLabel}: "${topGroup.text}" repeated ${topGroup.count}× (−${topGroup.totalPenalty}). Scrub the worst replay first.`
  } else if (topGroup) {
    nextStep = `Review ${topGroup.pairLabel} (${topGroup.text}) in the radar replay to spot the spacing gap early.`
  } else if (isIncomplete) {
    nextStep = 'Finish a 15 min Light shift so your first arrivals land, park, and depart for a graded scorecard.'
  }
  return { displayGrade, isIncomplete, headline, takeaways, nextStep }
}
