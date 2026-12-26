import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createSurfaceMovementDomain(): DomainEngineDescriptor {
  return {
    id: 'SurfaceMovementEngine',
    folder: '02-surface',
    pillar: 'I_MOVEMENT',
    stateSlice: 'state.surface',
    causalOrder: 8,
    subEngines: [
      { id: 'runway-ops-sub', rate: 60 },
      { id: 'taxi-routing-sub', rate: 60 },
      { id: 'pushback-tow-sub', rate: 60 },
      { id: 'gse-physics-sub', rate: 60 },
      { id: 'airside-traffic-sub', rate: 4 },
    ],
  }
}
