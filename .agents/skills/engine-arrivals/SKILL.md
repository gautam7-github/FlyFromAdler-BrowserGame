---
name: engine-arrivals
description: Edit arrival approach, final, flare, rollout, vacating, go-around, helipad corridors, or arrival queue logic.
---

# Arrivals Engine

Owns `src/model/engines/arrivals-engine.ts`, `src/model/ops/arrival-queue.ts`, `src/model/flight/arrival.ts`, and `src/model/realism/cap413-arrivals.ts`.

## Rules
- Sequence jets via arrival queue (`1 Hz`, `8.15 NM` base final); keep rotorcraft on VFR helipad corridor.
- Check `1,000 ft` stabilized/wind gates and `200 ft` landing commit checks (clearance, incursion, clear compatible exit, runway free / land-after).
- Re-check exit availability (`4 Hz` or `< 12 m`) during rollout; hold braking if exit blocked.
- Preserve airframe identity on touchdown so arrivals transition into taxi-in and turn around without despawning.
- Do not overwrite TCAS RA altitude/vertical rate while RA is active; defer ATC altitude until `CLEAR_OF_CONFLICT`.

## Verify
- `npm run peek -- src/model/engines/arrivals-engine.ts:<symbol>` (983L file).
- `npm run test:slice -- src/model/engines/arrivals-engine.ts` (`tests/legacy/cold-arrivals.test.ts`, `tests/realism/arrival-queue.test.ts`, `tests/realism/heli-helipad-pattern.test.ts`).
