import { describe, expect, it, vi } from 'vitest'
import { createSimulation } from '../../src/model'
import { getAirport } from '../../src/model/airports'
import type { Runway } from '../../src/model/types'
import { prefDefaults } from '../../src/controller/core'
import { getSolarState } from '../../src/view/canvas/day-night'
import {
  computePerimeterSensorPoints,
  paintBuildingDepth,
  paintCorrugatedDeck,
  paintPierCutaway,
  roofSvgAlpha,
} from '../../src/view/canvas/building-style'

function mockCanvasContext() {
  const ops: string[] = []
  const fills: string[] = []
  let fillStyle = ''
  let strokeStyle = ''
  let lineWidth = 1
  const ctx = {
    get fillStyle() {
      return fillStyle
    },
    set fillStyle(v: string) {
      fillStyle = v
    },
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
    beginPath: vi.fn(() => ops.push('beginPath')),
    roundRect: vi.fn(() => ops.push('roundRect')),
    rect: vi.fn(() => ops.push('rect')),
    fill: vi.fn(() => {
      ops.push('fill')
      fills.push(fillStyle)
    }),
    stroke: vi.fn(() => ops.push('stroke')),
    fillRect: vi.fn(() => {
      ops.push('fillRect')
      fills.push(fillStyle)
    }),
  } as unknown as CanvasRenderingContext2D
  return { ctx, ops, fills }
}

function makeRunway(id: string, reciprocal: string, startX: number, startY: number, endX: number, endY: number): Runway {
  return {
    id,
    reciprocal,
    start: { x: startX, y: startY },
    end: { x: endX, y: endY },
    threshold: { x: startX, y: startY },
    heading: Math.atan2(endX - startX, endY - startY),
    length: Math.hypot(endX - startX, endY - startY),
    width: 45,
    active: 'MIX',
    status: 'FREE',
    wake: 0,
    headwind: 0,
    crosswind: 0,
    displaced: 0,
    tora: Math.hypot(endX - startX, endY - startY),
    lda: Math.hypot(endX - startX, endY - startY),
    holds: [],
    exits: [],
  }
}

describe('building-style exterior depth, contrast & sensor siting helpers', () => {
  it('defaults roofView preference to exterior', () => {
    expect(prefDefaults.roofView).toBe('exterior')
  })

  it('attenuates static daylight building SVGs in Night and Obsidian modes', () => {
    const day = getSolarState(12 * 3600, 'Day')
    const night = getSolarState(2 * 3600, 'Night')
    const obsidian = getSolarState(2 * 3600, 'Obsidian')
    expect(roofSvgAlpha(day)).toBe(1)
    expect(roofSvgAlpha(night)).toBeLessThanOrEqual(0.55)
    expect(roofSvgAlpha(obsidian)).toBeLessThanOrEqual(0.45)
  })

  it('draws shadow, contact AO skirt, hull, and daylight parapet bevels', () => {
    const day = getSolarState(12 * 3600, 'Day')
    const { ctx, ops } = mockCanvasContext()
    paintBuildingDepth(ctx, 10, 20, 120, 80, 6, day, {
      fill: '#94a3b8',
      stroke: '#334155',
    })
    expect(ops.filter(o => o === 'fill')).toHaveLength(3)
    expect(ops.filter(o => o === 'stroke')).toHaveLength(1)
    expect(ops.filter(o => o === 'fillRect')).toHaveLength(4)
  })

  it('suppresses bright daylight parapet bevels in Obsidian tactical dark mode', () => {
    const obsidian = getSolarState(2 * 3600, 'Obsidian')
    const { ctx, ops } = mockCanvasContext()
    paintBuildingDepth(ctx, 0, 0, 100, 60, 4, obsidian, {
      fill: '#1f2d3b',
      stroke: '#4f6d86',
      shadowOffsetOverride: { dx: 0, dy: 0, alpha: 0 },
    })
    expect(ops.filter(o => o === 'fill')).toHaveLength(1)
    expect(ops.filter(o => o === 'fillRect')).toHaveLength(0)
  })

  it('gates corrugated deck ribs by zoom and handles both orientations', () => {
    const day = getSolarState(12 * 3600, 'Day')
    const low = mockCanvasContext()
    paintCorrugatedDeck(low.ctx, 0, 0, 100, 50, 0.1, day)
    expect(low.ops).toHaveLength(0)

    const vert = mockCanvasContext()
    paintCorrugatedDeck(vert.ctx, 0, 0, 100, 50, 0.3, day, { step: 20 })
    expect(vert.ops.filter(o => o === 'fillRect').length).toBeGreaterThanOrEqual(5)

    const horiz = mockCanvasContext()
    paintCorrugatedDeck(horiz.ctx, 0, 0, 100, 60, 0.3, day, { step: 20, horizontal: true })
    expect(horiz.ops.filter(o => o === 'fillRect').length).toBeGreaterThanOrEqual(3)
  })

  it('renders subdued Day cutaway zones with zoom-gated seating', () => {
    const day = getSolarState(12 * 3600, 'Day')
    const vFar = mockCanvasContext()
    paintPierCutaway(vFar.ctx, 0, 0, 80, 300, 0.12, day, true)
    const vNear = mockCanvasContext()
    paintPierCutaway(vNear.ctx, 0, 0, 80, 300, 0.45, day, true)
    expect(vNear.ops.length).toBeGreaterThan(vFar.ops.length)

    // Day floor slab luminance must remain subdued below bright aircraft/markings.
    const floorHex = vFar.fills[0]
    const rgb = floorHex.match(/\d+/g)?.map(Number) ?? [
      parseInt(floorHex.slice(1, 3), 16),
      parseInt(floorHex.slice(3, 5), 16),
      parseInt(floorHex.slice(5, 7), 16),
    ]
    expect(Math.max(...rgb)).toBeLessThan(205)

    const hNear = mockCanvasContext()
    paintPierCutaway(hNear.ctx, 0, 0, 300, 80, 0.45, day, false)
    expect(hNear.ops.filter(o => o === 'fillRect').length).toBeGreaterThan(10)
  })

  it('keeps ADLER perimeter sensors >= 155 m (with z=0.35 radius) clear of every runway strip', () => {
    const sim = createSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'BLDG-SENS' })
    const mod = getAirport(sim.state.airport)
    const buildings = [
      ...(sim.state.gse?.hangars ?? []).map(h => ({ x: h.x, y: h.y, width: h.width, depth: h.depth })),
      ...(sim.state.gse?.facilities ?? []).map(f => ({ x: f.x, y: f.y, width: f.width, depth: f.depth })),
      ...mod.airside.supportBuildings.map(b => ({ x: b.x, y: b.y, width: b.width, depth: b.depth })),
    ]
    const sensors = computePerimeterSensorPoints(
      sim.state.runways,
      mod.data.graph,
      mod.airside.exclusionZones,
      buildings,
    )
    // 2 physical strips -> 2 anemometers + 4 noise monitors.
    expect(sensors.filter(s => s.kind === 'anemometer')).toHaveLength(2)
    expect(sensors.filter(s => s.kind === 'noise-monitor')).toHaveLength(4)

    for (const sp of sensors) {
      const spriteRadiusM = (sp.kind === 'anemometer' ? 10 : 9) * 0.5
      for (const r of sim.state.runways) {
        const dx = r.end.x - r.start.x
        const dy = r.end.y - r.start.y
        const len = Math.hypot(dx, dy)
        const ux = dx / len
        const uy = dy / len
        const cross = Math.abs((sp.x - r.start.x) * -uy + (sp.y - r.start.y) * ux)
        expect(cross - spriteRadiusM).toBeGreaterThanOrEqual(155)
      }
    }
    sim.dispose?.()
  })

  it('handles centered single-runway, close parallel strips, and dual-side blocked airports safely', () => {
    // 1. Centered single runway -> valid sensors on outer side.
    const centered = [makeRunway('09', '27', -1500, 0, 1500, 0), makeRunway('27', '09', 1500, 0, -1500, 0)]
    const cPts = computePerimeterSensorPoints(centered)
    expect(cPts.filter(p => p.kind === 'anemometer')).toHaveLength(1)
    expect(Math.abs(cPts[0].y)).toBeCloseTo(165, 4)

    // 2. Close parallel runways (220 m apart) -> inner gap rejected, outer sides chosen.
    const close = [
      makeRunway('09L', '27R', -1500, 110, 1500, 110),
      makeRunway('27R', '09L', 1500, 110, -1500, 110),
      makeRunway('09R', '27L', -1500, -110, 1500, -110),
      makeRunway('27L', '09R', 1500, -110, -1500, -110),
    ]
    const pPts = computePerimeterSensorPoints(close)
    for (const p of pPts) {
      expect(Math.abs(p.y)).toBeGreaterThan(250)
    }

    // 3. Dual-side terminal exclusion boxes blocking both sides -> sensors skipped, never placed inside terminals.
    const boxes = [
      { id: 'T_N', kind: 'TERMINAL' as const, minX: -2000, maxX: 2000, minY: 100, maxY: 400 },
      { id: 'T_S', kind: 'TERMINAL' as const, minX: -2000, maxX: 2000, minY: -400, maxY: -100 },
    ]
    expect(computePerimeterSensorPoints(centered, undefined, boxes)).toHaveLength(0)
  })
})
