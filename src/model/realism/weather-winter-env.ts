/** #161 De-icing & anti-icing pad operations (Type I orange / Type IV green). */
export function planDeicingOperation(input: { tempC: number; snowIntensity: 'NONE' | 'LIGHT' | 'MODERATE' | 'HEAVY'; widebody: boolean }) {
  const deicingRequired = input.tempC <= 3 && input.snowIntensity !== 'NONE'
  const fluids: ('TYPE_I' | 'TYPE_IV')[] = deicingRequired ? ['TYPE_I', 'TYPE_IV'] : []
  return {
    deicingRequired,
    fluids,
    sprayDurationMin: deicingRequired ? (input.widebody ? 14 : 8) : 0
  }
}

/** #162 Holdover Time (HOT) expiration & re-spray return. */
export function checkHoldoverTime(input: { elapsedSinceSprayMin: number; maxHotMin: number }) {
  const expired = input.elapsedSinceSprayMin > input.maxHotMin
  return { expired, mustReturnForRespray: expired, remainingMin: Math.max(0, input.maxHotMin - input.elapsedSinceSprayMin) }
}

/** #163 Snow removal convoy echelon closing runway for 15-25 minutes. */
export function scheduleSnowRemovalConvoy(input: { runway: string; snowDepthCm: number }) {
  const closureMin = Math.min(25, Math.max(15, Math.round(14 + input.snowDepthCm * 1.5)))
  return { runway: input.runway, runwayClosed: input.snowDepthCm >= 1, closureMin }
}

/** #164 Global Reporting Format Runway Condition Codes (RWYCC 6 down to 0). */
export function computeRunwayConditionCode(input: { surface: 'DRY' | 'DAMP' | 'WET' | 'CONTAMINATED'; icePresent: boolean }) {
  if (input.icePresent) return { rwycc: 1, brakingAction: 'POOR' as const }
  if (input.surface === 'DRY') return { rwycc: 6, brakingAction: 'GOOD' as const }
  if (input.surface === 'DAMP') return { rwycc: 5, brakingAction: 'GOOD' as const }
  if (input.surface === 'WET') return { rwycc: 5, brakingAction: 'GOOD_TO_MEDIUM' as const }
  return { rwycc: 3, brakingAction: 'MEDIUM' as const }
}

/** #165 Low-Visibility Procedures (LVP) below 550m RVR or 200 ft ceiling. */
export function evaluateLowVisibilityProcedures(input: { rvrM: number; ceilingFt: number }) {
  const lvpActive = input.rvrM < 550 || input.ceilingFt < 200
  return { lvpActive, capacityMultiplier: lvpActive ? 0.5 : 1.0, oneAircraftPerBlock: lvpActive }
}

/** #166 Lightning Red Alert ramp closure within 3-5 miles. */
export function evaluateLightningRampAlert(input: { lightningDistanceMiles: number }) {
  const redAlertActive = input.lightningDistanceMiles <= 5
  return { redAlertActive, outdoorRampHalted: redAlertActive }
}

/** #167 LLWAS wind shear / microburst alert mandating go-around. */
export function evaluateLlwasMicroburstAlert(input: { headwindLossKt: number; runway: string }) {
  const alertActive = input.headwindLossKt >= 15
  return { runway: input.runway, alertActive, goAroundMandatory: input.headwindLossKt >= 20 }
}

/** #168 Thunderstorm cell departure stop or heading deviation. */
export function evaluateThunderstormCellDeviation(input: { cellDistanceNm: number; coversDepartureCorridor: boolean }) {
  if (input.coversDepartureCorridor && input.cellDistanceNm <= 5) {
    return { departuresStopped: true, deviationHeadingDeg: 0 }
  }
  return { departuresStopped: false, deviationHeadingDeg: input.cellDistanceNm <= 10 ? 30 : 0 }
}

/** #169 Crosswind/tailwind runway configuration flip (Heathrow Westerlies <-> Easterlies). */
export function planRunwayConfigurationFlip(input: { airport: 'EGLL'; tailwindKt: number; currentPlan: string }) {
  const flipRequired = input.tailwindKt > 10
  const targetPlan = input.currentPlan === 'WEST_27' ? 'EAST_09' : 'WEST_27'
  return { flipRequired, targetPlan, clearArrivalStreamFirst: flipRequired }
}

/** #170 Density altitude & extreme heat (45C+) payload offload penalty. */
export function computeDensityAltitudePenalty(input: { tempC: number; elevationFt: number; runwayLengthM: number }) {
  const isaTempC = 15 - (input.elevationFt / 1000) * 2
  const densityAltFt = Math.round(input.elevationFt + 120 * (input.tempC - isaTempC))
  const weightRestricted = input.tempC >= 40 || densityAltFt >= 4500
  const payloadOffloadKg = weightRestricted ? Math.round((densityAltFt - 3000) * 1.2) : 0
  return { densityAltFt, weightRestricted, payloadOffloadKg: Math.max(0, payloadOffloadKg) }
}

/** #171 Glycol runoff drainage tank containment monitoring. */
export function checkGlycolRunoffContainment(input: { drainageTankPct: number }) {
  return { containmentAlert: input.drainageTankPct >= 90 }
}

/** #172 Noise Monitoring Terminals (NMT) decibel fines. */
export function evaluateNoiseMonitoringFine(input: { measuredDb: number; limitDb: number; nightFullReverseUsed: boolean }) {
  const excessDb = Math.max(0, input.measuredDb - input.limitDb)
  const fined = excessDb > 0 || input.nightFullReverseUsed
  return { fined, fineUsd: fined ? Math.round(excessDb * 500 + (input.nightFullReverseUsed ? 1500 : 0)) : 0 }
}

/** #173 Single-engine taxi fuel savings, slower accel & asymmetric jet blast. */
export function evaluateSingleEngineTaxi(input: { singleEngine: boolean; taxiMin: number }) {
  return {
    fuelSavedKg: input.singleEngine ? Math.round(input.taxiMin * 6.5) : 0,
    asymmetricBlast: input.singleEngine,
    accelFactor: input.singleEngine ? 0.72 : 1.0
  }
}

/** #174 APU usage curfews at GPU/PCA-equipped gates. */
export function checkApuCurfewCompliance(input: { gateHasGpuPca: boolean; apuRunning: boolean; apuMinutes: number }) {
  const breach = input.gateHasGpuPca && input.apuRunning && input.apuMinutes > 5
  return { compliant: !breach }
}

/** #175 Volcanic ash clouds & dust storms regional airspace grounding. */
export function evaluateVolcanicAshOrDustStorm(input: { ashPresent: boolean; dustStormVisibilityM: number }) {
  const airspaceClosed = input.ashPresent || input.dustStormVisibilityM < 300
  return { airspaceClosed, engineDamageRisk: input.ashPresent }
}

/** #176 Hailstorm exposed apron mandatory damage inspections. */
export function mandateHailDamageInspections(input: { hailOccurred: boolean; exposedAircraftIds: string[] }) {
  return {
    groundedIds: input.hailOccurred ? [...input.exposedAircraftIds] : [],
    radomeInspectionRequired: input.hailOccurred
  }
}

/** #177 KSFO coastal marine layer fog burn-off forecasting (60 -> 30/hr). */
export function forecastMarineLayerBurnOff(input: { localHour: number; marineLayerActive: boolean }) {
  const blocked = input.marineLayerActive && input.localHour < 11
  return { arrivalRatePerHour: blocked ? 30 : 60, visualParallelsAvailable: !blocked }
}

/** #178 RVR transmissometer failure degrading CAT III landing minimums. */
export function evaluateRvrSensorFailure(input: { touchdownRvrOk: boolean; midpointRvrOk: boolean; fogActive: boolean }) {
  const catIIIAvailable = input.touchdownRvrOk && input.midpointRvrOk
  return { catIIIAvailable, diversionsRisk: !catIIIAvailable && input.fogActive }
}

/** #179 Cold-soaked fuel wing frost detection on clear mornings. */
export function checkColdSoakedFuelWingFrost(input: { fuelTempC: number; ambientTempC: number; dewPointSpreadC: number }) {
  const frost = input.fuelTempC <= 0 && input.ambientTempC > 0 && input.dewPointSpreadC <= 3
  return { wingFrostDetected: frost, deicingRequired: frost }
}

/** #180 Extreme sub-zero equipment failures. */
export function evaluateExtremeColdEquipmentFailures(input: { tempC: number }) {
  return {
    waterHosesFrozen: input.tempC <= -10,
    dieselGellingRisk: input.tempC <= -15,
    pbbCanopyJamRisk: input.tempC <= -18
  }
}
