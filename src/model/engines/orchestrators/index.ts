import { createOrchestratorRegistry, type OrchestratorRegistry } from '../../brain/orchestrator-registry'
import { createAirfieldFlowOrchestrator } from './AirfieldFlowOrchestrator'
import { createEmergencyAndAEPOrchestrator } from './EmergencyAndAEPOrchestrator'
import { createIRROPSAndDisruptionOrchestrator } from './IRROPSAndDisruptionOrchestrator'
import { createSecurityAndBorderOrchestrator } from './SecurityAndBorderOrchestrator'
import { createTurnaroundOrchestrator } from './TurnaroundOrchestrator'
import { createWinterAndDeicingOrchestrator } from './WinterAndDeicingOrchestrator'

export {
  createTurnaroundOrchestrator,
  createAirfieldFlowOrchestrator,
  createEmergencyAndAEPOrchestrator,
  createWinterAndDeicingOrchestrator,
  createSecurityAndBorderOrchestrator,
  createIRROPSAndDisruptionOrchestrator,
}

export function createDefaultOrchestratorRegistry(): OrchestratorRegistry {
  return createOrchestratorRegistry([
    createTurnaroundOrchestrator(),
    createAirfieldFlowOrchestrator(),
    createEmergencyAndAEPOrchestrator(),
    createWinterAndDeicingOrchestrator(),
    createSecurityAndBorderOrchestrator(),
    createIRROPSAndDisruptionOrchestrator(),
  ])
}
