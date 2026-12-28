import { describe, expect, it, vi } from 'vitest'
import { createPreStagedTestSimulation, FT } from '../../src/model'
import { Scope } from '../../src/view/canvas/Scope'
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

let root: ReturnType<typeof makeCanvas>
let cleanup: () => void = () => {}
let frame: FrameRequestCallback
const strokedRings: { style: string; lineWidth: number; r: number }[] = []

vi.mock('react', () => ({
  useRef: (v: unknown) => ({ current: v === null ? root : v }),
  useEffect: (f: () => () => void) => {
    cleanup = f()
  },
}))

function makeCanvas() {
  let strokeStyle = ''
  let lineWidth = 1
  const arcs: number[] = []
  const ctx = new Proxy<Record<string, unknown>>(
    {
      globalAlpha: 1,
      measureText: (s: string) => ({ width: String(s).length * 6 }),
      get strokeStyle() {
        return strokeStyle
      },
      set strokeStyle(v: string) {
        strokeStyle = v
      },
      get lineWidth() {
        return lineWidth
      },
      set lineWidth(v: number) {
        lineWidth = v
      },
    },
    {
      get(target, k: string) {
        if (k in target) return target[k]
        return (...args: unknown[]) => {
          if (k === 'arc' && typeof args[2] === 'number') arcs.push(args[2])
          if (k === 'stroke' && arcs.length) {
            strokedRings.push({ style: strokeStyle, lineWidth, r: arcs[arcs.length - 1] })
            arcs.length = 0
          }
          if (k.includes('Gradient')) return { addColorStop() {} }
        }
      },
    },
  )
  return {
    getContext: () => ctx,
    dataset: {},
    getBoundingClientRect: () => ({ left: 0, top: 0 }),
    addEventListener() {},
    removeEventListener() {},
    style: {},
    setPointerCapture() {},
    clientWidth: 1440,
    clientHeight: 780,
  }
}

describe('Silent spatial warnings & pilot traffic-in-sight reporting', () => {
  it('draws amber pulsing halo only after >30 s clearance wait and red ring only when beacon on or conflict imminent', () => {
    vi.stubGlobal('window', { devicePixelRatio: 1 })
    vi.stubGlobal('document', { createElement: makeCanvas })
    vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} })
    vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => {
      frame = f
      return 1
    })
    vi.stubGlobal('cancelAnimationFrame', () => {})

    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'SPATIAL1', mode: 'sandbox' })
    const a = sim.state.aircraft.find(x => x.kind === 'arrival')!
    a.state = 'APPROACH'
    a.runway = ''
    a.cleared = false
    a.beacon = false
    a.tcas = undefined
    a.z = 1200 * FT
    a.x = -500
    a.y = 0
    a.since = sim.state.time - 10
    sim.state.aircraft = [a]

    const renderOnce = () => {
      strokedRings.length = 0
      root = makeCanvas()
      Scope({
        sim,
        prefs: { ...prefDefaults },
        selected: '',
        onSelect() {},
        view: 'airport',
      })
      try {
        frame(1000)
      } finally {
        cleanup()
      }
      const amber = strokedRings.filter(r => r.style.startsWith('rgba(245,158,11,'))
      const red = strokedRings.filter(r => r.style === 'rgba(239,68,68,0.85)')
      return { amber: amber.length, red: red.length }
    }

    // Waiting 10 s with beacon off and no conflict: neither ring.
    expect(renderOnce()).toEqual({ amber: 0, red: 0 })

    // Waiting 45 s with beacon on airborne and no conflict: neither ring.
    a.since = sim.state.time - 45
    a.beacon = true
    expect(renderOnce()).toEqual({ amber: 0, red: 0 })

    // Waiting 75 s: subtle pulsing amber halo appears, still no red ring while airborne without conflict.
    a.since = sim.state.time - 75
    expect(renderOnce()).toEqual({ amber: 1, red: 0 })

    // Apron beacon hazard (pushing back with beacon on) triggers thin red ring.
    a.state = 'PUSHING_BACK'
    expect(renderOnce()).toEqual({ amber: 0, red: 1 })

    // Airborne without beacon but TCAS TA imminent: thin red ring appears.
    a.state = 'APPROACH'
    a.beacon = false
    a.tcas = {
      sl: 4,
      phase: 'TA',
      advisory: 'TA',
      targetVsFpm: 0,
      currentVsFpm: 0,
      reactAt: 0,
      lastSenseChangeAt: 0,
      inhibited: false,
    }
    expect(renderOnce()).toEqual({ amber: 1, red: 1 })
  })

  it('asks pilot to report traffic honestly based on VMC visibility, LVP, and forward cockpit arc', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'TRAFRPT1', mode: 'sandbox' })
    const arrs = sim.state.aircraft
      .filter(x => x.kind === 'arrival' && x.z > 20 * FT)
      .sort((x, y) => x.distance - y.distance)
    const [lead, trail] = arrs
    lead.state = trail.state = 'APPROACH'
    lead.fms = trail.fms = undefined
    lead.runway = trail.runway = '26R'
    sim.state.weather.vmc = true
    sim.state.weather.lvp = false
    sim.state.weather.visibility = 15000

    // Trailing arrival sees lead dead ahead inside 15 km VMC visibility.
    expect(sim.actions(trail.id)).toContain('traffic')
    const req = sim.command(trail.id, 'traffic', lead.callsign)
    expect(req.ok).toBe(true)
    expect(req.message).toContain('report traffic in sight')
    for (let i = 0; i < 80 && trail.pending; i++) sim.step(0.5)
    expect(sim.state.radio.some(r => r.from === trail.callsign && r.text.includes('Traffic in sight'))).toBe(true)

    // Lead looking back at trailing traffic behind tail -> negative contact.
    const behindLogCount = sim.state.radio.length
    expect(sim.command(lead.id, 'traffic', trail.callsign).ok).toBe(true)
    for (let i = 0; i < 80 && lead.pending; i++) sim.step(0.5)
    expect(sim.state.radio.slice(behindLogCount).some(r => r.from === lead.callsign && r.text.includes('Negative contact'))).toBe(true)

    // LVP / low-visibility IMC blocks visual sighting even dead ahead.
    sim.state.weather.lvp = true
    sim.state.weather.vmc = false
    sim.state.weather.visibility = 400
    const lvpLogCount = sim.state.radio.length
    expect(sim.command(trail.id, 'traffic', lead.callsign).ok).toBe(true)
    for (let i = 0; i < 80 && trail.pending; i++) sim.step(0.5)
    expect(sim.state.radio.slice(lvpLogCount).some(r => r.from === trail.callsign && r.text.includes('Negative contact'))).toBe(true)
  })
})
