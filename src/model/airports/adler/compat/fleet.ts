import type { CarrierSpec } from '../../types'
import { adlerAirport } from '../pack'

export { HELI_TYPES, isHeliType, preferredStandSizeFor } from '../../shared/aircraft-rules'

/**
 * Representative coastal transfer-hub airline mix loaded from traffic.json.
 * Terminal field maps directly to Alder concourse prefixes ('A', 'B', 'C', 'F').
 */
export const ADLER_CARRIERS: CarrierSpec[] = adlerAirport.traffic.carriers

export const pickAdlerFlight = adlerAirport.traffic.pickFlight

/** Stand affinity ranker backed by declarative traffic.json rules. */
export const adlerStandAffinityRank = adlerAirport.traffic.standAffinityRank
