# Plan: <Title>

- **Mode:** `PLAN` (read-only — no source edits)
- **Risk Rating:** `LOW` | `MED` | `HIGH` | `CRITICAL`
- **Realism Guardrails Audit Required in Build?** `YES (<reason>)` | `NO`
- **Goal & Success Metric:** <One sentence outcome + measurable proof>

---

## 1. Scope Boundary

- **In Scope:**
  - <Exact behavior/capability>
- **Out of Scope / Explicit Non-Goals:**
  - <Deliberate exclusions so Build Mode does not drift>
- **Verified Current Behavior:**
  - `<path>:<line>` — <What exists right now>

---

## 2. MECE Decomposition (Axes A–F)

> Exclusivity rule: each concern appears in exactly one axis.
> Exhaustiveness rule: mark unused axes `N/A — <reason>`, never omit.

| Axis | Concern Scope | Planned Change / Invariant | Verified Anchor (`file:line`) |
| :--- | :--- | :--- | :--- |
| **A. Domain, Physics & ATC Rules** | Kinematics, wake/separation, wind, LVP, stands, heli vs jet, phraseology, conservation | | |
| **B. Data, Types & Determinism** | Declarative airport data, `SimState`, derived state, PRNG/hashes, rewind/clone, save format | | |
| **C. Simulation Engines & State Machines** | `src/model/` modules, legal/illegal transitions, cold-start `06:00Z`, recovery/abort | | |
| **D. Controller, Commands & Routing** | `src/controller/`, command parsing/validation, readback, VHF contention, hotkeys | | |
| **E. Canvas, UI, A11y & Responsiveness** | Read-only canvas, HiDPI, zoom/LOD, contrast, React layout, empty/error states, dual-coding, `390×844` mobile | | |
| **F. Verification, Performance & Budget** | Unit/engine/UI/realism tests, guardrails, screenshot checks, frame cost, `< 2.5 MB` gzip | | |

---

## 3. State Machine & Data-Flow Impact

- **Transitions added / changed / blocked:**
  - `<FROM> --(<trigger / guard>)--> <TO>` (or `REJECT: <reason>`)
- **Invariants that must never break:**
  - <e.g., cold start has 0 aircraft and 0 active apron jobs at tick 0>

---

## 4. Edge-Case Matrix (All 7 Buckets)

| ID | Bucket | Sev | Trigger | Expected Behavior | Guard / Test |
| :--- | :--- | :--- | :--- | :--- | :--- |
| EC-1 | 1. Boundary & Scale | `HIGH` | Cold start (`0` flights) / peak wave / `390×844` | | |
| EC-2 | 2. Concurrency & Ordering | `HIGH` | Rapid double-submit / PTT busy / paused queue / resource race | | |
| EC-3 | 3. Transitions & Recovery | `HIGH` | Go-around / runway swap / LVP shift / abort / invalid ID | | |
| EC-4 | 4. Entity & Environment Variants | `MED` | Heli vs heavy / charter vs comm / dusk-night / wet-gusts / `—` time | | |
| EC-5 | 5. Determinism & Persistence | `HIGH` | Seed replay / `-30s` rewind mid-state / `structuredClone` / old save | | |
| EC-6 | 6. UI, UX & Accessibility | `MED` | Single-fact rule / overflow / keyboard / dual-coding / muted audio | | |
| EC-7 | 7. Architecture & Perf | `BLOCK` | `src/model/` purity / read-only canvas / `index.ts` cap / CSS `!important` / gzip | | |

*(Add multiple rows per bucket whenever distinct edge cases exist.)*

---

## 5. Verified File-Level Change Map

| File | Action | Area / Lines | Single Responsibility | Risk |
| :--- | :--- | :--- | :--- | :--- |
| `src/...` | `NEW` / `EDIT` / `DELETE` / `VERIFY` | | | `LOW`/`MED`/`HIGH` |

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

- [ ] `npm run guardrails` (0 errors, 0 tracked debt warnings)
- [ ] `npm run typecheck`
- [ ] `npm run validate:airports`
- [ ] `npm test` (including new edge-case tests: `...`)
- [ ] `npm run guardrails:realism` *(if airside/physics/canvas/geometry touched)*
- [ ] `npm run build && npm run verify:build` *(if bundle/assets/build config touched)*
- [ ] `realism-guardrails` subagent verdict: `PASS` / `PASS WITH WARNINGS` *(if applicable)*
- [ ] Screenshot QA: `node scripts/qa/annotate-screenshots.mjs --only <filter>` *(if UI/canvas touched)*

---

## 8. Open Decisions & `[verify]` Assumptions

1. **Decision needed:** <Question>
   - Option A (Recommended): <Trade-off>
   - Option B: <Trade-off>
2. **`[verify]`:** <External rule/value or assumption needing confirmation>

---

## 9. MECE Self-Audit

- **Exclusivity:** <Pass/fix note — zero overlapping ownership across axes/files>
- **Exhaustiveness:** <Pass/fix note — all 6 axes & 7 edge-case buckets addressed>
- **Evidence:** <All cited `file:line` verified read-only; zero edits made>

**Status: PLAN COMPLETE — awaiting approval to switch to BUILD mode.**
