import { describe, it, expect } from 'vitest'
import {
  evaluateArffCategoryAndResponse,
  stageArffForEmergency,
  inspectRtoHotBrakes,
  manageArffFoamWaterSupply,
  initiateDisabledAircraftRecovery,
  scheduleOpsRunwayInspection,
  dispatchWildlifeDispersal,
  logBirdStrikeRemains,
  evaluateRunwayIncursionAlarm,
  deployHazmatContainment,
  openCrashGateForMunicipalEms,
  dispatchEmergencyPavementPatch,
  processFodRadarDetection,
  handleEmergencySlideDeployment,
  evaluateTarmacDelayRule,
  testLightingVaultFailover,
  createNotamRegistry,
  applyConstructionWipZone,
  preserveAccidentSiteForInvestigators,
  createSafetyManagementSystem
} from '../../src/model/realism/arff-safety-wildlife'

describe('Realism Domain 8: Emergency Services (ARFF), Safety & Wildlife (Points 141-160)', () => {
  it('#141 enforces ICAO ARFF Category 1-10 3-minute response and bans widebodies on tender breakdown', () => {
    const full = evaluateArffCategoryAndResponse({ operationalTenders: 4, farthestRunwayMidpointM: 2400, tenderSpeedMs: 25 })
    expect(full.icaoCategory).toBeGreaterThanOrEqual(9)
    expect(full.within3MinStandard).toBe(true)
    expect(full.widebodiesAllowed).toBe(true)

    const degraded = evaluateArffCategoryAndResponse({ operationalTenders: 1, farthestRunwayMidpointM: 2400, tenderSpeedMs: 25 })
    expect(degraded.icaoCategory).toBeLessThan(8)
    expect(degraded.widebodiesAllowed).toBe(false)
  })

  it('#142 pre-stages ARFF units along parallel taxiways for inbound Pan-Pan/Mayday aircraft', () => {
    const res = stageArffForEmergency({ declaration: 'MAYDAY', runway: '26L', wake: 'H' })
    expect(res.tendersStaged).toBeGreaterThanOrEqual(3)
    expect(res.stagedParallelToRunway).toBe('26L')
  })

  it('#143 performs thermal imaging hot-brake inspection after high-speed RTO from safe fore/aft angle', () => {
    const res = inspectRtoHotBrakes({ rtoSpeedKt: 135, brakeTempC: 620 })
    expect(res.thermalCameraUsed).toBe(true)
    expect(res.approachAngle).toBe('FORE_AFT_SAFE_ZONE')
    expect(res.wheelWellFireRisk).toBe(true)
  })

  it('#144 tracks finite ARFF water/AFFF foam requiring hydrant refill and municipal mutual aid', () => {
    const res = manageArffFoamWaterSupply({ waterRemainingLiters: 1200, fireSeverity: 'MAJOR' })
    expect(res.hydrantRefillRequired).toBe(true)
    expect(res.municipalMutualAidRequested).toBe(true)
  })

  it('#145 initiates Disabled Aircraft Recovery (DAR) closing runway for hours on gear collapse', () => {
    const res = initiateDisabledAircraftRecovery({ runway: '28L', gearCollapsed: true, widebody: true })
    expect(res.runwayClosed).toBe(true)
    expect(res.airbagsAndCranesRequired).toBe(true)
    expect(res.estimatedClosureHours).toBeGreaterThanOrEqual(4)
  })

  it('#146 dispatches Ops 1 high-speed runway surface inspection on interval and after strikes/emergencies', () => {
    const res = scheduleOpsRunwayInspection({ hoursSinceLast: 5, recentBirdStrike: true })
    expect(res.inspectionRequired).toBe(true)
    expect(res.unit).toBe('OPS 1')
  })

  it('#147 dispatches wildlife hazard officers with pyrotechnics/dogs/falconry to disperse flocks', () => {
    const res = dispatchWildlifeDispersal({ species: 'GEESE_FLOCK', nearRunway: '08R' })
    expect(res.officerDispatched).toBe(true)
    expect(res.methods.length).toBeGreaterThan(0)
  })

  it('#148 logs bird strike feather/tissue remains for aviation authority species identification', () => {
    const log = logBirdStrikeRemains({ runway: '26L', sampleCollected: true, suspectedSpecies: 'HERRING_GULL' })
    expect(log.submittedToAuthority).toBe(true)
    expect(log.habitatReviewFlagged).toBe(true)
  })

  it('#149 triggers AMASS/RIMCAS runway incursion audio & flashing red tower alarms on convergence', () => {
    const alarm = evaluateRunwayIncursionAlarm({ targetADistanceM: 400, targetBDistanceM: 250, closingSpeedKt: 110, sameRunway: true })
    expect(alarm.alarmActive).toBe(true)
    expect(alarm.level).toBe('CRITICAL_RED')
  })

  it('#150 deploys specialized HAZMAT containment team for chemical/fuel spills', () => {
    const res = deployHazmatContainment({ substance: 'CORROSIVE_CARGO', volumeLiters: 80 })
    expect(res.hazmatTeamDeployed).toBe(true)
    expect(res.perimeterIsolated).toBe(true)
  })

  it('#151 opens perimeter crash gates for municipal EMS ambulances under Ops escort', () => {
    const res = openCrashGateForMunicipalEms({ crashGateId: 'GATE_SOUTH_2', massCasualty: true })
    expect(res.gateOpened).toBe(true)
    expect(res.opsEscortAssigned).toBe(true)
  })

  it('#152 closes runway for rapid-cure concrete patch on pavement spalling/pothole', () => {
    const res = dispatchEmergencyPavementPatch({ runway: '28R', spallDiameterCm: 45 })
    expect(res.runwayClosed).toBe(true)
    expect(res.rapidCurePatchMin).toBeGreaterThanOrEqual(45)
  })

  it('#153 detects tiny runway debris in real time via Tarsier/FODetect edge radar', () => {
    const res = processFodRadarDetection({ objectSizeCm: 3.5, runway: '26L', offsetM: 1100 })
    expect(res.fodAlertTriggered).toBe(true)
    expect(res.opsRetrievalDispatched).toBe(true)
  })

  it('#154 grounds aircraft and halts adjacent apron ops on emergency evacuation slide deployment', () => {
    const res = handleEmergencySlideDeployment({ callsign: 'CNY154', location: 'APRON_GATE_9' })
    expect(res.aircraftGrounded).toBe(true)
    expect(res.apronFrozenForPaxScatter).toBe(true)
  })

  it('#155 enforces 3-hour domestic / 4-hour international Tarmac Delay Rule gate return', () => {
    expect(evaluateTarmacDelayRule({ tarmacMinutes: 185, international: false }).mustReturnToGate).toBe(true)
    expect(evaluateTarmacDelayRule({ tarmacMinutes: 185, international: true }).mustReturnToGate).toBe(false)
    expect(evaluateTarmacDelayRule({ tarmacMinutes: 245, international: true }).mustReturnToGate).toBe(true)
  })

  it('#156 verifies airfield lighting vault diesel failover within 1 second for CAT II/III runways', () => {
    expect(testLightingVaultFailover({ failoverMs: 850, catIIOrIII: true }).catIIICompliant).toBe(true)
    expect(testLightingVaultFailover({ failoverMs: 2400, catIIOrIII: true }).catIIICompliant).toBe(false)
  })

  it('#157 publishes and tracks active NOTAMs for closed taxiways, unserviceable PAPIs, and cranes', () => {
    const reg = createNotamRegistry()
    const n = reg.issue({ target: 'TWY_B', kind: 'CLOSURE', text: 'TWY B CLSD WIP', activeUntil: 7200 })
    expect(reg.getActive(3600)).toHaveLength(1)
    expect(n.id).toMatch(/^NOTAM-/)
    expect(reg.getActive(8000)).toHaveLength(0)
  })

  it('#158 dynamically closes WIP taxiway stubs and applies crane height restrictions', () => {
    const res = applyConstructionWipZone({ closedEdges: ['E12', 'E13'], craneHeightFt: 165, approachSurfaceMaxFt: 150 })
    expect(res.reroutingRequired).toBe(true)
    expect(res.cranePenetratesObstacleSurface).toBe(true)
  })

  it('#159 locks down accident site untouched for NTSB/AAIB investigation', () => {
    const res = preserveAccidentSiteForInvestigators({ runway: '01L', authority: 'NTSB' })
    expect(res.siteFrozen).toBe(true)
    expect(res.recoveryBlockedUntilReleased).toBe(true)
  })

  it('#160 generates mandatory Safety Management System (SMS) reports and audits on incidents', () => {
    const sms = createSafetyManagementSystem()
    const report = sms.fileReport({ kind: 'RUNWAY_INCURSION', callsign: 'CRS160', severity: 'HIGH', timeSec: 420 })
    expect(report.auditRequired).toBe(true)
    expect(sms.listReports()).toHaveLength(1)
  })
})
