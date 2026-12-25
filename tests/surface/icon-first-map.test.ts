import { afterAll, describe, expect, it, vi } from 'vitest'
import { Scope } from '../../src/view/canvas/Scope'
import {
  drawAircraftCategoryIcon,
  drawAlertTriangle,
  drawClosureSymbol,
  drawRunwayModeSymbol,
  drawServiceIcon,
  drawStandStatusGlyph,
  drawVehicleSilhouette,
} from '../../src/view/canvas/map-symbols'
import { createPreStagedTestSimulation } from '../../src/model'
import { prefDefaults } from '../../src/controller/core'

vi.hoisted(() =>
  vi.stubGlobal(
    'Path2D',
    class {
      moveTo() {}
      lineTo() {}
      quadraticCurveTo() {}
      addPath() {}
    },
  ),
)

let root: ReturnType<typeof makeCanvas>, cleanup: () => void, frame: FrameRequestCallback
vi.mock('react', () => ({
  useRef: (v: unknown) => ({ current: v === null ? root : v }),
  useEffect: (f: () => () => void) => {
    cleanup = f()
  },
}))
afterAll(() => vi.unstubAllGlobals())

function recordOps() {
  const ops: { name: string; args: unknown[] }[] = []
  let depth = 0
  const ctx = new Proxy<Record<string, unknown>>(
    { globalAlpha: 1, lineWidth: 1, measureText: (s: string) => ({ width: String(s).length * 6 }) },
    {
      get(target, k: string) {
        if (k in target) return target[k]
        return (...args: unknown[]) => {
          if (args.some(x => typeof x === 'number' && !Number.isFinite(x))) throw Error('Nonfinite ' + k)
          if (k === 'save') depth++
          if (k === 'restore' && --depth < 0) throw Error('Unbalanced restore')
          ops.push({ name: k, args })
          if (k.includes('Gradient')) return { addColorStop() {} }
        }
      },
    },
  )
  return { ctx: ctx as unknown as CanvasRenderingContext2D, ops, depth: () => depth }
}

function makeCanvas() {
  const rec = recordOps()
  const handlers: Record<string, (e: unknown) => void> = {}
  return {
    rec,
    getContext: () => rec.ctx,
    dataset: {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener: (k: string, f: (e: unknown) => void) => {
      handlers[k] = f
    },
    removeEventListener() {},
    style: {},
    setPointerCapture() {},
    clientWidth: 1440,
    clientHeight: 780,
  }
}

describe('Icon-first Alder map symbology', () => {
  it('draws distinct shape-encoded silhouettes day and night with balanced canvas state', () => {
    const shapes = new Map<string, string>()
    for (const isNight of [false, true]) {
      for (const state of ['OPEN', 'IN', 'TURN', 'READY'] as const) {
        const rec = recordOps()
        drawStandStatusGlyph(rec.ctx, 10, 10, 4, state, '#38bdf8', isNight)
        expect(rec.depth()).toBe(0)
        if (isNight) {
          shapes.set(state, rec.ops.map(o => o.name).join(','))
        }
      }
      for (const kind of ['TUG', 'FUEL', 'BAGGAGE', 'ARFF', 'OPS'] as const) {
        const r1 = recordOps()
        drawServiceIcon(r1.ctx, 20, 20, 5.5, kind, 0.45, isNight)
        expect(r1.depth()).toBe(0)
        const r2 = recordOps()
        drawVehicleSilhouette(r2.ctx, kind, 1.2, true, isNight)
        expect(r2.depth()).toBe(0)
      }
      for (const mode of ['ARR', 'DEP', 'MIX', 'CLOSED'] as const) {
        const rec = recordOps()
        drawRunwayModeSymbol(rec.ctx, 15, 15, 5, mode, '#87f1c6')
        expect(rec.depth()).toBe(0)
      }
      for (const [type, wake] of [
        ['C172', 'L'],
        ['A320', 'M'],
        ['A388', 'J'],
      ] as const) {
        const rec = recordOps()
        drawAircraftCategoryIcon(rec.ctx, 0, 0, 0.5, 18, wake, type, '#34d399', isNight)
        expect(rec.depth()).toBe(0)
      }
      const c = recordOps()
      drawClosureSymbol(c.ctx, 0, 0, 10, isNight)
      expect(c.depth()).toBe(0)
      const a = recordOps()
      drawAlertTriangle(a.ctx, 0, 0, 8, isNight)
      expect(a.depth()).toBe(0)
    }

    // OPEN / IN / TURN / READY must not share identical primitive sequences (shape + colour)
    expect(new Set(shapes.values()).size).toBe(4)
  })

  it('keeps runway numerals & safety alerts visible while suppressing unselected callsign clutter and verbose banners', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 })
    vi.stubGlobal('document', { createElement: makeCanvas })
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
      frame = f
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})

    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'ICONMAP1', weather: { windDir: 80, windSpeed: 6 } })
    // Close South strip 08R to verify closure numeral still stays visible
    sim.setRunwayMode!('08R', 'CLOSED')
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    const other = sim.state.aircraft.find(a => a.id !== arr.id && a.state !== 'PARKED_AT_STAND')!
    arr.emergency = 'Hydraulic fault'
    const before = JSON.stringify(sim.state.aircraft)

    root = makeCanvas()
    const props: Parameters<typeof Scope>[0] = {
      sim,
      prefs: { ...prefDefaults, theme: 'Night' },
      selected: '',
      onSelect() {},
      view: 'airport',
    }
    Scope(props)
    try {
      frame(500)
      frame(1000)
      const texts = root.rec.ops.filter(o => o.name === 'fillText').map(o => String(o.args[0]))
      // Runway numerals remain visible even when closed
      expect(texts).toContain('08L')
      expect(texts).toContain('26R')
      expect(texts).toContain('08R')
      expect(texts).toContain('26L')
      // Verbose text banners removed from map
      expect(texts.some(t => t.includes('Active Arrival') || t.includes('Active Departure'))).toBe(false)
      // Safety alert (emergency) stays visible while unselected normal aircraft omit callsign clutter
      expect(texts).toContain(arr.callsign)
      if (other) expect(texts).not.toContain(other.callsign)
    } finally {
      cleanup()
    }
    expect(JSON.stringify(sim.state.aircraft)).toBe(before)
  })

  it('prevents stuck Runway change · 00:00 deadlock on ALDER and auto-flips once clear', () => {
    // 1. Headwind 120° @ 14 kt on 08L/08R must NOT trigger the legacy FAA 100-160° rule
    const headwind = createPreStagedTestSimulation({
      airport: 'ALDER',
      mode: 'sandbox',
      emptyStart: true,
      traffic: 0,
      weather: { windDir: 120, windSpeed: 14 },
      seed: 'RWYFIX01',
    })
    expect(headwind.state.runways[0].id).toBe('08L')
    expect(headwind.state.changeRequired).toBe(false)

    // 2. Shift wind to 260° @ 16 kt -> tailwind on 08L advises change, then auto-executes at 00:00 when clear
    expect(headwind.configureWeather({ windDir: 260, windSpeed: 16 }).ok).toBe(true)
    expect(headwind.state.changeRequired).toBe(true)
    headwind.step(185)
    expect(headwind.state.changeRequired).toBe(false)
    expect(headwind.state.runways[0].id).toBe('26R')
    expect(headwind.state.runways[1].id).toBe('26L')

    // 3. Manual direction flip updates reverse flag generically (no '09' hardcode)
    headwind.configureWeather({ windDir: 90, windSpeed: 8 })
    expect(headwind.setRunwayDirection!('26R', '08L').ok).toBe(true)
    expect(headwind.state.runways[0].id).toBe('08L')
  })

  it('includes grounded 9 midfield GSE depots, 2 ARFF stations, and Jet-A1 FUEL-FARM connected via driveways', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ALDER',
      mode: 'sandbox',
      emptyStart: true,
      traffic: 0,
      seed: 'DEPOTS01',
    })
    expect(sim.state.gse?.hangars.length).toBe(9)
    expect(sim.state.gse?.facilities.filter(f => f.kind === 'FIRE_GARAGE').length).toBe(2)
    const fuelFarm = sim.state.gse?.facilities.find(f => f.kind === 'FUEL_FARM')
    expect(fuelFarm).toBeDefined()
    expect(fuelFarm!.tanks).toBe(4)

    // Render full airside layer with garages, RFFS, and Jet-A1 tanks cleanly at close zoom
    root = makeCanvas()
    const props: Parameters<typeof Scope>[0] = {
      sim,
      prefs: { ...prefDefaults, theme: 'Day' },
      selected: '',
      onSelect() {},
      view: 'airport',
      camera: { preset: 0, change: 1, center: { x: fuelFarm!.x, y: fuelFarm!.y }, scale: 0.9 },
    }
    Scope(props)
    try {
      frame(500)
      frame(1000)
      const texts = root.rec.ops.filter(o => o.name === 'fillText').map(o => String(o.args[0]))
      expect(texts).toContain('Jet-A1')
    } finally {
      cleanup()
    }
  })
})
