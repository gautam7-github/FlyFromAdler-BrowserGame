import type { BrainCommandIntent, BrainEventMap, BrainEventName } from '../../brain/event-bus'
import type { SagaOrchestrator } from '../../brain/orchestrator-registry'

export function createSecurityAndBorderOrchestrator(): SagaOrchestrator {
  return {
    id: 'SecurityAndBorderOrchestrator',
    triggers: ['PERIMETER_BREACH', 'UNLAWFUL_INTERFERENCE', 'BAGGAGE_MISMATCH', 'ESCORT_REQUESTED'],
    domains: [
      'AviationSecurityEngine',
      'PassengerAndTerminalEngine',
      'BaggageAndCargoEngine',
      'SurfaceMovementEngine',
      'GateAndTurnaroundEngine',
    ],
    onEvent(event: BrainEventName, payload: unknown): readonly BrainCommandIntent[] {
      const out: BrainCommandIntent[] = []
      if (event === 'UNLAWFUL_INTERFERENCE') {
        const p = payload as BrainEventMap['UNLAWFUL_INTERFERENCE']
        out.push({ event: 'CMD_ISOLATE_AIRCRAFT', payload: { aircraftId: p.aircraftId } })
      } else if (event === 'BAGGAGE_MISMATCH') {
        const p = payload as BrainEventMap['BAGGAGE_MISMATCH']
        out.push({ event: 'CMD_RESIGN_LOADSHEET', payload: { aircraftId: p.aircraftId, reason: 'AAA positive bag match offload.' } })
      } else if (event === 'PERIMETER_BREACH') {
        out.push({ event: 'CMD_HOLD_TRAFFIC', payload: { reason: 'Perimeter security breach.' } })
      }
      return out
    },
    reset() {},
  }
}
