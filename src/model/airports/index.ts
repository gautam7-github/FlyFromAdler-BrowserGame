import { alderAirport } from './alder'
import { registerAirport } from './registry'

// Register the sole playable airport pack: Alder Estuary International (ALDER).
registerAirport(alderAirport)

export * from './types'
export * from './defaults'
export * from './registry'
export { alderAirport } from './alder'
