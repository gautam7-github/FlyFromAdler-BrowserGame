---
description: Always-on engineering, architecture, and aviation-realism guardrails for TWR CTRL (EGLL).
---

# TWR CTRL — Workspace Rules & Realism Guardrails

This repository is a Vite + React + TypeScript ATC and Airport CEO–class airport operations simulator set exclusively at **London Heathrow Airport (`EGLL`)**. Every change must move realism and architecture forward—never backward.

## 1. Non-Negotiable Architecture Rules (MVC)

1. **`src/model/` must remain 100% DOM-free and deterministic.**
   - Never reference `window`, `document`, `localStorage`, `navigator`, `requestAnimationFrame`, or React inside `src/model/`.
   - Never call `Math.random()`, `Date.now()`, or `new Date()` inside `src/model/`. Use the seeded PRNG or deterministic FNV-1a hashes so rewind, replay, and stress seeds remain reproducible.
2. **`src/view/canvas/` must remain strictly read-only on `SimState`.**
   - Never call mutating simulation methods (`step`, `command`, `configureWeather`, `changeConfiguration`, `rewind`) from `src/view/canvas/`.
   - Do not import React view components (`src/view/components/`) into `src/view/canvas/`.
3. **Do not grow `src/model/index.ts`.**
   - New features must be placed in focused modules under `src/model/` (e.g., `src/model/realism/`), and edits to `src/model/index.ts` should shrink it over time.
4. **Airport data must be declarative and validated.**
   - Regenerate `src/model/data/egll.json` cleanly via `npm run build:egll` (`node scripts/airport/build-egll.mjs`) and always verify with `npm run validate:airports`.
5. **No CSS cascade accretion.**
   - Do not add new `!important` overrides or duplicate selectors across `src/view/styles/*.css`.

## 2. Aviation & Airport CEO Realism Rules

1. **No magic teleports or fictitious chart capabilities.**
   - Never add teleporting aircraft or invent instrument capabilities contradicted by Heathrow charts.
2. **Preserve airframe & resource conservation.**
   - Arrivals must land, vacate, taxi, park, turn around, and recycle into departures without disappearing or spawning out of thin air.
   - Airport CEO subsystems (GSE vehicles, passengers, fuel, baggage, cash) must conserve resources and respect physical surface constraints.
3. **Respect real physics & NATS ATC separation.**
   - Account for aircraft type/weight/wingspan/ICAO code, surface friction, wind/gusts, UK RECAT-EU wake turbulence, eTBS, VHF frequency contention, and readback/crew delays.

## 3. Mandatory Verification & Guardrails Gate

Before concluding any code or airport data change:
1. Run `npm run guardrails` and ensure **0 hard failures**.
2. Run `npm run typecheck`, `npm run validate:airports`, and `npm test`.
3. For any non-trivial simulation, physics, airport chart, or Airport CEO change, invoke the **Guardrails Reviewer** (`.agents/skills/realism-guardrails/SKILL.md` / `.agents/agents/guardrails.md`).

## 4. Operating Modes: Plan & Build

This workspace operates in two explicit modes (full runbook: `.agents/skills/plan-build-modes/SKILL.md`):

1. **`PLAN` Mode (strictly read-only)**
   - Triggered when the user asks for `plan mode`, `plan:`, "plan first", or starts a non-trivial multi-file simulation, physics, airport-data, canvas, or UI redesign without explicitly asking to build immediately.
   - Make **zero** edits to source code, tests, configs, assets, or airport data.
   - Invoke the dedicated **MECE Planner** (`.agents/agents/mece-planner.md`, read-only) to decompose the task across Axes A–F (Mutually Exclusive, Collectively Exhaustive), audit all 7 edge-case buckets, verify every `file:line` target, and output a build-ready plan artifact (`RequestFeedback: true`) using `.agents/skills/plan-build-modes/references/mece-plan-template.md`.
   - Wait for explicit user approval before switching to `BUILD` mode.
2. **`BUILD` Mode (scoped execution + verification)**
   - Triggered when the user says `build mode`, `build:`, `proceed`, approves a plan, or requests a small, unambiguous single-file fix.
   - Execute only the approved plan's ordered atomic steps; pause and switch back to `PLAN` mode if a blocker, broken invariant, or scope expansion appears.
   - Complete the mandatory verification gate in Section 3 (plus `npm run build && npm run verify:build` when assets/bundle/build config change, and `realism-guardrails` when simulation/geometry/canvas change).

## 5. Repo Map (Low-Token Navigation)

- Before grepping blindly or reading large files, check `docs/REPO_MAP.md` (master index + hotspot/file manifest) or the detailed shards under `docs/repo-map/*.md`, then read only the target `:start-end` line range.
- Update and query on demand (zero-dependency syntax-only TypeScript AST scan, < 1s):
  - `npm run map` — rebuild `docs/REPO_MAP.md` and `docs/repo-map/*.md`
  - `npm run map -- --check` — verify map matches current source
  - `npm run map -- --file <path>` — live breakdown of one file
  - `npm run map -- --find <query>` — search symbols, blocks, CSS & tests
