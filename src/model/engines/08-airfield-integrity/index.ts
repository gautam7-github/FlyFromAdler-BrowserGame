import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createAirfieldIntegrityDomain(): DomainEngineDescriptor {
  return {
    id: 'AirfieldIntegrityEngine',
    folder: '08-airfield-integrity',
    pillar: 'III_ASSETS_ENV',
    stateSlice: 'state.integrity',
    causalOrder: 2,
    subEngines: [
      { id: 'surface-inspection-sub', rate: 1 },
      { id: 'winter-deicing-sub', rate: 1 },
      { id: 'wildlife-whmp-sub', rate: 4 },
      { id: 'wip-obstacles-sub', rate: 'EVENT' },
    ],
  }
}
