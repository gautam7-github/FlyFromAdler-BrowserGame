import { adlerAirport } from './adler'
import { registerAirport } from './registry'

// Register the sole playable airport pack: Alder Island International Airport (ADLER).
registerAirport(adlerAirport)

export * from './types'
export * from './defaults'
export * from './registry'
export * from './profile'
export * from './template'
export { adlerAirport } from './adler'
