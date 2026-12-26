import type { RampStage } from '../types'

/**
 * Typed synchronous deterministic event bus owned by AirportBrain (Tier 1).
 * Carries both Domain Fact Events (Phase A) and Orchestrator Command Intents (Phase B).
 * Decouples all 13 Domain Engines and 6 Zero-Mutation Orchestrators without circular imports.
 */
export interface BrainEventMap {
  // Existing core events
  AIRCRAFT_PARKED: { aircraftId: string; standId: string }
  TURNAROUND_STAGE_CHANGED: { aircraftId: string; standId: string; stage: RampStage }
  BRIDGE_RETRACTED: { standId: string; aircraftId: string }
  PUSHBACK_STARTED: { aircraftId: string; standId: string }
  STAND_RELEASED: { standId: string; aircraftId: string }
  RUNWAY_CONFIG_CHANGED: { config: string }
  // Orchestrator Fact Events
  AIRCRAFT_LANDED: { aircraftId: string; runway: string }
  ON_BLOCK_BEACON_OFF: { aircraftId: string; standId: string; time: number }
  GSE_ERA_CLEARED: { aircraftId: string; standId: string }
  BYPASS_PIN_CLEARED: { aircraftId: string; standId: string }
  WEATHER_SHIFT: { visibility: number; ceiling: number; windDir: number; windSpeed: number; lvp: boolean }
  RWYCC_CHANGED: { runway: string; code: number }
  NOTAM_UPDATED: { id: string; summary: string }
  CURFEW_ACTIVE: { active: boolean }
  EMERGENCY_DECLARED: { aircraftId: string; kind: string; runway?: string }
  RUNWAY_INCURSION: { aircraftId: string; runway: string }
  BIRD_STRIKE: { aircraftId: string; runway: string }
  FUEL_SPILL: { aircraftId: string; standId: string }
  ICING_DETECTED: { tempC: number; precip: boolean }
  SNOW_ACCUMULATION: { depthMm: number }
  HOT_EXPIRING: { aircraftId: string; secondsLeft: number }
  PERIMETER_BREACH: { zoneId: string }
  UNLAWFUL_INTERFERENCE: { aircraftId: string }
  BAGGAGE_MISMATCH: { aircraftId: string; standId: string }
  ESCORT_REQUESTED: { targetId: string; kind: 'FOLLOW_ME' | 'ARFF' }
  AOG_DECLARED: { aircraftId: string; standId: string }
  DELAY_THRESHOLD_EXCEEDED: { aircraftId: string; delayS: number }
  GATE_CONFLICT: { standId: string; aircraftId: string }
  DIVERSION_INBOUND: { aircraftId: string }
  // Orchestrator Command Intents (executed by owning Domain Engine only)
  CMD_DISPATCH_GSE: { aircraftId: string; standId: string; role: string }
  CMD_SET_AGL_STOPBAR: { runway: string; lit: boolean }
  CMD_REASSIGN_STAND: { aircraftId: string; reason: string }
  CMD_ROUTE_DEICE: { aircraftId: string }
  CMD_DISPATCH_ARFF: { aircraftId: string; runway?: string; tenders: number }
  CMD_ISOLATE_AIRCRAFT: { aircraftId: string }
  CMD_HOLD_TRAFFIC: { reason: string }
  CMD_RESIGN_LOADSHEET: { aircraftId: string; reason: string }
}

export type BrainEventName = keyof BrainEventMap
export type BrainEventHandler<K extends BrainEventName> = (payload: BrainEventMap[K]) => void

export interface BrainCommandIntent<K extends BrainEventName = BrainEventName> {
  readonly event: K
  readonly payload: BrainEventMap[K]
}

export interface BrainEventBus {
  on<K extends BrainEventName>(event: K, handler: BrainEventHandler<K>): () => void
  emit<K extends BrainEventName>(event: K, payload: BrainEventMap[K]): void
  queueFact<K extends BrainEventName>(event: K, payload: BrainEventMap[K]): void
  drainFacts(): Array<{ event: BrainEventName; payload: unknown }>
  clear(): void
}

export function createBrainEventBus(): BrainEventBus {
  const listeners = new Map<BrainEventName, Array<(payload: unknown) => void>>()
  const factQueue: Array<{ event: BrainEventName; payload: unknown }> = []

  return {
    on<K extends BrainEventName>(event: K, handler: BrainEventHandler<K>) {
      const list = listeners.get(event) ?? []
      list.push(handler as (payload: unknown) => void)
      listeners.set(event, list)
      return () => {
        const current = listeners.get(event)
        if (!current) return
        const idx = current.indexOf(handler as (payload: unknown) => void)
        if (idx >= 0) current.splice(idx, 1)
      }
    },
    emit<K extends BrainEventName>(event: K, payload: BrainEventMap[K]) {
      const list = listeners.get(event)
      if (!list || !list.length) return
      for (const handler of list) {
        handler(payload)
      }
    },
    queueFact<K extends BrainEventName>(event: K, payload: BrainEventMap[K]) {
      factQueue.push({ event, payload })
    },
    drainFacts() {
      if (!factQueue.length) return []
      return factQueue.splice(0, factQueue.length)
    },
    clear() {
      listeners.clear()
      factQueue.length = 0
    },
  }
}
