import React, { useEffect, useRef, useState } from 'react'
import type { Action, Aircraft, Phase, RoutePreview, SimState } from '../../model/types'
import { getAirport } from '../../model/airports'
import { isHeliType } from '../../model/airports/shared/aircraft-rules'
import { deiceTakeoffBlockReason } from '../../model/engines/08-airfield-integrity/winter-deicing-sub'
import { resolveRunwayEnd } from '../../model/flight/runway-lookup'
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
import { formatAircraftCode, formatAircraftFullName } from '../../model/data/aircraft-names'
import { formatStandSummary } from '../../model/ops/arrival-prep'
import { runwayVeto } from '../../model/ops/planning'
import { graphIndex } from '../../model/surface/rails'
import { standService } from '../../model/surface/ramp'
import { AlderSelect } from './AlderSelect'
import { useSlidingTabIndicator } from './primitives'
import { ApproachSlotDeck } from './FlightControlWidgets'
import { PilotAvatar, PilotBadge, generatePilotProfile } from './pilot'
import { Icon } from '../components/Chrome'
import {
  getAllPhysicalRunwayEnds,
  getControlPanelTabs,
  getRunwayGlideDeg,
  mapLegacyDetailTab,
  type CpTabId,
} from './controlPanelTabs'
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
  onCollapse?: () => void
  dockMode?: boolean
  onHandoff?: () => void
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
  detailTabNonce?: number
  initialTab?: CpTabId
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

function actionIcon(action: Action): React.ComponentProps<typeof Icon>['name'] {
  if (action === 'land' || action === 'landafter' || action === 'lahso') return 'landing'
  if (action === 'takeoff' || action === 'immediate') return 'takeoff'
  if (action === 'pushback') return 'pushback'
  if (action === 'taxi' || action === 'cross' || action === 'conditionalCross') return 'taxi'
  if (action === 'goaround') return 'goaround'
  if (action === 'handoff') return 'handoff'
  if (action === 'hold' || action === 'abort') return 'holdOval'
  if (action === 'correct' || action === 'sayagain') return 'repeat'
  if (action === 'lineup' || action === 'conditionalLineup') return 'runway'
  return 'clearShield'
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

function formatLocalSlot(zuluSec: number, offsetH: number): string {
  const shifted = (zuluSec + offsetH * 3600 + 86400 * 2) % 86400
  const tz = offsetH === 0 ? 'UTC' : `UTC${offsetH > 0 ? '+' : ''}${offsetH}`
  return `${time(shifted, true)} ${tz}`
}

export function AlderActionConsole(props: AlderActionConsoleProps) {
  const {
    s,
    flight,
    actions,
    dock,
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
    onCollapse,
    dockMode = false,
    onHandoff,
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
    detailTabNonce,
    initialTab,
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
  const [selectedTab, setSelectedTab] = useState<CpTabId>(initialTab ?? 'clear')
  const [localTab, setLocalTab] = useState<DetailTab>('vectors')
  const lastNonceRef = useRef(detailTabNonce ?? 0)
  const detailTab = controlledTab ?? localTab
  const cpTabTrackRef = useRef<HTMLDivElement>(null)
  const exitTrackRef = useRef<HTMLDivElement>(null)
  const cpTabInd = useSlidingTabIndicator(cpTabTrackRef, `${flight?.id ?? ''}:${flight?.state ?? ''}:${selectedTab}`)
  const exitModeKey = flight?.exitMode ?? (flight?.expedited ? 'early' : 'auto')
  const exitInd = useSlidingTabIndicator(exitTrackRef, `${flight?.id ?? ''}:${selectedTab}:${exitModeKey}`)

  useEffect(() => {
    setSelectedTab('clear')
  }, [flight?.id])

  useEffect(() => {
    if (!flight || detailTabNonce === undefined || detailTabNonce <= lastNonceRef.current) return
    lastNonceRef.current = detailTabNonce
    setSelectedTab(mapLegacyDetailTab(controlledTab, flight))
  }, [detailTabNonce, controlledTab, flight])

  const setDetailTab = (tab: DetailTab) => {
    setLocalTab(tab)
    setControlledTab?.(tab)
  }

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
  }, [selectedTab, detailTab, flight?.id, showAlt, showSpeed, showHdg])

  if (!flight) return null

  const airportMod = getAirport(s.airport)
  const towerFreq = airportMod.meta.towerFreq ?? '—'
  const localUtcOffsetH = airportMod.meta.localUtcOffsetH ?? 0
  const isHeli = isHeliType(flight.type)
  const w = s.weather
  const heard = flight.readbackError
  const activeRwy = runwayName(flight)
  const rwyObj = resolveRunwayEnd(s, activeRwy)
  const gsDeg = getRunwayGlideDeg(s, activeRwy)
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

  const handoffDue =
    actions.includes('handoff') &&
    (!!flight.groundContactDue || !!flight.towerContactDue || flight.state === 'CLIMB_OUT')

  const orderedClearances = dock
    .filter(a => !INLINE_VECTOR_ACTIONS.has(a) && !SPACING_RAIL_ACTIONS.has(a) && a !== 'goaround')
    .slice()
    .sort((a, b) => {
      const rank = (x: Action) => (x === 'correct' || x === 'sayagain' ? 0 : handoffDue && x === 'handoff' ? 0 : x === 'abort' ? 2 : 1)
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

  const surfaceIdx = graphIndex(airportMod.data.graph)
  const hasDeicePad = surfaceIdx.nodes.has('DEICE_PAD')
  const deiceBlock = deiceTakeoffBlockReason(s.deice, flight, s.time, hasDeicePad)
  const physicalPairs = getAllPhysicalRunwayEnds(s)
  const helipadNodes = surfaceIdx.graph.nodes.filter(n => n.helipad)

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
  const standId = flight.stand || route?.destination || ''
  const standNode = standId ? surfaceIdx.nodes.get(standId) : undefined
  const standLabel = formatStandSummary(standNode, standId)
  const standSvc = standService(standNode, flight)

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
            ? `${gsDeg}° GS`
            : 'Ground',
      min: lockState.altFloorFt,
      max: 10000,
      step: 500,
      nudge: 500,
      nudgeLabel: '500',
      value: drafts.alt,
      downDisabled:
        !showAlt ||
        Math.round((parseClamped(drafts.alt, 0, 10000) ?? liveAltFt) / 500) * 500 - 500 < lockState.altFloorFt,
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

  const runPrimaryAction = (action: Action) => {
    if (action === 'handoff' && onHandoff) {
      onHandoff()
      return
    }
    onRun(action)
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

  const awaitingRunway = !isHeli && flight.kind === 'arrival' && !flight.runway
  const phaseToneClass = isCautionPhase ? ' caution' : flight.cleared ? ' ok' : awaitingRunway ? ' warn' : ''

  const runwayQueueCount = (rwyId: string) => {
    const arrQ = s.arrivalQueues?.[rwyId]?.length ?? 0
    if (arrQ > 0) return arrQ
    return s.aircraft.filter(a => a.runway === rwyId && (a.state === 'HOLD_SHORT' || a.state === 'APPROACH' || a.state === 'FINAL')).length
  }

  const latestRadio = allFlightRadio[0]
  const showGsStrip = flight.kind === 'arrival' && !isHeli && flight.z > 0 && flight.distance > 0 && !!flight.runway
  const flightOwner = ownerOf(flight)
  const crossDeskWarn = desk !== 'BOTH' && flightOwner !== desk
  const crossDeskText =
    flightOwner === 'TWR'
      ? `Tower clearance — focus is ${desk === 'GND' ? 'Ground' : desk}`
      : flightOwner === 'GND'
        ? `Ground clearance — focus is ${desk === 'TWR' ? 'Tower' : desk}`
        : `Departure handoff — focus is ${desk === 'GND' ? 'Ground' : 'Tower'}`
  const showFollowMeExtra = flight.followMe || (followMeEligible && !w.lvp)
  const rbCountdownS = flight.radioStage === 'READBACK_CHECK' ? Math.max(0, Math.ceil(flight.radioUntil - s.time)) : 0

  const receipt = deriveReceiptState(flight, actions, s, ephemeralReceipt)
  const pilotProfile = generatePilotProfile(`${flight.id}:${flight.callsign}`, {
    isHeli,
    isGa: flight.type.toUpperCase() === 'C172',
    livery: flight.livery,
  })
  const primaryCta = orderedClearances[0]
  const extraClearances = orderedClearances.slice(1)
  const hasCriticalAlert =
    tcasIsRa || tcasIsTa || !!heard || crossDeskWarn || fuelTier === 'min' || fuelTier === 'mayday'
  const showFuelL1 = fuelTier === 'low' || fuelTier === 'min' || fuelTier === 'mayday'

  const tabConfig = getControlPanelTabs(flight)
  const activeTab: CpTabId = tabConfig.tabs.some(t => t.id === selectedTab) ? selectedTab : 'clear'

  const selectTab = (id: CpTabId) => {
    setSelectedTab(id)
    if (id === 'rwyGate' || id === 'departureRwy') setDetailTab('approach')
    else if (id === 'vectorsSpacing' || id === 'climbHandoff') setDetailTab('vectors')
    else if (id === 'logAirframe') setDetailTab('console')
  }

  /**
   * Renders ALL physical runway ends grouped by strip — NEVER disabled or hidden.
   * Clicking CLOSED, tailwind, short, or late re-course ends calls `onIssue('assign', id)`
   * so the pilot rejects realistically over VHF via `runwayVeto`.
   */
  const renderPhysicalRunwayGrid = (groupAria: string, showWake = false) => (
    <div className="v3-cp-rwys" role="group" aria-label={groupAria}>
      {physicalPairs.map(pair => (
        <div key={pair.pairKey} className="v3-cp-rwy-pair">
          {pair.ends.map(rw => {
            const curRwy = flight.runway ? resolveRunwayEnd(s, flight.runway) : undefined
            const veto = runwayVeto(flight, rw, curRwy, w)
            const hw = Math.round(rw.headwind)
            const xw = Math.round(Math.abs(rw.crosswind))
            const qCount = runwayQueueCount(rw.id)
            const isAssigned = flight.runway === rw.id
            const isClosed = rw.active === 'CLOSED'
            const isVetoed = !!veto
            const windIcon = isClosed ? 'closedRwy' : hw >= 0 ? 'headwind' : 'tailwind'
            return (
              <button
                key={rw.id}
                type="button"
                className={
                  'v3-cp-rwy-btn' +
                  (isAssigned ? ' is-assigned' : '') +
                  (isClosed ? ' is-closed' : isVetoed ? ' is-vetoed' : '')
                }
                aria-label={`Assign runway ${rw.id}`}
                aria-pressed={isAssigned}
                title={veto || `Assign runway ${rw.id} (${rw.active})`}
                onMouseEnter={() => setHoverRwy(rw.id)}
                onMouseLeave={() => setHoverRwy('')}
                onFocus={() => setHoverRwy(rw.id)}
                onBlur={() => setHoverRwy('')}
                onClick={() => onIssue('assign', rw.id)}
              >
                <span className="v3-cp-rwy-top">
                  <span className="v3-cp-rwy-id">
                    <Icon name={windIcon} size={12} />
                    <strong className="v3-num">{rw.id}</strong>
                  </span>
                  <span className="v3-cp-rwy-role">
                    {isClosed ? 'CLOSED' : s.runways.find(x => x.id === rw.id)?.active ?? 'OPP'}
                  </span>
                </span>
                <span className="v3-fpc-rwy-meta v3-num">
                  {isClosed
                    ? 'VHF reject'
                    : `${hw >= 0 ? `HW ${hw}` : `TW ${Math.abs(hw)}`} · XW ${xw} · Q${qCount}`}
                  {showWake && rw.wake > 0 ? ` · WK ${Math.ceil(rw.wake)}s` : ''}
                  {!isClosed && isVetoed ? ' · Limit' : ''}
                </span>
              </button>
            )
          })}
        </div>
      ))}
    </div>
  )

  const renderVectorSteppers = () => (
    <div className="v3-cp-cluster">
      <div className="v3-cp-cluster-head">
        <span className="v3-cp-cluster-title">
          <Icon name="vectors" size={12} />
          <span>Vectors</span>
        </span>
        {showHdg && (
          <div className="v3-cp-quick-turns">
            <button
              type="button"
              className="v3-cp-mini-btn v3-num"
              aria-label="Turn left 30 degrees magnetic"
              onClick={() => commitVector('hdg', true, wrapHeadingVal(currentHdg - 30))}
            >
              L30°
            </button>
            <button
              type="button"
              className="v3-cp-mini-btn v3-num"
              aria-label="Turn right 30 degrees magnetic"
              onClick={() => commitVector('hdg', true, wrapHeadingVal(currentHdg + 30))}
            >
              R30°
            </button>
          </div>
        )}
      </div>
      <div className="v3-fpc-vec-list">
        {vectors.map(v => (
          <div key={v.field} className={'v3-fpc-vec-row' + (!v.enabled ? ' is-locked' : '')}>
            <div className="v3-fpc-vec-lbl">
              <span>{v.label}</span>
              {v.keycap && <kbd className="v3-vec-kbd">{v.keycap}</kbd>}
            </div>
            <strong className="v3-fpc-vec-live v3-num">{v.liveDisplay}</strong>
            {v.enabled ? (
              <>
                <div className="v3-deck-hv-edit" title="Scroll wheel to fine-tune, Enter to transmit">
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
              </>
            ) : (
              <span className="v3-cp-lock-note v3-num">{v.lockReason || v.targetLine}</span>
            )}
          </div>
        ))}
      </div>
    </div>
  )

  const renderHelipadGrid = () => (
    <div className="v3-cp-cluster">
      <div className="v3-cp-cluster-head">
        <span className="v3-cp-cluster-title">
          <Icon name="standGate" size={12} />
          <span>Helipad target (VFR rotorcraft corridor)</span>
        </span>
      </div>
      <div className="v3-cp-rwys" role="group" aria-label="Assign helipad">
        {helipadNodes.map(pad => {
          const active = flight.stand === pad.id
          return (
            <button
              key={pad.id}
              type="button"
              className={'v3-cp-rwy-btn' + (active ? ' is-assigned' : '')}
              aria-pressed={active}
              onClick={() => onAssignStand?.(pad.id)}
            >
              <span className="v3-cp-rwy-top">
                <Icon name="standGate" size={12} />
                <strong className="v3-num">{pad.id}</strong>
              </span>
              <span className="v3-fpc-rwy-meta">{active ? 'Assigned' : 'Helipad'}</span>
            </button>
          )
        })}
      </div>
    </div>
  )

  const fmtClockOrDash = (simTimeSec: number | undefined): string =>
    simTimeSec === undefined || !Number.isFinite(simTimeSec)
      ? '—'
      : time((s.zulu - s.time + simTimeSec + 86400 * 2) % 86400, true) + 'Z'

  const liveJobs = flight.turnaroundJobs ?? []
  const liveVehicles = (s.gse?.vehicles ?? []).filter(
    v => v.flightId === flight.id && v.state !== 'PARKED_IN_HANGAR',
  )
  const liveFuelVeh = liveVehicles.find(v => v.kind === 'FUEL')
  const deiceSlot = Object.values(s.deice?.slots ?? {}).find(sl => sl.flightId === flight.id)
  const gateRec = flight.stand ? s.gates?.gates[flight.stand] : undefined
  const jobIcon = (role: string): React.ComponentProps<typeof Icon>['name'] => {
    switch (role) {
      case 'FUEL': return 'fuel'
      case 'CATERING': return 'catering'
      case 'CLEANING': return 'clean'
      case 'TUG': return 'pushback'
      case 'AIRSTAIRS':
      case 'BUS': return 'jetbridge'
      case 'DEICE': return 'alertTri'
      default: return 'baggage'
    }
  }
  const jobStateMeta = (state: string, progress: number): { label: string; cls: string; icon: React.ComponentProps<typeof Icon>['name'] } => {
    switch (state) {
      case 'DONE': return { label: 'Done', cls: ' is-done', icon: 'check' }
      case 'ACTIVE': return { label: `Active ${Math.round(progress * 100)}%`, cls: ' is-active', icon: 'clock' }
      case 'DISPATCHED': return { label: 'En route', cls: ' is-active', icon: 'taxi' }
      case 'PAUSED': return { label: 'Paused', cls: ' is-paused', icon: 'alertTri' }
      case 'QUEUED_VEHICLE': return { label: 'Queued', cls: ' is-warn', icon: 'clock' }
      case 'WAITING_DEP': return { label: 'Wait dep', cls: '', icon: 'clock' }
      case 'SKIPPED': return { label: 'Skip', cls: '', icon: 'close' }
      default: return { label: 'Pending', cls: '', icon: 'clock' }
    }
  }
  const sideAbbr = (side: string) =>
    side === 'PORT' ? 'P' : side === 'STARBOARD' ? 'S' : side === 'UNDERWING' ? 'U' : side === 'NOSE' ? 'N' : side === 'TAIL' ? 'T' : 'Pad'
  const hotRemMin = (() => {
    if (flight.hotMinutes !== undefined && Number.isFinite(flight.hotMinutes)) return Math.max(0, Math.round(flight.hotMinutes))
    if (flight.igom?.hotExpiresAt !== undefined) return Math.max(0, Math.round((flight.igom.hotExpiresAt - s.time) / 60))
    if (deiceSlot?.hotMinutes !== undefined) return Math.max(0, Math.round(deiceSlot.hotMinutes))
    return undefined
  })()
  const acdm = flight.acdm
  const igomChips: { label: string; ok: boolean }[] = flight.igom
    ? [
        { label: 'Chocks', ok: flight.igom.chocksPlaced },
        { label: 'Cones', ok: flight.igom.conesPlaced },
        { label: 'Slides', ok: flight.igom.slidesArmed || flight.igom.slidesDisarmed },
        { label: `Doors ${flight.igom.doorSynoptic}`, ok: flight.igom.doorSynoptic === 'GREEN' },
        { label: 'AAA', ok: flight.igom.aaaBagMatchDone },
        { label: 'Loadsheet', ok: flight.igom.loadsheetSigned },
        { label: 'ERA', ok: flight.igom.eraClear },
        { label: 'Pin', ok: flight.igom.bypassPinInserted || !!flight.pinShown },
      ]
    : []

  return (
    <section
      ref={cardRef}
      key={flight.id}
      className={'v3-cp-shell' + (pinned ? ' is-pinned' : '') + (dockMode ? ' is-dock' : '')}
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
      {/* Header: persistent aircraft identity + core spatial readout */}
      <header className="v3-cp-head">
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
        <span className="v3-fpc-l1-type" title={formatAircraftFullName(flight.type)}>
          {formatAircraftCode(flight.type)}/{flight.wake}
        </span>
        <span
          className={'v3-receipt-pill state-' + receipt.state.toLowerCase().replaceAll(' ', '-')}
          role="status"
          aria-label={`Receipt state: ${receipt.state}`}
        >
          {receipt.state}
        </span>
        <span
          className="v3-cp-spatial v3-num"
          title={flight.z > 0 ? `${liveAltFt.toLocaleString()} ft` : undefined}
        >
          {flight.z > 0 && flight.distance > 0
            ? `${nm(flight.distance)} NM to ${distTarget}`
            : flight.z > 0
              ? `${liveAltFt.toLocaleString()} ft`
              : flight.stand || 'GND'}
        </span>
        <span className={'v3-deck-phase' + phaseToneClass}>{phaseLabel}</span>
        {showFuelL1 && (
          <span className={'v3-fuel-val v3-num ' + fuelTier}>
            {fuelMin} min{fuelBadge ? ` ${fuelBadge}` : ''}
          </span>
        )}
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
          <Icon name="locate" size={13} />
        </button>
        {onCollapse && (
          <button
            type="button"
            className="v3-toolbar-icon-btn v3-fpc-icon"
            aria-label="Collapse flight control panel"
            title="Collapse panel"
            onClick={onCollapse}
          >
            <Icon name="minus" size={12} />
          </button>
        )}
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

      {/* Tier 0 critical alerts stay pinned above tabs */}
      {hasCriticalAlert && (
        <div className="v3-fpc-alerts">
          {crossDeskWarn && (
            <div className="v3-fpc-desk-warn" role="status">
              <Icon name="alertTri" size={12} />
              <span>{crossDeskText}</span>
            </div>
          )}
          {(tcasIsRa || tcasIsTa) && (
            <div className={'v3-receipt-line ' + (tcasIsRa ? 'error' : 'warn')} role={tcasIsRa ? 'alert' : 'status'}>
              <Icon name={tcasIsRa ? 'emergency' : 'alertTri'} size={12} />
              <strong>TCAS {tcasBadge}</strong>
              <span>
                {flight.tcas?.intruderCallsign ? ` vs ${flight.tcas.intruderCallsign}` : ''}
                {flight.tcas?.tauS !== undefined ? ` (${Math.round(flight.tcas.tauS)} s tau)` : ''}
              </span>
            </div>
          )}
          {heard && (
            <div className="v3-receipt-line error" role="alert">
              <Icon name="mic" size={12} />
              <div>
                <strong>Readback mismatch:</strong> {heard}
                {expected && <div className="v3-fpc-note">Tower sent: {expected}</div>}
                {flight.radioStage === 'READBACK_CHECK' && (
                  <div className="v3-fpc-note">
                    Verify or repeat within {rbCountdownS} s
                  </div>
                )}
              </div>
            </div>
          )}
          {(fuelTier === 'min' || fuelTier === 'mayday') && (
            <div className={'v3-receipt-line ' + (fuelTier === 'mayday' ? 'error' : 'warn')} role="alert">
              <Icon name="fuel" size={12} />
              <strong>{fuelTier === 'mayday' ? 'Fuel mayday' : 'Minimum fuel'}</strong>
              <span className="v3-num">{fuelMin} min remaining</span>
            </div>
          )}
        </div>
      )}

      {/* 2 Fixed outer tabs + 2 phase-adaptive middle tabs (canonical macOS segmented track) */}
      <nav className="v3-cp-tabs" aria-label="Flight control tabs">
        <div
          ref={cpTabTrackRef}
          className={'mac-tab-track' + (cpTabInd.ready ? ' has-indicator' : '')}
          role="tablist"
          aria-label="Flight control sections"
        >
          {cpTabInd.ready && <span className="mac-tab-indicator" aria-hidden="true" style={cpTabInd.style} />}
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === tabConfig.tabs[0].id}
            className={'mac-tab-btn v3-cp-tab is-fixed' + (activeTab === tabConfig.tabs[0].id ? ' active' : '')}
            onClick={() => selectTab(tabConfig.tabs[0].id)}
          >
            <Icon name={tabConfig.tabs[0].icon} size={13} />
            <span>{tabConfig.tabs[0].label}</span>
            {flight.radioStage === 'READBACK_CHECK' && <span className="v3-cp-tab-badge v3-num">{rbCountdownS}s</span>}
          </button>

          {tabConfig.tabs.slice(1, 3).map(t => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={activeTab === t.id}
              className={'mac-tab-btn v3-cp-tab' + (activeTab === t.id ? ' active' : '')}
              onClick={() => selectTab(t.id)}
            >
              <Icon name={t.icon} size={13} />
              <span>{t.label}</span>
            </button>
          ))}

          <button
            type="button"
            role="tab"
            aria-selected={activeTab === tabConfig.tabs[3].id}
            className={'mac-tab-btn v3-cp-tab is-fixed' + (activeTab === tabConfig.tabs[3].id ? ' active' : '')}
            onClick={() => selectTab(tabConfig.tabs[3].id)}
          >
            <Icon name={tabConfig.tabs[3].icon} size={13} />
            <span>{tabConfig.tabs[3].label}</span>
          </button>
        </div>
        <span className="v3-cp-bracket-label" data-phase-group={tabConfig.group}>
          {tabConfig.groupLabel}
        </span>
      </nav>

      {/* Fixed-height tab body */}
      <div
        key={activeTab}
        className="v3-cp-body ws-tabpanel"
        role="tabpanel"
        aria-label={tabConfig.tabs.find(t => t.id === activeTab)?.label}
      >
        {/* TAB 1 (FIXED): Clear — Tier 0 Immediate */}
        {activeTab === 'clear' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name={awaitingRunway ? 'runway' : 'clearShield'} size={12} />
                  <span>{flight.radioStage === 'READBACK_CHECK' ? `Readback check · ${rbCountdownS}s` : awaitingRunway ? 'Assign runway' : 'Primary clearance'}</span>
                </span>
              </div>
              {flight.radioStage === 'READBACK_CHECK' && (
                <div className="v3-cp-cta-row">
                  {actions.includes('correct') && (
                    <button
                      type="button"
                      className="v3-btn v3-cp-l1-cta caution"
                      onClick={() => onRun('correct')}
                    >
                      <Icon name="repeat" size={14} />
                      <span>{commands.correct[1]}</span>
                    </button>
                  )}
                  {actions.includes('sayagain') && (
                    <button
                      type="button"
                      className="v3-btn v3-cp-l1-cta"
                      onClick={() => onRun('sayagain')}
                    >
                      <Icon name="mic" size={14} />
                      <span>{commands.sayagain[1]}</span>
                    </button>
                  )}
                </div>
              )}

              {flight.radioStage !== 'READBACK_CHECK' && (primaryCta || (w.lvp && !flight.followMe && followMeEligible)) && (
                <div className="v3-cp-cta-row">
                  {primaryCta && (
                    <button
                      key={primaryCta}
                      type="button"
                      className={
                        'v3-btn v3-cp-l1-cta' +
                        (CAUTION_ACTIONS.has(primaryCta) ? ' caution' : ' primary')
                      }
                      title={paused ? 'Queue while paused' : undefined}
                      onMouseEnter={() => intend(primaryCta)}
                      onMouseLeave={() => intend(undefined)}
                      onFocus={() => intend(primaryCta)}
                      onBlur={() => intend(undefined)}
                      onClick={() => runPrimaryAction(primaryCta)}
                    >
                      <Icon name={actionIcon(primaryCta)} size={15} />
                      {commands[primaryCta][0] && <kbd>{commands[primaryCta][0]}</kbd>}
                      <span>{actionLabel(primaryCta, flight, route?.destination, minSpdKt, extendNm)}</span>
                    </button>
                  )}
                  {w.lvp && !flight.followMe && followMeEligible && (
                    <button
                      type="button"
                      className="v3-btn v3-deck-cmd-btn"
                      onClick={() => onFollowMe(true)}
                    >
                      <Icon name="opsVan" size={13} />
                      <span>Assign follow-me</span>
                    </button>
                  )}
                </div>
              )}

              {awaitingRunway && renderPhysicalRunwayGrid('Assign runway')}

              {flight.radioStage !== 'READBACK_CHECK' && !primaryCta && !awaitingRunway && !(w.lvp && !flight.followMe && followMeEligible) && (
                <p className="v3-cp-empty">{statusText}</p>
              )}

              <div className="v3-cp-footer">
                <span className="v3-cp-meta-line v3-num">
                  <Icon name="ils" size={12} />
                  <span>{distTarget}{flight.z > 0 && flight.distance > 0 ? ` · ${nm(flight.distance)} NM` : ''}</span>
                </span>
              </div>
            </div>

            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="alertTri" size={12} />
                  <span>Interrupt &amp; radio</span>
                </span>
              </div>
              <div className="v3-cp-ops-row">
                {hasGoAround && (
                  <button
                    type="button"
                    className={'v3-btn v3-deck-btn v3-ga-btn' + (confirmGa ? ' confirming' : '')}
                    title={gaNeedsConfirm ? 'Click twice inside 1.5 NM to confirm go-around' : 'Go around [G]'}
                    onMouseEnter={() => intend('goaround')}
                    onMouseLeave={() => intend(undefined)}
                    onClick={handleGoAroundClick}
                  >
                    <Icon name="goaround" size={13} />
                    <kbd>G</kbd>
                    <span>{confirmGa ? 'Confirm go-around?' : 'Go around'}</span>
                  </button>
                )}
                {canCancel && (
                  <button
                    type="button"
                    className="v3-btn v3-deck-btn caution"
                    aria-label="Cancel transmission"
                    onClick={onCancel}
                  >
                    Cancel call
                  </button>
                )}
                {extraClearances.map(action => (
                  <button
                    key={action}
                    type="button"
                    className="v3-btn v3-deck-btn"
                    onClick={() => runPrimaryAction(action)}
                  >
                    <Icon name={actionIcon(action)} size={13} />
                    {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                    <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
                  </button>
                ))}
                {secondaryActions.slice(0, 4).map(action => (
                  <button
                    key={action}
                    type="button"
                    className="v3-btn v3-deck-btn"
                    onClick={() => onRun(action)}
                  >
                    <Icon name={actionIcon(action)} size={13} />
                    {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                    <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
                  </button>
                ))}
              </div>
              <div className="v3-cp-footer">
                <span className={'v3-fpc-status' + (heard && flight.radioStage === 'READBACK_CHECK' ? ' danger' : '')}>
                  {latestRadio ? latestRadio.text : statusText}
                </span>
                <div className="v3-fpc-tools">
                  <button type="button" className="v3-fpc-link" onClick={onOpenComposer}>Composer</button>
                  {onInspect && <button type="button" className="v3-fpc-link" onClick={onInspect}>Details</button>}
                  <button type="button" className="v3-fpc-link" onClick={onOpenCli}>Log</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2 (ADAPTIVE - ARRIVING): Runway & Gate */}
        {activeTab === 'rwyGate' && (
          <div className="v3-cp-grid">
            {isHeli ? (
              renderHelipadGrid()
            ) : (
              <div className="v3-cp-cluster">
                <div className="v3-cp-cluster-head">
                  <span className="v3-cp-cluster-title">
                    <Icon name="runway" size={12} />
                    <span title="All physical runways — pilot rejects closed, short, or out-of-limit wind ends">All runways</span>
                  </span>
                </div>
                {renderPhysicalRunwayGrid('Change approach runway')}
              </div>
            )}

            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="standGate" size={12} />
                  <span>Stand &amp; exit</span>
                </span>
              </div>
              <div className="v3-cp-meta-line">
                <strong className="v3-num">{standId || 'TBD'}</strong>
                {standNode?.terminal ? <span>· {standNode.terminal}</span> : null}
                {standNode?.marsGroup ? <span>· MARS {standNode.marsGroup}</span> : null}
              </div>
              {onAssignStand && (
                <AlderSelect
                  className="v3-cp-select-full"
                  size="md"
                  align="left"
                  ariaLabel="Reassign arrival stand"
                  value={flight.stand || ''}
                  options={standOpts.length > 0 ? standOpts : [{ value: flight.stand || '', label: 'No alternates', disabled: true }]}
                  onChange={val => {
                    if (val) onAssignStand(val)
                  }}
                />
              )}
              {showExitMode && (
                <div
                  ref={exitTrackRef}
                  className={'mac-tab-track mac-tab-track-fill v3-cp-seg' + (exitInd.ready ? ' has-indicator' : '')}
                  role="group"
                  aria-label="Preferred runway exit mode"
                >
                  {exitInd.ready && <span className="mac-tab-indicator" aria-hidden="true" style={exitInd.style} />}
                  {([
                    ['auto', 'Auto vacate'],
                    ['early', 'Early exit'],
                    ['full', 'Full length'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      className={'mac-tab-btn' + (exitMode === mode ? ' active' : '')}
                      aria-pressed={exitMode === mode}
                      onClick={() => onSetExitMode?.(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
              {showGsStrip && (
                <div className="v3-cp-footer">
                  <div className="v3-cp-meta-line v3-num">
                    <Icon name="ils" size={12} />
                    <span>RWY {activeRwy} · {gsDeg}° GS{rwyObj && rwyObj.wake > 0 ? ` · Wake ${Math.ceil(rwyObj.wake)}s` : ''}</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3 (ADAPTIVE - ARRIVING): Vectors & Spacing */}
        {activeTab === 'vectorsSpacing' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="ils" size={12} />
                  <span>Separation &amp; spacing</span>
                </span>
              </div>
              {spacingActions.length > 0 && (
                <div className="v3-cp-ops-row">
                  {spacingActions.map(action => (
                    <button key={action} type="button" className="v3-btn v3-deck-btn" onClick={() => onRun(action)}>
                      <Icon name={action === 'minimum' ? 'slow' : 'holdOval'} size={12} />
                      {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                      <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
                    </button>
                  ))}
                </div>
              )}
              {showGsStrip ? (
                <ApproachSlotDeck
                  flight={flight}
                  runway={rwyObj}
                  traffic={s.aircraft}
                  state={s}
                  isHeli={isHeli}
                  queueRanks={queueRanks}
                  defaultTab={detailTab === 'approach' ? 'sightline' : 'slot'}
                />
              ) : (
                <p className="v3-cp-empty">{isHeli ? 'VFR rotorcraft corridor — no ILS slot.' : 'Assign a runway to view glideslope & slot.'}</p>
              )}
            </div>
            {renderVectorSteppers()}
          </div>
        )}

        {/* TAB 2 (ADAPTIVE - AT GATE): Turnaround */}
        {activeTab === 'turnaround' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="standGate" size={12} />
                  <span>{standLabel || flight.stand || 'Stand'}</span>
                </span>
              </div>
              <strong className="v3-cp-state-big">{formatRampStage(flight.rampStage)}</strong>
              {actions.includes('pushback') && (
                <button type="button" className="v3-btn v3-cp-l1-cta primary" onClick={() => onRun('pushback')}>
                  <Icon name="pushback" size={15} />
                  <kbd>{commands.pushback[0]}</kbd>
                  <span>Pushback approved</span>
                </button>
              )}
              {flight.fuelSpillActive && (
                <div className="v3-receipt-line danger" role="alert">
                  <Icon name="alertTri" size={12} />
                  <span>Fuel spill — pumping paused, ARFF standby</span>
                </div>
              )}
              {gateRec?.vdgsStage && (
                <div className="v3-cp-meta-line v3-num">
                  <span>VDGS </span>
                  <strong>{gateRec.vdgsStage}</strong>
                  {gateRec.vdgsMarshallerFallback ? <span> · Marshaller</span> : null}
                </div>
              )}
              {liveFuelVeh && (
                <div className="v3-cp-meta-line v3-num">
                  <Icon name="fuel" size={11} />
                  <span> {liveFuelVeh.id}</span>
                  {liveFuelVeh.fuelPct !== undefined ? <span> · {Math.round(liveFuelVeh.fuelPct * 100)}%</span> : null}
                  {liveFuelVeh.gantryQueued ? <span> · Gantry queued</span> : null}
                  {liveFuelVeh.fuelPausedReason ? <span> · Paused ({liveFuelVeh.fuelPausedReason})</span> : null}
                </div>
              )}
              {(deiceSlot || hotRemMin !== undefined) && (
                <div className="v3-cp-meta-line v3-num">
                  <span>De-ice {deiceSlot?.fluidType ?? 'TYPE_I'}</span>
                  {hotRemMin !== undefined ? <span> · HOT {hotRemMin}m</span> : null}
                </div>
              )}
              {flight.igom && (flight.igom.zfwKg !== undefined || flight.igom.towKg !== undefined || flight.igom.macPct !== undefined) && (
                <div className="v3-cp-meta-line v3-num">
                  <span>ZFW {flight.igom.zfwKg !== undefined ? `${Math.round(flight.igom.zfwKg / 1000)}t` : '—'}</span>
                  <span> · TOW {flight.igom.towKg !== undefined ? `${Math.round(flight.igom.towKg / 1000)}t` : '—'}</span>
                  <span> · MAC {flight.igom.macPct !== undefined ? `${flight.igom.macPct.toFixed(1)}%` : '—'}</span>
                </div>
              )}
              {deiceBlock && (
                <div className="v3-receipt-line warn" role="status">
                  <Icon name="alertTri" size={12} />
                  <span>{deiceBlock}</span>
                </div>
              )}
              {acdm && (
                <div className="v3-cp-acdm-grid v3-num" role="group" aria-label="A-CDM milestones">
                  <div><span>MTTT</span><strong>{Math.round(acdm.mtttS / 60)}m</strong></div>
                  <div><span>TOBT</span><strong>{fmtClockOrDash(acdm.tobt)}</strong></div>
                  <div><span>TSAT</span><strong>{fmtClockOrDash(acdm.tsat)}</strong></div>
                  <div><span>ASRT</span><strong>{fmtClockOrDash(acdm.asrt)}</strong></div>
                  <div><span>ASAT</span><strong>{fmtClockOrDash(acdm.asat)}</strong></div>
                  <div><span>AOBT</span><strong>{fmtClockOrDash(acdm.aobt)}</strong></div>
                </div>
              )}
            </div>
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="baggage" size={12} />
                  <span>Ground servicing</span>
                </span>
              </div>
              {liveJobs.length > 0 ? (
                <div className="v3-cp-gse-list" role="list" aria-label="Turnaround jobs">
                  {liveJobs.map(job => {
                    const meta = jobStateMeta(job.state, job.progress)
                    return (
                      <div key={job.id} className={'v3-cp-gse-item' + meta.cls} role="listitem">
                        <Icon name={jobIcon(job.role)} size={12} />
                        <span className="v3-cp-gse-role">{job.label}</span>
                        <span className="v3-cp-gse-side">{sideAbbr(job.side)}</span>
                        {job.vehicleId && <span className="v3-cp-gse-vid v3-num">{job.vehicleId}</span>}
                        {job.blocker && <span className="v3-cp-gse-blk" title={job.blocker}>{job.blocker}</span>}
                        <span className="v3-cp-gse-dot">
                          <Icon name={meta.icon} size={10} />
                          <span>{meta.label}</span>
                        </span>
                      </div>
                    )
                  })}
                </div>
              ) : liveVehicles.length > 0 ? (
                <div className="v3-cp-gse-list" role="list" aria-label="Active ground vehicles">
                  {liveVehicles.map(v => (
                    <div key={v.id} className="v3-cp-gse-item is-active" role="listitem">
                      <Icon name={jobIcon(v.kind)} size={12} />
                      <span className="v3-cp-gse-role">{v.role ?? v.kind}</span>
                      <span className="v3-cp-gse-vid v3-num">{v.id}</span>
                      <span className="v3-cp-gse-dot">
                        <span>{v.gantryQueued ? 'Gantry Q' : `${Math.round(v.progress * 100)}%`}</span>
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="v3-cp-meta-line">No live turnaround jobs dispatched yet.</div>
              )}
              {igomChips.length > 0 && (
                <div className="v3-cp-igom-row" role="group" aria-label="IGOM checks">
                  {igomChips.map(ch => (
                    <span key={ch.label} className={'v3-cp-igom-chip' + (ch.ok ? ' is-ok' : '')}>
                      <Icon name={ch.ok ? 'check' : 'clock'} size={10} />
                      <span>{ch.label}</span>
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 3 (ADAPTIVE - AT GATE): Slot & Departure */}
        {activeTab === 'slotDeparture' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="sidRoute" size={12} />
                  <span>Departure plan</span>
                </span>
              </div>
              <div className="v3-cp-meta-line">
                <span>SID </span>
                <strong className="v3-num">{flight.sid || 'Pending turnaround'}</strong>
              </div>
              <div className="v3-cp-meta-line">
                <span>Stand </span>
                <strong className="v3-num">{standLabel || 'TBD'}</strong>
                {standNode?.marsGroup ? <span> · MARS {standNode.marsGroup}</span> : null}
              </div>
              {flight.flow?.required && (
                <div className="v3-receipt-line warn">
                  <Icon name="alertTri" size={12} />
                  <span>EDCT {formatLocalSlot(s.zulu - s.time + flight.flow.slot, localUtcOffsetH)}</span>
                </div>
              )}
              {actions.includes('release') && (
                <button type="button" className="v3-btn v3-deck-btn" onClick={() => onRun('release')}>
                  <Icon name="handoff" size={12} />
                  <span>Request departure release</span>
                </button>
              )}
            </div>
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="runway" size={12} />
                  <span>Departure runway</span>
                </span>
              </div>
              {isHeli ? renderHelipadGrid() : renderPhysicalRunwayGrid('Assign departure runway', true)}
            </div>
          </div>
        )}

        {/* TAB 2 (ADAPTIVE - TAXIING): Surface Route */}
        {activeTab === 'surfaceRoute' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="taxi" size={12} />
                  <span>{flight.crossRunway ? `Crossing ${flight.crossRunway}` : 'Active surface route'}</span>
                </span>
              </div>
              <div className="v3-cp-meta-line">
                <strong>{route?.destination || flight.stand || activeRwy || 'Surface'}</strong>
                {route?.via?.length ? <span> via {route.via.join(' › ')}</span> : null}
              </div>
              <div className="v3-cp-ops-row">
                {actions.filter(a => ['taxi', 'hold', 'cross', 'conditionalCross'].includes(a)).map(action => (
                  <button
                    key={action}
                    type="button"
                    className={'v3-btn v3-deck-btn' + (action === primaryCta ? ' primary' : '')}
                    onClick={() => onRun(action)}
                  >
                    <Icon name={actionIcon(action)} size={13} />
                    {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                    <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
                  </button>
                ))}
              </div>
            </div>
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="opsVan" size={12} />
                  <span>Escort, tow &amp; stand</span>
                </span>
              </div>
              <div className="v3-cp-ops-row">
                {(showFollowMeExtra || flight.followMe) && (
                  <button
                    type="button"
                    className={'v3-btn v3-deck-btn' + (flight.followMe ? ' v3-deck-escort-on' : '')}
                    aria-pressed={!!flight.followMe}
                    onClick={() => onFollowMe(!flight.followMe)}
                  >
                    <Icon name="opsVan" size={13} />
                    <span>{flight.followMe ? 'Dismiss follow-me' : 'Assign follow-me'}</span>
                  </button>
                )}
                {showReverseBtn && (
                  <button
                    type="button"
                    className={'v3-btn v3-deck-btn' + (reverseActive ? ' caution' : '')}
                    onClick={() => onRun(reverseActive ? 'hold' : 'reverse')}
                  >
                    <Icon name="pushback" size={13} />
                    <span>{reverseActive ? 'Stop reverse tow' : 'Reverse with tug & escort'}</span>
                  </button>
                )}
              </div>
              {flight.kind === 'arrival' && onAssignStand && (
                <AlderSelect
                  className="v3-cp-select-full"
                  size="md"
                  align="left"
                  ariaLabel="Reassign arrival stand"
                  value={flight.stand || ''}
                  options={standOpts.length > 0 ? standOpts : [{ value: flight.stand || '', label: 'No alternates', disabled: true }]}
                  onChange={val => {
                    if (val) onAssignStand(val)
                  }}
                />
              )}
            </div>
          </div>
        )}

        {/* TAB 3 (ADAPTIVE - TAXIING): Runways & Exits */}
        {activeTab === 'runwaysExits' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="runway" size={12} />
                  <span title="All physical runways (role = nominal config)">All runways</span>
                </span>
              </div>
              {isHeli ? renderHelipadGrid() : renderPhysicalRunwayGrid('Assign runway', true)}
            </div>
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="wake" size={12} />
                  <span>Runway conditions &amp; exit</span>
                </span>
              </div>
              {rwyObj && (
                <div className="v3-cp-meta-line v3-num">
                  <strong>{rwyObj.id}</strong> · {rwyObj.status}
                  {rwyObj.wake > 0 ? ` · Wake ${Math.ceil(rwyObj.wake)}s` : ' · Wake clear'}
                </div>
              )}
              {deiceBlock && (
                <div className="v3-receipt-line warn" role="status">
                  <Icon name="alertTri" size={12} />
                  <span>{deiceBlock}</span>
                </div>
              )}
              {showExitMode && (
                <div
                  ref={exitTrackRef}
                  className={'mac-tab-track mac-tab-track-fill v3-cp-seg' + (exitInd.ready ? ' has-indicator' : '')}
                  role="group"
                  aria-label="Preferred runway exit mode"
                >
                  {exitInd.ready && <span className="mac-tab-indicator" aria-hidden="true" style={exitInd.style} />}
                  {([
                    ['auto', 'Auto vacate'],
                    ['early', 'Early exit'],
                    ['full', 'Full length'],
                  ] as const).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      className={'mac-tab-btn' + (exitMode === mode ? ' active' : '')}
                      aria-pressed={exitMode === mode}
                      onClick={() => onSetExitMode?.(mode)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 2 (ADAPTIVE - DEPARTING): Departure RWY */}
        {activeTab === 'departureRwy' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="takeoff" size={12} />
                  <span>Takeoff clearance &amp; wake</span>
                </span>
              </div>
              {rwyObj && (
                <div className="v3-cp-meta-line v3-num">
                  <Icon name="wake" size={12} />
                  <strong>RWY {rwyObj.id}</strong> · {rwyObj.status} · {rwyObj.wake > 0 ? `Wake ${Math.ceil(rwyObj.wake)}s` : 'Wake clear'}
                </div>
              )}
              <div className="v3-cp-ops-row">
                {actions.filter(a => ['lineup', 'conditionalLineup', 'takeoff', 'immediate', 'intersection', 'release', 'abort'].includes(a)).map(action => (
                  <button
                    key={action}
                    type="button"
                    className={'v3-btn v3-deck-btn' + (action === 'abort' ? ' caution' : action === primaryCta ? ' primary' : '')}
                    onClick={() => onRun(action)}
                  >
                    <Icon name={actionIcon(action)} size={13} />
                    {commands[action][0] && <kbd>{commands[action][0]}</kbd>}
                    <span>{actionLabel(action, flight, route?.destination, minSpdKt, extendNm)}</span>
                  </button>
                ))}
              </div>
              {deiceBlock && (
                <div className="v3-receipt-line warn" role="status">
                  <Icon name="alertTri" size={12} />
                  <span>{deiceBlock}</span>
                </div>
              )}
            </div>
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="runway" size={12} />
                  <span title="All physical runways (role = nominal config)">All runways</span>
                </span>
              </div>
              {renderPhysicalRunwayGrid('Assign departure runway', true)}
            </div>
          </div>
        )}

        {/* TAB 3 (ADAPTIVE - DEPARTING): Climb & Handoff */}
        {activeTab === 'climbHandoff' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="handoff" size={12} />
                  <span>Handoff · TWR {towerFreq}</span>
                </span>
              </div>
              <div className="v3-cp-meta-line">
                <span>SID </span>
                <strong className="v3-num">{flight.sid || 'Visual / Radar'}</strong>
              </div>
              {actions.includes('handoff') && (
                <button
                  type="button"
                  className="v3-btn v3-cp-l1-cta primary"
                  onClick={() => runPrimaryAction('handoff')}
                >
                  <Icon name="handoff" size={15} />
                  <span>{actionLabel('handoff', flight)}</span>
                </button>
              )}
            </div>
            {renderVectorSteppers()}
          </div>
        )}

        {/* TAB 4 (FIXED): Log & Airframe — Tier 3 Reference */}
        {activeTab === 'logAirframe' && (
          <div className="v3-cp-grid">
            <div className="v3-cp-cluster">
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
                  <strong>Flow EDCT {formatLocalSlot(s.zulu - s.time + flight.flow.slot, localUtcOffsetH)}</strong>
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
            </div>
            <div className="v3-cp-cluster">
              <div className="v3-cp-cluster-head">
                <span className="v3-cp-cluster-title">
                  <Icon name="log" size={12} />
                  <span>Radio transcript · TWR {towerFreq}</span>
                </span>
              </div>
              <div className="v3-cp-log-list">
                {allFlightRadio.length > 0 ? (
                  allFlightRadio.slice(0, 6).map((m, i) => (
                    <div key={`${m.time}-${i}`} className="v3-cp-log-row">
                      <span className="v3-num v3-cp-log-t">{time(m.time)}</span>
                      <strong>{m.from}</strong>
                      <span>{m.text}</span>
                    </div>
                  ))
                ) : (
                  <p className="v3-cp-empty">No radio calls recorded for {flight.callsign}.</p>
                )}
              </div>
              <div className="v3-cp-footer">
                <span className={'v3-fpc-status' + (heard && flight.radioStage === 'READBACK_CHECK' ? ' danger' : '')}>
                  {statusText}
                </span>
                <div className="v3-fpc-tools">
                  <button type="button" className="v3-fpc-link" onClick={onOpenComposer}>Composer</button>
                  {onInspect && <button type="button" className="v3-fpc-link" onClick={onInspect}>Details</button>}
                  <button type="button" className="v3-fpc-link" onClick={onOpenCli}>Log</button>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </section>
  )
}
