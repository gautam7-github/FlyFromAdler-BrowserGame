# TWR CTRL Heathrow — Ground Operations Handoff Status (`G01`–`G110`)

**Target checkout:** `TWR-CTRL-Cold-Start-Playtest` (`twr-ctrl@0.5.0`, **EGLL-only**; 4 runway ends, 787 graph nodes, 1,439 directed edges, no `.git` repo in folder).  
**Companion baseline:** [HANDOFF_BASELINE_STATUS.md](./HANDOFF_BASELINE_STATUS.md).  
**Status legend:** `Pass` = existing code/test verified · `Fixed` = changed & verified in this session · `Partial` = subset exists, spec gap remains · `Conflict` = intentional owner decision conflicts with spec · `Open` = not yet built · `Not Run` = requires browser/device/long-run validation not executed here.

## Summary of P0 Fixes Applied in This Wave
1. **Airside crossing & runway occupation guard (`G14`, `G22`, `G45`)** — [airside.ts](../../src/model/surface/airside.ts)
   - `opsRunwayBlocked()` now treats any `RESPONDING` `ARFF`/`OPS` vehicle physically on a runway strip (`physical(r, v)`) as blocking that runway.
   - `clearToCross()` now blocks crossing if **any** non-`HANDED_OFF` ground aircraft (`a.z === 0 && physical(x, a)`) occupies the strip regardless of its `runway`/`crossRunway` field, and checks active `LINE_UP`/`TAKEOFF`/`CROSS_RWY` authorities.
2. **GSE deterministic tie-break & stale-stand recall (`G24`, `G25`, `G37`)** — [gse-engine.ts](../../src/model/engines/gse-engine.ts)
   - `findNearestParkedVehicle()` breaks exact distance/exit ties deterministically by `v.id < best.id`.
   - Active GSE vehicles immediately recall if the flight's assigned stand changes to a different non-empty stand mid-dispatch/staging (prevents cross-apron ghost servicing).
3. **Pure read-only surface blocker diagnostics (`G20`, `G71`, `G72`)** — [blocker-diagnostics.ts](../../src/model/surface/blocker-diagnostics.ts)
   - New side-effect-free `diagnoseSurfaceBlocker(state, aircraftId, surface)` reports `{ reason, blockerId, edgeId, nodeId, limitNodeId, sinceTime, summary, resolution }` across `RECOVERY_TOW`, `LVP_HOLD`, `GSE_SERVICING`, `PENDING_AUTHORITY`, `MECHANICAL`, `CROSSING_BLOCK`, `HOLD_SHORT`, `LEAD_GAP`, `BLAST_WAIT`, `TURN_WAIT`, `STOPPED_NO_AUTHORITY`, `NONE`.
   - Kept out of `src/model/index.ts` (remains 21 lines per `AGENTS.md`).
4. **Regression tests added** — [ground-ops-p0.test.ts](../../tests/realism/ground-ops-p0.test.ts) covering `C02`/`C03`, `G14`/`G22`/`G45`, `G20`/`G71`/`G72`, `G23`/`G24`/`G37`, `G58`/`G73`.

## Per-Ticket Matrix (`G01`–`G110`)

### Workstream 1 — Ground roles, jurisdiction & handoffs (`G01`–`G10`)
| ID | Status | Code path / Notes |
|---|---|---|
| G01 | Open | No versioned `GND_N`/`GND_S`/`RAMP`/`OPS` sector edge overlay yet. |
| G02 | Partial | `Aircraft.frequency` (`TWR`/`GND`/`DEP`) exists in [types.ts](../../src/model/types.ts), not decoupled across desk selector. |
| G03 | Fixed | `VACATING` finish in [surface-engine.ts](../../src/model/engines/surface-engine.ts) now verifies physical tail clear (`clearDist >= a.length + 10`) before setting `groundContactDue = true` and allowing Tower→Ground handoff. |
| G04 | Fixed | Ground arrivals taxiing to departure `HOLD_SHORT` keep `frequency = 'GND'` and set `towerContactDue = true`; `actions()` exposes only `['handoff']` until Ground explicitly hands the same aircraft back to Tower ([session-engine.ts](../../src/model/engines/session-engine.ts), [ground-loop.test.ts](../../tests/realism/ground-loop.test.ts)). |
| G05–G10 | Open | Requested→accepted→effective transfer protocol, crossing grant revision, `GND_N`/`GND_S` split, AI desk parity, and intervention queue not yet implemented. |

### Workstream 2 — Network, permissions & reservations (`G11`–`G20`)
| ID | Status | Code path / Notes |
|---|---|---|
| G11 | Partial | Aircraft graph (`egll.json`) and `EGLL_SERVICE_ROADS` are separate networks; unified edge-class permission query not yet built. |
| G12 | Partial | Aircraft `maxSpan` enforced in [rails.ts](../../src/model/surface/rails.ts); vehicle footprint/load profile query on shared edges open. |
| G13 | Pass | Stop lines / `HOLD_SHORT` / `RWY_CROSSING` validated via `npm run validate:airports` (787 nodes, 1,439 edges). |
| G14 | Fixed | [airside.ts](../../src/model/surface/airside.ts) `opsRunwayBlocked()` & `clearToCross()` now block on any physical ground aircraft, `LINE_UP`/`TAKEOFF`/`CROSS_RWY` authority, or `RESPONDING` ARFF on strip. Common cross-engine reservation ledger still Partial. |
| G15–G19 | Open | Separate plan-reservation vs physical-occupation expiry ledger, no-stopping exit-block check, bounded lookahead blocks, and depot stand-off pockets remain open. |
| G20 | Fixed (model) / Open (UI) | [blocker-diagnostics.ts](../../src/model/surface/blocker-diagnostics.ts) exposes pure read-only blocker/node/limit diagnostics; UI wiring in `FlightDesk.tsx` & clearance revision counter remain open. |

### Workstream 3 — Fleet state, dispatch & resource contention (`G21`–`G30`)
| ID | Status | Code path / Notes |
|---|---|---|
| G21 | Partial | `GseVehicle` has stable `id`, `kind` (`BAGGAGE`/`FUEL`), `hangarId`, `state`, pose; `OPS`/`ARFF` live in `airside.ts`. Unified zone profile open. |
| G22 | Fixed (guard) / Open (unification) | Shared runway protection holes patched in [airside.ts](../../src/model/surface/airside.ts); migrating `BAGGAGE`/`FUEL` + `OPS`/`ARFF` to one authority interface remains open. |
| G23 | Fixed | [init-traffic.json](../../src/model/data/init-traffic.json) flipped to `enabled: false`. Default public shift (`traffic: 1`, no `emptyStart`) starts with `0` aircraft, `48` GSE units (`36` bag/fuel + `12` tugs) all `PARKED_IN_HANGAR`, and `0` airside units at tick `0`, then first arrival enters airborne ([init-traffic.test.ts](../../tests/engines/init-traffic.test.ts)). |
| G24 | Fixed | Pre-stage/active-turn trigger only runs for real incoming/parked aircraft; stale stand mismatch now recalls vehicle in [gse-engine.ts](../../src/model/engines/gse-engine.ts). |
| G25 | Fixed (tie-break) / Partial | `findNearestParkedVehicle()` now breaks ties deterministically by `v.id`. Capability/workload queue reason still open. |
| G26–G30 | Open | Idempotent multi-unit job transactions, starvation-capped aging, rebalancing jobs, and configurable remote/bridge turnaround profiles open. |

### Workstream 4 — Core vehicle behaviors & stand interactions (`G31`–`G40`)
| ID | Status | Code path / Notes |
|---|---|---|
| G31 | Fixed | Live compatible `TUG` units (`NARROW`/`WIDE`/`SUPER`) dispatch from hangars along `EGLL_SERVICE_ROADS` on `pushback`, hold push until physical arrival, lock pose during `TUG_CONNECTED`/`TOWING`, disconnect, and drive back to hangar ([gse-engine.ts](../../src/model/engines/gse-engine.ts), [ground-loop.test.ts](../../tests/realism/ground-loop.test.ts)). |
| G32–G36 | Open | Full tow-group envelope reservation, aborted pushback recovery, bag manifest trip conservation, separate belt-loader interface, and hydrant-vs-tanker stand capability open. |
| G37 | Fixed (guard) / Partial | Stand reassignment recalls staged GSE and `standServiceReady()` blocks pushback during `DEBOARDING_BAGS`/`LOADING_BAGS`/`FUELING`; hose-disconnect state machine open. |
| G38–G40 | Partial / Open | Remote bay `remoteOps` flag exists; explicit directional bus+stairs dependency, paired follow-me road vehicle, and tug conflict card remain open. |

### Workstream 5 — Additional services, maintenance & incidents (`G41`–`G50`)
| ID | Status | Code path / Notes |
|---|---|---|
| G41–G44 | Open | Wave 2 fleet (`catering`, `potable`, `lavatory`, `cargo/maindeck loaders`, `sweeper`, `bird-scare`) exist only as static SVGs in `src/view/assets/svgs/vehicles/`, not live actors. |
| G45 | Fixed (guard) / Partial | `ARFF` `RESPONDING` on strip now blocks `opsRunwayBlocked()` in [airside.ts](../../src/model/surface/airside.ts); per-unit route reservation ledger open. |
| G46–G50 | Open | Disabled GSE physical tow recovery, Wave 3 (`de-icing`, `snow plow` convoy, `friction tester`, `charger` queues) open. |

### Workstream 6 — Aircraft taxi & braking physics (`G51`–`G60`)
| ID | Status | Code path / Notes |
|---|---|---|
| G51 | Pass | Internal model uses SI (`m`, `m/s`, `s`, `rad`) with conversions at UI/telemetry boundaries (`types.ts`). |
| G52–G55 | Partial | Look-ahead curve braking (`surface-engine.ts:743`), reaction/mechanical delays, and dry/wet braking (`taxiDynamics`, `exit-availability.ts`) exist; independent hard fail-safe clamp log (`G54`) open. |
| G56 | Partial | Exit/tail-clear logic uses `a.length` for arrivals/LVP; unified swept-body rear clearance across all crossing edge pairs needs dedicated observer (`G96`). |
| G57 | Pass | Distinct wake/airframe dynamics (`L`, `M`, `H`, `J`). |
| G58 | Fixed | Smooth nosewheel-steering turn animation at `26°/s` (`H`/`J`) and `34°/s` (`M`/`L`) during `turnUntil` without snapping headings ([surface-engine.ts](../../src/model/engines/surface-engine.ts)); tested in [ground-ops-p0.test.ts](../../tests/realism/ground-ops-p0.test.ts). |
| G59 | Partial | `weather.lvp` caps taxi policy separately from `weather.surface` braking (`surface-engine.ts:735,856`). Full contaminated turn cap audit open. |
| G60 | Pass | Collinear `followGap(a, b)` (`11/18/24 m` tail buffer) separates from perpendicular wingspan `separation(a, b)` ([surface-engine.ts](../../src/model/engines/surface-engine.ts)). |

### Workstream 7 — Vehicle dynamics, swept contacts & visual parity (`G61`–`G70`)
| ID | Status | Code path / Notes |
|---|---|---|
| G61–G63 | Partial | Road-locked arc-length GSE (`gse-engine.ts`), UK keep-left lane offset, curvature speed cap, and 2-dolly anti-jackknife hitch kinematics exist; Rapier2D parity tested in `tests/engines/rapier-physics.test.ts`. Full rear-swept crossing occupancy for dollies open. |
| G64–G70 | Partial / Open | Hangar/road containment tested in `tests/realism/physical-realism-guardrails.test.ts`. Formalized contact recovery log (`G65`), reverse-gear pockets (`G67`), and culling parity test (`G70`) open. |

### Workstream 8 — Traffic conflicts, closures & recovery (`G71`–`G80`)
| ID | Status | Code path / Notes |
|---|---|---|
| G71–G72 | Fixed (helper) / Partial | [blocker-diagnostics.ts](../../src/model/surface/blocker-diagnostics.ts) provides read-only wait-for reason, blocker ID, edge/node, and resolution. Multi-actor cycle detection & UI card open. |
| G73 | Fixed | Deadlock auto-recovery tug checks compatible free tug (`NARROW`/`WIDE`/`SUPER`) AND clear reverse space behind the full tow group before reversing physically along its edge ([surface-engine.ts](../../src/model/engines/surface-engine.ts), [ground-ops-p0.test.ts](../../tests/realism/ground-ops-p0.test.ts)). |
| G74–G78 | Partial / Open | LVP CAT II/III holds are modeled independently of canvas lighting; `blastBehind` jet-blast hold exists (`surface-engine.ts:844`). Closure mid-crossing invalidation (`G74`) and debounced episode tracker (`G76`) open. |
| G79 | **Open** | Tracked separately: (1) `VIR1560`/`THY2896` `G0696`/`G0701` turn-junction deadlock fixed (`30m` `TWR00000`: `stops: 0`); (2) **`BAW2950`/`T5A-6` taxi stall Open**; (3) **`BAW2950` `t=1039s/1041s` separation event Open**; (4) `60m` `stress.ts` >90s perf Open. |
| G80 | Open | Temporary works / reopening sandbox tool not yet implemented. |

### Workstream 9 — Ground controller workspace, radio & immersion (`G81`–`G90`)
| ID | Status | Code path / Notes |
|---|---|---|
| G81–G90 | Open / Not Run | Desk selector, route-preview vs authority shape/text parity, Ops/Ramp radio lane split, and Ground training prompts remain open; no new browser/touch pass run in this wave. |

### Workstream 10 — Save, rewind, scaling & telemetry (`G91`–`G100`)
| ID | Status | Code path / Notes |
|---|---|---|
| G91–G92 | Partial | Autosave/save-restore covers `SimState` (`tests/engines/save-restore.test.ts`); new role/grant-revision fields and mid-crossing reload test pending. |
| G93–G100 | Open / Not Run | Independent rear-envelope replay observer (`G96`), p50/p95 10/20/40-entity profiling (`G97`), `stress.ts --duration=60` slowdown diagnosis, and dev replay panel (`G100`) open. |

### Workstream 11 — End-to-end fixtures & release sign-off (`G101`–`G110`)
| ID | Status | Code path / Notes |
|---|---|---|
| G101 | Fixed | Default cold start verified with `traffic: 1` (no `emptyStart`, no `traffic: 0`) plus separate `traffic: 0` and warm-fixture checks in [init-traffic.test.ts](../../tests/engines/init-traffic.test.ts). |
| G102–G109 | Not Run | Full dry/remote/joint-crossing/fog-wet paired fixtures, desktop/mobile playtests, and dusk/LVP SVG check were not re-run in this wave. Existing visual defects remain open: `SOUTH_HEAD_ROAD`/`REMOTE_BAYS_ROAD` overlap on `T3S`/`BAY592`, night oval beam artifact near `CENTRAL BUS STN`/`T3`, mid-zoom label crowding. |
| G110 | Partial | `guardrails`, `typecheck`, `validate:airports`, `test`, `build`, `verify:build` pass; `build:standalone` script is absent from `package.json`. |

## Open Risks & Decisions Needed
1. **`G79` open items:** `BAW2950`/`T5A-6` taxi stall, `BAW2950` `t=1039s/1041s` separation event, and `stress.ts --duration=60` slowdown (>90s vs 30m 11s) all remain open.
2. **Bonus GSE turnaround observation:** During a long widebody turnaround (`~3,080 s` at `turnaroundRate: 2`), `gse-engine.ts` re-dispatches `BAGGAGE`/`FUEL` trucks after each finishes because `isActiveTurn` checks `rampStage !== 'READY_FOR_PUSHBACK'` rather than once-per-turn completion flags.
3. **Standalone package (`G110`):** No `build:standalone` script exists in `package.json`.
4. **Known visual overlaps (from prior `final_step_107.png` browser capture):** `SOUTH_HEAD_ROAD`/`REMOTE_BAYS_ROAD` over `T3S`/`BAY592`, night oval beam artifact near `CENTRAL BUS STN`/`T3`, mid-zoom label crowding.
5. **No `.git` history in workspace:** Changes were verified directly via tests/build without git diff/branch hashes.
