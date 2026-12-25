---
name: plan-build-modes
description: >-
  Enforces two explicit operating modes for Fly from ALDER: PLAN mode
  (strictly read-only MECE decomposition, edge-case matrix, verified file map,
  and approval gate via the mece-planner agent) and BUILD mode (disciplined
  execution of the approved plan with minimal diffs and the full verification
  gate). Activate whenever the user says "plan mode", "build mode", "plan:",
  "build:", requests an architecture/feature plan before coding, or approves a
  plan to execute.
---

# Plan & Build Modes

This workspace separates thinking from changing code via two explicit modes.

| Mode | Trigger | Code Edits | Primary Output | Exit Gate |
| :--- | :--- | :--- | :--- | :--- |
| **`PLAN`** | User asks for `plan mode` / `plan:` / "plan first", or starts a non-trivial multi-file simulation, physics, airport-data, canvas, or UI redesign without explicit `build`. | **FORBIDDEN** (strictly read-only). Only plan artifacts under the conversation artifact directory may be written. | Verified MECE plan artifact (`plan-<slug>.md`, `RequestFeedback: true`) covering Axes A–F, Edge-Case Buckets 1–7, `file:line` map, atomic steps, and verification matrix. | Explicit user approval (`build`, `build mode`, `proceed`, or clicking Proceed). |
| **`BUILD`** | User explicitly says `build mode` / `build:` / `proceed` / approves a plan, or asks for a small, single-file, unambiguous fix. | **ALLOWED** — scoped strictly to the approved plan's file map. | Focused code/test edits, step-by-step progress via `update_steps`, and full verification command results. | Mandatory verification gate green (`guardrails`, `typecheck`, `validate:airports`, `test`, plus `build`/`verify:build` and `realism-guardrails` when triggered). |

---

## Running `PLAN` Mode

1. **Declare Mode:** Start with `Mode: PLAN (read-only)`.
2. **Delegate or Adopt `mece-planner`:**
   - For non-trivial tasks, invoke the `mece-planner` subagent (read-only, referencing `.agents/agents/mece-planner.md`) — or run its full protocol directly for compact single-module plans.
   - Read every target file on disk before citing paths, symbols, or line numbers.
3. **Follow the Template:** Use [mece-plan-template.md](./references/mece-plan-template.md) so all **6 MECE axes (A–F)** and all **7 edge-case buckets** are explicitly covered with zero silent omissions.
4. **Persist as Artifact (when substantial):** Write the plan to `<Artifact Directory Path>/plan-<slug>.md` with `UserFacing: true`, `RequestFeedback: true`, and keep the chat reply short pointing to the artifact plus key open decisions.
5. **Stop & Wait:** Never make "just one small starter edit" during `PLAN` mode. End with:
   > `Status: PLAN COMPLETE — awaiting approval to switch to BUILD mode.`

## Running `BUILD` Mode

1. **Declare Mode:** Start with `Mode: BUILD`.
2. **Lock Scope to Plan:** Execute the approved plan's ordered atomic steps using `update_steps`. Do not silently invent extra refactors or touch unrelated files.
3. **Deviation / Re-Plan Rule:** If implementation hits a surprise that breaks an invariant, changes public behavior, expands scope across extra engines/modules, or uncovers an unmodeled `BLOCK`/`HIGH` edge case:
   - **Pause and switch back to `PLAN` mode** for the affected slice, present the exact delta and options, and get confirmation before proceeding.
4. **Mandatory Verification Gate:**
   - Run `npm run guardrails` (0 errors, 0 tracked debt warnings).
   - Run `npm run typecheck`, `npm run validate:airports`, and `npm test`.
   - When bundle, assets, or build config change: run `npm run build && npm run verify:build`.
   - When simulation physics, airport geometry, ground vehicles, separation, arrivals, departures, fleet data, or canvas drawing change: run `npm run guardrails:realism` and invoke `realism-guardrails` (`.agents/agents/realism-guardrails.md`) for a `PASS` / `PASS WITH WARNINGS` / `BLOCK` verdict.
   - When UI/visual layout changes: note affected `scripts/qa/annotate-screenshots.mjs --only <filter>` checks (and run live only if appropriate/permitted).
5. **Honest Closeout:** Summarize exact files changed, tests added/passed (exact counts), verification results, any deferred warnings, and anything not executed.

## Mode Transitions

- **`PLAN → BUILD`:** Only on explicit user instruction (`build`, `build mode`, `proceed`, `approved`, or clicking Proceed).
- **`BUILD → PLAN`:** On scope expansion, broken assumption, `BLOCK` guardrail finding requiring redesign, or user asking to pause and rethink.
- **Fast-path exception:** Typo fixes, 1-line copy tweaks, or pure Q&A skip `PLAN` ceremony unless the user asks for `plan mode`.
