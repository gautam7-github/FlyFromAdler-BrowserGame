import { expect, it } from 'vitest'
import { createSimulation, FT, NM } from '../../src/model'
import { isHeliType } from '../../src/model/airports/alder/fleet'

it('routes helicopters on an orthogonal VFR corridor straight to the R01 helipad without using the jet runway', () => {
  const sim = createSimulation({ mode: 'sandbox', seed: 'HELIPAD1', traffic: 1, weather: { windDir: 260, windSpeed: 8 } })
  // Advance past the opening narrowbodies until the scheduled H135 arrives.
  let heli = sim.state.aircraft.find(a => isHeliType(a.type))
  for (let i = 0; i < 600 && !heli; i++) {
    sim.step(1)
    heli = sim.state.aircraft.find(a => isHeliType(a.type))
  }
  expect(heli, 'Expected scheduled H135 arrival').toBeTruthy()
  expect(heli!.z).toBeLessThanOrEqual(1200 * FT)
  expect(heli!.distance).toBeLessThan(4 * NM)
  expect(heli!.stand).toBe('R01')

  // Verify approach is off the E/W jet ILS line (heading roughly south-southeast toward R01, not 080/260).
  expect(Math.abs(Math.cos(heli!.heading))).toBeGreaterThan(0.5)

  // Heli lands directly onto R01 helipad WITHOUT needing landing clearance or entering ROLLOUT.
  let sawRollout = false
  for (let i = 0; i < 400 && heli!.state !== 'PARKED_AT_STAND'; i++) {
    sim.step(0.5)
    if (heli!.state === 'ROLLOUT' || heli!.state === 'VACATING') sawRollout = true
  }
  expect(sawRollout).toBe(false)
  expect(heli!.state).toBe('PARKED_AT_STAND')
  expect(heli!.stand).toBe('R01')
  expect(heli!.z).toBe(0)
})
