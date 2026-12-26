import type { DomainEngineDescriptor } from '../../brain/engine-registry'

/**
 * Note: `flight-deck-flow-sub.ts` runs as a shared flight-deck helper invoked
 * by `session-engine.ts` alongside the `arrivals-sub`/`departures-sub` loop.
 */
export function createAirspaceDomain(): DomainEngineDescriptor {
  return {
    id: 'AirspaceEngine',
    folder: '01-airspace',
    pillar: 'I_MOVEMENT',
    stateSlice: 'state.airspace',
    causalOrder: 7,
    subEngines: [
      { id: 'arrivals-sub', rate: 60 },
      { id: 'departures-sub', rate: 60 },
      { id: 'metering-flow-sub', rate: 4 },
      { id: 'special-flight-sub', rate: 60 },
    ],
  }
}
