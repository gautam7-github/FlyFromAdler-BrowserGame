import { describe, it, expect } from 'vitest'
import {
  selectFuelingEquipment,
  createFuelFarmManager,
  planDefuelingOperation,
  handleApronFuelSpill,
  evaluateMelDeferral,
  handleAogTechnicalDelay,
  dispatchLineMaintenanceVan,
  scheduleEngineRunUpPen,
  performTireAndBrakeInspection,
  completePilotWalkAround,
  serviceNitrogenAndOxygen,
  mandateStrikeInspection,
  evaluateOverweightLandingInspection,
  planOvernightHangarTow,
  trackSparePartsCourier,
  scheduleCompassSwing,
  scheduleExteriorAircraftWash,
  trackSafBlendingBatch,
  handleTaxiwayHydraulicLeak,
  checkLandingGearPinRemoval
} from '../../src/model/realism/maintenance-fueling'

describe('Realism Domain 7: Aircraft Maintenance, Engineering & Fueling (Points 121-140)', () => {
  it('#121 assigns hydrant pit dispenser trucks at contact gates vs 10k-gal tankers at remote stands', () => {
    expect(selectFuelingEquipment({ hasHydrantPit: true }).vehicle).toBe('HYDRANT_DISPENSER')
    expect(selectFuelingEquipment({ hasHydrantPit: false }).vehicle).toBe('FUEL_TANKER_10K')
  })

  it('#122 manages finite Jet-A1 fuel farm storage triggering tankering/rationing on supply disruption', () => {
    const farm = createFuelFarmManager({ capacityLiters: 1_000_000, currentLiters: 150_000 })
    expect(farm.status().rationingActive).toBe(true)
    expect(farm.status().tankeringRequested).toBe(true)
    expect(farm.dispense(50_000).ok).toBe(true)
    expect(farm.status().currentLiters).toBe(100_000)
  })

  it('#123 models slow, hazardous defueling bowser operations for overfueled/swapped aircraft', () => {
    const res = planDefuelingOperation({ litersToRemove: 8000 })
    expect(res.requiresDefuelBowser).toBe(true)
    expect(res.durationMin).toBeGreaterThanOrEqual(20)
    expect(res.fireWatchRequired).toBe(true)
  })

  it('#124 triggers ARFF response, absorbent booms, and stand closure on apron fuel spills', () => {
    const res = handleApronFuelSpill({ standId: 'S14', litersSpilled: 120 })
    expect(res.arffDispatched).toBe(true)
    expect(res.standClosed).toBe(true)
    expect(res.cleanupDurationMin).toBeGreaterThan(0)
  })

  it('#125 processes MEL deferral sign-off and dispatch restrictions for non-critical faults', () => {
    const mel = evaluateMelDeferral({ fault: 'APU_INOP', engineerSignedOff: true })
    expect(mel.dispatchPermitted).toBe(true)
    expect(mel.requiresAsu).toBe(true)
    const unsigned = evaluateMelDeferral({ fault: 'APU_INOP', engineerSignedOff: false })
    expect(unsigned.dispatchPermitted).toBe(false)
  })

  it('#126 flags AOG technical delays blocking prime gates and forcing inbound gate reassignments', () => {
    const res = handleAogTechnicalDelay({ callsign: 'RHD126', standId: 'G12', estimatedFixMin: 180 })
    expect(res.gateBlocked).toBe(true)
    expect(res.inboundReassignmentRequired).toBe(true)
  })

  it('#127 dispatches mobile line maintenance vans for hydraulics, tire swaps, and avionics resets', () => {
    const res = dispatchLineMaintenanceVan({ task: 'TIRE_CHANGE', distanceM: 1500 })
    expect(res.vanDispatched).toBe(true)
    expect(res.etaMin).toBeGreaterThan(0)
    expect(res.repairMin).toBeGreaterThanOrEqual(30)
  })

  it('#128 requires towing to acoustic blast-deflector run-up pens for full-power engine maintenance', () => {
    const res = scheduleEngineRunUpPen({ fullPowerRequired: true, penAvailable: true })
    expect(res.towToRunUpPen).toBe(true)
    expect(res.approved).toBe(true)
  })

  it('#129 grounds aircraft immediately when tire/brake inspection finds FOD tire cut or worn pins', () => {
    const cut = performTireAndBrakeInspection({ fodCutDetected: true, brakeWearPinMm: 5 })
    expect(cut.grounded).toBe(true)
    const ok = performTireAndBrakeInspection({ fodCutDetected: false, brakeWearPinMm: 5 })
    expect(ok.grounded).toBe(false)
  })

  it('#130 requires pilot walk-around pre-flight inspection before flight deck departure readiness', () => {
    expect(completePilotWalkAround({ pitotClear: true, fanBladesOk: true, surfacesOk: true }).passed).toBe(true)
    expect(completePilotWalkAround({ pitotClear: false, fanBladesOk: true, surfacesOk: true }).passed).toBe(false)
  })

  it('#131 schedules nitrogen strut and cockpit oxygen cart servicing during turnarounds', () => {
    const res = serviceNitrogenAndOxygen({ strutPressureLow: true, crewO2Low: true })
    expect(res.cartsDispatched).toEqual(['NITROGEN', 'OXYGEN'])
    expect(res.serviceMin).toBeGreaterThan(0)
  })

  it('#132 mandates engineering inspection before next flight after bird strike or lightning strike', () => {
    const res = mandateStrikeInspection({ birdStrike: true, lightningStrike: false })
    expect(res.groundedUntilInspected).toBe(true)
    expect(res.inspectionMin).toBeGreaterThanOrEqual(45)
  })

  it('#133 mandates structural gear inspection after overweight landing above MLW', () => {
    const res = evaluateOverweightLandingInspection({ landingWeightKg: 74000, maxLandingWeightKg: 66000 })
    expect(res.overweight).toBe(true)
    expect(res.structuralInspectionRequired).toBe(true)
  })

  it('#134 choreographs overnight hangar tow-ins between terminal gates and maintenance hangars', () => {
    const res = planOvernightHangarTow({ aircraftCount: 6, availableTugs: 2 })
    expect(res.waves).toBe(3)
    expect(res.totalDurationMin).toBeGreaterThan(0)
  })

  it('#135 tracks AOG spare parts courier logistics keeping aircraft on remote stands', () => {
    const res = trackSparePartsCourier({ partInLocalStock: false, courierEtaHours: 14 })
    expect(res.moveToRemoteStand).toBe(true)
    expect(res.aogHours).toBe(14)
  })

  it('#136 schedules magnetically neutral compass rose tow for compass swing checks', () => {
    const res = scheduleCompassSwing({ compassRoseClear: true })
    expect(res.scheduled).toBe(true)
    expect(res.requiresTow).toBe(true)
  })

  it('#137 routes exterior aircraft washes to eco wash pads with water reclamation', () => {
    const res = scheduleExteriorAircraftWash({ aircraftCode: 'E' })
    expect(res.washPadRequired).toBe(true)
    expect(res.waterReclamationActive).toBe(true)
  })

  it('#138 tracks Sustainable Aviation Fuel (SAF) blend ratio (max 50%) and certification', () => {
    const valid = trackSafBlendingBatch({ safLiters: 4000, jetA1Liters: 16000, certified: true })
    expect(valid.blendPct).toBeCloseTo(20)
    expect(valid.compliant).toBe(true)
    const invalid = trackSafBlendingBatch({ safLiters: 12000, jetA1Liters: 8000, certified: true })
    expect(invalid.compliant).toBe(false)
  })

  it('#139 closes affected taxiway for sweeper truck scrubbing on hydraulic fluid leaks', () => {
    const res = handleTaxiwayHydraulicLeak({ taxiwayId: 'TWY_A', litersLeaked: 25 })
    expect(res.taxiwayClosed).toBe(true)
    expect(res.sweeperDispatched).toBe(true)
  })

  it('#140 triggers immediate air-turnback if forgotten landing gear lock pins prevent retraction', () => {
    const res = checkLandingGearPinRemoval({ pinsRemovedBeforePushback: false, airborne: true })
    expect(res.gearRetractionFailed).toBe(true)
    expect(res.airTurnbackRequired).toBe(true)
  })
})
