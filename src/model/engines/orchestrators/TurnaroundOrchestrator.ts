import type { BrainCommandIntent, BrainEventMap, BrainEventName } from '../../brain/event-bus'
import type { SagaOrchestrator } from '../../brain/orchestrator-registry'

export function createTurnaroundOrchestrator(): SagaOrchestrator {
  const activeSagas = new Set<string>()
  return {
    id: 'TurnaroundOrchestrator',
    triggers: ['AIRCRAFT_LANDED', 'ON_BLOCK_BEACON_OFF', 'GSE_ERA_CLEARED', 'BYPASS_PIN_CLEARED'],
    domains: [
      'AirspaceEngine',
      'SurfaceMovementEngine',
      'GateAndTurnaroundEngine',
      'PassengerAndTerminalEngine',
      'BaggageAndCargoEngine',
      'InfrastructureAndUtilitiesEngine',
      'APOCAndGovernanceEngine',
    ],
    onEvent(event: BrainEventName, payload: unknown): readonly BrainCommandIntent[] {
      const out: BrainCommandIntent[] = []
      if (event === 'AIRCRAFT_LANDED') {
        const p = payload as BrainEventMap['AIRCRAFT_LANDED']
        activeSagas.add(p.aircraftId)
      } else if (event === 'ON_BLOCK_BEACON_OFF') {
        const p = payload as BrainEventMap['ON_BLOCK_BEACON_OFF']
        activeSagas.add(p.aircraftId)
        out.push(
          { event: 'CMD_DISPATCH_GSE', payload: { aircraftId: p.aircraftId, standId: p.standId, role: 'BAGGAGE' } },
          { event: 'CMD_DISPATCH_GSE', payload: { aircraftId: p.aircraftId, standId: p.standId, role: 'FUEL' } }
        )
      } else if (event === 'GSE_ERA_CLEARED') {
        const p = payload as BrainEventMap['GSE_ERA_CLEARED']
        out.push({ event: 'CMD_DISPATCH_GSE', payload: { aircraftId: p.aircraftId, standId: p.standId, role: 'TUG' } })
      } else if (event === 'BYPASS_PIN_CLEARED') {
        const p = payload as BrainEventMap['BYPASS_PIN_CLEARED']
        activeSagas.delete(p.aircraftId)
      }
      return out
    },
    reset() {
      activeSagas.clear()
    },
  }
}
