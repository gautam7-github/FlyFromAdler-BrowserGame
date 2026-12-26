import type { BrainCommandIntent, BrainEventMap, BrainEventName } from '../../brain/event-bus'
import type { SagaOrchestrator } from '../../brain/orchestrator-registry'

export function createEmergencyAndAEPOrchestrator(): SagaOrchestrator {
  return {
    id: 'EmergencyAndAEPOrchestrator',
    triggers: ['EMERGENCY_DECLARED', 'RUNWAY_INCURSION', 'BIRD_STRIKE', 'FUEL_SPILL'],
    domains: [
      'EmergencyAndARFFEngine',
      'AirspaceEngine',
      'SurfaceMovementEngine',
      'InfrastructureAndUtilitiesEngine',
      'AviationSecurityEngine',
      'AirfieldIntegrityEngine',
    ],
    onEvent(event: BrainEventName, payload: unknown): readonly BrainCommandIntent[] {
      const out: BrainCommandIntent[] = []
      if (event === 'EMERGENCY_DECLARED') {
        const p = payload as BrainEventMap['EMERGENCY_DECLARED']
        out.push({ event: 'CMD_DISPATCH_ARFF', payload: { aircraftId: p.aircraftId, runway: p.runway, tenders: 4 } })
        if (p.runway) out.push({ event: 'CMD_SET_AGL_STOPBAR', payload: { runway: p.runway, lit: true } })
      } else if (event === 'RUNWAY_INCURSION') {
        const p = payload as BrainEventMap['RUNWAY_INCURSION']
        out.push(
          { event: 'CMD_SET_AGL_STOPBAR', payload: { runway: p.runway, lit: true } },
          { event: 'CMD_HOLD_TRAFFIC', payload: { reason: `Runway incursion on ${p.runway}.` } }
        )
      } else if (event === 'FUEL_SPILL') {
        const p = payload as BrainEventMap['FUEL_SPILL']
        out.push({ event: 'CMD_DISPATCH_ARFF', payload: { aircraftId: p.aircraftId, tenders: 2 } })
      } else if (event === 'BIRD_STRIKE') {
        const p = payload as BrainEventMap['BIRD_STRIKE']
        out.push({ event: 'CMD_SET_AGL_STOPBAR', payload: { runway: p.runway, lit: true } })
      }
      return out
    },
    reset() {},
  }
}
