---
description: Always-on engineering, architecture, and aviation-realism guardrails for TWR CTRL (ALDER).
---

# TWR CTRL — Workspace Rules & Realism Guardrails

This repository is a Vite + React + TypeScript ATC and Airport CEO–class airport operations simulator set at the fictional **Alder Island International Airport (`ADLER`)**. Every change must move realism and architecture forward—never backward.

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
   - Keep `src/model/airports/adler/pack/` and shared airport layout types declarative; never invent geometry, and always verify with `npm run validate:airports`.
5. **No CSS cascade accretion.**
   - Do not add new `!important` overrides or duplicate selectors across `src/view/styles/*.css`.
6. **Info pages stay isolated.**
   - `src/pages/{architecture,features,how-to-play,privacy,shared}/` must never import Rapier2D, `src/model/engines/`, or `src/view/canvas/`.

## 2. Aviation & Airport CEO Realism Rules

1. **No magic teleports or fictitious chart capabilities.**
   - Never add teleporting aircraft or invent instrument capabilities contradicted by the airport layout and procedures.
2. **Preserve airframe & resource conservation.**
   - Arrivals must land, vacate, taxi, park, turn around, and recycle into departures without disappearing or spawning out of thin air.
   - Airport CEO subsystems (GSE vehicles, passengers, fuel, baggage, cash) must conserve resources and respect physical surface constraints.
3. **Respect real physics & NATS ATC separation.**
   - Account for aircraft type/weight/wingspan/ICAO code, surface friction, wind/gusts, UK RECAT-EU wake turbulence, eTBS, VHF frequency contention, and readback/crew delays.

## 3. Mandatory Verification & Guardrails Gate

Before concluding any code or airport data change:
1. Run `npm run gate` (compact runner for `guardrails`, `typecheck`, `validate:airports`, `map:check`, and `test`) and ensure **0 hard failures**. Use `npm run gate -- --quick` during iteration, full `npm run gate` before finishing.
2. For any non-trivial simulation, physics, airport chart, or Airport CEO change, invoke the **Guardrails Reviewer** (`.agents/skills/realism-guardrails/SKILL.md` / `.agents/agents/guardrails.md`).
3. **Do not run browser QA without explicit user approval.** Never launch a browser subagent or start a preview server for visual QA until the user explicitly asks or approves.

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

## 5. Repo Map & Token-Saving Harness Scripts

Prefer these zero-dependency scripts over blind repo greps, full-file reads on large files, ad-hoc `console.log` debugging, or verbose `npm test` output:

| When you need to... | Run | Notes |
| :--- | :--- | :--- |
| Orient on a task or locate owning files/shards | Read `docs/REPO_MAP.md`, or `npm run map -- --route <query>` / `--find <query>` / `--file <path>` | Check shards in `docs/repo-map/*.md` before reading source. Run `npm run map` after adding/renaming files or symbols; `npm run map:check` verifies freshness; `--help` prints usage without rewriting files. |
| Read one function, method, type, range, or CSS rule | `npm run peek -- <file>:<symbol\|L1-L2\|selector>` | Use on large files (`surface-engine.ts`, `landside.ts`, `Game.tsx`, `alder-v3.css`) instead of reading 500+ lines. Add `--list` to list symbols, `--max N` or `--all` to expand. |
| Check who breaks before editing a file or export | `npm run impact -- <file\|symbol\|file:symbol>` | Always run before changing shared hotspots (`src/model/types.ts`, `src/controller/core.ts`, `src/model/brain/*`). Use `--depth N` or `--json`. |
| Search stylesheets or verify no CSS cascade accretion | `npm run css -- <query>` | Use before editing `src/view/styles/*.css`. Add `--dupes`, `--important`, `--tokens`, or `--file <name>`. |
| Run only tests affected by your edit during iteration | `npm run test:slice -- --changed \| <file>` | Runs dot-reporter Vitest on impacted suites; stops at barrel files by default (`--barrel` expands, `--all` lifts 25-suite cap, `--dry` previews). |
| Brief a reviewer/subagent or self-check your patch | `npm run diff:brief` | Maps `git diff` hunks and untracked files to AST symbols, fan-in, tests, skills, `!important`, thick `border-left`, uppercase CSS, `console.log`, heavy info-page imports, and `AGENTS.md` rules (`--staged`, `--base <ref>`, `--json`). |
| Run the verification gate with minimal stdout | `npm run gate` | 1 line per pass (`--quick` swaps full `test` for `test:slice --changed`; `--full` adds `audit:static` and `bundle`; `--fail-fast`, `--skip-tests`, `--skip-map`). |
| Inspect `dist/` gzip budget and chunk leaks | `npm run bundle` | Reports raw/gzip bytes vs 2.5 MB budget, exact headroom, per-folder groups, heaviest files, and info-page heavy-chunk leaks (`--top N`, `--budget`, `--warn-pct`, `--strict`, `--json`). |
| Debug deadlocks, stuck states, GSE transitions, or `NaN` | `npm run trace -- --seed=<s> --airport=ADLER --to=<sec>` | Deterministic headless 60 Hz run sampled at 4 Hz. Narrow with `--from`, `--filter`, `--stuck`, `--gse`, `--max`, `--json`. Do not add `console.log` to `src/model/`. |
| Lint, render, or WebP-sync `docs/artifacts/visuals/html/*.html` diagrams | `npm run diagrams -- --check` (or `npm run diagrams`) | Checks for visible headings and code names (incl. `<script>` literals), renders only stale PNGs at exact `viewBox` size, and syncs mapped `public/diagrams/*.webp`. Use `--force` or `<slug...>`. |
| Run fast production-reliability checks before launch/release | `npm run audit:static` | Checks unguarded `localStorage`/`sessionStorage`, missing `useEffect` cleanup, `VITE_` secret leaks, SW nav strategy, hot `console.log`, and `api/` Redis patterns (`--strict`, `--json`). |
| Find an AST symbol across `src/` when file is unknown | `npm run find -- <query>` | Skips comments and string literals (`--kind`, `--exported`, `--tests`, `--max N`, `--json`). |
| Find unreferenced `src/` exports before refactoring | `npm run unused` | Flags exported symbols with zero local imports across `src/`, `tests/`, and `scripts/` (`--file`, `--no-types`, `--max N`, `--json`). |
| Bundle context for 1–3 target files or a task query | `npm run context -- <file\|query...>` | Expands route queries via `TASK_ROUTES` and prints exports, callers, tests, matching `.agents/skills/`, and `AGENTS.md` rules (`--json`). |
| Get a 5-line cold-start repo health snapshot | `npm run health` | Reports file/test/LOC counts, guardrails, CSS debt, diagram freshness, `dist/` gzip headroom, and unambiguous hotspots (`--json`). |
| Inspect airport runways, stands, holds, or one node | `npm run airport -- [ADLER] [--runways\|--stands\|--holds\|--node <id>]` | Queries registered airports without reading 900-line map files or JSON blobs (`--json`). |

Default workflow: `health` / `REPO_MAP` / `find` → `context` / `impact` → `peek` → edit → `test:slice --changed` + `css --dupes` (if CSS) → `diff:brief` → `npm run gate`.
