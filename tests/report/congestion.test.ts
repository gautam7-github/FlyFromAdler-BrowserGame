import { describe, expect, it } from 'vitest'
import { computeCongestion } from '../../src/model/report/congestion'

const CALM_EMPTY = {
  openRunways: 2,
  occupiedRunways: 0,
  arrivalsQueueDepth: 0,
  finalCount: 0,
  departuresWaiting: 0,
  holdShortCount: 0,
  taxiingCount: 0,
  occupiedStands: 0,
  totalStands: 44,
  movementsPerHour: 0,
  capacityAim: 50,
  avgDelayS: 0,
  lvp: false,
  crosswindKt: 0,
}

describe('congestion & bottleneck attribution', () => {
  it('returns 0 and BALANCED for an empty calm airfield', () => {
    const res = computeCongestion(CALM_EMPTY)
    expect(res.congestionIndex).toBe(0)
    expect(res.bottleneck).toBe('BALANCED')
    expect(res.factors.length).toBe(6)
  })

  it('attributes runway saturation when runways are occupied and departures queue', () => {
    const res = computeCongestion({
      ...CALM_EMPTY,
      openRunways: 1,
      occupiedRunways: 1,
      holdShortCount: 6,
      departuresWaiting: 5,
    })
    expect(res.congestionIndex).toBeGreaterThan(25)
    expect(res.bottleneck).toBe('RUNWAY')
    expect(res.explanation.toLowerCase()).toContain('runway')
  })

  it('attributes STANDS when stands saturate', () => {
    const res = computeCongestion({ ...CALM_EMPTY, occupiedStands: 42, totalStands: 44 })
    expect(res.bottleneck).toBe('STANDS')
  })

  it('attributes WEATHER_LVP under low visibility procedures', () => {
    const res = computeCongestion({ ...CALM_EMPTY, lvp: true, crosswindKt: 18 })
    expect(res.bottleneck).toBe('WEATHER_LVP')
    expect(res.explanation).toContain('Low Visibility')
  })

  it('is pure and deterministic', () => {
    const input = { ...CALM_EMPTY, occupiedRunways: 1, arrivalsQueueDepth: 4, finalCount: 3, holdShortCount: 2 }
    expect(computeCongestion(input)).toEqual(computeCongestion(input))
  })
})
