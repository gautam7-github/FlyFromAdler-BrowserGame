import { expect, it } from 'vitest'
import { createPreStagedTestSimulation as createSimulation, KT } from '../../src/model'

it('assigns a follow-me escort from rollout/vacate through taxi-in to the gate dock', () => {
  const sim = createSimulation({ airport: 'ALDER', mode: 'sandbox', seed: 'ESCORTIN', weather: { windSpeed: 0 } })
  const a = sim.state.aircraft.find(x => x.kind === 'arrival' && x.state === 'FINAL')!
  expect(a).toBeTruthy()
  sim.state.aircraft.splice(0, sim.state.aircraft.length, a)
  sim.state.options.traffic = 0

  expect(sim.command(a.id, 'land').ok).toBe(true)
  for (let i = 0; i < 360 && a.state !== 'ROLLOUT' && a.state !== 'VACATING'; i++) sim.step(0.5)
  expect(['ROLLOUT', 'VACATING']).toContain(a.state)

  // ATC assigns support vehicle during rollout / runway exit
  const res = sim.setFollowMe(a.id, true)
  expect(res.ok).toBe(true)
  expect(a.followMe).toBeDefined()
  expect(a.followMe!.waiting).toBe(true)

  for (let i = 0; i < 200 && a.state !== 'HOLD_AFTER_VACATE'; i++) sim.step(0.5)
  expect(a.state).toBe('HOLD_AFTER_VACATE')
  expect(a.followMe).toBeDefined()
  expect(a.followMe!.waiting).toBe(true)

  // Clear taxi to stand (cross any runway if required, keeping escort assigned)
  expect(sim.command(a.id, 'handoff').ok).toBe(true)
  for (let i = 0; i < 30 && a.frequency !== 'GND'; i++) sim.step(1)
  expect(sim.command(a.id, 'taxi').ok).toBe(true)

  let sawEscorting = false
  let maxTaxiKt = 0
  for (let i = 0; i < 1600 && a.state !== 'PARKED_AT_STAND'; i++) {
    sim.step(0.5)
    if (a.state === 'HOLD_SHORT' && a.crossRunway) {
      expect(a.followMe).toBeDefined()
      const c = sim.command(a.id, 'cross')
      expect(c.ok).toBe(true)
      expect(a.followMe).toBeDefined()
    }
    if (a.state === 'HOLD_AFTER_VACATE' && !a.pending && sim.actions(a.id).includes('taxi')) {
      sim.command(a.id, 'taxi')
    }
    if (a.state === 'TAXI_IN') {
      expect(a.followMe).toBeDefined()
      if (a.followMe && !a.followMe.waiting) sawEscorting = true
      maxTaxiKt = Math.max(maxTaxiKt, a.gs / KT)
    }
  }

  expect(a.state).toBe('PARKED_AT_STAND')
  expect(sawEscorting).toBe(true)
  expect(maxTaxiKt).toBeLessThanOrEqual(12.01)
  expect(a.followMe).toBeUndefined()
})

it('assigns a follow-me escort from gate dock through pushback and taxi-out to runway hold, then releases at lineup', () => {
  const sim = createSimulation({ airport: 'ALDER', mode: 'sandbox', seed: 'ESCORTOUT', weather: { windSpeed: 0 } })
  const a = sim.state.aircraft.find(x => x.kind === 'departure' && x.state === 'PARKED_AT_STAND')!
  expect(a).toBeTruthy()
  sim.state.aircraft.splice(0, sim.state.aircraft.length, a)
  sim.state.options.traffic = 0

  expect(sim.setFollowMe(a.id, true).ok).toBe(true)
  expect(a.followMe).toBeDefined()
  expect(a.followMe!.waiting).toBe(true)

  expect(sim.command(a.id, 'pushback').ok).toBe(true)
  for (let i = 0; i < 200 && a.state !== 'READY_TO_TAXI'; i++) {
    sim.step(1)
    if (a.state === 'PUSHING_BACK') expect(a.followMe).toBeDefined()
  }
  expect(a.state).toBe('READY_TO_TAXI')
  expect(a.followMe).toBeDefined()

  expect(sim.command(a.id, 'taxi').ok).toBe(true)
  let sawEscorting = false
  let maxTaxiKt = 0
  for (let i = 0; i < 2400 && a.state !== 'HOLD_SHORT'; i++) {
    sim.step(0.5)
    if (a.state === 'TAXI_OUT') {
      expect(a.followMe).toBeDefined()
      if (a.followMe && !a.followMe.waiting) sawEscorting = true
      maxTaxiKt = Math.max(maxTaxiKt, a.gs / KT)
    }
  }
  expect(a.state).toBe('HOLD_SHORT')
  expect(sawEscorting).toBe(true)
  expect(maxTaxiKt).toBeLessThanOrEqual(12.01)
  expect(a.followMe).toBeDefined()

  expect(sim.command(a.id, 'lineup').ok).toBe(true)
  for (let i = 0; i < 80 && a.state === 'HOLD_SHORT'; i++) sim.step(0.25)
  expect(a.followMe).toBeUndefined()
})

it('dismisses follow-me cleanly on request', () => {
  const sim = createSimulation({ airport: 'ALDER', mode: 'sandbox', seed: 'ESCORTDIS' })
  const a = sim.state.aircraft[0]
  expect(sim.setFollowMe(a.id, true).ok).toBe(true)
  expect(a.followMe).toBeDefined()
  expect(sim.setFollowMe(a.id, false).ok).toBe(true)
  expect(a.followMe).toBeUndefined()
})
