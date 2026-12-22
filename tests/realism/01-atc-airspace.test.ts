import { describe, it, expect } from 'vitest'
import {
  createAtcAirspaceEngine,
  recatWakeSeparationNm,
  detectSimilarCallsigns,
  interpretLightGunSignal,
  computeNadpClimbProfile
} from '../../src/model/realism/atc-airspace'

describe('Realism Domain 1: ATC & Airspace Management (Points 1-20)', () => {
  it('#1 synchronizes A-CDM milestones (TOBT, TSAT, TTOT) between airline, handler, and ATC', () => {
    const engine = createAtcAirspaceEngine('SEED0001')
    const m = engine.setAcdmMilestone('BAW101', { tobt: 600, variableTaxiTimeSec: 420, startupLeadSec: 120 })
    expect(m.tobt).toBe(600)
    expect(m.tsat).toBe(600)
    expect(m.ttot).toBe(1020)

    // Delay TOBT by 300s -> TSAT and TTOT shift forward deterministically
    const updated = engine.updateTobt('BAW101', 900)
    expect(updated.tsat).toBeGreaterThanOrEqual(900)
    expect(updated.ttot).toBe(updated.tsat + 420)
  })

  it('#2 enforces Clearance Delivery (CD) IFR route, squawk, and PDC/DCL workflow before pushback', () => {
    const engine = createAtcAirspaceEngine('SEED0002')
    expect(engine.canRequestPushback('EZY202')).toBe(false)
    const clx = engine.issueClearanceDelivery('EZY202', {
      route: 'BOGNA1M',
      initialAltitudeFt: 6000,
      viaDatalink: true
    })
    expect(clx.squawk).toMatch(/^[0-7]{4}$/)
    expect(clx.dclAcked).toBe(false)
    expect(engine.canRequestPushback('EZY202')).toBe(false)

    engine.acknowledgePdc('EZY202')
    expect(engine.canRequestPushback('EZY202')).toBe(true)
  })

  it('#3 separates split Ground (North/South) and Local (East/West) VHF frequencies independently', () => {
    const engine = createAtcAirspaceEngine('SEED0003')
    const tx1 = engine.transmitOnSector('GND_N', 'BAW1', 4, 100)
    const tx2 = engine.transmitOnSector('GND_S', 'UAL2', 4, 100)
    const tx3 = engine.transmitOnSector('TWR_E', 'SWA3', 4, 100)
    expect(tx1.blocked).toBe(false)
    expect(tx2.blocked).toBe(false)
    expect(tx3.blocked).toBe(false)

    // Same sector overlap blocks
    const overlap = engine.transmitOnSector('GND_N', 'DLH4', 3, 102)
    expect(overlap.blocked).toBe(true)
  })

  it('#4 requires Ramp Control / AMU handoff at designated Spot before Ground assumes control', () => {
    const engine = createAtcAirspaceEngine('SEED0004')
    engine.registerApronAircraft('UAL44', 'STAND_12', 'SPOT_3')
    expect(engine.getController('UAL44')).toBe('AMU')
    expect(engine.transferToGround('UAL44', 'STAND_12').ok).toBe(false)
    expect(engine.transferToGround('UAL44', 'SPOT_3').ok).toBe(true)
    expect(engine.getController('UAL44')).toBe('GND_N')
  })

  it('#5 enforces CTOT / EDCT departure slot windows (-5/+10 min) and penalty box holds', () => {
    const engine = createAtcAirspaceEngine('SEED0005')
    engine.assignCtot('AFR88', 3600)
    expect(engine.evaluateCtotRelease('AFR88', 3000).allowed).toBe(false)
    expect(engine.evaluateCtotRelease('AFR88', 3400).allowed).toBe(true)
    expect(engine.evaluateCtotRelease('AFR88', 4300).allowed).toBe(false)
    expect(engine.evaluateCtotRelease('AFR88', 4300).missedSlot).toBe(true)
  })

  it('#6 enforces dynamic Minimum Departure Intervals (MDI) and Miles-in-Trail (MIT) per fix', () => {
    const engine = createAtcAirspaceEngine('SEED0006')
    engine.setFlowRestriction({ fix: 'TRUKN', mdiSec: 180, mitNm: 15 })
    engine.recordDepartureOverFix('TRUKN', 1000, 250)
    const tooSoon = engine.checkFlowClearance('TRUKN', 1100, 250)
    expect(tooSoon.ok).toBe(false)
    expect(tooSoon.waitSec).toBeGreaterThanOrEqual(80)

    const clear = engine.checkFlowClearance('TRUKN', 1240, 250)
    expect(clear.ok).toBe(true)
  })

  it('#7 computes 6-category RECAT wake turbulence separation matrices (A through F)', () => {
    expect(recatWakeSeparationNm('A', 'F')).toBe(8)
    expect(recatWakeSeparationNm('A', 'D')).toBe(5)
    expect(recatWakeSeparationNm('B', 'D')).toBe(4)
    expect(recatWakeSeparationNm('C', 'F')).toBe(5)
    expect(recatWakeSeparationNm('D', 'D')).toBe(2.5)
    expect(recatWakeSeparationNm('F', 'A')).toBe(2.5)
  })

  it('#8 validates conditional clearances strictly in VMC with visual sighting of lead traffic', () => {
    const engine = createAtcAirspaceEngine('SEED0008')
    const deniedImc = engine.issueConditionalClearance({
      callsign: 'BAW55',
      action: 'LINE_UP',
      leadCallsign: 'EZY12',
      vmc: false,
      pilotHasTrafficInSight: true
    })
    expect(deniedImc.ok).toBe(false)

    const grantedVmc = engine.issueConditionalClearance({
      callsign: 'BAW55',
      action: 'LINE_UP',
      leadCallsign: 'EZY12',
      vmc: true,
      pilotHasTrafficInSight: true
    })
    expect(grantedVmc.ok).toBe(true)
    expect(grantedVmc.phraseology).toContain('Behind')
  })

  it('#9 generates and catches readback/hearback errors requiring controller correction', () => {
    const engine = createAtcAirspaceEngine('SEED0009')
    const rb = engine.evaluateReadback({
      callsign: 'SWA91',
      issued: { holdShortRunway: '28L', altitudeFt: 5000, frequency: '120.50' },
      readback: { holdShortRunway: '28R', altitudeFt: 5000, frequency: '120.50' }
    })
    expect(rb.hasError).toBe(true)
    expect(rb.mismatches).toContain('holdShortRunway')
    const fixed = engine.correctReadback('SWA91')
    expect(fixed.corrected).toBe(true)
  })

  it('#10 detects similar callsign confusion risks on the same frequency', () => {
    const warnings = detectSimilarCallsigns(['UAL259', 'UAL2595', 'BAW100', 'BAW108'])
    expect(warnings.some(w => w.pair.includes('UAL259') && w.pair.includes('UAL2595'))).toBe(true)
    expect(warnings.some(w => w.pair.includes('BAW100') && w.pair.includes('BAW108'))).toBe(true)
  })

  it('#11 detects simultaneous frequency blocking ("stepped on") and logs heterodyne interference', () => {
    const engine = createAtcAirspaceEngine('SEED0011')
    engine.transmitOnSector('TWR_E', 'DAL10', 5, 50)
    const steppedOn = engine.transmitOnSector('TWR_E', 'AAL20', 4, 52)
    expect(steppedOn.blocked).toBe(true)
    expect(steppedOn.reason).toBe('STEPPED_ON')
  })

  it('#12 manages VFR & helicopter corridor transitions and Special VFR (SVFR) de-confliction', () => {
    const engine = createAtcAirspaceEngine('SEED0012')
    const heli = engine.requestCorridorTransit({
      callsign: 'MEDEVAC1',
      type: 'HELI',
      corridor: 'COASTAL_LOW',
      svfr: true,
      visibilitySm: 1.5,
      activeDepartureRunway: '01R'
    })
    expect(heli.approved).toBe(true)
    expect(heli.holdsDeparturesOn).toContain('01R')

    const denied = engine.requestCorridorTransit({
      callsign: 'N123AB',
      type: 'VFR',
      corridor: 'COASTAL_LOW',
      svfr: true,
      visibilitySm: 0.5,
      activeDepartureRunway: '01R'
    })
    expect(denied.approved).toBe(false)
  })

  it('#13 delegates visual separation to pilots only when traffic is in sight in VMC', () => {
    const engine = createAtcAirspaceEngine('SEED0013')
    const res = engine.delegateVisualSeparation({
      follower: 'AAL401',
      leader: 'UAL302',
      vmc: true,
      trafficInSight: true
    })
    expect(res.delegated).toBe(true)
    expect(res.reducedSpacingNm).toBeLessThan(2.5)
  })

  it('#14 validates Land and Hold Short Operations (LAHSO) with dry runway and pilot acceptance', () => {
    const engine = createAtcAirspaceEngine('SEED0014')
    const wet = engine.issueLahso({
      callsign: 'SWA14',
      runway: '28R',
      holdShortRunway: '01L',
      availableDistanceM: 2100,
      requiredAldM: 1800,
      surface: 'WET',
      pilotAccepts: true
    })
    expect(wet.approved).toBe(false)

    const dry = engine.issueLahso({
      callsign: 'SWA14',
      runway: '28R',
      holdShortRunway: '01L',
      availableDistanceM: 2100,
      requiredAldM: 1800,
      surface: 'DRY',
      pilotAccepts: true
    })
    expect(dry.approved).toBe(true)
  })

  it('#15 drives automated Runway Status Lights (RWSL: RELs & THLs) from ASDE-X tracks', () => {
    const engine = createAtcAirspaceEngine('SEED0015')
    const state = engine.evaluateRwsl({
      runway: '28L',
      highSpeedTrafficOnRunway: true,
      aircraftInPositionForTakeoff: true,
      crossingTrafficAhead: true
    })
    expect(state.relIlluminated).toBe(true)
    expect(state.thlIlluminated).toBe(true)
  })

  it('#16 enforces switchable red stop-bars in LVP until manually extinguished by controller', () => {
    const engine = createAtcAirspaceEngine('SEED0016')
    engine.setStopBar('26L:A1', true)
    expect(engine.canCrossStopBar('26L:A1', true).allowed).toBe(false)
    engine.setStopBar('26L:A1', false)
    expect(engine.canCrossStopBar('26L:A1', true).allowed).toBe(true)
  })

  it('#17 maps NORDO Aldis lamp light gun signals for airborne and ground aircraft', () => {
    expect(interpretLightGunSignal('AIRBORNE', 'STEADY_GREEN')).toBe('CLEARED_TO_LAND')
    expect(interpretLightGunSignal('GROUND', 'FLASHING_WHITE')).toBe('RETURN_TO_STARTING_POINT')
    expect(interpretLightGunSignal('GROUND', 'FLASHING_RED')).toBe('TAXI_CLEAR_OF_RUNWAY')
    expect(interpretLightGunSignal('AIRBORNE', 'ALTERNATING_RED_GREEN')).toBe('EXERCISE_EXTREME_CAUTION')
  })

  it('#18 supports flight strip cocking (warning offset), annotations, and inter-sector transfers', () => {
    const engine = createAtcAirspaceEngine('SEED0018')
    engine.createFlightStrip('BAW99', 'CD')
    engine.cockStrip('BAW99', 'CTOT_HOLD')
    expect(engine.getStrip('BAW99')?.cocked).toBe(true)
    engine.transferStrip('BAW99', 'GND_N')
    expect(engine.getStrip('BAW99')?.sector).toBe('GND_N')
  })

  it('#19 enforces NADP 1/2 climb thrust-cutback profiles and nighttime preferential runway curfew', () => {
    const nadp1 = computeNadpClimbProfile('NADP1')
    const nadp2 = computeNadpClimbProfile('NADP2')
    expect(nadp1.thrustReductionFt).toBe(800)
    expect(nadp1.accelerationFt).toBe(3000)
    expect(nadp2.accelerationFt).toBe(800)

    const engine = createAtcAirspaceEngine('SEED0019')
    const night = engine.checkPreferentialRunway('26L', 23.5, '08R')
    expect(night.preferredRunway).toBe('08R')
    expect(night.curfewActive).toBe(true)
  })

  it('#20 coordinates missed approaches back into TRACON arrival sequence with departure de-confliction', () => {
    const engine = createAtcAirspaceEngine('SEED0020')
    const ma = engine.coordinateMissedApproach({
      callsign: 'EZY77',
      runwayHeadingDeg: 260,
      departureHeadingDeg: 260,
      activeDeparturesAhead: true,
      existingTraconQueue: 3
    })
    expect(ma.assignedHeadingDeg).not.toBe(260)
    expect(ma.traconSequenceSlot).toBe(4)
    expect(ma.rejoinDistanceNm).toBeGreaterThanOrEqual(10)
  })
})
