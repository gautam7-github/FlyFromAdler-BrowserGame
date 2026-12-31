import React from 'react'
import { vi, describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import { enqueueArrival } from '../../src/model/ops/arrival-queue'
import { NM } from '../../src/model/flight/physics'
import { prefDefaults } from '../../src/controller/core'
import { Game } from '../../src/view/components/Game'
import { AlderStripRail } from '../../src/view/ui/AlderStripRail'
import { ArrivalQueuePanel } from '../../src/view/ui/ArrivalQueuePanel'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))

describe('ArrivalQueuePanel UI', () => {
  it('stays hidden when no aircraft are queued (cold start)', () => {
    const cold = createSimulation({ airport: 'ADLER', seed: 'UICOLDQ1', mode: 'sandbox', traffic: 0 })
    const html = renderToStaticMarkup(
      <ArrivalQueuePanel s={cold.state} selected="" onSelect={() => {}} />,
    )
    expect(html).toBe('')
  })

  it('renders per-runway FIFO rank order (#1 before #2), spacing, clearance, and TCAS badge', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UIAQ0001', mode: 'sandbox' })
    const s = sim.state
    const arrs = s.aircraft.filter(a => a.kind === 'arrival' && a.type !== 'H135' && a.type !== 'AW139' && a.type !== 'S92')
    const [first, second] = arrs
    first.runway = second.runway = '26R'
    first.distance = 11 * NM
    second.distance = 7 * NM
    first.fms = second.fms = { kind: 'INTERCEPT' }
    first.cleared = true
    first.state = second.state = 'APPROACH'
    second.tcas = {
      sl: 4,
      phase: 'TA',
      advisory: 'TA',
      targetVsFpm: 0,
      currentVsFpm: 0,
      reactAt: 0,
      lastSenseChangeAt: 0,
      inhibited: false,
    }
    enqueueArrival(s, first, '26R', 10)
    enqueueArrival(s, second, '26R', 20)

    const html = renderToStaticMarkup(
      <ArrivalQueuePanel s={s} selected={first.id} onSelect={() => {}} />,
    )
    expect(html).toContain('Arrival queue')
    expect(html).toContain('RWY 26R')
    expect(html).toContain('#1')
    expect(html).toContain('#2')
    expect(html).toContain('Lead')
    expect(html).toContain('min ')
    expect(html).toContain('CLR')
    expect(html).toContain('TA')
    expect(html).toContain('v3-aq-row-top')
    expect(html).toContain('v3-aq-row-bot')
    expect(html).toContain('v3-aq-ident')
    expect(html).toContain('v3-aq-badges')
    expect(html.indexOf(first.callsign)).toBeLessThan(html.indexOf(second.callsign))
  })

  it('renders aligned slots for all queue stages, TCAS RA, HOLD CLR, and missing aircraft metrics', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UIAQALL1', mode: 'sandbox' })
    const s = sim.state
    const arrs = s.aircraft.filter(a => a.kind === 'arrival' && !['H135', 'AW139', 'S92'].includes(a.type))
    const a1 = arrs[0]
    a1.runway = '26R'
    a1.distance = 12 * NM
    a1.cleared = true
    a1.fms = { kind: 'HOLD' }
    a1.state = 'APPROACH'
    a1.tcas = {
      sl: 4,
      phase: 'RA_ACTIVE',
      advisory: 'CLIMB',
      targetVsFpm: 1500,
      currentVsFpm: 1000,
      reactAt: 0,
      lastSenseChangeAt: 0,
      inhibited: false,
    }
    const base = {
      queuedAt: 1,
      runway: '26R',
      spacingNm: 3,
      requestedFafM: 15000,
      holdRequired: false,
      queueHold: false,
    }
    s.arrivalQueues = {
      '26R': [
        { ...base, rank: 1, aircraftId: a1.id, callsign: a1.callsign, stage: 'INTERCEPTING', queueHold: true },
        { ...base, rank: 2, aircraftId: 'MISSING-1', callsign: 'ALB200', stage: 'QUEUED', holdRequired: true },
        { ...base, rank: 3, aircraftId: 'MISSING-2', callsign: 'VLR300', stage: 'FINAL' },
        { ...base, rank: 4, aircraftId: 'MISSING-3', callsign: 'NRD400', stage: 'INTERCEPTING' },
        { ...base, rank: 5, aircraftId: 'MISSING-4', callsign: 'TRN500', stage: 'QUEUED' },
      ],
    }
    const html = renderToStaticMarkup(<ArrivalQueuePanel s={s} selected="" onSelect={() => {}} />)
    for (const token of ['HOLD CLR', 'RA', 'HOLD', 'FINAL', 'INT', 'QUEUE', 'Lead', 'min 3.0 NM', '—', '#5']) {
      expect(html).toContain(token)
    }
    expect(html).not.toContain('v3-aq-spacer')
    expect(html).not.toContain('v3-aq-metrics')
  })

  it('decouples ArrivalQueuePanel from AlderStripRail and mounts queue and radar on the left desk', () => {
    vi.stubGlobal('innerWidth', 1440)
    try {
      const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UIDECPL1', mode: 'sandbox' })
      const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135' && a.type !== 'AW139' && a.type !== 'S92')!
      arr.runway = '26R'
      arr.distance = 10 * NM
      arr.fms = { kind: 'INTERCEPT' }
      arr.state = 'APPROACH'
      enqueueArrival(sim.state, arr, '26R', 10)

      const noop = () => {}
      const stripHtml = renderToStaticMarkup(
        <AlderStripRail
          s={sim.state}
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
      expect(stripHtml).not.toContain('v3-aq')
      expect(stripHtml).not.toContain('Arrival queue')

      const gameHtml = renderToStaticMarkup(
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
      const leftIdx = gameHtml.indexOf('class="v3-left-desk"')
      const aqIdx = gameHtml.indexOf('class="v3-aq"')
      const radarIdx = gameHtml.indexOf('class="v3-radar-pane"')
      const mainIdx = gameHtml.indexOf('id="v3-field-region"')
      const rightIdx = gameHtml.indexOf('class="v3-right-desk"')
      const dockIdx = gameHtml.indexOf('v3-dock-host')
      const dockSlice = gameHtml.slice(dockIdx, gameHtml.indexOf('</section>', dockIdx))
      const leftSlice = gameHtml.slice(leftIdx, mainIdx)
      expect(leftIdx).toBeGreaterThan(-1)
      expect(aqIdx).toBeGreaterThan(leftIdx)
      expect(aqIdx).toBeLessThan(radarIdx)
      expect(radarIdx).toBeLessThan(mainIdx)
      expect(rightIdx).toBeGreaterThan(mainIdx)
      expect(dockIdx).toBeGreaterThan(rightIdx)
      expect(gameHtml).not.toContain('class="v3-control-pane"')
      // Left Desk hosts the dropdown view switcher (Queue/Timetable/Radio/Score & flow); Control Panel stays separate.
      expect(leftSlice).toContain('aria-label="Left desk view"')
      expect(leftSlice).toContain('aria-label="Live timetable"')
      expect(leftSlice).toContain('aria-label="Radio"')
      expect(gameHtml).not.toContain('>Flight control</button>')
      expect(dockSlice).not.toContain('Timetable')
      expect(dockSlice).not.toContain('Score &amp; flow')
    } finally {
      vi.unstubAllGlobals()
    }
  })

  it('lists unassigned fixed-wing arrivals as awaiting runway assignment and excludes helicopters', () => {
    vi.stubGlobal('innerWidth', 1440)
    try {
      const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UIAWAIT1', mode: 'sandbox' })
      sim.state.arrivalQueues = {}
      const jet = sim.state.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135' && a.type !== 'AW139' && a.type !== 'S92')!
      jet.runway = ''
      jet.state = 'APPROACH'
      jet.distance = 12 * NM
      const heli = { ...jet, id: 'heli-wait', callsign: 'HLI99', type: 'H135' as const, runway: '' }
      sim.state.aircraft = [jet, heli]
      const noop = () => {}
      const html = renderToStaticMarkup(
        <Game sim={sim} prefs={prefDefaults} setPrefs={noop} modal={null} openModal={noop} open={noop} notify={noop} end={noop} />,
      )
      expect(html).toContain('Awaiting runway assignment (1)')
      expect(html).toContain(jet.callsign)
      expect(html).not.toContain('No arrivals queued.')
      const awaitingIdx = html.indexOf('aria-label="Arrivals awaiting runway assignment"')
      const awaitingSlice = html.slice(awaitingIdx, html.indexOf('</div>', awaitingIdx + 40) + 6)
      expect(awaitingSlice).not.toContain('HLI99')
    } finally {
      vi.unstubAllGlobals()
    }
  })
})
