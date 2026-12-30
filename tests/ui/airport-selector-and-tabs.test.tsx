import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  if (typeof globalThis.Path2D === 'undefined') {
    vi.stubGlobal('Path2D', class {
      moveTo() {}
      lineTo() {}
      quadraticCurveTo() {}
      addPath() {}
    })
  }
})

import { prefDefaults } from '../../src/controller/core'
import { CustomiseAirports, Launch } from '../../src/view/components/Chrome'
import { AirportProfileDialog } from '../../src/view/ui/AirportProfileDialog'

describe('Airport selector and merged Airport/BYOA dialog', () => {
  it('shows ADLER and CEDAR selector on Launch, merges BYOA out of top nav, and keeps 1 primary CTA', () => {
    const html = renderToStaticMarkup(
      <Launch start={() => {}} prefs={prefDefaults} open={() => {}} selectedAirport="CEDAR" />,
    )
    expect(html).toContain('aria-label="Airport"')
    expect(html).toContain('>ADLER</button>')
    expect(html).toContain('>CEDAR</button>')
    // Top-right nav has Airport, History, Settings — no separate top-level BYOA nav button
    expect(html).not.toContain('class="ws-launch-nav-btn" data-tip="Bring your own airport"')
    expect(html).toContain('data-tip="Airport profile &amp; BYOA"')
    // Single primary CTA preserved
    expect((html.match(/class="primary\b/g) ?? []).length).toBe(1)
  })

  it('merges Airport profile and BYOA into one tabbed dialog with BYOA definition', () => {
    const byoa = (
      <CustomiseAirports activeAirport="CEDAR" onSelect={() => {}} onRegistryChange={() => {}} />
    )
    const onOverview = renderToStaticMarkup(
      <AirportProfileDialog airportId="CEDAR" initialTab="airport" byoaPanel={byoa} onClose={() => {}} />,
    )
    expect(onOverview).toContain('Cedar Quay Regional Airport (CEDAR)')
    expect(onOverview).toContain('role="tablist"')
    expect(onOverview).toContain('>Airport</button>')
    expect(onOverview).toContain('>BYOA</button>')

    const onByoa = renderToStaticMarkup(
      <AirportProfileDialog airportId="CEDAR" initialTab="byoa" byoaPanel={byoa} onClose={() => {}} />,
    )
    expect(onByoa).toContain('Bring your own airport')
    expect(onByoa).toContain('CEDAR')
    expect(onByoa).toContain('ADLER')
    // Neither built-in airport can be removed
    expect(onByoa).not.toContain('>Remove</button>')
  })
})
