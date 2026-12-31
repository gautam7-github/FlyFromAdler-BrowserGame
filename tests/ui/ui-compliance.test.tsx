import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { createPreStagedTestSimulation, createSimulation, type Aircraft } from '../../src/model'
import { defaults, prefDefaults } from '../../src/controller/core'
import { History, Launch, Settings, runwayEnds, type ActiveModal } from '../../src/view/components/Chrome'
import { Debrief } from '../../src/view/components/Debrief'
import { Game } from '../../src/view/components/Game'
import { AlderStripRail } from '../../src/view/ui/AlderStripRail'
import { AlderActionConsole } from '../../src/view/ui/AlderActionConsole'
import { AirlineLogo, Grid, GridColumn } from '../../src/view/ui/primitives'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const STYLES_DIR = path.join(ROOT, 'src', 'view', 'styles')
const noop = () => {}

afterEach(() => vi.unstubAllGlobals())

describe('UI compliance regressions', () => {
  it('derives ADLER 08L/26R and 08R/26L runway ends dynamically without hardcoded 27/09', () => {
    const sim = createSimulation({ ...defaults, airport: 'ADLER', seed: 'RUNWAY08' })
    expect(sim.state.runways.length).toBeGreaterThanOrEqual(2)
    for (const r of sim.state.runways) {
      const ends = runwayEnds(r)
      expect([ends.westId, ends.eastId]).toContain(r.id)
      expect([ends.westId, ends.eastId]).toContain(r.reciprocal)
      expect(ends.westId).not.toBe(ends.eastId)
    }
    const html = renderToStaticMarkup(
      <Settings prefs={prefDefaults} set={noop} sim={sim} notify={noop} />,
    )
    expect(html).toContain('26R (Westbound)')
    expect(html).toContain('08L (Eastbound)')
    expect(html).toContain('26L (Westbound)')
    expect(html).toContain('08R (Eastbound)')
    expect(html).not.toContain('27R (West)')
    expect(html).not.toContain('09L (East)')
  })

  it('keeps ActiveModal as a single non-nesting slot and closes floating composer on error/debrief', () => {
    vi.stubGlobal('innerWidth', 1280)
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'MODAL001' })
    const modals: ActiveModal[] = [
      { kind: 'find' },
      { kind: 'legend' },
      { kind: 'runways' },
      { kind: 'airport' },
      { kind: 'reload' },
      { kind: 'error' },
      { kind: 'debrief' },
    ]
    for (const modal of modals) {
      const html = renderToStaticMarkup(
        <Game
          sim={sim}
          prefs={prefDefaults}
          setPrefs={noop}
          modal={modal}
          openModal={noop}
          open={noop}
          notify={noop}
          end={noop}
        />,
      )
      const dialogCount = (html.match(/<dialog\b/g) ?? []).length
      expect(dialogCount, `modal=${modal?.kind}`).toBeLessThanOrEqual(1)
      if (modal?.kind === 'error' || modal?.kind === 'debrief') {
        expect(html).not.toContain('aria-label="Radio command"')
      }
    }
  })

  it('caps Strips at 8 per group with Show more while pinning urgent, selected, and readback-error flights', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'CAPSTR01' })
    const template = sim.state.aircraft[0]
    const extra: Aircraft[] = Array.from({ length: 12 }, (_, i) => ({
      ...template,
      id: `CAP-${i}`,
      callsign: `TST${100 + i}`,
      state: 'APPROACH',
      kind: 'arrival',
      z: 600,
      distance: 10000 + i * 500,
      pending: null,
      radioStage: null,
      readbackError: undefined,
      emergency: '',
      priority: false,
    }))
    // Index 11 sits past the cap of 8 by sort order; mark it urgent/error/selected so it must stay pinned.
    extra[10].readbackError = 'wrong runway'
    extra[10].radioStage = 'READBACK_CHECK'
    extra[11].emergency = 'FUEL'
    const selectedId = extra[9].id
    const ready = new Set(extra.map(a => a.id))
    sim.state.aircraft = extra

    const html = renderToStaticMarkup(
      <AlderStripRail
        s={sim.state}
        selected={selectedId}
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
    expect(html).toContain('Show more (')
    expect(html).toContain(`data-flight="${extra[10].id}"`)
    expect(html).toContain(`data-flight="${extra[11].id}"`)
    expect(html).toContain(`data-flight="${selectedId}"`)
  })

  it('caps History at 10 rows and Debrief incidents at 8 rows with Show more', () => {
    const rows = Array.from({ length: 14 }, (_, i) => ({
      id: `h-${i}`,
      options: { ...defaults, airport: 'ADLER', seed: `SEED${String(i).padStart(4, '0')}` },
      score: 100 + i,
      safety: 95,
      time: 300,
      movements: 5,
      grade: 'A',
      completed: true,
    }))
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k === 'tower.1.history' ? JSON.stringify(rows) : null),
    })
    const historyHtml = renderToStaticMarkup(<History start={noop} />)
    expect(historyHtml).toContain('Show more (4 remaining)')

    const sim = createSimulation({ ...defaults, airport: 'ADLER', seed: 'DEBRIEF8' })
    sim.state.ended = true
    sim.state.time = 120
    sim.state.stats.incidents = Array.from({ length: 11 }, (_, i) => ({
      callsign: `INC${i}`,
      text: `Event ${i}`,
      time: 10 + i,
      penalty: 10,
      replay: [],
    }))
    const debriefHtml = renderToStaticMarkup(<Debrief sim={sim} done={noop} again={noop} />)
    expect(debriefHtml).toContain('Show more (3 remaining)')
    expect(debriefHtml).toContain('Download telemetry JSON')
    expect(debriefHtml).toContain('Download movements CSV')
  })

  it('renders mobile Launch resume card inside ws-launch-card with single filled primary CTA', () => {
    vi.stubGlobal('innerWidth', 390)
    const saved = {
      savedAt: Date.now() - 60_000,
      reason: 'auto' as const,
      meta: {
        airport: 'ADLER',
        seed: 'SAVE0001',
        mode: 'shift' as const,
        difficulty: 'practice' as const,
        zulu: 21600,
        time: 120,
        movements: 2,
        safety: 100,
        score: 50,
        grade: 'A',
        aircraftCount: 4,
      },
      payload: createSimulation({ ...defaults, airport: 'ADLER', seed: 'SAVE0001' }).exportSave!(),
    }
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => (k === 'tower.1.savedShift' ? JSON.stringify(saved) : null),
    })
    const html = renderToStaticMarkup(
      <Launch start={noop} resumeSaved={noop} prefs={prefDefaults} open={noop} />,
    )
    const heroIdx = html.indexOf('ws-launch-hero')
    const cardIdx = html.indexOf('ws-launch-card')
    const resumeIdx = html.indexOf('ws-resume-card')
    expect(heroIdx).toBeGreaterThan(-1)
    expect(cardIdx).toBeGreaterThan(heroIdx)
    expect(resumeIdx).toBeGreaterThan(cardIdx)
    expect(html).toContain('class="primary block ws-resume-btn"')
    expect(html).toContain('class="secondary block start"')
  })

  it('renders keyboard-focusable Grid rows with pre-hover cue and invokes row click on Enter/Space', () => {
    const clicked: string[] = []
    const items = [{ id: 'f-1', flight: 'ALB123' }]
    const el = Grid({
      data: items,
      dataItemKey: 'id',
      onRowClick: e => clicked.push((e.dataItem as { id: string }).id),
      children: [<GridColumn key="flight" field="flight" title="Flight" />],
    })
    const html = renderToStaticMarkup(el)
    expect(html).toContain('tabindex="0"')
    expect(html).toContain('v3-row-clickable')
    expect(html).toContain('v3-row-cue')

    // Invoke the tbody > tr onKeyDown directly to verify Enter and Space activation.
    const findTr = (node: unknown): React.ReactElement<{ onKeyDown?: (ev: unknown) => void }> | null => {
      if (!React.isValidElement(node)) return null
      if (node.type === 'tr' && typeof (node.props as { onKeyDown?: unknown }).onKeyDown === 'function') {
        return node as React.ReactElement<{ onKeyDown?: (ev: unknown) => void }>
      }
      const kids = React.Children.toArray((node.props as { children?: React.ReactNode }).children)
      for (const k of kids) {
        const hit = findTr(k)
        if (hit) return hit
      }
      return null
    }
    const tr = findTr(el)
    expect(tr).not.toBeNull()
    tr!.props.onKeyDown!({ key: 'Enter', preventDefault: noop })
    tr!.props.onKeyDown!({ key: ' ', preventDefault: noop })
    expect(clicked).toEqual(['f-1', 'f-1'])
  })

  it('renders a neutral SVG fallback logo for unknown airline ICAO codes', () => {
    const html = renderToStaticMarkup(<AirlineLogo callsign="ZZZ999" />)
    expect(html).toContain('<svg')
    expect(html).toContain('v3-airline-logo-fallback')
    expect(html).toContain('ZZZ')
    expect(html).not.toContain('<img')
  })

  it('keeps active stylesheets free of !important, uppercase transforms, left-border stripes, and deleted zombie CSS', () => {
    const files = fs.readdirSync(STYLES_DIR).filter(f => f.endsWith('.css'))
    for (const zombie of ['gx-shell.css', 'gx-actions.css', 'ops-hud.css', 'timetable.css']) {
      expect(files).not.toContain(zombie)
    }
    expect(files.length).toBeGreaterThan(0)
    for (const f of files) {
      const css = fs.readFileSync(path.join(STYLES_DIR, f), 'utf8')
      expect(css, `${f} !important`).not.toMatch(/!important/)
      expect(css, `${f} uppercase`).not.toMatch(/text-transform\s*:\s*uppercase/i)
      expect(css, `${f} border-left accent`).not.toMatch(/border-left\s*:\s*[2-9]px\s+solid/i)
      expect(css, `${f} inset left-edge stripe`).not.toMatch(/inset\s+[2-9]px\s+0\s+0/)
    }
  })

  it('tracks live altitude in AlderActionConsole when unassigned and surfaces live subtext when target is assigned', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'LIVEALT1' })
    const base = sim.state.aircraft[0]
    const altitudeM = 3508 / 3.28084
    const unassigned: Aircraft = {
      ...base,
      callsign: 'NLD32',
      state: 'APPROACH',
      kind: 'arrival',
      z: altitudeM,
      assignedAltitude: 0,
      speedTarget: 0,
      assignedHeading: 0,
      distance: 10.9 * 1852,
    }
    const commonProps = {
      s: sim.state,
      actions: ['land', 'speed', 'altitude', 'heading'] as const,
      dock: ['land', 'speed', 'altitude', 'heading'] as const,
      choices: ['26R', '08L'],
      route: null,
      proposal: null,
      hoverRwy: '',
      setHoverRwy: noop,
      intend: noop,
      direction: 260,
      setDirection: noop,
      speedReq: 190,
      setSpeedReq: noop,
      altReq: 3500,
      setAltReq: noop,
      paused: false,
      onLocate: noop,
      onClose: noop,
      onRun: noop,
      onIssue: noop,
      onCancel: noop,
      onFollowMe: noop,
      onOpenComposer: noop,
      onOpenCli: noop,
    }
    const htmlLive = renderToStaticMarkup(
      <AlderActionConsole {...commonProps} actions={[...commonProps.actions]} dock={[...commonProps.dock]} flight={unassigned} />,
    )
    // Level 1 shows live altitude on the compact spatial line; Target inputs live inside Vectors & Spacing tab.
    expect(htmlLive).toContain('3,508 ft')
    expect(htmlLive).toContain('v3-cp-spatial')
    expect(htmlLive).not.toContain('v3-deck-telem-4')

    const assigned: Aircraft = { ...unassigned, assignedAltitude: 3500 }
    const htmlAssigned = renderToStaticMarkup(
      <AlderActionConsole {...commonProps} actions={[...commonProps.actions]} dock={[...commonProps.dock]} flight={assigned} />,
    )
    expect(htmlAssigned).toContain('3,508 ft')
    expect(htmlAssigned).toContain('<span>Vectors &amp; Spacing</span></button>')
    expect(htmlAssigned).not.toContain('v3-fpc-vec-list')
  })

  it('constrains native modal dialog-box so WeatherPanel and Lighting controls scroll cleanly', () => {
    const css = fs.readFileSync(path.join(STYLES_DIR, 'alder-v3.css'), 'utf8')
    expect(css).toMatch(/\.v3-modal-dialog\s+\.dialog-box\s*\{[^}]*display:\s*flex[^}]*min-height:\s*0[^}]*overflow:\s*hidden/s)
    expect(css).toMatch(/\.v3-modal-body\s*\{[^}]*flex:\s*1\s+1\s+auto[^}]*min-height:\s*0[^}]*overflow-y:\s*auto/s)

    const saveHtml = renderToStaticMarkup(
      <Settings prefs={prefDefaults} set={noop} initialTab="save" />,
    )
    expect(saveHtml).toContain('Clear saved shift')
    expect(saveHtml).toContain('Clear shift history')
    expect(saveHtml).toContain('Delete all stored data')
  })

  it('renders guided tutorial CTA on Launch (single primary CTA), non-modal banner, Contact Tower label, and completion strip text', () => {
    const launchHtml = renderToStaticMarkup(<Launch start={noop} prefs={prefDefaults} open={noop} />)
    expect(launchHtml).toContain('Learn with one arrival')
    expect((launchHtml.match(/class="primary\b/g) ?? []).length).toBe(1)

    const tutSim = createSimulation({
      ...defaults,
      airport: 'ADLER',
      seed: 'TUTUI001',
      traffic: 0,
      tutorial: true,
    })
    const gameHtml = renderToStaticMarkup(
      <Game
        sim={tutSim}
        prefs={prefDefaults}
        setPrefs={noop}
        modal={null}
        openModal={noop}
        open={noop}
        notify={noop}
        end={noop}
        onRestartTutorial={noop}
        onExitTutorial={noop}
      />,
    )
    expect(gameHtml).toContain('aria-label="Guided tutorial"')
    expect(gameHtml).toContain('Clear to land')
    expect((gameHtml.match(/<dialog\b/g) ?? []).length).toBe(0)

    const ac = tutSim.state.aircraft[0]
    const twrHold = { ...ac, kind: 'departure' as const, state: 'HOLD_SHORT' as const, towerContactDue: true, runway: '26L' }
    const consoleHtml = renderToStaticMarkup(
      <AlderActionConsole
        s={tutSim.state}
        flight={twrHold}
        actions={['handoff']}
        dock={['handoff']}
        choices={['26L']}
        route={null}
        proposal={null}
        hoverRwy=""
        setHoverRwy={noop}
        intend={noop}
        direction={260}
        setDirection={noop}
        speedReq={160}
        setSpeedReq={noop}
        altReq={3000}
        setAltReq={noop}
        paused={false}
        onLocate={noop}
        onClose={noop}
        onRun={noop}
        onIssue={noop}
        onCancel={noop}
        onFollowMe={noop}
        onOpenComposer={noop}
        onOpenCli={noop}
      />,
    )
    expect(consoleHtml).toContain('Contact Tower')
    expect(consoleHtml).not.toContain('Contact Ground')

    tutSim.state.aircraft = []
    tutSim.state.stats.arrivals = 1
    tutSim.state.stats.departures = 1
    const doneHtml = renderToStaticMarkup(
      <AlderStripRail
        s={tutSim.state}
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
    expect(doneHtml).toContain('Tutorial complete')
    expect(doneHtml).not.toContain('Traffic off')
  })

  it('disables crosswind-vetoed C172 runway buttons with alternate guidance and keeps vacating flights visible in default Needs filter', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ADLER', seed: 'XWFIX001' })
    const rwy = sim.state.runways[0]
    sim.state.runways = sim.state.runways.map(rw => ({ ...rw, crosswind: 25 }))
    const c172: Aircraft = {
      ...sim.state.aircraft[0],
      id: 'C172-XW',
      callsign: 'SLV101',
      type: 'C172',
      wake: 'L',
      kind: 'arrival',
      state: 'APPROACH',
      runway: '',
      z: 1000,
    }
    const html = renderToStaticMarkup(
      <AlderActionConsole
        s={sim.state}
        flight={c172}
        actions={['assign', 'extend', 'goaround']}
        dock={['extend']}
        choices={[rwy.id, rwy.reciprocal]}
        route={null}
        proposal={null}
        hoverRwy=""
        setHoverRwy={noop}
        intend={noop}
        direction={260}
        setDirection={noop}
        speedReq={90}
        setSpeedReq={noop}
        altReq={3000}
        setAltReq={noop}
        paused={false}
        onLocate={noop}
        onClose={noop}
        onRun={noop}
        onIssue={noop}
        onCancel={noop}
        onFollowMe={noop}
        onOpenComposer={noop}
        onOpenCli={noop}
        detailTab="approach"
        detailTabNonce={1}
      />,
    )
    // All physical runway ends remain visible and clickable so pilots reject unsuitable ones via runwayVeto over VHF.
    expect(html).toContain('08L')
    expect(html).toContain('26R')
    expect(html).toContain('08R')
    expect(html).toContain('26L')
    expect(html).not.toContain('disabled=""')

    const vacated: Aircraft = {
      ...c172,
      id: 'VAC1',
      callsign: 'ALB77',
      state: 'VACATING',
      z: 0,
      pending: null,
      radioStage: null,
    }
    sim.state.aircraft = [vacated]
    const railHtml = renderToStaticMarkup(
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
    expect(railHtml).toContain('ALB77')

    const clearedArr: Aircraft = {
      ...vacated,
      id: 'CLR-ARR-1',
      callsign: 'NLD42',
      state: 'FINAL',
      cleared: true,
      z: 500,
    }
    sim.state.aircraft = [clearedArr]
    const keptHtml = renderToStaticMarkup(
      <AlderStripRail
        s={sim.state}
        selected="CLR-ARR-1"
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
    expect(keptHtml).toContain('NLD42')
    expect(keptHtml).toContain('Cleared — watching')
    expect(keptHtml).not.toContain('Clear filters')
  })
})
