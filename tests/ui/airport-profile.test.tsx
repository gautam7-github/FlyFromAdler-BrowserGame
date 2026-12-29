import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { buildAirportProfile, createSimulation, getAirport } from '../../src/model'
import { getAirportSummaryCounts } from '../../src/model/airports/profile'
import { defaults } from '../../src/controller/core'
import { AirportProfileDialog } from '../../src/view/ui/AirportProfileDialog'
import { AirportSchematicMap } from '../../src/view/ui/AirportSchematicMap'
import { PolygonWindRose } from '../../src/view/ui/AirportCharts'

describe('AirportProfile model builder & UI', () => {
  it('computes exact ADLER airfield facts, parking breakdown, and runway dimensions', () => {
    const alder = getAirport('ADLER')
    const profile = buildAirportProfile(alder)

    expect(profile.id).toBe('ADLER')
    expect(profile.name).toBe('Alder Island International Airport')
    expect(profile.elevationFt).toBe(18)
    expect(profile.variationDeg).toBe(10)
    expect(profile.counts.runwayStrips).toBe(2)
    expect(profile.counts.runwayEnds).toBe(4)
    expect(profile.counts.taxiways).toBe(35)
    expect(profile.counts.exits).toBe(16)
    expect(profile.counts.activeStands).toBe(94)
    expect(profile.counts.totalStandSlots).toBe(114)
    expect(profile.counts.marsParents).toBe(10)
    expect(getAirportSummaryCounts(alder)).toEqual({
      runwayStrips: 2,
      runwayEnds: 4,
      activeStands: 94,
      totalStandSlots: 114,
      marsParents: 10,
    })
    expect(profile.parking.contactGates).toBe(76)
    expect(profile.parking.cargoStands).toBe(4)
    expect(profile.parking.remoteStands).toBe(8)
    expect(profile.parking.charterHeliBays).toBe(6)
    expect(profile.parking.marsStands).toBe(10)

    const north = profile.runways.find(r => r.endA === '08L' || r.endB === '08L')
    const south = profile.runways.find(r => r.endA === '08R' || r.endB === '08R')
    expect(north?.lengthM).toBe(3800)
    expect(north?.widthM).toBe(60)
    expect(south?.lengthM).toBe(3800)
    expect(south?.widthM).toBe(60)
  })

  it('produces exact normalized two-stage schedule-weight probabilities summing to 1', () => {
    const alder = getAirport('ADLER')
    const profile = buildAirportProfile(alder)

    expect(profile.traffic.source).toBe('weights')
    expect(profile.traffic.widebodyShare).toBe(0.5)
    expect(profile.traffic.carriers.length).toBe(12)
    expect(profile.traffic.carriers.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 9)
    expect(profile.traffic.types.reduce((s, t) => s + t.share, 0)).toBeCloseTo(1, 9)

    // FRT and SLV carry explicit fictional names
    expect(profile.traffic.carriers.find(c => c.icao === 'FRT')?.name).toBe('FreightLine')
    expect(profile.traffic.carriers.find(c => c.icao === 'SLV')?.name).toBe('SilverWing Jets')
    // Wake & helicopter classification
    expect(profile.traffic.types.find(t => t.type === 'A388')?.wake).toBe('J')
    expect(profile.traffic.types.find(t => t.type === 'B748')?.wake).toBe('H')
    expect(profile.traffic.types.find(t => t.type === 'H135')?.isHeli).toBe(true)
  })

  it('uses widebodyShare 0 in maintenance mode and marks closed strip', () => {
    const alder = getAirport('ADLER')
    const sim = createSimulation({ ...defaults, airport: 'ADLER', maintenance: true, seed: 'MAINT001' })
    const profile = buildAirportProfile(alder, { ...sim.state, timetable: [] })

    expect(profile.traffic.source).toBe('weights')
    expect(profile.traffic.widebodyShare).toBe(0)
    expect(profile.traffic.carriers.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 9)
    expect(profile.runways.some(r => r.closed)).toBe(true)

    // Verify zulu-hour sensitivity on empty timetable (10:00Z -> 0.35)
    const midday = buildAirportProfile(alder, { ...sim.state, options: { ...sim.state.options, maintenance: false }, timetable: [], zulu: 10 * 3600 })
    expect(midday.traffic.widebodyShare).toBe(0.35)
  })

  it('switches to live timetable shares and preserves SimState immutability and determinism', () => {
    const alder = getAirport('ADLER')
    const sim = createSimulation({ ...defaults, airport: 'ADLER', seed: 'PROF0001' })
    const before = structuredClone(sim.state)

    const p1 = buildAirportProfile(alder, sim.state)
    const p2 = buildAirportProfile(alder, sim.state)
    expect(p1).toEqual(p2)
    expect(sim.state).toEqual(before)

    if ((sim.state.timetable?.length ?? 0) > 0) {
      expect(p1.traffic.source).toBe('timetable')
      expect(p1.traffic.carriers.reduce((s, c) => s + c.share, 0)).toBeCloseTo(1, 9)
      expect(p1.traffic.types.reduce((s, t) => s + t.share, 0)).toBeCloseTo(1, 9)
    }
    expect(p1.weather.live?.avgSpeedKt).toBe(11)
    const pEmpty = buildAirportProfile(alder, { ...sim.state, windObservations: [] })
    expect(pEmpty.weather.live?.avgSpeedKt).toBeNull()
  })

  it('derives accurate weather preset shifts and drift bounds without invented climate curves', () => {
    const alder = getAirport('ADLER')
    const profile = buildAirportProfile(alder)
    const frontShift = profile.weather.presets.find(p => p.id === 'front-shift')
    const fog = profile.weather.presets.find(p => p.id === 'fog')

    expect(frontShift?.windDir).toBe(276)
    expect(frontShift?.windSpeedKt).toBe(19)
    expect(frontShift?.surface).toBe('WET')
    expect(fog?.lvp).toBe(true)
    expect(fog?.visibilityM).toBe(450)
    expect(profile.weather.note).toBe('Seasonal climate and rainfall are not modeled. Drift bounds apply to endless and 30 min+ shifts.')
  })

  it('renders Rule-C5 straight-line SVGs (zero circle/ellipse/radialGradient) and collapsed disclosures', () => {
    const alder = getAirport('ADLER')
    const profile = buildAirportProfile(alder)

    const mapHtml = renderToStaticMarkup(
      <AirportSchematicMap geometry={profile.schematic} airportId={profile.id} variationDeg={profile.variationDeg} />,
    )
    const roseHtml = renderToStaticMarkup(
      <PolygonWindRose presets={profile.weather.presets} live={profile.weather.live} />,
    )
    const dialogHtml = renderToStaticMarkup(
      <AirportProfileDialog airportId="ADLER" onClose={() => {}} />,
    )

    for (const html of [mapHtml, roseHtml]) {
      expect(html).not.toMatch(/<circle\b|<ellipse\b|<radialGradient\b|<linearGradient\b/i)
    }
    expect(mapHtml).toContain('08L')
    expect(mapHtml).toContain('26R')
    expect(mapHtml).toContain('1 km')
    expect(dialogHtml).toContain('Alder Island International Airport (ADLER)')
    expect(dialogHtml).toContain('aria-expanded="false"')
    expect(dialogHtml).not.toContain('role="tablist"')
  })
})
