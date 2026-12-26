import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createGateAndTurnaroundDomain(): DomainEngineDescriptor {
  return {
    id: 'GateAndTurnaroundEngine',
    folder: '03-gate-turnaround',
    pillar: 'I_MOVEMENT',
    stateSlice: 'state.gates',
    causalOrder: 9,
    subEngines: [
      { id: 'stand-allocation-sub', rate: 'EVENT' },
      { id: 'vdgs-marshalling-sub', rate: 4 },
      { id: 'boarding-interface-sub', rate: 60 },
      { id: 'turnaround-igom-sub', rate: 1 },
      { id: 'load-control-sub', rate: 'EVENT' },
    ],
  }
}
