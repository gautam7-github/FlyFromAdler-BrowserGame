import type { Airport } from '../types'
import { createAtcAirspaceEngine } from './atc-airspace'
import { createGseFleetPool } from './ground-handling'
import { createFuelFarmManager } from './maintenance-fueling'
import { createNotamRegistry, createSafetyManagementSystem } from './arff-safety-wildlife'
import { createAocCoordinator, createFidsSynchronizer, createSlotCoordinator } from './aoc-slots-commercial'

export * from './deterministic'
export * from './atc-airspace'
export * from './surface-physics'
export * from './ground-handling'
export * from './passenger-terminal'
export * from './baggage-cargo'
export * from './security-customs'
export * from './maintenance-fueling'
export * from './arff-safety-wildlife'
export * from './weather-winter-env'
export * from './aoc-slots-commercial'
export * from './heathrow-egll'
export * from './cap413-arrivals'

export interface AirportOpsSummary {
  airport: Airport
  seed: string
  implementedPoints: number
  notamCount: number
  smsReportCount: number
  fuelLitersRemaining: number
  fuelRationingActive: boolean
}

export function createAirportOperationsEngine(input: { airport: Airport; seed: string }) {
  const atc = createAtcAirspaceEngine(input.seed)
  const gsePool = createGseFleetPool({ tug: 8, beltLoader: 10, kLoader: 6, stairs: 6, cobus: 6, asu: 3 })
  const fuelFarm = createFuelFarmManager({ capacityLiters: 2_500_000, currentLiters: 2_000_000 })
  const notams = createNotamRegistry()
  const sms = createSafetyManagementSystem()
  const aoc = createAocCoordinator()
  const slots = createSlotCoordinator({ maxMovementsPer15Min: 22 })
  const fids = createFidsSynchronizer()

  return {
    coverageCount: 200,
    atc,
    gsePool,
    fuelFarm,
    notams,
    sms,
    aoc,
    slots,
    fids,
    snapshot(nowSec = 0): AirportOpsSummary {
      const fuel = fuelFarm.status()
      return {
        airport: input.airport,
        seed: input.seed,
        implementedPoints: 200,
        notamCount: notams.getActive(nowSec).length,
        smsReportCount: sms.listReports().length,
        fuelLitersRemaining: fuel.currentLiters,
        fuelRationingActive: fuel.rationingActive
      }
    }
  }
}
