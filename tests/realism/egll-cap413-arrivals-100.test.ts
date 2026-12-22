import { describe, it, expect } from 'vitest'
import {
  formatHandoffInstruction,
  requiresMandatoryReadback,
  normalizeUkCallsign,
  pronounceUkFrequency,
  formatCap413ConditionalClearance,
  validateCap413ConditionalReadback,
  decideApproachClearance,
  evaluateShortFinalLandingClearance,
  formatSurfaceWindReadout,
  chainBreakBreakDispatch,
  formatUkVacateInstruction,
  simulateHalfDuplexTx,
  evaluateStuckMicEvent,
  applyPttClipping,
  computeVhfSignalQuality,
  getChannel833Profile,
  computeControllerToExecutionLatencySec,
  simulateReadbackError,
  detectSimilarCallsignTrap,
  evaluateSpeechRateOverload,
  triggerGuardOverride,
  createDirectorHandoff,
  formatInitialTowerCheckIn,
  evaluateSpeedRestrictionContinuity,
  checkAtisUpdateOnContact,
  preBriefArrivalStand,
  detectWrongRunwayAlignment,
  selectTeamArrivalFrequency,
  evaluateStandBySilence,
  compute160To4DmeSpeedKt,
  computeFinalCompressionNm,
  computeEtbsHeadwindMinimaNm,
  getMinimumIlsJoiningHeightFt,
  computeGlideslopeAltitudeFt,
  evaluateCdaCompliance,
  computeRecatEuWakeNm,
  computeCrosswindWakeDecayFactor,
  evaluateStabilizedApproachGate,
  checkTailwindLimitBreach,
  evaluateMicroburstShear,
  checkIlsCriticalAreaViolation,
  is25NmMrsPermitted,
  evaluateVisualOrSidestepRequest,
  computeTdzDispersionFt,
  selectAutobrakeAndExit,
  evaluateRetVsStandardRot,
  computeNightIdleReverseRolloutM,
  computeRwyccBrakingFactor,
  isTailPhysicallyClear,
  evaluateRetBlockageCascade,
  evaluateArrivalHotBrakes,
  handleTouchdownBirdOrTireEvent,
  requiresExplicitVacatedReport,
  evaluatePostVacateHoldDefault,
  issueControllerGoAround,
  evaluateAutonomousGoAround,
  computeParallelGoAroundConflict,
  evaluateBalkedLanding,
  evaluateSecondGoAroundDiversion,
  logGoAroundReason,
  canCancelGoAround,
  computeDualTeamGoAroundVectors,
  computeNightGoAroundNoisePenalty,
  evaluateRimcasGoAroundPrompt,
  evaluateFourStackFeed,
  evaluateFuelStateDeclaration,
  evaluate0600CurfewWave,
  evaluateDiversionCascade,
  getDeclaredAar,
  evaluateEarlyMorningQuotaCount,
  rerouteWeatherBlockedStack,
  evaluatePriorityStackBypass,
  classifyEmergencyPriority,
  planGearUnsafeFlyby,
  computeFlaplessApproachProfile,
  planHfrsPostLandingStop,
  resolveNordoArrival,
  handleHijackSquawk7500,
  handleHydraulicNoNosewheelSteering,
  handleRunwaySmokeEvacuation,
  handleLaserOrDroneReport,
  assignStandOccupiedHold,
  handleVdgsFailureHold,
  planT4CrossingHandoffSequence,
  evaluateApuAndFegpWaiver,
  evaluateLateNightStandReallocation
} from '../../src/model/realism/cap413-arrivals'

describe('UK CAP 413 & Heathrow Arrival Operations Realism (100 Points)', () => {
  describe('Section I: UK CAP 413 & Heathrow Radio Phraseology (1-10)', () => {
    it('#1 distinguishes Monitor vs Contact hand-offs for busy queues', () => {
      expect(formatHandoffInstruction({ callsign: 'BAW42', unit: 'Heathrow Tower', frequency: '118.505', busyQueue: true }))
        .toContain('Monitor Heathrow Tower 118.505')
      expect(formatHandoffInstruction({ callsign: 'BAW42', unit: 'Heathrow Tower', frequency: '118.505', busyQueue: false }))
        .toContain('Contact Heathrow Tower 118.505')
    })

    it('#2 enforces CAP 413 mandatory readback items vs Wilco/Roger', () => {
      expect(requiresMandatoryReadback('LANDING_CLEARANCE')).toBe(true)
      expect(requiresMandatoryReadback('HOLD_SHORT')).toBe(true)
      expect(requiresMandatoryReadback('QNH')).toBe(true)
      expect(requiresMandatoryReadback('TRAFFIC_INFO')).toBe(false)
    })

    it('#3 normalizes UK alphanumeric callsigns and forbids pilot-initiated abbreviation', () => {
      const s = normalizeUkCallsign({ callsign: 'SHT2L', controllerAbbreviated: false })
      expect(s.spoken).toBe('Shuttle 2 Lima')
      expect(s.abbreviationAllowed).toBe(false)
      expect(normalizeUkCallsign({ callsign: 'BAW473', controllerAbbreviated: true }).abbreviationAllowed).toBe(true)
    })

    it('#4 pronounces UK frequencies with "decimal" and ICAO phonetics', () => {
      expect(pronounceUkFrequency('118.505')).toBe('one one eight decimal fife zero fife')
      expect(pronounceUkFrequency('121.935')).toBe('one two one decimal niner tree fife')
    })

    it('#5 enforces 4-part CAP 413 conditional clearance syntax with trailing "behind"', () => {
      const msg = formatCap413ConditionalClearance({
        callsign: 'Speedbird 247',
        leadDescription: 'the landing Emirates A380',
        clearance: 'line up and wait Runway 27L'
      })
      expect(msg).toBe('Speedbird 247, behind the landing Emirates A380, line up and wait Runway 27L behind.')
      expect(validateCap413ConditionalReadback(msg).valid).toBe(true)
      expect(validateCap413ConditionalReadback('Behind the Emirates A380, line up 27L.').valid).toBe(false)
    })

    it('#6 & #7 uses Continue Approach while occupied and handles short-final 200 ft landing clearance query', () => {
      expect(decideApproachClearance({ runwayOccupied: true, numberInSequence: 2 }).instruction).toContain('Continue approach')
      expect(decideApproachClearance({ runwayOccupied: false, numberInSequence: 1 }).instruction).toContain('Cleared to land')
      expect(evaluateShortFinalLandingClearance({ altitudeAglFt: 190, clearedToLand: false }).action).toBe('QUERY_OR_GO_AROUND')
      expect(evaluateShortFinalLandingClearance({ altitudeAglFt: 280, clearedToLand: true }).action).toBe('LAND')
    })

    it('#8 formats surface wind with gusts (>10 kt) and >=60 deg variation', () => {
      const w = formatSurfaceWindReadout({ dirDeg: 260, meanKt: 14, gustKt: 25, varFromDeg: 220, varToDeg: 290 })
      expect(w).toContain('260 degrees, 14 knots, gusting 25')
      expect(w).toContain('varying between 220 and 290')
    })

    it('#9 & #10 supports Break, Break rapid dispatch and UK vacate-before-frequency-switch', () => {
      expect(chainBreakBreakDispatch('BAW12 cleared to land 27L', 'VIR44 continue approach')).toContain('Break, break')
      const v = formatUkVacateInstruction({ callsign: 'Speedbird 42', direction: 'left', exit: 'November 4', groundFreq: '121.905' })
      expect(v.phraseology).toContain('vacate left at November 4, when vacated contact Ground 121.905')
      expect(v.switchPermittedBeforeTailClear).toBe(false)
    })
  })

  describe('Section II: Radio Physics, Audio Realism & Frequency Congestion (11-20)', () => {
    it('#11-#15 models half-duplex blocking, stuck mic, PTT clipping, VHF attenuation, and 8.33 kHz bandpass', () => {
      expect(simulateHalfDuplexTx({ activeTransmitters: 2 }).blocked).toBe(true)
      expect(evaluateStuckMicEvent({ stuckDurationSec: 18 }).switchToBackupFreq).toBe(true)
      expect(applyPttClipping('Speedbird 42, established 27L', true).requiresSayAgain).toBe(true)
      expect(computeVhfSignalQuality({ behindT5Satellites: true, altitudeFt: 0, distanceNm: 1 }).staticLevel).toBeGreaterThan(0.3)
      const ch = getChannel833Profile('118.505')
      expect(ch.spacingKhz).toBe(8.33)
      expect(ch.bandpassHz).toEqual([300, 3400])
    })

    it('#16-#20 models TX latency, readback errors, similar callsigns, speech rate overload, and 121.5 Guard', () => {
      expect(computeControllerToExecutionLatencySec({ txDurationSec: 3.5, reactionSec: 1.8, readbackSec: 2.4 })).toBeCloseTo(7.7)
      expect(simulateReadbackError({ seed: 'RB01', issuedExit: 'N4', errorRate: 1 }).wrongExit).toBe('N5')
      expect(detectSimilarCallsignTrap(['BAW451', 'BAW457']).warningRequired).toBe(true)
      expect(evaluateSpeechRateOverload({ instructionsChained: 4 }).requestSpeakSlower).toBe(true)
      expect(triggerGuardOverride({ maydayDeclared: true }).allStationsSilence).toBe(true)
    })
  })

  describe('Section III: Initial Arrival Contact & Director Hand-off (21-30)', () => {
    it('#21-#30 handles FIN hand-off, 160-to-4 continuity, ATIS check, stand pre-brief, wrong-runway trap, TEAM freq & Stand By', () => {
      const ho = createDirectorHandoff({ callsign: 'BAW112', distanceNm: 5.5, lateHandoff: true })
      expect(ho.fromFreq).toBe('120.400')
      expect(ho.tightMargin).toBe(true)
      expect(formatInitialTowerCheckIn({ callsign: 'Speedbird 112', runway: '27L', speedKt: 160 }))
        .toBe('Heathrow Tower, Speedbird 112, established ILS Runway 27L, 160 knots')
      expect(evaluateSpeedRestrictionContinuity({ cancelledEarly: true, gapAheadNm: 3.0 }).compressionRisk).toBe(true)
      expect(checkAtisUpdateOnContact({ pilotAtis: 'B', currentAtis: 'C' }).updateRequired).toBe(true)
      expect(preBriefArrivalStand({ stand: '512', preferredExit: 'November 4' }).phraseology).toContain('Expect Stand 512')
      expect(detectWrongRunwayAlignment({ assignedRunway: '27L', trackedRunway: '27R' }).goAroundOrCorrectRequired).toBe(true)
      expect(selectTeamArrivalFrequency({ teamActive: true, landingOnDepartureRunway: true })).toBe('118.705')
      expect(evaluateStandBySilence({ secondsSinceStandBy: 25, distanceNm: 3.5 }).breaksSilence).toBe(true)
    })
  })

  describe('Section IV: Final Approach Physics, Spacing & Compression (31-45)', () => {
    it('#31-#45 models 160-to-4 DME, compression, eTBS, joining heights, 3.2° steep approach, CDA, RECAT-EU, 1000ft gate & LLWAS', () => {
      expect(compute160To4DmeSpeedKt({ distanceNm: 6, vrefKt: 132 })).toBe(160)
      expect(compute160To4DmeSpeedKt({ distanceNm: 1, vrefKt: 132 })).toBe(132)
      expect(computeFinalCompressionNm({ leaderVrefKt: 122, followerVrefKt: 148 })).toBeGreaterThanOrEqual(0.6)
      expect(computeEtbsHeadwindMinimaNm({ headwindKt: 35, baseNm: 3.0 }).adjustedNm).toBeLessThan(2.7)
      expect(getMinimumIlsJoiningHeightFt({ isNight: false })).toBe(2500)
      expect(getMinimumIlsJoiningHeightFt({ isNight: true })).toBe(3000)
      expect(computeGlideslopeAltitudeFt({ distanceNm: 6, steep32: true })).toBeGreaterThan(
        computeGlideslopeAltitudeFt({ distanceNm: 6, steep32: false })
      )
      expect(evaluateCdaCompliance({ levelOffs: 0, sTurns: 0 }).scoreBonus).toBeGreaterThan(0)
      expect(computeRecatEuWakeNm('SUPER', 'MEDIUM')).toBe(7)
      expect(computeCrosswindWakeDecayFactor({ crosswindKt: 14 })).toBeGreaterThan(computeCrosswindWakeDecayFactor({ crosswindKt: 2 }))
      expect(evaluateStabilizedApproachGate({ altitudeAglFt: 950, imc: true, gearDown: true, flapsSet: true, speedDeltaKt: 15, sinkFpm: 800 }).goAround).toBe(true)
      expect(checkTailwindLimitBreach({ tailwindKt: 13 }).mustGoAround).toBe(true)
      expect(evaluateMicroburstShear({ airspeedDeltaKt: -18 }).escapeMandatory).toBe(true)
      expect(checkIlsCriticalAreaViolation({ lvpActive: true, intruderInZone: true, arrivalDistanceNm: 3.2 }).mandatoryMissedApproach).toBe(true)
      expect(is25NmMrsPermitted({ dry: true, goodBraking: true, likeCategory: true, distanceNm: 8 })).toBe(true)
      expect(evaluateVisualOrSidestepRequest({ vmc: true, pilotAccepts: true, kind: 'SIDESTEP' }).approved).toBe(true)
    })
  })

  describe('Section V: Touchdown, Rollout & Runway Vacating Mechanics (46-60)', () => {
    it('#46-#60 models TDZ dispersion, autobrake, RET ROT, night idle reverse, RWYCC, tail-clear, RET cascade, hot brakes & LVP report', () => {
      const tdz = computeTdzDispersionFt({ seed: 'TDZ46', gustKt: 16, floatFactor: 0.7 })
      expect(tdz).toBeGreaterThanOrEqual(1000)
      expect(tdz).toBeLessThanOrEqual(2200)
      expect(selectAutobrakeAndExit({ wet: true, lateExpediteRequest: true }).pilotUnable).toBe(true)
      const ret = evaluateRetVsStandardRot({ isRet: true, rotSec: 46 })
      const std = evaluateRetVsStandardRot({ isRet: false, rotSec: 64 })
      expect(ret.goAroundRiskBehind).toBe(false)
      expect(std.goAroundRiskBehind).toBe(true)
      expect(computeNightIdleReverseRolloutM({ baseRolloutM: 1500, isNight: true, safetyOverride: false })).toBeGreaterThan(1700)
      expect(computeRwyccBrakingFactor(5)).toBeLessThan(computeRwyccBrakingFactor(6))
      expect(isTailPhysicallyClear({ nosePastBarM: 40, fuselageLengthM: 73 })).toBe(false)
      expect(isTailPhysicallyClear({ nosePastBarM: 76, fuselageLengthM: 73 })).toBe(true)
      expect(evaluateRetBlockageCascade({ tailInsideRunwayStrip: true }).runwayLegallyBlocked).toBe(true)
      expect(evaluateArrivalHotBrakes({ brakeTempC: 340 }).fireInspectionRequested).toBe(true)
      expect(handleTouchdownBirdOrTireEvent({ kind: 'BIRD_STRIKE' }).runwayClosureMin).toBe(3)
      expect(requiresExplicitVacatedReport({ lvpActive: true })).toBe(true)
      expect(evaluatePostVacateHoldDefault({ gmcRouteIssued: false, secondsOnExitLink: 24 }).tailBackRisk).toBe(true)
    })
  })

  describe('Section VI: Go-Arounds & Missed Approach Choreography (61-75)', () => {
    it('#61-#75 models controller/pilot GA, 27L/27R parallel trap, balked landing, 2nd GA diversion, TEAM dual GA & RIMCAS', () => {
      expect(issueControllerGoAround('Speedbird 42')).toBe('Speedbird 42, go around, I say again, go around, acknowledge.')
      expect(evaluateAutonomousGoAround({ windshear: true, unstabilized: false, noClearanceAt200Ft: false, incursion: false }).triggered).toBe(true)
      const conflict = computeParallelGoAroundConflict({ gaRunway: '27L', parallelDepartureAirborne: true })
      expect(conflict.divergingHeadingDeg).toBe(240)
      expect(evaluateBalkedLanding({ altitudeFt: 35 }).wheelsTouchedRunway).toBe(true)
      expect(evaluateSecondGoAroundDiversion({ goAroundCount: 2, fuelReserveMin: 38 }).diverting).toBe(true)
      expect(logGoAroundReason('LATE_VACATE').category).toBe('LATE_VACATE')
      expect(canCancelGoAround({ goAroundDeclared: true })).toBe(false)
      expect(computeDualTeamGoAroundVectors()).toEqual({ r27LHeadingDeg: 240, r27RHeadingDeg: 300 })
      expect(computeNightGoAroundNoisePenalty({ isNight: true }).extraQuotaPenalty).toBeGreaterThan(0)
      expect(evaluateRimcasGoAroundPrompt({ predictedIncursion: true, arrivalDistanceNm: 1.2 }).flashRedAlarm).toBe(true)
    })
  })

  describe('Section VII-IX: Holding Stacks, Emergencies/NORDO & Post-Landing Hand-offs (76-100)', () => {
    it('#76-#85 models 4-stack EAT, Min/Mayday Fuel, 06:00 wave, diversions, AAR, quota count & stack bypass', () => {
      const stack = evaluateFourStackFeed({ stackDelayMin: 26, activeLevels: 6 })
      expect(stack.eatIssued).toBe(true)
      expect(evaluateFuelStateDeclaration({ reserveAboveFinalMin: 8 }).status).toBe('MINIMUM_FUEL')
      expect(evaluateFuelStateDeclaration({ reserveAboveFinalMin: -2 }).status).toBe('MAYDAY_FUEL')
      expect(evaluate0600CurfewWave({ zuluHour: 5.95, waitingWidebodies: 14 }).releaseWallImminent).toBe(true)
      expect(evaluateDiversionCascade({ runwayClosedMin: 30, lowFuelInStacks: 5 }).diversionsTriggered).toBe(5)
      expect(getDeclaredAar('LVP')).toBe(24)
      expect(evaluateEarlyMorningQuotaCount({ landingsBefore0600: 16, hasQuotaSlot: false }).fineIncurred).toBe(true)
      expect(rerouteWeatherBlockedStack({ blockedStack: 'BIG' }).fallbackStack).toBe('OCK')
      expect(evaluatePriorityStackBypass({ mission: 'MEDEVAC' }).directFinalNm).toBe(10)
    })

    it('#86-#95 models Pan-Pan/Mayday, gear-unsafe flyby, flapless, HFRS stop, 7600 NORDO, 7500 hijack, hydraulic, smoke, laser & drone', () => {
      expect(classifyEmergencyPriority('MAYDAY').closesRunway).toBe(true)
      expect(classifyEmergencyPriority('PAN_PAN').closesRunway).toBe(false)
      expect(planGearUnsafeFlyby({ noseGearUnsafe: true }).towerBinocularInspection).toBe(true)
      expect(computeFlaplessApproachProfile({ baseVrefKt: 140 }).approachSpeedKt).toBeGreaterThanOrEqual(165)
      expect(planHfrsPostLandingStop({ emergencyLanding: true }).runwayClosureMin).toBeGreaterThanOrEqual(5)
      expect(resolveNordoArrival({ squawk: '7600', runwayClear: true }).lightGunSignal).toBe('STEADY_GREEN')
      expect(handleHijackSquawk7500({ squawk: '7500' }).isolatedStandAssigned).toBe(true)
      expect(handleHydraulicNoNosewheelSteering({ hydraulicFailure: true }).requiresTowbarlessTugOnRunway).toBe(true)
      expect(handleRunwaySmokeEvacuation({ slidesDeployedOnRunway: true }).totalRunwayClosure).toBe(true)
      expect(handleLaserOrDroneReport({ kind: 'DRONE' }).suspendAllMovements).toBe(true)
      expect(handleLaserOrDroneReport({ kind: 'LASER' }).broadcastWarning).toBe(true)
    })

    it('#96-#100 models stand-occupied hold, VDGS blank hold, T4 crossing hand-off, FEGP waiver & night-stopper reallocation', () => {
      expect(assignStandOccupiedHold({ stand: '512', occupiedForMin: 4 }).holdPoint).toBe('Bravo 3')
      expect(handleVdgsFailureHold({ vdgsBlank: true }).marshallerRequired).toBe(true)
      expect(planT4CrossingHandoffSequence()).toEqual(['AIR_ARRIVALS_27R', 'GMC_NORTH', 'AIR_ARRIVALS_27L_CROSS', 'GMC_SOUTH_T4'])
      expect(evaluateApuAndFegpWaiver({ fegpBroken: true }).apuNoiseWaiverGranted).toBe(true)
      expect(evaluateLateNightStandReallocation({ localHour: 22.75, nightStopper: true }).assignedZone).toBe('REMOTE_OR_ENGINEERING')
    })
  })
})
