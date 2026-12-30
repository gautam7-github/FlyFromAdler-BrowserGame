import React, { useEffect, useRef, useState } from 'react'
import type { Action, Aircraft, Phase, RoutePreview, Runway, SimState } from '../../model/types'
import { getAirport } from '../../model/airports'
import { isHeliType } from '../../model/airports/adler/compat/fleet'
import { ownerOf } from './AlderStripRail'
import type { DeskScope } from './tokens'
import { deriveReceiptState, type EphemeralReceipt } from '../../controller/receiptState'
import { formatTcasBadge } from '../../model/brain/tcas'
import {
  computeExtendNm,
  computeMinApproachKt,
  getFuelTier,
  getVectorLockState,
} from '../../model/flight/envelope'
import { NM } from '../../model/flight/physics'
import { formatStandSummary } from '../../model/ops/arrival-prep'
import { runwayVeto } from '../../model/ops/planning'
import { graphIndex } from '../../model/surface/rails'
import { AlderSelect } from './AlderSelect'
import { ApproachSlotDeck } from './FlightControlWidgets'
import { PilotAvatar, PilotBadge, generatePilotProfile } from './pilot'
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
  desk?: DeskScope
  pinned?: boolean
  ephemeralReceipt?: EphemeralReceipt
  onRectChange?: (rect: { width: number; height: number } | null) => void
  onBackToRequests?: () => void
  onOpenFlightMenu?: (anchorEl: HTMLElement | null) => void
}

type VectorField = 'spd' | 'alt' | 'hdg'
type DetailTab = 'approach' | 'vectors' | 'console'
type CardTab = 'none' | 'approach' | 'vectors' | 'ops' | 'status'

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
const SPACING_RAIL_ACTIONS = new Set<Action>(['minimum', 'extend'])
const ARRIVAL_PREP_PHASES = new Set<Phase>(['APPROACH', 'FINAL', 'FLARE', 'HOLD_AFTER_VACATE'])
const EXIT_MODE_PHASES = new Set<Phase>(['APPROACH', 'FINAL', 'ROLLOUT'])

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
    if (!activeRwy && !isHeliType(a.type)) return a.holdingAtFix ? `Holding ${a.arrivalFix || 'IAF'} — assign a runway` : 'Awaiting runway assignment'
    return activeRwy ? `Monitoring approach RWY ${activeRwy}` : 'Monitoring arrival'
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
    desk = 'BOTH',
    pinned = false,
    ephemeralReceipt,
    onRectChange,
    onBackToRequests,
    onOpenFlightMenu,
  } = props

  const cardRef = useRef<HTMLElement>(null)
  useEffect(() => {
    if (!onRectChange) return
    const el = cardRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const report = () => {
      const r = el.getBoundingClientRect()
      onRectChange({ width: Math.round(r.width), height: Math.round(r.height) })
    }
    report()
    const obs = new ResizeObserver(report)
    obs.observe(el)
    return () => {
      obs.disconnect()
      onRectChange(null)
    }
  }, [flight?.id, onRectChange])

  const [editing, setEditing] = useState<VectorField | null>(null)
  const [cardTab, setCardTab] = useState<CardTab>('none')
  const [localTab, setLocalTab] = useState<DetailTab>('vectors')
  const detailTab = controlledTab ?? localTab
  useEffect(() => {
    setCardTab('none')
  }, [flight?.id])
  const setDetailTab = (tab: DetailTab) => {
    setLocalTab(tab)
    setControlledTab?.(tab)
  }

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
    .filter(a => !INLINE_VECTOR_ACTIONS.has(a) && !SPACING_RAIL_ACTIONS.has(a) && a !== 'goaround')
    .slice()
    .sort((a, b) => {
      const rank = (x: Action) => (x === 'correct' || x === 'sayagain' ? 0 : x === 'abort' ? 2 : 1)
      return rank(a) - rank(b)
    })
  const spacingActions = actions.filter(a => SPACING_RAIL_ACTIONS.has(a))
  const hasGoAround = dock.includes('goaround') || actions.includes('goaround')
  const gaNeedsConfirm =
    flight.cleared &&
    (flight.state === 'FLARE' || flight.state === 'ROLLOUT' || (flight.distance > 0 && flight.distance < 1.5 * NM))

  const secondaryActions = actions.filter(
    a =>
      a !== 'assign' &&
      a !== 'reverse' &&
      a !== 'goaround' &&
      !SPACING_RAIL_ACTIONS.has(a) &&
      !dock.includes(a) &&
      !INLINE_VECTOR_ACTIONS.has(a),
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
      label: 'ALT',
      keycap: '',
      unit: 'ft',
      aria: 'Request altitude (ft)',
      enabled: showAlt,
      lockReason: lockState.altReason,
      liveDisplay: flight.z > 0 ? `${liveAltFt.toLocaleString()} ft${altTrend}` : '0 ft',
      targetLine: lockState.altLocked
        ? lockState.altReason
        : targetAlt > 0
          ? `Target ${targetAlt.toLocaleString()} ft`
          : flight.z > 0
            ? 'On GS'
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
      label: 'SPD',
      keycap: commands.speed[0],
      unit: 'kt',
      aria: 'Request airspeed (kt)',
      enabled: showSpeed,
      lockReason: lockState.speedReason,
      liveDisplay: `${flight.z > 0 ? currentIasKt : currentGsKt} kt`,
      targetLine: lockState.speedLocked
        ? lockState.speedReason
        : targetSpd > 0
          ? `Target ${targetSpd} kt`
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
      label: 'HDG',
      keycap: commands.heading[0],
      unit: '°',
      aria: 'Heading',
      enabled: showHdg,
      lockReason: flight.z > 0 && !showHdg ? (activeRwy ? `RWY ${activeRwy}` : 'Assign RWY') : '',
      liveDisplay: `${String(currentHdg).padStart(3, '0')}°`,
      targetLine:
        targetHdg > 0
          ? `Target ${String(targetHdg).padStart(3, '0')}°`
          : activeRwy
            ? `RWY ${activeRwy}`
            : flight.z > 0
              ? 'Assign RWY'
              : 'On ground',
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

  const standOpts = standChoices.map(id => {
    const n = surfaceIdx.nodes.get(id)
    return { value: id, label: formatStandSummary(n, id) }
  })
  const distTarget = isHeli ? (flight.stand || 'HLI00') : activeRwy || 'RWY'
  const queueRanks = new Map<string, number>()
  for (const list of Object.values(s.arrivalQueues ?? {})) {
    for (const e of list) queueRanks.set(e.aircraftId, e.rank)
  }
  const tcasBadge = formatTcasBadge(flight.tcas)
  const tcasIsRa = flight.tcas?.phase === 'RA_ACTIVE' || flight.tcas?.phase === 'RA_PENDING'
  const tcasIsTa = flight.tcas?.phase === 'TA'

  const awaitingRunway = !isHeli && flight.kind === 'arrival' && !flight.runway && runwayEnabled && visibleRunways.length > 0
  const phaseToneClass = isCautionPhase ? ' caution' : flight.cleared ? ' ok' : awaitingRunway ? ' warn' : ''

  const runwayQueueCount = (rwyId: string) => {
    const arrQ = s.arrivalQueues?.[rwyId]?.length ?? 0
    if (arrQ > 0) return arrQ
    return s.aircraft.filter(a => a.runway === rwyId && (a.state === 'HOLD_SHORT' || a.state === 'APPROACH' || a.state === 'FINAL')).length
  }

  const hasPrimaryAlert =
    tcasIsRa || tcasIsTa || !!heard || !!flight.flow?.required || !!flight.conditional || (!!flight.radioStage && !!flight.pending && !heard)
  const latestRadio = allFlightRadio[0]
  const showGsStrip = flight.kind === 'arrival' && !isHeli && flight.z > 0 && flight.distance > 0 && !!flight.runway
  const isAirborne = flight.z > 0
  const unlockedVectors = vectors.filter(v => v.enabled)
  const lockedVectors = vectors.filter(v => !v.enabled)
  const exitLabel = exitMode === 'early' ? 'Early exit' : exitMode === 'full' ? 'Full length' : 'Auto vacate'
  const showStandEdit = detailTab === 'console'
  const flightOwner = ownerOf(flight)
  const crossDeskWarn = desk !== 'BOTH' && flightOwner !== desk
  const crossDeskText =
    flightOwner === 'TWR'
      ? `Tower clearance — focus is ${desk === 'GND' ? 'Ground' : desk}`
      : flightOwner === 'GND'
        ? `Ground clearance — focus is ${desk === 'TWR' ? 'Tower' : desk}`
        : `Departure handoff — focus is ${desk === 'GND' ? 'Ground' : 'Tower'}`
  const showReverseInline = showReverseBtn && (flight.state === 'HOLD_POSITION' || reverseActive)
  const showFollowMeExtra = flight.followMe || (followMeEligible && !w.lvp)
  const hasMoreOps =
    spacingActions.length > 0 ||
    secondaryActions.length > 0 ||
    showFollowMeExtra ||
    (showReverseBtn && !showReverseInline) ||
    showStandEdit ||
    showArrivalPrep

  const receipt = deriveReceiptState(flight, actions, s, ephemeralReceipt)
  const pilotProfile = generatePilotProfile(`${flight.id}:${flight.callsign}`, {
    isHeli,
    isGa: flight.type.toUpperCase() === 'C172',
    livery: flight.livery,
  })
  const primaryCta = orderedClearances[0]
  const extraClearances = orderedClearances.slice(1)
  const showOpsTab =
    showArrivalPrep ||
    showReverseInline ||
    showReverseBtn ||
    showFollowMeExtra ||
    spacingActions.length > 0 ||
    secondaryActions.length > 0 ||
    extraClearances.length > 0 ||
    (runwayEnabled && !awaitingRunway && visibleRunways.length > 0)
  const hasCriticalAlert =
    tcasIsRa || tcasIsTa || !!heard || crossDeskWarn || fuelTier === 'min' || fuelTier === 'mayday'
  const showFuelL1 = fuelTier === 'low' || fuelTier === 'min' || fuelTier === 'mayday'
  const tabs: { id: Exclude<CardTab, 'none'>; label: string }[] = [
    ...(showGsStrip ? [{ id: 'approach' as const, label: 'Approach' }] : []),
    ...(isAirborne ? [{ id: 'vectors' as const, label: 'Vectors' }] : []),
    ...(showOpsTab ? [{ id: 'ops' as const, label: 'Ops' }] : []),
    { id: 'status', label: 'Status' },
  ]
  const activeCardTab: CardTab =
    cardTab !== 'none' && tabs.some(t => t.id === cardTab) ? cardTab : 'none'
  const toggleCardTab = (id: Exclude<CardTab, 'none'>) => {
    setCardTab(prev => (prev === id ? 'none' : id))
    if (id === 'approach') setDetailTab('approach')
    if (id === 'vectors') setDetailTab('vectors')
    if (id === 'ops') setDetailTab('console')
  }
  const runwayDropdownOptions = visibleRunways.map(r => {
    const rw = s.runways.find(rwItem => rwItem.id === r)
    const curRwy = flight.runway ? s.runways.find(rwItem => rwItem.id === flight.runway) : undefined
    const veto = rw ? runwayVeto(flight, rw, curRwy, w) : ''
    const hw = rw ? Math.round(rw.headwind) : 0
    const xw = rw ? Math.round(Math.abs(rw.crosswind)) : 0
    const qCount = runwayQueueCount(r)
    return {
      value: r,
      label: veto
        ? `${r} · Limit`
        : `${r} · ${hw >= 0 ? `HW ${hw}` : `TW ${Math.abs(hw)}`} · XW ${xw} · Q${qCount}`,
      disabled: !!veto,
    }
  })

  return (
    <section
      ref={cardRef}
      key={flight.id}
      className={'v3-fpc' + (pinned ? ' is-pinned' : '')}
      aria-label={flight.callsign + ' actions'}
      onContextMenu={
        onOpenFlightMenu
          ? e => {
              e.preventDefault()
              onOpenFlightMenu(e.currentTarget)
            }
          : undefined
      }
    >
      {/* LEVEL 1 — Glance & Act (always visible, 0 clicks) */}
      <header className="v3-fpc-l1-head">
        {onBackToRequests && (
          <button
            type="button"
            className="v3-fpc-back"
            aria-label="Back to Requests"
            onClick={onBackToRequests}
          >
            ← Requests
          </button>
        )}
        <PilotAvatar profile={pilotProfile} size={24} />
        <strong className="v3-fpc-l1-cs">{flight.callsign}</strong>
        <span className="v3-fpc-l1-type">{flight.type}/{flight.wake}</span>
        <span
          className={'v3-receipt-pill state-' + receipt.state.toLowerCase().replaceAll(' ', '-')}
          role="status"
          aria-label={`Receipt state: ${receipt.state}`}
        >
          {receipt.state}
        </span>
        <div className="v3-toolbar-grow" />
        {onOpenFlightMenu && (
          <button
            type="button"
            className="v3-toolbar-icon-btn v3-fpc-icon"
            aria-label="More flight actions"
            aria-haspopup="menu"
            title="Context menu (right-click)"
            onClick={e => onOpenFlightMenu(e.currentTarget)}
          >
            ⋯
          </button>
        )}
        <button
          type="button"
          className="v3-toolbar-icon-btn v3-fpc-icon"
          aria-label="Center camera on aircraft"
          title="Locate aircraft"
          onMouseDown={e => e.preventDefault()}
          onClick={onLocate}
        >
          <Icon name="focus" size={12} />
        </button>
        <button
          type="button"
          className="v3-fpc-close"
          aria-label="Deselect flight"
          title="Deselect flight (Esc)"
          onClick={onClose}
        >
          <span>Deselect</span>
          <kbd>Esc</kbd>
        </button>
      </header>

      {/* Conditional critical alerts stay L1 regardless of active tab */}
      {hasCriticalAlert && (
        <div className="v3-fpc-alerts">
          {crossDeskWarn && (
            <div className="v3-fpc-desk-warn" role="status">
              <span aria-hidden="true">!</span>
              <span>{crossDeskText}</span>
            </div>
          )}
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
                {expected && <div className="v3-fpc-note">Tower sent: {expected}</div>}
                {flight.radioStage === 'READBACK_CHECK' && (
                  <div className="v3-fpc-note">
                    Verify or repeat within {Math.max(0, Math.ceil(flight.radioUntil - s.time))} s
                  </div>
                )}
              </div>
            </div>
          )}
          {(fuelTier === 'min' || fuelTier === 'mayday') && (
            <div className={'v3-receipt-line ' + (fuelTier === 'mayday' ? 'error' : 'warn')} role="alert">
              <strong>{fuelTier === 'mayday' ? 'Fuel mayday' : 'Minimum fuel'}</strong>
              <span className="v3-num">{fuelMin} min remaining</span>
            </div>
          )}
        </div>
      )}

      {/* 1-line core spatial number */}
      <div className="v3-fpc-l1-spatial">
        <strong className="v3-num">
          {flight.z > 0 && flight.distance > 0
            ? `${nm(flight.distance)} NM to ${distTarget} · ${liveAltFt.toLocaleString()} ft`
            : flight.z > 0
              ? `${liveAltFt.toLocaleString()} ft`
              : flight.stand || 'GND'}
        </strong>
        <span className={'v3-deck-phase' + phaseToneClass}>{phaseLabel}</span>
        {showFuelL1 && (
          <span className={'v3-fuel-val v3-num ' + fuelTier}>
            {fuelMin} min{fuelBadge ? ` ${fuelBadge}` : ''}
          </span>
        )}
      </div>

      {/* Single next decision: primary CTA, unassigned runway picker, or Runway dropdown */}
      {(primaryCta || canCancel || (w.lvp && !flight.followMe && followMeEligible)) && (
        <div className="v3-fpc-section v3-fpc-primary">
          {primaryCta && (
            <button
              key={primaryCta}
              type="button"
              className={
                'v3-btn v3-deck-cmd-btn v3-fpc-cta' +
                (CAUTION_ACTIONS.has(primaryCta) ? ' caution' : ' primary')
              }
              title={paused ? 'Queue while paused' : undefined}
              onMouseEnter={() => intend(primaryCta)}
              onMouseLeave={() => intend(undefined)}
              onFocus={() => intend(primaryCta)}
              onBlur={() => intend(undefined)}
              onClick={() => onRun(primaryCta)}
            >
              {commands[primaryCta][0] && <kbd>{commands[primaryCta][0]}</kbd>}
              <span>{actionLabel(primaryCta, flight, route?.destination, minSpdKt, extendNm)}</span>
            </button>
          )}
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
      )}

      {runwayEnabled && visibleRunways.length > 0 && awaitingRunway && (
        <div className="v3-fpc-section">
          <div className="v3-fpc-head-row">
            <span className="v3-fpc-lbl urgent">Assign runway</span>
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
          <div className="v3-fpc-rwy-grid" role="group" aria-label="Assign runway">
            {visibleRunways.map(r => {
              const isOpp = !primaryEnds.includes(r)
              const rw = s.runways.find(rwItem => rwItem.id === r)
              const curRwy = flight.runway ? s.runways.find(rwItem => rwItem.id === flight.runway) : undefined
              const veto = rw ? runwayVeto(flight, rw, curRwy, w) : ''
              const hw = rw ? Math.round(rw.headwind) : 0
              const xw = rw ? Math.round(Math.abs(rw.crosswind)) : 0
              const qCount = runwayQueueCount(r)
              return (
                <button
                  key={r}
                  type="button"
                  className={'v3-fpc-rwy-btn' + (isOpp ? ' opposite' : '')}
                  disabled={!!veto}
                  aria-label={'Assign runway ' + r}
                  aria-pressed={false}
                  title={veto || (isOpp ? `Opposite direction ${r} (check tailwind)` : `Assign runway ${r}`)}
                  onMouseEnter={() => setHoverRwy(r)}
                  onMouseLeave={() => setHoverRwy('')}
                  onFocus={() => setHoverRwy(r)}
                  onBlur={() => setHoverRwy('')}
                  onClick={() => onIssue('assign', r)}
                >
                  <span className="v3-fpc-rwy-top">
                    <strong className="v3-num">{r}</strong>
                    <span className="v3-fpc-rwy-role">{veto ? 'Limit' : rw?.active ?? ''}</span>
                  </span>
                  <span className="v3-fpc-rwy-meta v3-num">
                    {veto
                      ? hw < 0
                        ? `TW ${Math.abs(hw)} kt`
                        : `XW ${xw} kt`
                      : `${hw >= 0 ? `HW ${hw}` : `TW ${Math.abs(hw)}`} · XW ${xw} · Q${qCount}`}
                  </span>
                </button>
              )
            })}
          </div>
          {visibleRunways.every(r => {
            const rw = s.runways.find(rwItem => rwItem.id === r)
            const curRwy = flight.runway ? s.runways.find(rwItem => rwItem.id === flight.runway) : undefined
            return !!rw && !!runwayVeto(flight, rw, curRwy, w)
          }) && (
            <p className="v3-fpc-veto-note">
              No runway meets limits for {flight.type} right now. Hold or extend, wait for calmer wind, or go around.
            </p>
          )}
        </div>
      )}

      {runwayEnabled && visibleRunways.length > 0 && !awaitingRunway && (
        <div className="v3-fpc-rwy-dd-row">
          <span className="v3-fpc-lbl">Runway</span>
          <AlderSelect
            size="sm"
            align="right"
            ariaLabel={flight.kind === 'arrival' ? 'Change approach runway' : 'Assign runway'}
            value={flight.runway}
            options={runwayDropdownOptions}
            onChange={val => {
              if (val && val !== flight.runway) onIssue('assign', val)
            }}
          />
        </div>
      )}

      {hasGoAround && (
        <div className="v3-fpc-abort">
          <button
            type="button"
            className={'v3-btn v3-deck-btn v3-ga-btn v3-fpc-ga-btn' + (confirmGa ? ' confirming' : '')}
            title={gaNeedsConfirm ? 'Click twice inside 1.5 NM to confirm go-around' : 'Go around [G]'}
            onMouseEnter={() => intend('goaround')}
            onMouseLeave={() => intend(undefined)}
            onClick={handleGoAroundClick}
          >
            <kbd>G</kbd>
            <span>{confirmGa ? 'Confirm go-around?' : 'Go around'}</span>
          </button>
        </div>
      )}

      {/* Progressive Levels 2–3 tab strip (collapsed by default -> strict L1!) */}
      <div className="v3-fpc-tabs" role="tablist" aria-label="Aircraft details">
        {tabs.map(t => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={activeCardTab === t.id}
            className={'v3-fpc-tab' + (activeCardTab === t.id ? ' active' : '')}
            onClick={() => toggleCardTab(t.id)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* LEVEL 2: Approach deck (on click) */}
      {activeCardTab === 'approach' && showGsStrip && (
        <div className="v3-fpc-section" role="tabpanel" aria-label="Approach">
          <ApproachSlotDeck
            flight={flight}
            runway={rwyObj}
            traffic={s.aircraft}
            state={s}
            isHeli={isHeli}
            queueRanks={queueRanks}
            defaultTab={detailTab === 'approach' ? 'sightline' : 'slot'}
          />
        </div>
      )}

      {/* LEVEL 2: Vectors (on click) */}
      {activeCardTab === 'vectors' && isAirborne && (
        <div className="v3-fpc-section" role="tabpanel" aria-label="Airspeed, altitude and heading requests">
          {unlockedVectors.length > 0 && (
            <div className="v3-fpc-vec-list">
              {unlockedVectors.map(v => (
                <div key={v.field} className="v3-fpc-vec-row">
                  <div className="v3-fpc-vec-lbl">
                    <span>{v.label}</span>
                    {v.keycap && <kbd className="v3-vec-kbd">{v.keycap}</kbd>}
                  </div>
                  <strong className="v3-fpc-vec-live v3-num">{v.liveDisplay}</strong>
                  <div className="v3-deck-hv-edit" title="Scroll wheel to fine-tune, Enter to transmit">
                    <span className="v3-vec-tgt-lbl">Target</span>
                    <input
                      ref={v.ref}
                      type="number"
                      inputMode="numeric"
                      className="v3-deck-hv-input v3-num v3-fpc-vec-input"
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
                  <div className="v3-fpc-nudge">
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
          )}
          {lockedVectors.length > 0 && (
            <div className="v3-fpc-vec-locked v3-num">
              {lockedVectors.map(v => `${v.label}: ${v.targetLine}`).join(' · ')}
            </div>
          )}
        </div>
      )}

      {/* LEVEL 2: Ops (stand, exit, spacing, opposite runways, secondary clearances) */}
      {activeCardTab === 'ops' && (
        <div className="v3-fpc-section v3-fpc-ops-panel" role="tabpanel" aria-label="Operations">
          {showArrivalPrep && (
            <div className="v3-fpc-prep-drawer">
              <div className="v3-fpc-head-row">
                <span className="v3-fpc-prep-sum">
                  Stand <strong className="v3-num">{standId || 'TBD'}</strong>
                  {showExitMode ? <> · <strong>{exitLabel}</strong></> : null}
                  {standNode?.terminal ? <span className="v3-fpc-prep-term"> · {standNode.terminal}</span> : null}
                </span>
              </div>
              {onAssignStand && (
                <AlderSelect
                  size="sm"
                  align="left"
                  ariaLabel="Reassign arrival stand"
                  title={standOpts.length > 0 ? 'Reassign stand' : 'No alternate stands'}
                  value={flight.stand || ''}
                  options={standOpts.length > 0 ? standOpts : [{ value: flight.stand || '', label: 'No alternates', disabled: true }]}
                  onChange={val => {
                    if (val) onAssignStand(val)
                  }}
                />
              )}
              {showExitMode && (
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
              )}
            </div>
          )}

          {runwayEnabled && hasOppositeChoices && !awaitingRunway && (
            <button
              type="button"
              className="v3-rwy-opp-toggle"
              aria-pressed={showOppositeRwy}
              onClick={() => setShowOppositeRwy(v => !v)}
            >
              {showOppositeRwy ? 'Hide opposite runways' : 'Show opposite runways'}
            </button>
          )}

          <div className="v3-fpc-ops-grid">
            {extraClearances.map(action => (
              <button
                key={action}
                type="button"
                className="v3-btn v3-deck-btn v3-fpc-sec-btn"
                onClick={() => onRun(action)}
              >
                {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
              </button>
            ))}
            {spacingActions.map(action => (
              <button
                key={action}
                type="button"
                className="v3-btn v3-deck-btn v3-fpc-sec-btn"
                onClick={() => onRun(action)}
              >
                {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
              </button>
            ))}
            {secondaryActions.map(action => (
              <button
                key={action}
                type="button"
                className="v3-btn v3-deck-btn v3-fpc-sec-btn"
                onClick={() => onRun(action)}
              >
                {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
              </button>
            ))}
            {(showFollowMeExtra || flight.followMe) && (
              <button
                type="button"
                className={'v3-btn v3-deck-btn v3-fpc-sec-btn' + (flight.followMe ? ' v3-deck-escort-on' : '')}
                aria-pressed={!!flight.followMe}
                onClick={() => onFollowMe(!flight.followMe)}
              >
                {flight.followMe ? 'Dismiss follow-me' : 'Assign follow-me'}
              </button>
            )}
            {(showReverseInline || showReverseBtn) && (
              <button
                type="button"
                className={'v3-btn v3-deck-btn v3-fpc-sec-btn' + (reverseActive ? ' caution' : '')}
                onClick={() => onRun(reverseActive ? 'hold' : 'reverse')}
              >
                {reverseActive ? 'Stop reverse tow' : 'Reverse with tug & escort'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* LEVEL 3: Status & Crew (pilot badge, 7 dimensions, receipt detail, radio, tools) */}
      {activeCardTab === 'status' && (
        <div className="v3-fpc-section v3-fpc-status-panel" role="tabpanel" aria-label="Status and crew">
          <PilotBadge flight={flight} size={36} />
          <div className="v3-fpc-meta-row">
            <span className="v3-fpc-route">
              {linkedMovement ? `${linkedMovement.origin} → ${linkedMovement.destination}` : flight.kind === 'arrival' ? 'Inbound' : 'Outbound'}
            </span>
            <span className="v3-receipt-detail">{receipt.detail}</span>
          </div>
          <dl className="v3-fpc-dims" aria-label="Flight status dimensions">
            <div><dt>Phase</dt><dd>{receipt.dimensions.physicalPhase}</dd></div>
            <div><dt>Radio</dt><dd>{receipt.dimensions.radio}</dd></div>
            <div><dt>Auth</dt><dd>{receipt.dimensions.authority}</dd></div>
            <div><dt>Ramp</dt><dd>{receipt.dimensions.ramp}</dd></div>
            <div><dt>TCAS</dt><dd>{receipt.dimensions.tcas}</dd></div>
            <div><dt>Sched</dt><dd>{receipt.dimensions.timetable}</dd></div>
            <div><dt>GSE</dt><dd>{receipt.dimensions.gse}</dd></div>
          </dl>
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
          <footer className="v3-fpc-foot">
            <span className={'v3-fpc-status' + (flight.readbackError && flight.radioStage === 'READBACK_CHECK' ? ' danger' : '')}>
              {latestRadio ? latestRadio.text : statusText}
            </span>
            <div className="v3-fpc-tools">
              <button type="button" className="v3-fpc-link" onClick={onOpenComposer}>Composer</button>
              {onInspect && <button type="button" className="v3-fpc-link" onClick={onInspect}>Details</button>}
              <button type="button" className="v3-fpc-link" onClick={onOpenCli}>Log</button>
            </div>
          </footer>
        </div>
      )}
    </section>
  )
}
