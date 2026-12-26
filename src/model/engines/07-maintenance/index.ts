import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createAircraftMaintenanceDomain(): DomainEngineDescriptor {
  return {
    id: 'AircraftMaintenanceEngine',
    folder: '07-maintenance',
    pillar: 'III_ASSETS_ENV',
    stateSlice: 'state.maintenance',
    causalOrder: 12,
    subEngines: [
      { id: 'line-maint-sub', rate: 1 },
      { id: 'base-hangar-sub', rate: 'EVENT' },
      { id: 'tech-pads-sub', rate: 1 },
    ],
  }
}
