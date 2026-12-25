import { describe, it, expect } from 'vitest'
import {
  checkPcnAcnCompatibility,
  checkParallelTaxiwayClearance,
  evaluateJetBlastHazard,
  computeOversteeringOffsetM,
  computeRetDecelerationProfile,
  computeHydroplaningSpeedKt,
  updateCarbonBrakeTemperature,
  stepEngineSpoolAndInertia,
  computeTdzDispersionM,
  isIlsCriticalAreaProtected,
  evaluatePushbackTugPhysics,
  checkApronTailSwingClearance,
  createMarsGateController,
  resolveStandGuidance,
  requiresRemoteEngineStart,
  computeSlopeAdjustedDistanceM,
  evaluateEmasArrest,
  updateRunwayRubberFriction,
  evaluateServiceRoadCrossing,
  planStandBoardingMode
} from '../../src/model/realism/surface-physics'

describe('Realism Domain 2: Runway, Taxiway & Apron Physics (Points 21-40)', () => {
  it('#21 enforces Pavement Classification Number (PCN) vs Aircraft Classification Number (ACN)', () => {
    expect(checkPcnAcnCompatibility({ acn: 62, pcn: 70 }).allowed).toBe(true)
    expect(checkPcnAcnCompatibility({ acn: 85, pcn: 70 }).allowed).toBe(false)
    expect(checkPcnAcnCompatibility({ acn: 74, pcn: 70, overloadAllowed: true }).allowed).toBe(true)
  })

  it('#22 checks ICAO Code C/D/E/F wingspan and tail-height clearances on parallel taxiways', () => {
    const blocked = checkParallelTaxiwayClearance({
      centerlineSeparationM: 75,
      spanAM: 79.8,
      spanBM: 68.4,
      tailHeightAM: 24.1,
      maxTailHeightM: 22
    })
    expect(blocked.clear).toBe(false)
    expect(blocked.tailHeightViolation).toBe(true)

    const clear = checkParallelTaxiwayClearance({
      centerlineSeparationM: 98,
      spanAM: 79.8,
      spanBM: 68.4,
      tailHeightAM: 24.1,
      maxTailHeightM: 25
    })
    expect(clear.clear).toBe(true)
  })

  it('#23 models jet blast & breakaway thrust hazard zones behind Heavy/Super aircraft', () => {
    const hazard = evaluateJetBlastHazard({
      wake: 'J',
      thrustMode: 'BREAKAWAY',
      distanceBehindM: 90,
      lateralOffsetM: 8,
      targetKind: 'LIGHT_AIRCRAFT'
    })
    expect(hazard.hazardous).toBe(true)
    expect(hazard.blastVelocityKt).toBeGreaterThan(35)
  })

  it('#24 calculates judgmental oversteering cockpit offset for long-wheelbase turns', () => {
    const b777 = computeOversteeringOffsetM({ wheelbaseM: 31.2, turnRadiusM: 42, turnAngleDeg: 90 })
    const a320 = computeOversteeringOffsetM({ wheelbaseM: 12.6, turnRadiusM: 42, turnAngleDeg: 90 })
    expect(b777.oversteerRequired).toBe(true)
    expect(b777.cockpitLeadM).toBeGreaterThan(a320.cockpitLeadM)
  })

  it('#25 differentiates 30-deg RET (45-50 kt) vs 90-deg standard exit (10-15 kt) deceleration physics', () => {
    const ret = computeRetDecelerationProfile({ exitAngleDeg: 30, entrySpeedKt: 130, surface: 'DRY' })
    const std = computeRetDecelerationProfile({ exitAngleDeg: 90, entrySpeedKt: 130, surface: 'DRY' })
    expect(ret.targetExitSpeedKt).toBeGreaterThanOrEqual(45)
    expect(std.targetExitSpeedKt).toBeLessThanOrEqual(15)
    expect(ret.distanceNeededM).toBeLessThan(std.distanceNeededM)
  })

  it('#26 models runway grooving and dynamic hydroplaning risk on wet runways', () => {
    const smoothWet = computeHydroplaningSpeedKt({ tirePressurePsi: 200, grooved: false, waterDepthMm: 4 })
    const groovedWet = computeHydroplaningSpeedKt({ tirePressurePsi: 200, grooved: true, waterDepthMm: 4 })
    expect(smoothWet.hydroplaningRisk).toBe(true)
    expect(groovedWet.effectiveBrakingMultiplier).toBeGreaterThan(smoothWet.effectiveBrakingMultiplier)
  })

  it('#27 simulates carbon brake heating, hot-brake departure hold (>300C), and cooling fans', () => {
    const heated = updateCarbonBrakeTemperature({
      currentTempC: 120,
      brakingEnergyMj: 42,
      ambientC: 20,
      coolingSec: 0,
      coolingFansOn: false
    })
    expect(heated.tempC).toBeGreaterThan(300)
    expect(heated.dispatchAllowed).toBe(false)

    const cooledWithFans = updateCarbonBrakeTemperature({
      currentTempC: heated.tempC,
      brakingEnergyMj: 0,
      ambientC: 20,
      coolingSec: 900,
      coolingFansOn: true
    })
    expect(cooledWithFans.tempC).toBeLessThan(heated.tempC - 100)
  })

  it('#28 models jet engine spool-up lag (5-8s idle to TOGA) and gross weight acceleration inertia', () => {
    const light = stepEngineSpoolAndInertia({
      currentThrustPct: 20,
      targetThrustPct: 100,
      spoolTimeSec: 6.5,
      dtSec: 2,
      massKg: 65000,
      maxThrustN: 240000
    })
    const heavy = stepEngineSpoolAndInertia({
      currentThrustPct: 20,
      targetThrustPct: 100,
      spoolTimeSec: 6.5,
      dtSec: 2,
      massKg: 350000,
      maxThrustN: 980000
    })
    expect(light.thrustPct).toBeLessThan(60)
    expect(light.accelerationMs2).toBeGreaterThan(heavy.accelerationMs2)
  })

  it('#29 computes deterministic Touchdown Zone (TDZ) dispersion across 1000-2000 ft based on gusts & technique', () => {
    const d1 = computeTdzDispersionM({ seed: 'ALB123', gustKt: 18, approachSpeedExcessKt: 8 })
    const d2 = computeTdzDispersionM({ seed: 'ALB123', gustKt: 18, approachSpeedExcessKt: 8 })
    const calm = computeTdzDispersionM({ seed: 'ALB123', gustKt: 0, approachSpeedExcessKt: 0 })
    expect(d1).toBe(d2)
    expect(d1).toBeGreaterThan(calm)
    expect(d1).toBeGreaterThanOrEqual(300)
    expect(d1).toBeLessThanOrEqual(750)
  })

  it('#30 detects ILS Critical & Sensitive Area violations during CAT II/III approaches', () => {
    const violated = isIlsCriticalAreaProtected({
      catIIOrIII: true,
      aircraftInCriticalZone: true,
      aircraftInSensitiveZone: false
    })
    expect(violated.protected).toBe(false)
    expect(violated.signalDistorted).toBe(true)

    const ok = isIlsCriticalAreaProtected({
      catIIOrIII: true,
      aircraftInCriticalZone: false,
      aircraftInSensitiveZone: false
    })
    expect(ok.protected).toBe(true)
  })

  it('#31 models towbar vs towbarless tug physics, hookup times, and jackknife steering limits', () => {
    const towbar = evaluatePushbackTugPhysics({ kind: 'TOWBAR', steeringAngleDeg: 78 })
    const towbarless = evaluatePushbackTugPhysics({ kind: 'TOWBARLESS', steeringAngleDeg: 78 })
    expect(towbar.jackknifeAlert).toBe(true)
    expect(towbarless.jackknifeAlert).toBe(false)
    expect(towbarless.hookupSec).toBeLessThan(towbar.hookupSec)
  })

  it('#32 detects tail-swing encroachment into adjacent stands and taxilanes during pushback', () => {
    const conflict = checkApronTailSwingClearance({
      fuselageLengthM: 73.9,
      turnAngleDeg: 85,
      adjacentClearanceM: 12
    })
    expect(conflict.clear).toBe(false)
    expect(conflict.tailSweepM).toBeGreaterThan(12)
  })

  it('#33 enforces MARS (Multi-Aircraft Ramp System) mutual exclusion (1 widebody OR 2 narrowbodies)', () => {
    const mars = createMarsGateController('GATE_M1')
    expect(mars.assign('NARROW_1', 'C', 'LEFT').ok).toBe(true)
    expect(mars.assign('WIDE_1', 'E', 'CENTER').ok).toBe(false)
    expect(mars.assign('NARROW_2', 'C', 'RIGHT').ok).toBe(true)
    mars.release('NARROW_1')
    mars.release('NARROW_2')
    expect(mars.assign('WIDE_1', 'E', 'CENTER').ok).toBe(true)
  })

  it('#34 falls back from VDGS failure to human marshaller with realistic docking speed penalty', () => {
    const vdgs = resolveStandGuidance({ vdgsOperational: true, marshallerAvailable: true })
    const fallback = resolveStandGuidance({ vdgsOperational: false, marshallerAvailable: true })
    const blocked = resolveStandGuidance({ vdgsOperational: false, marshallerAvailable: false })
    expect(vdgs.mode).toBe('VDGS')
    expect(fallback.mode).toBe('MARSHALLER')
    expect(fallback.extraDockingSec).toBeGreaterThan(0)
    expect(blocked.canDock).toBe(false)
  })

  it('#35 enforces remote engine start-up zones where gate blast walls/glass forbid engine start', () => {
    expect(requiresRemoteEngineStart({ standHasGlassRestriction: true, aircraftCode: 'E' }).remoteStartRequired).toBe(true)
    expect(requiresRemoteEngineStart({ standHasGlassRestriction: false, aircraftCode: 'C' }).remoteStartRequired).toBe(false)
  })

  it('#36 adjusts takeoff roll and landing rollout distances for runway slope/gradient', () => {
    const uphillTakeoff = computeSlopeAdjustedDistanceM({ baseDistanceM: 2200, slopePct: 1.5, phase: 'TAKEOFF' })
    const downhillTakeoff = computeSlopeAdjustedDistanceM({ baseDistanceM: 2200, slopePct: -1.5, phase: 'TAKEOFF' })
    const downhillLanding = computeSlopeAdjustedDistanceM({ baseDistanceM: 1800, slopePct: -1.5, phase: 'LANDING' })
    expect(uphillTakeoff).toBeGreaterThan(2200)
    expect(downhillTakeoff).toBeLessThan(2200)
    expect(downhillLanding).toBeGreaterThan(1800)
  })

  it('#37 models EMAS crushable concrete arrestor beds trapping overruns and closing the runway', () => {
    const res = evaluateEmasArrest({ overrunSpeedKt: 55, emasLengthM: 120, aircraftMassKg: 75000 })
    expect(res.arrested).toBe(true)
    expect(res.runwayClosedForRecovery).toBe(true)
    expect(res.blocksCrushed).toBeGreaterThan(0)
  })

  it('#38 tracks TDZ rubber deposit buildup degrading friction until nightly rubber removal', () => {
    const degraded = updateRunwayRubberFriction({ landingsSinceCleaning: 2500, baseFriction: 0.82 })
    expect(degraded.friction).toBeLessThan(0.65)
    expect(degraded.maintenanceRequired).toBe(true)
    const cleaned = updateRunwayRubberFriction({ landingsSinceCleaning: 0, baseFriction: 0.82 })
    expect(cleaned.friction).toBeCloseTo(0.82)
  })

  it('#39 enforces perimeter service road vehicle yield rules at active taxiway crossings', () => {
    const hold = evaluateServiceRoadCrossing({ aircraftDistanceM: 140, aircraftSpeedKt: 15, vehicleEmergency: false })
    expect(hold.vehicleMustYield).toBe(true)
    const go = evaluateServiceRoadCrossing({ aircraftDistanceM: 400, aircraftSpeedKt: 10, vehicleEmergency: false })
    expect(go.vehicleMustYield).toBe(false)
  })

  it('#40 differentiates contact jetbridge gates vs remote hardstands requiring stairs and apron buses', () => {
    const contact = planStandBoardingMode({ remoteStand: false, passengers: 180 })
    const remote = planStandBoardingMode({ remoteStand: true, passengers: 180 })
    expect(contact.usesJetbridge).toBe(true)
    expect(contact.busTrips).toBe(0)
    expect(remote.usesJetbridge).toBe(false)
    expect(remote.requiresAirstairs).toBe(true)
    expect(remote.busTrips).toBeGreaterThanOrEqual(3)
  })
})
