/** #141 ARFF ICAO Category 1-10 3-minute response & widebody ban on downgrade. */
export function evaluateArffCategoryAndResponse(input: {
  operationalTenders: number
  farthestRunwayMidpointM: number
  tenderSpeedMs: number
}) {
  const responseSec = Math.ceil(input.farthestRunwayMidpointM / Math.max(1, input.tenderSpeedMs) + 30)
  const icaoCategory = input.operationalTenders >= 4 ? 10 : input.operationalTenders === 3 ? 9 : input.operationalTenders === 2 ? 7 : 5
  const within3MinStandard = responseSec <= 180
  return {
    icaoCategory,
    responseSec,
    within3MinStandard,
    widebodiesAllowed: icaoCategory >= 8 && within3MinStandard
  }
}

/** #142 Pre-staged ARFF standby along parallel taxiways for Pan-Pan/Mayday. */
export function stageArffForEmergency(input: { declaration: 'PAN_PAN' | 'MAYDAY'; runway: string; wake: 'J' | 'H' | 'M' | 'L' }) {
  const tendersStaged = input.declaration === 'MAYDAY' ? (input.wake === 'J' || input.wake === 'H' ? 4 : 3) : 2
  return { tendersStaged, stagedParallelToRunway: input.runway }
}

/** #143 RTO hot brakes & wheel well fire thermal imaging inspection. */
export function inspectRtoHotBrakes(input: { rtoSpeedKt: number; brakeTempC: number }) {
  return {
    thermalCameraUsed: true,
    approachAngle: 'FORE_AFT_SAFE_ZONE' as const,
    wheelWellFireRisk: input.brakeTempC >= 500 || input.rtoSpeedKt >= 120
  }
}

/** #144 ARFF foam/water replenishment & municipal mutual aid. */
export function manageArffFoamWaterSupply(input: { waterRemainingLiters: number; fireSeverity: 'MINOR' | 'MAJOR' }) {
  return {
    hydrantRefillRequired: input.waterRemainingLiters < 3000,
    municipalMutualAidRequested: input.fireSeverity === 'MAJOR'
  }
}

/** #145 Disabled Aircraft Recovery (DAR) airbags, cranes & runway closure. */
export function initiateDisabledAircraftRecovery(input: { runway: string; gearCollapsed: boolean; widebody: boolean }) {
  return {
    runway: input.runway,
    runwayClosed: true,
    airbagsAndCranesRequired: input.gearCollapsed,
    estimatedClosureHours: input.widebody ? 8 : 4
  }
}

/** #146 Ops 1 high-speed runway surface FOD/pavement inspection. */
export function scheduleOpsRunwayInspection(input: { hoursSinceLast: number; recentBirdStrike: boolean }) {
  return {
    unit: 'OPS 1' as const,
    inspectionRequired: input.hoursSinceLast >= 4 || input.recentBirdStrike
  }
}

/** #147 Wildlife hazard dispersal (pyrotechnics, dogs, falconry). */
export function dispatchWildlifeDispersal(input: { species: string; nearRunway: string }) {
  return {
    officerDispatched: true,
    nearRunway: input.nearRunway,
    methods: ['PYROTECHNICS', 'SIREN', 'BORDER_COLLIE'] as const
  }
}

/** #148 Bird strike remains identification & habitat review. */
export function logBirdStrikeRemains(input: { runway: string; sampleCollected: boolean; suspectedSpecies: string }) {
  return {
    runway: input.runway,
    suspectedSpecies: input.suspectedSpecies,
    submittedToAuthority: input.sampleCollected,
    habitatReviewFlagged: true
  }
}

/** #149 AMASS / RIMCAS automated runway incursion alarms. */
export function evaluateRunwayIncursionAlarm(input: {
  targetADistanceM: number
  targetBDistanceM: number
  closingSpeedKt: number
  sameRunway: boolean
}) {
  const gap = Math.abs(input.targetADistanceM - input.targetBDistanceM)
  const alarmActive = input.sameRunway && gap < 600 && input.closingSpeedKt > 30
  return { alarmActive, level: alarmActive ? ('CRITICAL_RED' as const) : ('NONE' as const) }
}

/** #150 HAZMAT chemical containment team deployment. */
export function deployHazmatContainment(input: { substance: string; volumeLiters: number }) {
  return { substance: input.substance, hazmatTeamDeployed: true, perimeterIsolated: input.volumeLiters > 0 }
}

/** #151 Perimeter crash gate access for municipal EMS under Ops escort. */
export function openCrashGateForMunicipalEms(input: { crashGateId: string; massCasualty: boolean }) {
  return { crashGateId: input.crashGateId, gateOpened: true, opsEscortAssigned: true, mutualAidScale: input.massCasualty ? 'HIGH' : 'STANDARD' }
}

/** #152 Emergency rapid-cure concrete patch for pavement spalling/pothole. */
export function dispatchEmergencyPavementPatch(input: { runway: string; spallDiameterCm: number }) {
  const severe = input.spallDiameterCm >= 20
  return { runway: input.runway, runwayClosed: severe, rapidCurePatchMin: severe ? 60 : 20 }
}

/** #153 Tarsier / FODetect automated edge radar debris detection. */
export function processFodRadarDetection(input: { objectSizeCm: number; runway: string; offsetM: number }) {
  const detected = input.objectSizeCm >= 2
  return { fodAlertTriggered: detected, opsRetrievalDispatched: detected, runway: input.runway, offsetM: input.offsetM }
}

/** #154 Emergency evacuation slide deployment grounding & apron scatter freeze. */
export function handleEmergencySlideDeployment(input: { callsign: string; location: string }) {
  return { callsign: input.callsign, location: input.location, aircraftGrounded: true, apronFrozenForPaxScatter: true }
}

/** #155 3-hour domestic / 4-hour international Tarmac Delay Rule. */
export function evaluateTarmacDelayRule(input: { tarmacMinutes: number; international: boolean }) {
  const limitMin = input.international ? 240 : 180
  return { limitMin, mustReturnToGate: input.tarmacMinutes >= limitMin }
}

/** #156 Airfield lighting vault 1-second diesel failover for CAT II/III. */
export function testLightingVaultFailover(input: { failoverMs: number; catIIOrIII: boolean }) {
  return { catIIICompliant: !input.catIIOrIII || input.failoverMs <= 1000 }
}

/** #157 NOTAM issuance & active query registry. */
export function createNotamRegistry() {
  let seq = 1
  const items: { id: string; target: string; kind: string; text: string; activeUntil: number }[] = []
  return {
    issue(input: { target: string; kind: string; text: string; activeUntil: number }) {
      const rec = { id: `NOTAM-${String(seq++).padStart(4, '0')}`, ...input }
      items.push(rec)
      return rec
    },
    getActive(nowSec: number) {
      return items.filter(i => nowSec <= i.activeUntil)
    }
  }
}

/** #158 Construction & Work-In-Progress (WIP) zones & crane height checks. */
export function applyConstructionWipZone(input: { closedEdges: string[]; craneHeightFt: number; approachSurfaceMaxFt: number }) {
  return {
    reroutingRequired: input.closedEdges.length > 0,
    cranePenetratesObstacleSurface: input.craneHeightFt > input.approachSurfaceMaxFt
  }
}

/** #159 Accident investigation site preservation (NTSB / AAIB). */
export function preserveAccidentSiteForInvestigators(input: { runway: string; authority: 'NTSB' | 'AAIB' }) {
  return { runway: input.runway, authority: input.authority, siteFrozen: true, recoveryBlockedUntilReleased: true }
}

/** #160 Safety Management System (SMS) mandatory reporting & audits. */
export function createSafetyManagementSystem() {
  const reports: { id: string; kind: string; callsign: string; severity: string; timeSec: number; auditRequired: boolean }[] = []
  return {
    fileReport(input: { kind: string; callsign: string; severity: 'LOW' | 'MEDIUM' | 'HIGH'; timeSec: number }) {
      const rec = { id: `SMS-${reports.length + 1}`, ...input, auditRequired: input.severity !== 'LOW' }
      reports.push(rec)
      return rec
    },
    listReports() {
      return [...reports]
    }
  }
}
