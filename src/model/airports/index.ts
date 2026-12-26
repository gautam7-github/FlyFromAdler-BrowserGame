import { alderAirport } from './alder'
import { registerAirport } from './registry'

// Register the sole playable airport pack: Alder Island International Airport (ALDER).
registerAirport(alderAirport)

export * from './types'
export * from './defaults'
export * from './registry'
export * from './profile'
export { alderAirport } from './alder'
