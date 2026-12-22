import type { CommsEngine, EngineContext, SafetyEngine, SessionEngine } from '../context'
import { createCommsEngine } from '../comms-engine'
import { createSafetyEngine } from '../safety-engine'
import { createSessionEngine } from '../session-engine'

/**
 * Tier 2 Modular Domain Engine: ControlAndSafetyEngine
 *
 * Controls Tier 3 Submodular Engines:
 *   - comms   (UK CAP 413 phraseology, VHF half-duplex contention, readbacks)
 *   - safety  (RECAT-EU wake separation, RIMCAS incursion detection, ROT, scoring)
 *   - session (Command journal, scenario initialization, rewind & replay frames)
 */
export interface ControlAndSafetyEngine {
  readonly comms: CommsEngine
  readonly safety: SafetyEngine
  readonly session: SessionEngine
}

export function createControlAndSafetyEngine(ctx: EngineContext): ControlAndSafetyEngine {
  const comms = createCommsEngine(ctx)
  const safety = createSafetyEngine(ctx)
  const session = createSessionEngine(ctx)

  return {
    comms,
    safety,
    session,
  }
}
