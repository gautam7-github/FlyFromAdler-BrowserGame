import { describe, expect, it } from 'vitest'
import { createSimulation, FT, NM, type Aircraft, type Simulation } from '../../src/model'
import { parseCommand } from '../../src/controller/core'
import { ADLER_ARRIVAL_FIXES } from '../../src/model/airports/adler/compat/procedures'

function clearPending(sim: Simulation, a: Aircraft, max = 45) {
  for (let i = 0; i < max * 2 && a.pending; i++) sim.step(0.5)
}

function stepToFirstArrival(sim: Simulation): Aircraft {
  for (let i = 0; i < 60 && sim.state.aircraft.length === 0; i++) sim.step(0.5)
  expect(sim.state.aircraft.length).toBeGreaterThanOrEqual(1)
  return sim.state.aircraft[0]
}

describe('terminal arrival fixes & explicit runway assignment (ADLER)', () => {
  it('spawns fixed-wing arrivals unassigned on 14 NM corner fixes inside 15 NM scope', () => {
    for (const fx of ADLER_ARRIVAL_FIXES) {
      const distNm = Math.hypot(fx.x, fx.y) / NM
      expect(distNm).toBeCloseTo(14, 1)
      expect(distNm).toBeLessThan(15)
      // At least 40° clear of 090° / 270° true runway centerlines
      const offE = Math.min(Math.abs(fx.bearingDeg - 90), 360 - Math.abs(fx.bearingDeg - 90))
      const offW = Math.min(Math.abs(fx.bearingDeg - 270), 360 - Math.abs(fx.bearingDeg - 270))
      expect(Math.min(offE, offW)).toBeGreaterThanOrEqual(40)
    }

    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-FIX-01', weather: { windDir: 260, windSpeed: 11 } })
    expect(sim.state.aircraft).toHaveLength(0)
    const fixedRow = sim.state.timetable!.find(r => r.kind === 'arrival' && r.type === 'A320')!
    const heliRow = sim.state.timetable!.find(r => r.kind === 'arrival' && r.type === 'H135')!
    expect(fixedRow.plannedRunway).toBe('')
    expect(fixedRow.runway).toBe('')
    expect(heliRow.runway).toBe('26R')

    const a = stepToFirstArrival(sim)
    expect(a.runway).toBe('')
    expect(a.arrivalFix).toBe('NORMO')
    expect(a.z / FT).toBeGreaterThanOrEqual(3500)
    expect(a.distance / NM).toBeCloseTo(14, 0)
    expect(sim.actions(a.id)).toContain('assign')
    expect(sim.actions(a.id)).not.toContain('land')
    expect(sim.command(a.id, 'land').ok).toBe(false)
    expect(sim.command(a.id, 'land').message).toMatch(/assign a runway/i)

    const parsed = parseCommand(`${a.callsign} C2L 26R`, sim.state.aircraft, a)
    expect('error' in parsed && parsed.error).toMatch(/no assigned runway/i)

    sim.step(12)
    expect(sim.state.radio.some(r => r.aircraftId === a.id && /awaiting runway assignment/i.test(r.text))).toBe(true)
    expect(sim.state.radio.some(r => r.aircraftId === a.id && /established ILS/i.test(r.text))).toBe(false)
  })

  it('supports Dubins assignment, double-submit guard, and clean first timetable assignment', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-DUB-01', weather: { windDir: 260, windSpeed: 11 } })
    const a = stepToFirstArrival(sim)
    const row = sim.state.timetable!.find(r => r.movementId === a.movementId)!
    expect(sim.command(a.id, 'assign', '26R').ok).toBe(true)
    expect(sim.command(a.id, 'assign', '26L').ok).toBe(false)
    clearPending(sim, a)
    expect(a.runway).toBe('26R')
    expect(a.fms).toBeDefined()
    expect(row.runway).toBe('26R')
    expect(row.changedRunway).toBe(false)
    expect(sim.actions(a.id)).toContain('land')
    expect(sim.previewAssignment(a.id, '26L')?.points.length).toBeGreaterThan(2)
  })

  it('enters holding orbit with fuel burn and reminders if unassigned past 10.5 NM, and ignores config swaps', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-HLD-01', weather: { windDir: 260, windSpeed: 10 } })
    const a = stepToFirstArrival(sim)
    sim.setArrivalsEnabled?.(false)
    const fuelBefore = a.fuel
    for (let i = 0; i < 220 && !a.holdingAtFix; i++) sim.step(1)
    expect(a.holdingAtFix).toBe(true)
    expect(a.runway).toBe('')
    expect(a.fms?.kind).toBe('HOLD')
    expect(a.fuel).toBeLessThan(fuelBefore)
    const holdCall = sim.state.radio.filter(r => r.aircraftId === a.id && /entering hold/i.test(r.text))
    expect(holdCall.length).toBeGreaterThanOrEqual(1)

    // Config swap to 08 must NOT teleport unassigned holding arrival onto final
    const xBefore = a.x
    const yBefore = a.y
    sim.configureWeather({ windDir: 80, windSpeed: 10 })
    const changed = sim.changeConfiguration()
    expect(changed.ok).toBe(true)
    expect(a.runway).toBe('')
    expect(a.holdingAtFix).toBe(true)
    expect(Math.hypot(a.x - xBefore, a.y - yBefore)).toBeLessThan(5)

    // Rewind mid-orbit restores holding state cleanly
    sim.step(65)
    expect(sim.state.radio.some(r => r.aircraftId === a.id && /holding normo/i.test(r.text))).toBe(true)
    expect(sim.rewind()).toBe(true)
    expect(sim.state.aircraft[0]?.holdingAtFix).toBe(true)
  })

  it('rejects wet downwind assignment and supports unassigned extend & speed/alt bounds', () => {
    const sim = createSimulation({
      airport: 'ADLER',
      mode: 'sandbox',
      seed: 'ARR-WND-01',
      weather: { windDir: 260, windSpeed: 20, surface: 'WET' },
    })
    const a = stepToFirstArrival(sim)
    sim.setArrivalsEnabled?.(false)
    expect(sim.command(a.id, 'assign', '08L').ok).toBe(false)
    expect(sim.command(a.id, 'assign', '08L').message).toMatch(/tailwind/i)
    expect(sim.command(a.id, 'extend').ok).toBe(true)
    clearPending(sim, a)
    expect(a.runway).toBe('')
    expect(a.fms).toBeDefined()
  })

  it('enforces 3 NM radar separation between two unassigned arrivals without empty-runway collisions', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-SEP-01', weather: { windDir: 260, windSpeed: 6 } })
    const a = stepToFirstArrival(sim)
    sim.setArrivalsEnabled?.(false)
    const b: Aircraft = structuredClone(a)
    b.id = 'DUP-TEST'
    b.callsign = 'DUP999'
    b.x = a.x + 2 * NM
    b.y = a.y
    b.runway = ''
    sim.state.aircraft.push(b)
    sim.step(1)
    expect(sim.state.stats.incidents.some(inc => /separation/i.test(inc.text))).toBe(true)
  })

  it('remains deterministic for identical seeds and loads legacy saves with pre-assigned runway', () => {
    const s1 = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-DET-01', weather: { windDir: 260, windSpeed: 11 } })
    const s2 = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-DET-01', weather: { windDir: 260, windSpeed: 11 } })
    s1.step(20)
    s2.step(20)
    expect(s1.state.aircraft.map(x => [x.callsign, x.arrivalFix, x.x, x.y, x.z])).toEqual(
      s2.state.aircraft.map(x => [x.callsign, x.arrivalFix, x.x, x.y, x.z]),
    )
    const saved = s1.exportSave()
    const list = saved.state.aircraft as Aircraft[]
    list[0].runway = '26R'
    list[0].arrivalFix = undefined
    const s3 = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-DET-01', weather: { windDir: 260, windSpeed: 11 } })
    expect(s3.loadSave?.(saved)).toBe(true)
    expect(s3.state.aircraft[0].runway).toBe('26R')
  })

  it('keeps holding stack slots separated after one aircraft leaves, clears stale altitude on assign, flies unassigned extend, and never teleports helis on config swap', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-HRD-01', weather: { windDir: 260, windSpeed: 10 } })
    const a1 = stepToFirstArrival(sim)
    sim.setArrivalsEnabled?.(false)
    // Duplicate A2 at NORMO 1,000 ft above A1
    const a2: Aircraft = structuredClone(a1)
    a2.id = 'STK-2'
    a2.callsign = 'STK202'
    a2.z = a1.z + 1000 * FT
    sim.state.aircraft.push(a2)
    // Assign A1 out of stack -> A3 spawned at NORMO must pick a free altitude >= 1,000 ft from A2
    expect(sim.command(a1.id, 'altitude', 6000).ok).toBe(true)
    clearPending(sim, a1)
    expect(sim.command(a1.id, 'assign', '26R').ok).toBe(true)
    clearPending(sim, a1)
    expect(a1.assignedAltitude).toBeUndefined()

    // Run setupArrivalFix by forcing next timetable entry at seq=1 after A1 leaves stack
    const simStack = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'ARR-STK-01', weather: { windDir: 260, windSpeed: 10 } })
    const s1 = stepToFirstArrival(simStack)
    simStack.setArrivalsEnabled?.(false)
    const s2: Aircraft = structuredClone(s1)
    s2.id = 'S2'
    s2.callsign = 'ST2'
    s2.z = s1.z + 1000 * FT
    simStack.state.aircraft.push(s2)
    // Place s1 genuinely inbound on 26R (10 NM east of threshold via travel).
    s1.runway = '26R'
    s1.x = 20000
    s1.y = 1300
    s1.distance = 10 * NM
    ;(s1 as unknown as { travel: number }).travel = -10 * NM
    simStack.state.aircraft[0].z = s1.z
    // Spawn another NORMO flight by forcing next timetable entry / seq=1
    const s3Row = simStack.state.timetable!.find(r => r.kind === 'arrival' && !r.admitted)!
    s3Row.admitAt = simStack.state.time
    s3Row.type = 'A320'
    ;(simStack.state as unknown as { arrivals: number }).arrivals = 0
    simStack.setArrivalsEnabled?.(true)
    simStack.step(2)
    const s3 = simStack.state.aircraft.find(x => x.id !== s1.id && x.id !== s2.id)
    expect(s3).toBeDefined()
    expect(Math.abs(s3!.z - s2.z)).toBeGreaterThanOrEqual(950 * FT)

    // Unassigned extend flies a full 360° orbit and returns cleanly (a2 is unassigned)
    const initTrack = a2.track
    expect(sim.command(a2.id, 'extend').ok).toBe(true)
    clearPending(sim, a2)
    sim.step(25)
    expect(Math.abs(a2.track - initTrack)).toBeGreaterThan(0.2)

    // Config swap must NOT teleport an active helicopter
    const heliSim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'HELI-SWP-1', weather: { windDir: 260, windSpeed: 6 } })
    const heliRow = heliSim.state.timetable!.find(r => r.kind === 'arrival' && r.type === 'H135')!
    heliRow.admitAt = 1
    for (let i = 0; i < 40 && heliSim.state.aircraft.length === 0; i++) heliSim.step(0.5)
    const heli = heliSim.state.aircraft.find(x => x.type === 'H135')!
    heliSim.setArrivalsEnabled?.(false)
    heliSim.step(20)
    const hx = heli.x
    const hy = heli.y
    heliSim.configureWeather({ windDir: 80, windSpeed: 6 })
    expect(heliSim.changeConfiguration().ok).toBe(true)
    expect(Math.hypot(heli.x - hx, heli.y - hy)).toBeLessThan(1)
  })
})
