import type { BrainCommandIntent, BrainEventMap, BrainEventName } from '../../brain/event-bus'
import type { SagaOrchestrator } from '../../brain/orchestrator-registry'

export function createIRROPSAndDisruptionOrchestrator(): SagaOrchestrator {
  return {
    id: 'IRROPSAndDisruptionOrchestrator',
    triggers: ['AOG_DECLARED', 'DELAY_THRESHOLD_EXCEEDED', 'GATE_CONFLICT', 'DIVERSION_INBOUND'],
    domains: [
      'APOCAndGovernanceEngine',
      'GateAndTurnaroundEngine',
      'AircraftMaintenanceEngine',
      'LandsideAccessEngine',
      'AirspaceEngine',
    ],
    onEvent(event: BrainEventName, payload: unknown): readonly BrainCommandIntent[] {
      const out: BrainCommandIntent[] = []
      if (event === 'GATE_CONFLICT') {
        const p = payload as BrainEventMap['GATE_CONFLICT']
        out.push({ event: 'CMD_REASSIGN_STAND', payload: { aircraftId: p.aircraftId, reason: `Conflict on ${p.standId}.` } })
      } else if (event === 'AOG_DECLARED') {
        const p = payload as BrainEventMap['AOG_DECLARED']
        out.push({ event: 'CMD_DISPATCH_GSE', payload: { aircraftId: p.aircraftId, standId: p.standId, role: 'TUG_HEAVY' } })
      } else if (event === 'DIVERSION_INBOUND') {
        const p = payload as BrainEventMap['DIVERSION_INBOUND']
        out.push({ event: 'CMD_REASSIGN_STAND', payload: { aircraftId: p.aircraftId, reason: 'Unscheduled diversion arrival.' } })
      }
      return out
    },
    reset() {},
  }
}
