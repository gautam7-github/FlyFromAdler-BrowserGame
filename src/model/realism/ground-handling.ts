export type TurnaroundTask =
  | 'CHOCKS_ON'
  | 'PBB_CONNECT'
  | 'DEBOARDING'
  | 'CLEANING'
  | 'CATERING'
  | 'FUELING'
  | 'BAGGAGE'
  | 'BOARDING'
  | 'CHOCKS_OFF'

const TASK_DEPS: Record<TurnaroundTask, TurnaroundTask[]> = {
  CHOCKS_ON: [],
  PBB_CONNECT: ['CHOCKS_ON'],
  DEBOARDING: ['PBB_CONNECT'],
  CLEANING: ['DEBOARDING'],
  CATERING: ['DEBOARDING'],
  FUELING: ['CHOCKS_ON'],
  BAGGAGE: ['CHOCKS_ON'],
  BOARDING: ['CLEANING', 'CATERING', 'FUELING', 'BAGGAGE'],
  CHOCKS_OFF: ['BOARDING']
}

/** #41 Turnaround critical path DAG engine. */
export function createTurnaroundEngine(callsign: string) {
  const completed = new Set<TurnaroundTask>()
  return {
    callsign,
    canStart(task: TurnaroundTask): boolean {
      return TASK_DEPS[task].every(dep => completed.has(dep))
    },
    complete(task: TurnaroundTask): boolean {
      if (!this.canStart(task)) return false
      completed.add(task)
      return true
    },
    isComplete(): boolean {
      return completed.has('CHOCKS_OFF')
    }
  }
}

/** #42 Jetbridge (PBB) alignment & malfunction fallback. */
export function evaluatePbbOperation(input: { operational: boolean; dualBridge: boolean }) {
  if (!input.operational) {
    return { alignSec: 0, fallbackToAirstairsAndBus: true, delaySec: 420 }
  }
  return { alignSec: input.dualBridge ? 95 : 70, fallbackToAirstairsAndBus: false, delaySec: 0 }
}

/** #43 Wheel chocks & safety cones prerequisite before GSE approach. */
export function checkGseApproachSafety(input: { chocksPlaced: boolean; conesPlaced: boolean; enginesOff: boolean }) {
  return { allowed: input.chocksPlaced && input.conesPlaced && input.enginesOff }
}

/** #44 GPU/PCA vs APU noise/emissions curfew policy. */
export function evaluatePowerAirPolicy(input: {
  gpuAvailable: boolean
  pcaAvailable: boolean
  apuRunning: boolean
  apuCurfewActive: boolean
}) {
  const breach = input.apuCurfewActive && input.gpuAvailable && input.pcaAvailable && input.apuRunning
  return { compliant: !breach, violation: breach ? ('APU_CURFEW_BREACH' as const) : null }
}

/** #45 Air Start Unit (ASU) & cross-bleed start for MEL'd APU. */
export function planAsuCrossBleedStart(input: { apuInoperative: boolean; asuAvailable: boolean }) {
  if (!input.apuInoperative) return { requiresAsu: false, crossBleedOnApron: false, extraDelaySec: 0 }
  return {
    requiresAsu: true,
    crossBleedOnApron: true,
    extraDelaySec: input.asuAvailable ? 240 : 900
  }
}

/** #46 Right-side service door congestion between catering, fuel, and belts. */
export function checkServiceSideCongestion(input: {
  cateringActive: boolean
  fuelTruckRightSide: boolean
  aftBeltActive: boolean
}) {
  const activeCount = Number(input.cateringActive) + Number(input.fuelTruckRightSide) + Number(input.aftBeltActive)
  return {
    congested: activeCount >= 3,
    speedFactor: activeCount >= 3 ? 0.72 : activeCount === 2 ? 0.9 : 1.0
  }
}

/** #47 Potable water & lavatory sanitation separation rules. */
export function validateWaterLavatorySanitation(input: {
  sameTruckUsed: boolean
  simultaneousAdjacentPorts: boolean
}) {
  return { compliant: !input.sameTruckUsed && !input.simultaneousAdjacentPorts }
}

/** #48 Cabin cleaning crew duration scaling. */
export function computeCleaningDurationSec(input: {
  widebody: boolean
  international: boolean
  biohazardIncident: boolean
}): number {
  let sec = input.widebody ? 1500 : 720
  if (input.international) sec += 480
  if (input.biohazardIncident) sec += 1800
  return sec
}

/** #49 Finite GSE fleet pool & peak-bank contention. */
export function createGseFleetPool<T extends string>(initial: Record<T, number>) {
  const available = { ...initial }
  const assignments = new Map<string, T>()
  return {
    acquire(kind: T, flightId: string) {
      if ((available[kind] ?? 0) <= 0) return { granted: false, remaining: 0 }
      available[kind] -= 1
      assignments.set(`${kind}:${flightId}`, kind)
      return { granted: true, remaining: available[kind] }
    },
    release(kind: T, flightId: string) {
      const key = `${kind}:${flightId}`
      if (assignments.delete(key)) available[kind] += 1
    }
  }
}

/** #50 Ramp Agent / Turnaround Coordinator (TRC) sign-off. */
export function signOffRampTurnaround(input: {
  loadsheetSigned: boolean
  fodCleared: boolean
  headsetConnected: boolean
}) {
  return { readyForPushback: input.loadsheetSigned && input.fodCleared && input.headsetConnected }
}

/** #51 Headset walk-out & visual bypass pin show before taxi. */
export function completePushbackPinWalkout(input: {
  towbarDisconnected: boolean
  bypassPinRemoved: boolean
  pinShownToPilots: boolean
}) {
  return { taxiReleaseAllowed: input.towbarDisconnected && input.bypassPinRemoved && input.pinShownToPilots }
}

/** #52 GSE staging area clutter & wingtip strike risk. */
export function evaluateGseStagingClutter(input: { strayEquipmentCount: number; withinWingtipEnvelope: boolean }) {
  const risk = input.strayEquipmentCount > 0 && input.withinWingtipEnvelope
  return { standSafe: !risk, wingtipStrikeRisk: risk }
}

/** #53 Wingwalkers mandated for tight apron pushbacks/tows. */
export function requiresWingwalkers(input: { tightApron: boolean; wingwalkersAssigned: number }) {
  const required = input.tightApron ? 2 : 0
  return { allowed: input.wingwalkersAssigned >= required, required }
}

/** #54 Long-stay gate-to-remote aircraft tow scheduling (5-10 kt). */
export function planApronTow(input: { stayDurationMin: number; currentStandRemote: boolean; distanceM: number }) {
  const shouldTowToRemote = !input.currentStandRemote && input.stayDurationMin >= 150
  const towSpeedKt = 7
  const towDurationMin = shouldTowToRemote ? Math.ceil(input.distanceM / (towSpeedKt * 0.514444 * 60)) : 0
  return { shouldTowToRemote, towSpeedKt, towDurationMin }
}

/** #55 Ground crew shift handover localized slowdown (06:00, 14:00, 22:00 +/- 15 min). */
export function computeShiftHandoverMultiplier(secondsOfDay: number): number {
  const shiftSeconds = [6 * 3600, 14 * 3600, 22 * 3600]
  const inHandover = shiftSeconds.some(s => Math.abs(secondsOfDay - s) <= 900)
  return inHandover ? 0.8 : 1.0
}

/** #56 Fueling with passengers boarding safety protocol. */
export function validateFuelingWithPaxBoarding(input: {
  seatbeltsUnfastenedAnnounced: boolean
  cabinCrewAtExits: boolean
  escapeSlidePathsClear: boolean
}) {
  return {
    permitted: input.seatbeltsUnfastenedAnnounced && input.cabinCrewAtExits && input.escapeSlidePathsClear
  }
}

/** #57 GSE collision & ramp rash immediate grounding. */
export function reportRampRashCollision(input: { callsign: string; vehicleId: string; contactArea: string }) {
  return {
    callsign: input.callsign,
    vehicleId: input.vehicleId,
    aircraftGrounded: true,
    structuralInspectionRequired: true
  }
}

/** #58 Belt loaders (narrowbody) vs K-loaders (widebody ULD). */
export function selectBaggageLoaderType(aircraftType: string): 'BELT_LOADER' | 'K_LOADER' {
  const widebodies = new Set(['A332', 'A333', 'A339', 'A359', 'A35K', 'A388', 'B744', 'B748', 'B763', 'B772', 'B77W', 'B788', 'B789', 'B78X'])
  return widebodies.has(aircraftType) ? 'K_LOADER' : 'BELT_LOADER'
}

/** #59 Airside vehicle speed limits (20 mph service road, 5 mph near aircraft). */
export function checkAirsideVehicleSpeed(input: { speedMph: number; zone: 'SERVICE_ROAD' | 'APRON_NEAR_AIRCRAFT' }) {
  const limitMph = input.zone === 'SERVICE_ROAD' ? 20 : 5
  return { limitMph, citation: input.speedMph > limitMph }
}

/** #60 Pre-arrival FOD sweep on stand. */
export function performPreArrivalFodSweep(input: { standId: string; debrisItemsFound: string[] }) {
  return {
    standId: input.standId,
    cleared: true,
    itemsRemoved: input.debrisItemsFound.length,
    sweepDelaySec: 45 + input.debrisItemsFound.length * 30
  }
}
