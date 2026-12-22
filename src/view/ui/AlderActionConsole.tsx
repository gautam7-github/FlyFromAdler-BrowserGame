import React, { useEffect, useState } from 'react'
import type { Action, Aircraft, Phase, RoutePreview, Runway, SimState } from '../../model/types'
import { getAirlineLivery } from '../../model/data/airlines'
import { createPlaneBrain } from '../../model/brain/plane-brain'
import { GlideSlopeIndicator, InlineCommandInput, SectorRadarInset } from './FlightControlWidgets'
import { Icon } from '../components/Chrome'
import { commands, ft, getPhase, kt, nm, runwayName, time } from '../../controller/core'

export interface AlderActionConsoleProps {
  s: SimState
  flight?: Aircraft
  docked?: boolean
  actions: Action[]
  dock: Action[]
  choices: string[]
  route: RoutePreview | null
  proposal: { points: { x: number; y: number }[]; reason?: string; kind: string } | null
  hoverRwy: string
  setHoverRwy: (r: string) => void
  intend: (a?: Action) => void
  direction: number
  setDirection: (v: number) => void
  speedReq: number
  setSpeedReq: (v: number) => void
  altReq: number
  setAltReq: (v: number) => void
  paused: boolean
  more: boolean
  setMore: (v: boolean) => void
  expected?: string
  onLocate: () => void
  onClose: () => void
  onInspect?: () => void
  onRun: (a: Action) => void
  onIssue: (a: Action, arg?: string | number) => void
  onCancel: () => void
  onFollowMe: (enabled: boolean) => void
  onOpenComposer: () => void
  onOpenCli: () => void
}

type VectorField = 'spd' | 'alt' | 'hdg'

const CAUTION_ACTIONS = new Set<Action>(['abort', 'goaround', 'correct'])
const FOLLOW_ME_PHASES = new Set<Phase>([
  'ROLLOUT',
  'VACATING',
  'HOLD_AFTER_VACATE',
  'TAXI_IN',
  'PARKED_AT_STAND',
  'PUSHING_BACK',
  'READY_TO_TAXI',
  'TAXI_OUT',
  'HOLD_SHORT',
  'HOLD_POSITION',
  'CROSSING_RWY',
])
const INLINE_VECTOR_ACTIONS = new Set<Action>(['speed', 'altitude', 'heading'])
const ARR_STEPS = ['APP', 'FINAL', 'LAND', 'TAXI', 'STAND'] as const
const DEP_STEPS = ['STAND', 'PUSH', 'TAXI', 'LINEUP', 'AIR'] as const

function actionLabel(action: Action, flight: Aircraft, destination?: string) {
  return action === 'handoff'
    ? flight.state === 'CLIMB_OUT'
      ? 'Contact Departure'
      : 'Contact Ground'
    : action === 'cross'
      ? 'Cross ' + flight.crossRunway
      : action === 'taxi' && destination
        ? 'Taxi to ' + destination
        : commands[action][1]
}

function ownerOf(flight: Aircraft): 'TWR' | 'GND' | 'DEP' {
  if (flight.state === 'CLIMB_OUT' && flight.frequency === 'DEP') return 'DEP'
  if (
    (flight.frequency === 'GND' ||
      ['PARKED_AT_STAND', 'PUSHING_BACK', 'READY_TO_TAXI', 'TAXI_IN', 'TAXI_OUT', 'HOLD_AFTER_VACATE'].includes(
        flight.state,
      )) &&
    !flight.towerContactDue
  ) {
    return 'GND'
  }
  return 'TWR'
}

function freqFor(owner: 'TWR' | 'GND' | 'DEP'): string {
  if (owner === 'GND') return '121.850'
  if (owner === 'DEP') return '128.400'
  return '118.505'
}

function lifecycleFor(flight: Aircraft): { steps: readonly string[]; index: number; caution: boolean } {
  const state: Phase = flight.state
  if (flight.kind === 'arrival') {
    if (state === 'GO_AROUND') return { steps: ARR_STEPS, index: 0, caution: true }
    if (state === 'SPAWNED' || state === 'APPROACH') return { steps: ARR_STEPS, index: 0, caution: false }
    if (state === 'FINAL' || state === 'FLARE') return { steps: ARR_STEPS, index: 1, caution: false }
    if (state === 'ROLLOUT' || state === 'VACATING' || state === 'HOLD_AFTER_VACATE') {
      return { steps: ARR_STEPS, index: 2, caution: false }
    }
    if (state === 'PARKED_AT_STAND') return { steps: ARR_STEPS, index: 4, caution: false }
    return { steps: ARR_STEPS, index: 3, caution: false }
  }
  if (state === 'RTO') return { steps: DEP_STEPS, index: 3, caution: true }
  if (state === 'PARKED_AT_STAND') return { steps: DEP_STEPS, index: 0, caution: false }
  if (state === 'PUSHING_BACK' || state === 'READY_TO_TAXI') return { steps: DEP_STEPS, index: 1, caution: false }
  if (state === 'LINE_UP' || state === 'TAKEOFF_ROLL') return { steps: DEP_STEPS, index: 3, caution: false }
  if (state === 'CLIMB_OUT' || state === 'HANDED_OFF') return { steps: DEP_STEPS, index: 4, caution: false }
  return { steps: DEP_STEPS, index: 2, caution: false }
}

function allRunwayEnds(runways: Runway[]): string[] {
  const seen = new Set<string>()
  const out: string[] = []
  for (const r of runways) {
    if (!seen.has(r.id)) {
      seen.add(r.id)
      out.push(r.id)
    }
  }
  for (const r of runways) {
    if (r.reciprocal && !seen.has(r.reciprocal)) {
      seen.add(r.reciprocal)
      out.push(r.reciprocal)
    }
  }
  return out
}

function findRunwayWind(runways: Runway[], id: string): string {
  const direct = runways.find(r => r.id === id)
  if (direct) {
    const hw = Math.round(direct.headwind)
    return `${hw >= 0 ? 'HW' : 'TW'} ${Math.abs(hw)} · XW ${Math.round(Math.abs(direct.crosswind))}`
  }
  const recip = runways.find(r => r.reciprocal === id)
  if (recip) {
    const hw = Math.round(-recip.headwind)
    return `${hw >= 0 ? 'HW' : 'TW'} ${Math.abs(hw)} · XW ${Math.round(Math.abs(recip.crosswind))}`
  }
  return '—'
}

function headingMagDeg(rad: number, variationDeg: number): number {
  const deg = Math.round((((rad * 180) / Math.PI - variationDeg) % 360 + 360) % 360)
  return deg === 0 ? 360 : deg
}

function parseClamped(raw: string, min: number, max: number, wrapHeading = false): number | null {
  const trimmed = raw.trim()
  if (!trimmed) return null
  const n = Number(trimmed)
  if (!Number.isFinite(n)) return null
  if (wrapHeading && Math.round(n) === 0) return 360
  return Math.min(max, Math.max(min, Math.round(n)))
}

function wrapHeadingVal(deg: number): number {
  const n = ((Math.round(deg) % 360) + 360) % 360
  return n === 0 ? 360 : n
}

function ReturnGlyph() {
  return (
    <svg width="11" height="11" viewBox="0 0 12 12" fill="none" aria-hidden="true">
      <path
        d="M9.5 2.5v3a1.5 1.5 0 0 1-1.5 1.5H2.5m0 0L5 4.5M2.5 7L5 9.5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

function RadioIcon() {
  return (
    <svg width="12" height="12" viewBox="0 0 16 16" fill="none" aria-hidden="true">
      <path d="M2 8h2l1.5-4 2.5 8 2-6 1.5 2H14" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  )
}

/**
 * Hero Selected-Flight Control Pane — inspired by Tower! Simulator 3,
 * Eurocontrol EFPS / vStrips, openScope, and SimAirport / Airport CEO:
 *   • Compact stub when nothing is selected (preserves strip room)
 *   • Full structured, scrollable, resizable command workstation when selected:
 *       1. Pinned Identity Header (Callsign, Airline, Type/Wake, Route, Locate/Details/Close)
 *       2. Lifecycle Progress Track + live phase timer + active safety/receipt banners
 *       3. Live Flight Telemetry Grid (DIST/STAND, ALT→tgt, GS→tgt, HDG→tgt, RWY/Wind, Fuel, Freq, Status)
 *       4. 4-End Runway Segmented Bar + Cleared / Proposed Route line
 *       5. Always-3-Column Vector Deck (SPD | ALT | HDG) with spinner-free inputs & quick nudge chips
 *       6. Full Clearances Deck (Primary verbs + Secondary tactical verbs visible directly, no More hunting)
 *       7. Recent Radio / Readback feed for this flight (last 3 entries)
 *       8. Pinned Composer / CLI / Details footer
 */
export function AlderActionConsole(props: AlderActionConsoleProps) {
  const {
    s,
    flight,
    docked = false,
    actions,
    dock,
    choices,
    route,
    proposal,
    hoverRwy,
    setHoverRwy,
    intend,
    direction,
    setDirection,
    speedReq,
    setSpeedReq,
    altReq,
    setAltReq,
    paused,
    expected,
    onLocate,
    onClose,
    onInspect,
    onRun,
    onIssue,
    onCancel,
    onFollowMe,
    onOpenComposer,
    onOpenCli,
  } = props

  const [editing, setEditing] = useState<VectorField | null>(null)
  const [guideOpen, setGuideOpen] = useState(false)
  const [manualOverride, setManualOverride] = useState(false)
  const [drafts, setDrafts] = useState(() => ({
    spd: String(speedReq),
    alt: String(altReq),
    hdg: String(direction),
  }))

  useEffect(() => {
    setDrafts(prev => ({
      spd: editing === 'spd' ? prev.spd : String(speedReq),
      alt: editing === 'alt' ? prev.alt : String(altReq),
      hdg: editing === 'hdg' ? prev.hdg : String(direction),
    }))
  }, [flight?.id, speedReq, altReq, direction, editing])

  const defaultRunways = allRunwayEnds(s.runways)

  if (!flight) {
    return (
      <section className={'v3-action-console v3-deck v3-deck-empty' + (docked ? ' docked' : '')} aria-label="Flight control pane">
        <div className="v3-deck-head">
          <span className="v3-deck-empty-title">Control Pane</span>
          <span className="v3-deck-meta">Select a flight strip or aircraft</span>
          <div className="v3-toolbar-grow" />
          <button
            type="button"
            className="v3-btn v3-deck-btn v3-deck-cli-btn"
            onClick={onOpenCli}
            title="Open command bar (/)"
            aria-label="Open command bar"
          >
            <kbd>/</kbd>
          </button>
        </div>

        <div className="v3-deck-rwy disabled" role="group" aria-label="Runway selector">
          <span className="v3-deck-rail-lbl">RWY</span>
          <div className="v3-deck-rwy-seg">
            {(defaultRunways.length ? defaultRunways : ['—']).map(r => (
              <button key={r} type="button" className="v3-deck-rwy-btn" disabled>
                {r}
              </button>
            ))}
          </div>
        </div>
      </section>
    )
  }

  const livery = getAirlineLivery(flight.callsign)
  const planeBrain = createPlaneBrain(flight)
  const guidebook = planeBrain.guidebook
  const checklist = planeBrain.checklist(flight.state)
  const w = s.weather
  const heard = flight.readbackError
  const owner = ownerOf(flight)
  const life = lifecycleFor(flight)
  const activeRwy = runwayName(flight)
  const phaseLabel = getPhase(flight)
  const isCautionPhase = flight.state === 'GO_AROUND' || flight.state === 'RTO'
  const phaseElapsed = Math.max(0, Math.floor(s.time - flight.since))
  const canCancel =
    flight.radioStage === 'QUEUED' || flight.radioStage === 'ATC_TX' || !!flight.conditional?.ready
  const linkedMovement = flight.movementId ? s.timetable?.find(m => m.movementId === flight.movementId) : undefined

  const orderedClearances = dock
    .filter(a => !INLINE_VECTOR_ACTIONS.has(a))
    .slice()
    .sort((a, b) => {
      const rank = (x: Action) =>
        x === 'correct' || x === 'sayagain' ? 0 : x === 'goaround' || x === 'abort' ? 2 : 1
      return rank(a) - rank(b)
    })

  const secondaryActions = actions.filter(
    a => a !== 'assign' && !dock.includes(a) && !INLINE_VECTOR_ACTIONS.has(a),
  )

  const showSpeed = !flight.pending && flight.z > 0 && actions.includes('speed')
  const showAlt = !flight.pending && flight.z > 0 && actions.includes('altitude')
  const showHdg = !flight.pending && flight.z > 0 && actions.includes('heading')
  const runwayButtons = defaultRunways.length > 0 ? defaultRunways : choices
  const runwayEnabled = !flight.pending && choices.length > 0

  const currentAltFt = Math.round(flight.z * 3.28084)
  const currentIasKt = kt(flight.ias)
  const currentGsKt = kt(flight.gs)
  const currentHdg = headingMagDeg(flight.heading, s.variation)
  const fuelMin = Math.max(0, Math.round(flight.fuel / 60))
  const fuelLow = flight.kind === 'arrival' && fuelMin <= 15
  const followMeEligible = FOLLOW_ME_PHASES.has(flight.state)
  const statusDetail = flight.emergency
    ? `EMERG: ${flight.emergency}`
    : flight.followMe
      ? flight.followMe.waiting
        ? 'FOLLOW-ME WAIT'
        : 'FOLLOW-ME ESCORT'
      : flight.recoveryTow?.engaged
      ? 'RECOVERY TOW'
      : flight.rampStage && flight.rampStage !== 'READY_FOR_PUSHBACK' && flight.state === 'PARKED_AT_STAND'
        ? flight.rampStage.replaceAll('_', ' ')
        : flight.taxiTurn
          ? 'TAXI FILLET'
          : flight.parkingBrake
            ? 'BRAKE SET'
            : flight.authority
              ? flight.authority.replaceAll('_', ' ')
              : flight.cleared
                ? 'CLEARED'
                : 'STANDBY'

  const recentRadio = s.radio
    .filter(m => m.aircraftId === flight.id || m.from === flight.callsign)
    .slice(-3)
    .reverse()

  const handleVectorChange = (field: VectorField, value: string, min: number, max: number, wrap = false) => {
    setDrafts(prev => ({ ...prev, [field]: value }))
    const parsed = parseClamped(value, min, max, wrap)
    if (parsed !== null && Number(value.trim()) === parsed) {
      if (field === 'spd') setSpeedReq(parsed)
      if (field === 'alt') setAltReq(parsed)
      if (field === 'hdg') setDirection(parsed)
    }
  }

  const commitVector = (field: VectorField, issue: boolean, overrideVal?: number) => {
    const cfg =
      field === 'spd'
        ? { min: 50, max: 260, wrap: false, fallback: speedReq, set: setSpeedReq, action: 'speed' as Action }
        : field === 'alt'
          ? { min: 500, max: 12000, wrap: false, fallback: altReq, set: setAltReq, action: 'altitude' as Action }
          : { min: 1, max: 360, wrap: true, fallback: direction, set: setDirection, action: 'heading' as Action }
    const val =
      overrideVal !== undefined
        ? cfg.wrap
          ? wrapHeadingVal(overrideVal)
          : Math.min(cfg.max, Math.max(cfg.min, Math.round(overrideVal)))
        : (parseClamped(drafts[field], cfg.min, cfg.max, cfg.wrap) ?? cfg.fallback)
    cfg.set(val)
    setDrafts(prev => ({ ...prev, [field]: String(val) }))
    if (issue) onIssue(cfg.action, val)
  }

  const vectors: {
    field: VectorField
    label: string
    unit: string
    aria: string
    enabled: boolean
    min: number
    max: number
    step: number
    nudge: number
    nudgeLabel: string
    wrap?: boolean
    value: string
  }[] = [
    {
      field: 'spd',
      label: 'SPD',
      unit: 'kt',
      aria: 'Request airspeed (kt)',
      enabled: showSpeed,
      min: 50,
      max: 260,
      step: 5,
      nudge: 10,
      nudgeLabel: '10',
      value: drafts.spd,
    },
    {
      field: 'alt',
      label: 'ALT',
      unit: 'ft',
      aria: 'Request altitude (ft)',
      enabled: showAlt,
      min: 500,
      max: 12000,
      step: 500,
      nudge: 500,
      nudgeLabel: '500',
      value: drafts.alt,
    },
    {
      field: 'hdg',
      label: 'HDG',
      unit: '°',
      aria: 'Heading',
      enabled: showHdg,
      min: 1,
      max: 360,
      step: 5,
      nudge: 15,
      nudgeLabel: '15°',
      wrap: true,
      value: drafts.hdg,
    },
  ]

  const standLabel = (() => {
    const id = flight.stand || route?.destination
    if (!id) return ''
    if (id.startsWith('R')) return `${id} · CHARTER/HELI`
    if (id.startsWith('F')) return `${id} · CARGO`
    if (['A01', 'A02', 'A03', 'A04'].includes(id)) return `${id} · SMALL · COMM`
    if (id.startsWith('A')) return `${id} · MED · COMM`
    if (id.startsWith('B') || id.startsWith('C')) return `${id} · LARGE · COMM`
    return id
  })()
  const routeText = proposal
    ? proposal.reason || `Preview route to RWY ${hoverRwy}`
    : route
      ? `${standLabel || route.destination} via ${route.via.join(' › ')}`
      : flight.clearanceLimitNodeId
        ? `Limit: ${flight.clearanceLimitNodeId}`
        : flight.sid
          ? `SID ${flight.sid}`
          : flight.stand
            ? `Stand ${standLabel || flight.stand}`
            : flight.exit
              ? `Vacate via ${flight.exit}`
              : 'Direct final / standard pattern'

  return (
    <section
      key={flight.id}
      className={'v3-action-console v3-deck v3-deck-active' + (docked ? ' docked' : '')}
      aria-label={flight.callsign + ' actions'}
      style={{ ['--v3-livery-stripe' as string]: livery.tail }}
    >
      {/* 1. Pinned Identity Header */}
      <header className="v3-deck-hero-head">
        <div className="v3-deck-hero-top">
          <button
            type="button"
            className="v3-deck-hero-id"
            title="Locate aircraft on field"
            aria-label="Center on aircraft"
            onClick={onLocate}
          >
            <span
              className="v3-livery-swatch lg"
              style={{ background: livery.tail, border: '1px solid ' + livery.tailAccent }}
              aria-hidden="true"
            />
            <span className="v3-num">{flight.callsign}</span>
          </button>
          <span className={'v3-kind-tag ' + (flight.kind === 'arrival' ? 'arr' : 'dep')}>
            {flight.kind === 'arrival' ? 'ARR' : 'DEP'}
          </span>
          <span className={'v3-owner-tag ' + owner.toLowerCase()}>{owner}</span>
          {flight.priority && <span className="v3-deck-badge warn">PRIORITY</span>}
          {flight.emergency && <span className="v3-deck-badge danger">EMERG</span>}
          <div className="v3-toolbar-grow" />
          <button
            type="button"
            className="v3-toolbar-icon-btn v3-deck-close"
            aria-label="Locate aircraft"
            title="Focus aircraft on map"
            onClick={onLocate}
          >
            <Icon name="focus" size={13} />
          </button>
          <button
            type="button"
            className="v3-toolbar-icon-btn v3-deck-close"
            aria-label="Deselect"
            title="Deselect flight"
            onClick={onClose}
          >
            <Icon name="close" size={13} />
          </button>
        </div>
        <div className="v3-deck-hero-sub">
          <span className="v3-deck-airline">{livery.name}</span>
          <span className="v3-num">
            {flight.type}/{flight.wake} · {flight.registration}
          </span>
          {linkedMovement && (
            <span className="v3-num v3-deck-route-tag">
              {linkedMovement.origin} → {linkedMovement.destination} · {linkedMovement.rotationId}
            </span>
          )}
        </div>
      </header>

      {/* Scrollable Structured Body */}
      <div className="v3-deck-body">
        {/* 2. Lifecycle Phase Progress + Timer */}
        <div className="v3-deck-section">
          <div className="v3-deck-sec-head">
            <span className={'v3-deck-phase' + (isCautionPhase ? ' caution' : flight.cleared ? ' ok' : '')}>
              {phaseLabel}
            </span>
            <span className="v3-deck-timer v3-num" title="Time in current phase">
              {time(phaseElapsed)}
            </span>
          </div>
          <div className="v3-deck-life" role="status" aria-label={`Flight phase ${phaseLabel}`}>
            {life.steps.map((step, idx) => {
              const status = idx < life.index ? 'done' : idx === life.index ? (life.caution ? 'caution' : 'active') : ''
              return (
                <div key={step} className={'v3-deck-step' + (status ? ' ' + status : '')}>
                  <span className="v3-deck-step-bar" />
                  <span className="v3-deck-step-lbl">{step}</span>
                </div>
              )
            })}
          </div>
        </div>

        {/* Inline Active Safety / Receipt Banners */}
        {heard && (
          <div className="v3-receipt-line error" role="alert">
            <div>
              <strong>Readback mismatch:</strong> {heard}
              {expected && <div style={{ fontSize: 11 }}>Tower sent: {expected}</div>}
              {flight.radioStage === 'READBACK_CHECK' && (
                <div style={{ fontSize: 11 }}>
                  Verify or ask pilot to repeat · {Math.max(0, Math.ceil(flight.radioUntil - s.time))}s
                </div>
              )}
            </div>
          </div>
        )}

        {flight.flow?.required && (
          <div className="v3-receipt-line warn">
            <strong>Flow EDCT {time((s.zulu - s.time + flight.flow.slot + 86400) % 86400, true)}Z</strong>
            {' · '}
            {flight.flow.releaseUntil && flight.flow.releaseUntil > s.time
              ? 'Released ' + time(Math.ceil(flight.flow.releaseUntil - s.time))
              : 'Release required'}
          </div>
        )}

        {flight.conditional && (
          <div className="v3-receipt-line warn">
            <strong>After {flight.conditional.callsign}</strong> · conditional clearance active
          </div>
        )}

        {flight.radioStage && flight.pending && !heard && (
          <div className="v3-receipt-line" role="status">
            <strong>{flight.radioStage}</strong> · {commands[flight.pending][1]}
            {paused ? ' · queued while paused' : ''}
          </div>
        )}

        {/* 3. Live Telemetry Instrument Grid (4×2) */}
        <div className="v3-deck-telem" role="region" aria-label="Aircraft telemetry">
          <div className="v3-deck-kv">
            <span className="v3-deck-k">{flight.z > 0 ? 'DIST' : 'STAND'}</span>
            <span className="v3-deck-v v3-num">
              {flight.z > 0 && flight.distance > 0 ? `${nm(flight.distance)} NM` : flight.stand || 'GND'}
            </span>
          </div>
          <div className="v3-deck-kv">
            <span className="v3-deck-k">ALT</span>
            <span className="v3-deck-v v3-num">
              {flight.z > 0 ? `${ft(flight.z)} ft` : '0 ft'}
              {flight.assignedAltitude && Math.abs(flight.assignedAltitude - currentAltFt) > 100 && (
                <em className="v3-deck-tgt">→{flight.assignedAltitude}</em>
              )}
            </span>
          </div>
          <div className="v3-deck-kv">
            <span className="v3-deck-k">{flight.z > 0 ? 'IAS' : 'GS'}</span>
            <span className="v3-deck-v v3-num">
              {flight.z > 0 ? `${currentIasKt} kt` : `${currentGsKt} kt`}
              {flight.speedTarget > 0 && flight.z > 0 && Math.abs(flight.speedTarget - currentIasKt) > 5 && (
                <em className="v3-deck-tgt">→{Math.round(flight.speedTarget)}</em>
              )}
            </span>
          </div>
          <div className="v3-deck-kv">
            <span className="v3-deck-k">HDG</span>
            <span className="v3-deck-v v3-num">
              {String(currentHdg).padStart(3, '0')}°
              {flight.assignedHeading > 0 && Math.abs(flight.assignedHeading - currentHdg) > 5 && (
                <em className="v3-deck-tgt">→{String(Math.round(flight.assignedHeading)).padStart(3, '0')}°</em>
              )}
            </span>
          </div>
          <div className="v3-deck-kv">
            <span className="v3-deck-k">RWY</span>
            <span className="v3-deck-v v3-num">{activeRwy || '—'}</span>
          </div>
          <div className="v3-deck-kv">
            <span className="v3-deck-k">WIND</span>
            <span className="v3-deck-v v3-num sm">{activeRwy ? findRunwayWind(s.runways, activeRwy) : '—'}</span>
          </div>
          <div className="v3-deck-kv">
            <span className="v3-deck-k">FUEL</span>
            <span className={'v3-deck-v v3-num' + (fuelLow ? ' danger' : '')}>{fuelMin} min</span>
          </div>
          <div className="v3-deck-kv">
            <span className="v3-deck-k">FREQ</span>
            <span className="v3-deck-v v3-num sm">{freqFor(owner)}</span>
          </div>
        </div>

        {/* 4. Runway Selector + Route Line */}
        <div className="v3-deck-section">
          <div
            className={'v3-deck-rwy' + (!runwayEnabled ? ' disabled' : '')}
            role="group"
            aria-label={flight.kind === 'arrival' ? 'Change approach runway' : 'Assign runway'}
          >
            <span className="v3-deck-rail-lbl">{flight.kind === 'arrival' ? 'APP' : 'RWY'}</span>
            <div className="v3-deck-rwy-seg">
              {runwayButtons.map(r => {
                const eligible = choices.includes(r)
                const disabled = !runwayEnabled || !eligible
                return (
                  <button
                    key={r}
                    type="button"
                    className="v3-deck-rwy-btn"
                    disabled={disabled}
                    aria-label={'Assign runway ' + r}
                    aria-pressed={flight.runway === r}
                    title={
                      !disabled
                        ? `Assign runway ${r} (hover to preview path)`
                        : 'Runway unavailable in current phase or configuration'
                    }
                    onMouseEnter={() => !disabled && setHoverRwy(r)}
                    onMouseLeave={() => setHoverRwy('')}
                    onFocus={() => !disabled && setHoverRwy(r)}
                    onBlur={() => setHoverRwy('')}
                    onClick={() => onIssue('assign', r)}
                  >
                    {r}
                  </button>
                )
              })}
            </div>
          </div>
          <div className="v3-deck-route-line">
            <span className="v3-deck-k">RTE</span>
            <span className="v3-deck-route-txt">{routeText}</span>
            <span className={'v3-deck-status-chip' + (flight.emergency ? ' danger' : flight.parkingBrake ? ' warn' : flight.cleared ? ' ok' : '')}>
              {statusDetail}
            </span>
          </div>
        </div>

        {/* 5. Vectors Grid (SPD | ALT | HDG) with Quick Nudge Chips */}
        <div className="v3-deck-vec-grid" role="group" aria-label="Airspeed, altitude and heading requests">
          {vectors.map(v => (
            <div key={v.field} className={'v3-deck-vec-cell' + (!v.enabled ? ' disabled' : '')}>
              <div className="v3-deck-vec-top">
                <span className="v3-deck-vec-lbl">{v.label}</span>
                <span className="v3-deck-vec-unit">{v.unit}</span>
              </div>
              <div className="v3-deck-vec-ctrl">
                <input
                  type="number"
                  inputMode="numeric"
                  className="v3-deck-vec-input"
                  aria-label={v.aria}
                  disabled={!v.enabled}
                  min={v.min}
                  max={v.max}
                  step={v.step}
                  value={v.enabled ? v.value : ''}
                  placeholder="—"
                  title={
                    v.enabled
                      ? `${v.label} ${v.min}–${v.max} ${v.unit} (Enter to transmit)`
                      : `${v.label} unavailable in current phase`
                  }
                  onFocus={e => {
                    setEditing(v.field)
                    e.currentTarget.select()
                  }}
                  onChange={e => handleVectorChange(v.field, e.target.value, v.min, v.max, v.wrap)}
                  onBlur={() => {
                    setEditing(null)
                    if (v.enabled) commitVector(v.field, false)
                  }}
                  onKeyDown={e => {
                    if (e.key === 'Enter' && v.enabled) {
                      e.preventDefault()
                      commitVector(v.field, true)
                      e.currentTarget.blur()
                    }
                  }}
                />
                <button
                  type="button"
                  className="v3-deck-vec-go"
                  disabled={!v.enabled}
                  aria-label={`Apply ${v.label}`}
                  title={v.enabled ? `Transmit ${v.label} instruction (Enter)` : `${v.label} unavailable`}
                  onMouseDown={e => e.preventDefault()}
                  onClick={() => commitVector(v.field, true)}
                >
                  <ReturnGlyph />
                </button>
              </div>
              <div className="v3-deck-nudge">
                <button
                  type="button"
                  disabled={!v.enabled}
                  title={`Decrease ${v.label} by ${v.nudgeLabel}`}
                  onClick={() => {
                    const base = parseClamped(v.value, v.min, v.max, v.wrap) ?? v.min
                    commitVector(v.field, true, base - v.nudge)
                  }}
                >
                  −{v.nudgeLabel}
                </button>
                <button
                  type="button"
                  disabled={!v.enabled}
                  title={`Increase ${v.label} by ${v.nudgeLabel}`}
                  onClick={() => {
                    const base = parseClamped(v.value, v.min, v.max, v.wrap) ?? v.min
                    commitVector(v.field, true, base + v.nudge)
                  }}
                >
                  +{v.nudgeLabel}
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* 6. Full Clearances & Tactical Commands */}
        <div className="v3-deck-section v3-deck-cmd-sec">
          <div className="v3-deck-sec-head">
            <span className="v3-deck-sec-title">CLEARANCES</span>
            <span className="v3-deck-sec-hint">
              {paused ? 'Queued while paused' : orderedClearances.length ? `${orderedClearances.length} primary` : 'On track'}
            </span>
          </div>
          <div className="v3-deck-cmd-grid">
            {orderedClearances.map((action, idx) => {
              const isCaution = CAUTION_ACTIONS.has(action)
              const isPrimary = idx === 0 && !isCaution
              return (
                <button
                  key={action}
                  type="button"
                  className={'v3-btn v3-deck-cmd-btn' + (isCaution ? ' caution' : isPrimary ? ' primary' : '')}
                  title={paused ? 'Queue while paused' : undefined}
                  onMouseEnter={() => intend(action)}
                  onMouseLeave={() => intend(undefined)}
                  onFocus={() => intend(action)}
                  onBlur={() => intend(undefined)}
                  onClick={() => onRun(action)}
                >
                  {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                  <span>
                    {actionLabel(action, flight, route?.destination)}
                    {isPrimary ? ' ↗' : ''}
                  </span>
                </button>
              )
            })}

            {canCancel && (
              <button
                type="button"
                className="v3-btn v3-deck-cmd-btn caution"
                aria-label="Cancel transmission"
                onClick={onCancel}
              >
                Cancel TX
              </button>
            )}

            {w.lvp && !flight.followMe && followMeEligible && (
              <button
                type="button"
                className="v3-btn v3-deck-cmd-btn"
                title="Assign follow-me support vehicle for low-visibility taxi guidance"
                onClick={() => onFollowMe(true)}
              >
                Assign Follow-Me
              </button>
            )}
          </div>

          {(secondaryActions.length > 0 || flight.followMe || followMeEligible) && (
            <div className="v3-deck-sec-cmds">
              {secondaryActions.map(action => (
                <button
                  key={action}
                  type="button"
                  className="v3-btn v3-deck-btn"
                  onMouseEnter={() => intend(action)}
                  onMouseLeave={() => intend(undefined)}
                  onClick={() => onRun(action)}
                >
                  {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                  <span>{actionLabel(action, flight, route?.destination)}</span>
                </button>
              ))}
              {(flight.followMe || (followMeEligible && !w.lvp)) && (
                <button
                  type="button"
                  className={'v3-btn v3-deck-btn' + (flight.followMe ? ' v3-deck-escort-on' : '')}
                  aria-pressed={!!flight.followMe}
                  title={
                    flight.followMe
                      ? 'Dismiss follow-me support vehicle'
                      : flight.kind === 'arrival'
                        ? 'Assign follow-me vehicle to escort from rollout/runway exit to gate dock'
                        : 'Assign follow-me vehicle to escort from gate dock/pushback to runway hold'
                  }
                  onClick={() => onFollowMe(!flight.followMe)}
                >
                  {flight.followMe
                    ? flight.followMe.waiting
                      ? 'Follow-Me: Waiting ×'
                      : 'Follow-Me: Escorting ×'
                    : 'Assign Follow-Me'}
                </button>
              )}
            </div>
          )}
        </div>

        {/* 6b. Glide Slope Indicator + Circular Approach Sector Radar (airborne/active) */}
        {(() => {
          const rwyObj = s.runways.find(r => r.id === activeRwy || r.reciprocal === activeRwy)
          return (
            <div className="v3-deck-section v3-fc-visuals">
              <div className="v3-deck-sec-head">
                <span className="v3-deck-sec-title">GLIDESLOPE &amp; SECTOR RADAR</span>
                <span className="v3-deck-sec-hint v3-num">{activeRwy || '—'}</span>
              </div>
              <div className="v3-fc-viz-row">
                <GlideSlopeIndicator flight={flight} runway={rwyObj} />
                <SectorRadarInset s={s} flight={flight} runway={rwyObj} />
              </div>
              <div className="v3-fc-override-row">
                <span className="v3-deck-sec-title">ALT &amp; SPD SLIDERS</span>
                <label className="v3-fc-toggle">
                  <span>MANUAL OVERRIDE</span>
                  <input
                    type="checkbox"
                    checked={manualOverride}
                    onChange={e => setManualOverride(e.target.checked)}
                  />
                </label>
              </div>
              <div className="v3-fc-sliders">
                <div className="v3-fc-slider-box">
                  <div className="v3-fc-slider-top">
                    <span>ALTITUDE</span>
                    <strong className="v3-num">{altReq.toLocaleString()} ft</strong>
                  </div>
                  <div className="v3-fc-slider-ctrl">
                    <button
                      type="button"
                      disabled={!manualOverride || !showAlt}
                      aria-label="Decrease altitude"
                      onClick={() => commitVector('alt', true, Math.max(500, altReq - 500))}
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={500}
                      max={12000}
                      step={500}
                      value={altReq}
                      disabled={!manualOverride || !showAlt}
                      aria-label="Altitude slider"
                      onChange={e => setAltReq(Number(e.target.value))}
                      onPointerUp={() => manualOverride && showAlt && onIssue('altitude', altReq)}
                    />
                    <button
                      type="button"
                      disabled={!manualOverride || !showAlt}
                      aria-label="Increase altitude"
                      onClick={() => commitVector('alt', true, Math.min(12000, altReq + 500))}
                    >
                      +
                    </button>
                  </div>
                </div>
                <div className="v3-fc-slider-box">
                  <div className="v3-fc-slider-top">
                    <span>SPEED</span>
                    <strong className="v3-num">{speedReq} kt</strong>
                  </div>
                  <div className="v3-fc-slider-ctrl">
                    <button
                      type="button"
                      disabled={!manualOverride || !showSpeed}
                      aria-label="Decrease speed"
                      onClick={() => commitVector('spd', true, Math.max(50, speedReq - 10))}
                    >
                      −
                    </button>
                    <input
                      type="range"
                      min={50}
                      max={260}
                      step={5}
                      value={speedReq}
                      disabled={!manualOverride || !showSpeed}
                      aria-label="Speed slider"
                      onChange={e => setSpeedReq(Number(e.target.value))}
                      onPointerUp={() => manualOverride && showSpeed && onIssue('speed', speedReq)}
                    />
                    <button
                      type="button"
                      disabled={!manualOverride || !showSpeed}
                      aria-label="Increase speed"
                      onClick={() => commitVector('spd', true, Math.min(260, speedReq + 10))}
                    >
                      +
                    </button>
                  </div>
                </div>
              </div>
              <InlineCommandInput s={s} flight={flight} onIssue={onIssue} onOpenCli={onOpenCli} />
            </div>
          )
        })()}

        {/* 7. Recent Radio / Readback Activity for This Flight */}
        {recentRadio.length > 0 && (
          <div className="v3-deck-section v3-deck-radio-sec">
            <div className="v3-deck-sec-head">
              <span className="v3-deck-sec-title">
                <RadioIcon /> RECENT COMMS
              </span>
              {onInspect && (
                <button type="button" className="v3-deck-link" onClick={onInspect}>
                  Full log →
                </button>
              )}
            </div>
            <div className="v3-deck-radio-list">
              {recentRadio.map((m, i) => (
                <div key={`${m.time}-${i}`} className={'v3-deck-radio-row ' + m.level}>
                  <time className="v3-num">{time((s.zulu - s.time + m.time + 86400) % 86400, true)}Z</time>
                  <b>{m.from}</b>
                  <span>{m.text}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* 8. Pilot Guidebook (per-aircraft Plane Brain POH & live phase checklist) */}
        <div className="v3-deck-section v3-deck-poh-sec">
          <div className="v3-deck-sec-head">
            <span className="v3-deck-sec-title">PILOT GUIDEBOOK · {guidebook.category}</span>
            <button
              type="button"
              className="v3-deck-link"
              aria-expanded={guideOpen}
              onClick={() => setGuideOpen(v => !v)}
            >
              {guideOpen ? 'Hide' : 'Rules →'}
            </button>
          </div>
          <div className="v3-deck-poh-list">
            {checklist.map((item, i) => (
              <div key={i} className="v3-deck-poh-item">
                • {item}
              </div>
            ))}
            {guideOpen && (
              <div className="v3-deck-poh-grid v3-num">
                <span>Vapp {guidebook.vappKt} kt</span>
                <span>Env {guidebook.minAirborneKt}–{guidebook.maxAirborneKt} kt</span>
                <span>Rwy ≥ {guidebook.requiredRunwayM} m</span>
                <span>Max XW {guidebook.maxCrosswindKt} kt</span>
                <span>Taxi ≤ {guidebook.maxTaxiKt} kt</span>
                <span>Turn R ≥ {guidebook.minTurnRadiusM} m</span>
                <span>Stand {guidebook.preferredStandSize}</span>
                <span>{guidebook.preferredTerminal}</span>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* 8. Pinned Action Footer */}
      <footer className="v3-deck-foot">
        <button type="button" className="v3-btn v3-deck-btn" onClick={onOpenComposer} title="Structured command composer">
          Composer
        </button>
        <button
          type="button"
          className="v3-btn v3-deck-btn"
          onClick={onOpenCli}
          title="Open command bar (/)"
          aria-label="Open command bar"
        >
          Command <kbd>/</kbd>
        </button>
        <div className="v3-toolbar-grow" />
        {onInspect && (
          <button
            type="button"
            className="v3-btn v3-deck-btn"
            onClick={onInspect}
            title="Full radio logs, commands passed, and actions taken"
          >
            Details
          </button>
        )}
      </footer>
    </section>
  )
}
