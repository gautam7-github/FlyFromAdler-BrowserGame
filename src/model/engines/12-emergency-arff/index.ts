import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createEmergencyAndARFFDomain(): DomainEngineDescriptor {
  return {
    id: 'EmergencyAndARFFEngine',
    folder: '12-emergency-arff',
    pillar: 'IV_CRISIS_CMD',
    stateSlice: 'state.emergency',
    causalOrder: 5,
    subEngines: [
      { id: 'incident-manager-sub', rate: 1 },
      { id: 'arff-dispatch-sub', rate: 60 },
      { id: 'aep-medical-sub', rate: 'EVENT' },
      { id: 'aircraft-recovery-sub', rate: 'EVENT' },
    ],
  }
}
