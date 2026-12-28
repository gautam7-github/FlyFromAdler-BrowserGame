import { describe, expect, it } from 'vitest'
import { adlerAirport, createSimulation, perf } from '../../src/model'
import { adlerStandAffinityRank, isHeliType, preferredStandSizeFor } from '../../src/model/airports/adler/compat/fleet'
import { ADLER_AUTHORED_STANDS, ADLER_INVENTORY_COUNTS } from '../../src/model/airports/adler/compat/stands'

describe('Stand sizes, Commercial vs Charter/Heli terminals, and helicopter traffic', () => {
  it('assigns SMALL, MEDIUM, LARGE, and HELI stand classes across COMMERCIAL, CHARTER, and CARGO terminals', () => {
    expect(ADLER_INVENTORY_COUNTS.contact).toBe(76)
    expect(ADLER_INVENTORY_COUNTS.remote).toBe(14)
    expect(ADLER_INVENTORY_COUNTS.helipads).toBe(6)
    expect(ADLER_INVENTORY_COUNTS.cargo).toBe(4)
    expect(ADLER_INVENTORY_COUNTS.totalPrimary).toBe(94)
    expect(ADLER_INVENTORY_COUNTS.total).toBe(114)

    const nodes = new Map(adlerAirport.data.graph.nodes.map(n => [n.id, n]))
    expect(nodes.get('A01')?.standSize).toBe('SMALL')
    expect(nodes.get('A01')?.terminalKind).toBe('COMMERCIAL')
    expect(nodes.get('A09')?.standSize).toBe('MEDIUM')
    expect(nodes.get('A09')?.terminalKind).toBe('COMMERCIAL')
    expect(nodes.get('B01')?.standSize).toBe('MEDIUM')
    expect(nodes.get('B01')?.terminalKind).toBe('COMMERCIAL')
    expect(nodes.get('B15')?.standSize).toBe('LARGE')
    expect(nodes.get('B15')?.marsGroup).toBe('MARS_B15')
    expect(nodes.get('C11')?.maxCode).toBe('F')
    expect(nodes.get('C20')?.maxCode).toBe('F')
    expect(nodes.get('C01')?.standSize).toBe('LARGE')
    for (let i = 0; i < 6; i++) {
      const id = `HLI${String(i).padStart(2, '0')}`
      expect(nodes.get(id)?.terminalKind).toBe('CHARTER')
      expect(nodes.get(id)?.helipad).toBe(true)
    }
    expect(nodes.get('F01')?.terminalKind).toBe('CARGO')
    expect(nodes.get('F04')?.terminalKind).toBe('CARGO')

    expect(ADLER_AUTHORED_STANDS.filter(s => s.sizeClass === 'HELI' && s.terminalKind === 'CHARTER' && s.helipad).length).toBe(6)
  })

  it('prefers matching aircraft sizes and routes charters & helicopters to the Charter & Heli terminal', () => {
    expect(isHeliType('H135')).toBe(true)
    expect(isHeliType('AW139')).toBe(true)
    expect(isHeliType('S92')).toBe(true)
    expect(preferredStandSizeFor('H135', false)).toBe('HELI')
    expect(preferredStandSizeFor('AT76', false)).toBe('SMALL')
    expect(preferredStandSizeFor('A320', false)).toBe('MEDIUM')
    expect(preferredStandSizeFor('B77W', true)).toBe('LARGE')

    // Heli & charter operators strongly prefer HLI00–HLI05 pads over commercial piers
    expect(adlerStandAffinityRank('HLI00', 'HLI', false, 'H135')).toBe(0)
    expect(adlerStandAffinityRank('HLI05', 'HLI', false, 'H135')).toBe(0)
    expect(adlerStandAffinityRank('A01', 'HLI', false, 'H135')).toBeGreaterThan(0)
    expect(adlerStandAffinityRank('HLI00', 'CHX', false, 'C510')).toBe(0)
  })

  it('includes civil helicopter types and scheduled heli traffic in the cold-start timetable', () => {
    for (const type of ['H135', 'AW139', 'S92']) {
      expect(perf[type], `Missing perf for ${type}`).toBeDefined()
    }
    const sim = createSimulation({ mode: 'shift', seed: 'HELITRAFFIC', traffic: 1 })
    const helis = (sim.state.timetable ?? []).filter(m => m.kind === 'arrival' && isHeliType(m.type))
    expect(helis.length).toBeGreaterThanOrEqual(3)
    expect(helis.every(m => /^HLI0[0-5]$/.test(m.plannedStand ?? ''))).toBe(true)
  })
})
