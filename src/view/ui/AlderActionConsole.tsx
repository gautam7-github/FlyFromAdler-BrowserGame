import React, { useEffect, useState } from 'react'
import type { Action, Aircraft, Phase, RoutePreview, Runway, SimState } from '../../model/types'
import { getAirlineLivery } from '../../model/data/airlines'
import { createPlaneBrain } from '../../model/brain/plane-brain'
import { getAirlineTailDataUri } from '../../model/engines/flight-trace-engine'
import { getSvgRaw } from '../assets/registry'
import { GlideSlopeIndicator, InlineCommandInput } from './FlightControlWidgets'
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
type DetailTab = 'approach' | 'vectors' | 'terminal'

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

function receiptSummary(a: Aircraft): string {
  if (a.readbackError && a.radioStage === 'READBACK_CHECK') return 'Readback mismatch — verify'
  if (a.radioStage === 'QUEUED') return `QUEUED · ${a.pending ? commands[a.pending][1] : ''}`
  if (a.radioStage === 'ATC_TX') return `Transmitting · ${a.pending ? commands[a.pending][1] : ''}`
  if (a.radioStage === 'PILOT_PAUSE' || a.radioStage === 'PILOT_READBACK') return 'Pilot readback'
  if (a.radioStage === 'CREW_PREP') return 'Crew preparing'
  if (a.authority) return `Active: ${a.authority.replaceAll('_', ' ')}`
  return 'Monitoring'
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

/**
 * Idle dock view while no flight is selected: same structural skeleton as the
 * live control pane so the dock never changes height on selection.
 */
function ControlStandbySkeleton({ docked }: { docked: boolean }) {
  const blocks = [0, 1, 2, 3]
  const nodes = [0, 1, 2, 3, 4]
  const secondary = [0, 1, 2, 3]
  return (
    <section
      className={'v3-action-console v3-deck v3-deck-standby' + (docked ? ' docked' : '')}
      aria-label="Flight control standby"
    >
      <header className="v3-deck-hero-head v3-deck-standby-head">
        <div className="v3-deck-hero-top">
          <span className="v3-deck-live-dot paused" aria-hidden="true" />
          <strong className="v3-deck-standby-title">Flight Control</strong>
          <span className="v3-deck-pill quiet">Standby</span>
          <div className="v3-toolbar-grow" />
          <span className="v3-deck-standby-hint">Select an aircraft on the field or a flight strip</span>
        </div>
      </header>

      <div className="v3-deck-body v3-ws-split v3-deck-skeleton">
        <div className="v3-fc-col v3-ws-left" aria-hidden="true">
          <div className="v3-deck-sec-head">
            <span className="v3-deck-sec-title">CONTROLS</span>
            <span className="v3-deck-sec-hint">Awaiting selection</span>
          </div>
          <div className="v3-skel-nodes">
            {nodes.map(i => (
              <div className="v3-skel-node" key={i}>
                <span className="v3-skel-node-dot" />
                <span className="v3-skel-bar v3-skel-node-label" />
              </div>
            ))}
          </div>
          <div className="v3-deck-section v3-deck-cmd-sec">
            <div className="v3-skel-cmd-grid">
              {blocks.map(i => (
                <span key={i} className={'v3-skel-block v3-skel-cmd' + (i === 0 ? ' primary' : '')} />
              ))}
            </div>
            <div className="v3-skel-secondary">
              {secondary.map(i => (
                <span key={i} className="v3-skel-block v3-skel-secondary-btn" />
              ))}
            </div>
          </div>
          <div className="v3-deck-section">
            <div className="v3-skel-rwy">
              <span className="v3-skel-bar v3-skel-rwy-lbl" />
              <div className="v3-skel-rwy-seg">
                {secondary.map(i => (
                  <span key={i} className="v3-skel-block v3-skel-rwy-btn" />
                ))}
              </div>
            </div>
          </div>
          <div className="v3-deck-strip-foot">
            <span className="v3-deck-foot-txt">
              <b>STANDBY:</b> Pick a flight to load clearances, vectors and telemetry.
            </span>
          </div>
        </div>

        <div className="v3-fc-col v3-ws-right">
          <div className="v3-ws-tabs" aria-hidden="true">
            <span className="v3-skel-tab active" />
            <span className="v3-skel-tab" />
            <span className="v3-skel-tab" />
          </div>
          <div className="v3-ws-body v3-skel-workspace" aria-hidden="true">
            <div className="v3-skel-ws-grid">
              {secondary.map(i => (
                <span key={i} className="v3-skel-block v3-skel-kv" />
              ))}
            </div>
            <div className="v3-skel-ws-area">
              {[0, 1, 2].map(i => (
                <span key={i} className="v3-skel-block v3-skel-vec" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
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
  const [detailTab, setDetailTab] = useState<DetailTab>('vectors')
  const [drafts, setDrafts] = useState(() => ({
    spd: String(speedReq),
    alt: String(altReq),
    hdg: String(direction),
  }))

  const liveSpdVal = flight
    ? flight.speedTarget > 0
      ? Math.round(flight.speedTarget)
      : Math.max(50, kt(flight.ias) || speedReq)
    : speedReq
  const liveAltVal = flight
    ? flight.assignedAltitude && flight.assignedAltitude > 0
      ? Math.round(flight.assignedAltitude)
      : Math.min(12000, Math.max(500, Math.round((flight.z * 3.28084) / 500) * 500 || altReq))
    : altReq
  const liveHdgVal = flight
    ? flight.assignedHeading > 0
      ? wrapHeadingVal(flight.assignedHeading)
      : headingMagDeg(flight.heading, s.variation)
    : direction

  useEffect(() => {
    setDrafts(prev => ({
      spd: editing === 'spd' ? prev.spd : String(liveSpdVal),
      alt: editing === 'alt' ? prev.alt : String(liveAltVal),
      hdg: editing === 'hdg' ? prev.hdg : String(liveHdgVal),
    }))
  }, [flight?.id, liveSpdVal, liveAltVal, liveHdgVal, editing])

  if (!flight) return <ControlStandbySkeleton docked={docked} />
  const defaultRunways = allRunwayEnds(s.runways)

  const livery = getAirlineLivery(flight.callsign)
  const airlineLogo = getAirlineTailDataUri(getSvgRaw, flight.callsign)
  const planeBrain = createPlaneBrain(flight)
  const guidebook = planeBrain.guidebook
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

  const currentIasKt = kt(flight.ias)
  const currentGsKt = kt(flight.gs)
  const currentHdg = headingMagDeg(flight.heading, s.variation)
  const fuelMin = Math.max(0, Math.round(flight.fuel / 60))
  const fuelLow = flight.kind === 'arrival' && fuelMin <= 15
  const followMeEligible = FOLLOW_ME_PHASES.has(flight.state)
  const receipt = receiptSummary(flight)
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
    liveText: string
    subText: string
    min: number
    max: number
    step: number
    nudge: number
    nudgeLabel: string
    wrap?: boolean
    value: string
  }[] = [
    {
      field: 'alt',
      label: 'ALTITUDE',
      unit: 'ft',
      aria: 'Request altitude (ft)',
      enabled: showAlt,
      liveText: flight.z > 0 ? `${ft(flight.z)}` : '0',
      subText:
        flight.assignedAltitude && flight.assignedAltitude > 0
          ? `TGT ${flight.assignedAltitude} ft`
          : flight.z > 0
            ? 'MSL'
            : 'GND',
      min: 500,
      max: 12000,
      step: 500,
      nudge: 500,
      nudgeLabel: '500',
      value: drafts.alt,
    },
    {
      field: 'spd',
      label: 'SPEED',
      unit: 'kt',
      aria: 'Request airspeed (kt)',
      enabled: showSpeed,
      liveText: String(flight.z > 0 ? currentIasKt : currentGsKt),
      subText: flight.z > 0 ? `GS ${currentGsKt} · Vapp ${guidebook.vappKt}` : 'GND TAXI',
      min: 50,
      max: 260,
      step: 5,
      nudge: 10,
      nudgeLabel: '10',
      value: drafts.spd,
    },
    {
      field: 'hdg',
      label: 'HEADING',
      unit: '°',
      aria: 'Heading',
      enabled: showHdg,
      liveText: String(currentHdg).padStart(3, '0'),
      subText:
        flight.assignedHeading > 0
          ? `TGT ${String(Math.round(flight.assignedHeading)).padStart(3, '0')}°`
          : `RWY ${activeRwy || '—'}`,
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
      {/* 1. Deduplicated Single-Row Flight Metadata Header (Callsign lives in dock tab) */}
      <header className="v3-deck-hero-head">
        <div className="v3-deck-hero-top">
          <span className={'v3-deck-live-dot' + (paused ? ' paused' : '')} title={paused ? 'Paused' : 'Real-time synced'} aria-hidden="true" />
          <button
            type="button"
            className="v3-deck-hero-id"
            title="Locate aircraft on field"
            aria-label="Center on aircraft"
            onClick={onLocate}
          >
            {airlineLogo ? (
              <img
                src={airlineLogo}
                alt={`${livery.name} logo`}
                className="v3-airline-logo"
                draggable={false}
              />
            ) : (
              <span
                className="v3-livery-swatch lg"
                style={{ background: livery.tail, border: '1px solid ' + livery.tailAccent }}
                aria-hidden="true"
              />
            )}
            <span className="v3-deck-airline">{livery.name}</span>
          </button>
          <span className="v3-deck-pill v3-num">{flight.type}/{flight.wake}</span>
          <span className="v3-deck-pill v3-num">{flight.registration}</span>
          <span className={'v3-kind-tag ' + (flight.kind === 'arrival' ? 'arr' : 'dep')}>
            {flight.kind === 'arrival' ? 'ARR' : 'DEP'}
          </span>
          <span className={'v3-owner-tag ' + owner.toLowerCase()}>{owner}</span>
          {linkedMovement && (
            <span className="v3-deck-pill quiet v3-num">
              {linkedMovement.origin} → {linkedMovement.destination}
            </span>
          )}
          {flight.stand && <span className="v3-deck-pill quiet v3-num">Stand {flight.stand}</span>}
          {flight.priority && <span className="v3-deck-badge warn">PRIORITY</span>}
          {flight.emergency && <span className="v3-deck-badge danger">EMERG</span>}
          <div className="v3-toolbar-grow" />
          <span className={'v3-deck-phase' + (isCautionPhase ? ' caution' : flight.cleared ? ' ok' : '')}>
            {phaseLabel}
          </span>
          <span className="v3-deck-timer v3-num" title="Time in current phase">
            {time(phaseElapsed)}
          </span>
          <button type="button" className="v3-btn v3-deck-head-btn" onClick={onOpenComposer} title="Structured command composer">
            Composer
          </button>
          {onInspect && (
            <button type="button" className="v3-btn v3-deck-head-btn" onClick={onInspect} title="Full radio logs and actions">
              Details
            </button>
          )}
          <button type="button" className="v3-toolbar-icon-btn v3-deck-close" aria-label="Locate aircraft" title="Focus aircraft on map" onClick={onLocate}>
            <Icon name="focus" size={13} />
          </button>
          <button type="button" className="v3-toolbar-icon-btn v3-deck-close" aria-label="Deselect" title="Deselect flight" onClick={onClose}>
            <Icon name="close" size={13} />
          </button>
        </div>
      </header>

      {/* Non-Scrolling 2-Pane Split Workspace (Pinned Actions + Tabbed Dedicated Module) */}
      <div className="v3-deck-body v3-ws-split">
        {/* LEFT PANE (Pinned): Flight Status & Directive Actions */}
        <div className="v3-fc-col v3-ws-left">
          <div className="v3-deck-sec-head">
            <span className="v3-deck-sec-title">CONTROLS</span>
            <span className="v3-deck-sec-hint">Flight status &amp; directive actions</span>
          </div>
          {/* Active Safety / Receipt Banners */}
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

          {/* Connected Node Stepper Timeline */}
          <div className="v3-deck-nodes" role="status" aria-label={`Flight phase ${phaseLabel}`}>
            {life.steps.map((step, idx) => {
              const status = idx < life.index ? 'done' : idx === life.index ? (life.caution ? 'caution' : 'active') : ''
              return (
                <div key={step} className={'v3-deck-node' + (status ? ' ' + status : '')}>
                  <div className="v3-deck-node-track">
                    <span className="v3-deck-node-line l" />
                    <span className="v3-deck-node-dot" />
                    <span className="v3-deck-node-line r" />
                  </div>
                  <span className="v3-deck-node-lbl">{step}</span>
                </div>
              )
            })}
          </div>

          {/* Clearances & Tactical Commands */}
          <div className="v3-deck-section v3-deck-cmd-sec">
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

          {/* Runway Selector */}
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
          </div>

          {/* Single-Line Enterprise Status Footer (Route · Receipt · Limit) */}
          <div className="v3-deck-strip-foot" aria-label="Flight route and receipt">
            <span className="v3-deck-foot-txt">
              <b>RTE:</b> {standLabel || routeText}
            </span>
            <span className="v3-deck-foot-sep">·</span>
            <span className={'v3-deck-foot-txt' + (flight.readbackError && flight.radioStage === 'READBACK_CHECK' ? ' danger' : '')}>
              <b>Receipt:</b> {receipt}
            </span>
            <span className="v3-deck-foot-sep">·</span>
            <span className="v3-deck-foot-txt v3-num">
              <b>{flight.recoveryTow?.engaged ? 'Blocker' : 'Limit'}:</b>{' '}
              {flight.recoveryTow?.engaged
                ? 'Recovery tow'
                : flight.clearanceLimitNodeId || activeRwy || statusDetail}
            </span>
          </div>
        </div>

        {/* RIGHT PANE (Tabbed Dedicated Operational Module + Pinned Command Input) */}
        {(() => {
          const rwyObj = s.runways.find(r => r.id === activeRwy || r.reciprocal === activeRwy)
          const flightRadio = s.radio
            .filter(m => m.aircraftId === flight.id || m.from === flight.callsign)
            .slice(-6)
            .reverse()
          const quickCmds: { label: string; cmd: Action; arg?: number; show: boolean }[] = [
            { label: 'SPD 180', cmd: 'speed', arg: 180, show: showSpeed },
            { label: 'ALT 2000', cmd: 'altitude', arg: 2000, show: showAlt },
            { label: 'LAND', cmd: 'land', show: actions.includes('land') },
            { label: 'GO AROUND', cmd: 'goaround', show: actions.includes('goaround') },
            { label: 'HOLD', cmd: 'hold', show: actions.includes('hold') },
            { label: 'CONTACT', cmd: 'handoff', show: actions.includes('handoff') },
          ]
          return (
            <div className="v3-fc-col v3-ws-right">
              <div className="v3-ws-tabs" role="tablist" aria-label="Telemetry views">
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'vectors'}
                  className={'v3-ws-tab' + (detailTab === 'vectors' ? ' active' : '')}
                  onClick={() => setDetailTab('vectors')}
                >
                  Telemetry
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'approach'}
                  className={'v3-ws-tab' + (detailTab === 'approach' ? ' active' : '')}
                  onClick={() => setDetailTab('approach')}
                >
                  Approach Path ({activeRwy || '—'})
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={detailTab === 'terminal'}
                  className={'v3-ws-tab' + (detailTab === 'terminal' ? ' active' : '')}
                  onClick={() => setDetailTab('terminal')}
                >
                  Command Terminal
                </button>
              </div>

              <div className="v3-ws-body">
                {detailTab === 'approach' && (
                  <div className="v3-ws-approach">
                    <GlideSlopeIndicator flight={flight} runway={rwyObj} />
                    <div className="v3-fc-quick-stack" aria-label="Quick command presets">
                      {quickCmds.map(q => (
                        <button
                          key={q.label}
                          type="button"
                          className="v3-fc-quick-btn v3-num"
                          disabled={!q.show}
                          onClick={() => (q.arg !== undefined ? onIssue(q.cmd, q.arg) : onRun(q.cmd))}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {detailTab === 'vectors' && (
                  <div className="v3-ws-vectors">
                    <div className="v3-deck-telem-4" role="region" aria-label="Aircraft telemetry">
                      <div className="v3-deck-kv">
                        <span className="v3-deck-k">{flight.z > 0 ? 'DIST' : 'STAND'}</span>
                        <span className="v3-deck-v v3-num">
                          {flight.z > 0 && flight.distance > 0 ? `${nm(flight.distance)} NM` : flight.stand || 'GND'}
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
                        <span className={'v3-deck-v v3-num' + (fuelLow ? ' danger' : '')}>{fuelMin} MIN</span>
                      </div>
                    </div>
                    <div className="v3-deck-hero-vecs" role="group" aria-label="Airspeed, altitude and heading requests">
                      {vectors.map(v => (
                        <div key={v.field} className={'v3-deck-hv-card' + (!v.enabled ? ' disabled' : '')}>
                          <span className="v3-deck-vec-lbl">{v.label}</span>
                          <div className="v3-deck-hv-edit">
                            <input
                              type="number"
                              inputMode="numeric"
                              className="v3-deck-hv-input v3-num"
                              aria-label={v.aria}
                              disabled={!v.enabled}
                              min={v.min}
                              max={v.max}
                              step={v.step}
                              value={v.enabled ? v.value : v.liveText}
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
                            <span className="v3-deck-hv-unit">{v.unit}</span>
                          </div>
                          <span className="v3-deck-hv-sub v3-num">{v.subText}</span>
                          <div className="v3-deck-nudge">
                            <button
                              type="button"
                              disabled={!v.enabled}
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
                  </div>
                )}

                {detailTab === 'terminal' && (
                  <div className="v3-ws-term">
                    <div className="v3-ws-term-log">
                      {flightRadio.length === 0 ? (
                        <div className="v3-ws-term-empty">No transmissions logged for {flight.callsign} yet.</div>
                      ) : (
                        flightRadio.map((m, i) => (
                          <div key={`${m.time}-${i}`} className={'v3-deck-radio-row ' + m.level}>
                            <time className="v3-num">{time((s.zulu - s.time + m.time + 86400) % 86400, true)}Z</time>
                            <b>{m.from}</b>
                            <span>{m.text}</span>
                          </div>
                        ))
                      )}
                    </div>
                    <div className="v3-fc-quick-stack" aria-label="Quick command presets">
                      {quickCmds.map(q => (
                        <button
                          key={q.label}
                          type="button"
                          className="v3-fc-quick-btn v3-num"
                          disabled={!q.show}
                          onClick={() => (q.arg !== undefined ? onIssue(q.cmd, q.arg) : onRun(q.cmd))}
                        >
                          {q.label}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              <div className="v3-ws-cli-bar">
                <InlineCommandInput s={s} flight={flight} onIssue={onIssue} onOpenCli={onOpenCli} />
              </div>
            </div>
          )
        })()}
      </div>
    </section>
  )
}
