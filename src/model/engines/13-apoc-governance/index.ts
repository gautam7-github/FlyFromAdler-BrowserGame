import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createAPOCAndGovernanceDomain(): DomainEngineDescriptor {
  return {
    id: 'APOCAndGovernanceEngine',
    folder: '13-apoc-governance',
    pillar: 'IV_CRISIS_CMD',
    stateSlice: 'state.apoc',
    causalOrder: 6,
    subEngines: [
      { id: 'apoc-tam-sub', rate: 1 },
      { id: 'acdm-slots-sub', rate: 1 },
      { id: 'aoc-fids-sub', rate: 'EVENT' },
      { id: 'sms-audit-sub', rate: 4 },
      { id: 'comms-ais-sub', rate: 'EVENT' },
    ],
  }
}
