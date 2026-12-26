---
name: engine-gse
description: Edit pushback tugs, baggage dollies, fuel bowsers/gantry, hangar dispatch, service-road routing, or GSE physics.
---

# GSE Dispatch Engine

Owns `src/model/engines/gse-engine.ts` (1,276L — use `npm run peek`), `src/model/surface/gse-roles.ts`, `gse-physics.ts`, and `vehicle-kinematics.ts`.

## Rules
- Conserve every GSE vehicle across hangars, stands, and fuel farm; no phantom spawns or lost units.
- Reconstruct or avoid stale closure queues (such as fuel-farm gantry queues) across `rewind`, `recover`, and `loadSave`.
- Respect beacon-on safety pauses (`67 m` beacon on / `55 m` off + half wingspan), pushback tug classes (`NARROW`/`WIDE`/`SUPER`), and power-out stands.
- Keep articulated dolly kinematics and hangar/building collision clearance intact.

## Verify
- `npm run trace -- --seed=s1 --airport=ALDER --to=300 --gse`.
- `npm run test:slice -- src/model/engines/gse-engine.ts` (`tests/engines/gse-engine.test.ts`, `tests/realism/ground-loop.test.ts`, `tests/realism/physical-realism-guardrails.test.ts`).
