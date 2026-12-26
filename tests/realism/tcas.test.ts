import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import {
  TCAS_DESCEND_INHIBIT_AGL_FT,
  TCAS_INITIAL_DELAY_S,
  TCAS_RA_INHIBIT_AGL_FT,
  TCAS_REVERSAL_DELAY_S,
  evaluateTcasPair,
  getTcasThresholds,
  isClimbSense,
  isDescendSense,
  stepTcasVertical,
  tcasSensitivityLevel,
  tcasTargetVsFpm,
  updateTcasAdvisories,
} from '../../src/model/brain/tcas'
import { createInitialFlightDeckState, updateFlightDeckFlow } from '../../src/model/engines/01-airspace/flight-deck-flow-sub'
import { FT, KT, NM } from '../../src/model/flight/physics'
import type { Aircraft } from '../../src/model/types'

function airborneFixture(overrides: Partial<Aircraft> = {}): Aircraft {
  const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'TCAS0001', mode: 'sandbox' })
  const base = sim.state.aircraft[0]
  return {
    ...base,
    id: 'A1',
    callsign: 'ALB101',
    type: 'A320',
    wake: 'M',
    kind: 'arrival',
    state: 'APPROACH',
    x: 0,
    y: 0,
    z: 3500 * FT,
    heading: Math.PI / 2,
    track: Math.PI / 2,
    ias: 180 * KT,
    tas: 180 * KT,
    gs: 180 * KT,
    pitch: 0,
    bank: 0,
    flightDeck: { ...createInitialFlightDeckState(), tcasMode: 'TA_RA' },
    tcas: undefined,
    ...overrides,
  }
}

describe('TCAS II v7.1 (Plane Brain) & Mode S Coordination', () => {
  it('assigns SL 1-7 sensitivity levels accurately and inhibits RA below 1,000 ft AGL', () => {
    expect(tcasSensitivityLevel(0, 0, 'TA_RA')).toBe(1)
    expect(tcasSensitivityLevel(3500, 0, 'STBY')).toBe(1)
    expect(tcasSensitivityLevel(800, 0, 'TA_RA')).toBe(2)
    expect(tcasSensitivityLevel(1500, 0, 'TA_RA')).toBe(3)
    expect(tcasSensitivityLevel(3500, 0, 'TA_RA')).toBe(4)
    expect(tcasSensitivityLevel(7500, 0, 'TA_RA')).toBe(5)
    expect(tcasSensitivityLevel(15000, 0, 'TA_RA')).toBe(6)
    expect(tcasSensitivityLevel(25000, 0, 'TA_RA')).toBe(7)
    expect(getTcasThresholds(7, 45000).zthrFt).toBe(800)
  })

  it('guards zero closing speed with DMOD/ZTHR proximity (no Infinity/NaN tau)', () => {
    const a = airborneFixture({ id: 'A1', x: 0, y: 0, z: 3500 * FT, gs: 180 * KT })
    const b = airborneFixture({ id: 'B1', x: 0.2 * NM, y: 0, z: 3500 * FT, gs: 180 * KT })
    const m = evaluateTcasPair(a, b, getTcasThresholds(4, 3500))
    expect(Number.isFinite(m.rangeNm)).toBe(true)
    expect(m.taHit).toBe(true)
    expect(m.raHit).toBe(true)
  })

  it('keeps ground phases in STBY (SL 1) with zero phantom apron alerts', () => {
    const parked = airborneFixture({ state: 'PARKED_AT_STAND', z: 0 })
    const holdShort = airborneFixture({ state: 'HOLD_SHORT', z: 0 })
    const lineUp = airborneFixture({ state: 'LINE_UP', z: 0 })
    for (const ac of [parked, holdShort, lineUp]) {
      const fd = updateFlightDeckFlow(ac, 10)
      expect(fd.tcasMode).toBe('STBY')
    }
    updateTcasAdvisories([parked, holdShort, lineUp], 10)
    expect(parked.tcas?.phase).toBe('INHIBIT')
    expect(holdShort.tcas?.phase).toBe('INHIBIT')
    expect(lineUp.tcas?.phase).toBe('INHIBIT')
  })

  it('issues Mode S complementary RAs (never dual-climb or dual-descend) on head-on convergence', () => {
    const a = airborneFixture({
      id: 'A1',
      callsign: 'ALB101',
      x: -0.9 * NM,
      y: 0,
      z: 3500 * FT,
      track: Math.PI / 2,
      heading: Math.PI / 2,
      gs: 180 * KT,
    })
    const b = airborneFixture({
      id: 'B2',
      callsign: 'NLD202',
      x: 0.9 * NM,
      y: 0,
      z: 3600 * FT,
      track: -Math.PI / 2,
      heading: -Math.PI / 2,
      gs: 180 * KT,
    })
    const callouts = updateTcasAdvisories([a, b], 100)
    expect(callouts.length).toBe(2)
    expect(a.tcas?.phase).toBe('RA_PENDING')
    expect(b.tcas?.phase).toBe('RA_PENDING')
    // Higher plane climbs, lower plane descends — never both same sense!
    expect(isClimbSense(b.tcas!.advisory)).toBe(true)
    expect(isDescendSense(a.tcas!.advisory)).toBe(true)

    // Before 5.0 s pilot reaction delay -> RA not yet moving aircraft.
    expect(stepTcasVertical(b, 1 / 60, 100 + 2).active).toBe(false)
    // After 5.0 s -> RA_ACTIVE integrates vertical escape.
    const step = stepTcasVertical(b, 1 / 60, 100 + TCAS_INITIAL_DELAY_S + 0.1)
    expect(step.active).toBe(true)
    expect(b.tcas?.phase).toBe('RA_ACTIVE')
    expect(step.nextZ!).toBeGreaterThan(b.z)
  })

  it('inhibits RA below 1,000 ft AGL and inhibits DESCEND RA below 1,450 ft AGL (LEVEL_OFF v7.1)', () => {
    const lowA = airborneFixture({ id: 'L1', x: -0.5 * NM, y: 0, z: (TCAS_RA_INHIBIT_AGL_FT - 150) * FT })
    const lowB = airborneFixture({ id: 'L2', x: 0.5 * NM, y: 0, z: (TCAS_RA_INHIBIT_AGL_FT - 100) * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([lowA, lowB], 10)
    expect(lowA.tcas?.advisory).toBe('TA')
    expect(lowB.tcas?.advisory).toBe('TA')

    const midA = airborneFixture({ id: 'M1', x: -0.5 * NM, y: 0, z: (TCAS_DESCEND_INHIBIT_AGL_FT - 150) * FT })
    const midB = airborneFixture({ id: 'M2', x: 0.5 * NM, y: 0, z: (TCAS_DESCEND_INHIBIT_AGL_FT - 100) * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([midA, midB], 20)
    expect(isDescendSense(midA.tcas!.advisory)).toBe(false)
    expect(isDescendSense(midB.tcas!.advisory)).toBe(false)
    expect(midA.tcas!.advisory).toBe('LEVEL_OFF')
    expect(isClimbSense(midB.tcas!.advisory)).toBe(true)
  })

  it('selects non-crossing sense for near-co-altitude 10 ft separation and rotorcraft boundary', () => {
    const low = airborneFixture({ id: 'A1', x: -0.8 * NM, y: 0, z: 3490 * FT })
    const high = airborneFixture({ id: 'B2', x: 0.8 * NM, y: 0, z: 3500 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([low, high], 10)
    expect(isDescendSense(low.tcas!.advisory)).toBe(true)
    expect(isClimbSense(high.tcas!.advisory)).toBe(true)

    const heli = airborneFixture({ id: 'H1', type: 'H135', wake: 'L', x: -0.5 * NM, y: 0, z: 3500 * FT })
    const jet = airborneFixture({ id: 'J1', x: 0.5 * NM, y: 0, z: 3490 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([heli, jet], 20)
    expect(heli.tcas!.advisory).toBe('TA')
    expect(isDescendSense(jet.tcas!.advisory)).toBe(true)
  })

  it('resolves multi-threat encounters without dual-climb or dual-descend', () => {
    const a = airborneFixture({ id: 'A1', x: 0, y: 0, z: 4000 * FT })
    const b = airborneFixture({ id: 'B2', x: 0.75 * NM, y: 0, z: 3850 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    const c = airborneFixture({ id: 'C3', x: 0.55 * NM, y: 0, z: 4150 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([a, b, c], 90)
    const advs = [a, b, c].map(x => x.tcas!.advisory)
    expect(advs.some(x => isClimbSense(x))).toBe(true)
    expect(advs.some(x => isDescendSense(x))).toBe(true)
    // A and B conflict with each other — never both descend.
    expect(isDescendSense(a.tcas!.advisory) && isDescendSense(b.tcas!.advisory)).toBe(false)
    expect(isClimbSense(a.tcas!.advisory) && isClimbSense(b.tcas!.advisory)).toBe(false)
  })

  it('keeps RA active and weakens to LEVEL_OFF after ALIM instead of dropping to TA', () => {
    const a = airborneFixture({ id: 'A1', x: -0.6 * NM, y: 0, z: 4000 * FT })
    const b = airborneFixture({ id: 'B2', x: 0.6 * NM, y: 0, z: 4000 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([a, b], 300)
    stepTcasVertical(a, 1 / 60, 300 + TCAS_INITIAL_DELAY_S + 0.1)
    stepTcasVertical(b, 1 / 60, 300 + TCAS_INITIAL_DELAY_S + 0.1)
    expect(a.tcas?.phase).toBe('RA_ACTIVE')
    a.x = -1.25 * NM
    b.x = 1.25 * NM
    b.z = a.z + 650 * FT
    const calls = updateTcasAdvisories([a, b], 306)
    expect(a.tcas?.phase).not.toBe('TA')
    expect(a.tcas?.pendingAdvisory).toBe('LEVEL_OFF')
    expect(calls.some(c => c.text.includes('Level off'))).toBe(true)
    stepTcasVertical(a, 1 / 60, 310)
    expect(a.tcas?.advisory).toBe('LEVEL_OFF')
    expect(a.tcas?.targetVsFpm).toBe(0)
  })

  it('keeps rotorcraft TA-only and clamps C172 climb rate to airframe performance', () => {
    const heli = airborneFixture({ id: 'H1', type: 'H135', wake: 'L', x: -0.6 * NM, y: 0, z: 3500 * FT })
    const jet = airborneFixture({ id: 'J1', type: 'A320', wake: 'M', x: 0.6 * NM, y: 0, z: 3550 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([heli, jet], 30)
    expect(heli.tcas?.advisory).toBe('TA')
    expect(jet.tcas?.phase).toBe('RA_PENDING')
    // C172 max climb is 700 fpm (< TCAS nominal 1500/2500 fpm)
    expect(tcasTargetVsFpm({ type: 'C172' }, 'INCREASE_CLIMB')).toBeLessThanOrEqual(750)
  })

  it('handles 3-aircraft encounter deterministically and clears conflict cleanly', () => {
    const a = airborneFixture({ id: 'A1', x: -0.8 * NM, y: 0, z: 4000 * FT })
    const b = airborneFixture({ id: 'B2', x: 0.8 * NM, y: 0, z: 4000 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    const c = airborneFixture({ id: 'C3', x: 3.0 * NM, y: 3.0 * NM, z: 4000 * FT, track: -Math.PI, heading: -Math.PI })
    updateTcasAdvisories([c, b, a], 50)
    const id1 = a.tcas?.intruderId
    const adv1 = a.tcas?.advisory
    expect(id1).toBe('B2')

    // Reverse input order — must yield identical intruder & advisory.
    const a2 = airborneFixture({ id: 'A1', x: -0.8 * NM, y: 0, z: 4000 * FT })
    const b2 = airborneFixture({ id: 'B2', x: 0.8 * NM, y: 0, z: 4000 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    const c2 = airborneFixture({ id: 'C3', x: 3.0 * NM, y: 3.0 * NM, z: 4000 * FT, track: -Math.PI, heading: -Math.PI })
    updateTcasAdvisories([a2, b2, c2], 50)
    expect(a2.tcas?.intruderId).toBe(id1)
    expect(a2.tcas?.advisory).toBe(adv1)

    // Separate vertically beyond ZTHR -> CLEAR_OF_CONFLICT emitted.
    b2.x = 12 * NM
    b2.z = 8000 * FT
    const clearCalls = updateTcasAdvisories([a2, b2, c2], 60)
    expect(a2.tcas?.phase).toBe('CLEAR_OF_CONFLICT')
    expect(clearCalls.some(x => x.text.includes('Clear of conflict'))).toBe(true)
  })

  it('supports cold-start purity and deterministic save cloning', () => {
    const cold = createSimulation({ airport: 'ALDER', seed: 'COLDTCAS', mode: 'sandbox', traffic: 0 })
    expect(cold.state.aircraft.length).toBe(0)
    expect(cold.state.arrivalQueues).toEqual({})
    const clone = structuredClone(cold.state)
    expect(clone.arrivalQueues).toEqual({})
  })

  it('prevents crossing RAs near 1,450 ft, stops jets descending into lower helis, and respects 2.5 s reversal delay', () => {
    // H3a: lower 1200 ft A320 vs higher 1600 ft A320 -> lower LEVEL_OFF, upper CLIMB (no crossing RA).
    const lo = airborneFixture({ id: 'LO', x: -0.6 * NM, y: 0, z: 1200 * FT })
    const hi = airborneFixture({ id: 'HI', x: 0.6 * NM, y: 0, z: 1600 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([lo, hi], 10)
    expect(lo.tcas?.advisory).toBe('LEVEL_OFF')
    expect(isClimbSense(hi.tcas!.advisory)).toBe(true)

    // H3b: lower 1300 ft H135 vs higher 1600 ft A320 -> jet CLIMBS (never descends into lower heli).
    const heli = airborneFixture({ id: 'HL', type: 'H135', wake: 'L', x: -0.5 * NM, y: 0, z: 1300 * FT })
    const jet = airborneFixture({ id: 'JT', type: 'A320', wake: 'M', x: 0.5 * NM, y: 0, z: 1600 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([heli, jet], 20)
    expect(heli.tcas?.advisory).toBe('TA')
    expect(isClimbSense(jet.tcas!.advisory)).toBe(true)

    // W4: co-altitude initial RA emits standard CLIMB/DESCEND (not INCREASE_*), C172 descent <= 1000 fpm.
    const c1 = airborneFixture({ id: 'C1', x: -0.7 * NM, y: 0, z: 4000 * FT })
    const c2 = airborneFixture({ id: 'C2', x: 0.7 * NM, y: 0, z: 4000 * FT, track: -Math.PI / 2, heading: -Math.PI / 2 })
    updateTcasAdvisories([c1, c2], 30)
    expect(c1.tcas?.advisory).toBe('CLIMB')
    expect(c2.tcas?.advisory).toBe('DESCEND')
    expect(Math.abs(tcasTargetVsFpm({ type: 'C172' }, 'INCREASE_DESCEND'))).toBeLessThanOrEqual(1000)

    // H4: reversal from RA_ACTIVE CLIMB holds CLIMB across 2.5 s pilot reaction delay.
    stepTcasVertical(c1, 1 / 60, 30 + TCAS_INITIAL_DELAY_S + 0.1)
    expect(c1.tcas?.phase).toBe('RA_ACTIVE')
    c2.z = 4200 * FT // Now intruder is above -> triggers reversal after dwell.
    updateTcasAdvisories([c1, c2], 30 + TCAS_INITIAL_DELAY_S + TCAS_REVERSAL_DELAY_S + 1)
    expect(c1.tcas?.advisory).toBe('CLIMB')
    expect(isDescendSense(c1.tcas!.pendingAdvisory ?? 'NONE')).toBe(true)
    stepTcasVertical(c1, 1 / 60, 30 + TCAS_INITIAL_DELAY_S + TCAS_REVERSAL_DELAY_S + 4)
    expect(isDescendSense(c1.tcas!.advisory)).toBe(true)
  })

  it('uses track=0 (due North) without falsy fallback and sets CROSSING_RWY to STBY', () => {
    const northA = airborneFixture({ id: 'N1', x: 0, y: 0, z: 4000 * FT, track: 0, heading: 0.25, gs: 180 * KT })
    const northB = airborneFixture({ id: 'N2', x: 0, y: 0.8 * NM, z: 4000 * FT, track: Math.PI, heading: Math.PI, gs: 180 * KT })
    const m = evaluateTcasPair(northA, northB, getTcasThresholds(4, 4000))
    expect(m.closingMps).toBeCloseTo(360 * KT, 1)

    const cross = airborneFixture({ state: 'CROSSING_RWY', z: 0 })
    expect(updateFlightDeckFlow(cross, 10).tcasMode).toBe('STBY')
  })
})
