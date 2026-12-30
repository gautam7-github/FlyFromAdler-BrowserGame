import { describe, expect, it, vi } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import { AUTOSAVE_INTERVAL_MS, saveShift, saveShiftSecure } from '../../src/controller/core'

describe('On-Demand Save & 5-Minute Real-World Autosave', () => {
  it('configures real-world autosave interval to exactly 5 minutes (300,000 ms)', () => {
    expect(AUTOSAVE_INTERVAL_MS).toBe(5 * 60 * 1000)
  })

  it('exports and restores a complete simulation shift losslessly via JSON round-trip', () => {
    const simA = createSimulation({ airport: 'ADLER', seed: 'SAVE1234', mode: 'shift', duration: 30 })
    simA.step(25)

    const saved = simA.exportSave!()
    const serialized = JSON.parse(JSON.stringify(saved))

    const simB = createSimulation(serialized.options)
    expect(simB.loadSave!(serialized)).toBe(true)

    expect(simB.state.time).toBeCloseTo(simA.state.time, 4)
    expect(simB.state.zulu).toBeCloseTo(simA.state.zulu, 4)
    expect(simB.state.seed).toBe('SAVE1234')
    expect(simB.state.aircraft.map(a => [a.id, a.state, a.stand])).toEqual(
      simA.state.aircraft.map(a => [a.id, a.state, a.stand])
    )

    // Both simulations continue stepping cleanly after restore
    simB.step(5)
    expect(simB.state.time).toBeGreaterThan(simA.state.time)
  })

  it('round-trips route-aware IGOM provenance and tolerates old saves missing optional route/size fields', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'SAVE-IGOM1', mode: 'sandbox', traffic: 1 })
    const tracked = sim.state.aircraft.find(a => a.state === 'PARKED_AT_STAND' && a.igom?.routeClass && a.igom?.sizeClass)
    expect(tracked).toBeDefined()
    const saved = JSON.parse(JSON.stringify(sim.exportSave!()))

    const current = createSimulation(saved.options)
    expect(current.loadSave!(saved)).toBe(true)
    const restoredTracked = current.state.aircraft.find(a => a.id === tracked!.id)!
    expect(restoredTracked.igom?.routeClass).toBe(tracked!.igom!.routeClass)
    expect(restoredTracked.igom?.sizeClass).toBe(tracked!.igom!.sizeClass)
    expect(restoredTracked.igom?.targetDurationS).toBe(tracked!.igom!.targetDurationS)

    const legacy = structuredClone(saved)
    for (const ac of legacy.state.aircraft as { igom?: { routeClass?: string; sizeClass?: string } }[]) {
      if (!ac.igom) continue
      delete ac.igom.routeClass
      delete ac.igom.sizeClass
    }
    const old = createSimulation(legacy.options)
    expect(old.loadSave!(legacy)).toBe(true)
    for (const ac of old.state.aircraft) {
      expect(ac.igom?.routeClass).toBeUndefined()
      expect(ac.igom?.sizeClass).toBeUndefined()
    }
    old.step(2)
    expect(old.state.time).toBeGreaterThan(0)
  })

  it('preserves route-aware turn plans and turnaroundEnd across a mid-turn rewind', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'REWIND-TURN1', mode: 'sandbox', traffic: 1 })
    const capture = () =>
      structuredClone(
        sim.state.aircraft
          .filter(a => a.state === 'PARKED_AT_STAND' && ((a as unknown as { turnPlan?: unknown[] }).turnPlan?.length ?? 0) > 0)
          .map(a => ({
            id: a.id,
            stage: a.rampStage,
            plan: (a as unknown as { turnPlan: { stage: string; seconds: number }[] }).turnPlan,
            turnaroundEnd: a.turnaroundEnd,
            targetDurationS: a.igom?.targetDurationS,
            routeClass: a.igom?.routeClass,
            sizeClass: a.igom?.sizeClass,
          }))
      )
    let at10: ReturnType<typeof capture> = []
    for (let i = 0; i < 40; i++) {
      sim.step(1)
      if (i === 9) at10 = capture()
    }
    expect(at10.length).toBeGreaterThan(0)
    expect(at10.every(a => a.routeClass && a.sizeClass && a.targetDurationS && a.plan.length > 0)).toBe(true)
    expect(at10.every(a => a.plan.reduce((sum, task) => sum + task.seconds, 0) <= a.targetDurationS!)).toBe(true)
    expect(sim.state.canRewind).toBe(true)
    expect(sim.rewind()).toBe(true)
    expect(sim.state.time).toBeCloseTo(10, 3)
    expect(capture()).toEqual(at10)
  })

  it('persists matchReport on modern saves and tolerates legacy saves missing stats.report', () => {
    const simA = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'SAVE-RPT1', mode: 'sandbox', traffic: 1 })
    const ac = simA.state.aircraft.find(a => simA.actions(a.id).includes('pushback'))
    if (ac) simA.command(ac.id, 'pushback')
    simA.step(16)
    const saved = JSON.parse(JSON.stringify(simA.exportSave!()))
    expect(saved.state.stats.report?.version).toBe(1)

    const simB = createSimulation(saved.options)
    expect(simB.loadSave!(saved)).toBe(true)
    expect(simB.state.stats.report?.decisions.length).toBe(saved.state.stats.report.decisions.length)
    expect(simB.state.stats.report?.totals.score).toBe(simB.state.stats.score)

    const legacy = structuredClone(saved)
    delete legacy.state.stats.report
    const simLegacy = createSimulation(legacy.options)
    expect(simLegacy.loadSave!(legacy)).toBe(true)
    expect(simLegacy.state.stats.report?.version).toBe(1)
    expect(simLegacy.state.stats.report?.flights.length).toBeGreaterThan(0)
    simLegacy.step(5)
    expect(simLegacy.state.time).toBeGreaterThan(simA.state.time)
    simA.dispose?.()
    simB.dispose?.()
    simLegacy.dispose?.()
  })

  it('E12: reports write failure when both IndexedDB and localStorage reject writes', async () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'SAVEFAIL', mode: 'shift', duration: 15 })
    sim.step(2)
    vi.stubGlobal('localStorage', {
      setItem: () => {
        throw new Error('QuotaExceededError')
      },
      getItem: () => null,
      removeItem: () => {},
    })
    expect(saveShift(sim, 'manual')).toBeNull()
    const res = await saveShiftSecure(sim, 'manual')
    expect(res.record).toBeNull()
    expect(res.encrypted).toBe(false)
    expect(res.error).toMatch(/Storage write failed/i)
    vi.unstubAllGlobals()
    sim.dispose?.()
  })
})
