---
name: engine-safety
description: Edit separation checks, wake turbulence timers, runway status guards, incidents, or replay frame capture.
---

# Safety Engine

Owns `src/model/engines/safety-engine.ts`, `src/model/flight/safety.ts`, and `src/model/engines/control/index.ts`.

## Rules
- Compute wake turbulence separation using UK RECAT-EU / LVP rules and actual aircraft wake class (`B752` treated appropriately).
- Prune wakes (`< 185 s`) and conflict history (`> 120 s`) on the `0.2 Hz` cadence so memory stays bounded.
- Preserve deterministic incident scoring, replay frame snapshots (`16` frames), and `HOLD_SHORT` safety invariants.
- Ensure safety slowdown / alert stops never swallow or corrupt simulation clock progression.

## Verify
- `npm run test:slice -- src/model/engines/safety-engine.ts` (`tests/legacy/ops-safety.test.ts`, `tests/realism/physical-realism-guardrails.test.ts`).
