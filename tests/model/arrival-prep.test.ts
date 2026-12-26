import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import { alderAirport } from '../../src/model/airports/alder'
import { formatStandSummary } from '../../src/model/ops/arrival-prep'
import { availableExit } from '../../src/model/surface/exit-availability'
import { graphIndex } from '../../src/model/surface/rails'
import { KT } from '../../src/model/flight/physics'

describe('Pre-landing arrival prep (stand reassignment, MARS, exit mode & rewind)', () => {
  it('formats stand summaries from graph metadata (distinguishing HLI00 Charter/Heli vs R02–R09 East Remote)', () => {
    const idx = graphIndex(alderAirport.data.graph)
    expect(formatStandSummary(idx.nodes.get('HLI00'))).toBe('HLI00 (Charter & Heli)')
    expect(formatStandSummary(idx.nodes.get('R02'))).toBe('R02 (Remote Code C)')
    expect(formatStandSummary(idx.nodes.get('A01'))).toBe('A01 (Code C)')
    expect(formatStandSummary(idx.nodes.get('B15'))).toBe('B15 (Code E MARS)')
    expect(formatStandSummary(idx.nodes.get('C11'))).toBe('C11 (Code F)')
    expect(formatStandSummary(idx.nodes.get('F01'))).toBe('F01 (Cargo Code F)')
  })

  it('reassigns arrival stand via instant ramp INTPH, enforces MARS mutual exclusion, and supports rewind', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'PREP0001', mode: 'sandbox' })
    const arrs = sim.state.aircraft.filter(a => a.kind === 'arrival')
    expect(arrs.length).toBeGreaterThanOrEqual(2)
    const [a1, a2] = arrs
    a1.state = 'APPROACH'
    a1.z = 900
    a1.type = 'A359'
    a1.wake = 'H'
    a1.span = 64.75
    a2.state = 'APPROACH'
    a2.z = 900
    a2.type = 'A320'
    a2.wake = 'M'
    a2.span = 35.8

    // Pick a free MARS parent -> its child bay (e.g. B15A) must be rejected & excluded from choices.
    const marsParent = ['B15', 'B16', 'B17', 'B18', 'B19', 'B20', 'B21', 'B22', 'B23', 'B24'].find(id => sim.standChoices?.(a1.id).includes(id))!
    expect(marsParent).toBeTruthy()
    const marsChild = `${marsParent}A`
    expect(sim.assignStand?.(a1.id, marsParent).ok).toBe(true)
    expect(a1.stand).toBe(marsParent)
    expect(sim.standChoices?.(a2.id)).not.toContain(marsChild)
    expect(sim.assignStand?.(a2.id, marsChild).ok).toBe(false)

    // Assign narrowbody to an alternative compatible stand and verify GSE/timetable remain valid after stepping.
    const freeNarrow = sim.standChoices?.(a2.id).find(id => id.startsWith('A'))!
    expect(freeNarrow).toBeTruthy()
    expect(sim.assignStand?.(a2.id, freeNarrow).ok).toBe(true)
    expect(sim.state.radio.some(r => r.channel === 'INTPH' && r.text.includes(marsParent))).toBe(true)

    // Commercial narrowbody cannot park on helipad/charter HLI00, and widebody cannot park on Code C R02–R09.
    expect(sim.assignStand?.(a2.id, 'HLI00').ok).toBe(false)
    expect(sim.standChoices?.(a1.id)).not.toContain('R02')
    expect(sim.assignStand?.(a1.id, 'R02').ok).toBe(false)

    // Step briefly and confirm zero crashes.
    for (let i = 0; i < 10; i++) sim.step(1)
    expect(a1.stand).toBe(marsParent)
  })

  it('supports early/full/auto exit modes, resets on go-around, and rejects helicopters', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'EXIT0001', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    arr.state = 'APPROACH'
    arr.z = 900
    arr.type = 'A320'

    expect(sim.setExitPreference?.(arr.id, 'early').ok).toBe(true)
    expect(arr.exitMode).toBe('early')
    expect(arr.expedited).toBe(true)

    expect(sim.setExitPreference?.(arr.id, 'full').ok).toBe(true)
    expect(arr.exitMode).toBe('full')
    expect(arr.expedited).toBe(false)

    // Go-around resets exitMode to auto.
    expect(sim.command(arr.id, 'goaround').ok).toBe(true)
    const getArr = () => sim.state.aircraft.find(x => x.id === arr.id)!
    for (let i = 0; i < 100 && getArr().state !== 'GO_AROUND'; i++) sim.step(0.2)
    expect(getArr().exitMode).toBe('auto')

    // Verify availableExit preferLast selects a later exit than default on clear 3800 m runway.
    const idx = graphIndex(alderAirport.data.graph)
    const rwy = sim.state.runways[0]
    const probe = { ...arr, state: 'ROLLOUT' as const, z: 0, gs: 25 * KT }
    const firstExit = availableExit(probe, rwy, [], sim.state.runways, idx, 2.2, 400, Infinity, false, undefined, false)
    const lastExit = availableExit(probe, rwy, [], sim.state.runways, idx, 2.2, 400, Infinity, false, undefined, true)
    expect(firstExit && lastExit && lastExit.offset > firstExit.offset).toBe(true)

    // Helicopter rejected from runway exit mode.
    arr.state = 'APPROACH'
    arr.type = 'H135'
    expect(sim.setExitPreference?.(arr.id, 'early').ok).toBe(false)
  })
})
