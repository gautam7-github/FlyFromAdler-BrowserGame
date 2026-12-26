import React, { useEffect, useRef, useState } from 'react'
import type { Action, Aircraft, Phase, RoutePreview, Runway, SimState } from '../../model/types'
import { getAirport } from '../../model/airports'
import { isHeliType } from '../../model/airports/alder/fleet'
import { formatTcasBadge } from '../../model/brain/tcas'
import { getArrivalQueueEntry } from '../../model/ops/arrival-queue'
import {
  computeExtendNm,
  computeMinApproachKt,
  feasibleSpeedRange,
  getFuelTier,
  getVectorLockState,
} from '../../model/flight/envelope'
import { NM } from '../../model/flight/physics'
import { formatStandSummary } from '../../model/ops/arrival-prep'
import { runwayVeto } from '../../model/ops/planning'
import { graphIndex } from '../../model/surface/rails'
import { AlderSelect } from './AlderSelect'
import { GlideSlopeIndicator, InlineCommandInput, type CommandChip } from './FlightControlWidgets'
import { AirlineLogo } from './primitives'
import { Icon } from '../components/Chrome'
import {
  commands,
  formatAuthority,
  formatRadioStage,
  formatRampStage,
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
  standChoices?: string[]
  onAssignStand?: (standId: string) => void
  onSetExitMode?: (mode: 'auto' | 'early' | 'full') => void
  detailTab?: 'approach' | 'vectors' | 'console'
  setDetailTab?: (tab: 'approach' | 'vectors' | 'console') => void
  onOpenComposer: () => void
  onOpenCli: () => void
}

type VectorField = 'spd' | 'alt' | 'hdg'
type DetailTab = 'approach' | 'vectors' | 'console'
type LogFilter = 'all' | 'radio' | 'ops'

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
const ARRIVAL_PREP_PHASES = new Set<Phase>(['APPROACH', 'FINAL', 'FLARE', 'HOLD_AFTER_VACATE'])
const EXIT_MODE_PHASES = new Set<Phase>(['APPROACH', 'FINAL', 'ROLLOUT'])
const TERMINAL_LOG_PAGE = 10

function actionLabel(
  action: Action,
  flight: Aircraft,
  destination?: string,
  minSpdKt?: number,
  extendNm?: number,
) {
  if (action === 'handoff') {
    if (flight.state === 'CLIMB_OUT') return 'Contact Departure'
    if (flight.towerContactDue && flight.state === 'HOLD_SHORT') return 'Contact Tower'
    return 'Contact Ground'
  }
  if (action === 'cross') return 'Cross ' + flight.crossRunway
  if (action === 'taxi' && destination) return 'Taxi to ' + destination
  if (action === 'minimum' && minSpdKt) return `Min speed (${minSpdKt} kt)`
  if (action === 'extend' && extendNm) return `Extend (+${extendNm.toFixed(1)} NM)`
  return commands[action][1]
}

function clearanceStatusLine(a: Aircraft, activeRwy: string): string {
  if (a.readbackError && a.radioStage === 'READBACK_CHECK') return 'Readback mismatch — verify immediately'
  if (a.radioStage) {
    const stage = formatRadioStage(a.radioStage)
    const cmd = a.pending ? commands[a.pending][1] : ''
    return cmd && (a.radioStage === 'QUEUED' || a.radioStage === 'ATC_TX') ? `${stage}: ${cmd}` : stage
  }
  if (a.cleared && a.kind === 'arrival' && (a.state === 'APPROACH' || a.state === 'FINAL')) {
    return `Cleared to land RWY ${activeRwy}`
  }
  if (a.authority) return formatAuthority(a.authority)
  if (a.kind === 'arrival' && (a.state === 'APPROACH' || a.state === 'FINAL')) {
    if (!activeRwy) return a.holdingAtFix ? `Holding ${a.arrivalFix || 'IAF'} — assign a runway` : 'Awaiting runway assignment'
    return `Monitoring approach RWY ${activeRwy}`
  }
  if (a.parkingBrake) return 'Parking brake set'
  return 'Monitoring'
}

function activeRunwayEnds(runways: Runway[]): string[] {
  const out: string[] = []
  for (const r of runways) {
    if (r.active !== 'CLOSED' && !out.includes(r.id)) out.push(r.id)
  }
  return out
}

function allRunwayEnds(runways: Runway[]): string[] {
  const out = activeRunwayEnds(runways)
  for (const r of runways) {
    if (r.active !== 'CLOSED' && r.reciprocal && !out.includes(r.reciprocal)) out.push(r.reciprocal)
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
    standChoices = [],
    onAssignStand,
    onSetExitMode,
    detailTab: controlledTab,
    setDetailTab: setControlledTab,
    onOpenComposer,
    onOpenCli,
  } = props

  const [editing, setEditing] = useState<VectorField | null>(null)
  const [localTab, setLocalTab] = useState<DetailTab>('vectors')
  const detailTab = controlledTab ?? localTab
  const setDetailTab = (tab: DetailTab) => {
    setLocalTab(tab)
    setControlledTab?.(tab)
  }

  const [logLimit, setLogLimit] = useState(TERMINAL_LOG_PAGE)
  const [logFilter, setLogFilter] = useState<LogFilter>('all')
  const [showOppositeRwy, setShowOppositeRwy] = useState(false)
  const [confirmGa, setConfirmGa] = useState(false)
  const gaTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const [drafts, setDrafts] = useState(() => ({
    spd: String(speedReq),
    alt: String(altReq),
    hdg: String(direction),
  }))

  const liveAltFt = flight ? Math.max(0, Math.round(flight.z * 3.28084)) : 0
  const liveIasRaw = flight ? kt(flight.ias) : 0
  const liveHdgRaw = flight ? headingMagDeg(flight.heading, s.variation) : direction

  const targetSpd = flight && flight.speedTarget > 0 ? Math.round(flight.speedTarget) : 0
  const targetAlt = flight && flight.assignedAltitude && flight.assignedAltitude > 0 ? Math.round(flight.assignedAltitude) : 0
  const targetHdg = flight && flight.assignedHeading > 0 ? wrapHeadingVal(flight.assignedHeading) : 0

  const lockState = flight
    ? getVectorLockState(flight)
    : { speedLocked: true, altLocked: true, altFloorFt: 1500, speedReason: '', altReason: '' }

  useEffect(() => {
    setLogLimit(TERMINAL_LOG_PAGE)
    setShowOppositeRwy(false)
    setConfirmGa(false)
    setEditing(null)
    if (gaTimerRef.current) clearTimeout(gaTimerRef.current)
  }, [flight?.id])

  useEffect(() => {
    // Clear active input draft immediately if the aircraft enters the 4 DME / GS lock zone.
    if ((editing === 'alt' && lockState.altLocked) || (editing === 'spd' && lockState.speedLocked)) {
      setEditing(null)
    }
  }, [editing, lockState.altLocked, lockState.speedLocked])

  useEffect(() => {
    setDrafts(prev => ({
      spd: editing === 'spd' ? prev.spd : String(targetSpd || Math.max(50, liveIasRaw || speedReq)),
      alt: editing === 'alt' ? prev.alt : String(targetAlt || (flight && flight.z > 0 ? liveAltFt : altReq)),
      hdg: editing === 'hdg' ? prev.hdg : String(targetHdg || liveHdgRaw),
    }))
  }, [flight?.id, flight?.z, targetSpd, targetAlt, targetHdg, liveIasRaw, liveAltFt, liveHdgRaw, speedReq, altReq, editing])

  useEffect(() => () => {
    if (gaTimerRef.current) clearTimeout(gaTimerRef.current)
  }, [])

  const showSpeed = !!flight && !flight.pending && flight.z > 0 && actions.includes('speed') && !lockState.speedLocked
  const showAlt = !!flight && !flight.pending && flight.z > 0 && actions.includes('altitude') && !lockState.altLocked
  const showHdg = !!flight && !flight.pending && flight.z > 0 && actions.includes('heading')

  // Attach non-passive wheel handlers for fine draft stepping without flooding VHF PTT or scrolling the pane.
  const altRef = useRef<HTMLInputElement>(null)
  const spdRef = useRef<HTMLInputElement>(null)
  const hdgRef = useRef<HTMLInputElement>(null)

  const wheelStateRef = useRef({
    editing,
    drafts,
    altFloorFt: lockState.altFloorFt,
    altLocked: lockState.altLocked,
    speedLocked: lockState.speedLocked,
    altOk: false,
    spdOk: false,
    hdgOk: false,
    setAltReq,
    setSpeedReq,
    setDirection,
  })

  useEffect(() => {
    const entries: { ref: React.RefObject<HTMLInputElement | null>; field: VectorField; step: number; min: number; max: number; wrap?: boolean }[] = [
      { ref: altRef, field: 'alt', step: 100, min: wheelStateRef.current.altFloorFt, max: 12000 },
      { ref: spdRef, field: 'spd', step: 5, min: 50, max: 260 },
      { ref: hdgRef, field: 'hdg', step: 5, min: 1, max: 360, wrap: true },
    ]
    const cleanups: (() => void)[] = []
    for (const { ref, field, step, min, max, wrap } of entries) {
      const el = ref.current
      if (!el) continue
      const onWheel = (e: WheelEvent) => {
        const st = wheelStateRef.current
        const ok = field === 'alt' ? st.altOk : field === 'spd' ? st.spdOk : st.hdgOk
        if (!ok || Math.abs(e.deltaY) < 0.5) return
        e.preventDefault()
        const deltaSign = e.deltaY < 0 ? 1 : -1
        const effMin = field === 'alt' ? st.altFloorFt : min
        const cur = parseClamped(st.drafts[field], effMin, max, wrap) ?? effMin
        const nextVal = wrap
          ? wrapHeadingVal(cur + deltaSign * step)
          : Math.min(max, Math.max(effMin, cur + deltaSign * step))
        setEditing(field)
        setDrafts(prev => ({ ...prev, [field]: String(nextVal) }))
        if (field === 'alt') st.setAltReq(nextVal)
        if (field === 'spd') st.setSpeedReq(nextVal)
        if (field === 'hdg') st.setDirection(nextVal)
      }
      el.addEventListener('wheel', onWheel, { passive: false })
      cleanups.push(() => el.removeEventListener('wheel', onWheel))
    }
    return () => cleanups.forEach(fn => fn())
  }, [detailTab, flight?.id, showAlt, showSpeed, showHdg])

  if (!flight) return null

  const isHeli = isHeliType(flight.type)
  const w = s.weather
  const heard = flight.readbackError
  const activeRwy = runwayName(flight)
  const minSpdKt = computeMinApproachKt(flight, w)
  const extendNm = computeExtendNm(flight)
  const phaseLabel =
    flight.z > 0 && flight.distance > 0
      ? getPhase(flight).replace(/\s+\d+(?:\.\d+)?\s+NM\b/i, '')
      : getPhase(flight)
  const isCautionPhase = flight.state === 'GO_AROUND' || flight.state === 'RTO'
  const canCancel =
    flight.radioStage === 'QUEUED' || flight.radioStage === 'ATC_TX' || !!flight.conditional?.ready
  const linkedMovement = flight.movementId ? s.timetable?.find(m => m.movementId === flight.movementId) : undefined

  const orderedClearances = dock
    .filter(a => !INLINE_VECTOR_ACTIONS.has(a) && a !== 'goaround')
    .slice()
    .sort((a, b) => {
      const rank = (x: Action) => (x === 'correct' || x === 'sayagain' ? 0 : x === 'abort' ? 2 : 1)
      return rank(a) - rank(b)
    })
  const hasGoAround = dock.includes('goaround') || actions.includes('goaround')
  const gaNeedsConfirm =
    flight.cleared &&
    (flight.state === 'FLARE' || flight.state === 'ROLLOUT' || (flight.distance > 0 && flight.distance < 1.5 * NM))

  const secondaryActions = actions.filter(
    a => a !== 'assign' && a !== 'reverse' && a !== 'goaround' && !dock.includes(a) && !INLINE_VECTOR_ACTIONS.has(a),
  )

  wheelStateRef.current = {
    editing,
    drafts,
    altFloorFt: lockState.altFloorFt,
    altLocked: lockState.altLocked,
    speedLocked: lockState.speedLocked,
    altOk: showAlt,
    spdOk: showSpeed,
    hdgOk: showHdg,
    setAltReq,
    setSpeedReq,
    setDirection,
  }

  const primaryEnds = activeRunwayEnds(s.runways)
  const allEnds = allRunwayEnds(s.runways)
  const visibleRunways = (showOppositeRwy ? allEnds : primaryEnds).filter(r => choices.includes(r))
  if (flight.runway && choices.includes(flight.runway) && !visibleRunways.includes(flight.runway)) {
    visibleRunways.unshift(flight.runway)
  }
  const hasOppositeChoices = allEnds.some(r => !primaryEnds.includes(r) && choices.includes(r))
  const runwayEnabled = !flight.pending && choices.length > 0

  const currentIasKt = kt(flight.ias)
  const currentGsKt = kt(flight.gs)
  const currentHdg = headingMagDeg(flight.heading, s.variation)
  const vsFpm = flight.z > 0 ? Math.round(flight.gs * Math.sin(flight.pitch) * 196.85) : 0
  const altTrend = flight.z <= 0 ? '' : vsFpm > 120 ? ' ↑' : vsFpm < -120 ? ' ↓' : ''

  const fuelMin = Math.max(0, Math.floor(flight.fuel / 60))
  const fuelTier = getFuelTier(flight.fuel)
  const fuelBadge = fuelTier === 'mayday' ? 'MAYDAY' : fuelTier === 'min' ? 'MIN' : fuelTier === 'low' ? 'LOW' : ''

  const reverseActive = flight.recoveryTow?.mode === 'ATC_REVERSE'
  const showReverseBtn = !flight.pending && (reverseActive ? flight.recoveryTow?.status !== 'DISCONNECTING' : actions.includes('reverse'))
  const followMeEligible = FOLLOW_ME_PHASES.has(flight.state)
  const surfaceIdx = graphIndex(getAirport(s.airport).data.graph)
  const standId = flight.stand || route?.destination || ''
  const standNode = standId ? surfaceIdx.nodes.get(standId) : undefined
  const standLabel = formatStandSummary(standNode, standId)

  const showArrivalPrep = flight.kind === 'arrival' && ARRIVAL_PREP_PHASES.has(flight.state)
  const showExitMode = flight.kind === 'arrival' && !isHeli && EXIT_MODE_PHASES.has(flight.state) && !!onSetExitMode
  const exitMode = flight.exitMode ?? (flight.expedited ? 'early' : 'auto')

  const statusText = proposal
    ? proposal.reason || `Preview route to RWY ${hoverRwy}`
    : route
      ? `${standLabel || route.destination} via ${route.via.join(' › ')}`
      : flight.rampStage && flight.rampStage !== 'READY_FOR_PUSHBACK' && flight.state === 'PARKED_AT_STAND'
        ? formatRampStage(flight.rampStage)
        : clearanceStatusLine(flight, activeRwy)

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
          ? { min: lockState.altFloorFt, max: 12000, wrap: false, fallback: altReq, set: setAltReq, action: 'altitude' as Action }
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
    ref: React.RefObject<HTMLInputElement | null>
    label: string
    keycap: string
    unit: string
    aria: string
    enabled: boolean
    lockReason: string
    liveDisplay: string
    targetLine: string
    min: number
    max: number
    step: number
    nudge: number
    nudgeLabel: string
    wrap?: boolean
    value: string
    downDisabled: boolean
  }[] = [
    {
      field: 'alt',
      ref: altRef,
      label: 'Altitude',
      keycap: '',
      unit: 'ft',
      aria: 'Request altitude (ft)',
      enabled: showAlt,
      lockReason: lockState.altReason,
      liveDisplay: flight.z > 0 ? `${liveAltFt.toLocaleString()} ft${altTrend}` : '0 ft',
      targetLine: lockState.altLocked
        ? lockState.altReason
        : targetAlt > 0
          ? `Target: ${targetAlt.toLocaleString()} ft`
          : flight.z > 0
            ? 'Target: GS'
            : 'Ground',
      min: lockState.altFloorFt,
      max: 12000,
      step: 500,
      nudge: 500,
      nudgeLabel: '500',
      value: drafts.alt,
      downDisabled:
        !showAlt ||
        Math.round((parseClamped(drafts.alt, 0, 12000) ?? liveAltFt) / 500) * 500 - 500 < lockState.altFloorFt,
    },
    {
      field: 'spd',
      ref: spdRef,
      label: 'Speed',
      keycap: commands.speed[0],
      unit: 'kt',
      aria: 'Request airspeed (kt)',
      enabled: showSpeed,
      lockReason: lockState.speedReason,
      liveDisplay: `${flight.z > 0 ? currentIasKt : currentGsKt} kt`,
      targetLine: lockState.speedLocked
        ? lockState.speedReason
        : targetSpd > 0
          ? `Target: ${targetSpd} kt`
          : flight.z > 0
            ? `Vapp ${minSpdKt} kt`
            : 'Ground taxi',
      min: 50,
      max: 260,
      step: 5,
      nudge: 10,
      nudgeLabel: '10',
      value: drafts.spd,
      downDisabled: !showSpeed,
    },
    {
      field: 'hdg',
      ref: hdgRef,
      label: 'Heading',
      keycap: commands.heading[0],
      unit: '°',
      aria: 'Heading',
      enabled: showHdg,
      lockReason: flight.z > 0 && !showHdg ? `RWY ${activeRwy}` : '',
      liveDisplay: `${String(currentHdg).padStart(3, '0')}°`,
      targetLine: targetHdg > 0 ? `Target: ${String(targetHdg).padStart(3, '0')}°` : activeRwy ? `RWY ${activeRwy}` : '—',
      min: 1,
      max: 360,
      step: 5,
      nudge: 15,
      nudgeLabel: '15°',
      wrap: true,
      value: drafts.hdg,
      downDisabled: !showHdg,
    },
  ]

  const rwyObj = s.runways.find(r => r.id === activeRwy || r.reciprocal === activeRwy)
  const allFlightRadio = s.radio
    .filter(m => m.aircraftId === flight.id || m.from === flight.callsign)
    .slice()
    .reverse()
  const filteredRadio = allFlightRadio.filter(m => {
    const isSys = m.from === 'SYSTEM'
    const isOps = m.channel === 'INTPH'
    if (logFilter === 'radio') return !isOps && !isSys
    if (logFilter === 'ops') return isOps || isSys
    return true
  })
  const shownFlightRadio = filteredRadio.slice(0, logLimit)
  const hiddenFlightRadio = Math.max(0, filteredRadio.length - shownFlightRadio.length)

  const handleGoAroundClick = () => {
    if (!gaNeedsConfirm || confirmGa) {
      if (gaTimerRef.current) clearTimeout(gaTimerRef.current)
      setConfirmGa(false)
      onRun('goaround')
      return
    }
    setConfirmGa(true)
    if (gaTimerRef.current) clearTimeout(gaTimerRef.current)
    gaTimerRef.current = setTimeout(() => setConfirmGa(false), 4000)
  }

  const maxPresetKt = feasibleSpeedRange(flight.type).maxKt
  const presetKt = Math.min(180, maxPresetKt)
  const hasExtendOrbit = !!flight.fms?.kind && flight.fms.kind === 'INTERCEPT' && (flight.distance > 12 * NM)
  const approachPresets: { label: string; cmd: Action; arg?: number; active: boolean }[] = [
    ...(actions.includes('minimum')
      ? [{ label: `Min speed (${minSpdKt} kt)`, cmd: 'minimum' as Action, active: false }]
      : []),
    ...(actions.includes('extend')
      ? [{ label: `Extend approach (+${extendNm.toFixed(1)} NM)`, cmd: 'extend' as Action, active: hasExtendOrbit }]
      : []),
    ...(showSpeed
      ? [{ label: `Set ${presetKt} kt`, cmd: 'speed' as Action, arg: presetKt, active: targetSpd === presetKt }]
      : []),
    ...(showAlt
      ? [{ label: liveAltFt > 2000 ? 'Descend 2,000 ft' : 'Climb 2,000 ft', cmd: 'altitude' as Action, arg: 2000, active: targetAlt === 2000 }]
      : []),
  ]

  const cliChips: CommandChip[] = [
    ...(showSpeed ? [{ label: `SPD ${presetKt}`, cmd: `SPD ${presetKt}`, active: targetSpd === presetKt }] : []),
    ...(showAlt ? [{ label: 'ALT 2000', cmd: 'ALT 2000', active: targetAlt === 2000 }] : []),
    ...(actions.includes('minimum') ? [{ label: `MIN`, cmd: 'MIN' }] : []),
    ...(actions.includes('extend') ? [{ label: 'EXT', cmd: 'EXT' }] : []),
    ...(actions.includes('land') && activeRwy ? [{ label: `C2L ${activeRwy}`, cmd: `C2L ${activeRwy}` }] : []),
  ]

  const standOpts = standChoices.map(id => {
    const n = surfaceIdx.nodes.get(id)
    return { value: id, label: formatStandSummary(n, id) }
  })
  const distTarget = isHeli ? (flight.stand || 'HLI00') : activeRwy || 'RWY'
  const queueEntry = getArrivalQueueEntry(s, flight.id)
  const queueRanks = new Map<string, number>()
  for (const list of Object.values(s.arrivalQueues ?? {})) {
    for (const e of list) queueRanks.set(e.aircraftId, e.rank)
  }
  const tcasBadge = formatTcasBadge(flight.tcas)
  const tcasIsRa = flight.tcas?.phase === 'RA_ACTIVE' || flight.tcas?.phase === 'RA_PENDING'
  const tcasIsTa = flight.tcas?.phase === 'TA'

  return (
    <section
      key={flight.id}
      className="v3-action-console docked v3-deck v3-deck-active"
      aria-label={flight.callsign + ' actions'}
    >
      <header className="v3-deck-hero-head">
        <div className="v3-deck-hero-top">
          <div className="v3-deck-hero-id-static">
            <AirlineLogo callsign={flight.callsign} size={20} />
            <strong className="v3-num">{flight.callsign}</strong>
          </div>
          <span className="v3-deck-meta-text">{flight.type}/{flight.wake}</span>
          {linkedMovement && (
            <span className="v3-deck-meta-text">
              {linkedMovement.origin} → {linkedMovement.destination}
            </span>
          )}
          <span className={'v3-deck-phase' + (isCautionPhase ? ' caution' : flight.cleared ? ' ok' : '')}>
            {phaseLabel}
          </span>
          {flight.priority && <span className="v3-deck-badge warn">Priority</span>}
          {flight.emergency && <span className="v3-deck-badge danger">Emergency</span>}
          {queueEntry && (
            <span className="v3-deck-badge" title={`Arrival sequence on runway ${queueEntry.runway}`}>
              #{queueEntry.rank} {queueEntry.runway}
            </span>
          )}
          <div className="v3-toolbar-grow" />
          <button type="button" className="v3-btn v3-deck-head-btn" onClick={onOpenComposer}>
            Composer
          </button>
          {onInspect && (
            <button type="button" className="v3-btn v3-deck-head-btn" onClick={onInspect}>
              Details
            </button>
          )}
          <button
            type="button"
            className="v3-toolbar-icon-btn v3-deck-close"
            aria-label="Center camera on aircraft"
            title="Center camera on aircraft"
            onClick={onLocate}
          >
            <Icon name="focus" size={13} />
          </button>
          <button
            type="button"
            className="v3-btn v3-deck-deselect"
            aria-label="Deselect flight"
            title="Deselect flight (Esc)"
            onClick={onClose}
          >
            <span>Deselect</span>
            <kbd>Esc</kbd>
          </button>
        </div>
      </header>

      <div className="v3-deck-body v3-ws-split">
        <div className="v3-fc-col v3-ws-left">
          {(tcasIsRa || tcasIsTa) && (
            <div className={'v3-receipt-line ' + (tcasIsRa ? 'error' : 'warn')} role={tcasIsRa ? 'alert' : 'status'}>
              <strong>TCAS {tcasBadge}</strong>
              <span>
                {flight.tcas?.intruderCallsign ? ` vs ${flight.tcas.intruderCallsign}` : ''}
                {flight.tcas?.tauS !== undefined ? ` (${Math.round(flight.tcas.tauS)} s tau)` : ''}
              </span>
            </div>
          )}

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
                    <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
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

            {(secondaryActions.length > 0 || hasGoAround || flight.followMe || (followMeEligible && !w.lvp) || showReverseBtn) && (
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
                    <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
                  </button>
                ))}
                {(flight.followMe || (followMeEligible && !w.lvp)) && (
                  <button
                    type="button"
                    className={'v3-btn v3-deck-btn' + (flight.followMe ? ' v3-deck-escort-on' : '')}
                    aria-pressed={!!flight.followMe}
                    onClick={() => onFollowMe(!flight.followMe)}
                  >
                    {flight.followMe ? 'Dismiss follow-me' : 'Assign follow-me'}
                  </button>
                )}
                {showReverseBtn && (
                  <button
                    type="button"
                    className={'v3-btn v3-deck-btn' + (reverseActive ? ' caution' : '')}
                    title={
                      reverseActive
                        ? 'Stop reverse tow and disconnect tug'
                        : 'Call a compatible tug and rear escort to reverse clear along taxiway'
                    }
                    onClick={() => onRun(reverseActive ? 'hold' : 'reverse')}
                  >
                    {reverseActive ? 'Stop reverse tow' : 'Reverse with tug & escort'}
                  </button>
                )}
                {hasGoAround && (
                  <button
                    type="button"
                    className={'v3-btn v3-deck-btn v3-ga-btn' + (confirmGa ? ' confirming' : '')}
                    title={gaNeedsConfirm ? 'Click twice inside 1.5 NM to confirm go-around' : 'Go around [G]'}
                    onMouseEnter={() => intend('goaround')}
                    onMouseLeave={() => intend(undefined)}
                    onClick={handleGoAroundClick}
                  >
                    <kbd>G</kbd>
                    <span>{confirmGa ? 'Confirm go-around?' : 'Go around'}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {runwayEnabled && visibleRunways.length > 0 && (
            <div className="v3-deck-section v3-deck-rwy-wrap">
              <div className="v3-deck-rwy-head">
                <span className="v3-deck-rail-lbl">
                  {flight.kind === 'arrival' ? (!flight.runway ? 'Assign runway' : 'Approach') : 'Runway'}
                </span>
                {hasOppositeChoices && (
                  <button
                    type="button"
                    className="v3-rwy-opp-toggle"
                    aria-pressed={showOppositeRwy}
                    onClick={() => setShowOppositeRwy(v => !v)}
                  >
                    {showOppositeRwy ? 'Hide opposite' : 'Show opposite'}
                  </button>
                )}
              </div>
              <div
                className="v3-deck-rwy-seg"
                role="group"
                aria-label={flight.kind === 'arrival' ? 'Change approach runway' : 'Assign runway'}
              >
                {visibleRunways.map(r => {
                  const isOpp = !primaryEnds.includes(r)
                  const rwyObj = s.runways.find(rw => rw.id === r)
                  const curRwy = flight.runway ? s.runways.find(rw => rw.id === flight.runway) : undefined
                  const veto = rwyObj ? runwayVeto(flight, rwyObj, curRwy, w) : ''
                  return (
                    <button
                      key={r}
                      type="button"
                      className={'v3-deck-rwy-btn' + (isOpp ? ' opposite' : '')}
                      disabled={!!veto}
                      aria-label={'Assign runway ' + r}
                      aria-pressed={!!flight.runway && flight.runway === r}
                      title={veto || (isOpp ? `Opposite direction ${r} (check tailwind)` : `Assign runway ${r}`)}
                      onMouseEnter={() => setHoverRwy(r)}
                      onMouseLeave={() => setHoverRwy('')}
                      onFocus={() => setHoverRwy(r)}
                      onBlur={() => setHoverRwy('')}
                      onClick={() => onIssue('assign', r)}
                    >
                      {r}
                    </button>
                  )
                })}
              </div>
              {visibleRunways.every(r => {
                const rwyObj = s.runways.find(rw => rw.id === r)
                const curRwy = flight.runway ? s.runways.find(rw => rw.id === flight.runway) : undefined
                return !!rwyObj && !!runwayVeto(flight, rwyObj, curRwy, w)
              }) && (
                <p style={{ margin: '6px 0 0', fontSize: 11.5, color: 'var(--v3-warn)' }}>
                  No runway meets limits for {flight.type} right now. Hold or extend, wait for calmer wind, or go around.
                </p>
              )}
            </div>
          )}

          {showArrivalPrep && (
            <div className="v3-deck-section v3-prep-sec" aria-label="Pre-landing ground prep">
              <div className="v3-prep-row">
                <span className="v3-prep-lbl">Stand</span>
                <span className="v3-prep-val">{standLabel || 'Unassigned'}</span>
                {onAssignStand && (
                  <AlderSelect
                    size="sm"
                    align="right"
                    ariaLabel="Reassign arrival stand"
                    title={standOpts.length > 0 ? 'Reassign stand' : 'No alternate stands'}
                    value={flight.stand || ''}
                    options={standOpts.length > 0 ? standOpts : [{ value: flight.stand || '', label: 'No alternates', disabled: true }]}
                    onChange={val => {
                      if (val) onAssignStand(val)
                    }}
                  />
                )}
              </div>
              {showExitMode && (
                <div className="v3-prep-row">
                  <span className="v3-prep-lbl">Exit</span>
                  <div className="v3-exit-seg" role="group" aria-label="Preferred runway exit mode">
                    {(
                      [
                        ['auto', 'Auto vacate'],
                        ['early', 'Early exit'],
                        ['full', 'Full length'],
                      ] as const
                    ).map(([mode, label]) => (
                      <button
                        key={mode}
                        type="button"
                        className={'v3-exit-btn' + (exitMode === mode ? ' active' : '')}
                        aria-pressed={exitMode === mode}
                        onClick={() => onSetExitMode?.(mode)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="v3-deck-strip-foot" aria-label="Clearance status">
            <span className={'v3-deck-foot-txt' + (flight.readbackError && flight.radioStage === 'READBACK_CHECK' ? ' danger' : '')}>
              {statusText}
            </span>
          </div>
        </div>

        <div className="v3-fc-col v3-ws-right">
          <div className="v3-ws-tabs v3-ws-underline-tabs">
            <div className="v3-ws-tab-group" role="tablist" aria-label="Telemetry views">
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === 'vectors'}
                className={'v3-ws-tab-ul' + (detailTab === 'vectors' ? ' active' : '')}
                onClick={() => setDetailTab('vectors')}
              >
                Telemetry
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === 'approach'}
                className={'v3-ws-tab-ul' + (detailTab === 'approach' ? ' active' : '')}
                onClick={() => setDetailTab('approach')}
              >
                Approach path
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={detailTab === 'console'}
                className={'v3-ws-tab-ul' + (detailTab === 'console' ? ' active' : '')}
                onClick={() => setDetailTab('console')}
              >
                Console
              </button>
            </div>
            <div className="v3-ws-tab-metrics" role="region" aria-label="Aircraft telemetry">
              <span className="v3-ws-tab-metric">
                {flight.z > 0 ? 'Dist' : 'Stand'}{' '}
                <strong>
                  {flight.z > 0 && flight.distance > 0
                    ? `${nm(flight.distance)} NM to ${distTarget}`
                    : flight.stand || 'GND'}
                </strong>
              </span>
              <span className="v3-ws-tab-metric">
                Fuel{' '}
                <strong className={'v3-fuel-val ' + fuelTier}>
                  {fuelMin} min{fuelBadge ? ` ${fuelBadge}` : ''}
                </strong>
              </span>
            </div>
          </div>

          <div className="v3-ws-body">
            {detailTab === 'approach' && (
              <div className="v3-ws-approach-full">
                <GlideSlopeIndicator flight={flight} runway={rwyObj} traffic={s.aircraft} isHeli={isHeli} queueRanks={queueRanks} />
                {approachPresets.length > 0 && (
                  <div className="v3-approach-presets" aria-label="Approach adjustments">
                    {approachPresets.map(p => (
                      <button
                        key={p.label}
                        type="button"
                        className={'v3-fc-quick-btn' + (p.active ? ' active' : '')}
                        aria-pressed={p.active}
                        onClick={() => (p.arg !== undefined ? onIssue(p.cmd, p.arg) : onRun(p.cmd))}
                      >
                        {p.label}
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
                      <div className="v3-vec-top">
                        <span className="v3-deck-vec-lbl">{v.label}</span>
                        {v.keycap && <kbd className="v3-vec-kbd">{v.keycap}</kbd>}
                      </div>
                      <div className="v3-vec-live v3-num">{v.liveDisplay}</div>
                      <div className="v3-vec-target-row">
                        {v.enabled ? (
                          <div className="v3-deck-hv-edit" title="Scroll wheel to fine-tune, Enter to transmit">
                            <span className="v3-vec-tgt-lbl">Target</span>
                            <input
                              ref={v.ref}
                              type="number"
                              inputMode="numeric"
                              className="v3-deck-hv-input v3-num"
                              aria-label={v.aria}
                              min={v.min}
                              max={v.max}
                              step={v.step}
                              value={v.value}
                              onFocus={e => {
                                setEditing(v.field)
                                e.currentTarget.select()
                              }}
                              onChange={e => handleVectorChange(v.field, e.target.value, v.min, v.max, v.wrap)}
                              onBlur={() => {
                                setEditing(null)
                                commitVector(v.field, false)
                              }}
                              onKeyDown={e => {
                                if (e.key === 'Enter') {
                                  e.preventDefault()
                                  commitVector(v.field, true)
                                  e.currentTarget.blur()
                                }
                              }}
                            />
                            <span className="v3-deck-hv-unit">{v.unit}</span>
                          </div>
                        ) : (
                          <span className="v3-deck-hv-sub">{v.targetLine}</span>
                        )}
                      </div>
                      <div className="v3-deck-nudge">
                        <button
                          type="button"
                          disabled={v.downDisabled}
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

            {detailTab === 'console' && (
              <div className="v3-ws-term-full">
                <div className="v3-log-filter-bar" role="group" aria-label="Filter console log">
                  {(
                    [
                      ['all', 'All'],
                      ['radio', 'Radio only'],
                      ['ops', 'Ops / GSE'],
                    ] as const
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      type="button"
                      className={'v3-log-filter-btn' + (logFilter === id ? ' active' : '')}
                      aria-pressed={logFilter === id}
                      onClick={() => setLogFilter(id)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
                <div className="v3-ws-term-log">
                  {shownFlightRadio.length === 0 ? (
                    <div className="v3-ws-term-empty">No matching entries for {flight.callsign}.</div>
                  ) : (
                    <>
                      {shownFlightRadio.map((m, i) => {
                        const tag = m.from === 'SYSTEM' ? 'SYS' : m.channel === 'INTPH' ? 'OPS' : 'RADIO'
                        return (
                          <div key={`${m.time}-${i}`} className={'v3-deck-radio-row ' + m.level}>
                            <time className="v3-num">{time((s.zulu - s.time + m.time + 86400) % 86400, true)}Z</time>
                            <span className={'v3-log-tag ' + tag.toLowerCase()}>{tag}</span>
                            <b>{m.from}</b>
                            <span className="v3-log-text">{m.text}</span>
                          </div>
                        )
                      })}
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
                <InlineCommandInput
                  s={s}
                  flight={flight}
                  actions={actions}
                  choices={choices}
                  stands={standChoices}
                  chips={cliChips}
                  onIssue={onIssue}
                  onOpenCli={onOpenCli}
                />
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
