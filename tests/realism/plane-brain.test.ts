import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import {
  buildPlaneGuidebook,
  createPlaneBrain,
  createPlaneBrainRegistry,
} from '../../src/model/brain/plane-brain'

describe('Plane Brain Engine (per-aircraft Pilot Guidebook)', () => {
  it('builds distinct deterministic guidebooks for rotorcraft, GA, narrowbody, and superheavy aircraft', () => {
    const heli = buildPlaneGuidebook('H135')
    const ga = buildPlaneGuidebook('C172')
    const narrow = buildPlaneGuidebook('A320')
    const superH = buildPlaneGuidebook('A388')

    expect(heli.category).toBe('ROTORCRAFT')
    expect(heli.preferredStandSize).toBe('HELI')
    expect(heli.preferredTerminal).toBe('CHARTER')
    expect(heli.requiresPushback).toBe(false)
    expect(heli.canReverseWithTug).toBe(false)
    expect(heli.lvpMinVisibilityM).toBe(800)

    expect(ga.category).toBe('LIGHT_GA')
    expect(ga.preferredTerminal).toBe('CHARTER')
    expect(ga.requiresPushback).toBe(false)

    expect(narrow.category).toBe('NARROWBODY')
    expect(narrow.preferredTerminal).toBe('COMMERCIAL')
    expect(narrow.dualBridgeCapable).toBe(false)

    expect(superH.category).toBe('SUPERHEAVY')
    expect(superH.preferredStandSize).toBe('LARGE')
    expect(superH.dualBridgeCapable).toBe(true)
    expect(superH.requiredRunwayM).toBeGreaterThan(narrow.requiredRunwayM)
    expect(superH.minTurnRadiusM).toBeGreaterThan(narrow.minTurnRadiusM)
  })

  it('evaluates ATC instructions against each plane guidebook envelope', () => {
    const sim = createSimulation({ mode: 'sandbox', seed: 'BRAIN01', traffic: 1 })
    for (let i = 0; i < 40 && sim.state.aircraft.length < 1; i++) sim.step(1)
    const a = sim.state.aircraft[0]
    const brain = createPlaneBrain(a)

    expect(brain.evaluate('speed', 20, { aircraft: a }).feasible).toBe(false)
    expect(brain.evaluate('speed', 350, { aircraft: a }).feasible).toBe(false)
    expect(brain.evaluate('speed', 180, { aircraft: a }).feasible).toBe(true)
    expect(brain.checklist('APPROACH').length).toBeGreaterThanOrEqual(2)

    const heli = { ...a, type: 'H135', wake: 'L' as const }
    const heliBrain = createPlaneBrain(heli)
    expect(heliBrain.evaluate('speed', 220, { aircraft: heli }).feasible).toBe(false)
    expect(heliBrain.evaluate('pushback', undefined, { aircraft: heli }).feasible).toBe(false)
    expect(
      heliBrain.evaluate('land', undefined, {
        aircraft: heli,
        weather: { ...sim.state.weather, visibility: 400 },
        runway: sim.state.runways[0],
      }).feasible,
    ).toBe(false)
  })

  it('tracks one brain per active aircraft and prunes handed-off airframes', () => {
    const sim = createSimulation({ mode: 'sandbox', seed: 'BRAIN02', traffic: 1 })
    for (let i = 0; i < 40 && sim.state.aircraft.length < 1; i++) sim.step(1)
    const a = sim.state.aircraft[0]
    const registry = createPlaneBrainRegistry()
    const b1 = registry.get(a)
    expect(registry.get(a)).toBe(b1)
    registry.sync([a])
    expect(registry.size()).toBe(1)
    registry.sync([{ ...a, state: 'HANDED_OFF' }])
    expect(registry.size()).toBe(0)
  })
})
