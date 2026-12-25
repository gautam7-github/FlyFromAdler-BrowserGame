import { describe, it, expect } from 'vitest'
import {
  createTurnaroundEngine,
  evaluatePbbOperation,
  checkGseApproachSafety,
  evaluatePowerAirPolicy,
  planAsuCrossBleedStart,
  checkServiceSideCongestion,
  validateWaterLavatorySanitation,
  computeCleaningDurationSec,
  createGseFleetPool,
  signOffRampTurnaround,
  completePushbackPinWalkout,
  evaluateGseStagingClutter,
  requiresWingwalkers,
  planApronTow,
  computeShiftHandoverMultiplier,
  validateFuelingWithPaxBoarding,
  reportRampRashCollision,
  selectBaggageLoaderType,
  checkAirsideVehicleSpeed,
  performPreArrivalFodSweep
} from '../../src/model/realism/ground-handling'

describe('Realism Domain 3: Ground Handling & Turnaround Operations (Points 41-60)', () => {
  it('#41 models turnaround critical path DAG from chocks-on through boarding to chocks-off', () => {
    const ta = createTurnaroundEngine('ALB41')
    expect(ta.canStart('DEBOARDING')).toBe(false)
    ta.complete('CHOCKS_ON')
    ta.complete('PBB_CONNECT')
    expect(ta.canStart('DEBOARDING')).toBe(true)
    ta.complete('DEBOARDING')
    expect(ta.canStart('CLEANING')).toBe(true)
    expect(ta.canStart('CATERING')).toBe(true)
    expect(ta.canStart('FUELING')).toBe(true)
    expect(ta.canStart('BAGGAGE')).toBe(true)
    expect(ta.canStart('BOARDING')).toBe(false)
    ta.complete('CLEANING')
    ta.complete('CATERING')
    ta.complete('FUELING')
    ta.complete('BAGGAGE')
    expect(ta.canStart('BOARDING')).toBe(true)
    ta.complete('BOARDING')
    ta.complete('CHOCKS_OFF')
    expect(ta.isComplete()).toBe(true)
  })

  it('#42 models Jetbridge (PBB) alignment timing and mechanical malfunction fallback to airstairs', () => {
    const normal = evaluatePbbOperation({ operational: true, dualBridge: true })
    const failed = evaluatePbbOperation({ operational: false, dualBridge: false })
    expect(normal.alignSec).toBeGreaterThan(0)
    expect(failed.fallbackToAirstairsAndBus).toBe(true)
    expect(failed.delaySec).toBeGreaterThan(300)
  })

  it('#43 requires wheel chocks and safety cones before any GSE can approach the aircraft', () => {
    expect(checkGseApproachSafety({ chocksPlaced: false, conesPlaced: false, enginesOff: true }).allowed).toBe(false)
    expect(checkGseApproachSafety({ chocksPlaced: true, conesPlaced: true, enginesOff: true }).allowed).toBe(true)
  })

  it('#44 enforces GPU/PCA external power & air usage under airport APU noise/emissions curfews', () => {
    const fine = evaluatePowerAirPolicy({ gpuAvailable: true, pcaAvailable: true, apuRunning: true, apuCurfewActive: true })
    expect(fine.compliant).toBe(false)
    expect(fine.violation).toBe('APU_CURFEW_BREACH')
  })

  it('#45 requires Air Start Unit (ASU) and cross-bleed start for aircraft with MEL inoperative APU', () => {
    const plan = planAsuCrossBleedStart({ apuInoperative: true, asuAvailable: true })
    expect(plan.requiresAsu).toBe(true)
    expect(plan.crossBleedOnApron).toBe(true)
    expect(plan.extraDelaySec).toBeGreaterThan(0)
  })

  it('#46 detects right-side service door congestion between catering high-lifts, fuel, and belts', () => {
    const cong = checkServiceSideCongestion({ cateringActive: true, fuelTruckRightSide: true, aftBeltActive: true })
    expect(cong.congested).toBe(true)
    expect(cong.speedFactor).toBeLessThan(1)
  })

  it('#47 enforces potable water and lavatory truck sanitation separation rules', () => {
    const invalid = validateWaterLavatorySanitation({ sameTruckUsed: true, simultaneousAdjacentPorts: true })
    expect(invalid.compliant).toBe(false)
    const valid = validateWaterLavatorySanitation({ sameTruckUsed: false, simultaneousAdjacentPorts: false })
    expect(valid.compliant).toBe(true)
  })

  it('#48 scales cabin cleaning times for international widebodies and biohazard incidents', () => {
    const domestic = computeCleaningDurationSec({ widebody: false, international: false, biohazardIncident: false })
    const biohazard = computeCleaningDurationSec({ widebody: true, international: true, biohazardIncident: true })
    expect(biohazard).toBeGreaterThan(domestic * 2)
  })

  it('#49 models finite GSE fleet pools causing peak arrival bank equipment shortages', () => {
    const pool = createGseFleetPool({ tug: 1, beltLoader: 2, stairs: 1 })
    expect(pool.acquire('tug', 'FL1').granted).toBe(true)
    expect(pool.acquire('tug', 'FL2').granted).toBe(false)
    pool.release('tug', 'FL1')
    expect(pool.acquire('tug', 'FL2').granted).toBe(true)
  })

  it('#50 requires Ramp Agent (TRC) loadsheet sign-off, FOD check, and headset clearance', () => {
    const blocked = signOffRampTurnaround({ loadsheetSigned: false, fodCleared: true, headsetConnected: true })
    expect(blocked.readyForPushback).toBe(false)
    const ready = signOffRampTurnaround({ loadsheetSigned: true, fodCleared: true, headsetConnected: true })
    expect(ready.readyForPushback).toBe(true)
  })

  it('#51 requires headset walk-out and visual bypass pin presentation before taxi clearance', () => {
    const step = completePushbackPinWalkout({ towbarDisconnected: true, bypassPinRemoved: true, pinShownToPilots: false })
    expect(step.taxiReleaseAllowed).toBe(false)
    const done = completePushbackPinWalkout({ towbarDisconnected: true, bypassPinRemoved: true, pinShownToPilots: true })
    expect(done.taxiReleaseAllowed).toBe(true)
  })

  it('#52 detects stray GSE outside painted staging boxes creating wingtip strike risk', () => {
    const risk = evaluateGseStagingClutter({ strayEquipmentCount: 2, withinWingtipEnvelope: true })
    expect(risk.standSafe).toBe(false)
    expect(risk.wingtipStrikeRisk).toBe(true)
  })

  it('#53 mandates two wingwalkers with wands for tight apron pushbacks and tows', () => {
    expect(requiresWingwalkers({ tightApron: true, wingwalkersAssigned: 1 }).allowed).toBe(false)
    expect(requiresWingwalkers({ tightApron: true, wingwalkersAssigned: 2 }).allowed).toBe(true)
  })

  it('#54 schedules long-stay gate-to-remote aircraft tows at 5-10 kt to free contact gates', () => {
    const tow = planApronTow({ stayDurationMin: 240, currentStandRemote: false, distanceM: 1200 })
    expect(tow.shouldTowToRemote).toBe(true)
    expect(tow.towSpeedKt).toBeGreaterThanOrEqual(5)
    expect(tow.towSpeedKt).toBeLessThanOrEqual(10)
  })

  it('#55 applies localized turnaround slowdown during ground crew shift handovers', () => {
    expect(computeShiftHandoverMultiplier(6 * 3600 + 300)).toBeLessThan(1)
    expect(computeShiftHandoverMultiplier(9 * 3600)).toBe(1)
  })

  it('#56 enforces fueling-with-PAX-boarding safety protocols (unfastened belts, cabin crew, clear slides)', () => {
    const unsafe = validateFuelingWithPaxBoarding({
      seatbeltsUnfastenedAnnounced: false,
      cabinCrewAtExits: true,
      escapeSlidePathsClear: true
    })
    expect(unsafe.permitted).toBe(false)
    const safe = validateFuelingWithPaxBoarding({
      seatbeltsUnfastenedAnnounced: true,
      cabinCrewAtExits: true,
      escapeSlidePathsClear: true
    })
    expect(safe.permitted).toBe(true)
  })

  it('#57 grounds aircraft immediately for structural inspection after GSE ramp rash collision', () => {
    const incident = reportRampRashCollision({ callsign: 'CRS57', vehicleId: 'BELT-4', contactArea: 'ENGINE_COWLING' })
    expect(incident.aircraftGrounded).toBe(true)
    expect(incident.structuralInspectionRequired).toBe(true)
  })

  it('#58 matches bulk belt loaders to narrowbodies and K-loaders (ULD) to widebodies', () => {
    expect(selectBaggageLoaderType('B738')).toBe('BELT_LOADER')
    expect(selectBaggageLoaderType('A359')).toBe('K_LOADER')
    expect(selectBaggageLoaderType('B77W')).toBe('K_LOADER')
  })

  it('#59 enforces airside vehicle speed limits (15-20 mph roads, 5 mph near aircraft)', () => {
    expect(checkAirsideVehicleSpeed({ speedMph: 26, zone: 'SERVICE_ROAD' }).citation).toBe(true)
    expect(checkAirsideVehicleSpeed({ speedMph: 9, zone: 'APRON_NEAR_AIRCRAFT' }).citation).toBe(true)
    expect(checkAirsideVehicleSpeed({ speedMph: 4, zone: 'APRON_NEAR_AIRCRAFT' }).citation).toBe(false)
  })

  it('#60 requires pre-arrival FOD sweep clearing debris before stand release', () => {
    const swept = performPreArrivalFodSweep({ standId: 'S10', debrisItemsFound: ['BOLT', 'BAG_TAG'] })
    expect(swept.cleared).toBe(true)
    expect(swept.sweepDelaySec).toBeGreaterThan(0)
  })
})
