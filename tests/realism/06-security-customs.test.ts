import { describe, it, expect } from 'vitest'
import {
  simulateSecurityCheckpoint,
  screenAirsideVehicleEntry,
  triggerSterileAreaBreachDump,
  handleUnattendedBaggageAlert,
  handlePerimeterFenceIntrusion,
  handleCounterUasDroneSighting,
  evaluateCustomsHallMetering,
  resolvePreClearanceArrival,
  scheduleAircraftSecuritySweep,
  planEscortedDetaineeBoarding,
  enforceAirsideDrivingPermit,
  activatePresidentialTfr,
  reportLaserStrikeOnApproach,
  handleCyberattackItOutage,
  routeBombThreatToIsolationStand,
  evaluateSidsBadgeAccess,
  processCrewSecurityScreening,
  verifyBondedStoresSeals,
  handleInadmissiblePassengerReturn,
  validateEmergencyMusterPoint
} from '../../src/model/realism/security-customs'

describe('Realism Domain 6: Aviation Security, Customs & Border Control (Points 101-120)', () => {
  it('#101 models TSA/DfT security checkpoint bottlenecks delaying flight departures', () => {
    const res = simulateSecurityCheckpoint({ paxPerMin: 40, openLanes: 3, ctScannersBroken: 1 })
    expect(res.queueDelayMin).toBeGreaterThan(15)
    expect(res.departureDelayRisk).toBe(true)
  })

  it('#102 screens airside catering/fuel vehicles at vehicle security gates', () => {
    const ok = screenAirsideVehicleEntry({ vehicleType: 'CATERING', undercarriageClear: true, manifestMatches: true })
    const denied = screenAirsideVehicleEntry({ vehicleType: 'CATERING', undercarriageClear: true, manifestMatches: false })
    expect(ok.entryGranted).toBe(true)
    expect(denied.entryGranted).toBe(false)
  })

  it('#103 evacuates and re-screens entire concourse on sterile area breach ("dump")', () => {
    const res = triggerSterileAreaBreachDump({ concourse: 'T2_B', paxInside: 1400 })
    expect(res.concourseEvacuated).toBe(true)
    expect(res.operationsHaltedMin).toBeGreaterThanOrEqual(60)
  })

  it('#104 triggers EOD bomb squad cordon shutting nearby counters/gates on unattended bag alert', () => {
    const res = handleUnattendedBaggageAlert({ zone: 'CHECKIN_A', radiusM: 50 })
    expect(res.eodDispatched).toBe(true)
    expect(res.zoneClosed).toBe(true)
  })

  it('#105 halts nearby runway/taxiway ops immediately on perimeter fence intrusion', () => {
    const res = handlePerimeterFenceIntrusion({ sector: 'NORTH_PERIMETER', nearbyRunway: '26L' })
    expect(res.runwayHalted).toBe(true)
    expect(res.patrolDispatched).toBe(true)
  })

  it('#106 closes runways and holds arrivals on Counter-UAS drone sightings', () => {
    const res = handleCounterUasDroneSighting({ distanceNmFromThreshold: 1.8, activeRunway: '26L' })
    expect(res.runwayClosed).toBe(true)
    expect(res.arrivalsHolding).toBe(true)
  })

  it('#107 meters international arrivals on tarmac when CBP/Border Force hall is at capacity', () => {
    const res = evaluateCustomsHallMetering({ hallOccupancyPct: 98, arrivingIntlFlights: 4 })
    expect(res.meteringActive).toBe(true)
    expect(res.deboardingPermitted).toBe(false)
  })

  it('#108 routes US CBP pre-cleared international flights directly to domestic gates', () => {
    expect(resolvePreClearanceArrival({ originPreCleared: true }).gateType).toBe('DOMESTIC')
    expect(resolvePreClearanceArrival({ originPreCleared: false }).gateType).toBe('INTERNATIONAL_STERILE')
  })

  it('#109 mandates formal cabin & hold security sweeps for high-risk or overnight aircraft', () => {
    const res = scheduleAircraftSecuritySweep({ highRiskRoute: true, overnightParked: false })
    expect(res.sweepRequired).toBe(true)
    expect(res.boardingBlockedUntilClear).toBe(true)
  })

  it('#110 enforces discrete ramp-stair pre-boarding for deportees and escorted detainees', () => {
    const res = planEscortedDetaineeBoarding({ escortOfficers: 2 })
    expect(res.boardBeforeGeneralPax).toBe(true)
    expect(res.useDiscreteRampStairs).toBe(true)
  })

  it('#111 issues ADP citations and revokes permits on repeat speeding or taxiway line crossings', () => {
    const res = enforceAirsideDrivingPermit({ priorViolations: 2, crossedActiveTaxiwayLine: true })
    expect(res.citationIssued).toBe(true)
    expect(res.permitRevoked).toBe(true)
  })

  it('#112 freezes all arrivals, departures, and ramp movements during VIP/Presidential TFR', () => {
    const res = activatePresidentialTfr({ durationMin: 30 })
    expect(res.arrivalsFrozen).toBe(true)
    expect(res.departuresFrozen).toBe(true)
    expect(res.rampFrozen).toBe(true)
  })

  it('#113 broadcasts ATC warnings and notifies law enforcement on approach laser strikes', () => {
    const res = reportLaserStrikeOnApproach({ runway: '28R', altitudeFt: 1200, color: 'GREEN' })
    expect(res.atisWarningBroadcast).toBe(true)
    expect(res.lawEnforcementNotified).toBe(true)
  })

  it('#114 degrades FIDS, check-in kiosks, and BHS during cyberattack / IT outages', () => {
    const res = handleCyberattackItOutage({ fidsDown: true, kiosksDown: true, bhsDown: true })
    expect(res.manualBackupProcedures).toBe(true)
    expect(res.throughputMultiplier).toBeLessThan(0.5)
  })

  it('#115 routes bomb-threatened aircraft to designated remote isolation parking stand', () => {
    const res = routeBombThreatToIsolationStand({ callsign: 'BAW115', isolationStandId: 'ISO_1' })
    expect(res.assignedStand).toBe('ISO_1')
    expect(res.distanceFromTerminalSafe).toBe(true)
    expect(res.evacuationPrepared).toBe(true)
  })

  it('#116 triggers SIDS security alarm when tailgating occurs at terminal-to-ramp badge doors', () => {
    const res = evaluateSidsBadgeAccess({ badgeValid: true, tailgatingDetected: true })
    expect(res.alarmTriggered).toBe(true)
    expect(res.doorLocked).toBe(true)
  })

  it('#117 processes crew KCM security lanes with deterministic random secondary screening delays', () => {
    const res = processCrewSecurityScreening({ seed: 'CREW117', randomSecondary: true })
    expect(res.secondaryScreening).toBe(true)
    expect(res.crewDelayMin).toBeGreaterThan(0)
  })

  it('#118 rejects international catering/duty-free carts with broken customs tamper seals', () => {
    expect(verifyBondedStoresSeals({ international: true, tamperSealIntact: false }).loadingAllowed).toBe(false)
    expect(verifyBondedStoresSeals({ international: true, tamperSealIntact: true }).loadingAllowed).toBe(true)
  })

  it('#119 manages gate-side escort handover for inadmissible passenger return transport', () => {
    const res = handleInadmissiblePassengerReturn({ airlineCode: 'BAW', escortReady: true })
    expect(res.airlineLiableForReturn).toBe(true)
    expect(res.gateHandoverComplete).toBe(true)
  })

  it('#120 verifies emergency evacuation assembly muster points stay clear of ARFF access routes', () => {
    expect(validateEmergencyMusterPoint({ blocksArffRoute: true }).valid).toBe(false)
    expect(validateEmergencyMusterPoint({ blocksArffRoute: false }).valid).toBe(true)
  })
})
