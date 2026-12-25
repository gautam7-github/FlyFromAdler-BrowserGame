import { describe, it, expect } from 'vitest'
import {
  createAocCoordinator,
  createSlotCoordinator,
  computeBankingWaveDemand,
  checkAllianceTerminalZoning,
  assignLeasedOrCuteGate,
  absorbDiversionFlood,
  executeAirlineTailSwap,
  integrateFboPrivateJetFlow,
  applyDispatchFlightPlanAmendment,
  evaluateNightCurfewBan,
  calculateLandingAndParkingFees,
  evaluateGroundHandlingSla,
  createFidsSynchronizer,
  handleMediaPrCrisis,
  applyLaborStrikeContingency,
  applySeasonalScheduleChange,
  prioritizeMilitaryCoastGuardScramble,
  applyAirshowAirspaceClosure,
  scheduleTrainingTouchAndGo,
  attributeIataDelayCode
} from '../../src/model/realism/aoc-slots-commercial'

describe('Realism Domain 10: Airport Operations Center (AOC), Slots & Commercial Realities (Points 181-200)', () => {
  it('#181 coordinates multi-stakeholder disruptions through centralized AOC nerve center', () => {
    const aoc = createAocCoordinator()
    const plan = aoc.coordinateDisruption({
      kind: 'SEVERE_WEATHER',
      affectedFlights: 18,
      stakeholders: ['OPS', 'AIRLINES', 'SECURITY', 'ATC', 'HANDLERS']
    })
    expect(plan.active).toBe(true)
    expect(plan.notifiedStakeholders).toHaveLength(5)
  })

  it('#182 enforces Level 3 15-minute slot windows and 80/20 "use it or lose it" historic slot retention', () => {
    const slots = createSlotCoordinator({ maxMovementsPer15Min: 12 })
    expect(slots.allocateSlot('CRS', '08:00').granted).toBe(true)
    expect(slots.evaluateHistoricRetention({ operatedPct: 74 }).retained).toBe(false)
    expect(slots.evaluateHistoricRetention({ operatedPct: 86 }).retained).toBe(true)
  })

  it('#183 models cyclical hub-and-spoke arrival banking waves and departure pushes', () => {
    const arrBank = computeBankingWaveDemand({ minuteOfHour: 15, baseRatePerHour: 40 })
    const depPush = computeBankingWaveDemand({ minuteOfHour: 45, baseRatePerHour: 40 })
    expect(arrBank.phase).toBe('ARRIVAL_BANK')
    expect(depPush.phase).toBe('DEPARTURE_PUSH')
    expect(arrBank.arrivalDemandMultiplier).toBeGreaterThan(depPush.arrivalDemandMultiplier)
  })

  it('#184 enforces airline alliance & terminal zoning rules unless leasing approval is granted', () => {
    const denied = checkAllianceTerminalZoning({
      airlineAlliance: 'SKYTEAM',
      terminalAlliance: 'STAR',
      leasingApproval: false
    })
    expect(denied.permitted).toBe(false)
    const approved = checkAllianceTerminalZoning({
      airlineAlliance: 'SKYTEAM',
      terminalAlliance: 'STAR',
      leasingApproval: true
    })
    expect(approved.permitted).toBe(true)
  })

  it('#185 differentiates Preferential leased gates vs Common Use (CUTE) dynamic gate allocation', () => {
    const res = assignLeasedOrCuteGate({
      airline: 'TRN',
      gates: [
        { id: 'G1', leaseType: 'PREFERENTIAL', lessee: 'CRS', occupied: false },
        { id: 'G2', leaseType: 'COMMON_USE_CUTE', occupied: false }
      ]
    })
    expect(res.assignedGate).toBe('G2')
  })

  it('#186 manages diversion floods from closed nearby hubs consuming remote stands, fuel, and customs', () => {
    const res = absorbDiversionFlood({
      divertedFlights: 7,
      freeRemoteStands: 5,
      fuelReserveLiters: 400_000
    })
    expect(res.acceptedCount).toBe(5)
    expect(res.rejectedCount).toBe(2)
    expect(res.customsStressHigh).toBe(true)
  })

  it('#187 executes airline tail swaps reassigning healthy aircraft to high-priority international departures', () => {
    const res = executeAirlineTailSwap({
      brokenFlight: 'CRS1_INTL',
      donorFlight: 'CRS200_DOM',
      donorRegistration: 'N77012'
    })
    expect(res.swapped).toBe(true)
    expect(res.newRegistrationForPriorityFlight).toBe('N77012')
    expect(res.gateAndCrewResyncRequired).toBe(true)
  })

  it('#188 integrates FBO / General Aviation private jets from separate aprons into commercial flow', () => {
    const res = integrateFboPrivateJetFlow({ callsign: 'N550GA', approachSpeedKt: 115, commercialSpeedKt: 145 })
    expect(res.originApron).toBe('FBO_GA_APRON')
    expect(res.extraSpacingNm).toBeGreaterThan(0)
  })

  it('#189 processes airline dispatch pre-pushback flight plan route amendments', () => {
    const res = applyDispatchFlightPlanAmendment({ callsign: 'ALB189', oldRoute: 'LAM1M', newRoute: 'CLN4M', pushedBack: false })
    expect(res.amended).toBe(true)
    expect(res.newRoute).toBe('CLN4M')
  })

  it('#190 enforces strict nighttime curfew (23:00-06:00) banning delayed departures until morning', () => {
    expect(evaluateNightCurfewBan({ localHour: 23.1, curfewStart: 23, curfewEnd: 6 }).departureBanned).toBe(true)
    expect(evaluateNightCurfewBan({ localHour: 22.8, curfewStart: 23, curfewEnd: 6 }).departureBanned).toBe(false)
  })

  it('#191 calculates landing fees by MTOW and higher hourly parking charges on contact vs remote gates', () => {
    const contact = calculateLandingAndParkingFees({ mtowTonnes: 78, hoursParked: 3, remoteStand: false })
    const remote = calculateLandingAndParkingFees({ mtowTonnes: 78, hoursParked: 3, remoteStand: true })
    expect(contact.landingFeeUsd).toBeGreaterThan(0)
    expect(contact.parkingFeeUsd).toBeGreaterThan(remote.parkingFeeUsd)
  })

  it('#192 assesses ground handling contract SLA fines for missed bag or jetbridge milestones', () => {
    const res = evaluateGroundHandlingSla({ firstBagMin: 22, pbbConnectMin: 4 })
    expect(res.slaBreached).toBe(true)
    expect(res.penaltyUsd).toBeGreaterThan(0)
  })

  it('#193 synchronizes FIDS status across terminal screens, airline apps, and ATC flight strips', () => {
    const fids = createFidsSynchronizer()
    fids.updateFlight('TNG193', { gate: 'G14', status: 'BOARDING', etdMin: 45 })
    const snap = fids.getSnapshot('TNG193')
    expect(snap?.terminalScreens.gate).toBe('G14')
    expect(snap?.airlineApp.status).toBe('BOARDING')
    expect(snap?.atcStrip.etdMin).toBe(45)
  })

  it('#194 manages media/PR crisis helicopter airspace restrictions and terminal access controls', () => {
    const res = handleMediaPrCrisis({ incidentSeverity: 'MAJOR' })
    expect(res.mediaHeliRestrictionActive).toBe(true)
    expect(res.terminalMediaStagingActive).toBe(true)
  })

  it('#195 reduces throughput and activates contingency plans during labor strikes', () => {
    const res = applyLaborStrikeContingency({ strikingGroup: 'BAGGAGE_HANDLERS', participationPct: 70 })
    expect(res.contingencyActive).toBe(true)
    expect(res.throughputMultiplier).toBeLessThan(0.6)
  })

  it('#196 applies IATA Summer/Winter seasonal schedule upgauges and re-checks gate compatibility', () => {
    const res = applySeasonalScheduleChange({ season: 'SUMMER', oldType: 'A321', newType: 'B789', assignedStandMaxCode: 'C' })
    expect(res.gateIncompatible).toBe(true)
    expect(res.reassignmentRequired).toBe(true)
  })

  it('#197 grants immediate priority scramble clearance for military & Coast Guard SAR flights', () => {
    const res = prioritizeMilitaryCoastGuardScramble({ callsign: 'COASTGUARD65', mission: 'SAR_SCRAMBLE' })
    expect(res.priorityRank).toBe(0)
    expect(res.preemptsCommercialQueue).toBe(true)
  })

  it('#198 closes airspace and alters approaches during airshows / special events (e.g., Fleet Week)', () => {
    const res = applyAirshowAirspaceClosure({ eventName: 'FLEET_WEEK', active: true })
    expect(res.airspaceClosed).toBe(true)
    expect(res.alternateApproachesRequired).toBe(true)
  })

  it('#199 schedules off-peak training touch-and-go / check-ride flights without peak saturation', () => {
    expect(scheduleTrainingTouchAndGo({ trafficLoadPct: 35, touchAndGoRequested: true }).approved).toBe(true)
    expect(scheduleTrainingTouchAndGo({ trafficLoadPct: 92, touchAndGoRequested: true }).approved).toBe(false)
  })

  it('#200 attributes every delay minute to official IATA Delay Codes and financial liability', () => {
    const atc = attributeIataDelayCode({ cause: 'ATC_FLOW', delayMin: 18 })
    const tech = attributeIataDelayCode({ cause: 'AIRCRAFT_DEFECT', delayMin: 45 })
    const bag = attributeIataDelayCode({ cause: 'BAGGAGE_LOADING', delayMin: 12 })
    expect(atc.code).toBe(81)
    expect(atc.liableParty).toBe('ATC')
    expect(tech.code).toBe(41)
    expect(tech.liableParty).toBe('AIRLINE')
    expect(bag.code).toBe(32)
    expect(bag.liableParty).toBe('GROUND_HANDLER')
  })
})
