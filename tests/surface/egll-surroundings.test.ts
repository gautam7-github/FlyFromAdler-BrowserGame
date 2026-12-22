import { describe, it, expect } from 'vitest'
import { gzipSync } from 'node:zlib'
import surroundings from '../../src/view/canvas/egll-surroundings.json'
// @ts-expect-error ESM build script without .d.ts declarations
import { EGLL_ARP, projectToEnu, douglasPeucker } from '../../scripts/airport/build-egll-surroundings.mjs'

describe('Heathrow (EGLL) Real-World Surroundings & Map Pipeline', () => {
  it('projects EGLL ARP to (0, 0) and places key landmarks in accurate ENU quadrants', () => {
    expect(projectToEnu(EGLL_ARP.lat, EGLL_ARP.lon)).toEqual([0, 0])
    const wraysbury = surroundings.labels.find(l => l.text === 'WRAYSBURY RES')!
    const queenMother = surroundings.labels.find(l => l.text === 'QUEEN MOTHER RES')!
    const hounslow = surroundings.labels.find(l => l.text === 'HOUNSLOW')!
    const m4 = surroundings.labels.find(l => l.text === 'M4')!
    const m25 = surroundings.labels.find(l => l.text === 'M25')!
    const windsor = surroundings.labels.find(l => l.text === 'WINDSOR')!

    // Wraysbury Reservoir is southwest of ARP
    expect(wraysbury.x).toBeLessThan(-3000)
    expect(wraysbury.y).toBeLessThan(-1000)
    // Queen Mother Reservoir is west-northwest of T5
    expect(queenMother.x).toBeLessThan(-4500)
    expect(queenMother.y).toBeGreaterThan(500)
    // Hounslow is east of ARP under 27L/27R finals
    expect(hounslow.x).toBeGreaterThan(4000)
    // M4 is north, M25 is west, Windsor is far west
    expect(m4.y).toBeGreaterThan(2000)
    expect(m25.x).toBeLessThan(-2500)
    expect(windsor.x).toBeLessThan(-9000)
  })

  it('simplifies polylines via Douglas-Peucker and quantizes all dataset coordinates to integer meters', () => {
    const simplified = douglasPeucker([[0, 0], [50, 2], [100, 0]], 15)
    expect(simplified).toEqual([[0, 0], [100, 0]])

    for (const group of [surroundings.urban, surroundings.water, surroundings.rivers, surroundings.roads]) {
      for (const item of group) {
        for (const [x, y] of item.points) {
          expect(Number.isInteger(x)).toBe(true)
          expect(Number.isInteger(y)).toBe(true)
        }
      }
    }
  })

  it('stays well within the 60 KB gzipped offline budget and includes all required layers, EGWU, and HS1-HS5', () => {
    const gz = gzipSync(JSON.stringify(surroundings)).length
    expect(gz).toBeLessThan(60_000)
    expect(surroundings.water.map(w => w.name)).toEqual(
      expect.arrayContaining(['Wraysbury Reservoir', 'King George VI Reservoir', 'Queen Mother Reservoir'])
    )
    expect(surroundings.rivers.map(r => r.name)).toEqual(
      expect.arrayContaining(['River Thames', "Duke of Northumberland's River", 'Longford River'])
    )
    expect(surroundings.roads.map(r => r.name)).toEqual(
      expect.arrayContaining(['M25', 'M4', 'M4 Spur', 'A30', 'A4 Bath Road', 'A3044 Stanwell Moor Road'])
    )
    expect(surroundings.hotSpots.map(h => h.id)).toEqual(['HS1', 'HS2', 'HS3', 'HS4', 'HS5'])
    expect(surroundings.labels.some(l => l.text === 'RAF NORTHOLT (EGWU)' && l.kind === 'airport')).toBe(true)
    expect(surroundings.labels.some(l => l.text === 'WINDSOR CASTLE')).toBe(true)
  })
})
