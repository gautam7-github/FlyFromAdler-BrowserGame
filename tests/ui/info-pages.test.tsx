import fs from 'node:fs'
import path from 'node:path'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { clearAllLocalData, prefDefaults } from '../../src/controller/core'
import {
  AIRCRAFT_DIRECTORY,
  AIRLINE_DIRECTORY,
  ADLER_EXTRA_CARRIERS,
  LOCAL_STORAGE_INVENTORY,
  SITE_INVENTORY,
  SITE_METADATA,
} from '../../src/controller/siteInfo'
import aircraftJson from '../../src/model/data/aircraft.json'
import { Launch } from '../../src/view/components/Chrome'
import { FeaturesPage } from '../../src/pages/features'
import { HowToPlayPage } from '../../src/pages/how-to-play'
import { PrivacyPage } from '../../src/pages/privacy'
import { ArchitecturePage } from '../../src/pages/architecture'
import { BuildAirportPage } from '../../src/pages/build-airport'
import { AIRLINE_LIVERIES } from '../../src/model/data/airlines'
import { ADLER_CARRIERS } from '../../src/model/airports/adler/compat/fleet'
import { SVG_ASSETS } from '../../src/view/assets/manifest'
import { createDefaultMeceEngineRegistry } from '../../src/model/engines/mece-domains'
import { createDefaultOrchestratorRegistry } from '../../src/model/engines/orchestrators'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))

const ROOT = path.resolve(import.meta.dirname, '..', '..')
afterEach(() => vi.unstubAllGlobals())

describe('Dedicated privacy and architecture pages', () => {
  it('renders PrivacyPage with publisher details, UK disclaimer, fictional airlines, live counts, and zero localStorage writes', () => {
    const setItem = vi.fn()
    vi.stubGlobal('localStorage', { setItem, getItem: () => null, removeItem: () => {}, key: () => null, length: 0 })

    const html = renderToStaticMarkup(<PrivacyPage />)
    expect(html).toContain('ProdiGiniX Solutions (Not Registered anywhere)')
    expect(html).toContain('Gautam Bansal')
    expect(html).toContain('mailto:Gautam.Bansal@warwick.ac.uk')
    expect(html).toContain('https://github.com/gautam7-github/FlyFromAdler-BrowserGame')
    expect(html).toContain('MIT License')
    expect(html).toContain('Vercel')
    expect(html).toContain('https://vercel.com/legal/privacy-policy')
    expect(html).toContain('UK GDPR')
    expect(html).toContain('Data (Use and Access) Act 2025')
    expect(html).toContain('ico.org.uk')
    expect(html).toContain('No real-world airline endorses')
    expect(html).toContain(`${Object.keys(AIRLINE_LIVERIES).length} fictional carrier liveries`)
    expect(html).toContain(`${ADLER_CARRIERS.length} active`)
    expect(html).toContain('aria-label="Privacy policy sections"')
    expect(html).toContain('class="pp-mobile-toc"')
    expect(html).toContain('class="pp-sidebar"')
    for (const secId of [
      'pp-summary',
      'pp-operator',
      'pp-airlines',
      'pp-storage',
      'pp-url',
      'pp-apis',
      'pp-hosting',
      'pp-uk',
    ]) {
      expect(html).toContain(`href="#${secId}"`)
      expect(html).toContain(`id="${secId}"`)
    }
    expect(html).toContain('href="#pp-clear-data"')
    expect(html).toContain('id="pp-clear-data"')
    for (const entry of LOCAL_STORAGE_INVENTORY) {
      expect(html).toContain(entry.key)
    }
    expect(html).not.toContain('href="#"')
    expect(html).not.toMatch(/Japan Air|Delta/)
    expect(setItem).not.toHaveBeenCalled()
  })

  it('renders ArchitecturePage with live registry counts and honest scaffolding split', () => {
    const mece = createDefaultMeceEngineRegistry().stats()
    const orchestrators = createDefaultOrchestratorRegistry().orchestrators.length
    const html = renderToStaticMarkup(<ArchitecturePage />)

    expect(html).toContain('aria-label="Architecture sections"')
    expect(html).toContain('class="pp-mobile-toc"')
    expect(html).toContain('class="pp-sidebar"')
    for (const secId of [
      'ai-metrics',
      'ai-big-picture',
      'ai-heartbeat',
      'ai-journey',
      'ai-deeper',
      'ai-source',
    ]) {
      expect(html).toContain(`href="#${secId}"`)
      expect(html).toContain(`id="${secId}"`)
    }
    expect(html).toContain('six standalone pages')
    expect(html).toContain('features.html')
    expect(html).toContain('how-to-play.html')
    expect(html).toContain('build-airport.html')
    expect(html).toContain('106 test suites')
    expect(html).toContain(`<strong>${SVG_ASSETS.length}</strong>`)
    expect(html).toContain(`<strong>${Object.keys(AIRLINE_LIVERIES).length}</strong>`)
    expect(html).toContain(`<strong>${Object.keys(aircraftJson).length}</strong>`)
    expect(html).toContain(`<strong>${mece.domainCount}</strong>`)
    expect(html).toContain('Physics and rendering')
    expect(html).toContain('All airlines')
    expect(html).toContain('All airplanes')
    expect(html).toContain('AV88')
    expect(html).toContain('Aervus V-88 Super')
    expect(html).toContain('Albion Airways')
    expect(html).toContain(`${mece.subEngineCount} tick-rate slots`)
    expect(html).toContain('without attaching')
    expect(html).toContain('tick</code> callbacks')
    expect(html).toContain(SITE_METADATA.repositoryUrl)
    expect(html).toContain('MIT License')
    expect(html).not.toContain('href="#"')
    for (const file of [
      '01_game_architecture.webp',
      '02_runtime_tick_loop.webp',
      '03_architecture_exploded.webp',
      '04_engines_horology.webp',
      '09_land_to_takeoff_ops.webp',
    ]) {
      expect(html).toContain(`./diagrams/${file}`)
      expect(fs.existsSync(path.join(ROOT, 'public', 'diagrams', file))).toBe(true)
    }
  })

  it('keeps SITE_INVENTORY synchronized with live registries and asset manifests', () => {
    const mece = createDefaultMeceEngineRegistry().stats()
    const orchestrators = createDefaultOrchestratorRegistry().orchestrators.length
    expect(SITE_INVENTORY.svgAssets).toBe(SVG_ASSETS.length)
    expect(SITE_INVENTORY.fictionalLiveries).toBe(Object.keys(AIRLINE_LIVERIES).length)
    expect(SITE_INVENTORY.adlerCarriers).toBe(ADLER_CARRIERS.length)
    expect(SITE_INVENTORY.meceDomains).toBe(mece.domainCount)
    expect(SITE_INVENTORY.meceSubEngines).toBe(mece.subEngineCount)
    expect(SITE_INVENTORY.meceByRate).toEqual(mece.byRate)
    expect(SITE_INVENTORY.orchestrators).toBe(orchestrators)
    expect(SITE_INVENTORY.aircraftTypes).toBe(Object.keys(aircraftJson).length)
    expect(AIRLINE_DIRECTORY.map(e => e[0]).sort()).toEqual(Object.keys(AIRLINE_LIVERIES).sort())
    expect(AIRCRAFT_DIRECTORY.map(e => e[0]).sort()).toEqual(Object.keys(aircraftJson).sort())
    const activeAlderIcaos = [
      ...AIRLINE_DIRECTORY.filter(e => e[5] !== null).map(e => e[0]),
      ...ADLER_EXTRA_CARRIERS.map(e => e[0]),
    ].sort()
    expect(activeAlderIcaos).toEqual(ADLER_CARRIERS.map(c => c.icao).sort())
  })

  it('clears strictly tower.1.* keys and handles blocked localStorage safely', () => {
    const store = new Map<string, string>([
      ['tower.1.prefs', '{}'],
      ['tower.1.savedShift', '{}'],
      ['other.app.token', 'keep-me'],
    ])
    vi.stubGlobal('localStorage', {
      get length() {
        return store.size
      },
      key: (i: number) => Array.from(store.keys())[i] ?? null,
      removeItem: (k: string) => store.delete(k),
    })

    const res = clearAllLocalData()
    expect(res).toEqual({ ok: true, removed: 2 })
    expect(store.has('tower.1.prefs')).toBe(false)
    expect(store.has('tower.1.savedShift')).toBe(false)
    expect(store.get('other.app.token')).toBe('keep-me')

    vi.stubGlobal('localStorage', {
      get length() {
        throw new Error('blocked')
      },
      key: () => null,
      removeItem: () => {},
    })
    expect(clearAllLocalData()).toEqual({ ok: false, removed: 0 })
  })

  it('links Launch footer to standalone pages while preserving 3 top-nav buttons and zero real-airline telephony leaks', () => {
    const launchHtml = renderToStaticMarkup(
      <Launch start={() => {}} prefs={prefDefaults} open={() => {}} />,
    )
    expect(launchHtml).toContain('class="ws-launch-footer"')
    expect(launchHtml).toContain('href="./features.html"')
    expect(launchHtml).toContain('href="./how-to-play.html"')
    expect(launchHtml).toContain('href="./architecture.html"')
    expect(launchHtml).toContain('href="./privacy.html"')
    expect(launchHtml.indexOf('ws-launch-card')).toBeLessThan(launchHtml.indexOf('ws-launch-footer'))

    const radioSrc = fs.readFileSync(path.join(ROOT, 'src', 'controller', 'audio', 'vhf-radio.ts'), 'utf8')
    expect(radioSrc).toContain("SNS: { name: 'Sunrise'")
    expect(radioSrc).toContain("TRN: { name: 'Meridian'")
    expect(radioSrc).not.toContain('Japan Air')
  })

  it('renders HowToPlayPage with left index menu, arrival/departure steps, shortcuts, CLI, and penalties', () => {
    const html = renderToStaticMarkup(<HowToPlayPage />)
    expect(html).toContain('aria-label="How to play sections"')
    expect(html).toContain('class="pp-mobile-toc"')
    expect(html).toContain('class="pp-sidebar"')
    for (const secId of [
      'htp-start',
      'htp-screen',
      'htp-arrival',
      'htp-departure',
      'htp-situations',
      'htp-keys',
      'htp-cli',
      'htp-scoring',
    ]) {
      expect(html).toContain(`href="#${secId}"`)
      expect(html).toContain(`id="${secId}"`)
    }
    expect(html).toContain('First arrival: step by step')
    expect(html).toContain('First departure: step by step')
    expect(html).toContain('Fly From ADLER desktop workspace layout')
    expect(html).toContain('Arrival flight path from first contact to stand turnaround')
    expect(html).toContain('Departure clearance flow from stand to radar handoff')
    expect(html).toContain('ADLER runway direction flips into the wind')
    expect(html).toContain('./diagrams/09_land_to_takeoff_ops.webp')
    for (const file of ['workspace-overview.webp', 'flight-control-row.webp', 'radar-view.webp']) {
      expect(html).toContain(`./guide/${file}`)
      expect(fs.existsSync(path.join(ROOT, 'public', 'guide', file))).toBe(true)
    }
    expect(html).toContain('REV 60')
    expect(html).toContain('Runway incursion')
    expect(html).toContain('href="./"')
    expect(html).not.toContain('href="#"')
  })

  it('renders FeaturesPage with left index menu, all 30 aircraft SVGs, all 65 airline liveries, and safe data-URI imgs', () => {
    const html = renderToStaticMarkup(<FeaturesPage />)
    expect(html).toContain('aria-label="Features sections"')
    expect(html).toContain('class="pp-sidebar"')
    for (const secId of [
      'feat-overview',
      'feat-atc',
      'feat-safety',
      'feat-airfield',
      'feat-apron',
      'feat-aircraft',
      'feat-liveries',
      'feat-modes',
      'feat-tech',
    ]) {
      expect(html).toContain(`href="#${secId}"`)
      expect(html).toContain(`id="${secId}"`)
    }
    for (const fact of ['HLI00–HLI05', '613 nodes, 1,192 edges', '30 CAD (+4 proc.)', '65 fictional', 'TCAS II v7.1', 'COLLISION', 'REV 60']) {
      expect(html).toContain(fact)
    }
    expect((html.match(/class="feat-ac-card"/g) ?? []).length).toBe(30)
    expect((html.match(/class="feat-livery-card"/g) ?? []).length).toBe(65)
    for (const code of ['AV88', 'BR48', 'AV20', 'CS15', 'TR74']) {
      expect(html).toContain(`alt="${code} top-down CAD SVG silhouette"`)
    }
    for (const name of ['Albion Airways', 'NorthSea Air', 'Estuary Heli', 'FreightLine', 'Tangerine Air', 'SunBreak Air']) {
      expect(html).toContain(name)
    }
    expect(html).toContain('data:image/svg+xml;charset=utf-8,')
    for (const asset of [
      './guide/workspace-overview.webp',
      './guide/radar-view.webp',
      './guide/flight-control-row.webp',
      './diagrams/09_land_to_takeoff_ops.webp',
    ]) {
      expect(html).toContain(asset)
    }
    expect(html).not.toContain('href="#"')
  })

  it('renders BuildAirportPage with all 9 shards, schema explorer, blueprint SVG, and zero middots', () => {
    const html = renderToStaticMarkup(<BuildAirportPage />)
    for (const file of [
      'airport.json',
      'airfield/runways.json',
      'airfield/graph.json',
      'airfield/airside.json',
      'operations/procedures.json',
      'operations/traffic.json',
      'operations/routes.json',
      'landside/landside.json',
      'visuals/visuals.json',
    ]) {
      expect(html).toContain(file)
    }
    for (const token of [
      'templateVersion',
      'meta.id',
      'dataset.arp',
      'ARP (0, 0)',
      'All layers',
      'Copy command',
      'Copy JSON',
      'Filter graph keys',
      'Interactive airport.json example',
      'ba-group-row',
      'ba-tok-n',
      '<svg',
    ]) {
      expect(html).toContain(token)
    }
    expect((html.match(/class="htp-step-num info-doc-num"/g) ?? []).length).toBe(3)
    expect(html).not.toContain('·')
    expect(html).not.toContain('href="#"')
  })

  it('uses unified Survey Sheet masthead, jump rail, kicker, and zero middots on doc pages', () => {
    for (const [el, kicker] of [
      [<PrivacyPage key="p" />, 'Privacy Dossier'],
      [<ArchitecturePage key="a" />, 'Technical Manual'],
      [<HowToPlayPage key="h" />, 'Controller Briefing'],
      [<FeaturesPage key="f" />, 'Systems Catalogue'],
    ] as const) {
      const html = renderToStaticMarkup(el)
      expect(html).toContain('info-masthead')
      expect(html).toContain('info-jump-rail')
      expect(html).toContain(kicker)
      expect(html).not.toContain('·')
    }
  })

  it('keeps dedicated HTML pages free of external URLs except documented links and includes MIT LICENSE', () => {
    for (const file of ['features', 'how-to-play', 'privacy', 'architecture', 'build-airport']) {
      const html = fs.readFileSync(path.join(ROOT, 'src', 'pages', file, 'index.html'), 'utf8')
      expect(html).toContain('<div id="root"></div>')
      expect(html).toContain('<noscript>')
      expect(html).not.toMatch(/fonts\.googleapis|fonts\.gstatic|cdn\.jsdelivr|unpkg\.com/)
    }
    const license = fs.readFileSync(path.join(ROOT, 'LICENSE'), 'utf8')
    expect(license).toContain('MIT License')
    expect(license).toContain('Gautam Bansal (ProdiGiniX Solutions)')
  })
})
