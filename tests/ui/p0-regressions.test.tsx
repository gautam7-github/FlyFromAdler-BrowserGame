import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import { createPreStagedTestSimulation, type Aircraft } from '../../src/model'
import { defaults, urgent } from '../../src/controller/core'
import { shouldTogglePauseOnSpace } from '../../src/view/components/Game'
import { AlderStripRail } from '../../src/view/ui/AlderStripRail'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))

const noop = () => {}

describe('V3 Page-97 P0 regressions', () => {
  it('E02/B01: keeps READY_FOR_PUSHBACK aircraft visible and counted even when parked=false', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'P0PUSH01', traffic: 1 })
    const template = sim.state.aircraft[0]
    const pushReady: Aircraft = {
      ...template,
      id: 'ac-push-ready',
      callsign: 'ALD901',
      kind: 'departure',
      state: 'PARKED_AT_STAND',
      rampStage: 'READY_FOR_PUSHBACK',
      stand: 'A01',
      pending: null,
      emergency: '',
      tcas: undefined,
      z: 0,
      gs: 0,
    }
    const state = {
      ...sim.state,
      aircraft: [pushReady],
    }
    const ready = new Set(urgent(state, id => (id === pushReady.id ? ['pushback'] : [])).map(a => a.id))
    expect(ready.has('ac-push-ready')).toBe(true)

    const html = renderToStaticMarkup(
      <AlderStripRail
        s={state}
        selected=""
        desk="BOTH"
        ready={ready}
        parked={false}
        toggleRamp={noop}
        pin={false}
        togglePin={noop}
        choose={noop}
        onLocate={noop}
        onNext={noop}
      />,
    )
    expect(html).toContain('ALD901')
    expect(html).toContain('Needs action (1)')

    // W5: direct rampStage exemption holds even if ready set is empty.
    const directHtml = renderToStaticMarkup(
      <AlderStripRail
        s={state}
        selected=""
        desk="BOTH"
        ready={new Set()}
        parked={false}
        toggleRamp={noop}
        pin={false}
        togglePin={noop}
        choose={noop}
        onLocate={noop}
        onNext={noop}
      />,
    )
    expect(directHtml).toContain('ALD901')
    sim.dispose?.()
  })

  it('E08/D01: never drops TCAS TA/RA or emergency flights behind pagination or default filter', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'P0TCAS01', traffic: 1 })
    const base = sim.state.aircraft[0]
    const fillers: Aircraft[] = Array.from({ length: 10 }, (_, idx) => ({
      ...base,
      id: `ac-fill-${idx}`,
      callsign: `FIL${100 + idx}`,
      kind: 'departure',
      state: 'HOLD_SHORT',
      pending: 'lineup',
      emergency: '',
      tcas: undefined,
      since: idx,
      z: 0,
    }))
    const tcasFlight: Aircraft = {
      ...base,
      id: 'ac-tcas-ra',
      callsign: 'MAY999',
      kind: 'arrival',
      state: 'APPROACH',
      pending: null,
      emergency: '',
      tcas: {
        sl: 4,
        phase: 'RA_ACTIVE',
        advisory: 'CLIMB',
        intruderId: 'ac-fill-0',
        intruderCallsign: 'FIL100',
        targetVsFpm: 1500,
        currentVsFpm: 1500,
        reactAt: 0,
        lastSenseChangeAt: 0,
        inhibited: false,
      },
      since: 99,
      z: 900,
    }
    const rolloutFlight: Aircraft = {
      ...base,
      id: 'ac-rollout',
      callsign: 'ROL777',
      kind: 'arrival',
      state: 'ROLLOUT',
      pending: null,
      emergency: '',
      tcas: undefined,
      since: 101,
      z: 0,
    }
    const state = {
      ...sim.state,
      aircraft: [...fillers, tcasFlight, rolloutFlight],
    }
    const html = renderToStaticMarkup(
      <AlderStripRail
        s={state}
        selected=""
        desk="BOTH"
        ready={new Set()}
        parked={false}
        toggleRamp={noop}
        pin={false}
        togglePin={noop}
        choose={noop}
        onLocate={noop}
        onNext={noop}
      />,
    )
    expect(html).toContain('MAY999')
    expect(html).toContain('ROL777')
    sim.dispose?.()
  })

  it('E17: yields Spacebar pause shortcut to all native and ARIA interactive controls', () => {
    const blockedTargets = [
      { tagName: 'BUTTON' },
      { tagName: 'A' },
      { tagName: 'SUMMARY' },
      { tagName: 'TEXTAREA' },
      { tagName: 'SELECT' },
      { tagName: 'INPUT', type: 'checkbox' },
      { tagName: 'INPUT', type: 'radio' },
      { tagName: 'INPUT', type: 'range' },
      { tagName: 'INPUT', type: 'text' },
      { tagName: 'DIV', role: 'button' },
      { tagName: 'DIV', role: 'tab' },
      { tagName: 'DIV', role: 'menuitem' },
      { tagName: 'DIV', role: 'switch' },
      { tagName: 'DIV', role: 'slider' },
      { tagName: 'DIV', role: 'checkbox' },
      { tagName: 'DIV', role: 'radio' },
      { tagName: 'DIV', role: 'option' },
      { tagName: 'SPAN', closest: () => ({ tagName: 'BUTTON' }) },
      { tagName: 'DIV', isContentEditable: true },
    ]
    for (const target of blockedTargets) {
      expect(shouldTogglePauseOnSpace({ code: 'Space', key: ' ', target }, false)).toBe(false)
    }
    expect(shouldTogglePauseOnSpace({ code: 'Space', key: ' ', target: { tagName: 'CANVAS' } }, false)).toBe(true)
    expect(shouldTogglePauseOnSpace({ code: 'Space', key: ' ', target: { tagName: 'BODY' } }, false)).toBe(true)
    expect(shouldTogglePauseOnSpace({ code: 'Space', key: ' ', target: { tagName: 'CANVAS' } }, true)).toBe(false)
  })
})
