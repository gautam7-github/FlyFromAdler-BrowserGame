---
name: engine-landside
description: Edit perimeter roads, car parks, shuttle buses, rail/pod trains, or passenger crowd pools.
---

# Landside Engine

Owns `src/model/engines/landside-engine.ts` (1,175L — use `npm run peek`), `src/model/surface/people-flow.ts`, and `src/model/airports/alder/landside.ts`.

## Rules
- Cap passenger crowd pool strictly (`2,000` max); no unbounded array growth during long shifts.
- Keep trains on single-track/rail corridors spaced without overlapping, and road vehicles yielding at crosswalks.
- Keep `src/view/canvas/landside.ts` strictly read-only on `LandsideState`.
- Keep all movement and spawning deterministic (seeded PRNG only).

## Verify
- `npm run test:slice -- src/model/engines/landside-engine.ts` (`tests/engines/landside-engine.test.ts`, `tests/realism/people-and-ground-ops.test.ts`).
