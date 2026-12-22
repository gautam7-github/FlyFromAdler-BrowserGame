import { deterministicUnit } from './deterministic'

/** #21 PCN / ACN pavement compatibility check. */
export function checkPcnAcnCompatibility(input: { acn: number; pcn: number; overloadAllowed?: boolean }) {
  const limit = input.overloadAllowed ? input.pcn * 1.1 : input.pcn
  return {
    allowed: input.acn <= limit,
    margin: Math.round((limit - input.acn) * 10) / 10
  }
}

/** #22 ICAO Code C/D/E/F parallel taxiway wingspan & tail-height clearance. */
export function checkParallelTaxiwayClearance(input: {
  centerlineSeparationM: number
  spanAM: number
  spanBM: number
  tailHeightAM: number
  maxTailHeightM: number
}) {
  const minWingtipGapM = 15
  const requiredSeparation = input.spanAM / 2 + input.spanBM / 2 + minWingtipGapM
  const wingspanViolation = input.centerlineSeparationM < requiredSeparation
  const tailHeightViolation = input.tailHeightAM > input.maxTailHeightM
  return {
    clear: !wingspanViolation && !tailHeightViolation,
    wingspanViolation,
    tailHeightViolation,
    wingtipGapM: input.centerlineSeparationM - (input.spanAM + input.spanBM) / 2
  }
}

/** #23 Jet blast & breakaway thrust hazard evaluation. */
export function evaluateJetBlastHazard(input: {
  wake: 'J' | 'H' | 'M' | 'L'
  thrustMode: 'IDLE' | 'BREAKAWAY' | 'TAKEOFF'
  distanceBehindM: number
  lateralOffsetM: number
  targetKind: 'LIGHT_AIRCRAFT' | 'GSE' | 'CREW'
}) {
  const baseReachM = input.wake === 'J' ? 180 : input.wake === 'H' ? 130 : 70
  const modeFactor = input.thrustMode === 'TAKEOFF' ? 1.4 : input.thrustMode === 'BREAKAWAY' ? 1.0 : 0.45
  const effectiveReach = baseReachM * modeFactor
  const lateralCone = 12 + input.distanceBehindM * 0.14
  const inCone = input.distanceBehindM <= effectiveReach && Math.abs(input.lateralOffsetM) <= lateralCone
  const blastVelocityKt = inCone ? Math.round((effectiveReach / Math.max(20, input.distanceBehindM)) * 32) : 0
  const thresholdKt = input.targetKind === 'LIGHT_AIRCRAFT' ? 35 : 30
  return { hazardous: blastVelocityKt >= thresholdKt, blastVelocityKt }
}

/** #24 Judgmental oversteering cockpit offset for long-wheelbase turns. */
export function computeOversteeringOffsetM(input: { wheelbaseM: number; turnRadiusM: number; turnAngleDeg: number }) {
  const rad = (input.turnAngleDeg * Math.PI) / 180
  const trackInM = Math.max(0, input.turnRadiusM - Math.sqrt(Math.max(1, input.turnRadiusM ** 2 - input.wheelbaseM ** 2)))
  const cockpitLeadM = Math.round(trackInM * Math.sin(rad / 2) * 100) / 100
  return {
    oversteerRequired: input.wheelbaseM >= 18 && input.turnAngleDeg >= 60,
    cockpitLeadM
  }
}

/** #25 Rapid Exit Taxiway (30 deg) vs Standard Exit (90 deg) deceleration physics. */
export function computeRetDecelerationProfile(input: {
  exitAngleDeg: number
  entrySpeedKt: number
  surface: 'DRY' | 'DAMP' | 'WET' | 'CONTAMINATED'
}) {
  const isRet = input.exitAngleDeg <= 35
  const targetExitSpeedKt = isRet ? 48 : 12
  const decelMs2 = input.surface === 'DRY' ? 2.8 : input.surface === 'DAMP' ? 2.4 : input.surface === 'WET' ? 1.9 : 1.3
  const v0 = input.entrySpeedKt * 0.514444
  const v1 = targetExitSpeedKt * 0.514444
  const distanceNeededM = Math.max(0, Math.round((v0 * v0 - v1 * v1) / (2 * decelMs2)))
  return { isRet, targetExitSpeedKt, distanceNeededM }
}

/** #26 Runway grooving & dynamic hydroplaning risk on wet runways. */
export function computeHydroplaningSpeedKt(input: { tirePressurePsi: number; grooved: boolean; waterDepthMm: number }) {
  const baseVpKt = Math.round(9 * Math.sqrt(input.tirePressurePsi))
  const hydroplaningRisk = input.waterDepthMm >= 3 && !input.grooved
  const effectiveBrakingMultiplier = input.grooved
    ? Math.max(0.72, 1 - input.waterDepthMm * 0.04)
    : Math.max(0.4, 1 - input.waterDepthMm * 0.12)
  return {
    hydroplaningSpeedKt: input.grooved ? Math.round(baseVpKt * 1.15) : baseVpKt,
    hydroplaningRisk,
    effectiveBrakingMultiplier
  }
}

/** #27 Carbon brake thermal model, >300C hold, and cooling fans. */
export function updateCarbonBrakeTemperature(input: {
  currentTempC: number
  brakingEnergyMj: number
  ambientC: number
  coolingSec: number
  coolingFansOn: boolean
}) {
  const heated = input.currentTempC + input.brakingEnergyMj * 6.5
  const coolRatePerSec = input.coolingFansOn ? 0.00085 : 0.0003
  const cooled = input.ambientC + (heated - input.ambientC) * Math.exp(-coolRatePerSec * input.coolingSec)
  const tempC = Math.round(cooled)
  return {
    tempC,
    dispatchAllowed: tempC <= 300,
    coolingFansRecommended: tempC > 250
  }
}

/** #28 Jet engine spool-up lag (5-8s) and gross weight inertia. */
export function stepEngineSpoolAndInertia(input: {
  currentThrustPct: number
  targetThrustPct: number
  spoolTimeSec: number
  dtSec: number
  massKg: number
  maxThrustN: number
}) {
  const delta = input.targetThrustPct - input.currentThrustPct
  const maxStep = (100 / Math.max(1, input.spoolTimeSec)) * input.dtSec
  const thrustPct =
    Math.abs(delta) <= maxStep ? input.targetThrustPct : input.currentThrustPct + Math.sign(delta) * maxStep
  const forceN = input.maxThrustN * (thrustPct / 100)
  const accelerationMs2 = forceN / Math.max(1, input.massKg)
  return { thrustPct, accelerationMs2 }
}

/** #29 Deterministic Touchdown Zone (TDZ) dispersion (300m-750m). */
export function computeTdzDispersionM(input: { seed: string; gustKt: number; approachSpeedExcessKt: number }): number {
  const baseM = 310 + Math.round(deterministicUnit(`tdz:${input.seed}`) * 140)
  const floatM = Math.round(input.gustKt * 5.5 + input.approachSpeedExcessKt * 9)
  return Math.min(750, Math.max(300, baseM + floatM))
}

/** #30 ILS Critical & Sensitive Area protection in CAT II/III. */
export function isIlsCriticalAreaProtected(input: {
  catIIOrIII: boolean
  aircraftInCriticalZone: boolean
  aircraftInSensitiveZone: boolean
}) {
  const distorted = input.aircraftInCriticalZone || (input.catIIOrIII && input.aircraftInSensitiveZone)
  return { protected: !distorted, signalDistorted: distorted }
}

/** #31 Towbar vs towbarless tug physics, hookup times, and jackknife limit. */
export function evaluatePushbackTugPhysics(input: { kind: 'TOWBAR' | 'TOWBARLESS'; steeringAngleDeg: number }) {
  const maxSteeringDeg = input.kind === 'TOWBAR' ? 68 : 85
  const hookupSec = input.kind === 'TOWBAR' ? 95 : 45
  return {
    maxSteeringDeg,
    hookupSec,
    jackknifeAlert: Math.abs(input.steeringAngleDeg) > maxSteeringDeg
  }
}

/** #32 Tail-swing encroachment into adjacent stands/taxilanes during pushback. */
export function checkApronTailSwingClearance(input: {
  fuselageLengthM: number
  turnAngleDeg: number
  adjacentClearanceM: number
}) {
  const rad = (Math.min(90, Math.abs(input.turnAngleDeg)) * Math.PI) / 180
  const tailSweepM = Math.round(input.fuselageLengthM * 0.28 * Math.sin(rad) * 10) / 10
  return { clear: tailSweepM <= input.adjacentClearanceM, tailSweepM }
}

/** #33 MARS (Multi-Aircraft Ramp System) gate controller. */
export function createMarsGateController(gateId: string) {
  const occupants = new Map<'LEFT' | 'RIGHT' | 'CENTER', { callsign: string; code: string }>()
  return {
    gateId,
    assign(callsign: string, code: 'C' | 'D' | 'E' | 'F', slot: 'LEFT' | 'RIGHT' | 'CENTER') {
      const wide = code === 'E' || code === 'F'
      if (wide) {
        if (occupants.size > 0) return { ok: false, reason: 'MARS_OCCUPIED' }
        occupants.set('CENTER', { callsign, code })
        return { ok: true }
      }
      if (occupants.has('CENTER') || occupants.has(slot)) return { ok: false, reason: 'MARS_SLOT_OCCUPIED' }
      occupants.set(slot, { callsign, code })
      return { ok: true }
    },
    release(callsign: string) {
      for (const [k, v] of occupants) {
        if (v.callsign === callsign) occupants.delete(k)
      }
    }
  }
}

/** #34 VDGS failure fallback to human marshaller. */
export function resolveStandGuidance(input: { vdgsOperational: boolean; marshallerAvailable: boolean }) {
  if (input.vdgsOperational) return { canDock: true, mode: 'VDGS' as const, extraDockingSec: 0 }
  if (input.marshallerAvailable) return { canDock: true, mode: 'MARSHALLER' as const, extraDockingSec: 75 }
  return { canDock: false, mode: 'HOLD_FOR_MARSHALLER' as const, extraDockingSec: 0 }
}

/** #35 Remote engine start-up zone enforcement for blast-restricted stands. */
export function requiresRemoteEngineStart(input: { standHasGlassRestriction: boolean; aircraftCode: 'C' | 'D' | 'E' | 'F' }) {
  const required = input.standHasGlassRestriction && input.aircraftCode !== 'C'
  return { remoteStartRequired: required, towToStartSpot: required }
}

/** #36 Runway slope/gradient effect on takeoff and landing distance. */
export function computeSlopeAdjustedDistanceM(input: {
  baseDistanceM: number
  slopePct: number
  phase: 'TAKEOFF' | 'LANDING'
}): number {
  const factor = input.phase === 'TAKEOFF' ? 1 + input.slopePct * 0.08 : 1 - input.slopePct * 0.09
  return Math.round(input.baseDistanceM * Math.max(0.75, factor))
}

/** #37 EMAS crushable concrete arrestor bed modeling. */
export function evaluateEmasArrest(input: { overrunSpeedKt: number; emasLengthM: number; aircraftMassKg: number }) {
  const speedMs = input.overrunSpeedKt * 0.514444
  const stopDistanceM = (speedMs * speedMs) / (2 * 6.2)
  const arrested = stopDistanceM <= input.emasLengthM
  const blocksCrushed = Math.ceil(Math.min(stopDistanceM, input.emasLengthM) / 1.2)
  return { arrested, blocksCrushed, runwayClosedForRecovery: true }
}

/** #38 TDZ rubber deposit buildup & friction decay. */
export function updateRunwayRubberFriction(input: { landingsSinceCleaning: number; baseFriction: number }) {
  const decay = Math.min(0.32, input.landingsSinceCleaning * 0.00009)
  const friction = Math.max(0.35, Math.round((input.baseFriction - decay) * 1000) / 1000)
  return { friction, maintenanceRequired: friction < 0.65 }
}

/** #39 Perimeter service road crossing yield rules. */
export function evaluateServiceRoadCrossing(input: {
  aircraftDistanceM: number
  aircraftSpeedKt: number
  vehicleEmergency: boolean
}) {
  const ttaSec = input.aircraftDistanceM / Math.max(1, input.aircraftSpeedKt * 0.514444)
  const vehicleMustYield = !input.vehicleEmergency && (input.aircraftDistanceM < 220 || ttaSec < 30)
  return { vehicleMustYield }
}

/** #40 Contact jetbridge gates vs remote hardstands with stairs & apron buses. */
export function planStandBoardingMode(input: { remoteStand: boolean; passengers: number }) {
  if (!input.remoteStand) {
    return { usesJetbridge: true, requiresAirstairs: false, busTrips: 0 }
  }
  return {
    usesJetbridge: false,
    requiresAirstairs: true,
    busTrips: Math.ceil(input.passengers / 60)
  }
}
