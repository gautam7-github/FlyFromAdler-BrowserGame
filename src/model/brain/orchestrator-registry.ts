import type { SimState } from '../types'
import type { BrainCommandIntent, BrainEventBus, BrainEventName } from './event-bus'

/**
 * Zero-Mutation Saga Orchestrator contract.
 * Orchestrators observe read-only `SimState` snapshots and EventBus Fact Events,
 * track multi-step operational sagas, and return typed Command Intents for
 * owning Domain Engines to execute. Direct `SimState` mutation is forbidden.
 */
export interface SagaOrchestrator {
  readonly id: string
  readonly triggers: readonly BrainEventName[]
  readonly domains: readonly string[]
  onEvent(
    event: BrainEventName,
    payload: unknown,
    state: Readonly<SimState>
  ): readonly BrainCommandIntent[]
  reset(): void
}

export interface OrchestratorRegistry {
  readonly orchestrators: readonly SagaOrchestrator[]
  flush(bus: BrainEventBus, state: Readonly<SimState>): number
  reset(): void
}

export function createOrchestratorRegistry(
  orchestrators: readonly SagaOrchestrator[]
): OrchestratorRegistry {
  const byEvent = new Map<BrainEventName, SagaOrchestrator[]>()
  for (const orch of orchestrators) {
    for (const ev of orch.triggers) {
      const list = byEvent.get(ev) ?? []
      list.push(orch)
      byEvent.set(ev, list)
    }
  }

  return {
    orchestrators,
    flush(bus, state) {
      const facts = bus.drainFacts()
      let emitted = 0
      for (const fact of facts) {
        const list = byEvent.get(fact.event)
        if (!list) continue
        for (const orch of list) {
          const intents = orch.onEvent(fact.event, fact.payload, state)
          for (const intent of intents) {
            bus.emit(intent.event, intent.payload as never)
            emitted++
          }
        }
      }
      return emitted
    },
    reset() {
      for (const orch of orchestrators) orch.reset()
    },
  }
}
