---
name: engine-physics
description: Edit Rapier 2D rigid-body world sync, aircraft flight kinematics, braking, wind vectors, or coordinate math.
---

# Physics Engine

Owns `src/model/brain/physics-world.ts` and `src/model/flight/physics.ts`.

## Rules
- Keep world units consistent: metres, m/s, seconds, true radians clockwise from north (`0 = +y`, `π/2 = +x`).
- Guard every force, velocity, heading, and coordinate against `NaN`/`Infinity` propagation.
- Keep physics deterministic and DOM-free; never import browser globals or `window`.
- Account for aircraft mass, wake, surface friction (`DRY`/`DAMP`/`WET`/`CONTAMINATED`), and wind/gusts.

## Verify
- `npm run trace -- --seed=s1 --airport=ALDER --to=300` (fails exit `1` on any `NaN`/`Inf`).
- `npm run test:slice -- src/model/brain/physics-world.ts` (`tests/engines/rapier-physics.test.ts`, `tests/realism/physical-realism-guardrails.test.ts`).
