import type { RampStage } from '../types'

/**
 * Typed synchronous deterministic event bus owned by AirportBrain (Tier 1).
 * Decouples Modular Domain Engines (Tier 2) without circular imports or async nondeterminism.
 */
export interface BrainEventMap {
  AIRCRAFT_PARKED: { aircraftId: string; standId: string }
  TURNAROUND_STAGE_CHANGED: { aircraftId: string; standId: string; stage: RampStage }
  BRIDGE_RETRACTED: { standId: string; aircraftId: string }
  PUSHBACK_STARTED: { aircraftId: string; standId: string }
  STAND_RELEASED: { standId: string; aircraftId: string }
  RUNWAY_CONFIG_CHANGED: { config: string }
}

export type BrainEventName = keyof BrainEventMap
export type BrainEventHandler<K extends BrainEventName> = (payload: BrainEventMap[K]) => void

export interface BrainEventBus {
  on<K extends BrainEventName>(event: K, handler: BrainEventHandler<K>): () => void
  emit<K extends BrainEventName>(event: K, payload: BrainEventMap[K]): void
  clear(): void
}

export function createBrainEventBus(): BrainEventBus {
  const listeners = new Map<BrainEventName, Array<(payload: unknown) => void>>()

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
    clear() {
      listeners.clear()
    },
  }
}
