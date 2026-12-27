import { describe, it, expect } from 'vitest'
import {
  planDeicingOperation,
  checkHoldoverTime,
  scheduleSnowRemovalConvoy,
  computeRunwayConditionCode,
  evaluateLowVisibilityProcedures,
  evaluateLightningRampAlert,
  evaluateLlwasMicroburstAlert,
  evaluateThunderstormCellDeviation,
  planRunwayConfigurationFlip,
  computeDensityAltitudePenalty,
  checkGlycolRunoffContainment,
  evaluateNoiseMonitoringFine,
  evaluateSingleEngineTaxi,
  checkApuCurfewCompliance,
  evaluateVolcanicAshOrDustStorm,
  mandateHailDamageInspections,
  forecastMarineLayerBurnOff,
  evaluateRvrSensorFailure,
  checkColdSoakedFuelWingFrost,
  evaluateExtremeColdEquipmentFailures
} from '../../src/model/realism/weather-winter-env'

describe('Realism Domain 9: Weather, Winter Operations & Environmental Controls (Points 161-180)', () => {
  it('#161 routes departures to de-icing pads with Type I (orange) and Type IV (green) glycol fluids', () => {
    const res = planDeicingOperation({ tempC: -3, snowIntensity: 'MODERATE', widebody: true })
    expect(res.deicingRequired).toBe(true)
    expect(res.fluids).toEqual(['TYPE_I', 'TYPE_IV'])
    expect(res.sprayDurationMin).toBeGreaterThan(5)
  })

  it('#162 expires Holdover Times (HOT) on taxiway delays forcing return to de-icing pad', () => {
    const ok = checkHoldoverTime({ elapsedSinceSprayMin: 18, maxHotMin: 30 })
    const expired = checkHoldoverTime({ elapsedSinceSprayMin: 35, maxHotMin: 30 })
    expect(ok.expired).toBe(false)
    expect(expired.expired).toBe(true)
    expect(expired.mustReturnForRespray).toBe(true)
  })

  it('#163 schedules snow removal convoy echelons closing runway for 15-25 minutes', () => {
    const res = scheduleSnowRemovalConvoy({ runway: '26L', snowDepthCm: 4 })
    expect(res.runwayClosed).toBe(true)
    expect(res.closureMin).toBeGreaterThanOrEqual(15)
    expect(res.closureMin).toBeLessThanOrEqual(25)
  })

  it('#164 computes Global Reporting Format Runway Condition Codes (RWYCC 6 down to 0)', () => {
    expect(computeRunwayConditionCode({ surface: 'DRY', icePresent: false }).rwycc).toBe(6)
    expect(computeRunwayConditionCode({ surface: 'WET', icePresent: false }).rwycc).toBe(5)
    expect(computeRunwayConditionCode({ surface: 'CONTAMINATED', icePresent: true }).rwycc).toBeLessThanOrEqual(2)
  })

  it('#165 activates Low-Visibility Procedures (LVP) below 550m RVR halving capacity & enforcing 1-per-block', () => {
    const res = evaluateLowVisibilityProcedures({ rvrM: 350, ceilingFt: 150 })
    expect(res.lvpActive).toBe(true)
    expect(res.capacityMultiplier).toBeCloseTo(0.5)
    expect(res.oneAircraftPerBlock).toBe(true)
  })

  it('#166 triggers Red Alert lightning ramp freeze within 3-5 miles halting all outdoor ramp work', () => {
    const alert = evaluateLightningRampAlert({ lightningDistanceMiles: 3.5 })
    expect(alert.redAlertActive).toBe(true)
    expect(alert.outdoorRampHalted).toBe(true)
    const clear = evaluateLightningRampAlert({ lightningDistanceMiles: 12 })
    expect(clear.redAlertActive).toBe(false)
  })

  it('#167 triggers LLWAS wind shear/microburst alert mandating go-around', () => {
    const res = evaluateLlwasMicroburstAlert({ headwindLossKt: 24, runway: '28L' })
    expect(res.alertActive).toBe(true)
    expect(res.goAroundMandatory).toBe(true)
  })

  it('#168 stops departures or issues drastic heading deviations for convective cells off departure end', () => {
    const stop = evaluateThunderstormCellDeviation({ cellDistanceNm: 2, coversDepartureCorridor: true })
    expect(stop.departuresStopped).toBe(true)
    const dev = evaluateThunderstormCellDeviation({ cellDistanceNm: 6, coversDepartureCorridor: false })
    expect(dev.deviationHeadingDeg).not.toBe(0)
  })

  it('#169 plans crosswind/tailwind runway configuration swap clearing arrival stream & reversing flow', () => {
    const res = planRunwayConfigurationFlip({ airport: 'ALDER', tailwindKt: 14, currentPlan: 'WEST_27' })
    expect(res.flipRequired).toBe(true)
    expect(res.targetPlan).toBe('EAST_09')
    expect(res.clearArrivalStreamFirst).toBe(true)
  })

  it('#170 enforces density altitude payload offload weight restrictions in extreme 45C+ heat', () => {
    const res = computeDensityAltitudePenalty({ tempC: 46, elevationFt: 1100, runwayLengthM: 2800 })
    expect(res.weightRestricted).toBe(true)
    expect(res.payloadOffloadKg).toBeGreaterThan(0)
  })

  it('#171 monitors glycol runoff drainage containment at de-icing pads', () => {
    expect(checkGlycolRunoffContainment({ drainageTankPct: 96 }).containmentAlert).toBe(true)
    expect(checkGlycolRunoffContainment({ drainageTankPct: 45 }).containmentAlert).toBe(false)
  })

  it('#172 fines airlines via Noise Monitoring Terminals (NMT) for track deviation or night full reverse', () => {
    const fine = evaluateNoiseMonitoringFine({ measuredDb: 96, limitDb: 88, nightFullReverseUsed: true })
    expect(fine.fined).toBe(true)
    expect(fine.fineUsd).toBeGreaterThan(0)
  })

  it('#173 models single-engine taxi fuel savings, slower acceleration, and asymmetric jet blast', () => {
    const res = evaluateSingleEngineTaxi({ singleEngine: true, taxiMin: 12 })
    expect(res.fuelSavedKg).toBeGreaterThan(0)
    expect(res.asymmetricBlast).toBe(true)
    expect(res.accelFactor).toBeLessThan(1)
  })

  it('#174 enforces APU usage curfews at gates equipped with GPU/PCA', () => {
    expect(checkApuCurfewCompliance({ gateHasGpuPca: true, apuRunning: true, apuMinutes: 12 }).compliant).toBe(false)
    expect(checkApuCurfewCompliance({ gateHasGpuPca: true, apuRunning: false, apuMinutes: 0 }).compliant).toBe(true)
  })

  it('#175 grounds regional airspace on volcanic ash cloud or zero-visibility dust storm', () => {
    const res = evaluateVolcanicAshOrDustStorm({ ashPresent: true, dustStormVisibilityM: 200 })
    expect(res.airspaceClosed).toBe(true)
    expect(res.engineDamageRisk).toBe(true)
  })

  it('#176 grounds and inspects all exposed apron aircraft following a hailstorm', () => {
    const res = mandateHailDamageInspections({ hailOccurred: true, exposedAircraftIds: ['A1', 'A2', 'A3'] })
    expect(res.groundedIds).toEqual(['A1', 'A2', 'A3'])
    expect(res.radomeInspectionRequired).toBe(true)
  })

  it('#177 forecasts coastal marine layer fog burn-off cutting KSFO parallel arrival rate 60 -> 30/hr', () => {
    const fog = forecastMarineLayerBurnOff({ localHour: 8, marineLayerActive: true })
    const clear = forecastMarineLayerBurnOff({ localHour: 12, marineLayerActive: false })
    expect(fog.arrivalRatePerHour).toBe(30)
    expect(clear.arrivalRatePerHour).toBe(60)
  })

  it('#178 degrades CAT III landing minimums when Touchdown or Midpoint RVR sensor fails', () => {
    const res = evaluateRvrSensorFailure({ touchdownRvrOk: false, midpointRvrOk: true, fogActive: true })
    expect(res.catIIIAvailable).toBe(false)
    expect(res.diversionsRisk).toBe(true)
  })

  it('#179 detects cold-soaked fuel wing frost requiring unexpected de-icing on clear mornings', () => {
    const res = checkColdSoakedFuelWingFrost({ fuelTempC: -8, ambientTempC: 6, dewPointSpreadC: 1.5 })
    expect(res.wingFrostDetected).toBe(true)
    expect(res.deicingRequired).toBe(true)
  })

  it('#180 models extreme sub-zero equipment failures (frozen water hoses, gelled diesel, jammed canopies)', () => {
    const res = evaluateExtremeColdEquipmentFailures({ tempC: -22 })
    expect(res.waterHosesFrozen).toBe(true)
    expect(res.dieselGellingRisk).toBe(true)
    expect(res.pbbCanopyJamRisk).toBe(true)
  })
})
