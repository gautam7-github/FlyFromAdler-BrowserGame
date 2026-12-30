import { afterEach, describe, expect, it } from 'vitest'
import {
  createSimulation,
  defineAirport,
  getAirport,
  hasAirport,
  initRapierPhysics,
  listAirports,
  registerAirport,
  unregisterAirport,
  type AirportDataset,
} from '../../src/model'
import { validateAirport, type AirportData } from '../../src/controller/airport/validate'
import { validateRouteCatalogue } from '../../src/model/ops/turnaround-policy'
import { ADLER_ROUTE_CATALOGUE } from '../../src/model/airports/adler/compat/routes'

function buildSyntheticAirportDataset(): AirportDataset {
  const RWY_Y = 360
  const TWY_Y = 180
  const APRON_Y = 60
  const STAND_Y = -20
  const X_WEST = -1600
  const X_EAST = 1600
  const RWY_LEN = X_EAST - X_WEST

  const nodes = [
    { id: 'RWY_27_THR', kind: 'RWY_THRESHOLD', x: X_EAST, y: RWY_Y, runway: '27' },
    { id: 'RWY_X_M', kind: 'RWY_EXIT', x: 0, y: RWY_Y },
    { id: 'RWY_09_THR', kind: 'RWY_THRESHOLD', x: X_WEST, y: RWY_Y, runway: '09' },
    { id: 'H1', kind: 'HOLD_SHORT', x: X_EAST, y: RWY_Y - 95, runway: '27', hold: 'H1' },
    { id: 'H2', kind: 'HOLD_SHORT', x: 0, y: RWY_Y - 95, runway: '27', hold: 'H2' },
    { id: 'H3', kind: 'HOLD_SHORT', x: X_WEST, y: RWY_Y - 95, runway: '09', hold: 'H3' },
    { id: 'A1', kind: 'TAXI_JUNCTION', x: X_EAST, y: TWY_Y },
    { id: 'A2', kind: 'TAXI_JUNCTION', x: 0, y: TWY_Y },
    { id: 'A3', kind: 'TAXI_JUNCTION', x: X_WEST, y: TWY_Y },
    { id: 'L1', kind: 'TAXILANE', x: -120, y: APRON_Y },
    { id: 'L2', kind: 'TAXILANE', x: 120, y: APRON_Y },
    { id: 'T1-1', kind: 'STAND', x: -120, y: STAND_Y, heading: Math.PI, terminal: 'Terminal 1', maxCode: 'C', bridges: 1 },
    { id: 'T1-2', kind: 'STAND', x: 120, y: STAND_Y, heading: Math.PI, terminal: 'Terminal 1', maxCode: 'E', bridges: 2 },
  ]

  const byId = new Map(nodes.map(n => [n.id, n]))
  const edges: AirportDataset['graph']['edges'] = []
  let seq = 0
  const add = (source: string, target: string, kind: string, name: string, maxSpan: number, speedKt: number, oneWay: boolean, runway?: string) => {
    const a = byId.get(source)!
    const b = byId.get(target)!
    const length = Math.round(Math.hypot(b.x - a.x, b.y - a.y) * 100) / 100
    edges.push({ id: `E${++seq}`, source, target, kind, name, length, maxSpan, speedKt, oneWay, ...(runway ? { runway } : {}) })
    if (!oneWay) {
      edges.push({ id: `E${++seq}`, source: target, target: source, kind, name, length, maxSpan, speedKt, oneWay: false, ...(runway ? { runway } : {}) })
    }
  }

  add('RWY_27_THR', 'RWY_X_M', 'RUNWAY', '27', 80, 150, true, '27')
  add('RWY_X_M', 'RWY_09_THR', 'RUNWAY', '27', 80, 150, true, '27')
  add('RWY_09_THR', 'RWY_X_M', 'RUNWAY', '09', 80, 150, true, '09')
  add('RWY_X_M', 'RWY_27_THR', 'RUNWAY', '09', 80, 150, true, '09')

  add('A1', 'H1', 'TAXIWAY', 'A1', 80, 18, false)
  add('H1', 'RWY_27_THR', 'RWY_ENTRY', 'A1', 80, 15, false, '27')
  add('A2', 'H2', 'TAXIWAY', 'A2', 80, 18, false)
  add('H2', 'RWY_X_M', 'RWY_ENTRY', 'A2', 80, 15, false, '27')
  add('A3', 'H3', 'TAXIWAY', 'A3', 80, 18, false)
  add('H3', 'RWY_09_THR', 'RWY_ENTRY', 'A3', 80, 15, false, '09')

  add('A1', 'A2', 'TAXIWAY', 'A', 80, 22, false)
  add('A2', 'A3', 'TAXIWAY', 'A', 80, 22, false)
  add('A2', 'L1', 'TAXIWAY', 'B1', 65, 16, false)
  add('A2', 'L2', 'TAXIWAY', 'B2', 65, 16, false)
  add('L1', 'L2', 'TAXILANE', 'APRON', 65, 14, false)
  add('L1', 'T1-1', 'TAXILANE', 'APRON', 36, 10, true)
  add('T1-1', 'L1', 'PUSHBACK_ARC', 'PUSH', 36, 6, true)
  add('L2', 'T1-2', 'TAXILANE', 'APRON', 65, 10, true)
  add('T1-2', 'L2', 'PUSHBACK_ARC', 'PUSH', 65, 6, true)

  return {
    id: 'EXMP',
    name: 'Example Modular Airport',
    elevationFt: 120,
    variation: 0,
    arp: { lat: 51.0, lon: 0.0 },
    strips: [
      [
        {
          id: '27',
          reciprocal: '09',
          trueDeg: 270,
          length: RWY_LEN,
          width: 45,
          displaced: 0,
          tora: RWY_LEN,
          lda: RWY_LEN,
          start: { x: X_EAST, y: RWY_Y },
          end: { x: X_WEST, y: RWY_Y },
          threshold: { x: X_EAST, y: RWY_Y },
          ils: { glide: 3.0, category: 'CAT III' },
          gate: { x: X_EAST + 1852 * 10, y: RWY_Y },
          holds: [{ id: 'H1', point: { x: X_EAST, y: RWY_Y - 95 }, offset: 0 }],
          exits: [{ id: 'A2', point: { x: 0, y: RWY_Y }, offset: 1600, rapid: false }],
        },
        {
          id: '09',
          reciprocal: '27',
          trueDeg: 90,
          length: RWY_LEN,
          width: 45,
          displaced: 0,
          tora: RWY_LEN,
          lda: RWY_LEN,
          start: { x: X_WEST, y: RWY_Y },
          end: { x: X_EAST, y: RWY_Y },
          threshold: { x: X_WEST, y: RWY_Y },
          ils: { glide: 3.0, category: 'CAT III' },
          gate: { x: X_WEST - 1852 * 10, y: RWY_Y },
          holds: [{ id: 'H3', point: { x: X_WEST, y: RWY_Y - 95 }, offset: 0 }],
          exits: [{ id: 'A2', point: { x: 0, y: RWY_Y }, offset: 1600, rapid: false }],
        },
      ],
    ],
    graph: { nodes, edges },
  }
}

describe('Modular Airport Pack & Registry', () => {
  afterEach(() => {
    unregisterAirport('EXMP')
  })

  it('registers built-in airports (ADLER and CEDAR) and exposes full metadata, airside, visuals, and traffic packs', () => {
    expect(hasAirport('ADLER')).toBe(true)
    expect(hasAirport('CEDAR')).toBe(true)
    expect(hasAirport('ZZZZ')).toBe(false)
    const alder = getAirport('ADLER')
    expect(alder.meta.id).toBe('ADLER')
    expect(alder.meta.name).toBe('Alder Island International Airport')
    expect(alder.airside.hangars.length).toBeGreaterThanOrEqual(2)
    expect(alder.airside.serviceRoads.length).toBeGreaterThan(0)
    expect(alder.airside.exclusionZones.length).toBeGreaterThanOrEqual(3)
    expect(alder.traffic.carriers.length).toBeGreaterThanOrEqual(6)
    expect(alder.routeCatalogue).toEqual(ADLER_ROUTE_CATALOGUE)
    expect(validateRouteCatalogue(alder.routeCatalogue)).toEqual([])
  })

  it('allows defining, registering, and running a brand-new custom airport end-to-end with Rapier2D', async () => {
    await initRapierPhysics()

    const data = buildSyntheticAirportDataset()
    const customAirport = defineAirport({
      meta: {
        id: 'EXMP',
        name: 'Example Modular Airport',
        country: 'Testland',
        phraseology: 'ICAO',
      },
      data,
      airside: {
        hangars: [
          { id: 'GSE-T1', name: 'T1 Garage', terminal: 'T1', x: 0, y: -140, heading: 0, width: 70, depth: 34 },
        ],
        facilities: [
          { id: 'TWR-CTRL', name: 'EXMP Tower', kind: 'TOWER', x: -240, y: -140, width: 36, depth: 36 },
        ],
      },
    })

    registerAirport(customAirport)
    expect(hasAirport('EXMP')).toBe(true)
    expect(listAirports().map(a => a.meta.id)).toContain('EXMP')
    // Custom airports without a declared catalogue get safe empty defaults.
    expect(customAirport.routeCatalogue).toEqual({
      domesticPorts: [],
      intlClosePorts: [],
      intlFarPorts: [],
      cargoPorts: [],
    })
    expect(validateRouteCatalogue(customAirport.routeCatalogue)).toEqual([])
    // Auto-derived exclusion zone for Runway 27/09
    expect(customAirport.airside.exclusionZones.some(z => z.kind === 'RUNWAY_SURFACE')).toBe(true)

    const sim = createSimulation({ airport: 'EXMP', seed: 'EXMP0001', mode: 'sandbox' })
    expect(sim.state.airport).toBe('EXMP')
    expect(sim.state.runways.length).toBe(1)
    expect(sim.state.runways[0].active).toBe('MIX')
    expect(Object.keys(sim.state.gates?.gates ?? {})).toEqual(['T1-1', 'T1-2'])
    expect(sim.state.gse?.hangars.map(h => h.id)).toEqual(['GSE-T1'])

    for (let i = 0; i < 30; i++) sim.step(1)
    expect(sim.state.time).toBeGreaterThanOrEqual(30)
    expect(sim.state.aircraft.length).toBeGreaterThan(0)

    // Ensure airport validation API runs cleanly against any custom airport dataset
    const validationErrors = validateAirport(data as unknown as AirportData)
    expect(Array.isArray(validationErrors)).toBe(true)
  })
})
