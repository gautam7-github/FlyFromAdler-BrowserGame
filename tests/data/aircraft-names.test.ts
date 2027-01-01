import { describe, expect, it } from 'vitest'
import aircraftJson from '../../src/model/data/aircraft.json'
import {
  AIRCRAFT_NAMES,
  formatAircraftCode,
  formatAircraftFullName,
  getAircraftDisplay,
  matchesAircraftQuery,
} from '../../src/model/data/aircraft-names'

const FORBIDDEN_TERMS = [
  'airbus',
  'boeing',
  'embraer',
  'bombardier',
  'de havilland',
  'cessna',
  'sikorsky',
  'agusta',
  'leonardo',
  'dreamliner',
  'skyhawk',
  'citation',
  'mustang',
  'atr-72',
  'atr 72',
  '737 max',
  'a380',
  'b747',
  'b787',
  'b777',
]

describe('aircraft-names fictional display mapping', () => {
  const internalKeys = Object.keys(aircraftJson).sort()

  it('covers every internal aircraft.json key 1:1 with unique 4-char codes', () => {
    expect(Object.keys(AIRCRAFT_NAMES).sort()).toEqual(internalKeys)

    const seenCodes = new Set<string>()
    const seenNames = new Set<string>()

    for (const key of internalKeys) {
      const info = getAircraftDisplay(key)
      expect(info, `missing display info for ${key}`).not.toBeNull()
      expect(info!.internalKey).toBe(key)
      expect(info!.code).toMatch(/^[A-Z0-9]{4}$/)
      expect(info!.code).not.toBe(key)
      expect(seenCodes.has(info!.code), `duplicate code ${info!.code}`).toBe(false)
      expect(seenNames.has(info!.fullName), `duplicate name ${info!.fullName}`).toBe(false)
      seenCodes.add(info!.code)
      seenNames.add(info!.fullName)
    }
  })

  it('contains zero forbidden real-world brand or trademark terms', () => {
    for (const info of Object.values(AIRCRAFT_NAMES)) {
      const blob = `${info.code} ${info.maker} ${info.model} ${info.fullName}`.toLowerCase()
      for (const term of FORBIDDEN_TERMS) {
        expect(blob, `unexpected real-world term "${term}" in ${info.fullName}`).not.toContain(term)
      }
      expect(info.fullName.toLowerCase()).not.toContain('neo')
      expect(info.fullName.toLowerCase()).not.toContain('max')
    }
  })

  it('formats codes, full names, fallbacks, and search queries safely', () => {
    expect(formatAircraftCode('a320')).toBe('AV20')
    expect(formatAircraftFullName('B77W')).toBe('Boreng R-72W')
    expect(formatAircraftCode('CUSTOM1')).toBe('CUSTOM1')
    expect(formatAircraftFullName('custom1')).toBe('CUSTOM1')
    expect(matchesAircraftQuery('A320', 'av20')).toBe(true)
    expect(matchesAircraftQuery('A320', 'aervus')).toBe(true)
    expect(matchesAircraftQuery('A320', 'boreng')).toBe(false)
    expect(matchesAircraftQuery('B77W', 'r-72w')).toBe(true)
  })
})
