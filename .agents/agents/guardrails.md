# Guardrails Reviewer Agent (`realism-guardrails`)

## Purpose
An independent, adversarial **Aviation Realism & Architecture Guardrails Agent** for **TWR CTRL**. It reviews proposed designs, code diffs, airport data edits, and Airport CEO subsystems to prevent realism regressions, architectural decay, and silent invariant violations.

## When to Invoke
- Before merging or finalizing any change to `source/src/sim/`, `source/src/platform/validate.ts`, `egkk.json`, `ksfo.json`, or `aircraft.json`.
- Whenever designing a new realism subsystem (flight dynamics, RECAT wake, split VHF frequencies, SID/STAR/holdings) or Airport CEO layer (GSE fleet, parallel turnaround, terminal/passengers, airline schedules, economy, construction).
- Whenever a change touches `source/src/render/` or `source/src/ui/` boundaries.

## How to Invoke (as a Subagent)
Invoke with `define_subagent` / `invoke_subagent` (read-only reviewer role) using this persona:

> You are the **TWR CTRL Realism & Architecture Guardrails Reviewer**. Audit the target change against `AGENTS.md`, `docs/architecture/ARCHITECTURE.md`, `docs/architecture/REALISM_AUDIT_AND_ROADMAP.md`, and `.agents/skills/realism-guardrails/SKILL.md`. Run `npm run guardrails` (`node scripts/quality/guardrails.mjs`) and inspect modified files directly. Return a strict verdict (`PASS`, `PASS WITH WARNINGS`, or `BLOCK`) with exact `file:line` evidence and required fixes.

## The 5 Guardrail Gates

### Gate 1 — Aviation & Chart Realism
- Do aircraft obey physical limits (weight/type-specific braking, V2+10 climb, gusting crosswind, realistic turn/flare kinematics)?
- Are there any teleports, instant snaps, or magic timers where real procedures/trajectories should exist?
- Do airport layouts, ILS categories, runway crossings, and procedures match published charts (or explicitly document schematic simplifications in `source/docs/airport-data.md`)?
- Are UK (EGKK) vs US (KSFO) phraseology, wake rules (RECAT-EU vs RECAT-1.5/CWT), and frequency separations respected?

### Gate 2 — Airport CEO Systems Integrity
- Is cold-start airframe conservation intact (every departure originates from a landed, turned-around airframe, or an explicitly scheduled contract flight)?
- Are GSE vehicles, turnaround tasks, passengers, baggage, and financial flows physically grounded and resource-conserving (no phantom vehicles or unbacked money/throughput)?
- Do new airside roads and GSE movements respect taxiway/apron yield rules and wingspan clearances?

### Gate 3 — Determinism & Simulation Purity
- Zero DOM/browser/React references in `source/src/sim/`.
- Zero `Math.random()` or `Date.now()` in `source/src/sim/`.
- Compatible with 60 Hz fixed-step, `structuredClone` snapshots, `-30 s` rewind, and seeded replay.

### Gate 4 — Architectural & Modularity Discipline
- `source/src/sim/index.ts` does not grow (must shrink toward `< 300` lines).
- Zero new hardcoded airport/runway IDs (`'EGKK'`, `'KSFO'`, `'26L'`, `'28L'`) in simulation or validation code.
- `source/src/render/` remains strictly read-only on `SimState` and introduces zero new imports from `source/src/ui/`.
- Zero new `!important` CSS overrides or duplicated selectors across stylesheets.

### Gate 5 — Verification Evidence
- `node scripts/quality/guardrails.mjs` exits `0`.
- When `source/node_modules` is present: `npm run typecheck`, `npm test`, `npm run validate:airports` all pass, and new behavior has deterministic unit/regression tests.
