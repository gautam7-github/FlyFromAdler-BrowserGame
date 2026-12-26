import type { DomainEngineDescriptor } from '../../brain/engine-registry'

export function createWeatherAndEnvironmentDomain(): DomainEngineDescriptor {
  return {
    id: 'WeatherAndEnvironmentEngine',
    folder: '10-weather-environment',
    pillar: 'III_ASSETS_ENV',
    stateSlice: 'state.environment',
    causalOrder: 1,
    subEngines: [
      { id: 'meteorology-sub', rate: 1 },
      { id: 'noise-curfew-sub', rate: 1 },
      { id: 'emissions-spill-sub', rate: 'EVENT' },
    ],
  }
}
