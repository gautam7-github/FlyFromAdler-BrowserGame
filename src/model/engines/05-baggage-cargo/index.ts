import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createBaggageAndCargoDomain(): DomainEngineDescriptor {
  return {
    id: 'BaggageAndCargoEngine',
    folder: '05-baggage-cargo',
    pillar: 'II_PAYLOAD',
    stateSlice: 'state.cargo',
    causalOrder: 11,
    subEngines: [
      { id: 'bhs-sortation-sub', rate: 4 },
      { id: 'cargo-uld-sub', rate: 1 },
      { id: 'special-freight-sub', rate: 1 },
      { id: 'mail-customs-sub', rate: 'EVENT' },
    ],
  }
}
