import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createInfrastructureAndUtilitiesDomain(): DomainEngineDescriptor {
  return {
    id: 'InfrastructureAndUtilitiesEngine',
    folder: '09-infrastructure-utilities',
    pillar: 'III_ASSETS_ENV',
    stateSlice: 'state.utilities',
    causalOrder: 3,
    subEngines: [
      { id: 'cns-navaids-sub', rate: 4 },
      { id: 'agl-lighting-sub', rate: 4 },
      { id: 'power-utilities-sub', rate: 1 },
      { id: 'fuel-depot-fleet-sub', rate: 1 },
    ],
  }
}
