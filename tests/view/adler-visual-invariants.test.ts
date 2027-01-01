import { describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'

vi.hoisted(() => {
  if (typeof globalThis.Path2D === 'undefined') {
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} addPath() {} })
  }
})

import { createSimulation, getAirport } from '../../src/model'
import { ADLER_GRID, adlerToWorld } from '../../src/model/airports/adler/visuals/layout'
import { ADLER_LANDSIDE_MAP } from '../../src/model/airports/adler/compat/landside'
import { ADLER_AUTHORED_STANDS } from '../../src/model/airports/adler/compat/stands'
import { prefDefaults } from '../../src/controller/core'
import { getSolarState, localShadowOffset, worldShadowVector } from '../../src/view/canvas/day-night'
import { paintAirsideBase, paintAirside } from '../../src/view/canvas/airside'
import { paintAircraftModel } from '../../src/view/canvas/aircraft-models'
import { paintAlsStrobes, paintBase, paintBaseLabels, type Camera } from '../../src/view/canvas/map'

function makeMockCtx() {
  const ctx = new Proxy<Record<string, unknown>>(
    {
      globalAlpha: 1,
      lineWidth: 1,
      measureText: (s: string) => ({ width: String(s).length * 6 }),
    },
    {
      get(target, k: string) {
        if (k in target) return target[k]
        return (..._args: unknown[]) => {
          if (k.includes('Gradient')) return { addColorStop() {} }
        }
      },
    },
  )
  return ctx as unknown as CanvasRenderingContext2D
}

describe('ADLER Airport CEO orthographic visual invariants', () => {
  it('updates Auto cacheBucket when solar azimuth shifts shadows and aligns localShadowOffset with worldShadowVector', () => {
    const morning = getSolarState(7 * 3600, 'Auto')
    const noon = getSolarState(12.75 * 3600, 'Auto')
    const afternoon = getSolarState(17 * 3600, 'Auto')
    expect(morning.cacheBucket).not.toBe(noon.cacheBucket)
    expect(noon.cacheBucket).not.toBe(afternoon.cacheBucket)

    const ws = worldShadowVector(noon, 1, 20)
    const lsEast = localShadowOffset(noon, Math.PI / 2, 1, 20)
    // Rotate local shadow back to world coordinates (+heading clockwise).
    const backX = lsEast.dx * Math.cos(Math.PI / 2) - lsEast.dy * Math.sin(Math.PI / 2)
    const backY = lsEast.dx * Math.sin(Math.PI / 2) + lsEast.dy * Math.cos(Math.PI / 2)
    expect(backX).toBeCloseTo(ws.dx, 5)
    expect(backY).toBeCloseTo(ws.dy, 5)
  })

  it('contains Tide Hall, public curbs, and surface car parks inside the reclaimed island bounds with no duplicate cargo building', () => {
    // Reclaimed island canvas bounds from map.ts: fx=-3520, fy=-1700, fw=7160, fh=4200
    const islandMinX = -3520
    const islandMaxX = 3640
    const islandMinY = -1700
    const islandMaxY = 2500

    const headMin = adlerToWorld(ADLER_GRID.headhouse.minX, ADLER_GRID.headhouse.minY)
    const headMax = adlerToWorld(ADLER_GRID.headhouse.maxX, ADLER_GRID.headhouse.maxY)
    expect(headMin.x).toBeGreaterThan(islandMinX)
    expect(headMax.x).toBeLessThan(islandMaxX)
    expect(-headMin.y).toBeLessThan(islandMaxY)
    expect(-headMax.y).toBeGreaterThan(islandMinY)

    expect(ADLER_LANDSIDE_MAP.buildings.some(b => b.id === 'CARGO_SHEDS')).toBe(false)
    const carparks = ADLER_LANDSIDE_MAP.zones.filter(z => z.kind === 'CARPARK')
    expect(carparks.length).toBeGreaterThanOrEqual(2)
    for (const cp of carparks) {
      expect(-cp.y + (cp.depth ?? 0) * 0.5).toBeLessThan(islandMaxY)
    }

    const hliPads = ADLER_AUTHORED_STANDS.filter(s => s.id.startsWith('HLI'))
    expect(hliPads.map(s => s.id)).toEqual(['HLI00', 'HLI01', 'HLI02', 'HLI03', 'HLI04', 'HLI05'])
    expect(hliPads.every(s => s.helipad)).toBe(true)

    // Cargo stands F01/F02 have zero passenger jetbridges
    const simCheck = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'GATECHK1' })
    expect(simCheck.state.gates?.gates.F01?.installedBridges).toBe(0)
    expect(simCheck.state.gates?.gates.F02?.installedBridges).toBe(0)

    // CARGO_SE_APPROACH must never intersect LOGISTICS-E building footprint
    const log = getAirport('ADLER').airside.supportBuildings.find(b => b.id === 'LOGISTICS-E')!
    const cargoRoad = ADLER_LANDSIDE_MAP.roads.find(r => r.id === 'CARGO_SE_APPROACH')!
    for (const pt of cargoRoad.points) {
      const inside =
        pt.x > log.x - log.width * 0.5 &&
        pt.x < log.x + log.width * 0.5 &&
        pt.y > log.y - log.depth * 0.5 &&
        pt.y < log.y + log.depth * 0.5
      expect(inside).toBe(false)
    }

    // FUEL-FARM east edge stays inside main apron east boundary (ax=-3020, aw=5280 -> +2260)
    const fuel = getAirport('ADLER').airside.facilities?.find(f => f.kind === 'FUEL_FARM')!
    expect(fuel.x + fuel.width * 0.5).toBeLessThanOrEqual(2260)
  })

  it('renders base, airside base, labels, and aircraft cleanly on a headless mock canvas with zero Math.random/Date.now in canvas renderers', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'endless', seed: 'VISINV01' })
    const g = makeMockCtx()
    const cam: Camera = { x: 0, y: 0, scale: 0.25, cx: 640, cy: 360, w: 1280, h: 720 }
    const solar = getSolarState(12 * 3600, 'Day')

    expect(() => paintBase(g, sim.state, cam, prefDefaults, 'airport', false, false, true)).not.toThrow()
    expect(() => paintAirsideBase(g, cam, sim.state, solar)).not.toThrow()
    expect(() => paintBaseLabels(g, sim.state, cam, prefDefaults, solar)).not.toThrow()
    expect(() => paintAirside(g, cam, sim.state, false, solar)).not.toThrow()

    const dummy = {
      id: 'T1',
      callsign: 'NLD101',
      type: 'A320',
      length: 37.6,
      span: 35.8,
      heading: 1.2,
      z: 0,
      gs: 0,
      state: 'PARKED_AT_STAND',
      beacon: false,
      emergency: false,
    } as unknown as Parameters<typeof paintAircraftModel>[3]
    expect(() => paintAircraftModel(g, 200, 200, dummy, 1, 0, '#34D399', false, false, false, solar)).not.toThrow()

    const canvasDir = path.resolve(process.cwd(), 'src/view/canvas')
    for (const file of fs.readdirSync(canvasDir)) {
      if (!file.endsWith('.ts') && !file.endsWith('.tsx')) continue
      const raw = fs.readFileSync(path.join(canvasDir, file), 'utf8')
      const src = raw.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
      expect(src, file).not.toMatch(/\bMath\.random\s*\(/)
      expect(src, file).not.toMatch(/\bDate\.now\s*\(/)
    }

    const acSrc = fs.readFileSync(path.join(canvasDir, 'aircraft-models.ts'), 'utf8')
    expect(acSrc.indexOf('fuselageW:')).toBeGreaterThan(-1)
    expect(acSrc.indexOf('fuselageW:')).toBeLessThan(acSrc.indexOf('wingRootY:'))
    expect(acSrc).not.toMatch(/createLinearGradient\s*\(/)

    // Dynamic 2 Hz ALS strobes overlay renders cleanly at night without mutating cached bg
    const nightSolar = getSolarState(23 * 3600, 'Night')
    expect(() => paintAlsStrobes(g, sim.state, cam, prefDefaults, nightSolar, 1.25)).not.toThrow()

    // ICAO Annex 14 LEFT-side perpendicular PAPI wing bar and no 28/10-only ALS gate
    const mapSrc = fs.readFileSync(path.join(canvasDir, 'map.ts'), 'utf8')
    expect(mapSrc).toContain('r.displaced+300,-py')
    expect(mapSrc).toContain('rx,py')
    expect(mapSrc).toContain('const py=W*.96+i*9')
    expect(mapSrc).not.toContain("r.id.startsWith('28')||r.id.startsWith('10')")

    // Taxiway signs drop 4-runway allowlist and allow reciprocal hold shorts when strip is open
    const twySrc = fs.readFileSync(path.join(canvasDir, 'taxiways.ts'), 'utf8')
    expect(twySrc).not.toContain("name==='08L'||name==='08R'||name==='26L'||name==='26R'")
    expect(twySrc).toContain('r.id===n.runway||r.reciprocal===n.runway')

    // stands.ts no longer renders unconditional fake static trucks; live s.gse.vehicles are sole authority
    const standsSrc = fs.readFileSync(path.join(canvasDir, 'stands.ts'), 'utf8')
    expect(standsSrc).not.toContain("drawVehicleSvgOrFallback(g, 'vehicles/veh-catering-truck'")
    expect(standsSrc).not.toContain("drawVehicleSvgOrFallback(g, 'vehicles/veh-belt-loader'")
    expect(standsSrc).not.toContain("drawSvgAsset(g, 'vehicles/veh-lavatory-truck'")
    expect(standsSrc).toContain('a.fuelSpillActive')
    expect(standsSrc).toContain('ig.conesPlaced && !a.beacon')
    expect(standsSrc).toContain('getAircraftServicePointsLocal')
    expect(acSrc).toContain('getAircraftServicePointsLocal')
  })
})
