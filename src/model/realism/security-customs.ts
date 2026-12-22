import { deterministicUnit } from './deterministic'

/** #101 TSA / DfT security checkpoint queue bottlenecks. */
export function simulateSecurityCheckpoint(input: { paxPerMin: number; openLanes: number; ctScannersBroken: number }) {
  const effectiveLanes = Math.max(1, input.openLanes - input.ctScannersBroken)
  const capPerMin = effectiveLanes * 6
  const ratio = input.paxPerMin / capPerMin
  const queueDelayMin = ratio > 1 ? Math.ceil((ratio - 1) * 20) : 4
  return { queueDelayMin, departureDelayRisk: queueDelayMin > 15 }
}

/** #102 Airside vehicle & staff screening post. */
export function screenAirsideVehicleEntry(input: {
  vehicleType: string
  undercarriageClear: boolean
  manifestMatches: boolean
}) {
  return {
    entryGranted: input.undercarriageClear && input.manifestMatches,
    screeningMin: 4
  }
}

/** #103 Sterile area security breach ("dump"). */
export function triggerSterileAreaBreachDump(input: { concourse: string; paxInside: number }) {
  return {
    concourse: input.concourse,
    concourseEvacuated: true,
    operationsHaltedMin: Math.max(60, Math.ceil(input.paxInside / 18))
  }
}

/** #104 Unattended baggage EOD bomb squad cordon. */
export function handleUnattendedBaggageAlert(input: { zone: string; radiusM: number }) {
  return { zone: input.zone, eodDispatched: true, zoneClosed: true, cordonRadiusM: input.radiusM }
}

/** #105 Perimeter fence intrusion detection. */
export function handlePerimeterFenceIntrusion(input: { sector: string; nearbyRunway: string }) {
  return { sector: input.sector, nearbyRunway: input.nearbyRunway, runwayHalted: true, patrolDispatched: true }
}

/** #106 Counter-UAS unauthorized drone sightings. */
export function handleCounterUasDroneSighting(input: { distanceNmFromThreshold: number; activeRunway: string }) {
  const threat = input.distanceNmFromThreshold <= 3
  return { runwayClosed: threat, arrivalsHolding: threat, activeRunway: input.activeRunway }
}

/** #107 Customs & Immigration (CBP / Border Force) hall metering. */
export function evaluateCustomsHallMetering(input: { hallOccupancyPct: number; arrivingIntlFlights: number }) {
  const meteringActive = input.hallOccupancyPct >= 95
  return { meteringActive, deboardingPermitted: !meteringActive, heldFlights: meteringActive ? input.arrivingIntlFlights : 0 }
}

/** #108 US CBP Pre-Clearance domestic arrival routing. */
export function resolvePreClearanceArrival(input: { originPreCleared: boolean }) {
  return { gateType: input.originPreCleared ? ('DOMESTIC' as const) : ('INTERNATIONAL_STERILE' as const) }
}

/** #109 High-risk or overnight aircraft security sweeps. */
export function scheduleAircraftSecuritySweep(input: { highRiskRoute: boolean; overnightParked: boolean }) {
  const sweepRequired = input.highRiskRoute || input.overnightParked
  return { sweepRequired, boardingBlockedUntilClear: sweepRequired, sweepMin: sweepRequired ? 25 : 0 }
}

/** #110 Deportees & escorted prisoner discrete ramp-stair boarding. */
export function planEscortedDetaineeBoarding(input: { escortOfficers: number }) {
  return { boardBeforeGeneralPax: true, useDiscreteRampStairs: true, escortOfficers: input.escortOfficers }
}

/** #111 Airside Driving Permits (ADP) enforcement & revocation. */
export function enforceAirsideDrivingPermit(input: { priorViolations: number; crossedActiveTaxiwayLine: boolean }) {
  const total = input.priorViolations + (input.crossedActiveTaxiwayLine ? 1 : 0)
  return { citationIssued: input.crossedActiveTaxiwayLine, permitRevoked: total >= 3 }
}

/** #112 Temporary Flight Restriction (TFR) / Presidential movement freeze. */
export function activatePresidentialTfr(input: { durationMin: number }) {
  return { arrivalsFrozen: true, departuresFrozen: true, rampFrozen: true, durationMin: input.durationMin }
}

/** #113 Approach laser strike ATC warning & law enforcement alert. */
export function reportLaserStrikeOnApproach(input: { runway: string; altitudeFt: number; color: string }) {
  return {
    runway: input.runway,
    altitudeFt: input.altitudeFt,
    color: input.color,
    atisWarningBroadcast: true,
    lawEnforcementNotified: true
  }
}

/** #114 Cyberattack & IT outages (FIDS, kiosks, BHS). */
export function handleCyberattackItOutage(input: { fidsDown: boolean; kiosksDown: boolean; bhsDown: boolean }) {
  const outages = Number(input.fidsDown) + Number(input.kiosksDown) + Number(input.bhsDown)
  return {
    manualBackupProcedures: outages > 0,
    throughputMultiplier: Math.max(0.25, Math.round((1 - outages * 0.22) * 100) / 100)
  }
}

/** #115 Bomb threat isolation parking stand routing. */
export function routeBombThreatToIsolationStand(input: { callsign: string; isolationStandId: string }) {
  return {
    callsign: input.callsign,
    assignedStand: input.isolationStandId,
    distanceFromTerminalSafe: true,
    evacuationPrepared: true
  }
}

/** #116 SIDS badge access & tailgating alarm. */
export function evaluateSidsBadgeAccess(input: { badgeValid: boolean; tailgatingDetected: boolean }) {
  const alarmTriggered = !input.badgeValid || input.tailgatingDetected
  return { alarmTriggered, doorLocked: alarmTriggered }
}

/** #117 Crew KCM screening lanes & deterministic random secondary screening. */
export function processCrewSecurityScreening(input: { seed: string; randomSecondary?: boolean }) {
  const secondary = input.randomSecondary ?? deterministicUnit(`kcm:${input.seed}`) < 0.15
  return { secondaryScreening: secondary, crewDelayMin: secondary ? 12 : 2 }
}

/** #118 Bonded stores & duty-free tamper seal verification. */
export function verifyBondedStoresSeals(input: { international: boolean; tamperSealIntact: boolean }) {
  return { loadingAllowed: !input.international || input.tamperSealIntact }
}

/** #119 Inadmissible passenger airline return escort handover. */
export function handleInadmissiblePassengerReturn(input: { airlineCode: string; escortReady: boolean }) {
  return { airlineCode: input.airlineCode, airlineLiableForReturn: true, gateHandoverComplete: input.escortReady }
}

/** #120 Emergency evacuation muster points clear of ARFF routes. */
export function validateEmergencyMusterPoint(input: { blocksArffRoute: boolean }) {
  return { valid: !input.blocksArffRoute }
}
