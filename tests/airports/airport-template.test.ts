import { afterEach, describe, expect, it } from 'vitest'
import { ADLER_TEMPLATE_FILES, adlerAirport, adlerTemplatePack } from '../../src/model/airports/adler/pack'
import { ADLER_INVENTORY_COUNTS, ADLER_AUTHORED_STANDS } from '../../src/model/airports/adler/compat/stands'
import { buildAdlerDataset } from '../../src/model/airports/adler'
import {
  AIRPORT_TEMPLATE_FILE_PATHS,
  AIRPORT_TEMPLATE_FOLDERS,
  AIRPORT_TEMPLATE_LAYOUT,
  AIRPORT_TEMPLATE_REQUIRED_FILES,
  buildAirportFromTemplate,
  parseAirportTemplate,
  validateAirportTemplate,
  type AirportTemplateFiles,
} from '../../src/model/airports/template'
import {
  collectTemplateFilesFromEntries,
  installAirportTemplate,
  validateAirportTemplateSource,
} from '../../src/controller/airport/template'
import { validateAirport } from '../../src/controller/airport/validate'
import { createServiceRoadRouter } from '../../src/model/airports/shared/airside-defaults'
import { createSimulation } from '../../src/model'
import { getAirport, hasAirport, listAirports, unregisterAirport } from '../../src/model/airports/registry'

type LooseFiles = Record<string, any>

const TEST_IDS = ['EXMC', 'EXMN', 'EXMF', 'EXMR', 'EXMT', 'EXCT']

function clonePack(): LooseFiles {
  return structuredClone(ADLER_TEMPLATE_FILES) as LooseFiles
}

function customPack(id: string, name = 'Example Coast Airport'): LooseFiles {
  const files = clonePack()
  const manifest = structuredClone(files['airport.json'])
  manifest.meta = {
    ...manifest.meta,
    id,
    name,
    shortName: id,
    defaultSeed: `${id}0001`,
    towerCallsign: `${name} Tower`,
  }
  files['airport.json'] = manifest
  return files
}

function errorsFor(files: Record<string, unknown>): string {
  return validateAirportTemplateSource(files as AirportTemplateFiles).errors.join('\n')
}

afterEach(() => {
  for (const id of TEST_IDS) {
    if (hasAirport(id)) unregisterAirport(id)
  }
})

describe('Airport template packs', () => {
  it('defines and enforces the canonical pack folder/file layout', () => {
    expect(AIRPORT_TEMPLATE_REQUIRED_FILES).toEqual([
      'airport.json',
      'airfield/runways.json',
      'airfield/graph.json',
    ])
    expect(AIRPORT_TEMPLATE_FOLDERS).toEqual(['airfield', 'operations', 'landside', 'visuals'])
    expect(AIRPORT_TEMPLATE_FILE_PATHS).toEqual({
      runways: 'airfield/runways.json',
      graph: 'airfield/graph.json',
      airside: 'airfield/airside.json',
      procedures: 'operations/procedures.json',
      traffic: 'operations/traffic.json',
      routes: 'operations/routes.json',
      landside: 'landside/landside.json',
      visuals: 'visuals/visuals.json',
    })
    expect(AIRPORT_TEMPLATE_LAYOUT.map(entry => entry.role).sort()).toEqual(
      Object.keys(AIRPORT_TEMPLATE_FILE_PATHS).sort(),
    )
    const canonical = ['airport.json', ...AIRPORT_TEMPLATE_LAYOUT.map(entry => entry.path)].sort()
    expect(Object.keys(ADLER_TEMPLATE_FILES).sort()).toEqual(canonical)

    const unknownRole = clonePack()
    unknownRole['airport.json'].files.extra = 'operations/extra.json'
    expect(() => parseAirportTemplate(unknownRole)).toThrow(/Unknown template file role/)
  })

  it('rebuilds ADLER from JSON shards with exact identity parity, hash and determinism', () => {
    expect(adlerTemplatePack.manifest.meta.id).toBe('ADLER')
    expect(validateAirportTemplate(adlerTemplatePack)).toEqual([])
    expect(adlerAirport.data.schemaVersion).toBe('adler-v2.1.0')
    expect(adlerAirport.data.layoutHash).toBe('ef7fe11a')
    expect(adlerAirport.data.graph.nodes.length).toBe(613)
    expect(adlerAirport.data.graph.edges.length).toBe(1192)
    expect(adlerAirport.data.strips.flat().map(r => r.id)).toEqual(['08L', '26R', '08R', '26L'])
    expect(ADLER_AUTHORED_STANDS.length).toBe(114)
    expect(ADLER_INVENTORY_COUNTS).toEqual({
      contact: 76,
      remote: 14,
      helipads: 6,
      eastRemote: 8,
      cargo: 4,
      marsParents: 10,
      marsChildren: 20,
      totalPrimary: 94,
      total: 114,
      enabledInGreybox: 94,
    })
    expect(adlerAirport.meta.defaultSeed).toBe('ADLER08L')
    expect(adlerAirport.traffic.defaultNarrowbodyCarrier).toBe('NLD')

    const first = buildAdlerDataset()
    const second = buildAdlerDataset()
    expect(first).toEqual(adlerAirport.data)
    expect(second).toEqual(first)
    expect(second).not.toBe(first)
    expect(second.graph).not.toBe(first.graph)
    second.graph.nodes[0].x += 1
    expect(buildAdlerDataset().graph.nodes[0].x).toBe(first.graph.nodes[0].x)

    // Fresh builds from the same parsed pack are deep-equal but independent objects.
    const parsedA = parseAirportTemplate(structuredClone(ADLER_TEMPLATE_FILES))
    const parsedB = parseAirportTemplate(structuredClone(ADLER_TEMPLATE_FILES))
    const modA = buildAirportFromTemplate(parsedA)
    const modB = buildAirportFromTemplate(parsedB)
    expect(modA.data).toEqual(adlerAirport.data)
    expect(modB.data).toEqual(modA.data)
    expect(modA.data).not.toBe(modB.data)
    expect(modA.data.graph).not.toBe(modB.data.graph)
    modA.data.graph.nodes[0].x += 10
    expect(modB.data.graph.nodes[0].x).not.toBe(modA.data.graph.nodes[0].x)
  })

  it('routes GSE deterministically along the shared service-road network', () => {
    const depot = adlerAirport.airside.hangars.find(h => h.id === 'DEPOT-AN')!
    const slot = adlerAirport.airside.getHangarBaySlot!(depot, 'BAGGAGE', 1)
    const first = adlerAirport.airside.routeGseToStand(slot, 'B12', { x: -838, y: 396 })
    const second = adlerAirport.airside.routeGseToStand(slot, 'B12', { x: -838, y: 396 })
    expect(first).toEqual(second)
    expect(first.length).toBeGreaterThan(1)
    expect(first[0].x).toBeGreaterThan(-2050)
    expect(first.every(p => Number.isFinite(p.x) && Number.isFinite(p.y))).toBe(true)
  })

  it('accepts JSON text, object maps and { files } bundles while ignoring extra valid files', () => {
    const files = clonePack()
    const textBundle: LooseFiles = {}
    for (const [name, value] of Object.entries(files)) textBundle[name] = JSON.stringify(value)
    textBundle['notes.json'] = '{"author":"test"}'

    const parsed = parseAirportTemplate({ files: textBundle })
    const built = buildAirportFromTemplate(parsed)
    expect(built.data.layoutHash).toBe('ef7fe11a')
    expect(built.data.graph.nodes.length).toBe(613)

    const parsedMap = parseAirportTemplate(ADLER_TEMPLATE_FILES)
    expect(buildAirportFromTemplate(parsedMap).data).toEqual(built.data)
  })

  it('rejects malformed, oversized and hostile template sources before building', () => {
    expect(() => parseAirportTemplate({})).toThrow(/airport\.json/)
    expect(() =>
      parseAirportTemplate({ 'airport.json': JSON.stringify({ templateVersion: 2 }) }),
    ).toThrow(/templateVersion/)
    expect(() => parseAirportTemplate({ 'airport.json': '{bad json' })).toThrow(/invalid JSON/)

    const traversal = clonePack()
    traversal['airport.json'].files.runways = '../runways.json'
    expect(() => parseAirportTemplate(traversal)).toThrow(/Invalid template file reference/)

    const missingShard = clonePack()
    delete missingShard['airfield/graph.json']
    expect(() => parseAirportTemplate(missingShard)).toThrow(/Missing template file/)

    const misplacedShard = clonePack()
    misplacedShard['graph.json'] = misplacedShard['airfield/graph.json']
    misplacedShard['airport.json'].files.graph = 'graph.json'
    expect(() => parseAirportTemplate(misplacedShard)).toThrow(/expected canonical path/)

    expect(() =>
      parseAirportTemplate({ 'airport.json': '{"templateVersion":1,"__proto__":{"x":1}}' }),
    ).toThrow(/unexpected field/i)

    const hugeNumber = clonePack()
    hugeNumber['airfield/graph.json'].nodes[0].x = 100_001
    expect(() => parseAirportTemplate(hugeNumber)).toThrow(/outside supported range/)

    const angleBracket = clonePack()
    angleBracket['airport.json'].meta.name = '<script>alert(1)</script>'
    expect(() => parseAirportTemplate(angleBracket)).toThrow(/invalid label/i)

    const controlChar = clonePack()
    controlChar['airport.json'].meta.description = 'bad\u0000label'
    expect(() => parseAirportTemplate(controlChar)).toThrow(/invalid label/i)

    const longString = clonePack()
    longString['airport.json'].meta.description = 'A'.repeat(501)
    expect(() => parseAirportTemplate(longString)).toThrow(/invalid label/i)

    const manyFiles = clonePack()
    for (let i = 0; i < 8; i++) manyFiles[`extra${i}.json`] = '{}'
    expect(() => parseAirportTemplate(manyFiles)).toThrow(/too many files/)

    expect(() =>
      parseAirportTemplate({ 'airport.json': ' '.repeat(1_048_577) }),
    ).toThrow(/maximum file size/)

    const bigNumberFile = `0${' '.repeat(800_000)}`
    expect(() =>
      parseAirportTemplate({
        'a.json': bigNumberFile,
        'b.json': bigNumberFile,
        'c.json': bigNumberFile,
      }),
    ).toThrow(/2 MiB total/)

    expect(() =>
      parseAirportTemplate({ '../evil.json': '{}' }),
    ).toThrow(/Invalid template filename/)

    expect(() =>
      parseAirportTemplate({ 'airport.json': '{}', 'notes.txt': '{}' }),
    ).toThrow(/Invalid template filename/)

    const nonJson = clonePack()
    nonJson['notes.json'] = { unsupported: () => 1 }
    expect(() => parseAirportTemplate(nonJson)).toThrow(/not JSON-compatible/)

    let deep: unknown = { leaf: 1 }
    for (let i = 0; i < 70; i++) deep = { next: deep }
    const deepPack = clonePack()
    deepPack['nested.json'] = deep
    expect(() => parseAirportTemplate(deepPack)).toThrow(/nesting too deep/)

    const deepTextPack = clonePack()
    deepTextPack['nested.json'] = `${'{"a":'.repeat(70)}1${'}'.repeat(70)}`
    expect(() => parseAirportTemplate(deepTextPack)).toThrow(/nesting too deep/)
  })

  it('normalizes dropped or picked folder entries via collectTemplateFilesFromEntries', () => {
    const files = collectTemplateFilesFromEntries([
      { path: 'EXMP/airport.json', text: '{"templateVersion":1}' },
      { path: 'EXMP\\airfield\\runways.json', text: '{}' },
      { path: './EXMP/airfield/graph.json', text: '{}' },
      { path: 'EXMP/README.md', text: '# ignore me' },
    ])
    expect(Object.keys(files).sort()).toEqual([
      'airfield/graph.json',
      'airfield/runways.json',
      'airport.json',
    ])

    expect(collectTemplateFilesFromEntries([{ path: 'notes.txt', text: 'nope' }])).toEqual({})
  })

  it('accepts 2-character runway IDs and rejects empty carriers or invalid landside/visual elements', () => {
    const twoChar = customPack('EXMR', 'Two Char Strip')
    twoChar['airfield/runways.json'].strips = [twoChar['airfield/runways.json'].strips[0].map((end: any, i: number) => ({
      ...end,
      id: i === 0 ? '09' : '27',
      reciprocal: i === 0 ? '27' : '09',
    }))]
    twoChar['operations/procedures.json'].runwayRoles = {
      normal: ['MIX'],
      reversed: ['MIX'],
      maintenance: ['CLOSED'],
    }
    const twoCharRunwayErr = errorsFor(twoChar)
    expect(twoCharRunwayErr).not.toMatch(/runway id/i)

    const emptyCarriers = customPack('EXMT')
    emptyCarriers['operations/traffic.json'].carriers = []
    expect(errorsFor(emptyCarriers)).toMatch(/carrier/i)

    const emptyFleet = customPack('EXMT')
    emptyFleet['operations/traffic.json'].carriers[0].shortHaul = []
    emptyFleet['operations/traffic.json'].carriers[0].longHaul = []
    expect(errorsFor(emptyFleet)).toMatch(/shortHaul|longHaul/i)

    const badLandside = customPack('EXMT')
    badLandside['landside/landside.json'].map.roads = ['not-an-object']
    expect(errorsFor(badLandside)).toMatch(/roads\[0\]/i)

    const badVisuals = customPack('EXMT')
    badVisuals['visuals/visuals.json'].pierStyles = { A: { bayPitch: -5 } }
    expect(errorsFor(badVisuals)).toMatch(/bayPitch/i)
  })

  it('validates manifest, graph, runway-role, traffic and route-catalogue schema', () => {
    const badId = customPack('EXMT')
    badId['airport.json'].meta.id = 'exmt'
    expect(errorsFor(badId)).toMatch(/uppercase code/)

    const duplicateNode = customPack('EXMT')
    const graph = duplicateNode['airfield/graph.json']
    graph.nodes[1].id = graph.nodes[0].id
    expect(errorsFor(duplicateNode)).toMatch(/duplicates ".*"/)

    const unresolvedEdge = customPack('EXMT')
    unresolvedEdge['airfield/graph.json'].edges[0].target = 'NO_SUCH_NODE'
    expect(errorsFor(unresolvedEdge)).toMatch(/unknown node/)

    const noStands = customPack('EXMT')
    const noStandGraph = noStands['airfield/graph.json']
    noStandGraph.nodes = noStandGraph.nodes.filter((n: any) => n.kind !== 'STAND' && n.kind !== 'REMOTE_BAY')
    const ids = new Set(noStandGraph.nodes.map((n: any) => n.id))
    noStandGraph.edges = noStandGraph.edges.filter((e: any) => ids.has(e.source) && ids.has(e.target))
    expect(errorsFor(noStands)).toMatch(/at least one STAND or REMOTE_BAY/)

    const roleLength = customPack('EXMT')
    roleLength['operations/procedures.json'].runwayRoles.normal = ['ARR']
    expect(errorsFor(roleLength)).toMatch(/one role per runway strip/)

    const badRole = customPack('EXMT')
    badRole['operations/procedures.json'].runwayRoles.maintenance = ['CLOSED', 'BOGUS']
    expect(errorsFor(badRole)).toMatch(/must be ARR, DEP, MIX, or CLOSED/)

    const badAffinity = customPack('EXMT')
    badAffinity['operations/traffic.json'].standAffinity.rules[0].fallback = 'high'
    expect(errorsFor(badAffinity)).toMatch(/fallback must be a finite number/)

    const duplicateCarrier = customPack('EXMT')
    duplicateCarrier['operations/traffic.json'].carriers.push(structuredClone(duplicateCarrier['operations/traffic.json'].carriers[0]))
    expect(errorsFor(duplicateCarrier)).toMatch(/duplicates/)

    const badPort = customPack('EXMT')
    badPort['operations/routes.json'].routeCatalogue.domesticPorts = ['ABC']
    expect(errorsFor(badPort)).toMatch(/4-character uppercase port code/)

    const duplicatePort = customPack('EXMT')
    duplicatePort['operations/routes.json'].routeCatalogue.intlClosePorts.push('EGLW')
    expect(errorsFor(duplicatePort)).toMatch(/duplicates port "EGLW"/)

    const badHash = customPack('EXMT')
    badHash['airport.json'].dataset.layoutHash = '00000000'
    expect(errorsFor(badHash)).toMatch(/layoutHash mismatch/)

    const geometryBroken = customPack('EXMT')
    delete geometryBroken['airport.json'].dataset.layoutHash
    geometryBroken['airfield/graph.json'].edges[0].length += 25
    const geometryErrors = errorsFor(geometryBroken)
    expect(geometryErrors).toMatch(/edge length does not match geometry/)

    const badReciprocal = customPack('EXMT')
    badReciprocal['airfield/runways.json'].strips[0][0].reciprocal = '99X'
    expect(errorsFor(badReciprocal)).toMatch(/reciprocal designators must match/)

    const tooManyRoads = customPack('EXMT')
    const road = tooManyRoads['airfield/airside.json'].serviceRoads[0]
    tooManyRoads['airfield/airside.json'].serviceRoads = Array.from({ length: 201 }, (_, i) => ({ ...road, id: `ROAD_${i}` }))
    expect(errorsFor(tooManyRoads)).toMatch(/serviceRoads exceeds the 200-entry limit/)

    const tooManyCarriers = customPack('EXMT')
    const carrier = tooManyCarriers['operations/traffic.json'].carriers[0]
    tooManyCarriers['operations/traffic.json'].carriers = Array.from({ length: 65 }, (_, i) => ({
      ...carrier,
      icao: `C${String(i).padStart(3, '0')}`,
    }))
    expect(errorsFor(tooManyCarriers)).toMatch(/carriers exceeds the 64-entry limit/)
  })

  it('evaluates declarative runway roles, stand affinity rules and carrier flight picking', () => {
    const files = customPack('EXCT', 'Declarative Test Airport')
    files['operations/procedures.json'].runwayRoles = {
      normal: ['MIX', 'ARR'],
      reversed: ['DEP', 'ARR'],
      maintenance: ['CLOSED', 'DEP'],
    }
    files['operations/traffic.json'] = {
      carriers: [
        {
          icao: 'TST',
          name: 'Test Air',
          terminal: 'T',
          alliance: 'Independent',
          shortHaul: ['A320'],
          longHaul: [],
          weight: 1,
        },
      ],
      defaultNarrowbodyCarrier: 'TST',
      standAffinity: {
        rules: [
          { carriers: ['TST'], prefixRanks: [{ prefix: 'X', rank: 0 }], fallback: 4 },
          { preferences: ['HELI'], prefixRanks: [{ prefix: 'H', rank: 0 }], fallback: 5 },
          { heavy: true, prefixRanks: [{ prefix: 'C', rank: 0 }], fallback: 6 },
        ],
        carrierTerminalRank: 1,
        defaultPrefixRanks: [{ prefix: 'A', rank: 0 }],
        defaultFallback: 3,
      },
    }

    const mod = buildAirportFromTemplate(parseAirportTemplate(files))
    expect(mod.resolveRunwayRoles(false, false)).toEqual(['MIX', 'ARR'])
    expect(mod.resolveRunwayRoles(true, false)).toEqual(['DEP', 'ARR'])
    expect(mod.resolveRunwayRoles(false, true)).toEqual(['CLOSED', 'DEP'])
    const returned = mod.resolveRunwayRoles(false, false)
    returned[0] = 'CLOSED'
    expect(mod.resolveRunwayRoles(false, false)).toEqual(['MIX', 'ARR'])

    const rank = mod.traffic.standAffinityRank
    expect(rank('X01', 'TST', false, 'A320')).toBe(0)
    expect(rank('Z01', 'TST', false, 'A320')).toBe(4)
    expect(rank('H01', 'ZZZ', false, 'H135')).toBe(0)
    expect(rank('H02', 'ZZZ', true, 'B77W')).toBe(6)
    expect(rank('C01', 'ZZZ', true, 'B77W')).toBe(0)
    expect(rank('A01', 'ZZZ', false, 'A320')).toBe(0)
    expect(rank('Z02', 'ZZZ', false, 'A320')).toBe(3)

    expect(mod.traffic.carriers.map(c => c.icao)).toEqual(['TST'])
    expect(mod.traffic.defaultNarrowbodyCarrier).toBe('TST')
    expect(mod.traffic.pickFlight(() => 0.5, 12 * 3600, false)).toEqual(['TST', 'A320'])
  })

  it('falls back to defineAirport defaults when optional shards are omitted and cold-starts', () => {
    const minimal = customPack('EXMN', 'Example Minimal Airport')
    const manifest = minimal['airport.json']
    manifest.dataset = { variation: 0, arp: { lat: 51, lon: 0 } }
    manifest.files = { runways: 'airfield/runways.json', graph: 'airfield/graph.json' }
    for (const name of Object.keys(minimal)) {
      if (name !== 'airport.json' && name !== 'airfield/runways.json' && name !== 'airfield/graph.json') delete minimal[name]
    }

    const validation = validateAirportTemplateSource(minimal)
    expect(validation.errors).toEqual([])
    const mod = validation.module!
    expect(mod.meta.id).toBe('EXMN')
    expect(mod.data.schemaVersion).toBe('template-v1')
    expect(mod.data.layoutHash).toMatch(/^[0-9a-f]{8}$/)
    expect(mod.data.layoutHash).not.toBe('ef7fe11a')
    expect(mod.airside.hangars).toEqual([])
    expect(mod.airside.exclusionZones.some(z => z.kind === 'RUNWAY_SURFACE')).toBe(true)
    expect(mod.resolveRunwayRoles(false, false)).toEqual(['DEP', 'ARR'])
    expect(mod.traffic.carriers.length).toBeGreaterThanOrEqual(6)
    expect(mod.routeCatalogue).toEqual({
      domesticPorts: [],
      intlClosePorts: [],
      intlFarPorts: [],
      cargoPorts: [],
    })

    const installed = installAirportTemplate(minimal, { seed: 'EXMN0001' })
    expect(installed.meta.id).toBe('EXMN')
    expect(hasAirport('EXMN')).toBe(true)
    const sim = createSimulation({ airport: 'EXMN', seed: 'EXMN0001', mode: 'sandbox' })
    expect(sim.state.airport).toBe('EXMN')
    expect(sim.state.runways.length).toBe(2)
    sim.step(10)
    expect(sim.state.time).toBeGreaterThanOrEqual(10)
  })

  it('installs custom packs atomically, rejects duplicate ICAO codes, and preserves modules on failed replacement', () => {
    const files = customPack('EXMC', 'Example Coast Airport')
    const installed = installAirportTemplate(files, { seed: 'EXMC0001' })
    expect(installed.meta.id).toBe('EXMC')
    expect(installed.data.layoutHash).toBe('ef7fe11a')
    expect(hasAirport('EXMC')).toBe(true)
    expect(listAirports().map(a => a.meta.id)).toEqual(['ADLER', 'CEDAR', 'EXMC'])
    expect(getAirport('EXMC')).toBe(installed)

    const sim = createSimulation({ airport: 'EXMC', seed: 'EXMC0001', mode: 'sandbox' })
    expect(sim.state.airport).toBe('EXMC')
    for (let i = 0; i < 15; i++) sim.step(1)
    expect(sim.state.aircraft.length).toBeGreaterThan(0)
    // Installing a template never mutates the built-in ADLER airport.
    expect(adlerAirport.data.layoutHash).toBe('ef7fe11a')
    expect(adlerAirport.meta.id).toBe('ADLER')

    expect(() => installAirportTemplate(files)).toThrow(/already installed/)

    const brokenReplace = customPack('EXMC', 'Broken Replacement')
    brokenReplace['operations/routes.json'].routeCatalogue.domesticPorts = ['BAD']
    expect(() => installAirportTemplate(brokenReplace, { replace: true })).toThrow()
    expect(getAirport('EXMC')).toBe(installed)
    expect(getAirport('EXMC').meta.name).toBe('Example Coast Airport')

    const replacement = customPack('EXMC', 'Example Coast Airport v2')
    const replaced = installAirportTemplate(replacement, { replace: true, seed: 'EXMC0001' })
    expect(replaced).not.toBe(installed)
    expect(getAirport('EXMC')).toBe(replaced)
    expect(getAirport('EXMC').meta.name).toBe('Example Coast Airport v2')

    unregisterAirport('EXMC')
    expect(hasAirport('EXMC')).toBe(false)
    expect(getAirport().meta.id).toBe('ADLER')
  })

  it('validates the built-in ADLER pack through the controller API without replacing runtime identity', () => {
    const result = validateAirportTemplateSource(ADLER_TEMPLATE_FILES)
    expect(result.errors).toEqual([])
    expect(result.module?.meta.id).toBe('ADLER')
    expect(result.module?.data.layoutHash).toBe('ef7fe11a')
    expect(adlerAirport.meta.id).toBe('ADLER')
    expect(hasAirport('ADLER')).toBe(true)
    expect(listAirports().map(a => a.meta.id)).toEqual(['ADLER', 'CEDAR'])
  })

  it('projects facility half-extents against rotated runway axes during RSA/ILS checks', () => {
    const diagStrip = {
      ...adlerAirport.data.strips[0][0],
      start: { x: 0, y: 0 },
      end: { x: 2000, y: 2000 },
      threshold: { x: 0, y: 0 },
      length: Math.hypot(2000, 2000),
      displaced: 0,
    }
    const diagData = {
      ...adlerAirport.data,
      strips: [[diagStrip, { ...diagStrip, id: diagStrip.reciprocal, reciprocal: diagStrip.id, start: diagStrip.end, end: diagStrip.start, threshold: diagStrip.end }]],
    }
    // Box center at (1000, 1240) sits 240/sqrt(2) = 169.7 m laterally from y=x.
    // Axis-aligned depth/2 = 15 m would falsely pass (154.7 >= 150 m), whereas rotated
    // projection gives projLat = (40 + 15)/sqrt(2) = 38.9 m -> minLat = 130.8 m (< 150 m).
    const errors = validateAirport(diagData as any, {
      facilities: [{ id: 'TEST_FAC', kind: 'RFFS', x: 1000, y: 1240, width: 80, depth: 30 }],
    })
    expect(errors.some((e: string) => e.includes('TEST_FAC infringes') && e.includes('130.8 m'))).toBe(true)
  })

  it('returns an empty route when service roads are disconnected instead of cutting through blocks', () => {
    const router = createServiceRoadRouter({
      hangars: [],
      supportBuildings: [],
      facilities: [],
      serviceRoads: [
        { id: 'N', kind: 'SPINE', points: [{ x: 0, y: 500 }, { x: 200, y: 500 }] },
        { id: 'S', kind: 'SPINE', points: [{ x: 0, y: -500 }, { x: 200, y: -500 }] },
      ],
      exclusionZones: [{ id: 'RWY', kind: 'RUNWAY_SURFACE', minX: -500, maxX: 500, minY: -75, maxY: 75 }],
      getHangarApron: () => ({ minX: 0, maxX: 0, minY: 0, maxY: 0 }),
      isPointInHangarApron: () => false,
      getHangarBaySlot: () => ({ x: 0, y: 0 }),
    } as any)
    expect(router({ x: 50, y: 500 }, { x: 50, y: -500 })).toEqual([])
  })
})
