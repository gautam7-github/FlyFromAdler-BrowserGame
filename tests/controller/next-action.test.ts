import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation } from '../../src/model'
import { NM } from '../../src/model/flight/physics'
import { resolveStripNextAction } from '../../src/controller/nextAction'

describe('nextAction', () => {
  it('prioritizes READBACK_CHECK correction over regular clearances', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'NEXTA1' })
    const a = sim.state.aircraft.find(x => x.kind === 'arrival')!
    a.radioStage = 'READBACK_CHECK'
    a.readbackError = 'wrong runway'
    const spec = resolveStripNextAction(sim.state, a, ['land', 'correct', 'sayagain'])
    expect(spec?.action).toBe('correct')
    expect(spec?.tone).toBe('caution')
    expect(spec?.disabled).toBeFalsy()
  })

  it('never guesses a runway for unassigned fixed-wing arrivals', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'NEXTA2' })
    const a = sim.state.aircraft.find(x => x.kind === 'arrival')!
    a.runway = ''
    a.state = 'APPROACH'
    const spec = resolveStripNextAction(sim.state, a, ['assign'])
    expect(spec?.action).toBe('pick_runway')
    expect(spec?.label).toBe('RWY')
  })

  it('blocks duplicate submission while command is pending', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'NEXTA3' })
    const a = sim.state.aircraft[0]
    a.pending = 'pushback'
    const spec = resolveStripNextAction(sim.state, a, ['pushback'])
    expect(spec?.disabled).toBe(true)
    expect(spec?.label).toBe('Queued')
  })

  it('flags close-in go-around for confirmation instead of immediate abort', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'NEXTA4' })
    const a = sim.state.aircraft.find(x => x.kind === 'arrival')!
    a.cleared = true
    a.state = 'FINAL'
    a.distance = 0.8 * NM
    const spec = resolveStripNextAction(sim.state, a, ['goaround'])
    expect(spec?.action).toBe('goaround')
    expect(spec?.needsConfirm).toBe(true)
  })

  it('disables 1-click runway command when runwayVeto rejects a CLOSED runway', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'NEXTA5' })
    const a = sim.state.aircraft.find(x => x.kind === 'arrival')!
    const rwy = sim.state.runways[0]
    a.runway = rwy.id
    rwy.active = 'CLOSED'
    const spec = resolveStripNextAction(sim.state, a, ['land'])
    expect(spec?.disabled).toBe(true)
    expect(spec?.disabledReason?.toLowerCase()).toContain('closed')
  })
})
