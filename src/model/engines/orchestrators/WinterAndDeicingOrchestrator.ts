import type { BrainCommandIntent, BrainEventMap, BrainEventName } from '../../brain/event-bus'
import type { SagaOrchestrator } from '../../brain/orchestrator-registry'

export function createWinterAndDeicingOrchestrator(): SagaOrchestrator {
  return {
    id: 'WinterAndDeicingOrchestrator',
    triggers: ['ICING_DETECTED', 'SNOW_ACCUMULATION', 'HOT_EXPIRING'],
    domains: [
      'WeatherAndEnvironmentEngine',
      'AirfieldIntegrityEngine',
      'InfrastructureAndUtilitiesEngine',
      'SurfaceMovementEngine',
      'APOCAndGovernanceEngine',
    ],
    onEvent(event: BrainEventName, payload: unknown, state): readonly BrainCommandIntent[] {
      const out: BrainCommandIntent[] = []
      if (event === 'HOT_EXPIRING') {
        const p = payload as BrainEventMap['HOT_EXPIRING']
        out.push({ event: 'CMD_ROUTE_DEICE', payload: { aircraftId: p.aircraftId } })
      } else if (event === 'ICING_DETECTED') {
        for (const a of state.aircraft) {
          if (a.kind === 'departure' && a.z === 0 && (a.state === 'TAXI_OUT' || a.state === 'READY_TO_TAXI')) {
            out.push({ event: 'CMD_ROUTE_DEICE', payload: { aircraftId: a.id } })
          }
        }
      }
      return out
    },
    reset() {},
  }
}
