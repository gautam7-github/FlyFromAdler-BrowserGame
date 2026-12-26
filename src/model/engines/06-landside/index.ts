import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createLandsideAccessDomain(): DomainEngineDescriptor {
  return {
    id: 'LandsideAccessEngine',
    folder: '06-landside',
    pillar: 'II_PAYLOAD',
    stateSlice: 'state.landside',
    causalOrder: 13,
    subEngines: [
      { id: 'curbside-road-sub', rate: 60 },
      { id: 'parking-shuttle-sub', rate: 4 },
      { id: 'intermodal-transit-sub', rate: 4 },
    ],
  }
}
