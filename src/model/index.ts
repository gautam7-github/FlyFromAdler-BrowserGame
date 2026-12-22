import { createAirportBrain } from './brain'
import type { Options, Simulation } from './types'
import type { APIOptions } from './engines'

export { sampleEdge, graphIndex } from './surface/rails'
export * from './types'
export * from './airports'
export * from './flight/physics'
export * from './engines'
export { createAirportBrain } from './brain'
export { initRapierPhysics, isRapierReady } from './brain/physics-world'

export function createSimulation(input: Partial<Options> = {}, internal: APIOptions = {}): Simulation {
  return createAirportBrain(input, internal, false)
}

/** Regression fixtures alone may skip the opening turnarounds to exercise
 * runway, radio and apron mechanics with already-positioned aircraft. */
export function createPreStagedTestSimulation(input: Partial<Options> = {}, internal: APIOptions = {}): Simulation {
  return createAirportBrain(input, internal, true)
}
