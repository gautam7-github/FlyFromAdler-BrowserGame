import { createMeceEngineRegistry, type MeceEngineRegistry } from '../brain/engine-registry'
import { createAirspaceDomain } from './01-airspace'
import { createSurfaceMovementDomain } from './02-surface'
import { createGateAndTurnaroundDomain } from './03-gate-turnaround'
import { createPassengerAndTerminalDomain } from './04-passenger-terminal'
import { createBaggageAndCargoDomain } from './05-baggage-cargo'
import { createLandsideAccessDomain } from './06-landside'
import { createAircraftMaintenanceDomain } from './07-maintenance'
import { createAirfieldIntegrityDomain } from './08-airfield-integrity'
import { createInfrastructureAndUtilitiesDomain } from './09-infrastructure-utilities'
import { createWeatherAndEnvironmentDomain } from './10-weather-environment'
import { createAviationSecurityDomain } from './11-aviation-security'
import { createEmergencyAndARFFDomain } from './12-emergency-arff'
import { createAPOCAndGovernanceDomain } from './13-apoc-governance'

/**
 * Registers all 13 MECE Domain Engines (4 Macro Pillars, causal execution order)
 * covering the full 53 sub-engine matrix (12 at 60 Hz, 11 at 4 Hz, 18 at 1 Hz, 12 Event).
 * `flight-trace-engine` stays intentionally excluded (read-only client engine).
 */
export function createDefaultMeceEngineRegistry(): MeceEngineRegistry {
  return createMeceEngineRegistry([
    createWeatherAndEnvironmentDomain(),
    createAirfieldIntegrityDomain(),
    createInfrastructureAndUtilitiesDomain(),
    createAviationSecurityDomain(),
    createEmergencyAndARFFDomain(),
    createAPOCAndGovernanceDomain(),
    createAirspaceDomain(),
    createSurfaceMovementDomain(),
    createGateAndTurnaroundDomain(),
    createPassengerAndTerminalDomain(),
    createBaggageAndCargoDomain(),
    createAircraftMaintenanceDomain(),
    createLandsideAccessDomain(),
  ])
}
