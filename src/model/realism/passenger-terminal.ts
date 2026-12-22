import { deterministicUnit } from './deterministic'

/** #61 Check-in & bag drop queue congestion model. */
export function simulateCheckInQueue(input: {
  arrivingPaxPerMin: number
  openCounters: number
  serviceRatePerCounterMin: number
}) {
  const capacity = input.openCounters * input.serviceRatePerCounterMin
  const deficit = Math.max(0, input.arrivingPaxPerMin - capacity)
  return {
    queueGrowing: deficit > 0,
    latePaxDelayMin: deficit > 0 ? Math.ceil((deficit / Math.max(1, capacity)) * 25) : 0
  }
}

/** #62 Gate holdroom capacity & concourse spillover. */
export function evaluateGateHoldroomCapacity(input: { passengersWaiting: number; holdroomSeats: number }) {
  const ratio = input.passengersWaiting / Math.max(1, input.holdroomSeats)
  const spillingIntoConcourse = ratio > 1.25
  return {
    spillingIntoConcourse,
    boardingEfficiencyMultiplier: spillingIntoConcourse ? Math.max(0.65, 1 - (ratio - 1.25) * 0.25) : 1.0
  }
}

/** #63 Minimum Connection Time (MCT) hold vs offload decision. */
export function resolveMinimumConnectionTime(input: {
  connectingPax: number
  inboundDelayMin: number
  mctMin: number
  availableTransferMin: number
  maxHoldAllowedMin: number
}) {
  const shortfall = input.mctMin - input.availableTransferMin
  if (shortfall <= 0) return { decision: 'ON_TIME_TRANSFER' as const, holdMin: 0 }
  if (shortfall <= input.maxHoldAllowedMin && input.connectingPax >= 10) {
    return { decision: 'HOLD_OUTBOUND' as const, holdMin: shortfall }
  }
  return { decision: 'OFFLOAD_AND_PPBM' as const, holdMin: 0 }
}

/** #64 Boarding duration by fuselage aisle count, dual jetbridges, and bin overflow. */
export function computeBoardingDurationSec(input: {
  passengers: number
  dualAisle: boolean
  dualJetbridge: boolean
  binOverflow: boolean
}): number {
  let paxPerMin = input.dualAisle ? 18 : 12
  if (input.dualJetbridge) paxPerMin *= 1.55
  if (input.binOverflow) paxPerMin *= 0.72
  return Math.round((input.passengers / paxPerMin) * 60)
}

/** #65 Gate-checked baggage overhead bin overflow delay. */
export function computeGateCheckedBagDelaySec(input: { gateCheckedBags: number }): number {
  return input.gateCheckedBags * 12
}

/** #66 PRM assistance early/late boarding & remote ambulifts. */
export function planPrmAssistance(input: { prmCount: number; remoteStand: boolean }) {
  return {
    requiresAmbulift: input.remoteStand && input.prmCount > 0,
    preBoardMin: Math.ceil(input.prmCount * 2.5),
    postDeboardMin: Math.ceil(input.prmCount * 3)
  }
}

/** #67 Cobus multi-trip bussing for remote stands. */
export function planCobusOperations(input: { passengers: number; busCapacity: number; roundTripMin: number }) {
  const tripsRequired = Math.ceil(input.passengers / Math.max(1, input.busCapacity))
  return { tripsRequired, totalBussingMin: tripsRequired * input.roundTripMin }
}

/** #68 Unruly/disruptive passenger police intervention & PPBM delay. */
export function handleUnrulyPassenger(input: { onboard: boolean; checkedBags: number }) {
  return {
    policeRequired: true,
    ppbmOffloadRequired: input.checkedBags > 0,
    delayMin: (input.onboard ? 20 : 10) + input.checkedBags * 6
  }
}

/** #69 Medical emergency gate return & airside EMS ambulance access. */
export function handleMedicalEmergency(input: { phase: 'AT_GATE' | 'TAXI_OUT' | 'HOLD_SHORT'; severity: 'MINOR' | 'CRITICAL' }) {
  return {
    returnToGate: input.phase !== 'AT_GATE' && input.severity === 'CRITICAL',
    emsAirsideAccess: input.severity === 'CRITICAL'
  }
}

/** #70 Last-minute gate change passenger migration delay (15-30 min). */
export function applyLastMinuteGateChange(input: { passengers: number; walkDistanceM: number }) {
  const walkMin = input.walkDistanceM / 65
  const crowdMin = input.passengers / 40
  const migrationDelayMin = Math.min(30, Math.max(15, Math.round(walkMin + crowdMin)))
  return { migrationDelayMin }
}

/** #71 Swing gate reconfiguration between domestic and sterile international. */
export function reconfigureSwingGate(input: { currentMode: 'DOMESTIC' | 'INTERNATIONAL'; targetMode: 'DOMESTIC' | 'INTERNATIONAL' }) {
  const changed = input.currentMode !== input.targetMode
  return {
    reconfigured: changed,
    sterileSweepRequired: changed && input.targetMode === 'INTERNATIONAL',
    reconfigDelayMin: changed ? 12 : 0
  }
}

/** #72 Inter-terminal APM / Airtrain outage cascading impact. */
export function evaluateApmOutageImpact(input: { outageActive: boolean; affectedConnectingFlights: number }) {
  if (!input.outageActive) return { shuttleBusFallback: false, avgTransferPenaltyMin: 0 }
  return {
    shuttleBusFallback: true,
    avgTransferPenaltyMin: 15 + Math.min(20, input.affectedConnectingFlights)
  }
}

/** #73 Inbound flight/cabin crew connection readiness. */
export function checkCrewConnectionReadiness(input: {
  inboundCrewEtaMin: number
  outboundStdMin: number
  missingRoles: string[]
}) {
  const delayMin = Math.max(0, input.inboundCrewEtaMin - input.outboundStdMin)
  return { crewReady: input.missingRoles.length === 0 || delayMin === 0, delayMin }
}

/** #74 Crew Duty Time Limits (FDP / FAR 117). */
export function checkCrewDutyTimeLimit(input: { dutyElapsedMin: number; projectedFlightMin: number; maxFdpMin: number }) {
  const timedOut = input.dutyElapsedMin + input.projectedFlightMin > input.maxFdpMin
  return { timedOut, action: timedOut ? ('RESERVE_CREW_OR_CANCEL' as const) : ('LEGAL_TO_OPERATE' as const) }
}

/** #75 Oversold flight volunteer compensation & manifest delay. */
export function resolveOversoldFlight(input: { oversoldBy: number; volunteersFound: number }) {
  const involuntaryDeniedBoardings = Math.max(0, input.oversoldBy - input.volunteersFound)
  return {
    manifestDelayMin: input.oversoldBy > 0 ? 8 + input.oversoldBy * 2 : 0,
    involuntaryDeniedBoardings
  }
}

/** #76 No-show passenger final boarding calls & offload. */
export function processNoShowPassengers(input: {
  missingPax: number
  minutesPastGateClose: number
  checkedBagsCount: number
}) {
  const offloaded = input.missingPax > 0 && input.minutesPastGateClose >= 5
  return { offloaded, bagPullTriggered: offloaded && input.checkedBagsCount > 0 }
}

/** #77 VIP/diplomatic motorcade apron escort & ramp freeze. */
export function activateVipMotorcadeFreeze(input: { vipLevel: 'DIPLOMAT' | 'HEAD_OF_STATE'; freezeDurationMin: number }) {
  return {
    rampFrozen: true,
    motorcadeEscortActive: true,
    freezeDurationMin: input.vipLevel === 'HEAD_OF_STATE' ? Math.max(15, input.freezeDurationMin) : input.freezeDurationMin
  }
}

/** #78 Terminal walking distance transfer success rate. */
export function computeTerminalTransferSuccess(input: { walkDistanceM: number; availableMin: number }) {
  const neededMin = input.walkDistanceM / 75 + 5
  const margin = input.availableMin - neededMin
  const transferSuccessRate = Math.max(0.05, Math.min(0.99, Math.round((0.5 + margin * 0.04) * 100) / 100))
  return { neededMin: Math.round(neededMin), transferSuccessRate }
}

/** #79 Lounge & retail dwell late gate arrivals (deterministic). */
export function simulateLoungeLateArrivals(input: { seed: string; paxInLounges: number }) {
  const frac = 0.05 + deterministicUnit(`lounge:${input.seed}`) * 0.15
  const lateBoarders = Math.round(input.paxInLounges * frac)
  return { lateBoarders, gateCloseRisk: lateBoarders >= 4 }
}

/** #80 IRROPS stranded passenger care & hotel vouchers. */
export function manageIrropsStrandedPassengers(input: {
  cancelledFlights: number
  avgPaxPerFlight: number
  deskAgents: number
}) {
  const totalStrandedPax = input.cancelledFlights * input.avgPaxPerFlight
  const capacityPerHour = input.deskAgents * 12
  return {
    totalStrandedPax,
    desksOverwhelmed: totalStrandedPax > capacityPerHour * 4,
    hotelVouchersNeeded: Math.round(totalStrandedPax * 0.65)
  }
}
