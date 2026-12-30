# Plan: <Title>

- **Mode:** `PLAN` (read-only — no source edits)
- **Risk Rating:** `LOW` | `MED` | `HIGH` | `CRITICAL`
- **Realism Guardrails Audit Required in Build?** `YES (<reason>)` | `NO`

---

## 1. Summary

- **Goal:** <One-sentence outcome + measurable proof.>
- **Why now:** <Concrete defect or user pain verified on disk.>
- **Out of Scope:** <Explicit non-goals so Build Mode does not drift.>

---

## 2. Files in Scope

| File | Action | Area / Lines | Single Responsibility | Risk |
| :--- | :--- | :--- | :--- | :--- |
| `src/...` | `NEW` / `EDIT` / `DELETE` / `VERIFY` | | | `LOW`/`MED`/`HIGH` |

---

## 3. Engines in Scope

| Engine / Subsystem | Touch? | Impact / Invariant | Verified Anchor (`file:line`) |
| :--- | :--- | :--- | :--- |
| `src/model/` kernel & `index.ts` | `NO` / `YES` | `src/model/index.ts` stays capped at `21L`; pure & deterministic | |
| Airside / Arrivals / Departures / Surface / GSE / Weather / Safety / TCAS | `NO` / `YES` | List only affected engines; mark rest `No change` | |
| Controller / View / Canvas | `NO` / `YES` | `src/view/canvas/` strictly read-only on `SimState` | |

---

## 4. Before vs After

| Dimension | Before (verified on disk) | After (planned) |
| :--- | :--- | :--- |
| Layout / UX flow | | |
| Default visible controls | | |
| Edge cases / invariants | | |
| Performance / budget | | |

---

## 5. Surgical Architecture

- **Seam / Ownership:** <Exact module boundaries and why each stays minimal.>
- **Data Flow & State Transitions:**
  - `<FROM> --(<trigger / guard>)--> <TO>` (or `REJECT: <reason>`)
- **Invariants That Must Never Break:**
  - <e.g., cold start has 0 aircraft and 0 active apron jobs at tick 0>
- **Edge-Case Matrix (Buckets 1–7):**

| ID | Bucket | Sev | Trigger | Expected Behavior | Guard / Test |
| :--- | :--- | :--- | :--- | :--- | :--- |
| EC-1 | 1. Boundary & Scale | `HIGH` | Cold start / peak wave / `390×844` | | |
| EC-2 | 2. Concurrency & Ordering | `HIGH` | Rapid click / PTT busy / paused / race | | |
| EC-3 | 3. Transitions & Recovery | `HIGH` | Go-around / runway swap / abort / rewind | | |
| EC-4 | 4. Entity & Environment Variants | `MED` | Heli vs heavy / dusk-night / wet-gusts | | |
| EC-5 | 5. Determinism & Persistence | `HIGH` | Seed replay / rewind / save migration | | |
| EC-6 | 6. UI, UX & Accessibility | `MED` | Contrast / keyboard / touch / non-color cues | | |
| EC-7 | 7. Architecture & Perf | `BLOCK` | Purity / read-only canvas / CSS debt / gzip | | |

---

## 6. Ordered Atomic Build Steps

1. **Step 1 — <Imperative Title>**
   - **Files:** `...`
   - **Change:** <Exact contract/behavior delta>
   - **Invariant preserved:** <What stays true after this step alone>
   - **Stop condition:** <Condition requiring pause & re-plan>
   - **Check:** `<targeted command or assertion>`

---

## 7. Verification & Acceptance Gate

- [ ] `npm run guardrails` (0 errors)
- [ ] `npm run typecheck`
- [ ] `npm run validate:airports`
- [ ] `npm run map && npm run map:check`
- [ ] `npm test` (new tests: `...`)
- [ ] `npm run guardrails:realism` *(if airside/physics/canvas/geometry touched)*
- [ ] `npm run build && npm run verify:build` + `npm run bundle` *(if bundle/assets/build config touched)*
- [ ] `realism-guardrails` subagent verdict: `PASS` / `PASS WITH WARNINGS` *(if applicable)*
- [ ] Browser QA / preview server: **only after explicit user approval (`AGENTS.md:42`)**

---

## 8. Open Decisions & `[verify]` Assumptions

1. **Decision needed:** <Question>
   - Option A (Recommended): <Trade-off>
   - Option B: <Trade-off>
2. **`[verify]`:** <Assumption needing confirmation>

**Status: PLAN COMPLETE — awaiting approval to switch to BUILD mode.**
