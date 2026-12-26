import { createCarrierFlightPicker } from '../defaults'
import type { CarrierSpec } from '../types'

/**
 * Representative coastal transfer-hub airline mix reusing researched offline livery keys.
 * Terminal field maps directly to Alder concourse prefixes ('A', 'B', 'C', 'F').
 */
export const HELI_TYPES = new Set(['H135', 'AW139', 'S92'])
const SMALL_JET_TYPES = new Set(['C172', 'C510', 'C56X', 'AT76', 'DH8D', 'CRJ9', 'E75L', 'E190'])
const CHARTER_CARRIERS = new Set(['SLV', 'HLI', 'CHX'])

export function isHeliType(type: string): boolean {
  return HELI_TYPES.has(type.toUpperCase())
}

export function preferredStandSizeFor(type: string, isHeavy: boolean): 'SMALL' | 'MEDIUM' | 'LARGE' | 'HELI' {
  const t = type.toUpperCase()
  if (isHeliType(t)) return 'HELI'
  if (isHeavy) return 'LARGE'
  if (SMALL_JET_TYPES.has(t)) return 'SMALL'
  return 'MEDIUM'
}

export const ALDER_CARRIERS: CarrierSpec[] = [
  { icao: 'ALB', name: 'Albion Airways', terminal: 'B', alliance: 'oneworld', shortHaul: ['A319', 'A320', 'A20N'], longHaul: ['B789', 'A359'], weight: 7 },
  { icao: 'NLD', name: 'NorthSea Air', terminal: 'A', alliance: 'SkyTeam', shortHaul: ['E190', 'E75L', 'B738'], longHaul: ['B789'], weight: 7 },
  { icao: 'RHD', name: 'RheinAir', terminal: 'B', alliance: 'Star Alliance', shortHaul: ['A319', 'A320', 'CRJ9'], longHaul: ['A359', 'B748'], weight: 6 },
  { icao: 'CLV', name: 'Clover Air', terminal: 'A', alliance: 'Independent', shortHaul: ['A320', 'AT76'], longHaul: ['A333'], weight: 5 },
  { icao: 'NRD', name: 'NordicLink', terminal: 'A', alliance: 'SkyTeam', shortHaul: ['A20N', 'E75L', 'CRJ9'], longHaul: ['A359'], weight: 5 },
  { icao: 'VLR', name: 'Valoire Air', terminal: 'B', alliance: 'SkyTeam', shortHaul: ['A319', 'A320', 'E190'], longHaul: ['B789', 'A359'], weight: 4 },
  { icao: 'TRN', name: 'TransMeridian', terminal: 'C', alliance: 'SkyTeam', shortHaul: ['B738'], longHaul: ['A339', 'A359'], weight: 3 },
  { icao: 'CRN', name: 'Crown Gulf', terminal: 'C', alliance: 'Independent', shortHaul: [], longHaul: ['B77W', 'A388'], weight: 2 },
  { icao: 'FRT', name: 'FreightLine', terminal: 'F', alliance: 'Independent', shortHaul: [], longHaul: ['B748'], weight: 2 },
  { icao: 'SLV', name: 'SilverWing Jets', terminal: 'R', alliance: 'Independent', shortHaul: ['C172', 'C510', 'C56X'], longHaul: [], weight: 2 },
  { icao: 'CHX', name: 'Alder Executive', terminal: 'R', alliance: 'Independent', shortHaul: ['C510', 'C56X'], longHaul: [], weight: 3 },
  { icao: 'HLI', name: 'Estuary Heli', terminal: 'R', alliance: 'Independent', shortHaul: ['H135', 'AW139', 'S92'], longHaul: [], weight: 4 },
]

export const pickAlderFlight = createCarrierFlightPicker(ALDER_CARRIERS)

export function alderStandAffinityRank(standId: string, carrier: string, isHeavy: boolean, aircraftType = ''): number {
  const id = standId.toUpperCase()
  const c = carrier.toUpperCase()
  const pref = preferredStandSizeFor(aircraftType, isHeavy)
  if (c === 'FRT') return id.startsWith('F') ? 0 : 2
  if (CHARTER_CARRIERS.has(c) || pref === 'HELI') {
    return id.startsWith('HLI') ? 0 : id.startsWith('R') ? 1 : id.startsWith('A') ? 2 : 3
  }
  if (isHeavy) {
    if (id.startsWith('C') || id.startsWith('B') || id.startsWith('F')) return 0
    return 2
  }
  const spec = ALDER_CARRIERS.find(x => x.icao === c)
  if (spec && id.startsWith(spec.terminal)) return 0
  if (id.startsWith('A')) return 0
  if (id.startsWith('R')) return 2
  return 1
}
