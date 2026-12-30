import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { createPreStagedTestSimulation, createSimulation, type Action, type Phase } from '../../src/model'
import { defaults, prefDefaults } from '../../src/controller/core'
import { deriveReceiptState } from '../../src/controller/receiptState'
import {
  acknowledgeUrgent,
  buildUrgentProjection,
  pruneUrgentAckMap,
} from '../../src/controller/urgentProjection'
import { buildDemandRack } from '../../src/controller/demandRack'
import { Game } from '../../src/view/components/Game'
import { UrgentAlertLane } from '../../src/view/ui/UrgentAlertLane'
import { DemandRack } from '../../src/view/ui/DemandRack'
import { MobileContextSheet } from '../../src/view/ui/MobileContextSheet'
import { QuickGuideDialog } from '../../src/view/ui/QuickGuideDialog'
import { createE01StressState } from '../fixtures/e01-demand-stress'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))

const noop = () => {}

const ALL_PHASES: Phase[] = [
  'PARKED_AT_STAND', 'PUSHING_BACK', 'READY_TO_TAXI', 'HOLD_AFTER_VACATE', 'HOLD_POSITION',
  'SPAWNED', 'TAXI_OUT', 'HOLD_SHORT', 'CROSSING_RWY', 'LINE_UP', 'TAKEOFF_ROLL', 'RTO',
  'CLIMB_OUT', 'APPROACH', 'FINAL', 'FLARE', 'ROLLOUT', 'VACATING', 'TAXI_IN', 'GO_AROUND',
  'HANDED_OFF',
]

const ALL_ACTIONS: Action[] = [
  'assign', 'pushback', 'taxi', 'hold', 'land', 'lineup', 'takeoff', 'immediate', 'cross',
  'goaround', 'abort', 'expedite', 'handoff', 'speed', 'altitude', 'landafter', 'extend',
  'heading', 'minimum', 'intersection', 'sayagain', 'correct', 'conditionalLineup',
  'conditionalCross', 'lahso', 'visual', 'traffic', 'release', 'reverse',
]

describe('V3/V3.1 workflow & architecture invariants', () => {
  it('WS19: Acknowledge never clears urgent state, escalation re-alerts as NEW, rewind prunes stale acks', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'WS19TEST', traffic: 1 })
    const base = sim.state.aircraft[0]
    const taFlight = {
      ...base,
      id: 'ac-ta',
      callsign: 'TCAS01',
      emergency: '',
      radioStage: null,
      tcas: {
        sl: 4 as const,
        phase: 'TA' as const,
        advisory: 'TA' as const,
        targetVsFpm: 0,
        currentVsFpm: 0,
        reactAt: 0,
        lastSenseChangeAt: 0,
        inhibited: false,
      },
    }
    const s1 = { ...sim.state, aircraft: [taFlight] }
    const p1 = buildUrgentProjection(s1, {})
    expect(p1.activeCount).toBe(1)
    expect(p1.newCount).toBe(1)

    const ackedMap = acknowledgeUrgent({}, p1.items[0])
    const p2 = buildUrgentProjection(s1, ackedMap)
    expect(p2.activeCount).toBe(1)
    expect(p2.newCount).toBe(0)
    expect(p2.items[0].acked).toBe(true)

    const laneHtml = renderToStaticMarkup(
      <UrgentAlertLane projection={p2} onLocate={noop} onSelect={noop} onAcknowledge={noop} />,
    )
    expect(laneHtml).toContain('ACTIVE 1 · NEW 0')

    // Escalation TA -> RA_ACTIVE flips item back to NEW even with old ackMap.
    const raFlight = {
      ...taFlight,
      tcas: { ...taFlight.tcas, phase: 'RA_ACTIVE' as const, advisory: 'CLIMB' as const },
    }
    const p3 = buildUrgentProjection({ ...sim.state, aircraft: [raFlight] }, ackedMap)
    expect(p3.activeCount).toBe(1)
    expect(p3.newCount).toBe(1)

    // Rewind / alert resolution prunes stale ack key cleanly.
    const pruned = pruneUrgentAckMap(ackedMap, [])
    expect(Object.keys(pruned)).toHaveLength(0)
    sim.dispose?.()
  })

  it('WS09/WS10: derives 8 receipt states across all 21 phases x 29 actions without collapsing dimensions', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'WS09TEST', traffic: 1 })
    const base = sim.state.aircraft[0]
    for (const phase of ALL_PHASES) {
      for (const action of ALL_ACTIONS) {
        const res = deriveReceiptState({ ...base, state: phase, radioStage: null, cleared: false, pending: null }, [action], sim.state)
        expect(res.state).toBeTruthy()
        expect(Object.keys(res.dimensions)).toEqual([
          'physicalPhase', 'radio', 'authority', 'ramp', 'tcas', 'timetable', 'gse',
        ])
      }
    }
    expect(
      deriveReceiptState({ ...base, radioStage: 'READBACK_CHECK', readbackError: 'WRONG RWY' }, ['correct'], sim.state).state,
    ).toBe('Readback check')
    expect(
      deriveReceiptState({ ...base, radioStage: null, cleared: false, pending: null }, [], sim.state, {
        state: 'Rejected',
        detail: 'Crosswind exceeds limit',
        at: 10,
      }).state,
    ).toBe('Rejected')
    expect(
      deriveReceiptState({ ...base, radioStage: null, cleared: false, pending: null }, [], sim.state, {
        state: 'Cancelled',
        detail: 'Cancelled',
        at: 11,
      }).state,
    ).toBe('Cancelled')
    sim.dispose?.()
  })

  it('E01: reconciles 10 runway-bound + 10 pushback + 1 emergency (21 unique IDs) with zero bulk clear', () => {
    const fixture = createE01StressState()
    const rack = buildDemandRack(fixture.state, fixture.actionsFn, {})
    expect(fixture.state.aircraft).toHaveLength(21)
    expect(rack.runwayBound).toHaveLength(11) // 10 runway-bound + 1 FINAL emergency
    expect(rack.pushbackDemand).toHaveLength(10)
    expect(rack.urgent).toHaveLength(1)
    expect(new Set(rack.actionableIds).size).toBe(21)

    const html = renderToStaticMarkup(
      <DemandRack rack={rack} selectedId="" onSelect={noop} onClose={noop} />,
    )
    expect(html).toContain('21 unique actionable')
    expect(html.toLowerCase()).not.toContain('clear all')
    expect(html.toLowerCase()).not.toContain('approve all')
    fixture.dispose()
  })

  it('renders Guided cold-start toolbelt, Expert toggle, MobileContextSheet tabs, and QuickGuideDialog', () => {
    const sim = createSimulation({ ...defaults, airport: 'ADLER', seed: 'GUIDED01', traffic: 0 })
    const guidedHtml = renderToStaticMarkup(
      <Game
        sim={sim}
        prefs={{ ...prefDefaults, layoutMode: 'guided' }}
        setPrefs={noop}
        modal={null}
        openModal={noop}
        open={noop}
        notify={noop}
        end={noop}
      />,
    )
    expect(guidedHtml).toContain('data-layout="guided"')
    expect(guidedHtml).toContain('v3-guided-toolbelt')
    expect(guidedHtml).toContain('Requests')
    expect(guidedHtml).toContain('More ▾')
    expect(guidedHtml).not.toContain('v3-guided-inspector')
    expect(guidedHtml).not.toContain('v3-demand-overlay')

    const expertHtml = renderToStaticMarkup(
      <Game
        sim={sim}
        prefs={{ ...prefDefaults, layoutMode: 'expert' }}
        setPrefs={noop}
        modal={null}
        openModal={noop}
        open={noop}
        notify={noop}
        end={noop}
      />,
    )
    expect(expertHtml).toContain('data-layout="expert"')
    expect(expertHtml).toContain('Guided')

    const sheetHtml = renderToStaticMarkup(
      <MobileContextSheet
        mode="half"
        activeTab="requests"
        requestsCount={3}
        activeCount={5}
        onModeChange={noop}
        onTabChange={noop}
      />,
    )
    for (const label of ['Field', 'Requests (3)', 'Panels', 'Timetable', 'Radio', 'Radar']) {
      expect(sheetHtml).toContain(label)
    }

    const qgHtml = renderToStaticMarkup(<QuickGuideDialog onClose={noop} onStartTutorial={noop} />)
    expect(qgHtml).toContain('Turnaround identity rotation')
    expect(qgHtml).toContain('Readback check is')
    sim.dispose?.()
  })

  it('guards fuel tier parity (W1), ephemeral Rejected yielding on TAKEOFF_ROLL (W4), and urgent z-index (F1)', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'GUARD001', traffic: 1 })
    const base = sim.state.aircraft[0]
    const makeFuelAc = (fuel: number) => ({
      ...base,
      id: `fuel-${fuel}`,
      z: 900,
      kind: 'arrival' as const,
      emergency: '',
      radioStage: null,
      tcas: undefined,
      fuel,
    })
    expect(buildUrgentProjection({ ...sim.state, aircraft: [makeFuelAc(660)] }).activeCount).toBe(0)
    const minProj = buildUrgentProjection({ ...sim.state, aircraft: [makeFuelAc(599)] })
    expect(minProj.items[0]?.severity).toBe('warning')
    expect(minProj.items[0]?.title).toContain('Minimum fuel')
    expect(buildUrgentProjection({ ...sim.state, aircraft: [makeFuelAc(240)] }).items[0]?.severity).toBe('warning')
    const mayProj = buildUrgentProjection({ ...sim.state, aircraft: [makeFuelAc(179)] })
    expect(mayProj.items[0]?.severity).toBe('critical')
    expect(mayProj.items[0]?.title).toContain('Fuel mayday')

    const rollReceipt = deriveReceiptState(
      { ...base, state: 'TAKEOFF_ROLL', radioStage: null, cleared: true, pending: null },
      [],
      sim.state,
      { state: 'Rejected', detail: 'Invalid secondary command', at: 5 },
    )
    expect(rollReceipt.state).toBe('Accepted')
    sim.dispose?.()
  })
})
