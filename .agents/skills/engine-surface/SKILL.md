---
name: engine-surface
description: Edit taxiway routing, path planning, turn fillets, hold-shorts, conflict resolution, or recovery tow.
---

# Surface Movement Engine

Owns `src/model/engines/surface-engine.ts` (1,933L — always use `npm run peek`), `src/model/surface/rails.ts`, `taxi-turn-fillet.ts`, `blocker-diagnostics.ts`, and `exit-availability.ts`.

## Rules
- Enforce wingspan limits, one-way edge contracts, corner turn fillets, and proximity-grid spacing.
- Check opposing traffic and deadlocks locally before aborting full route plans; preserve valid recovery-tow handoffs.
- Never allow aircraft teleporting across edges or jumping off-graph (`edgeId` and `edgeProgress` stay continuous).
- Pair visual taxiway changes with `taxiway-*` skills and `surface-clearance-regression`.

## Verify
- `npm run peek -- src/model/engines/surface-engine.ts:<symbol>` before editing.
- `npm run trace -- --seed=s1 --airport=ALDER --to=300 --stuck=60` for deadlock checks.
- `npm run test:slice -- src/model/engines/surface-engine.ts` (`tests/legacy/cold-surface-control.test.ts`, `tests/realism/taxi-turn-fillet.test.ts`, `tests/realism/reverse-taxi-tow.test.ts`).
