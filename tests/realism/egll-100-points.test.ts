import { describe, it, expect } from 'vitest'
import {
  HEATHROW_STACKS,
  HEATHROW_SIDS,
  resolveHeathrowRunwayMode,
  computeEtbsSpacingSec,
  evaluateHeathrowRot,
  computeHeathrowSidSpacingSec,
  evaluateNightQuotaPeriod,
  evaluateHoldingStackFeed,
  coordinateLondonTma,
  evaluateAlphaBravoFlow,
  planTerminal4CrossingBatch,
  assignGmcSector,
  resolveHeathrowTerminalAssignment,
  evaluateHeathrowAcdmTsat,
  evaluateHeathrowHandlerPool,
  evaluateHeathrowTerminalDisruption,
  evaluateThamesValleyWeather,
  evaluateHeathrowIrrops
} from '../../src/model/realism/heathrow-egll'
import { createSimulation, airports } from '../../src/model/index'

describe('London Heathrow (EGLL) 100-Point Realism Specification', () => {
  it('exposes exclusively ALDER with zero EGLL/EGKK/KSFO registered', () => {
    expect(Object.keys(airports)).toEqual(['ALDER'])
    expect(airports.EGLL).toBeUndefined()
    expect(airports.ALDER.id).toBe('ALDER')
  })

  it('Section I (1-15): NATS Segregated Mode, 15:00 alternation, TEAM, Easterlies, eTBS, ROT, SIDs, Night Quota', () => {
    const westAm = resolveHeathrowRunwayMode({ windDirDeg: 265, windSpeedKt: 12, localHour: 11, stackDelayMin: 5 })
    expect(westAm.mode).toBe('WESTERLY_SEGREGATED')
    expect(westAm.arrivalRunway).toBe('27L')
    expect(westAm.departureRunway).toBe('27R')

    const westPm = resolveHeathrowRunwayMode({ windDirDeg: 265, windSpeedKt: 12, localHour: 15.1, stackDelayMin: 22 })
    expect(westPm.mode).toBe('WESTERLY_ALTERNATED')
    expect(westPm.arrivalRunway).toBe('27R')
    expect(westPm.departureRunway).toBe('27L')
    expect(westPm.teamActive).toBe(true)

    const east = resolveHeathrowRunwayMode({ windDirDeg: 85, windSpeedKt: 12, localHour: 11, stackDelayMin: 0 })
    expect(east.mode).toBe('EASTERLY_SEGREGATED')
    expect(east.arrivalRunway).toBe('09L')
    expect(east.departureRunway).toBe('09R')

    const etbs = computeEtbsSpacingSec({ headwindKt: 35, baseWakeNm: 4 })
    expect(etbs.etbsActive).toBe(true)
    expect(etbs.distanceEquivNm).toBeLessThan(4)

    expect(evaluateHeathrowRot({ rotSec: 47, missedRet: false }).compliant).toBe(true)
    expect(evaluateHeathrowRot({ rotSec: 62, missedRet: true }).triggersGoAroundBehind).toBe(true)

    expect(HEATHROW_SIDS).toEqual(['CPT', 'DET', 'MID', 'BPK', 'WOBUN', 'UMLAT', 'GWC'])
    expect(
      computeHeathrowSidSpacingSec({
        leadSid: 'DET',
        followSid: 'DET',
        leadSpeedGroup: 'SLOW',
        followSpeedGroup: 'FAST',
        swanwickMdiSec: 180
      }).spacingSec
    ).toBe(180)

    expect(evaluateNightQuotaPeriod({ localHour: 23.7, aircraftQc: 4, remainingQcBudget: 2 }).allowed).toBe(false)
  })

  it('Section II (16-25): Four holding stacks (BNN/LAM/BIG/OCK), 06:00 curfew, CDO, MNR, Northolt & London TMA', () => {
    expect(HEATHROW_STACKS).toEqual(['BNN', 'LAM', 'BIG', 'OCK'])
    const feed = evaluateHoldingStackFeed({ stack: 'OCK', holdMinutes: 35, localHour: 5.5, fuelMinutesRemaining: 65 })
    expect(feed.curfewHeld).toBe(true)
    expect(feed.minFuelDeclared).toBe(true)
    expect(feed.divertTarget).toBe('EGKK')

    const tma = coordinateLondonTma({
      missedApproachParallelDep: true,
      altitudeFt: 3200,
      helicopterCorridor: 'H4',
      northoltTrafficActive: true,
      londonCityCongested: true
    })
    expect(tma.missedApproachAltitudeFt).toBe(3000)
    expect(tma.deconflictionHeadingIssued).toBe(true)
    expect(tma.withinMnrUpTo4000Ft).toBe(true)
    expect(tma.heliCleared).toBe(true)
    expect(tma.northernCorridorRestricted).toBe(true)
    expect(tma.departureAltitudeCapFt).toBe(4000)
  })

  it('Section III (26-40): Alpha/Bravo ring, split GMC 1-3 & GMP, T4 crossing batching, Code F locks & stop-bars', () => {
    expect(assignGmcSector('PRE_PUSH')).toBe('GMP')
    expect(assignGmcSector('NORTH')).toBe('GMC1')
    expect(assignGmcSector('WEST_T5')).toBe('GMC2')
    expect(assignGmcSector('SOUTH_T4')).toBe('GMC3')

    const ring = evaluateAlphaBravoFlow({
      taxiway: 'A',
      direction: 'CLOCKWISE',
      codeFAdjacentPassing: true,
      culDeSacPushbackActive: true,
      litStopBarCrossed: true
    })
    expect(ring.ringContractOk).toBe(true)
    expect(ring.codeFWingtipLock).toBe(true)
    expect(ring.culDeSacBlocked).toBe(true)
    expect(ring.stopBarViolation).toBe(true)

    expect(planTerminal4CrossingBatch({ waitingAircraft: 3, gapSec: 60 }).clearedToCross).toBe(3)
  })

  it('Section IV (41-55): Terminal 5A/5C, T2A/2B, T3 A380, T4 crossings, World Cargo, BA Engineering & Windsor Suite', () => {
    const baDom = resolveHeathrowTerminalAssignment({ airline: 'ALB', aircraftType: 'A320', domesticUk: true })
    expect(baDom.terminal).toBe('T5A')
    expect(baDom.domesticCorridorRequired).toBe(true)

    const ba380 = resolveHeathrowTerminalAssignment({ airline: 'ALB', aircraftType: 'A388', domesticUk: false })
    expect(ba380.terminal).toBe('T5C')
    expect(ba380.requiresTripleBridge).toBe(true)
    expect(ba380.requiresTtsTransit).toBe(true)

    const qtr = resolveHeathrowTerminalAssignment({ airline: 'PRL', aircraftType: 'B77W', domesticUk: false })
    expect(qtr.terminal).toBe('T4')
    expect(qtr.requiresT4RunwayCrossing).toBe(true)

    expect(resolveHeathrowTerminalAssignment({ airline: 'CRN', aircraftType: 'A388', domesticUk: false }).terminal).toBe('T3')
    expect(resolveHeathrowTerminalAssignment({ airline: 'ALB', aircraftType: 'B772', domesticUk: false, vipWindsor: true }).terminal).toBe('WINDSOR')
    expect(resolveHeathrowTerminalAssignment({ airline: 'PCL', aircraftType: 'B77F', domesticUk: false, freighter: true }).terminal).toBe('CARGO')
    expect(resolveHeathrowTerminalAssignment({ airline: 'ALB', aircraftType: 'B772', domesticUk: false, maintenanceTow: true }).terminal).toBe('BA_ENG')
  })

  it('Section V-VIII (56-100): A-CDM TSAT, handlers, T5 TTS/Border/PPBM, Thames Valley fog, HFRS, RIMCAS & Rate Zero', () => {
    expect(evaluateHeathrowAcdmTsat({ tobtMin: 600, tsatMin: 600, startupRequestedAtMin: 604 }).withinWindow).toBe(true)
    expect(evaluateHeathrowAcdmTsat({ tobtMin: 600, tsatMin: 600, startupRequestedAtMin: 609 }).droppedToBackOfQueue).toBe(true)

    const h = evaluateHeathrowHandlerPool({ handler: 'BA', availableTugs: 4, isA380: true, highTorqueTugsAvailable: 0, feGpOperational: false })
    expect(h.pushbackReady).toBe(false)
    expect(h.apuWaiverGranted).toBe(true)

    const disp = evaluateHeathrowTerminalDisruption({ ttsOutage: true, ukBorderQueueHigh: true, ppbmMissingPax: 1 })
    expect(disp.t5SatelliteStalled).toBe(true)
    expect(disp.holdPaxOnAircraft).toBe(true)
    expect(disp.addedDelayMin).toBeGreaterThanOrEqual(50)

    const wx = evaluateThamesValleyWeather({ rvrM: 350, lightningMiles: 3, tempC: 37, reservoirBirdFlock: true })
    expect(wx.lvpActive).toBe(true)
    expect(wx.landingRatePerHour).toBe(24)
    expect(wx.redRampAlert).toBe(true)
    expect(wx.heatwaveFullLengthOnly).toBe(true)
    expect(wx.halBirdControlDispatched).toBe(true)

    const irrops = evaluateHeathrowIrrops({
      swanwickRateZero: true,
      hydrantPressureDrop: true,
      droneSighted: true,
      t4StopBarBreachInside2Nm: true,
      hfrsResponseSec: 145
    })
    expect(irrops.zeroRateDepartureStop).toBe(true)
    expect(irrops.fallbackToFuelBowsers).toBe(true)
    expect(irrops.airfieldHaltedForDrone).toBe(true)
    expect(irrops.rimcasAlarmTriggered).toBe(true)
    expect(irrops.hfrsCompliant).toBe(true)

    // Core simulation boots exclusively on ALDER
    const sim = createSimulation({ airport: 'ALDER', seed: 'ALDER100', weather: { windDir: 80, windSpeed: 6 } })
    expect(sim.state.airport).toBe('ALDER')
    expect(sim.state.runways.map(r => r.id)).toEqual(['08L', '08R'])
  })
})
