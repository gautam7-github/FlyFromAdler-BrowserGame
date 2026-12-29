import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))

import { createSimulation } from '../../src/model'
import { defaults, prefDefaults } from '../../src/controller/core'
import {
  bearingLabel,
  evaluateDirectionGuard,
  evaluateModeGuard,
  evaluateSwapGuard,
  planSegregatedPreset,
  runwayStatusLabel,
  stripDisplayName,
} from '../../src/controller/runwayGuards'
import { Settings, WeatherPanel } from '../../src/view/components/Chrome'
import { AlderRunwayPanel } from '../../src/view/ui/AlderRunwayPanel'
import { AlderToolbar } from '../../src/view/ui/AlderToolbar'

describe('runwayGuards & unified Settings / Menu / Runway panel', () => {
  it('formats heading-neutral compass labels for E/W and N/S runways', () => {
    expect(bearingLabel(0)).toBe('Northbound')
    expect(bearingLabel(Math.PI / 2)).toBe('Eastbound')
    expect(bearingLabel(Math.PI)).toBe('Southbound')
    expect(bearingLabel((3 * Math.PI) / 2)).toBe('Westbound')

    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'UI-RWY-LBL' })
    const r = sim.state.runways[0]
    expect(stripDisplayName(r, 0)).toMatch(/^Runway 1 · /)
    expect(stripDisplayName(r, 0)).not.toMatch(/Northern|Southern/i)
    sim.dispose?.()
  })

  it('guards mode closing, dual MIX, swap blocks, and wet tailwind limits cleanly', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'UI-RWY-GRD' })
    const s = sim.state
    const r0 = s.runways[0]
    const r1 = s.runways[1]
    r0.active = 'MIX'
    r1.active = 'CLOSED'
    expect(evaluateModeGuard(s, r1, 'MIX').allowed).toBe(false)
    expect(evaluateModeGuard(s, r0, 'CLOSED').allowed).toBe(false)

    // Safe segregated preset opens CLOSED r1 before moving r0 out of MIX.
    const steps = planSegregatedPreset(s.runways)
    expect(steps[0]).toEqual({ runwayId: r1.id, mode: 'DEP' })
    expect(steps[1]).toEqual({ runwayId: r0.id, mode: 'ARR' })

    // Safe segregated preset bridges (MIX, ARR) and (DEP, ARR) without losing capacity.
    r0.active = 'MIX'
    r1.active = 'ARR'
    expect(planSegregatedPreset(s.runways)).toEqual([
      { runwayId: r1.id, mode: 'DEP' },
      { runwayId: r0.id, mode: 'ARR' },
    ])
    r0.active = 'DEP'
    r1.active = 'ARR'
    expect(planSegregatedPreset(s.runways)).toEqual([
      { runwayId: r0.id, mode: 'MIX' },
      { runwayId: r1.id, mode: 'DEP' },
      { runwayId: r0.id, mode: 'ARR' },
    ])

    // Tailwind limit tightens from 15 kt DRY to 10 kt non-DRY (for both direction and swap).
    s.aircraft.length = 0
    s.weather.surface = 'WET'
    r0.headwind = 12
    expect(evaluateDirectionGuard(s, r0, r0.reciprocal).allowed).toBe(false)
    expect(evaluateSwapGuard(s).allowed).toBe(false)
    s.weather.surface = 'DRY'
    expect(evaluateDirectionGuard(s, r0, r0.reciprocal).allowed).toBe(true)
    expect(evaluateSwapGuard(s).allowed).toBe(true)
    expect(runwayStatusLabel({ ...r1, active: 'CLOSED' })).toEqual({ text: 'Closed', tone: 'danger' })
    expect(runwayStatusLabel({ ...r0, active: 'ARR', status: 'LUAW' })).toEqual({ text: 'LUAW', tone: 'warn' })
    sim.dispose?.()
  })

  it('renders unified AlderRunwayPanel with metrics, status pills, presets, and All circuits control', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'UI-RWY-PNL' })
    const html = renderToStaticMarkup(
      <AlderRunwayPanel sim={sim} prefs={prefDefaults} setPrefs={vi.fn()} />,
    )
    expect(html).toContain('Receive arriving aircraft')
    expect(html).toContain('Swap direction')
    expect(html).toContain('Runway 1 · ')
    expect(html).toContain('HW ')
    expect(html).toContain('XW ')
    expect(html).toContain('TORA ')
    expect(html).toContain('LDA ')
    expect(html).toContain('All airfield light circuits')
    expect(html).toContain('safety stop-bars stay active')
    expect(html).not.toMatch(/Northern runway|Southern runway/)
    sim.dispose?.()
  })

  it('disambiguates Theme vs Airfield lights and hides Runways tab when no sim is running', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'UI-SET-1' })
    const activeHtml = renderToStaticMarkup(
      <Settings prefs={prefDefaults} set={vi.fn()} sim={sim} initialTab="runways" />,
    )
    expect(activeHtml).toContain('id="settings-tab-runways"')
    expect(activeHtml).toContain('Save shift now')
    expect(activeHtml).toContain('<span>Theme</span>')
    expect(activeHtml).not.toContain('aria-label="Lighting"')
    expect(activeHtml).toContain('Passphrase (0/')
    sim.dispose?.()

    const displayHtml = renderToStaticMarkup(
      <Settings prefs={prefDefaults} set={vi.fn()} initialTab="display" />,
    )
    expect(displayHtml).toContain('<span>Roof view</span>')
    expect(displayHtml).toContain('Exterior')
    expect(displayHtml).toContain('Cutaway')

    const launchHtml = renderToStaticMarkup(
      <Settings prefs={prefDefaults} set={vi.fn()} initialTab="runways" />,
    )
    expect(launchHtml).not.toContain('id="settings-tab-runways"')
    expect(launchHtml).toContain('id="settings-tab-display"')
  })

  it('wires Manage runways & lights jump button in WeatherPanel and removes duplicated light sliders', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'UI-WX-1' })
    const html = renderToStaticMarkup(
      <WeatherPanel sim={sim} notify={vi.fn()} onOpenRunways={vi.fn()} />,
    )
    expect(html).toContain('Manage runways &amp; lights')
    expect(html).not.toContain('All airfield light circuits')
    sim.dispose?.()
  })

  it('renders AlderToolbar with live runway summary and clean menu trigger', () => {
    const sim = createSimulation({ ...defaults, airport: 'ADLER', mode: 'sandbox', seed: 'UI-MENU-1' })
    const html = renderToStaticMarkup(
      <AlderToolbar
        s={sim.state}
        desk="BOTH"
        setDesk={vi.fn()}
        view="airport"
        showView={vi.fn()}
        paused={true}
        onPlay={vi.fn()}
        onPause={vi.fn()}
        togglePause={vi.fn()}
        speed={1}
        setSpeed={vi.fn()}
        canRewind={false}
        onRewind={vi.fn()}
        onOpen={vi.fn()}
        onFind={vi.fn()}
        onSave={vi.fn()}
        lastSavedAt={null}
        onAirportInfo={vi.fn()}
        onRunwayInfo={vi.fn()}
        onOpenRunways={vi.fn()}
        onLegend={vi.fn()}
        onResetLayout={vi.fn()}
        prefs={prefDefaults}
        setPrefs={vi.fn()}
        airsideCount={0}
        onFull={vi.fn()}
      />,
    )
    expect(html).toContain('aria-label="Menu"')
    expect(html).toContain('aria-label="Weather and runways"')
    expect(html).toContain('26R 26L')
    sim.dispose?.()
  })
})
