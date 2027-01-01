# Fly from ADLER Repo Map (Master Index)

Auto-generated on demand by `npm run map` (`scripts/quality/build-repo-map.mjs`). Do not edit manually.
Workflow: read this index once -> pick row in Task Router -> run `npm run map -- --file <path>` or read shard -> open only target `:start-end` lines.

## Start Here (Architecture & Gotchas)
- Runtime flow: `src/main.tsx` -> `src/view/components/Game.tsx` -> `createSimulation()` (`src/model/index.ts`) -> `createAirportBrain()` (`src/model/brain/index.ts`) -> 5 live Tier-2 engines (`Airspace`, `Gate`, `Surface`, `Environment`, `ControlAndSafety`) + `flight-deck-flow`, `IGOM`, `winter-deicing`, `TCAS II v7.1`, `arrival-queue`, `meceRegistry` (13 descriptors / 53 slots), & 6 Saga Orchestrators -> read-only render in `src/view/canvas/Scope.tsx`.
- Default airport gotcha: `DEFAULT_AIRPORT_ID = 'ADLER'` in `src/model/airports/registry.ts` (`ADLER` is built from its JSON template pack in `src/model/airports/adler/pack/` with canonical `airfield/`, `operations/`, `landside/`, `visuals/` subfolders, compat shims in `adler/compat/`, static visuals in `adler/visuals/`) and is the sole airport registered at startup; `npm run validate:airports` validates built-ins and `-- --pack <dir>` validates external packs).
- Scaffolding vs live: `src/model/engines/01-*`..`13-*` declare 13 MECE domain descriptors / 53 rate slots (without `tick` callbacks yet), while real gameplay runs in the live engines + directly wired helpers (`flight-deck-flow-sub`, `turnaround-igom-sub`, `vdgs-marshalling-sub`, `winter-deicing-sub`).
- Airport data: template packs live in `src/model/airports/adler/pack/` (canonical manifest `airport.json` + required `airfield/runways.json` + `airfield/graph.json`; optional `airfield/airside.json`, `operations/{procedures,traffic,routes}.json`, `landside/landside.json`, `visuals/visuals.json`; layout contract in `src/model/airports/template/layout.ts`, loader in `src/model/airports/template/`, shared helpers in `src/model/airports/shared/`); authoring steps are in `docs/AIRPORT_EDITING.md` + `docs/airport-editing/` shards; verify with `npm run validate:airports`.
- Hard guardrails: `src/model/` is DOM-free and deterministic (no `Math.random`/`Date.now`); `src/view/canvas/` is read-only on `SimState`; keep `src/model/index.ts` thin.
- Token trap: `src/view/styles/alder-v3.css` is `7365L` — check `docs/repo-map/styles.md` instead of reading the whole sheet.
- Each HTML entry lives in its own folder at `src/pages/<page>/index.html` (Vite `root: src`, flattened to `dist/` root by `vite.config.ts`) and bundles `src/main.tsx` or co-located `src/pages/<page>/index.tsx`; info pages read `src/controller/siteInfo.ts` and never import Rapier2D or the game canvas. Design system catalog lives in `docs/DESIGN_SYSTEM.md` + `docs/design-system/` shards + `src/view/styles/design-system.css`.
- Gate before done: `npm run gate` (runs `guardrails`, `typecheck`, `validate:airports`, `map:check`, and `test`; add `-- --full` for `audit:static` + `bundle`).

## Task-to-File Router
| Task | Start here | Tests |
| :--- | :--- | :--- |
| Boot / sim kernel / orchestration | `src/main.tsx`, `src/model/index.ts`, `src/model/brain/index.ts` | `tests/engines/engines.test.ts` |
| MECE registry & saga orchestrators | `src/model/engines/mece-domains.ts`, `src/model/brain/engine-registry.ts`, `src/model/brain/orchestrator-registry.ts`, `src/model/engines/orchestrators/index.ts` | `tests/engines/mece-architecture.test.ts` |
| Commands / veto / shift loop | `src/model/engines/session-engine.ts`, `src/controller/core.ts` | `tests/legacy/sim.test.ts` |
| Taxi / rails / holds / fillets | `src/model/engines/surface-engine.ts`, `src/model/surface/rails.ts`, `src/model/surface/taxi-turn-fillet.ts`, `src/model/surface/blocker-diagnostics.ts` | `tests/legacy/cold-surface-control.test.ts`, `tests/realism/taxi-turn-fillet.test.ts` |
| Pushback / tug / GSE / people pools | `src/model/engines/gse-engine.ts`, `src/model/surface/gse-roles.ts`, `src/model/surface/gse-physics.ts`, `src/model/surface/people-flow.ts`, `src/model/surface/vehicle-kinematics.ts` | `tests/engines/gse-engine.test.ts`, `tests/realism/people-and-ground-ops.test.ts`, `tests/realism/ground-loop.test.ts` |
| Arrivals / queue / go-around | `src/model/engines/arrivals-engine.ts`, `src/model/ops/arrival-queue.ts`, `src/model/flight/arrival.ts` | `tests/legacy/cold-arrivals.test.ts`, `tests/realism/arrival-queue.test.ts` |
| Departures / flight deck / de-icing | `src/model/engines/departures-engine.ts`, `src/model/engines/airspace/index.ts`, `src/model/engines/01-airspace/flight-deck-flow-sub.ts`, `src/model/engines/08-airfield-integrity/winter-deicing-sub.ts` | `tests/ops/airborne-vectors.test.ts` |
| Stands / gates / jetbridges / IGOM | `src/model/engines/gate/index.ts`, `src/model/engines/gate/jetbridge-sub-engine.ts`, `src/model/engines/03-gate-turnaround/turnaround-igom-sub.ts`, `src/model/engines/03-gate-turnaround/vdgs-marshalling-sub.ts` | `tests/engines/gate-engine.test.ts` |
| Landside roads / shuttles / parking | `src/model/engines/landside-engine.ts`, `src/view/canvas/landside.ts`, `src/model/airports/adler/compat/landside.ts`, `src/model/airports/layout-types.ts` | `tests/engines/landside-engine.test.ts` |
| Weather / wind / night shift | `src/model/engines/weather-engine.ts`, `src/model/flight/weather-instrument.ts`, `src/view/canvas/day-night.ts` | `tests/surface/cold-wind.test.ts`, `tests/ui/night-propagation.test.ts` |
| VHF radio / audio / comms | `src/model/engines/comms-engine.ts`, `src/controller/audio/vhf-radio.ts`, `src/controller/audio/audio.ts` | `tests/engines/vhf-radio.test.ts` |
| Safety / wake / incidents / TCAS | `src/model/engines/safety-engine.ts`, `src/model/brain/tcas.ts`, `src/model/flight/safety.ts` | `tests/legacy/ops-safety.test.ts`, `tests/realism/tcas.test.ts`, `tests/realism/physical-realism-guardrails.test.ts` |
| Timetable / schedules / init traffic | `src/model/ops/timetable.ts`, `src/model/ops/init-traffic.ts` | `tests/ops/timetable.test.ts`, `tests/engines/init-traffic.test.ts` |
| Airports (template packs / ADLER custom pack) | `src/model/airports/registry.ts`, `src/model/airports/template/index.ts`, `src/model/airports/adler/pack/pack.ts`, `src/model/airports/layout-types.ts`, `src/controller/airport/template.ts`, `src/controller/airport/validate.ts` | `tests/airports/adler-estuary.test.ts`, `tests/airports/airport-template.test.ts` |
| Rapier physics / plane brain | `src/model/brain/physics-world.ts`, `src/model/brain/plane-brain.ts` | `tests/engines/rapier-physics.test.ts`, `tests/realism/plane-brain.test.ts` |
| Canvas scope / stands / models | `src/view/canvas/Scope.tsx`, `src/view/canvas/map.ts`, `src/view/canvas/stands.ts`, `src/view/canvas/taxiways.ts`, `src/view/canvas/terminals.ts`, `src/view/canvas/aircraft-models.ts`, `src/view/canvas/vehicle-models.ts` | `tests/view/adler-visual-invariants.test.ts` |
| HUD / strips / toolbar / console | `src/view/components/Game.tsx`, `src/view/components/Chrome.tsx`, `src/view/ui/AlderActionConsole.tsx`, `src/view/ui/AlderStripRail.tsx`, `src/view/ui/AlderToolbar.tsx` | `tests/ui/ui-compliance.test.tsx`, `tests/ui/action-console-ux.test.tsx` |
| Info & guide pages (one folder per page) | `src/pages/architecture/index.tsx`, `src/pages/build-airport/index.tsx`, `src/pages/features/index.tsx`, `src/pages/how-to-play/index.tsx`, `src/pages/privacy/index.tsx`, `src/pages/shared/InfoDocLayout.tsx`, `src/controller/siteInfo.ts`, `src/controller/airportGuide.ts`, `src/view/styles/info-pages.css` | `tests/ui/info-pages.test.tsx` |
| Styles / layout / tokens | `src/view/styles/alder-v3.css`, `src/view/styles/workstation.css`, `src/view/styles/airport-profile.css`, `src/view/ui/tokens.ts` | `tests/ui/ui-compliance.test.tsx` |
| Save / URL state / preferences | `src/controller/core.ts`, `src/controller/urlState.ts` | `tests/engines/save-restore.test.ts`, `tests/controller/url-state.test.ts` |
| Quality harness & repo map | `scripts/quality/gate.mjs`, `scripts/quality/guardrails.mjs`, `scripts/quality/build-repo-map.mjs`, `scripts/quality/bundle-check.mjs`, `scripts/quality/lib/rules.mjs` | `tests/quality/harness.test.ts` |

## On-Demand Commands
- Rebuild full map: `npm run map`
- Check if stale: `npm run map:check` (or `npm run map -- --check`)
- Route a task query: `npm run map -- --route tcas`
- Inspect one file live: `npm run map -- --file src/model/engines/surface-engine.ts`
- Search all shards: `npm run map -- --find <term>`
- Add `--json` to `--route`, `--file`, or `--find` for structured output

Totals: 224 TS/TSX (63692L, 2370 mapped entries), 10 CSS, 19 JSON, 27 scripts, 125 tests.

## Detailed Shards
| Shard | Lines | Size | Covers |
| :--- | ---: | ---: | :--- |
| `docs/repo-map/controller.md` | 406 | 28.9 KB | Controller & App Entry (`src/controller/`, `src/main.tsx`, `src/offline.ts`) |
| `docs/repo-map/model-core.md` | 615 | 55.8 KB | Model Core (`src/model/index.ts`, `types.ts`, `airports/`, `brain/`) |
| `docs/repo-map/model-engines.md` | 614 | 45.3 KB | Model Engines (`src/model/engines/`) |
| `docs/repo-map/model-domain.md` | 624 | 54.4 KB | Model Domain (`src/model/flight/`, `ops/`, `surface/`, `data/*.ts`) |
| `docs/repo-map/model-realism.md` | 308 | 22.4 KB | Model Realism Modules (`src/model/realism/`) |
| `docs/repo-map/view-canvas.md` | 380 | 31.5 KB | View Canvas & Assets (`src/view/canvas/`, `src/view/assets/`) |
| `docs/repo-map/view-ui.md` | 668 | 48.1 KB | View Components, UI & Pages (`src/view/components/`, `src/view/ui/`, `src/pages/`) |
| `docs/repo-map/styles.md` | 189 | 10.0 KB | Stylesheets (`src/view/styles/`) |
| `docs/repo-map/data-scripts.md` | 349 | 18.0 KB | JSON Data & Tooling Scripts (`src/**/*.json`, `scripts/`) |
| `docs/repo-map/tests.md` | 1329 | 100.6 KB | Test Suites (`tests/`) |

## Hotspots
- Top fan-in (src+tests): `src/model/types.ts`(118s/25t), `src/model/index.ts`(4s/99t), `src/controller/core.ts`(34s/40t), `src/model/flight/physics.ts`(39s/18t), `src/model/airports/index.ts`(24s/7t), `src/model/airports/shared/aircraft-rules.ts`(29s/0t), `src/model/engines/context.ts`(22s/3t), `src/view/components/Chrome.tsx`(15s/7t), `src/model/surface/rails.ts`(14s/6t), `src/model/surface/ramp.ts`(13s/4t), `src/view/ui/primitives.tsx`(15s/2t), `src/model/airports/types.ts`(16s/0t), `src/view/canvas/day-night.ts`(12s/4t), `src/view/canvas/map.ts`(14s/2t), `src/model/brain/tcas.ts`(12s/3t), `src/model/brain/engine-registry.ts`(14s/0t), `src/model/data/aircraft-names.ts`(13s/1t), `src/model/ops/arrival-queue.ts`(10s/4t)
- Largest files: `src/view/components/Game.tsx`(2569L/64sym), `src/model/engines/surface-engine.ts`(2010L/51sym), `src/view/ui/AlderActionConsole.tsx`(1875L/27sym), `src/view/components/Chrome.tsx`(1864L/42sym), `src/view/canvas/landside.ts`(1728L/46sym), `src/model/engines/session-engine.ts`(1615L/35sym), `src/model/engines/gse-engine.ts`(1583L/36sym), `src/view/canvas/stands.ts`(1478L/26sym), `src/model/engines/landside-engine.ts`(1175L/38sym), `src/pages/build-airport/index.tsx`(1141L/28sym), `src/model/engines/arrivals-engine.ts`(1076L/19sym), `src/view/canvas/vehicle-models.ts`(1064L/22sym), `src/model/ops/timetable.ts`(1032L/45sym), `src/view/canvas/aircraft-models.ts`(959L/5sym), `src/view/canvas/airside.ts`(876L/8sym)
- Densest symbol files: `src/model/types.ts`(70sym/479L), `src/view/components/Game.tsx`(64sym/2569L), `src/controller/core.ts`(60sym/448L), `src/model/engines/surface-engine.ts`(51sym/2010L), `src/view/canvas/landside.ts`(46sym/1728L), `src/model/ops/timetable.ts`(45sym/1032L), `src/controller/urlState.ts`(42sym/495L), `src/model/realism/atc-airspace.ts`(42sym/399L), `src/view/components/Chrome.tsx`(42sym/1864L), `src/model/brain/tcas.ts`(40sym/659L), `src/model/engines/landside-engine.ts`(38sym/1175L), `src/model/engines/context.ts`(36sym/460L)

## Source File Manifest
Format: `path` (LOC, in:src/tests, out:imports, syms:N) -> `shard`

- `src/controller/airport/airport.ts` (36L, in:2s/1t, out:2, syms:4) -> `controller.md`
- `src/controller/airport/template.ts` (153L, in:1s/1t, out:6, syms:7) -> `controller.md`
- `src/controller/airport/validate.ts` (324L, in:2s/4t, out:2, syms:12) -> `controller.md`
- `src/controller/airportGuide.ts` (217L, in:2s/0t, out:0, syms:3) -> `controller.md`
- `src/controller/audio/audio.ts` (117L, in:3s/0t, out:4, syms:7) -> `controller.md`
- `src/controller/audio/vhf-radio.ts` (393L, in:1s/1t, out:0, syms:19) -> `controller.md`
- `src/controller/aviationGlossary.ts` (93L, in:4s/1t, out:1, syms:6) -> `controller.md`
- `src/controller/core.ts` (448L, in:34s/40t, out:6, syms:60) -> `controller.md`
- `src/controller/demandRack.ts` (71L, in:2s/1t, out:3, syms:3) -> `controller.md`
- `src/controller/hudMetrics.ts` (335L, in:3s/1t, out:5, syms:12) -> `controller.md`
- `src/controller/nextAction.ts` (220L, in:2s/2t, out:7, syms:4) -> `controller.md`
- `src/controller/radarProximity.ts` (75L, in:1s/1t, out:5, syms:3) -> `controller.md`
- `src/controller/receiptState.ts` (113L, in:2s/1t, out:3, syms:5) -> `controller.md`
- `src/controller/runwayGuards.ts` (236L, in:3s/1t, out:3, syms:13) -> `controller.md`
- `src/controller/secureSave.ts` (373L, in:2s/1t, out:1, syms:30) -> `controller.md`
- `src/controller/siteInfo.ts` (354L, in:8s/1t, out:0, syms:20) -> `controller.md`
- `src/controller/telemetry/frameBudget.ts` (20L, in:3s/1t, out:0, syms:4) -> `controller.md`
- `src/controller/telemetry/metrics.ts` (13L, in:2s/1t, out:1, syms:1) -> `controller.md`
- `src/controller/telemetry/metrics.worker.ts` (3L, in:0s/0t, out:1, syms:0) -> `controller.md`
- `src/controller/urgentProjection.ts` (252L, in:3s/2t, out:3, syms:10) -> `controller.md`
- `src/controller/urlState.ts` (495L, in:2s/2t, out:1, syms:42) -> `controller.md`
- `src/main.tsx` (363L, in:0s/0t, out:11, syms:14) -> `controller.md`
- `src/model/airports/adler/compat/fleet.ts` (14L, in:5s/3t, out:3, syms:3) -> `model-core.md`
- `src/model/airports/adler/compat/landside.ts` (21L, in:1s/1t, out:2, syms:3) -> `model-core.md`
- `src/model/airports/adler/compat/procedures.ts` (22L, in:3s/2t, out:1, syms:3) -> `model-core.md`
- `src/model/airports/adler/compat/routes.ts` (9L, in:1s/3t, out:2, syms:1) -> `model-core.md`
- `src/model/airports/adler/compat/stands.ts` (81L, in:1s/3t, out:2, syms:6) -> `model-core.md`
- `src/model/airports/adler/index.ts` (15L, in:1s/4t, out:9, syms:11) -> `model-core.md`
- `src/model/airports/adler/pack/index.ts` (2L, in:6s/1t, out:1, syms:1) -> `model-core.md`
- `src/model/airports/adler/pack/pack.ts` (45L, in:1s/0t, out:12, syms:4) -> `model-core.md`
- `src/model/airports/adler/visuals/fixtures.ts` (27L, in:4s/0t, out:2, syms:2) -> `model-core.md`
- `src/model/airports/adler/visuals/layout.ts` (51L, in:6s/1t, out:1, syms:6) -> `model-core.md`
- `src/model/airports/adler/visuals/surfaceMaterials.ts` (38L, in:7s/0t, out:0, syms:3) -> `model-core.md`
- `src/model/airports/cedar/index.ts` (2L, in:1s/0t, out:1, syms:1) -> `model-core.md`
- `src/model/airports/cedar/pack/index.ts` (2L, in:1s/1t, out:1, syms:1) -> `model-core.md`
- `src/model/airports/cedar/pack/pack.ts` (29L, in:1s/0t, out:10, syms:3) -> `model-core.md`
- `src/model/airports/defaults.ts` (266L, in:2s/0t, out:3, syms:9) -> `model-core.md`
- `src/model/airports/index.ts` (16L, in:24s/7t, out:7, syms:7) -> `model-core.md`
- `src/model/airports/layout-types.ts` (92L, in:6s/0t, out:1, syms:12) -> `model-core.md`
- `src/model/airports/profile.ts` (698L, in:4s/1t, out:7, syms:31) -> `model-core.md`
- `src/model/airports/registry.ts` (88L, in:7s/1t, out:1, syms:10) -> `model-core.md`
- `src/model/airports/shared/aircraft-rules.ts` (17L, in:29s/0t, out:0, syms:3) -> `model-core.md`
- `src/model/airports/shared/airside-defaults.ts` (470L, in:4s/1t, out:2, syms:25) -> `model-core.md`
- `src/model/airports/template/build.ts` (159L, in:1s/0t, out:8, syms:4) -> `model-core.md`
- `src/model/airports/template/hash.ts` (23L, in:3s/0t, out:1, syms:2) -> `model-core.md`
- `src/model/airports/template/index.ts` (7L, in:4s/2t, out:6, syms:6) -> `model-core.md`
- `src/model/airports/template/layout.ts` (93L, in:2s/0t, out:1, syms:7) -> `model-core.md`
- `src/model/airports/template/parse.ts` (203L, in:2s/0t, out:2, syms:14) -> `model-core.md`
- `src/model/airports/template/types.ts` (154L, in:5s/0t, out:4, syms:19) -> `model-core.md`
- `src/model/airports/template/validate.ts` (640L, in:2s/0t, out:5, syms:20) -> `model-core.md`
- `src/model/airports/types.ts` (210L, in:16s/0t, out:2, syms:19) -> `model-core.md`
- `src/model/brain/engine-registry.ts` (70L, in:14s/0t, out:0, syms:6) -> `model-core.md`
- `src/model/brain/event-bus.ts` (103L, in:9s/1t, out:1, syms:6) -> `model-core.md`
- `src/model/brain/index.ts` (300L, in:1s/0t, out:22, syms:4) -> `model-core.md`
- `src/model/brain/orchestrator-registry.ts` (63L, in:7s/0t, out:2, syms:3) -> `model-core.md`
- `src/model/brain/physics-world.ts` (410L, in:4s/2t, out:3, syms:11) -> `model-core.md`
- `src/model/brain/plane-brain.ts` (289L, in:2s/1t, out:5, syms:11) -> `model-core.md`
- `src/model/brain/realism-enforcer.ts` (106L, in:2s/0t, out:3, syms:4) -> `model-core.md`
- `src/model/brain/tcas.ts` (659L, in:12s/3t, out:3, syms:40) -> `model-core.md`
- `src/model/data/aircraft-doors.ts` (289L, in:5s/2t, out:0, syms:12) -> `model-domain.md`
- `src/model/data/aircraft-names.ts` (120L, in:13s/1t, out:0, syms:7) -> `model-domain.md`
- `src/model/data/airlines.ts` (108L, in:2s/1t, out:0, syms:4) -> `model-domain.md`
- `src/model/engines/01-airspace/flight-deck-flow-sub.ts` (102L, in:1s/2t, out:3, syms:4) -> `model-engines.md`
- `src/model/engines/01-airspace/index.ts` (22L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/02-surface/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/03-gate-turnaround/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/03-gate-turnaround/turnaround-igom-sub.ts` (328L, in:2s/2t, out:5, syms:12) -> `model-engines.md`
- `src/model/engines/03-gate-turnaround/vdgs-marshalling-sub.ts` (58L, in:1s/1t, out:1, syms:2) -> `model-engines.md`
- `src/model/engines/04-passenger-terminal/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/05-baggage-cargo/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/06-landside/index.ts` (17L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/07-maintenance/index.ts` (17L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/08-airfield-integrity/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/08-airfield-integrity/winter-deicing-sub.ts` (239L, in:4s/4t, out:2, syms:11) -> `model-engines.md`
- `src/model/engines/09-infrastructure-utilities/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/10-weather-environment/index.ts` (17L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/11-aviation-security/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/12-emergency-arff/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/13-apoc-governance/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/airport-ops-engine.ts` (402L, in:1s/0t, out:13, syms:11) -> `model-engines.md`
- `src/model/engines/airspace/index.ts` (26L, in:2s/0t, out:3, syms:2) -> `model-engines.md`
- `src/model/engines/arrivals-engine.ts` (1076L, in:2s/0t, out:16, syms:19) -> `model-engines.md`
- `src/model/engines/comms-engine.ts` (155L, in:2s/0t, out:4, syms:8) -> `model-engines.md`
- `src/model/engines/context.ts` (460L, in:22s/3t, out:11, syms:36) -> `model-engines.md`
- `src/model/engines/control/index.ts` (31L, in:2s/0t, out:4, syms:2) -> `model-engines.md`
- `src/model/engines/departures-engine.ts` (400L, in:2s/0t, out:12, syms:9) -> `model-engines.md`
- `src/model/engines/environment/index.ts` (51L, in:2s/0t, out:3, syms:2) -> `model-engines.md`
- `src/model/engines/flight-trace-engine.ts` (187L, in:4s/1t, out:1, syms:12) -> `model-engines.md`
- `src/model/engines/gate/index.ts` (32L, in:2s/0t, out:4, syms:1) -> `model-engines.md`
- `src/model/engines/gate/jetbridge-sub-engine.ts` (251L, in:1s/0t, out:4, syms:7) -> `model-engines.md`
- `src/model/engines/gate/stand-allocation-sub-engine.ts` (47L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/gate/turnaround-sub-engine.ts` (56L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/gse-engine.ts` (1583L, in:3s/2t, out:18, syms:36) -> `model-engines.md`
- `src/model/engines/index.ts` (17L, in:2s/0t, out:16, syms:16) -> `model-engines.md`
- `src/model/engines/landside-engine.ts` (1175L, in:1s/0t, out:4, syms:38) -> `model-engines.md`
- `src/model/engines/mece-domains.ts` (38L, in:1s/2t, out:14, syms:1) -> `model-engines.md`
- `src/model/engines/orchestrators/AirfieldFlowOrchestrator.ts` (36L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/orchestrators/EmergencyAndAEPOrchestrator.ts` (40L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/orchestrators/index.ts` (28L, in:1s/2t, out:7, syms:1) -> `model-engines.md`
- `src/model/engines/orchestrators/IRROPSAndDisruptionOrchestrator.ts` (32L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/orchestrators/SecurityAndBorderOrchestrator.ts` (31L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/orchestrators/TurnaroundOrchestrator.ts` (44L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/orchestrators/WinterAndDeicingOrchestrator.ts` (32L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/safety-engine.ts` (461L, in:2s/0t, out:11, syms:19) -> `model-engines.md`
- `src/model/engines/session-engine.ts` (1615L, in:2s/0t, out:24, syms:35) -> `model-engines.md`
- `src/model/engines/surface/index.ts` (43L, in:2s/0t, out:5, syms:2) -> `model-engines.md`
- `src/model/engines/surface-engine.ts` (2010L, in:2s/0t, out:17, syms:51) -> `model-engines.md`
- `src/model/engines/weather-engine.ts` (366L, in:3s/0t, out:8, syms:12) -> `model-engines.md`
- `src/model/flight/arrival.ts` (33L, in:3s/1t, out:2, syms:5) -> `model-domain.md`
- `src/model/flight/envelope.ts` (145L, in:7s/2t, out:2, syms:10) -> `model-domain.md`
- `src/model/flight/physics.ts` (71L, in:39s/18t, out:3, syms:31) -> `model-domain.md`
- `src/model/flight/runway-lookup.ts` (46L, in:7s/1t, out:3, syms:2) -> `model-domain.md`
- `src/model/flight/safety.ts` (71L, in:4s/2t, out:2, syms:8) -> `model-domain.md`
- `src/model/flight/weather-instrument.ts` (24L, in:3s/1t, out:1, syms:3) -> `model-domain.md`
- `src/model/index.ts` (22L, in:4s/99t, out:7, syms:9) -> `model-core.md`
- `src/model/ops/arrival-prep.ts` (115L, in:2s/1t, out:5, syms:4) -> `model-domain.md`
- `src/model/ops/arrival-queue.ts` (432L, in:10s/4t, out:4, syms:24) -> `model-domain.md`
- `src/model/ops/exercise.ts` (24L, in:2s/0t, out:1, syms:1) -> `model-domain.md`
- `src/model/ops/init-traffic.ts` (24L, in:2s/1t, out:1, syms:2) -> `model-domain.md`
- `src/model/ops/operations.ts` (108L, in:5s/2t, out:2, syms:9) -> `model-domain.md`
- `src/model/ops/planning.ts` (174L, in:10s/2t, out:2, syms:10) -> `model-domain.md`
- `src/model/ops/timetable.ts` (1032L, in:12s/1t, out:6, syms:45) -> `model-domain.md`
- `src/model/ops/turnaround-policy.ts` (304L, in:4s/4t, out:5, syms:20) -> `model-domain.md`
- `src/model/ops/tutorial.ts` (455L, in:6s/1t, out:3, syms:14) -> `model-domain.md`
- `src/model/realism/aoc-slots-commercial.ts` (205L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/arff-safety-wildlife.ts` (171L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/atc-airspace.ts` (399L, in:1s/1t, out:1, syms:42) -> `model-realism.md`
- `src/model/realism/baggage-cargo.ts` (169L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/deterministic.ts` (27L, in:5s/0t, out:0, syms:3) -> `model-realism.md`
- `src/model/realism/ground-handling.ts` (215L, in:2s/1t, out:0, syms:22) -> `model-realism.md`
- `src/model/realism/index.ts` (64L, in:1s/1t, out:12, syms:13) -> `model-realism.md`
- `src/model/realism/maintenance-fueling.ts` (165L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/passenger-terminal.ts` (193L, in:1s/1t, out:1, syms:20) -> `model-realism.md`
- `src/model/realism/security-customs.ts` (138L, in:1s/1t, out:1, syms:20) -> `model-realism.md`
- `src/model/realism/surface-physics.ts` (251L, in:1s/1t, out:1, syms:20) -> `model-realism.md`
- `src/model/realism/weather-winter-env.ts` (142L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/report/congestion.ts` (122L, in:1s/1t, out:1, syms:4) -> `model-domain.md`
- `src/model/report/flow-sampler.ts` (129L, in:2s/1t, out:4, syms:3) -> `model-domain.md`
- `src/model/report/score-ledger.ts` (462L, in:8s/5t, out:2, syms:26) -> `model-domain.md`
- `src/model/report/summarize.ts` (396L, in:6s/2t, out:2, syms:24) -> `model-domain.md`
- `src/model/report/types.ts` (142L, in:8s/3t, out:1, syms:13) -> `model-domain.md`
- `src/model/surface/airside.ts` (186L, in:7s/3t, out:1, syms:10) -> `model-domain.md`
- `src/model/surface/blocker-diagnostics.ts` (254L, in:0s/1t, out:3, syms:6) -> `model-domain.md`
- `src/model/surface/exit-availability.ts` (34L, in:4s/2t, out:3, syms:2) -> `model-domain.md`
- `src/model/surface/gse-physics.ts` (253L, in:1s/1t, out:3, syms:17) -> `model-domain.md`
- `src/model/surface/gse-roles.ts` (727L, in:7s/2t, out:1, syms:17) -> `model-domain.md`
- `src/model/surface/people-flow.ts` (295L, in:2s/1t, out:4, syms:11) -> `model-domain.md`
- `src/model/surface/rails.ts` (187L, in:14s/6t, out:1, syms:9) -> `model-domain.md`
- `src/model/surface/ramp.ts` (112L, in:13s/4t, out:3, syms:13) -> `model-domain.md`
- `src/model/surface/surface-control.ts` (38L, in:4s/1t, out:2, syms:7) -> `model-domain.md`
- `src/model/surface/taxi-turn-fillet.ts` (146L, in:2s/1t, out:2, syms:5) -> `model-domain.md`
- `src/model/surface/turnaround-jobs.ts` (521L, in:3s/1t, out:5, syms:9) -> `model-domain.md`
- `src/model/surface/vehicle-kinematics.ts` (873L, in:2s/2t, out:3, syms:28) -> `model-domain.md`
- `src/model/types.ts` (479L, in:118s/25t, out:0, syms:70) -> `model-core.md`
- `src/offline.ts` (9L, in:0s/0t, out:0, syms:0) -> `controller.md`
- `src/pages/architecture/index.tsx` (586L, in:0s/1t, out:3, syms:2) -> `view-ui.md`
- `src/pages/build-airport/index.tsx` (1141L, in:0s/1t, out:3, syms:28) -> `view-ui.md`
- `src/pages/features/index.tsx` (424L, in:0s/1t, out:4, syms:5) -> `view-ui.md`
- `src/pages/how-to-play/guide-diagrams.tsx` (458L, in:1s/0t, out:0, syms:8) -> `view-ui.md`
- `src/pages/how-to-play/index.tsx` (586L, in:0s/1t, out:3, syms:8) -> `view-ui.md`
- `src/pages/privacy/index.tsx` (330L, in:0s/1t, out:2, syms:3) -> `view-ui.md`
- `src/pages/shared/InfoDocLayout.tsx` (281L, in:5s/0t, out:1, syms:9) -> `view-ui.md`
- `src/view/assets/fleetShowcase.ts` (119L, in:1s/0t, out:0, syms:9) -> `view-canvas.md`
- `src/view/assets/manifest.ts` (384L, in:1s/1t, out:0, syms:5) -> `view-canvas.md`
- `src/view/assets/registry.ts` (57L, in:2s/2t, out:1, syms:6) -> `view-canvas.md`
- `src/view/canvas/aircraft-models.ts` (959L, in:1s/1t, out:5, syms:5) -> `view-canvas.md`
- `src/view/canvas/airside.ts` (876L, in:1s/1t, out:12, syms:8) -> `view-canvas.md`
- `src/view/canvas/building-style.ts` (356L, in:3s/1t, out:3, syms:11) -> `view-canvas.md`
- `src/view/canvas/day-night.ts` (323L, in:12s/4t, out:0, syms:16) -> `view-canvas.md`
- `src/view/canvas/instruments.ts` (66L, in:1s/1t, out:1, syms:7) -> `view-canvas.md`
- `src/view/canvas/island-nature.ts` (409L, in:1s/0t, out:1, syms:7) -> `view-canvas.md`
- `src/view/canvas/landside.ts` (1728L, in:1s/0t, out:7, syms:46) -> `view-canvas.md`
- `src/view/canvas/lighting.ts` (16L, in:3s/1t, out:0, syms:4) -> `view-canvas.md`
- `src/view/canvas/map-symbols.ts` (457L, in:4s/1t, out:2, syms:10) -> `view-canvas.md`
- `src/view/canvas/map.ts` (682L, in:14s/2t, out:12, syms:29) -> `view-canvas.md`
- `src/view/canvas/people.ts` (113L, in:1s/1t, out:4, syms:2) -> `view-canvas.md`
- `src/view/canvas/Scope.tsx` (761L, in:3s/3t, out:21, syms:7) -> `view-canvas.md`
- `src/view/canvas/stands.ts` (1478L, in:2s/1t, out:13, syms:26) -> `view-canvas.md`
- `src/view/canvas/svg-atlas.ts` (211L, in:6s/0t, out:2, syms:13) -> `view-canvas.md`
- `src/view/canvas/taxiways.ts` (382L, in:2s/0t, out:10, syms:12) -> `view-canvas.md`
- `src/view/canvas/terminals.ts` (737L, in:1s/0t, out:10, syms:11) -> `view-canvas.md`
- `src/view/canvas/vehicle-debug.ts` (141L, in:0s/1t, out:3, syms:5) -> `view-canvas.md`
- `src/view/canvas/vehicle-models.ts` (1064L, in:3s/0t, out:2, syms:22) -> `view-canvas.md`
- `src/view/components/BudgetPanel.tsx` (65L, in:2s/0t, out:1, syms:3) -> `view-ui.md`
- `src/view/components/Chrome.tsx` (1864L, in:15s/7t, out:19, syms:42) -> `view-ui.md`
- `src/view/components/debrief/FlightScoreTable.tsx` (175L, in:1s/1t, out:6, syms:1) -> `view-ui.md`
- `src/view/components/debrief/FlowChart.tsx` (178L, in:1s/1t, out:3, syms:1) -> `view-ui.md`
- `src/view/components/debrief/ScoreBreakdown.tsx` (124L, in:1s/0t, out:3, syms:1) -> `view-ui.md`
- `src/view/components/Debrief.tsx` (471L, in:1s/4t, out:11, syms:6) -> `view-ui.md`
- `src/view/components/Game.tsx` (2569L, in:1s/10t, out:41, syms:64) -> `view-ui.md`
- `src/view/components/WorkspaceStrips.tsx` (240L, in:1s/0t, out:3, syms:5) -> `view-ui.md`
- `src/view/ui/AdlerMatchPanel.tsx` (141L, in:1s/1t, out:5, syms:2) -> `view-ui.md`
- `src/view/ui/AirportCharts.tsx` (185L, in:1s/1t, out:1, syms:4) -> `view-ui.md`
- `src/view/ui/AirportProfileDialog.tsx` (465L, in:1s/2t, out:6, syms:6) -> `view-ui.md`
- `src/view/ui/AirportSchematicMap.tsx` (204L, in:1s/1t, out:1, syms:1) -> `view-ui.md`
- `src/view/ui/AlderActionConsole.tsx` (1875L, in:1s/2t, out:23, syms:27) -> `view-ui.md`
- `src/view/ui/AlderContextMenu.tsx` (257L, in:2s/0t, out:0, syms:8) -> `view-ui.md`
- `src/view/ui/AlderFindPalette.tsx` (177L, in:1s/0t, out:6, syms:4) -> `view-ui.md`
- `src/view/ui/AlderInspectors.tsx` (354L, in:1s/0t, out:8, syms:4) -> `view-ui.md`
- `src/view/ui/AlderLeftPane.tsx` (178L, in:1s/0t, out:7, syms:3) -> `view-ui.md`
- `src/view/ui/AlderLeftRail.tsx` (191L, in:2s/0t, out:4, syms:6) -> `view-ui.md`
- `src/view/ui/AlderRadarConsole.tsx` (83L, in:1s/0t, out:6, syms:2) -> `view-ui.md`
- `src/view/ui/AlderRadioConsole.tsx` (248L, in:1s/0t, out:7, syms:4) -> `view-ui.md`
- `src/view/ui/AlderRunwayPanel.tsx` (251L, in:1s/2t, out:5, syms:4) -> `view-ui.md`
- `src/view/ui/AlderSelect.tsx` (252L, in:7s/1t, out:1, syms:9) -> `view-ui.md`
- `src/view/ui/AlderStripRail.tsx` (723L, in:2s/5t, out:14, syms:9) -> `view-ui.md`
- `src/view/ui/AlderTimetableGrid.tsx` (535L, in:1s/0t, out:8, syms:14) -> `view-ui.md`
- `src/view/ui/AlderToolbar.tsx` (705L, in:1s/2t, out:10, syms:6) -> `view-ui.md`
- `src/view/ui/ArrivalQueuePanel.tsx` (132L, in:1s/2t, out:7, syms:3) -> `view-ui.md`
- `src/view/ui/aviationIcons.ts` (48L, in:3s/0t, out:0, syms:2) -> `view-ui.md`
- `src/view/ui/controlPanelTabs.ts` (177L, in:1s/1t, out:3, syms:11) -> `view-ui.md`
- `src/view/ui/DemandRack.tsx` (171L, in:1s/1t, out:3, syms:4) -> `view-ui.md`
- `src/view/ui/flightContextMenu.ts` (376L, in:1s/2t, out:7, syms:4) -> `view-ui.md`
- `src/view/ui/FlightControlWidgets.tsx` (598L, in:1s/2t, out:5, syms:10) -> `view-ui.md`
- `src/view/ui/MobileContextSheet.tsx` (136L, in:1s/2t, out:3, syms:4) -> `view-ui.md`
- `src/view/ui/pilot/index.ts` (12L, in:1s/1t, out:2, syms:3) -> `view-ui.md`
- `src/view/ui/pilot/pilotAppearance.ts` (148L, in:3s/0t, out:0, syms:12) -> `view-ui.md`
- `src/view/ui/pilot/pilotParts.tsx` (318L, in:1s/0t, out:1, syms:8) -> `view-ui.md`
- `src/view/ui/pilot/PilotPortrait.tsx` (57L, in:1s/0t, out:4, syms:2) -> `view-ui.md`
- `src/view/ui/primitives.tsx` (605L, in:15s/2t, out:3, syms:27) -> `view-ui.md`
- `src/view/ui/QuickGuideDialog.tsx` (76L, in:1s/1t, out:1, syms:2) -> `view-ui.md`
- `src/view/ui/tokens.ts` (41L, in:7s/0t, out:0, syms:9) -> `view-ui.md`
- `src/view/ui/UrgentAlertLane.tsx` (145L, in:1s/2t, out:3, syms:4) -> `view-ui.md`
- `src/view/ui/useListMotion.ts` (27L, in:3s/0t, out:0, syms:1) -> `view-ui.md`
