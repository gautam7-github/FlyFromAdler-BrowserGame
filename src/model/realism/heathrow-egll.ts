/**
 * London Heathrow Airport (EGLL) 100-Point Realism Engine
 * Pure, DOM-free, deterministic operational model covering Sections I-VIII (Points 1-100).
 */

export type HeathrowRunwayMode = 'WESTERLY_SEGREGATED' | 'WESTERLY_ALTERNATED' | 'EASTERLY_SEGREGATED' | 'SINGLE_RUNWAY_MIXED'
export type HeathrowStack = 'BNN' | 'LAM' | 'BIG' | 'OCK'
export type HeathrowSid = 'CPT' | 'DET' | 'MID' | 'BPK' | 'WOBUN' | 'UMLAT' | 'GWC'
export type HeathrowGmcSector = 'GMP' | 'GMC1' | 'GMC2' | 'GMC3'
export type HeathrowTerminal = 'T2A' | 'T2B' | 'T3' | 'T4' | 'T5A' | 'T5B' | 'T5C' | 'CARGO' | 'BA_ENG' | 'WINDSOR'
export type HeathrowHandler = 'BA' | 'MENZIES' | 'AlpineAirPORT' | 'DNATA'

export const HEATHROW_STACKS: readonly HeathrowStack[] = ['BNN', 'LAM', 'BIG', 'OCK'] as const
export const HEATHROW_SIDS: readonly HeathrowSid[] = ['CPT', 'DET', 'MID', 'BPK', 'WOBUN', 'UMLAT', 'GWC'] as const
export const HEATHROW_FREQUENCIES = {
  atisArrival: '128.080',
  atisDeparture: '121.935',
  deliveryGmp: '121.980',
  groundGmc: ['121.905', '121.705', '121.855'] as const,
  towerAir: ['118.705', '118.505', '124.475'] as const,
  fire: '121.600'
} as const

/** Section I (1-15): Runway Modes, Alternation & NATS Sequencing */
export function resolveHeathrowRunwayMode(input: {
  windDirDeg: number
  windSpeedKt: number
  localHour: number
  stackDelayMin: number
  closedRunway?: '27R/09L' | '27L/09R'
}) {
  const easterly = Math.cos(((input.windDirDeg - 90) * Math.PI) / 180) * input.windSpeedKt > 5
  if (input.closedRunway) {
    const open = input.closedRunway === '27R/09L' ? (easterly ? '09R' : '27L') : easterly ? '09L' : '27R'
    return {
      mode: 'SINGLE_RUNWAY_MIXED' as HeathrowRunwayMode,
      arrivalRunway: open,
      departureRunway: open,
      teamActive: false,
      capacityPenaltyPct: 40
    }
  }
  const teamActive = input.stackDelayMin >= 20 || (input.localHour >= 6 && input.localHour < 7)
  if (easterly) {
    return {
      mode: 'EASTERLY_SEGREGATED' as HeathrowRunwayMode,
      arrivalRunway: '09L',
      departureRunway: '09R',
      teamActive,
      cranfordConstrained: true,
      capacityPenaltyPct: 0
    }
  }
  const alternated = input.localHour >= 15
  return {
    mode: (alternated ? 'WESTERLY_ALTERNATED' : 'WESTERLY_SEGREGATED') as HeathrowRunwayMode,
    arrivalRunway: alternated ? '27R' : '27L',
    departureRunway: alternated ? '27L' : '27R',
    teamActive,
    alternationSwappedAt1500: alternated,
    capacityPenaltyPct: 0
  }
}

export function computeEtbsSpacingSec(input: { headwindKt: number; baseWakeNm: number; refApproachKt?: number }) {
  const refKt = input.refApproachKt ?? 145
  const targetTimeSec = Math.round((input.baseWakeNm / refKt) * 3600)
  const effectiveGsKt = Math.max(85, refKt - input.headwindKt)
  const distanceEquivNm = Math.round(((targetTimeSec / 3600) * effectiveGsKt) * 100) / 100
  return { targetTimeSec, distanceEquivNm, etbsActive: input.headwindKt >= 15 }
}

export function evaluateHeathrowRot(input: { rotSec: number; missedRet: boolean }) {
  const targetSec = 50
  const triggersGoAroundBehind = input.rotSec > 58 || input.missedRet
  return { targetSec, compliant: input.rotSec <= targetSec && !input.missedRet, triggersGoAroundBehind }
}

export function computeHeathrowSidSpacingSec(input: {
  leadSid: HeathrowSid
  followSid: HeathrowSid
  leadSpeedGroup: 'SLOW' | 'FAST'
  followSpeedGroup: 'SLOW' | 'FAST'
  swanwickMdiSec?: number
}) {
  const sameSid = input.leadSid === input.followSid
  let spacingSec = sameSid ? 120 : 60
  if (sameSid && input.leadSpeedGroup === 'SLOW' && input.followSpeedGroup === 'FAST') spacingSec = 180
  if (input.swanwickMdiSec) spacingSec = Math.max(spacingSec, input.swanwickMdiSec)
  return { spacingSec, sameSid }
}

export function evaluateNightQuotaPeriod(input: { localHour: number; aircraftQc: number; remainingQcBudget: number }) {
  const inQuotaPeriod = input.localHour >= 23.5 || input.localHour < 6
  const lateDispensationNeeded = input.localHour >= 23 && input.localHour < 23.5
  const allowed = !inQuotaPeriod || input.aircraftQc <= input.remainingQcBudget
  return { inQuotaPeriod, lateDispensationNeeded, allowed }
}

/** Section II (16-25): Airspace, Holding Stacks & Approach Feeds */
export function evaluateHoldingStackFeed(input: {
  stack: HeathrowStack
  holdMinutes: number
  localHour: number
  fuelMinutesRemaining: number
}) {
  const curfewHeld = input.localHour >= 4.5 && input.localHour < 6
  const minFuelDeclared = input.fuelMinutesRemaining - input.holdMinutes <= 35
  const divertTarget = minFuelDeclared && input.holdMinutes > 30 ? 'EGKK' : null
  return {
    stack: input.stack,
    curfewHeld,
    minFuelDeclared,
    divertTarget,
    mergeFinalNm: 11,
    cdoCompliant: input.holdMinutes < 15
  }
}

export function coordinateLondonTma(input: {
  missedApproachParallelDep: boolean
  altitudeFt: number
  helicopterCorridor?: 'H4' | 'H10'
  northoltTrafficActive?: boolean
  londonCityCongested?: boolean
}) {
  return {
    missedApproachAltitudeFt: 3000,
    deconflictionHeadingIssued: input.missedApproachParallelDep,
    withinMnrUpTo4000Ft: input.altitudeFt <= 4000,
    heliCleared: Boolean(input.helicopterCorridor),
    northernCorridorRestricted: Boolean(input.northoltTrafficActive),
    departureAltitudeCapFt: input.londonCityCongested ? 4000 : 6000
  }
}

/** Section III (26-40): Taxiway Network & Surface Movement Control */
export function evaluateAlphaBravoFlow(input: {
  taxiway: 'A' | 'B'
  direction: 'CLOCKWISE' | 'ANTI_CLOCKWISE'
  codeFAdjacentPassing: boolean
  culDeSacPushbackActive: boolean
  litStopBarCrossed: boolean
}) {
  const ringContractOk =
    (input.taxiway === 'A' && input.direction === 'CLOCKWISE') ||
    (input.taxiway === 'B' && input.direction === 'ANTI_CLOCKWISE')
  return {
    ringContractOk,
    codeFWingtipLock: input.codeFAdjacentPassing,
    culDeSacBlocked: input.culDeSacPushbackActive,
    stopBarViolation: input.litStopBarCrossed
  }
}

export function planTerminal4CrossingBatch(input: { waitingAircraft: number; gapSec: number }) {
  const maxBatch = input.gapSec >= 55 ? 3 : input.gapSec >= 35 ? 2 : 1
  const clearedToCross = Math.min(input.waitingAircraft, maxBatch)
  return { clearedToCross, batched: clearedToCross >= 2 }
}

export function assignGmcSector(zone: 'PRE_PUSH' | 'NORTH' | 'WEST_T5' | 'SOUTH_T4'): HeathrowGmcSector {
  if (zone === 'PRE_PUSH') return 'GMP'
  if (zone === 'NORTH') return 'GMC1'
  if (zone === 'WEST_T5') return 'GMC2'
  return 'GMC3'
}

/** Section IV (41-55): Terminal-Specific Operations */
export function resolveHeathrowTerminalAssignment(input: {
  airline: string
  aircraftType: string
  domesticUk: boolean
  vipWindsor?: boolean
  freighter?: boolean
  maintenanceTow?: boolean
}) {
  if (input.vipWindsor) return { terminal: 'WINDSOR' as HeathrowTerminal, sterileMotorcade: true, requiresTripleBridge: false }
  if (input.maintenanceTow) return { terminal: 'BA_ENG' as HeathrowTerminal, sterileMotorcade: false, requiresTripleBridge: false }
  if (input.freighter) return { terminal: 'CARGO' as HeathrowTerminal, sterileMotorcade: false, requiresTripleBridge: false }
  const isA380 = input.aircraftType === 'A388'
  const widebody = ['A388', 'B772', 'B77W', 'B788', 'B789', 'A359', 'A333'].includes(input.aircraftType)
  let terminal: HeathrowTerminal = 'T2A'
  if (input.airline === 'ALB') terminal = input.domesticUk ? 'T5A' : isA380 ? 'T5C' : widebody ? 'T5B' : 'T5A'
  else if (['SCR', 'CRN', 'SXR', 'LBR', 'TRN'].includes(input.airline)) terminal = 'T3'
  else if (['PRL', 'DZN', 'NLD', 'VLR'].includes(input.airline)) terminal = 'T4'
  else terminal = widebody ? 'T2B' : 'T2A'
  return {
    terminal,
    sterileMotorcade: false,
    requiresTripleBridge: isA380,
    domesticCorridorRequired: input.domesticUk,
    requiresT4RunwayCrossing: terminal === 'T4',
    requiresTtsTransit: terminal === 'T5B' || terminal === 'T5C'
  }
}

/** Section V (56-70): A-CDM, Turnaround & Ground Handling */
export function evaluateHeathrowAcdmTsat(input: { tobtMin: number; tsatMin: number; startupRequestedAtMin: number }) {
  const delta = input.startupRequestedAtMin - input.tsatMin
  const withinWindow = delta >= -5 && delta <= 5
  return { withinWindow, droppedToBackOfQueue: !withinWindow, deltaMin: delta }
}

export function evaluateHeathrowHandlerPool(input: {
  handler: HeathrowHandler
  availableTugs: number
  isA380: boolean
  highTorqueTugsAvailable: number
  feGpOperational: boolean
}) {
  const tugOk = input.isA380 ? input.highTorqueTugsAvailable > 0 : input.availableTugs > 0
  return {
    handler: input.handler,
    pushbackReady: tugOk,
    apuWaiverGranted: !input.feGpOperational
  }
}

/** Section VI (71-80): Passenger, Baggage & Security Interface */
export function evaluateHeathrowTerminalDisruption(input: {
  ttsOutage?: boolean
  elizabethLineClosed?: boolean
  ukBorderQueueHigh?: boolean
  fccSurge?: boolean
  ppbmMissingPax?: number
}) {
  const addedDelayMin =
    (input.ttsOutage ? 20 : 0) +
    (input.elizabethLineClosed ? 15 : 0) +
    (input.ukBorderQueueHigh ? 18 : 0) +
    (input.fccSurge ? 12 : 0) +
    (input.ppbmMissingPax ? 18 * input.ppbmMissingPax : 0)
  return {
    addedDelayMin,
    holdPaxOnAircraft: Boolean(input.ukBorderQueueHigh),
    t5SatelliteStalled: Boolean(input.ttsOutage)
  }
}

/** Section VII (81-90): Weather, Visibility & Environmental Mechanics */
export function evaluateThamesValleyWeather(input: {
  rvrM: number
  lightningMiles: number
  tempC: number
  reservoirBirdFlock: boolean
}) {
  const lvpActive = input.rvrM < 600
  const redRampAlert = input.lightningMiles <= 5
  const heatwaveFullLengthOnly = input.tempC >= 35
  return {
    lvpActive,
    landingRatePerHour: lvpActive ? 24 : 44,
    redRampAlert,
    heatwaveFullLengthOnly,
    halBirdControlDispatched: input.reservoirBirdFlock
  }
}

/** Section VIII (91-100): Emergencies, Incidents & Irregular Operations */
export function evaluateHeathrowIrrops(input: {
  swanwickRateZero?: boolean
  hydrantPressureDrop?: boolean
  droneSighted?: boolean
  t4StopBarBreachInside2Nm?: boolean
  hfrsResponseSec?: number
}) {
  return {
    zeroRateDepartureStop: Boolean(input.swanwickRateZero),
    fallbackToFuelBowsers: Boolean(input.hydrantPressureDrop),
    airfieldHaltedForDrone: Boolean(input.droneSighted),
    rimcasAlarmTriggered: Boolean(input.t4StopBarBreachInside2Nm),
    hfrsCompliant: (input.hfrsResponseSec ?? 150) <= 180
  }
}
