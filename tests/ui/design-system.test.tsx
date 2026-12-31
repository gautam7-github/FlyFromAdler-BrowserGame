import fs from 'node:fs'
import path from 'node:path'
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
import { Segment } from '../../src/view/components/Chrome'
import { CardGrid, TabGroup, WorkstationCard } from '../../src/view/ui/primitives'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const STYLES_DIR = path.join(ROOT, 'src', 'view', 'styles')

describe('Design system contracts', () => {
  it('renders the canonical tab group structure matching the flight control dock', () => {
    const html = renderToStaticMarkup(
      <TabGroup
        label="Example sections"
        value="one"
        onChange={() => {}}
        tabs={[
          { id: 'one', label: 'One', tabId: 'tab-one', controls: 'panel-one' },
          { id: 'two', label: 'Two', tabId: 'tab-two', controls: 'panel-two' },
        ]}
      />,
    )
    expect(html).toContain('class="mac-tab-track"')
    expect(html).toContain('role="tablist"')
    expect(html).toContain('aria-label="Example sections"')
    expect(html).toContain('role="tab"')
    expect(html).toContain('id="tab-one"')
    expect(html).toContain('aria-controls="panel-one"')
    expect(html).toContain('class="mac-tab-btn active"')
    expect(html).toContain('aria-selected="true"')
    expect(html.match(/class="mac-tab-btn/g)?.length).toBe(2)
  })

  it('renders segmented controls through the same mac-tab track classes', () => {
    const html = renderToStaticMarkup(
      <Segment
        label="Mode"
        value="shift"
        choices={[
          ['shift', 'Shift'],
          ['endless', 'Endless'],
        ]}
        onChange={() => {}}
      />,
    )
    expect(html).toContain('mac-tab-track mac-tab-track-fill')
    expect(html).toContain('role="group"')
    expect(html).toContain('class="mac-tab-btn active"')
    expect(html).toContain('aria-pressed="true"')
    expect(html).not.toContain('role="tab"')
  })

  it('keeps legacy tab and segment selectors out of the active design CSS', () => {
    const legacy = [
      '.v3-dock-tab',
      '.v3-ap-tab-btn',
      '.v3-settings-tab',
      '.v3-ws-tab-ul',
      '.v3-ws-tab-group',
      '.v3-seg-wrap',
      '.v3-seg-btn',
      '.ws-wx-seg',
    ]
    const files = [
      'alder-v3.css',
      'design-system.css',
      'airport-profile.css',
      'workstation.css',
      'aerolight-menus.css',
      'gx-launch.css',
    ]
    for (const file of files) {
      const css = fs.readFileSync(path.join(STYLES_DIR, file), 'utf8')
      for (const selector of legacy) {
        const pattern = new RegExp(selector.replace('.', '\\.') + '(?![\\w-])')
        expect(css, `${file} still defines ${selector}`).not.toMatch(pattern)
      }
    }
    const canonical = fs.readFileSync(path.join(STYLES_DIR, 'design-system.css'), 'utf8')
    expect(canonical).toContain('.mac-tab-track')
    expect(canonical).toContain('.mac-tab-btn')
    expect(canonical).toContain('.mac-tab-panels')
    expect(canonical).toContain('.mac-tab-panel')
    expect(canonical).not.toContain('!important')
  })

  it('renders canonical 5-slot WorkstationCard inside equal-height CardGrid', () => {
    const html = renderToStaticMarkup(
      <CardGrid columns={2}>
        <WorkstationCard
          density="compact"
          tone="ok"
          title="All runways"
          meta="HW 11 kt"
          footer={<span>Ready</span>}
        >
          <span>26R ARR</span>
        </WorkstationCard>
      </CardGrid>,
    )
    expect(html).toContain('ws-card-grid cols-2')
    expect(html).toContain('data-density="compact"')
    expect(html).toContain('data-tone="ok"')
    expect(html).toContain('ws-card-title')
    expect(html).toContain('ws-card-body')
    expect(html).toContain('ws-card-meta')
    expect(html).toContain('ws-card-footer')
  })

  it('imports the canonical design system stylesheet after the shell stylesheet', () => {
    const main = fs.readFileSync(path.join(ROOT, 'src', 'main.tsx'), 'utf8')
    const shell = main.indexOf("import './view/styles/alder-v3.css'")
    const design = main.indexOf("import './view/styles/design-system.css'")
    expect(shell).toBeGreaterThan(-1)
    expect(design).toBeGreaterThan(shell)
  })
})
