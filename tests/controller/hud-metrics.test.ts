import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import {
  deriveHudMetrics,
  formatDeltaMvh,
  formatSecondsOrDash,
  formatSigned,
} from '../../src/controller/hudMetrics'

describe('hudMetrics', () => {
  it('handles cold start cleanly with zero NaN/Infinity and dash fallbacks', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'HUDCOLD1', emptyStart: true })
    const m = deriveHudMetrics(sim.state)
    expect(m.movements.total).toBe(0)
    expect(m.movements.rateMvh).toBe(0)
    expect(m.movements.rateDeltaMvh).toBeNull()
    expect(m.movements.aimRateMvh).toBe(50)
    expect(m.score.net).toBe(0)
    expect(m.score.lastDelta).toBeNull()
    expect(m.queues.readbackChecks).toBe(0)
    expect(m.stands.nextTurnReadyInS).toBeNull()
    expect(formatDeltaMvh(m.movements.rateDeltaMvh)).toBe('—')
    expect(formatSecondsOrDash(m.stands.nextTurnReadyInS)).toBe('—')
    expect(formatSigned(0)).toBe('0')
    expect(formatSigned(15)).toBe('+15')
    expect(formatSigned(-8)).toBe('−8')
  })

  it('uses CEDAR FAA metadata and aimRate dynamically', () => {
    const sim = createSimulation({ airport: 'CEDAR', seed: 'HUDCDR1', emptyStart: true })
    const m = deriveHudMetrics(sim.state)
    expect(m.airportId).toBe('CEDAR')
    expect(m.towerFreq).toBe('118.300')
    expect(m.localUtcOffsetH).toBe(-7)
    expect(m.movements.aimRateMvh).toBe(sim.state.weather.vmc ? 80 : 55)
  })

  it('computes flow trend delta only when history spans at least 10 seconds', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'HUDTRD1', emptyStart: true })
    sim.state.stats.report = {
      version: 1,
      events: [
        { id: 'e1', at: 600, simTime: 10, reason: 'movement', delta: 20, label: 'Landed', callsign: 'BAW1' },
        { id: 'e2', at: 1800, simTime: 30, reason: 'departureDelay', delta: -5, label: 'Delay', callsign: 'EZY2' },
      ],
      decisions: [],
      flights: [],
      flow: [
        {
          at: 0, simTime: 0, congestionIndex: 10, movementsPerHour: 12,
          arrivalsQueueDepth: 0, departuresWaiting: 0, holdShortCount: 0, taxiingCount: 0,
          finalCount: 0, occupiedRunways: 0, occupiedStands: 0, totalStands: 10,
          avgDelayS: 10, lvp: false, bottleneck: 'BALANCED',
        },
        {
          at: 4800, simTime: 80, congestionIndex: 35, movementsPerHour: 24,
          arrivalsQueueDepth: 2, departuresWaiting: 1, holdShortCount: 1, taxiingCount: 2,
          finalCount: 1, occupiedRunways: 1, occupiedStands: 3, totalStands: 10,
          avgDelayS: 22, lvp: false, bottleneck: 'RUNWAY',
        },
      ],
      bottleneckCounts: {
        RUNWAY: 1, STANDS: 0, TAXI: 0, ARRIVAL_STACK: 0, WEATHER_LVP: 0, TURNAROUND: 0, BALANCED: 1,
      },
      totals: {
        score: 15, gainTotal: 20, lossTotal: 5, safetyDelta: 0,
        eventCount: 2, decisionCount: 0, flightCount: 0, movementCount: 1, penaltyCount: 1,
      },
    }
    const m = deriveHudMetrics(sim.state)
    expect(m.movements.rateDeltaMvh).toBe(12)
    expect(m.flow.delayTrendS).toBe(12)
    expect(m.score.gainTotal).toBe(20)
    expect(m.score.lossTotal).toBe(5)
    expect(m.score.lastDelta).toBe(-5)
  })
})
