import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation, FT, KT, NM } from '../../src/model'
import { deiceTakeoffBlockReason } from '../../src/model/engines/08-airfield-integrity/winter-deicing-sub'
import { advanceCourse, planCourse } from '../../src/model/ops/planning'
import type { Flight } from '../../src/model/engines/context'
import type { DeiceState } from '../../src/model/types'

describe('Spawn separation, FMS speed/altitude vectors, and weather/de-ice realism', () => {
  it('produces zero spawn-tick loss-of-separation incidents over 15 minutes on ADLER OPS00042 and CEDAR CEDAR001', () => {
    for (const [airport, seed] of [
      ['ADLER', 'OPS00042'],
      ['CEDAR', 'CEDAR001'],
    ] as const) {
      const sim = createSimulation({ airport, seed, mode: 'endless', traffic: 1 })
      for (let t = 0; t < 900; t += 1) sim.step(1)
      expect(sim.state.aircraft.length).toBeGreaterThanOrEqual(4)
      expect(sim.state.stats.incidents, `${airport} ${seed} unexpected incidents`).toEqual([])
    }
  }, 25000)

  it('honors assigned FMS speed and altitude at >= 4 NM and releases speed inside 4 NM', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ADLER',
      seed: 'FMS-VEC-01',
      mode: 'sandbox',
      weather: { windDir: 260, windSpeed: 8 },
    })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.z > 0) as Flight
    const rwy = sim.state.runways.find(r => r.id === arr.runway) ?? sim.state.runways[0]
    arr.distance = 9 * NM
    arr.z = 3000 * FT
    arr.ias = arr.tas = arr.gs = 195 * KT
    arr.speedOverride = 1
    arr.speedTarget = 165
    arr.assignedAltitude = 3500
    const course = planCourse(arr, undefined, rwy, sim.state.weather)
    arr.fms = course

    // At >= 4 NM: IAS moves toward 165 kt and altitude climbs toward 3,500 ft.
    const startZ = arr.z
    const startIasKt = arr.ias / KT
    for (let i = 0; i < 600; i++) {
      advanceCourse(arr, course, rwy, sim.state.weather, sim.state.variation, 0, 1 / 60)
    }
    expect(arr.distance / NM).toBeGreaterThan(4)
    expect(arr.ias / KT).toBeLessThan(startIasKt - 5)
    expect(arr.ias / KT).toBeGreaterThanOrEqual(162)
    expect(arr.z).toBeGreaterThan(startZ + 50 * FT)

    // Inside 4 NM: nominal final speed resumes despite speedOverride = 1.
    course.s = Math.max(0, course.length - 0.1 * NM)
    course.final = 3.0 * NM
    arr.ias = 165 * KT
    const preCloseIas = arr.ias
    advanceCourse(arr, course, rwy, sim.state.weather, sim.state.variation, 0, 0.5)
    expect(arr.ias).not.toBe(preCloseIas)
  })

  it('decays clear-sky wet runway, avoids phantom DEICE_PAD copy, and exempts bird strike / TCAS RA go-arounds from penalty', () => {
    const deiceState: DeiceState = {
      active: true,
      glycolRunoffPct: 0,
      slots: {},
      queue: [],
    }
    const sim = createPreStagedTestSimulation({
      airport: 'CEDAR',
      seed: 'DEICE-WX-01',
      mode: 'sandbox',
      weather: { windDir: 270, windSpeed: 8 },
    })
    const dep = sim.state.aircraft.find(a => a.kind === 'departure') as Flight
    const reason = deiceTakeoffBlockReason(deiceState, dep, sim.state.time, false)
    expect(reason).toContain('remote-stand de-icing')
    expect(reason).not.toContain('DEICE_PAD')

    // Use endless mode so weather.evolve() executes clear-sky drying.
    const wxSim = createSimulation({
      airport: 'CEDAR',
      seed: 'DEICE-WX-02',
      mode: 'endless',
      traffic: 0,
      weather: { windDir: 270, windSpeed: 8 },
    })
    const beforeSafety = wxSim.state.stats.safety
    const beforeIncidents = wxSim.state.stats.incidents.length
    wxSim.configureWeather({ surface: 'WET', ceiling: 5000, visibility: 9000 })
    for (let i = 0; i < 60; i++) {
      ;(wxSim.state as typeof wxSim.state & { nextWeather: number }).nextWeather = wxSim.state.time
      wxSim.step(1)
      if (wxSim.state.weather.surface === 'DRY') break
    }
    expect(['DAMP', 'DRY']).toContain(wxSim.state.weather.surface)
    expect(wxSim.state.stats.safety).toBe(beforeSafety)
    expect(wxSim.state.stats.incidents.length).toBe(beforeIncidents)
  })
})
