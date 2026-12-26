---
name: engine-flight-trace
description: Edit client-only flight path trail capture, sample compaction, or trace retention in flight-trace-engine.ts.
---

# Flight Trace Engine

Owns `src/model/engines/flight-trace-engine.ts`.

## Rules
- Hard guardrail (`mece-trace-isolated`): keep `flight-trace-engine` strictly outside `EngineRegistry` and all `01-*`..`13-*` domains.
- Preserve index `0` (first contact), phase transitions, and the live sample point when compacting.
- Cap sample counts/retention so multi-hour sessions never leak unbounded memory.
- Reset cleanly on rewind or new shift; stay DOM-free and deterministic.

## Verify
- `npm run guardrails` (confirms `mece-trace-isolated`).
- `npm run test:slice -- src/model/engines/flight-trace-engine.ts` (`tests/engines/flight-trace-engine.test.ts`).
