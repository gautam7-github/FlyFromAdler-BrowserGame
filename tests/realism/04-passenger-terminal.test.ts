import { describe, it, expect } from 'vitest'
import {
  simulateCheckInQueue,
  evaluateGateHoldroomCapacity,
  resolveMinimumConnectionTime,
  computeBoardingDurationSec,
  computeGateCheckedBagDelaySec,
  planPrmAssistance,
  planCobusOperations,
  handleUnrulyPassenger,
  handleMedicalEmergency,
  applyLastMinuteGateChange,
  reconfigureSwingGate,
  evaluateApmOutageImpact,
  checkCrewConnectionReadiness,
  checkCrewDutyTimeLimit,
  resolveOversoldFlight,
  processNoShowPassengers,
  activateVipMotorcadeFreeze,
  computeTerminalTransferSuccess,
  simulateLoungeLateArrivals,
  manageIrropsStrandedPassengers
} from '../../src/model/realism/passenger-terminal'

describe('Realism Domain 4: Passenger Flow & Terminal Operations (Points 61-80)', () => {
  it('#61 simulates check-in & bag drop queue congestion delaying passenger arrival at gates', () => {
    const res = simulateCheckInQueue({ arrivingPaxPerMin: 28, openCounters: 6, serviceRatePerCounterMin: 3 })
    expect(res.queueGrowing).toBe(true)
    expect(res.latePaxDelayMin).toBeGreaterThan(0)
  })

  it('#62 detects gate holdroom overflow slowing concourse movement and boarding', () => {
    const overflow = evaluateGateHoldroomCapacity({ passengersWaiting: 340, holdroomSeats: 180 })
    expect(overflow.spillingIntoConcourse).toBe(true)
    expect(overflow.boardingEfficiencyMultiplier).toBeLessThan(1)
  })

  it('#63 resolves Minimum Connection Time (MCT) hold-outbound vs offload-pax/bags decision', () => {
    const hold = resolveMinimumConnectionTime({
      connectingPax: 24,
      inboundDelayMin: 12,
      mctMin: 45,
      availableTransferMin: 38,
      maxHoldAllowedMin: 15
    })
    expect(hold.decision).toBe('HOLD_OUTBOUND')

    const offload = resolveMinimumConnectionTime({
      connectingPax: 3,
      inboundDelayMin: 55,
      mctMin: 45,
      availableTransferMin: 10,
      maxHoldAllowedMin: 15
    })
    expect(offload.decision).toBe('OFFLOAD_AND_PPBM')
  })

  it('#64 scales boarding duration by dual-aisle vs single-aisle, dual bridges, and bin overflow', () => {
    const fast = computeBoardingDurationSec({ passengers: 260, dualAisle: true, dualJetbridge: true, binOverflow: false })
    const slow = computeBoardingDurationSec({ passengers: 260, dualAisle: false, dualJetbridge: false, binOverflow: true })
    expect(fast).toBeLessThan(slow)
  })

  it('#65 adds gate-checked baggage delay when overhead bins overflow', () => {
    expect(computeGateCheckedBagDelaySec({ gateCheckedBags: 0 })).toBe(0)
    expect(computeGateCheckedBagDelaySec({ gateCheckedBags: 18 })).toBeGreaterThanOrEqual(180)
  })

  it('#66 schedules PRM early boarding, late deboarding, and remote stand ambulifts', () => {
    const remote = planPrmAssistance({ prmCount: 4, remoteStand: true })
    expect(remote.requiresAmbulift).toBe(true)
    expect(remote.preBoardMin).toBeGreaterThan(0)
    expect(remote.postDeboardMin).toBeGreaterThan(0)
  })

  it('#67 models multi-trip Cobus bussing for remote stands with airside traffic generation', () => {
    const cobus = planCobusOperations({ passengers: 210, busCapacity: 70, roundTripMin: 8 })
    expect(cobus.tripsRequired).toBe(3)
    expect(cobus.totalBussingMin).toBeGreaterThanOrEqual(24)
  })

  it('#68 handles unruly passenger police intervention, offloading, and PPBM bag pull delay', () => {
    const res = handleUnrulyPassenger({ onboard: true, checkedBags: 2 })
    expect(res.policeRequired).toBe(true)
    expect(res.ppbmOffloadRequired).toBe(true)
    expect(res.delayMin).toBeGreaterThanOrEqual(20)
  })

  it('#69 triggers gate return and airside EMS ambulance access for onboard medical emergencies', () => {
    const res = handleMedicalEmergency({ phase: 'TAXI_OUT', severity: 'CRITICAL' })
    expect(res.returnToGate).toBe(true)
    expect(res.emsAirsideAccess).toBe(true)
  })

  it('#70 calculates 15-30 min passenger migration delay for last-minute gate changes', () => {
    const res = applyLastMinuteGateChange({ passengers: 190, walkDistanceM: 850 })
    expect(res.migrationDelayMin).toBeGreaterThanOrEqual(15)
    expect(res.migrationDelayMin).toBeLessThanOrEqual(30)
  })

  it('#71 reconfigures swing gate partitions between domestic concourse and sterile international corridor', () => {
    const res = reconfigureSwingGate({ currentMode: 'DOMESTIC', targetMode: 'INTERNATIONAL' })
    expect(res.reconfigured).toBe(true)
    expect(res.sterileSweepRequired).toBe(true)
    expect(res.reconfigDelayMin).toBeGreaterThan(0)
  })

  it('#72 cascades inter-terminal APM / Airtrain outages across connecting passengers and crews', () => {
    const res = evaluateApmOutageImpact({ outageActive: true, affectedConnectingFlights: 12 })
    expect(res.shuttleBusFallback).toBe(true)
    expect(res.avgTransferPenaltyMin).toBeGreaterThanOrEqual(15)
  })

  it('#73 tracks inbound flight/cabin crew connections stranding outbound aircraft', () => {
    const wait = checkCrewConnectionReadiness({ inboundCrewEtaMin: 25, outboundStdMin: 15, missingRoles: ['FO'] })
    expect(wait.crewReady).toBe(false)
    expect(wait.delayMin).toBeGreaterThanOrEqual(10)
  })

  it('#74 enforces Crew Duty Time Limits (FDP / FAR 117) timing out crews on long ground delays', () => {
    const res = checkCrewDutyTimeLimit({ dutyElapsedMin: 710, projectedFlightMin: 150, maxFdpMin: 780 })
    expect(res.timedOut).toBe(true)
    expect(res.action).toBe('RESERVE_CREW_OR_CANCEL')
  })

  it('#75 models oversold flight volunteer compensation negotiations delaying manifest closure', () => {
    const res = resolveOversoldFlight({ oversoldBy: 5, volunteersFound: 3 })
    expect(res.manifestDelayMin).toBeGreaterThan(0)
    expect(res.involuntaryDeniedBoardings).toBe(2)
  })

  it('#76 triggers final boarding calls and offload timer for missing checked-in no-show passengers', () => {
    const res = processNoShowPassengers({ missingPax: 2, minutesPastGateClose: 6, checkedBagsCount: 2 })
    expect(res.offloaded).toBe(true)
    expect(res.bagPullTriggered).toBe(true)
  })

  it('#77 enforces VIP/diplomatic motorcade apron escort and temporary ramp freeze', () => {
    const res = activateVipMotorcadeFreeze({ vipLevel: 'HEAD_OF_STATE', freezeDurationMin: 20 })
    expect(res.rampFrozen).toBe(true)
    expect(res.motorcadeEscortActive).toBe(true)
  })

  it('#78 computes terminal walking distance transfer success rates across concourses', () => {
    const shortWalk = computeTerminalTransferSuccess({ walkDistanceM: 300, availableMin: 20 })
    const longWalk = computeTerminalTransferSuccess({ walkDistanceM: 1800, availableMin: 20 })
    expect(shortWalk.transferSuccessRate).toBeGreaterThan(longWalk.transferSuccessRate)
  })

  it('#79 models lounge and retail dwell causing last-minute gate arrivals', () => {
    const res = simulateLoungeLateArrivals({ seed: 'LOUNGE79', paxInLounges: 40 })
    expect(res.lateBoarders).toBeGreaterThanOrEqual(0)
    expect(res.gateCloseRisk).toBeDefined()
  })

  it('#80 tracks IRROPS stranded passenger care, customer service desk saturation, and hotel vouchers', () => {
    const res = manageIrropsStrandedPassengers({ cancelledFlights: 14, avgPaxPerFlight: 160, deskAgents: 10 })
    expect(res.totalStrandedPax).toBe(2240)
    expect(res.desksOverwhelmed).toBe(true)
    expect(res.hotelVouchersNeeded).toBeGreaterThan(0)
  })
})
