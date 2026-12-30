import { adlerAirport } from './adler'
import { cedarAirport } from './cedar'
import { registerAirport } from './registry'

// Register built-in playable airport packs: ADLER (dual-runway hub) and CEDAR (single-runway regional).
registerAirport(adlerAirport)
registerAirport(cedarAirport)

export * from './types'
export * from './defaults'
export * from './registry'
export * from './profile'
export * from './template'
export { adlerAirport } from './adler'
export { cedarAirport } from './cedar'
