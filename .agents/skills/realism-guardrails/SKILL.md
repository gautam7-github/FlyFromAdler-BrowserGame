---
name: realism-guardrails
description: >-
  Run the Aviation Realism & Architecture Guardrails review before finalizing
  changes to simulation physics, ATC procedures, airport data, rendering
  boundaries, or Airport CEO subsystems.
---

# Realism & Architecture Guardrails Review

Use this skill whenever reviewing or finalizing changes in `source/src/`, `source/scripts/`, or airport data files (`egkk.json`, `ksfo.json`, `aircraft.json`).

## Procedure

1. **Run the automated static guardrails checker:**
   ```sh
   npm run guardrails
   ```
   Any `[FAIL]` item is a **hard block** and must be resolved immediately.

2. **Check the 5 Guardrail Gates** (full rubric in `.agents/agents/guardrails.md`):
   - **Aviation & Chart Realism:** No teleports, no fictitious ILS/runway capabilities, per-aircraft physics, gust-aware wind checks, proper wake & frequency separation.
   - **Airport CEO Integrity:** Airframe conservation, physical GSE/turnaround dependencies, realistic passenger/schedule/economy conservation.
   - **Determinism & Purity:** `source/src/sim/` is DOM-free and uses only seeded PRNG / deterministic hashes; rewind snapshots remain valid.
   - **Modularity & Boundaries:** No growth in `source/src/sim/index.ts`; no new hardcoded airport/runway IDs; `render/` is read-only on `SimState` with no new `ui/` imports; no new CSS `!important`.
   - **Verification:** Run `npm run typecheck`, `npm test`, and `npm run validate:airports` inside `source/` (when `node_modules` is installed) and confirm new behavior has tests.

3. **Never run `source/scripts/build-surface.mjs`** unless it has been reconciled to preserve `bridges`, `remoteOps`, `powerOut`, and `BAY4` pushback arcs in `egkk.json` and `ksfo.json`.

4. **Emit a clear Guardrails Verdict:**
   - `PASS` — 0 hard failures, no new realism/architecture debt.
   - `PASS WITH WARNINGS` — 0 hard failures, pre-existing tracked debt only (list remaining items).
   - `BLOCK` — 1+ hard failures or realism regressions (list exact `file:line` and required fix).
