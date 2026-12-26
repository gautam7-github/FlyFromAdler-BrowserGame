---
name: engine-session
description: Edit the fixed 60 Hz step loop, command dispatch, veto checks, rewind/recover snapshots, or save/load serialization.
---

# Session Engine

Owns `src/model/engines/session-engine.ts` (1,500L — always use `npm run peek`) and `src/controller/secureSave.ts`.

## Rules
- Preserve fixed `60 Hz` tick order (`Comms & Grid` → `Aircraft Update` → `Pilot & Flow` → `Events & Sagas` → `World & Guard`) and sub-rates (`4 Hz`, `1 Hz`, `0.5 Hz`, `0.2 Hz`).
- Ensure `rewind`, `recover`, `exportSave`, and `loadSave` produce `structuredClone`-safe state with zero stale closures across engines (e.g., GSE gantry queues).
- Validate command authority and mutual exclusion before executing `pushback`, `taxi`, `lineup`, `takeoff`, `cross`, or `veto`.
- Keep all `localStorage` reads/writes strictly in `src/controller/` wrapped in `try/catch`.

## Verify
- `npm run peek -- src/model/engines/session-engine.ts:<symbol>` before editing.
- `npm run test:slice -- src/model/engines/session-engine.ts` (`tests/legacy/sim.test.ts`, `tests/engines/save-restore.test.ts`, `tests/controller/secure-save.test.ts`).
