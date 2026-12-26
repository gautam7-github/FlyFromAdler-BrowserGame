import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createAviationSecurityDomain(): DomainEngineDescriptor {
  return {
    id: 'AviationSecurityEngine',
    folder: '11-aviation-security',
    pillar: 'IV_CRISIS_CMD',
    stateSlice: 'state.security',
    causalOrder: 4,
    subEngines: [
      { id: 'perimeter-access-sub', rate: 4 },
      { id: 'screening-sterile-sub', rate: 1 },
      { id: 'aircraft-security-sub', rate: 'EVENT' },
      { id: 'threat-response-sub', rate: 'EVENT' },
    ],
  }
}
