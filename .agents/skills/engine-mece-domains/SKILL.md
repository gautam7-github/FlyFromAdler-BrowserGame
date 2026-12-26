---
name: engine-mece-domains
description: Add or modify the 13 MECE domain descriptors (53 rate slots) or 6 zero-mutation saga orchestrators.
---

# MECE Domains and Orchestrators

Owns `src/model/engines/mece-domains.ts`, `src/model/engines/01-*`..`13-*`, `src/model/engines/orchestrators/*`, `src/model/brain/engine-registry.ts`, and `src/model/brain/orchestrator-registry.ts`.

## Rules
- Hard guardrail (`mece-no-cross-domain-import`): `01-*`..`13-*` domains must NEVER import sibling domains or `orchestrators/`.
- Hard guardrail (`mece-orchestrator-read-only`): saga orchestrators must NEVER mutate `SimState` directly; emit domain commands/events only.
- Hard guardrail (`mece-trace-isolated`): never register `flight-trace-engine` in `EngineRegistry` or any domain descriptor.
- Maintain causal execution order across the 13 domains and keep `tests/engines/mece-architecture.test.ts` and `/architecture` metadata in sync.

## Verify
- `npm run guardrails`.
- `npm run test:slice -- src/model/engines/mece-domains.ts` (`tests/engines/mece-architecture.test.ts`, `tests/ui/info-pages.test.tsx`).
