import { describe, it, expect } from 'vitest'
import { gzipSync } from 'node:zlib'
import surroundings from '../../src/view/canvas/egll-surroundings.json'

const EGLL_ARP = { lat: 51.470022, lon: -0.454295 }
const DEG = Math.PI / 180
const EARTH_R = 6378137

function projectToEnu(lat: number, lon: number, arp = EGLL_ARP): [number, number] {
  const x = EARTH_R * (lon - arp.lon) * DEG * Math.cos(arp.lat * DEG)
  const y = EARTH_R * (lat - arp.lat) * DEG
  return [x, y]
}

function perpDistance(pt: [number, number], a: [number, number], b: [number, number]): number {
  const dx = b[0] - a[0]
  const dy = b[1] - a[1]
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-9) return Math.hypot(pt[0] - a[0], pt[1] - a[1])
  const t = Math.max(0, Math.min(1, ((pt[0] - a[0]) * dx + (pt[1] - a[1]) * dy) / lenSq))
  return Math.hypot(pt[0] - (a[0] + t * dx), pt[1] - (a[1] + t * dy))
}

function douglasPeucker(points: [number, number][], toleranceM: number): [number, number][] {
  if (points.length <= 2) return points
  let maxDist = -1
  let index = 0
  const first = points[0]
  const last = points[points.length - 1]
  for (let i = 1; i < points.length - 1; i++) {
    const d = perpDistance(points[i], first, last)
    if (d > maxDist) {
      maxDist = d
      index = i
    }
  }
  if (maxDist > toleranceM) {
    const left = douglasPeucker(points.slice(0, index + 1), toleranceM)
    const right = douglasPeucker(points.slice(index), toleranceM)
    return [...left.slice(0, -1), ...right]
  }
  return [first, last]
}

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
