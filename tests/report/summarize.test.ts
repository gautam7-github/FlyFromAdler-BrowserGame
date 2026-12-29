import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'
import { createMatchReport, recordDecision, recordFlowSample, recordScore, upsertFlight } from '../../src/model/report/score-ledger'
import {
  buildCompactReportSummary,
  buildNarrativeBullets,
  flightScoreTable,
  flowKpis,
  gradeGateStatus,
  summarizeScoreBreakdown,
} from '../../src/model/report/summarize'

describe('match report selectors & telemetry export', () => {
  it('summarizes breakdown, flight filters, flow KPIs, and narrative bullets cleanly', () => {
    const r = createMatchReport()
    upsertFlight(r, { flightId: 'a1', callsign: 'NLD100', type: 'A320', wake: 'M', kind: 'arrival', spawnedAt: 0, scoreDelta: 115, gainTotal: 115, movements: 1 })
    upsertFlight(r, { flightId: 'd1', callsign: 'ALB200', type: 'B738', wake: 'M', kind: 'departure', spawnedAt: 10, scoreDelta: -50, lossTotal: 50, penalties: 1, delayS: 120 })
    recordScore(r, { at: 600, simTime: 10, callsign: 'NLD100', flightId: 'a1', reason: 'movement', label: 'Movement cleared', delta: 100 })
    recordScore(r, { at: 610, simTime: 10.2, callsign: 'NLD100', flightId: 'a1', reason: 'rapidExit', label: 'Rapid exit bonus', delta: 15 })
    recordScore(r, { at: 1200, simTime: 20, callsign: 'ALB200', flightId: 'd1', reason: 'goAround', label: 'Go-around: traffic', delta: -50 })
    recordDecision(r, { at: 300, simTime: 5, callsign: 'NLD100', flightId: 'a1', action: 'land', outcome: 'accepted' })
    recordDecision(r, { at: 400, simTime: 6.7, callsign: 'ALB200', flightId: 'd1', action: 'takeoff', outcome: 'rejected', resultMessage: 'Runway occupied' })
    recordFlowSample(r, {
      at: 900,
      simTime: 15,
      congestionIndex: 62,
      movementsPerHour: 40,
      arrivalsQueueDepth: 3,
      departuresWaiting: 2,
      holdShortCount: 4,
      taxiingCount: 3,
      finalCount: 2,
      occupiedRunways: 1,
      occupiedStands: 8,
      totalStands: 44,
      avgDelayS: 45,
      lvp: true,
      bottleneck: 'RUNWAY',
    })
    r.bottleneckCounts.RUNWAY = 1

    const bd = summarizeScoreBreakdown(r)
    expect(bd.net).toBe(65)
    expect(bd.gainTotal).toBe(115)
    expect(bd.lossTotal).toBe(50)
    expect(bd.gains.map(g => g.reason)).toEqual(['movement', 'rapidExit'])
    expect(bd.losses.map(l => l.reason)).toEqual(['goAround'])

    expect(flightScoreTable(r, 'penalized').map(f => f.callsign)).toEqual(['ALB200'])
    expect(flightScoreTable(r, 'arrival').map(f => f.callsign)).toEqual(['NLD100'])
    expect(flightScoreTable(r, 'all', 'delay').map(f => f.callsign)).toEqual(['ALB200', 'NLD100'])

    const kpis = flowKpis(r)
    expect(kpis.peakCongestion).toBe(62)
    expect(kpis.peakBottleneck).toBe('RUNWAY')
    expect(kpis.lvpSamples).toBe(1)

    const bullets = buildNarrativeBullets(r, 6 * 3600)
    expect(bullets.some(b => b.includes('Net +65 pts'))).toBe(true)
    expect(bullets.some(b => b.includes('Peak congestion 62/100'))).toBe(true)
    expect(bullets.some(b => b.includes('2 ATC commands logged'))).toBe(true)

    const compact = buildCompactReportSummary(r)
    expect(compact?.peakCongestion).toBe(62)
    expect(compact?.dominantBottleneck).toBe('RUNWAY')
  })

  it('includes JSON-safe matchReport in exportTelemetry()', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'TEL001', traffic: 1 })
    const exported = sim.exportTelemetry() as { matchReport?: { version: number; flow: unknown[] } }
    expect(exported.matchReport?.version).toBe(1)
    expect(exported.matchReport?.flow.length).toBeGreaterThanOrEqual(1)
    expect(() => JSON.stringify(exported)).not.toThrow()
    sim.dispose?.()
  })

  it('computes grade gate hints transparently', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'GRADE1' })
    const gate = gradeGateStatus(sim.state.stats, true, true, 600, false)
    expect(gate.aimRate).toBe(50)
    expect(gate.hint.length).toBeGreaterThan(0)
    sim.dispose?.()
  })
})
