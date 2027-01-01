import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import { defaults, validOptions } from '../../src/controller/core'
import {
  TUTORIAL_OPTIONS,
  TUTORIAL_STAND_ID,
  deriveTutorialStep,
} from '../../src/model/ops/tutorial'
import { FT } from '../../src/model/flight/physics'

describe('60-90 second guided first-run tutorial', () => {
  it('validates optional tutorial option and preserves empty 06:00Z cold start when disabled', () => {
    expect(validOptions(TUTORIAL_OPTIONS)).toBe(true)
    expect(validOptions({ ...defaults, tutorial: false })).toBe(true)
    expect(validOptions({ ...defaults, tutorial: 'yes' as unknown as boolean })).toBe(false)

    const cold = createSimulation({ ...defaults, airport: 'ADLER', seed: 'COLDT001', traffic: 0 })
    expect(cold.state.aircraft).toHaveLength(0)
    cold.step(5)
    expect(cold.state.aircraft).toHaveLength(0)
  })

  it('flies one conserved ALB A320 from 4.5 NM final 26R through turnaround, takeoff 26L, and Departure handoff', () => {
    const sim = createSimulation(TUTORIAL_OPTIONS)
    expect(sim.state.aircraft).toHaveLength(1)
    const initial = sim.state.aircraft[0]
    const airframeId = initial.id
    const reg = initial.registration
    expect(initial.runway).toBe('26R')
    expect(initial.stand).toBe(TUTORIAL_STAND_ID)
    expect(sim.state.gse?.vehicles.length).toBe(115)

    const seen = new Set<string>()
    let wallClockSec = 0
    let bridgeSeen = false
    let flowSeen = false
    let savedOnce = false
    let rewoundOnce = false
    let lastCommandAt = -10
    let maxStepSeen = 0

    for (let i = 0; i < 1600; i++) {
      const s = sim.state
      const ac = s.aircraft.find(x => x.state !== 'HANDED_OFF') ?? s.aircraft[0]
      if (ac) {
        expect(ac.id).toBe(airframeId)
        expect(ac.registration).toBe(reg)
        if (ac.rampStage === 'BRIDGE_EXTENDING' || ac.rampStage === 'DEBOARDING') bridgeSeen = true
        if (ac.flow) flowSeen = true
        if (ac.state === 'PARKED_AT_STAND' && !rewoundOnce && ac.rampStage === 'GROUND_SERVICING') {
          rewoundOnce = true
          const ok = sim.rewind()
          expect(ok).toBe(true)
        }
        if (ac.state === 'TAXI_OUT' && !savedOnce) {
          savedOnce = true
          const snap = sim.exportSave?.()
          expect(snap?.options.tutorial).toBe(true)
          const cloned = createSimulation(snap!.options)
          expect(cloned.loadSave?.(structuredClone(snap!))).toBe(true)
          expect(deriveTutorialStep(cloned.state, cloned.actions(airframeId)).id).toBe('TAXI_OUT_AUTO')
        }
      }

      const actions = ac ? sim.actions(ac.id) : []
      const view = deriveTutorialStep(s, actions)
      expect(view.step, `Step ${view.id} regressed from ${maxStepSeen} to ${view.step}`).toBeGreaterThanOrEqual(maxStepSeen)
      maxStepSeen = Math.max(maxStepSeen, view.step)
      seen.add(view.id)
      if (view.complete) break
      expect(view.failed).not.toBe(true)

      if (view.waiting && view.action && view.targetId && s.time - lastCommandAt > 1) {
        const res = sim.command(view.targetId, view.action, view.actionArg)
        expect(res.ok, `Step ${view.id}: ${res.message}`).toBe(true)
        lastCommandAt = s.time
      }

      const stepS = 1.0
      sim.step(stepS)
      wallClockSec += stepS / Math.max(1, view.autoSpeed)
    }

    const doneView = deriveTutorialStep(sim.state, [])
    expect(doneView.complete).toBe(true)
    expect(sim.state.aircraft).toHaveLength(0)
    expect(sim.state.stats.arrivals).toBe(1)
    expect(sim.state.stats.departures).toBe(1)
    expect(sim.state.stats.incidents.filter(inc => inc.text === 'Departure delay')).toHaveLength(0)
    expect(sim.state.gse?.vehicles.length).toBe(115)
    expect(bridgeSeen).toBe(true)
    expect(flowSeen).toBe(false)
    expect(seen.has('CLEAR_LAND')).toBe(true)
    expect(seen.has('CONTACT_GND')).toBe(true)
    expect(seen.has('TAXI_IN')).toBe(true)
    expect(seen.has('TURNAROUND')).toBe(true)
    expect(seen.has('PUSHBACK')).toBe(true)
    expect(seen.has('TAXI_OUT')).toBe(true)
    expect(seen.has('CONTACT_TWR')).toBe(true)
    expect(seen.has('LINE_UP')).toBe(true)
    expect(seen.has('TAKEOFF')).toBe(true)
    expect(seen.has('HANDOFF_DEP')).toBe(true)
    expect(wallClockSec).toBeGreaterThanOrEqual(55)
    expect(wallClockSec).toBeLessThanOrEqual(95)
  }, 30000)

  it('derives wrong-runway, go-around, and low-altitude climb recovery states deterministically', () => {
    const sim = createSimulation(TUTORIAL_OPTIONS)
    const ac = sim.state.aircraft[0]

    ac.runway = '26L'
    expect(deriveTutorialStep(sim.state, ['assign', 'land']).id).toBe('WRONG_RWY')

    ac.runway = '26R'
    ac.state = 'GO_AROUND'
    const ga = deriveTutorialStep(sim.state, [])
    expect(ga.id).toBe('GO_AROUND')
    expect(ga.recovery).toBe('REJOIN')

    ac.state = 'RTO'
    expect(deriveTutorialStep(sim.state, []).step).toBe(8)

    ac.kind = 'departure'
    ac.state = 'CLIMB_OUT'
    ac.z = 500 * FT
    expect(deriveTutorialStep(sim.state, []).id).toBe('TAKEOFF_AUTO')
    ac.z = 1100 * FT
    const dep = deriveTutorialStep(sim.state, ['handoff'])
    expect(dep.id).toBe('HANDOFF_DEP')
    expect(dep.autoSpeed).toBe(1)

    // Determinism check: identical seed produces identical initial pose.
    const a = createSimulation(TUTORIAL_OPTIONS).state.aircraft[0]
    const b = createSimulation(TUTORIAL_OPTIONS).state.aircraft[0]
    expect(a.id).toBe(b.id)
    expect(a.x).toBe(b.x)
    expect(a.y).toBe(b.y)
    expect(a.z).toBe(b.z)
  })
})
