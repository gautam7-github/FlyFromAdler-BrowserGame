import type { BrainCommandIntent, BrainEventMap, BrainEventName } from '../../brain/event-bus'
import type { SagaOrchestrator } from '../../brain/orchestrator-registry'

export function createAirfieldFlowOrchestrator(): SagaOrchestrator {
  return {
    id: 'AirfieldFlowOrchestrator',
    triggers: ['WEATHER_SHIFT', 'RWYCC_CHANGED', 'NOTAM_UPDATED', 'CURFEW_ACTIVE'],
    domains: [
      'WeatherAndEnvironmentEngine',
      'AirfieldIntegrityEngine',
      'InfrastructureAndUtilitiesEngine',
      'AirspaceEngine',
      'SurfaceMovementEngine',
      'APOCAndGovernanceEngine',
    ],
    onEvent(event: BrainEventName, payload: unknown, state): readonly BrainCommandIntent[] {
      const out: BrainCommandIntent[] = []
      if (event === 'WEATHER_SHIFT') {
        const p = payload as BrainEventMap['WEATHER_SHIFT']
        if (p.lvp) {
          for (const r of state.runways) {
            out.push({ event: 'CMD_SET_AGL_STOPBAR', payload: { runway: r.id, lit: true } })
          }
        }
      } else if (event === 'CURFEW_ACTIVE') {
        const p = payload as BrainEventMap['CURFEW_ACTIVE']
        if (p.active) {
          out.push({ event: 'CMD_HOLD_TRAFFIC', payload: { reason: 'Night noise curfew active.' } })
        }
      }
      return out
    },
    reset() {},
  }
}
