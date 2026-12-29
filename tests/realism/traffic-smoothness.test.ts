import { describe, expect, it } from 'vitest'
import { createSimulation, FT, NM, type Simulation } from '../../src/model'
import { DEG, KT, delta, glide, thresholdHeight } from '../../src/model/flight/physics'
import { advanceCourse, planCourse, type Course } from '../../src/model/ops/planning'
import { recommendedMeterSpeedMps } from '../../src/model/ops/arrival-queue'
import { createInitialTcasState, stepTcasVertical } from '../../src/model/brain/tcas'

function firstRunway(sim: Simulation) {
  return sim.state.runways[0]
}

describe('Air & ground traffic smoothness (S1-S20)', () => {
  it('S1: tapers PATTERN speed smoothly across 2-5 NM and aligns bank/track at completion', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'SMOOTH-S1', weather: { windDir: 260, windSpeed: 5 } })
    const r = firstRunway(sim)
    const a = sim.state.aircraft.find(x => x.kind === 'arrival') ?? (() => {
      for (let i = 0; i < 60 * 30 && !sim.state.aircraft.some(x => x.kind === 'arrival'); i++) sim.step(1 / 60)
      return sim.state.aircraft.find(x => x.kind === 'arrival')!
    })()
    expect(a).toBeDefined()
    const dt = 1 / 60
    const course: Course = {
      kind: 'PATTERN',
      segments: [{ x: r.threshold.x - 10 * NM, y: r.threshold.y + 500, h: r.heading + 0.15, k: 0.0002, length: 5 * NM }],
      length: 5 * NM,
      s: 0,
      final: 5 * NM,
      z0: 3000 * FT,
    }
    a.z = 3000 * FT
    a.ias = 190 * KT
    a.bank = 10 * DEG
    a.track = r.heading + 0.15
    ;(a as unknown as { speedOverride?: number }).speedOverride = 0
    let prevIas = a.ias
    let prevTrack = a.track
    let prevBank = a.bank
    let maxIasStep = 0
    let maxTrackStep = 0
    let maxBankStep = 0
    let iasAt4Nm = 0
    let done = false
    for (let i = 0; i < 60 * 140 && !done; i++) {
      done = advanceCourse(a, course, r, sim.state.weather, 0, 0, dt)
      if (!iasAt4Nm && course.length - course.s <= 4 * NM) iasAt4Nm = a.ias
      if (i > 1) {
        maxIasStep = Math.max(maxIasStep, Math.abs(a.ias - prevIas))
        maxTrackStep = Math.max(maxTrackStep, Math.abs(delta(a.track - prevTrack)))
        maxBankStep = Math.max(maxBankStep, Math.abs(a.bank - prevBank))
      }
      prevIas = a.ias
      prevTrack = a.track
      prevBank = a.bank
    }
    expect(done).toBe(true)
    expect(iasAt4Nm).toBeLessThan(189.5 * KT)
    expect(maxIasStep).toBeLessThanOrEqual(1.3 * dt + 1e-4)
    expect(maxTrackStep).toBeLessThan(0.05)
    expect(maxBankStep).toBeLessThan(12 * DEG * dt + 1e-4)
    expect(Math.abs(delta(a.track - r.heading))).toBeLessThan(0.02)
    expect(Math.abs(a.bank)).toBeLessThan(0.03)
    expect(Number.isFinite(a.z)).toBe(true)
    expect(a.z).toBeGreaterThanOrEqual(thresholdHeight(r))
    expect(course.final * glide(r)).toBeGreaterThan(0)
  })

  it('S5: eases TCAS RA vertical speed and pitch continuously without step jumps', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'SMOOTH-S5' })
    const a = sim.state.aircraft[0] ?? (() => {
      for (let i = 0; i < 60 * 30 && !sim.state.aircraft.length; i++) sim.step(1 / 60)
      return sim.state.aircraft[0]
    })()
    a.type = 'A320'
    a.z = 3000 * FT
    a.tas = 90
    a.gs = 90
    a.pitch = 0
    a.tcas = {
      ...createInitialTcasState(),
      phase: 'RA_ACTIVE',
      advisory: 'CLIMB',
      targetVsFpm: 1500,
      currentVsFpm: 0,
      reactAt: 0,
    }
    const dt = 1 / 60
    let prevPitch = a.pitch
    let prevVs = 0
    let maxPitchStep = 0
    let maxVsStep = 0
    for (let i = 0; i < 60 * 10; i++) {
      const res = stepTcasVertical(a, dt, i * dt)
      expect(res.active).toBe(true)
      if (res.nextZ !== undefined) a.z = res.nextZ
      if (res.nextPitch !== undefined) {
        maxPitchStep = Math.max(maxPitchStep, Math.abs(res.nextPitch - prevPitch))
        prevPitch = a.pitch = res.nextPitch
      }
      maxVsStep = Math.max(maxVsStep, Math.abs(a.tcas.currentVsFpm - prevVs))
      prevVs = a.tcas.currentVsFpm
    }
    expect(a.tcas.currentVsFpm).toBeGreaterThan(1450)
    expect(maxPitchStep).toBeLessThanOrEqual(3.1 * DEG * dt + 1e-4)
    expect(maxVsStep).toBeLessThan(12)
  })

  it('S6: meters trailing jet smoothly behind a slower leader using IAS (wind-invariant)', () => {
    const closeCap = recommendedMeterSpeedMps(
      { ias: 70 * KT, distance: 6 * NM },
      { distance: 11 * NM },
      4.5,
      125 * KT,
    )
    expect(closeCap).toBeDefined()
    expect(closeCap!).toBeLessThan(140 * KT)
    expect(closeCap!).toBeGreaterThanOrEqual(125 * KT)

    const farCap = recommendedMeterSpeedMps(
      { ias: 140 * KT, distance: 6 * NM },
      { distance: 15 * NM },
      4.0,
      125 * KT,
    )
    expect(farCap).toBeUndefined()
  })

  it('S2-S4 & S7-S19: seeded 60 Hz shift runs with zero NaN and bounded air/ground/GSE deltas', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'shift', seed: 'SMOOTH-E2E', trafficDensity: 'medium' })
    const dt = 1 / 60
    const prevAir = new Map<string, { ias: number; pitch: number; bank: number; z: number; gs: number; heading: number; state: string }>()
    const prevGse = new Map<string, { speed: number; heading: number }>()
    let maxAirPitchDelta = 0
    let maxGseSpeedDelta = 0
    let sawAircraft = 0
    let nonFinite = 0

    for (let tick = 0; tick < 60 * 90; tick++) {
      sim.step(dt)
      const s = sim.state
      for (const a of s.aircraft) {
        sawAircraft++
        if (
          !Number.isFinite(a.x) ||
          !Number.isFinite(a.y) ||
          !Number.isFinite(a.z) ||
          !Number.isFinite(a.gs) ||
          !Number.isFinite(a.ias) ||
          !Number.isFinite(a.pitch) ||
          !Number.isFinite(a.bank) ||
          !Number.isFinite(a.heading)
        ) {
          nonFinite++
        }
        const prev = prevAir.get(a.id)
        if (prev && prev.state === a.state && a.z > 50 * FT && prev.z > 50 * FT) {
          maxAirPitchDelta = Math.max(maxAirPitchDelta, Math.abs(a.pitch - prev.pitch))
        }
        prevAir.set(a.id, { ias: a.ias, pitch: a.pitch, bank: a.bank, z: a.z, gs: a.gs, heading: a.heading, state: a.state })
      }
      if (s.gse?.vehicles) {
        for (const v of s.gse.vehicles) {
          if (!Number.isFinite(v.x) || !Number.isFinite(v.y) || !Number.isFinite(v.speed) || !Number.isFinite(v.heading)) {
            nonFinite++
          }
          const pv = prevGse.get(v.id)
          if (pv) {
            maxGseSpeedDelta = Math.max(maxGseSpeedDelta, Math.abs(v.speed - pv.speed))
          }
          prevGse.set(v.id, { speed: v.speed, heading: v.heading })
        }
      }
    }

    expect(nonFinite).toBe(0)
    expect(sawAircraft).toBeGreaterThan(0)
    expect(maxAirPitchDelta).toBeLessThan(0.015)
    expect(maxGseSpeedDelta).toBeLessThan(0.08)
    expect(typeof planCourse).toBe('function')
  })
})
