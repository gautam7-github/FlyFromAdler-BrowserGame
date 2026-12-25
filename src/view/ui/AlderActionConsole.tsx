import React, { useEffect, useState } from 'react'
import type { Action, Aircraft, Phase, RoutePreview, Runway, SimState } from '../../model/types'
import { createPlaneBrain } from '../../model/brain/plane-brain'
import { GlideSlopeIndicator, InlineCommandInput } from './FlightControlWidgets'
import { AirlineLogo } from './primitives'
import { Icon } from '../components/Chrome'
import {
  commands,
  formatAuthority,
  formatRadioStage,
  formatRampStage,
  ft,
  getPhase,
  kt,
  nm,
  runwayName,
  time,
} from '../../controller/core'

export interface AlderActionConsoleProps {
  s: SimState
  flight?: Aircraft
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
const TERMINAL_LOG_PAGE = 10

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

function receiptSummary(a: Aircraft): string {
  if (a.readbackError && a.radioStage === 'READBACK_CHECK') return 'Readback mismatch — verify'
  if (a.radioStage) {
    const stage = formatRadioStage(a.radioStage)
    const cmd = a.pending ? commands[a.pending][1] : ''
    return cmd && (a.radioStage === 'QUEUED' || a.radioStage === 'ATC_TX') ? `${stage}: ${cmd}` : stage
  }
  if (a.authority) return formatAuthority(a.authority)
  return 'Monitoring'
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

export function AlderActionConsole(props: AlderActionConsoleProps) {
  const {
    s,
    flight,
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
  const [logLimit, setLogLimit] = useState(TERMINAL_LOG_PAGE)
  const [drafts, setDrafts] = useState(() => ({
    spd: String(speedReq),
    alt: String(altReq),
    hdg: String(direction),
  }))

  const liveAltFt = flight ? Math.max(0, Math.round(flight.z * 3.28084)) : 0
  const liveIasRaw = flight ? kt(flight.ias) : 0
  const liveHdgRaw = flight ? headingMagDeg(flight.heading, s.variation) : direction

  const liveSpdVal = flight
    ? flight.speedTarget > 0
      ? Math.round(flight.speedTarget)
      : Math.max(50, liveIasRaw || speedReq)
    : speedReq
  const liveAltVal = flight
    ? flight.assignedAltitude && flight.assignedAltitude > 0
      ? Math.round(flight.assignedAltitude)
      : flight.z > 0
        ? liveAltFt
        : altReq
    : altReq
  const liveHdgVal = flight
    ? flight.assignedHeading > 0
      ? wrapHeadingVal(flight.assignedHeading)
      : liveHdgRaw
    : direction

  useEffect(() => {
    setLogLimit(TERMINAL_LOG_PAGE)
  }, [flight?.id])

  useEffect(() => {
    setDrafts(prev => ({
      spd: editing === 'spd' ? prev.spd : String(liveSpdVal),
      alt: editing === 'alt' ? prev.alt : String(liveAltVal),
      hdg: editing === 'hdg' ? prev.hdg : String(liveHdgVal),
    }))
  }, [flight?.id, liveSpdVal, liveAltVal, liveHdgVal, editing])

  if (!flight) return null

  const defaultRunways = allRunwayEnds(s.runways)
  const planeBrain = createPlaneBrain(flight)
  const guidebook = planeBrain.guidebook
  const w = s.weather
  const heard = flight.readbackError
  const activeRwy = runwayName(flight)
  const phaseLabel =
    flight.z > 0 && flight.distance > 0
      ? getPhase(flight).replace(/\s+\d+(?:\.\d+)?\s+NM\b/i, '')
      : getPhase(flight)
  const isCautionPhase = flight.state === 'GO_AROUND' || flight.state === 'RTO'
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
    ? `Emergency: ${flight.emergency}`
    : flight.followMe
      ? flight.followMe.waiting
        ? 'Follow-me waiting'
        : 'Follow-me escorting'
      : flight.recoveryTow?.engaged
        ? 'Recovery tow'
        : flight.rampStage && flight.rampStage !== 'READY_FOR_PUSHBACK' && flight.state === 'PARKED_AT_STAND'
          ? formatRampStage(flight.rampStage)
          : flight.taxiTurn
            ? 'Taxi turn'
            : flight.parkingBrake
              ? 'Brake set'
              : flight.authority
                ? formatAuthority(flight.authority)
                : flight.cleared
                  ? 'Cleared'
                  : 'Monitoring'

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
    liveVal: number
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
      label: 'Altitude',
      unit: 'ft',
      aria: 'Request altitude (ft)',
      enabled: showAlt,
      liveVal: liveAltVal,
      liveText: flight.z > 0 ? `${ft(flight.z)}` : '0',
      subText:
        flight.assignedAltitude && flight.assignedAltitude > 0
          ? `Live ${liveAltFt.toLocaleString()} ft`
          : flight.z > 0
            ? 'MSL'
            : 'Ground',
      min: 500,
      max: 12000,
      step: 500,
      nudge: 500,
      nudgeLabel: '500',
      value: drafts.alt,
    },
    {
      field: 'spd',
      label: 'Speed',
      unit: 'kt',
      aria: 'Request airspeed (kt)',
      enabled: showSpeed,
      liveVal: liveSpdVal,
      liveText: String(flight.z > 0 ? currentIasKt : currentGsKt),
      subText:
        flight.z > 0
          ? flight.speedTarget > 0
            ? `Live ${currentIasKt} kt`
            : `GS ${currentGsKt} kt Vapp ${guidebook.vappKt}`
          : 'Ground taxi',
      min: 50,
      max: 260,
      step: 5,
      nudge: 10,
      nudgeLabel: '10',
      value: drafts.spd,
    },
    {
      field: 'hdg',
      label: 'Heading',
      unit: '°',
      aria: 'Heading',
      enabled: showHdg,
      liveVal: liveHdgVal,
      liveText: String(currentHdg).padStart(3, '0'),
      subText:
        flight.assignedHeading > 0
          ? `Live ${String(currentHdg).padStart(3, '0')}°`
          : activeRwy ? `RWY ${activeRwy}` : '—',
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
    if (id.startsWith('R')) return `${id} (charter)`
    if (id.startsWith('F')) return `${id} (cargo)`
    if (['A01', 'A02', 'A03', 'A04'].includes(id)) return `${id} (small)`
    if (id.startsWith('A')) return `${id} (medium)`
    if (id.startsWith('B') || id.startsWith('C')) return `${id} (large)`
    return id
  })()

  const routeText = proposal
    ? proposal.reason || `Preview route to RWY ${hoverRwy}`
    : route
      ? `${standLabel || route.destination} via ${route.via.join(' › ')}`
      : flight.clearanceLimitNodeId
        ? `Limit ${flight.clearanceLimitNodeId}`
        : flight.sid
          ? `SID ${flight.sid}`
          : flight.stand
            ? `Stand ${standLabel || flight.stand}`
            : flight.exit
              ? `Vacate via ${flight.exit}`
              : 'Standard final'

  const rwyObj = s.runways.find(r => r.id === activeRwy || r.reciprocal === activeRwy)
  const allFlightRadio = s.radio
    .filter(m => m.aircraftId === flight.id || m.from === flight.callsign)
    .slice()
    .reverse()
  const shownFlightRadio = allFlightRadio.slice(0, logLimit)
  const hiddenFlightRadio = Math.max(0, allFlightRadio.length - shownFlightRadio.length)

  const applicableQuickCmds: { label: string; cmd: Action; arg?: number }[] = [
    ...(showSpeed ? [{ label: 'Speed 180 kt', cmd: 'speed' as Action, arg: 180 }] : []),
    ...(showAlt ? [{ label: 'Altitude 2,000 ft', cmd: 'altitude' as Action, arg: 2000 }] : []),
    ...(actions.includes('land') ? [{ label: 'Clear to land', cmd: 'land' as Action }] : []),
    ...(actions.includes('goaround') ? [{ label: 'Go around', cmd: 'goaround' as Action }] : []),
    ...(actions.includes('hold') ? [{ label: 'Hold position', cmd: 'hold' as Action }] : []),
    ...(actions.includes('handoff') ? [{ label: actionLabel('handoff', flight), cmd: 'handoff' as Action }] : []),
  ]

  return (
    <section
      key={flight.id}
      className="v3-action-console docked v3-deck v3-deck-active"
      aria-label={flight.callsign + ' actions'}
    >
      <header className="v3-deck-hero-head">
        <div className="v3-deck-hero-top">
          <button
            type="button"
            className="v3-deck-hero-id"
            title="Locate aircraft on field"
            aria-label="Center on aircraft"
            onClick={onLocate}
          >
            <AirlineLogo callsign={flight.callsign} size={22} />
            <strong className="v3-num">{flight.callsign}</strong>
          </button>
          <span className="v3-deck-meta-text">{flight.type}/{flight.wake}</span>
          {linkedMovement && (
            <span className="v3-deck-meta-text">
              {linkedMovement.origin} → {linkedMovement.destination}
            </span>
          )}
          {flight.stand && !routeText.includes(flight.stand) && (
            <span className="v3-deck-meta-text">Stand {flight.stand}</span>
          )}
          {flight.priority && <span className="v3-deck-badge warn">PRIORITY</span>}
          {flight.emergency && <span className="v3-deck-badge danger">EMERG</span>}
          <div className="v3-toolbar-grow" />
          <span className={'v3-deck-phase' + (isCautionPhase ? ' caution' : flight.cleared ? ' ok' : '')}>
            {phaseLabel}
          </span>
          <button type="button" className="v3-btn v3-deck-head-btn" onClick={onOpenComposer}>
            Open composer
          </button>
          {onInspect && (
            <button type="button" className="v3-btn v3-deck-head-btn" onClick={onInspect}>
              Flight details
            </button>
          )}
          <button
            type="button"
            className="v3-toolbar-icon-btn v3-deck-close"
            aria-label="Locate aircraft"
            title="Locate aircraft"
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
      </header>

      <div className="v3-deck-body v3-ws-split">
        <div className="v3-fc-col v3-ws-left">
          {heard && (
            <div className="v3-receipt-line error" role="alert">
              <div>
                <strong>Readback mismatch:</strong> {heard}
                {expected && <div style={{ fontSize: 12 }}>Tower sent: {expected}</div>}
                {flight.radioStage === 'READBACK_CHECK' && (
                  <div style={{ fontSize: 12 }}>
                    Verify or repeat within {Math.max(0, Math.ceil(flight.radioUntil - s.time))} s
                  </div>
                )}
              </div>
            </div>
          )}

          {flight.flow?.required && (
            <div className="v3-receipt-line warn">
              <strong>Flow EDCT {time((s.zulu - s.time + flight.flow.slot + 86400) % 86400, true)}Z</strong>
              <span>
                {flight.flow.releaseUntil && flight.flow.releaseUntil > s.time
                  ? ' Released ' + time(Math.ceil(flight.flow.releaseUntil - s.time))
                  : ' Release required'}
              </span>
            </div>
          )}

          {flight.conditional && (
            <div className="v3-receipt-line warn">
              <strong>After {flight.conditional.callsign}</strong> conditional clearance active
            </div>
          )}

          {flight.radioStage && flight.pending && !heard && (
            <div className="v3-receipt-line" role="status">
              <strong>{formatRadioStage(flight.radioStage)}</strong>
              <span> {commands[flight.pending][1]}{paused ? ' (queued while paused)' : ''}</span>
            </div>
          )}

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
                    <span>{actionLabel(action, flight, route?.destination)}</span>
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
                  Cancel call
                </button>
              )}

              {w.lvp && !flight.followMe && followMeEligible && (
                <button
                  type="button"
                  className="v3-btn v3-deck-cmd-btn"
                  title="Assign follow-me escort for low-visibility taxi"
                  onClick={() => onFollowMe(true)}
                >
                  Assign follow-me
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
                        ? 'Dismiss follow-me vehicle'
                        : 'Assign follow-me escort vehicle'
                    }
                    onClick={() => onFollowMe(!flight.followMe)}
                  >
                    {flight.followMe ? 'Dismiss follow-me' : 'Assign follow-me'}
                  </button>
                )}
              </div>
            )}
          </div>

          {runwayEnabled && runwayButtons.length > 0 && (
            <div className="v3-deck-section v3-deck-rwy-wrap">
              <div
                className="v3-deck-rwy"
                role="group"
                aria-label={flight.kind === 'arrival' ? 'Change approach runway' : 'Assign runway'}
              >
                <span className="v3-deck-rail-lbl">{flight.kind === 'arrival' ? 'Approach' : 'Runway'}</span>
                <div className="v3-deck-rwy-seg">
                  {runwayButtons
                    .filter(r => choices.includes(r))
                    .map(r => (
                      <button
                        key={r}
                        type="button"
                        className="v3-deck-rwy-btn"
                        aria-label={'Assign runway ' + r}
                        aria-pressed={flight.runway === r}
                        title={`Assign runway ${r} (hover to preview path)`}
                        onMouseEnter={() => setHoverRwy(r)}
                        onMouseLeave={() => setHoverRwy('')}
                        onFocus={() => setHoverRwy(r)}
                        onBlur={() => setHoverRwy('')}
                        onClick={() => onIssue('assign', r)}
                      >
                        {r}
                      </button>
                    ))}
                </div>
              </div>
            </div>
          )}

          <div className="v3-deck-strip-foot" aria-label="Flight route and receipt">
            <span className="v3-deck-foot-txt">
              <b>Route:</b> {routeText}
            </span>
            <span className={'v3-deck-foot-txt' + (flight.readbackError && flight.radioStage === 'READBACK_CHECK' ? ' danger' : '')}>
              <b>Receipt:</b> {receipt}
            </span>
            <span className="v3-deck-foot-txt">
              <b>{flight.recoveryTow?.engaged ? 'Blocker' : 'Limit'}:</b>{' '}
              {flight.recoveryTow?.engaged
                ? 'Recovery tow'
                : flight.clearanceLimitNodeId || activeRwy || statusDetail}
            </span>
          </div>
        </div>

        <div className="v3-fc-col v3-ws-right">
          <div className="v3-ws-tabs">
            <div className="mac-tab-track" role="tablist" aria-label="Telemetry views">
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
                Approach path
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === 'terminal'}
                className={'v3-ws-tab' + (detailTab === 'terminal' ? ' active' : '')}
                onClick={() => setDetailTab('terminal')}
              >
                Terminal
              </button>
            </div>
            <div className="v3-ws-tab-metrics" role="region" aria-label="Aircraft telemetry">
              <span className="v3-ws-tab-metric">
                {flight.z > 0 ? 'Distance' : 'Stand'}{' '}
                <strong>
                  {flight.z > 0 && flight.distance > 0 ? `${nm(flight.distance)} NM` : flight.stand || 'GND'}
                </strong>
              </span>
              <span className="v3-ws-tab-metric">
                Fuel <strong className={fuelLow ? 'danger' : ''}>{fuelMin} min</strong>
              </span>
            </div>
          </div>

          <div className="v3-ws-body">
            {detailTab === 'approach' && (
              <div className="v3-ws-approach">
                <GlideSlopeIndicator flight={flight} runway={rwyObj} />
                {applicableQuickCmds.length > 0 && (
                  <div className="v3-fc-quick-stack" aria-label="Quick commands">
                    {applicableQuickCmds.map(q => (
                      <button
                        key={q.label}
                        type="button"
                        className="v3-fc-quick-btn"
                        onClick={() => (q.arg !== undefined ? onIssue(q.cmd, q.arg) : onRun(q.cmd))}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {detailTab === 'vectors' && (
              <div className="v3-ws-vectors">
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
                          value={v.enabled ? (editing === v.field ? v.value : String(v.liveVal)) : v.liveText}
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
                      <span className="v3-deck-hv-sub">{v.subText}</span>
                      <div className="v3-deck-nudge">
                        <button
                          type="button"
                          disabled={!v.enabled}
                          aria-label={`Decrease ${v.label.toLowerCase()} by ${v.nudgeLabel}`}
                          onClick={() => {
                            const rawBase = parseClamped(v.value, v.min, v.max, v.wrap) ?? v.min
                            const base = v.field === 'alt' ? Math.round(rawBase / 500) * 500 : rawBase
                            commitVector(v.field, true, base - v.nudge)
                          }}
                        >
                          −{v.nudgeLabel}
                        </button>
                        <button
                          type="button"
                          disabled={!v.enabled}
                          aria-label={`Increase ${v.label.toLowerCase()} by ${v.nudgeLabel}`}
                          onClick={() => {
                            const rawBase = parseClamped(v.value, v.min, v.max, v.wrap) ?? v.min
                            const base = v.field === 'alt' ? Math.round(rawBase / 500) * 500 : rawBase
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
                  {shownFlightRadio.length === 0 ? (
                    <div className="v3-ws-term-empty">No transmissions for {flight.callsign} yet.</div>
                  ) : (
                    <>
                      {shownFlightRadio.map((m, i) => (
                        <div key={`${m.time}-${i}`} className={'v3-deck-radio-row ' + m.level}>
                          <time className="v3-num">{time((s.zulu - s.time + m.time + 86400) % 86400, true)}Z</time>
                          <b>{m.from}</b>
                          <span>{m.text}</span>
                        </div>
                      ))}
                      {hiddenFlightRadio > 0 && (
                        <button
                          type="button"
                          className="v3-show-more"
                          onClick={() => setLogLimit(n => n + TERMINAL_LOG_PAGE)}
                        >
                          Show more ({hiddenFlightRadio})
                        </button>
                      )}
                    </>
                  )}
                </div>
                {applicableQuickCmds.length > 0 && (
                  <div className="v3-fc-quick-stack" aria-label="Quick commands">
                    {applicableQuickCmds.map(q => (
                      <button
                        key={q.label}
                        type="button"
                        className="v3-fc-quick-btn"
                        onClick={() => (q.arg !== undefined ? onIssue(q.cmd, q.arg) : onRun(q.cmd))}
                      >
                        {q.label}
                      </button>
                    ))}
                  </div>
                )}
                <InlineCommandInput s={s} flight={flight} onIssue={onIssue} onOpenCli={onOpenCli} />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
