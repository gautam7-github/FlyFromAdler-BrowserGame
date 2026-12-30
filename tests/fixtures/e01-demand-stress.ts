import { createPreStagedTestSimulation } from '../../src/model'
import type { Action, Aircraft, SimState } from '../../src/model/types'
import { defaults } from '../../src/controller/core'

/**
 * Test-only E01 demand-stress fixture:
 * 10 runway-bound + 10 pushback-ready + 1 emergency = 21 unique aircraft IDs.
 * Never imported from src/.
 */
export function createE01StressState(): {
  state: SimState
  actionsFn: (id: string) => Action[]
  dispose: () => void
} {
  const sim = createPreStagedTestSimulation({
    ...defaults,
    airport: 'ADLER',
    seed: 'E01STRES',
    traffic: 1,
  })
  const base = sim.state.aircraft[0]
  const runwayBound: Aircraft[] = Array.from({ length: 10 }, (_, idx) => ({
    ...base,
    id: `e01-rwy-${idx}`,
    callsign: `E01R${String(idx + 1).padStart(2, '0')}`,
    kind: idx % 2 === 0 ? 'arrival' : 'departure',
    state: idx % 2 === 0 ? 'APPROACH' : 'HOLD_SHORT',
    runway: idx % 2 === 0 ? '26R' : '26L',
    cleared: false,
    pending: null,
    emergency: '',
    tcas: undefined,
    radioStage: null,
    stand: '',
    z: idx % 2 === 0 ? 900 + idx * 100 : 0,
    distance: idx % 2 === 0 ? (6 + idx) * 1852 : 0,
    since: idx,
  }))
  const pushbackReady: Aircraft[] = Array.from({ length: 10 }, (_, idx) => ({
    ...base,
    id: `e01-push-${idx}`,
    callsign: `E01P${String(idx + 1).padStart(2, '0')}`,
    kind: 'departure',
    state: 'PARKED_AT_STAND',
    rampStage: 'READY_FOR_PUSHBACK',
    stand: `A${String(idx + 1).padStart(2, '0')}`,
    runway: '26L',
    cleared: false,
    pending: null,
    emergency: '',
    tcas: undefined,
    radioStage: null,
    z: 0,
    distance: 0,
    since: 100 + idx,
  }))
  const emergency: Aircraft = {
    ...base,
    id: 'e01-emerg-0',
    callsign: 'MAY001',
    kind: 'arrival',
    state: 'FINAL',
    runway: '26R',
    cleared: false,
    pending: null,
    emergency: 'Engine fire',
    priority: true,
    tcas: undefined,
    radioStage: null,
    z: 450,
    distance: 4 * 1852,
    since: 200,
  }

  const aircraft = [...runwayBound, ...pushbackReady, emergency]
  const state: SimState = { ...sim.state, aircraft }
  const actionsFn = (id: string): Action[] => {
    const a = aircraft.find(q => q.id === id)
    if (!a) return []
    if (a.state === 'PARKED_AT_STAND' && a.rampStage === 'READY_FOR_PUSHBACK') return ['pushback']
    if (a.state === 'APPROACH' || a.state === 'FINAL') return ['land', 'goaround']
    if (a.state === 'HOLD_SHORT') return ['lineup']
    return []
  }

  return { state, actionsFn, dispose: () => sim.dispose?.() }
}
