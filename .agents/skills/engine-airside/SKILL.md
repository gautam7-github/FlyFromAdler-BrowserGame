---
name: engine-airside
description: Edit ARFF emergency fire vehicles, OPS runway inspection vans, airside crossing gate, or incident lifecycle.
---

# Airside Emergency Engine

Owns `src/model/surface/airside.ts` and `airsideEmergency` in `src/model/engines/surface/index.ts`.

## Rules
- Keep patrol roads on each station's own side of the runway; require explicit Tower crossing clearance (no auto-cross).
- Check all 4 crossing rules: runway not closed, no active incident/vehicle, protected strip `+115 m` clear, traffic `ETA >= crossing + 20 s`.
- Track incident lifecycle deterministically at `4 Hz` (`Standby` → `Attending` → `Removal Tow` → `Inspection` → `Cleared`).
- Guard against runway-crossing deadlocks when incidents close a strip while ARFF awaits crossing clearance.

## Verify
- `npm run test:slice -- src/model/surface/airside.ts` (`tests/legacy/ops-airside.test.ts`, `tests/realism/deadlock-and-state-fixes.test.ts`).
