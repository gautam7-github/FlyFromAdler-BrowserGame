/**
 * Authentic London Heathrow (EGLL / LHR) Terminal & Schedule Data
 *
 * Models real-world Heathrow airline-to-terminal assignments across all four
 * active passenger terminals (T2, T3, T4, T5), realistic slot weighting (~50% BA),
 * and time-of-day arrival/departure wave mixes using only aircraft types that
 * genuinely operate scheduled slots at LHR (no light GA bizjets or easyJet).
 */

export type HeathrowTerminal = 'T2' | 'T3' | 'T4' | 'T5'

export interface HeathrowCarrierSpec {
  icao: string
  name: string
  terminal: HeathrowTerminal
  alliance: 'oneworld' | 'Star Alliance' | 'SkyTeam' | 'Independent'
  shortHaul: string[]
  longHaul: string[]
  weight: number
}

export const HEATHROW_CARRIERS: HeathrowCarrierSpec[] = [
  // Terminal 5 — British Airways global hub + Iberia
  { icao: 'BAW', name: 'British Airways', terminal: 'T5', alliance: 'oneworld', shortHaul: ['A320', 'A20N', 'A321', 'A21N', 'A319'], longHaul: ['B772', 'B77W', 'B788', 'B789', 'B78X', 'A35K', 'A388'], weight: 42 },
  { icao: 'SHT', name: 'BA Shuttle (UK Domestic)', terminal: 'T5', alliance: 'oneworld', shortHaul: ['A20N', 'A320', 'A319', 'A21N'], longHaul: [], weight: 5 },
  { icao: 'IBE', name: 'Iberia', terminal: 'T5', alliance: 'oneworld', shortHaul: ['A20N', 'A321'], longHaul: ['A359'], weight: 3 },

  // Terminal 2 (The Queen's Terminal) — Star Alliance + UK/Ireland + China/Africa
  { icao: 'DLH', name: 'Lufthansa', terminal: 'T2', alliance: 'Star Alliance', shortHaul: ['A20N', 'A21N', 'A319'], longHaul: ['B748', 'A346'], weight: 5 },
  { icao: 'UAL', name: 'United Airlines', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['B772', 'B789', 'B78X', 'B763', 'B752'], weight: 5 },
  { icao: 'EIN', name: 'Aer Lingus', terminal: 'T2', alliance: 'Independent', shortHaul: ['A20N', 'A21N', 'A320'], longHaul: [], weight: 4 },
  { icao: 'SWR', name: 'SWISS', terminal: 'T2', alliance: 'Star Alliance', shortHaul: ['A20N', 'A21N'], longHaul: [], weight: 3 },
  { icao: 'SAS', name: 'Scandinavian Airlines', terminal: 'T2', alliance: 'SkyTeam', shortHaul: ['A20N', 'A320'], longHaul: [], weight: 3 },
  { icao: 'ACA', name: 'Air Canada', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['B789', 'B77W', 'A333'], weight: 3 },
  { icao: 'SIA', name: 'Singapore Airlines', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['A388', 'B77W', 'A359'], weight: 2 },
  { icao: 'THY', name: 'Turkish Airlines', terminal: 'T2', alliance: 'Star Alliance', shortHaul: ['A21N'], longHaul: ['B77W', 'A359', 'A333'], weight: 2 },
  { icao: 'AIC', name: 'Air India', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['B788', 'B789', 'A359', 'B77W'], weight: 2 },
  { icao: 'ANA', name: 'All Nippon Airways', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['B77W', 'B789'], weight: 1 },
  { icao: 'THA', name: 'Thai Airways', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['B77W', 'A359'], weight: 1 },
  { icao: 'TAP', name: 'TAP Air Portugal', terminal: 'T2', alliance: 'Star Alliance', shortHaul: ['A20N', 'A21N'], longHaul: [], weight: 2 },
  { icao: 'AUA', name: 'Austrian Airlines', terminal: 'T2', alliance: 'Star Alliance', shortHaul: ['A20N', 'A320'], longHaul: [], weight: 1 },
  { icao: 'EVA', name: 'EVA Air', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['B77W', 'B78X'], weight: 1 },
  { icao: 'ETH', name: 'Ethiopian Airlines', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['A359', 'A35K', 'B789'], weight: 1 },
  { icao: 'LOT', name: 'LOT Polish Airlines', terminal: 'T2', alliance: 'Star Alliance', shortHaul: ['B38M', 'E190'], longHaul: [], weight: 1 },
  { icao: 'ICE', name: 'Icelandair', terminal: 'T2', alliance: 'Independent', shortHaul: ['B38M'], longHaul: ['B763'], weight: 1 },
  { icao: 'JBU', name: 'JetBlue', terminal: 'T2', alliance: 'Independent', shortHaul: ['A21N'], longHaul: [], weight: 1 },
  { icao: 'MSR', name: 'EgyptAir', terminal: 'T2', alliance: 'Star Alliance', shortHaul: ['A21N'], longHaul: ['B789', 'B77W'], weight: 1 },
  { icao: 'CSN', name: 'China Southern', terminal: 'T2', alliance: 'Independent', shortHaul: [], longHaul: ['B789', 'A359'], weight: 1 },
  { icao: 'CCA', name: 'Air China', terminal: 'T2', alliance: 'Star Alliance', shortHaul: [], longHaul: ['A359', 'B77W'], weight: 1 },

  // Terminal 3 — Virgin Atlantic, Delta, American, Emirates & oneworld
  { icao: 'VIR', name: 'Virgin Atlantic', terminal: 'T3', alliance: 'SkyTeam', shortHaul: [], longHaul: ['A35K', 'A339', 'B789', 'A333'], weight: 7 },
  { icao: 'AAL', name: 'American Airlines', terminal: 'T3', alliance: 'oneworld', shortHaul: [], longHaul: ['B77W', 'B772', 'B788', 'B789'], weight: 5 },
  { icao: 'DAL', name: 'Delta Air Lines', terminal: 'T3', alliance: 'SkyTeam', shortHaul: [], longHaul: ['A339', 'A359', 'B763'], weight: 4 },
  { icao: 'UAE', name: 'Emirates', terminal: 'T3', alliance: 'Independent', shortHaul: [], longHaul: ['A388', 'B77W'], weight: 4 },
  { icao: 'CPA', name: 'Cathay Pacific', terminal: 'T3', alliance: 'oneworld', shortHaul: [], longHaul: ['B77W', 'A35K', 'A359'], weight: 2 },
  { icao: 'QFA', name: 'Qantas', terminal: 'T3', alliance: 'oneworld', shortHaul: [], longHaul: ['A388', 'B789'], weight: 2 },
  { icao: 'JAL', name: 'Japan Airlines', terminal: 'T3', alliance: 'oneworld', shortHaul: [], longHaul: ['A35K', 'B77W', 'B788'], weight: 1 },
  { icao: 'FIN', name: 'Finnair', terminal: 'T3', alliance: 'oneworld', shortHaul: ['A320', 'A321'], longHaul: ['A359'], weight: 2 },
  { icao: 'ANZ', name: 'Air New Zealand', terminal: 'T3', alliance: 'Star Alliance', shortHaul: [], longHaul: ['B77W', 'B789'], weight: 1 },
  { icao: 'RJA', name: 'Royal Jordanian', terminal: 'T3', alliance: 'oneworld', shortHaul: [], longHaul: ['B788'], weight: 1 },
  { icao: 'RAM', name: 'Royal Air Maroc', terminal: 'T3', alliance: 'oneworld', shortHaul: ['B38M'], longHaul: ['B789'], weight: 1 },
  { icao: 'AMX', name: 'Aeromexico', terminal: 'T3', alliance: 'SkyTeam', shortHaul: [], longHaul: ['B789'], weight: 1 },

  // Terminal 4 — SkyTeam Euro shuttles + Middle East / Asia
  { icao: 'QTR', name: 'Qatar Airways', terminal: 'T4', alliance: 'oneworld', shortHaul: [], longHaul: ['A388', 'A35K', 'B77W', 'B789'], weight: 4 },
  { icao: 'ETD', name: 'Etihad Airways', terminal: 'T4', alliance: 'Independent', shortHaul: [], longHaul: ['A388', 'A35K', 'B789'], weight: 2 },
  { icao: 'AFR', name: 'Air France', terminal: 'T4', alliance: 'SkyTeam', shortHaul: ['A20N', 'A320', 'A319', 'A321'], longHaul: [], weight: 4 },
  { icao: 'KLM', name: 'KLM Royal Dutch Airlines', terminal: 'T4', alliance: 'SkyTeam', shortHaul: ['B738', 'E190'], longHaul: [], weight: 4 },
  { icao: 'SVA', name: 'Saudia', terminal: 'T4', alliance: 'SkyTeam', shortHaul: [], longHaul: ['B789', 'B78X', 'B77W'], weight: 2 },
  { icao: 'KAL', name: 'Korean Air', terminal: 'T4', alliance: 'SkyTeam', shortHaul: [], longHaul: ['B748', 'B77W', 'A388'], weight: 1 },
  { icao: 'MAS', name: 'Malaysia Airlines', terminal: 'T4', alliance: 'oneworld', shortHaul: [], longHaul: ['A359'], weight: 1 },
  { icao: 'VLG', name: 'Vueling', terminal: 'T4', alliance: 'Independent', shortHaul: ['A20N', 'A321'], longHaul: [], weight: 2 },
  { icao: 'KAC', name: 'Kuwait Airways', terminal: 'T4', alliance: 'Independent', shortHaul: [], longHaul: ['B77W', 'A339'], weight: 1 },
  { icao: 'GFA', name: 'Gulf Air', terminal: 'T4', alliance: 'Independent', shortHaul: [], longHaul: ['B789'], weight: 1 },
  { icao: 'OMA', name: 'Oman Air', terminal: 'T4', alliance: 'oneworld', shortHaul: [], longHaul: ['B789'], weight: 1 },
  { icao: 'CES', name: 'China Eastern', terminal: 'T4', alliance: 'SkyTeam', shortHaul: [], longHaul: ['B77W', 'A359'], weight: 1 },
  { icao: 'ELY', name: 'El Al', terminal: 'T4', alliance: 'Independent', shortHaul: [], longHaul: ['B789', 'B788'], weight: 1 },
  { icao: 'KQA', name: 'Kenya Airways', terminal: 'T4', alliance: 'SkyTeam', shortHaul: [], longHaul: ['B788'], weight: 1 },
]

const CARRIER_MAP = new Map<string, HeathrowCarrierSpec>(HEATHROW_CARRIERS.map(c => [c.icao, c]))

/** Returns the real Heathrow terminal (T2, T3, T4, T5) for a given ICAO carrier code. */
export function carrierTerminal(carrier: string): HeathrowTerminal {
  return CARRIER_MAP.get(carrier.toUpperCase())?.terminal ?? 'T5'
}

/**
 * Returns a deterministic stand affinity rank (0 = exact terminal & pier match,
 * 1 = same terminal alternate pier, 2 = adjacent compatible terminal, 3 = overflow).
 */
export function standAffinityRank(standId: string, carrier: string, isHeavy: boolean): number {
  const term = carrierTerminal(carrier)
  const id = standId.toUpperCase()

  if (term === 'T5') {
    if (isHeavy && (id.startsWith('T5C') || id.startsWith('T5B'))) return 0
    if (!isHeavy && id.startsWith('T5A')) return 0
    if (id.startsWith('T5')) return 1
    if (carrier === 'BAW' && id.startsWith('T3')) return 2
    return 3
  }
  if (term === 'T2') {
    if (isHeavy && id.startsWith('T2B')) return 0
    if (!isHeavy && id.startsWith('T2-')) return 0
    if (id.startsWith('T2')) return 1
    return 3
  }
  if (term === 'T3') {
    if (id.startsWith('T3')) return 0
    if (isHeavy && (id.startsWith('T2B') || id.startsWith('T5C'))) return 2
    return 3
  }
  // Terminal 4 carriers (south apron / remote overflow when T4 stands aren't individually modelled)
  if (id.startsWith('T4')) return 0
  if (isHeavy && (id.startsWith('T3') || id.startsWith('T2B'))) return 1
  if (!isHeavy && (id.startsWith('T3') || id.startsWith('T2'))) return 1
  return 2
}

/**
 * Picks a realistic [carrier, aircraftType] pair for London Heathrow based on
 * the current Zulu time-of-day wave and seeded PRNG.
 */
export function pickHeathrowFlight(rand: () => number, zuluSeconds: number, maintenance = false): [string, string] {
  const hour = Math.floor(((zuluSeconds % 86400) + 86400) % 86400 / 3600)
  // Morning heavy bank (05:00-08:59Z): ~52% widebodies; midday Euro bank: ~36%; afternoon/evening: ~44%
  const widebodyShare = maintenance ? 0 : hour >= 5 && hour < 9 ? 0.52 : hour >= 9 && hour < 14 ? 0.36 : 0.44
  const wantLongHaul = rand() < widebodyShare

  const pool = HEATHROW_CARRIERS.filter(c => (wantLongHaul ? c.longHaul.length > 0 : c.shortHaul.length > 0))
  const totalWeight = pool.reduce((sum, c) => sum + c.weight, 0)
  let r = rand() * totalWeight
  let picked = pool[0]
  for (const c of pool) {
    r -= c.weight
    if (r <= 0) {
      picked = c
      break
    }
  }
  const types = wantLongHaul ? picked.longHaul : picked.shortHaul
  const type = types[Math.floor(rand() * types.length)]
  return [picked.icao, type]
}
