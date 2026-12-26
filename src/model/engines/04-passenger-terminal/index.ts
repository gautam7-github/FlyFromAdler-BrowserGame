import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createPassengerAndTerminalDomain(): DomainEngineDescriptor {
  return {
    id: 'PassengerAndTerminalEngine',
    folder: '04-passenger-terminal',
    pillar: 'II_PAYLOAD',
    stateSlice: 'state.people',
    causalOrder: 10,
    subEngines: [
      { id: 'pax-processing-sub', rate: 1 },
      { id: 'border-ciq-sub', rate: 1 },
      { id: 'pax-flow-spline-sub', rate: 60 },
      { id: 'ramp-crew-sub', rate: 60 },
      { id: 'terminal-facilities-sub', rate: 1 },
    ],
  }
}
