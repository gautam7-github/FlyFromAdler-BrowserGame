---
name: engine-airport-brain
description: Edit Tier 1 kernel orchestration, BrainContext, event bus, realism enforcer, or plane brain in src/model/brain/.
---

# Airport Brain Engine

Owns `src/model/brain/index.ts`, `event-bus.ts`, `realism-enforcer.ts`, `plane-brain.ts`, and `src/model/engines/context.ts`. Wires the 5 Tier 2 domain engines (`Airspace`, `Gate`, `SurfaceDomain`, `Environment`, `ControlAndSafety`) plus `airportOps` and `landside` behind `createAirportBrain()`.

## Rules
- Keep `src/model/index.ts` thin (22L); never move orchestration into `index.ts`.
- Keep all state DOM-free and deterministic; use seeded PRNG only (default seed via `mask()`).
- Emit cross-engine notifications through `event-bus.ts`; flush deterministically inside fixed `60 Hz` ticks.
- Check `npm run impact -- src/model/brain/index.ts` before changing shared context fields.

## Verify
- `npm run test:slice -- src/model/brain/plane-brain.ts` and `tests/engines/engines.test.ts` + `tests/engines/mece-architecture.test.ts`.
