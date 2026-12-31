import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation, FT, KT, NM } from '../../src/model'
import type { Flight } from '../../src/model/engines/context'

describe('Helicopter isolation, vertical clamp, and continuous go-around rejoin', () => {
  it('isolates airborne helicopters from fixed-wing departure takeoff/lineup/cross vetoes', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ADLER',
      seed: 'HELI-ISO-01',
      mode: 'sandbox',
      emptyStart: true,
      traffic: 0,
      weather: { windDir: 260, windSpeed: 8 },
    })
    const rwy = sim.state.runways[0]
    const hold = rwy.holds[0]
    const dep = sim.state.aircraft[0] ?? (() => {
      const s2 = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'HELI-ISO-02', mode: 'sandbox', traffic: 1, weather: { windDir: 260, windSpeed: 8 } })
      return s2
    })()
    void dep

    const s = createPreStagedTestSimulation({
      airport: 'ADLER',
      seed: 'HELI-ISO-03',
      mode: 'sandbox',
      traffic: 1,
      weather: { windDir: 260, windSpeed: 8 },
    })
    const rw = s.state.runways.find(r => r.active === 'DEP' || r.active === 'MIX') ?? s.state.runways[0]
    const fixedDep = s.state.aircraft.find(a => a.kind === 'departure') as Flight
    const baseArr = s.state.aircraft.find(a => a.kind === 'arrival' && a.z > 0) as Flight
    expect(fixedDep).toBeTruthy()
    expect(baseArr).toBeTruthy()

    // Put fixed-wing departure ready at hold short with a helicopter inside 1.5 NM on the same runway label.
    const heli = structuredClone(baseArr)
    heli.id = 'HELI-TEST-1'
    heli.callsign = 'H135A'
    heli.type = 'H135'
    heli.wake = 'L'
    heli.runway = rw.id
    heli.state = 'APPROACH'
    heli.z = 500 * FT
    heli.distance = 1.0 * NM
    heli.x = rw.threshold.x + 1.0 * NM * Math.sin(rw.heading)
    heli.y = rw.threshold.y + 1.0 * NM * Math.cos(rw.heading)
    s.state.aircraft.splice(0, s.state.aircraft.length, fixedDep, heli)

    fixedDep.runway = rw.id
    fixedDep.state = 'HOLD_SHORT'
    fixedDep.crossRunway = ''
    fixedDep.nodeId = `${rw.id}:${rw.holds[0].id}`
    fixedDep.x = rw.holds[0].point.x
    fixedDep.y = rw.holds[0].point.y
    fixedDep.z = 0
    fixedDep.gs = 0
    fixedDep.pending = null
    fixedDep.cleared = false

    const lineupRes = s.command(fixedDep.id, 'lineup')
    expect(lineupRes.message).not.toMatch(/short final/i)
    const takeoffRes = s.command(fixedDep.id, 'takeoff')
    expect(takeoffRes.message).not.toMatch(/short final/i)
    void hold
  })

  it('clamps helicopter descent rate and hovers instead of snapping down to the pad above 25 ft', () => {
    const sim = createSimulation({
      airport: 'ADLER',
      seed: 'HELI-CLAMP-01',
      mode: 'sandbox',
      traffic: 1,
      weather: { windDir: 260, windSpeed: 8 },
    })
    let heli = sim.state.aircraft.find(a => a.type === 'H135' || a.type === 'AW139' || a.type === 'S92') as Flight | undefined
    for (let i = 0; i < 400 && !heli; i++) {
      sim.step(1)
      heli = sim.state.aircraft.find(a => a.type === 'H135' || a.type === 'AW139' || a.type === 'S92') as Flight | undefined
    }
    expect(heli).toBeTruthy()
    const pad = sim.state.gse ? { x: -3400 + 0, y: 2000 } : { x: 0, y: 0 }
    void pad
    heli!.state = 'FINAL'
    heli!.stand = 'HLI00'
    heli!.z = 300 * FT
    heli!.distance = 5
    heli!.gs = 15 * KT
    heli!.ias = heli!.tas = heli!.gs

    let prevZ = heli!.z
    let maxDescFpm = 0
    let maxStepM = 0
    for (let i = 0; i < 60 && (heli!.state as string) !== 'PARKED_AT_STAND'; i++) {
      const px = heli!.x
      const py = heli!.y
      sim.step(0.25)
      const dzFt = (prevZ - heli!.z) / FT
      maxDescFpm = Math.max(maxDescFpm, dzFt / (0.25 / 60))
      maxStepM = Math.max(maxStepM, Math.hypot(heli!.x - px, heli!.y - py))
      prevZ = heli!.z
    }
    expect(maxDescFpm).toBeLessThanOrEqual(1150) // <= 1,000 fpm clamp with small integration margin
    expect(maxStepM).toBeLessThan(80)
  })

  it('rejoins a helicopter go-around continuously without teleporting to setupFinal', () => {
    const sim = createSimulation({
      airport: 'ADLER',
      seed: 'HELI-GA-CONT',
      mode: 'sandbox',
      traffic: 1,
      weather: { windDir: 260, windSpeed: 8 },
    })
    let heli = sim.state.aircraft.find(a => a.type === 'H135' || a.type === 'AW139' || a.type === 'S92') as Flight | undefined
    for (let i = 0; i < 400 && !heli; i++) {
      sim.step(1)
      heli = sim.state.aircraft.find(a => a.type === 'H135' || a.type === 'AW139' || a.type === 'S92') as Flight | undefined
    }
    expect(heli).toBeTruthy()
    sim.state.aircraft.splice(0, sim.state.aircraft.length, heli!)
    sim.setArrivalsEnabled?.(false)

    heli!.state = 'GO_AROUND'
    heli!.gaLeg = 'downwind'
    heli!.missedLevel = 2000
    heli!.rejoin = sim.state.time
    heli!.pending = null
    heli!.mechanical = ''
    heli!.z = 1200 * FT
    heli!.ias = heli!.tas = heli!.gs = 80 * KT

    const startX = heli!.x
    const startY = heli!.y
    let rejoined = false
    let maxStepM = 0
    let prevX = startX
    let prevY = startY
    for (let i = 0; i < 40; i++) {
      sim.step(0.25)
      maxStepM = Math.max(maxStepM, Math.hypot(heli!.x - prevX, heli!.y - prevY))
      prevX = heli!.x
      prevY = heli!.y
      if ((heli!.state as string) === 'APPROACH') {
        rejoined = true
        break
      }
    }
    expect(rejoined).toBe(true)
    expect(maxStepM).toBeLessThan(60)
    expect(heli!.gaLeg).toBeUndefined()
    expect(heli!.missedLevel).toBeUndefined()
    expect(heli!.stand).toMatch(/^HLI/)
  })
})
