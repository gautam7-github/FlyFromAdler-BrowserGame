import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, perf } from '../../src/model'
import {
  HEATHROW_CARRIERS,
  carrierTerminal,
  pickHeathrowFlight,
  standAffinityRank,
} from '../../src/model/ops/heathrow-schedule'

describe('Authentic London Heathrow (EGLL / LHR) Terminal Schedule', () => {
  it('covers all four operating terminals (T2, T3, T4, T5) with valid aircraft types', () => {
    const terminals = new Set(HEATHROW_CARRIERS.map(c => c.terminal))
    expect([...terminals].sort()).toEqual(['T2', 'T3', 'T4', 'T5'])

    for (const c of HEATHROW_CARRIERS) {
      for (const t of [...c.shortHaul, ...c.longHaul]) {
        expect(perf[t], `Unknown aircraft type ${t} for ${c.icao}`).toBeDefined()
      }
    }
  })

  it('never spawns non-Heathrow GA bizjets, turboprops, Tangerine Air, or BA CityFlyer E190s', () => {
    let seed = 1337
    const rand = () => {
      seed ^= seed << 13
      seed ^= seed >>> 17
      seed ^= seed << 5
      return (seed >>> 0) / 4294967296
    }
    const carriers = new Set<string>()
    for (let i = 0; i < 500; i++) {
      const zulu = (i % 24) * 3600
      const [carrier, type] = pickHeathrowFlight(rand, zulu, false)
      carriers.add(carrier)
      expect(['C510', 'C56X', 'DH8D']).not.toContain(type)
      expect(['TNG', 'GMA', 'CRG']).not.toContain(carrier)
      expect(carrier === 'ALB' && type === 'E190').toBe(false)
    }
    expect(carriers.has('ALB')).toBe(true)
    expect(carriers.has('SCR')).toBe(true)
    expect(carriers.has('RHD')).toBe(true)
    expect(carriers.has('CRN')).toBe(true)
    expect(carriers.has('PRL')).toBe(true)
  })

  it('ranks stands by authentic terminal & pier affinity and parks opening LHR flights at their home terminals', () => {
    expect(carrierTerminal('ALB')).toBe('T5')
    expect(carrierTerminal('RHD')).toBe('T2')
    expect(carrierTerminal('SCR')).toBe('T3')
    expect(carrierTerminal('PRL')).toBe('T4')

    expect(standAffinityRank('T5A-1', 'ALB', false)).toBe(0)
    expect(standAffinityRank('T5C-1', 'ALB', true)).toBe(0)
    expect(standAffinityRank('T2-1', 'RHD', false)).toBe(0)
    expect(standAffinityRank('T2B-1', 'STR', true)).toBe(0)
    expect(standAffinityRank('T3-1', 'SCR', true)).toBe(0)

    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'ALDRTRM1' })
    const parked = sim.state.aircraft.find(a => a.stand)
    expect(parked?.stand).toMatch(/^[ABFR]\d{2}$/)
  })
})
