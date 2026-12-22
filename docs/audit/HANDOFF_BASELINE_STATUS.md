# TWR CTRL Heathrow — Handoff Baseline & P0 Status

**Target checkout:** `TWR-CTRL-Cold-Start-Playtest` (`twr-ctrl@0.5.0`, **EGLL-only**; 4 runway ends, 787 graph nodes, 1,439 directed edges).  
**Note:** No `.git` directory is present in this workspace, so edits were applied directly without creating a branch.

## Verified Commands (Post-Fix)
| Command | Result |
|---|---|
| `npm run guardrails` | Pass (`0` errors, `0` warnings) |
| `npm run typecheck` | Pass (`0` errors) |
| `npm run validate:airports` | Pass (`EGLL: 4 runway ends, 787 graph nodes, 1439 directed edges validated.`) |
| `npm test` | Pass (`40/40` files, `329/329` tests) |
| `npm run build` | Pass (14 deployable files, `svg-assets` 332.86 kB raw / 43.15 kB gzip) |
| `npm run verify:build` | Pass (`1,680,971` bytes total gzip, offline precache verified) |
| `npm run build:standalone` | **Open** — script does not exist in `package.json` |

## Key P0 / E09 Status
| ID | Status | Files | Evidence / Remaining Risk |
|---|---|---|---|
| **A01** | **Pass** | `package.json`, `src/model/data/egll.json` | EGLL-only confirmed; no EGKK/KSFO packs. No `.git` repo in folder. |
| **A02** | **Open** | `package.json` | All existing scripts pass; `build:standalone` is absent. |
| **A03** | **Fixed** | `package.json` | Pinned `@dimforge/rapier2d-compat` from `^0.21.0` to exact `0.21.0`. Missing-WASM browser check still unrun. |
| **B01–B03** | **Fixed** | `src/model/data/init-traffic.json`, `tests/engines/init-traffic.test.ts` | Default public shifts now start cold (`enabled: false`: `0` aircraft, `0` active apron/GSE jobs, `0` airside units at tick `0`; first enabled arrival enters airborne). Warm traffic remains test-fixture-only (`createPreStagedTestSimulation`). |
| **C02–C03** | **Fixed** | `src/model/engines/session-engine.ts` | `step()` now halts an accelerated batch on the exact tick a new `slowUntil` alert/slowdown fires and discards `ctx.accumulator` backlog. Verified via `TWR00000` timing probe (`300` calls → `t=297.8s` with slowdowns). Dedicated unit test still open. |
| **E09 / G79** | **Open (VIR1560/THY2896 fixed separately)** | `src/model/engines/surface-engine.ts` | Three separate issues tracked individually: (1) `VIR1560`/`THY2896` `G0696`/`G0701` turn-junction deadlock fixed (`30m` `TWR00000`: `authorizedStopSignals: 0`, `32 mov/hr`); (2) **`BAW2950`/`T5A-6` taxi stall remains Open**; (3) **`BAW2950` `t=1039s/1041s` separation event remains Open**. Recovery tow now verifies compatible tug class (`NARROW`/`WIDE`/`SUPER`) and full rear tow-group clearance before reversing. `60m` `stress.ts` >90s perf also Open. |
| **D–O (remaining)** | **Open / Not Run** | — | Not yet individually audited or browser/device-tested in this session. Live preview server previously confirmed 0 console errors on SVG stands and Night/Dusk rendering; `SOUTH_HEAD_ROAD`/`REMOTE_BAYS_ROAD` alignment over `T3S`/`BAY592`, night stacked-oval beam artifact near `CENTRAL BUS STN`/`T3`, and mid-zoom label crowding remain open. |

## Reproducible Notes
- Original `E09` baseline (`TWR00000`, 60 min calm, `--interactive-state --rapier`): `movements: 28` (`25` arr, `3` dep), `grade: C`, `safety: 90`, `serious: 1` (`Loss of separation · BAW2950` at `t=1041s`), `authorizedStopSignals: 10` (`VIR1560`/`THY2896` at `t=1588s`, `QTR702`/`QFA2897`/`BAW700` on `G0768`, `BAW347`/`BAW1439` on `G0106`).
- Post-fix `15m` run (`TWR00000`, calm, no Rapier): `movements: 7` (`6` arr, `1` dep), `grade: B`, `safety: 100`, `serious: 0`, `authorizedStopSignals: 0`, `elapsedSeconds: 4.8`.
- **Warm traffic policy resolved:** `init-traffic.json` is now `enabled: false` (cold public default); warm starts remain available strictly through `createPreStagedTestSimulation` test fixtures.
