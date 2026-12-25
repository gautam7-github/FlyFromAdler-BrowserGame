# TWR CTRL Repo Map (Master Index)

Auto-generated on demand by `npm run map` (`scripts/quality/build-repo-map.mjs`). Do not edit manually.
Workflow: read this index once -> pick row in Task Router -> run `npm run map -- --file <path>` or read shard -> open only target `:start-end` lines.

## Start Here (Architecture & Gotchas)
- Runtime flow: `src/main.tsx` -> `src/view/components/Game.tsx` -> `createSimulation()` (`src/model/index.ts`) -> `createAirportBrain()` (`src/model/brain/index.ts`) -> 5 Tier-2 engines (`Airspace`, `Gate`, `Surface`, `Environment`, `ControlAndSafety`) -> read-only render in `src/view/canvas/Scope.tsx`.
- Default airport gotcha: `DEFAULT_AIRPORT_ID = 'ALDER'` in `src/model/airports/registry.ts` (both `ALDER` procedural layout and `EGLL` static `egll.json` are registered; `npm run validate:airports` validates `ALDER`).
- Generated data: never hand-edit `src/model/data/egll.json`; regenerate with `npm run build:egll`.
- Hard guardrails: `src/model/` is DOM-free and deterministic (no `Math.random`/`Date.now`); `src/view/canvas/` is read-only on `SimState`; keep `src/model/index.ts` thin.
- Token trap: `src/view/styles/alder-v3.css` is `5785L` — check `docs/repo-map/styles.md` instead of reading the whole sheet.
- Gate before done: `npm run guardrails && npm run typecheck && npm run validate:airports && npm test`.

## Task-to-File Router
| Task | Start here | Tests |
| :--- | :--- | :--- |
| Boot / sim kernel / orchestration | `src/main.tsx`, `src/model/index.ts`, `src/model/brain/index.ts` | `tests/engines/engines.test.ts` |
| Commands / veto / shift loop | `src/model/engines/session-engine.ts`, `src/controller/core.ts` | `tests/legacy/sim.test.ts` |
| Taxi / rails / holds / fillets | `src/model/engines/surface-engine.ts`, `src/model/surface/rails.ts`, `src/model/surface/taxi-turn-fillet.ts`, `src/model/surface/blocker-diagnostics.ts` | `tests/legacy/cold-surface-control.test.ts`, `tests/realism/taxi-turn-fillet.test.ts` |
| Pushback / tug / GSE vehicles | `src/model/engines/gse-engine.ts`, `src/model/surface/vehicle-kinematics.ts` | `tests/engines/gse-engine.test.ts`, `tests/realism/ground-loop.test.ts` |
| Arrivals / approach / go-around | `src/model/engines/arrivals-engine.ts`, `src/model/flight/arrival.ts`, `src/model/realism/cap413-arrivals.ts` | `tests/legacy/cold-arrivals.test.ts`, `tests/realism/egll-cap413-arrivals-100.test.ts` |
| Departures / lineup / takeoff | `src/model/engines/departures-engine.ts`, `src/model/engines/airspace/index.ts` | `tests/ops/airborne-vectors.test.ts` |
| Stands / gates / jetbridges / turnaround | `src/model/engines/gate/index.ts`, `src/model/engines/gate/stand-allocation-sub-engine.ts`, `src/model/engines/gate/jetbridge-sub-engine.ts`, `src/model/engines/gate/turnaround-sub-engine.ts` | `tests/engines/gate-engine.test.ts` |
| Landside roads / shuttles / parking | `src/model/engines/landside-engine.ts`, `src/view/canvas/landside.ts`, `src/model/airports/alder/landside.ts`, `src/model/data/egll-landside-map.ts` | `tests/engines/landside-engine.test.ts` |
| Weather / wind / night shift | `src/model/engines/weather-engine.ts`, `src/model/flight/weather-instrument.ts`, `src/view/canvas/day-night.ts` | `tests/surface/cold-wind.test.ts`, `tests/ui/night-propagation.test.ts` |
| VHF radio / audio / comms | `src/model/engines/comms-engine.ts`, `src/controller/audio/vhf-radio.ts`, `src/controller/audio/audio.ts` | `tests/engines/vhf-radio.test.ts` |
| Safety / wake / incidents | `src/model/engines/safety-engine.ts`, `src/model/flight/safety.ts` | `tests/legacy/ops-safety.test.ts`, `tests/realism/physical-realism-guardrails.test.ts` |
| Timetable / schedules / init traffic | `src/model/ops/timetable.ts`, `src/model/ops/heathrow-schedule.ts`, `src/model/ops/init-traffic.ts` | `tests/ops/timetable.test.ts`, `tests/engines/init-traffic.test.ts` |
| Airports (ALDER default & EGLL) | `src/model/airports/registry.ts`, `src/model/airports/alder/graph-builder.ts`, `src/model/airports/egll/index.ts`, `src/controller/airport/validate.ts` | `tests/airports/alder-estuary.test.ts` |
| Rapier physics / plane brain | `src/model/brain/physics-world.ts`, `src/model/brain/plane-brain.ts` | `tests/engines/rapier-physics.test.ts`, `tests/realism/plane-brain.test.ts` |
| Canvas scope / stands / models | `src/view/canvas/Scope.tsx`, `src/view/canvas/map.ts`, `src/view/canvas/stands.ts`, `src/view/canvas/taxiways.ts`, `src/view/canvas/terminals.ts`, `src/view/canvas/aircraft-models.ts`, `src/view/canvas/vehicle-models.ts` | `tests/view/alder-visual-invariants.test.ts` |
| HUD / strips / toolbar / console | `src/view/components/Game.tsx`, `src/view/components/Chrome.tsx`, `src/view/ui/AlderActionConsole.tsx`, `src/view/ui/AlderStripRail.tsx`, `src/view/ui/AlderToolbar.tsx` | `tests/ui/ui-compliance.test.tsx`, `tests/ui/action-console-ux.test.tsx` |
| Styles / layout / tokens | `src/view/styles/alder-v3.css`, `src/view/styles/workstation.css`, `src/view/styles/airport-profile.css`, `src/view/ui/tokens.ts` | `tests/ui/ui-compliance.test.tsx` |
| Save / URL state / preferences | `src/controller/core.ts`, `src/controller/urlState.ts` | `tests/engines/save-restore.test.ts`, `tests/controller/url-state.test.ts` |

## On-Demand Commands
- Rebuild full map: `npm run map`
- Check if stale: `npm run map -- --check`
- Inspect one file live: `npm run map -- --file src/model/engines/surface-engine.ts`
- Search all shards: `npm run map -- --find <term>`

Totals: 133 TS/TSX (42086L, 1737 mapped entries), 8 CSS, 4 JSON, 15 scripts, 80 tests.

## Detailed Shards
| Shard | Lines | Size | Covers |
| :--- | ---: | ---: | :--- |
| `docs/repo-map/controller.md` | 208 | 14.5 KB | Controller & App Entry (`src/controller/`, `src/main.tsx`, `src/offline.ts`) |
| `docs/repo-map/model-core.md` | 365 | 31.7 KB | Model Core (`src/model/index.ts`, `types.ts`, `airports/`, `brain/`) |
| `docs/repo-map/model-engines.md` | 409 | 30.0 KB | Model Engines (`src/model/engines/`) |
| `docs/repo-map/model-domain.md` | 411 | 31.9 KB | Model Domain (`src/model/flight/`, `ops/`, `surface/`, `data/*.ts`) |
| `docs/repo-map/model-realism.md` | 432 | 32.2 KB | Model Realism Modules (`src/model/realism/`) |
| `docs/repo-map/view-canvas.md` | 332 | 27.3 KB | View Canvas & Assets (`src/view/canvas/`, `src/view/assets/`) |
| `docs/repo-map/view-ui.md` | 323 | 22.5 KB | View Components & UI (`src/view/components/`, `src/view/ui/`) |
| `docs/repo-map/styles.md` | 132 | 6.9 KB | Stylesheets (`src/view/styles/`) |
| `docs/repo-map/data-scripts.md` | 191 | 8.4 KB | JSON Data & Tooling Scripts (`src/**/*.json`, `scripts/`) |
| `docs/repo-map/tests.md` | 888 | 66.4 KB | Test Suites (`tests/`) |

## Hotspots
- Top fan-in (src+tests): `src/model/types.ts`(80s/12t), `src/model/index.ts`(4s/60t), `src/controller/core.ts`(23s/20t), `src/model/flight/physics.ts`(28s/7t), `src/model/engines/context.ts`(22s/0t), `src/model/airports/index.ts`(17s/2t), `src/model/surface/rails.ts`(14s/3t), `src/view/components/Chrome.tsx`(12s/4t), `src/view/canvas/map.ts`(13s/2t), `src/view/canvas/day-night.ts`(10s/3t), `src/model/airports/alder/fleet.ts`(10s/2t), `src/model/ops/timetable.ts`(11s/1t), `src/view/ui/primitives.tsx`(10s/1t), `src/model/airports/types.ts`(10s/0t), `src/model/surface/ramp.ts`(7s/2t), `src/model/ops/operations.ts`(6s/2t), `src/model/surface/airside.ts`(6s/2t), `src/model/airports/alder/layout.ts`(6s/1t)
- Largest files: `src/view/canvas/landside.ts`(1719L/46sym), `src/model/engines/surface-engine.ts`(1512L/40sym), `src/view/canvas/stands.ts`(1415L/25sym), `src/view/components/Game.tsx`(1340L/41sym), `src/model/engines/session-engine.ts`(1312L/32sym), `src/model/data/egll-landside-map.ts`(1181L/25sym), `src/model/engines/landside-engine.ts`(1170L/38sym), `src/view/components/Chrome.tsx`(1101L/26sym), `src/view/ui/AlderActionConsole.tsx`(1072L/18sym), `src/view/canvas/vehicle-models.ts`(1064L/22sym), `src/model/engines/gse-engine.ts`(1030L/31sym), `src/model/data/egll-airfield-map.ts`(934L/34sym), `src/view/canvas/aircraft-models.ts`(921L/5sym), `src/model/surface/vehicle-kinematics.ts`(837L/27sym), `src/view/assets/manifest.ts`(741L/5sym)
- Densest symbol files: `src/model/realism/cap413-arrivals.ts`(86sym/628L), `src/controller/core.ts`(54sym/375L), `src/model/types.ts`(54sym/251L), `src/view/canvas/landside.ts`(46sym/1719L), `src/controller/urlState.ts`(42sym/495L), `src/model/realism/atc-airspace.ts`(42sym/399L), `src/view/components/Game.tsx`(41sym/1340L), `src/model/engines/surface-engine.ts`(40sym/1512L), `src/model/engines/landside-engine.ts`(38sym/1170L), `src/model/ops/timetable.ts`(35sym/738L), `src/model/data/egll-airfield-map.ts`(34sym/934L), `src/model/engines/context.ts`(34sym/407L)

## Source File Manifest
Format: `path` (LOC, in:src/tests, out:imports, syms:N) -> `shard`

- `src/controller/airport/airport.ts` (36L, in:3s/1t, out:2, syms:4) -> `controller.md`
- `src/controller/airport/validate.ts` (313L, in:1s/2t, out:2, syms:11) -> `controller.md`
- `src/controller/audio/audio.ts` (113L, in:3s/0t, out:3, syms:7) -> `controller.md`
- `src/controller/audio/vhf-radio.ts` (308L, in:1s/1t, out:0, syms:14) -> `controller.md`
- `src/controller/core.ts` (375L, in:23s/20t, out:3, syms:54) -> `controller.md`
- `src/controller/telemetry/frameBudget.ts` (20L, in:3s/1t, out:0, syms:4) -> `controller.md`
- `src/controller/telemetry/metrics.ts` (13L, in:2s/1t, out:1, syms:1) -> `controller.md`
- `src/controller/telemetry/metrics.worker.ts` (3L, in:0s/0t, out:1, syms:0) -> `controller.md`
- `src/controller/urlState.ts` (495L, in:2s/2t, out:1, syms:42) -> `controller.md`
- `src/main.tsx` (306L, in:0s/0t, out:9, syms:13) -> `controller.md`
- `src/model/airports/alder/fixtures.ts` (27L, in:3s/0t, out:2, syms:2) -> `model-core.md`
- `src/model/airports/alder/fleet.ts` (59L, in:10s/2t, out:2, syms:6) -> `model-core.md`
- `src/model/airports/alder/graph-builder.ts` (532L, in:1s/0t, out:5, syms:10) -> `model-core.md`
- `src/model/airports/alder/index.ts` (261L, in:1s/2t, out:12, syms:20) -> `model-core.md`
- `src/model/airports/alder/landside.ts` (122L, in:1s/1t, out:2, syms:3) -> `model-core.md`
- `src/model/airports/alder/layout.ts` (67L, in:6s/1t, out:1, syms:12) -> `model-core.md`
- `src/model/airports/alder/procedures.ts` (60L, in:4s/1t, out:1, syms:5) -> `model-core.md`
- `src/model/airports/alder/stands.ts` (278L, in:2s/2t, out:0, syms:7) -> `model-core.md`
- `src/model/airports/alder/surfaceMaterials.ts` (91L, in:7s/0t, out:1, syms:4) -> `model-core.md`
- `src/model/airports/defaults.ts` (182L, in:4s/0t, out:2, syms:8) -> `model-core.md`
- `src/model/airports/egll/index.ts` (191L, in:0s/0t, out:6, syms:3) -> `model-core.md`
- `src/model/airports/index.ts` (12L, in:17s/2t, out:5, syms:5) -> `model-core.md`
- `src/model/airports/profile.ts` (664L, in:3s/0t, out:7, syms:29) -> `model-core.md`
- `src/model/airports/registry.ts` (80L, in:1s/0t, out:1, syms:8) -> `model-core.md`
- `src/model/airports/types.ts` (181L, in:10s/0t, out:3, syms:17) -> `model-core.md`
- `src/model/brain/context.ts` (3L, in:0s/0t, out:2, syms:2) -> `model-core.md`
- `src/model/brain/event-bus.ts` (52L, in:3s/0t, out:1, syms:5) -> `model-core.md`
- `src/model/brain/index.ts` (271L, in:1s/0t, out:19, syms:3) -> `model-core.md`
- `src/model/brain/physics-world.ts` (409L, in:4s/2t, out:3, syms:12) -> `model-core.md`
- `src/model/brain/plane-brain.ts` (312L, in:1s/1t, out:5, syms:11) -> `model-core.md`
- `src/model/brain/realism-enforcer.ts` (112L, in:2s/0t, out:3, syms:4) -> `model-core.md`
- `src/model/data/aircraft-doors.ts` (130L, in:4s/1t, out:0, syms:7) -> `model-domain.md`
- `src/model/data/airlines.ts` (108L, in:2s/0t, out:0, syms:4) -> `model-domain.md`
- `src/model/data/egll-airfield-map.ts` (934L, in:5s/1t, out:1, syms:34) -> `model-domain.md`
- `src/model/data/egll-landside-map.ts` (1181L, in:4s/0t, out:1, syms:25) -> `model-domain.md`
- `src/model/engines/airport-ops-engine.ts` (274L, in:1s/0t, out:8, syms:10) -> `model-engines.md`
- `src/model/engines/airspace/index.ts` (26L, in:2s/0t, out:3, syms:2) -> `model-engines.md`
- `src/model/engines/arrivals-engine.ts` (724L, in:2s/0t, out:12, syms:15) -> `model-engines.md`
- `src/model/engines/comms-engine.ts` (157L, in:2s/0t, out:4, syms:8) -> `model-engines.md`
- `src/model/engines/context.ts` (407L, in:22s/0t, out:10, syms:34) -> `model-engines.md`
- `src/model/engines/control/index.ts` (31L, in:2s/0t, out:4, syms:2) -> `model-engines.md`
- `src/model/engines/departures-engine.ts` (245L, in:2s/0t, out:7, syms:9) -> `model-engines.md`
- `src/model/engines/environment/index.ts` (51L, in:2s/0t, out:3, syms:2) -> `model-engines.md`
- `src/model/engines/flight-trace-engine.ts` (187L, in:4s/1t, out:1, syms:12) -> `model-engines.md`
- `src/model/engines/gate/index.ts` (32L, in:2s/0t, out:4, syms:1) -> `model-engines.md`
- `src/model/engines/gate/jetbridge-sub-engine.ts` (241L, in:1s/0t, out:3, syms:9) -> `model-engines.md`
- `src/model/engines/gate/stand-allocation-sub-engine.ts` (47L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/gate/turnaround-sub-engine.ts` (56L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/gse-engine.ts` (1030L, in:3s/2t, out:9, syms:31) -> `model-engines.md`
- `src/model/engines/index.ts` (17L, in:2s/0t, out:16, syms:16) -> `model-engines.md`
- `src/model/engines/landside-engine.ts` (1170L, in:1s/0t, out:4, syms:38) -> `model-engines.md`
- `src/model/engines/safety-engine.ts` (417L, in:2s/0t, out:8, syms:19) -> `model-engines.md`
- `src/model/engines/session-engine.ts` (1312L, in:2s/0t, out:13, syms:32) -> `model-engines.md`
- `src/model/engines/surface/index.ts` (43L, in:2s/0t, out:5, syms:2) -> `model-engines.md`
- `src/model/engines/surface-engine.ts` (1512L, in:2s/0t, out:12, syms:40) -> `model-engines.md`
- `src/model/engines/weather-engine.ts` (330L, in:3s/0t, out:4, syms:13) -> `model-engines.md`
- `src/model/flight/arrival.ts` (33L, in:3s/1t, out:2, syms:5) -> `model-domain.md`
- `src/model/flight/envelope.ts` (145L, in:4s/2t, out:2, syms:10) -> `model-domain.md`
- `src/model/flight/physics.ts` (80L, in:28s/7t, out:4, syms:32) -> `model-domain.md`
- `src/model/flight/safety.ts` (71L, in:2s/2t, out:2, syms:8) -> `model-domain.md`
- `src/model/flight/weather-instrument.ts` (24L, in:3s/1t, out:1, syms:3) -> `model-domain.md`
- `src/model/index.ts` (22L, in:4s/60t, out:7, syms:9) -> `model-core.md`
- `src/model/ops/arrival-prep.ts` (115L, in:2s/1t, out:5, syms:4) -> `model-domain.md`
- `src/model/ops/exercise.ts` (24L, in:2s/0t, out:1, syms:1) -> `model-domain.md`
- `src/model/ops/heathrow-schedule.ts` (147L, in:1s/1t, out:0, syms:6) -> `model-domain.md`
- `src/model/ops/init-traffic.ts` (24L, in:2s/1t, out:1, syms:2) -> `model-domain.md`
- `src/model/ops/operations.ts` (128L, in:6s/2t, out:2, syms:10) -> `model-domain.md`
- `src/model/ops/planning.ts` (155L, in:3s/0t, out:2, syms:10) -> `model-domain.md`
- `src/model/ops/timetable.ts` (738L, in:11s/1t, out:3, syms:35) -> `model-domain.md`
- `src/model/realism/aoc-slots-commercial.ts` (205L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/arff-safety-wildlife.ts` (171L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/atc-airspace.ts` (399L, in:1s/1t, out:1, syms:42) -> `model-realism.md`
- `src/model/realism/baggage-cargo.ts` (169L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/cap413-arrivals.ts` (628L, in:1s/1t, out:1, syms:86) -> `model-realism.md`
- `src/model/realism/deterministic.ts` (27L, in:6s/0t, out:0, syms:3) -> `model-realism.md`
- `src/model/realism/ground-handling.ts` (215L, in:1s/1t, out:0, syms:22) -> `model-realism.md`
- `src/model/realism/heathrow-egll.ts` (276L, in:1s/1t, out:0, syms:25) -> `model-realism.md`
- `src/model/realism/index.ts` (66L, in:1s/1t, out:14, syms:15) -> `model-realism.md`
- `src/model/realism/maintenance-fueling.ts` (165L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/realism/passenger-terminal.ts` (193L, in:1s/1t, out:1, syms:20) -> `model-realism.md`
- `src/model/realism/security-customs.ts` (138L, in:1s/1t, out:1, syms:20) -> `model-realism.md`
- `src/model/realism/surface-physics.ts` (251L, in:1s/1t, out:1, syms:20) -> `model-realism.md`
- `src/model/realism/weather-winter-env.ts` (142L, in:1s/1t, out:0, syms:20) -> `model-realism.md`
- `src/model/surface/airside.ts` (166L, in:6s/2t, out:1, syms:9) -> `model-domain.md`
- `src/model/surface/blocker-diagnostics.ts` (251L, in:0s/1t, out:3, syms:6) -> `model-domain.md`
- `src/model/surface/exit-availability.ts` (33L, in:4s/1t, out:3, syms:2) -> `model-domain.md`
- `src/model/surface/rails.ts` (190L, in:14s/3t, out:1, syms:10) -> `model-domain.md`
- `src/model/surface/ramp.ts` (55L, in:7s/2t, out:2, syms:8) -> `model-domain.md`
- `src/model/surface/surface-control.ts` (38L, in:4s/1t, out:2, syms:7) -> `model-domain.md`
- `src/model/surface/taxi-turn-fillet.ts` (146L, in:2s/1t, out:2, syms:5) -> `model-domain.md`
- `src/model/surface/vehicle-kinematics.ts` (837L, in:2s/1t, out:2, syms:27) -> `model-domain.md`
- `src/model/types.ts` (251L, in:80s/12t, out:0, syms:54) -> `model-core.md`
- `src/offline.ts` (9L, in:0s/0t, out:0, syms:0) -> `controller.md`
- `src/view/assets/manifest.ts` (741L, in:1s/0t, out:0, syms:5) -> `view-canvas.md`
- `src/view/assets/registry.ts` (40L, in:2s/1t, out:1, syms:4) -> `view-canvas.md`
- `src/view/canvas/aircraft-models.ts` (921L, in:1s/1t, out:5, syms:5) -> `view-canvas.md`
- `src/view/canvas/airside.ts` (590L, in:1s/1t, out:10, syms:8) -> `view-canvas.md`
- `src/view/canvas/day-night.ts` (323L, in:10s/3t, out:0, syms:16) -> `view-canvas.md`
- `src/view/canvas/instruments.ts` (66L, in:1s/1t, out:1, syms:7) -> `view-canvas.md`
- `src/view/canvas/island-nature.ts` (409L, in:1s/0t, out:1, syms:7) -> `view-canvas.md`
- `src/view/canvas/landside.ts` (1719L, in:1s/0t, out:6, syms:46) -> `view-canvas.md`
- `src/view/canvas/lighting.ts` (16L, in:3s/1t, out:0, syms:4) -> `view-canvas.md`
- `src/view/canvas/map-symbols.ts` (457L, in:4s/1t, out:2, syms:10) -> `view-canvas.md`
- `src/view/canvas/map.ts` (482L, in:13s/2t, out:12, syms:26) -> `view-canvas.md`
- `src/view/canvas/Scope.tsx` (616L, in:3s/2t, out:16, syms:7) -> `view-canvas.md`
- `src/view/canvas/stands.ts` (1415L, in:2s/1t, out:11, syms:25) -> `view-canvas.md`
- `src/view/canvas/svg-atlas.ts` (170L, in:6s/0t, out:2, syms:10) -> `view-canvas.md`
- `src/view/canvas/taxiways.ts` (351L, in:2s/0t, out:10, syms:12) -> `view-canvas.md`
- `src/view/canvas/terminals.ts` (670L, in:1s/0t, out:9, syms:11) -> `view-canvas.md`
- `src/view/canvas/vehicle-debug.ts` (141L, in:0s/1t, out:3, syms:5) -> `view-canvas.md`
- `src/view/canvas/vehicle-models.ts` (1064L, in:3s/0t, out:2, syms:22) -> `view-canvas.md`
- `src/view/components/AirportMods.tsx` (81L, in:1s/0t, out:5, syms:1) -> `view-ui.md`
- `src/view/components/BudgetPanel.tsx` (65L, in:2s/0t, out:1, syms:3) -> `view-ui.md`
- `src/view/components/Chrome.tsx` (1101L, in:12s/4t, out:10, syms:26) -> `view-ui.md`
- `src/view/components/Debrief.tsx` (286L, in:1s/3t, out:4, syms:6) -> `view-ui.md`
- `src/view/components/Game.tsx` (1340L, in:1s/5t, out:22, syms:41) -> `view-ui.md`
- `src/view/components/WorkspaceStrips.tsx` (240L, in:1s/0t, out:3, syms:5) -> `view-ui.md`
- `src/view/ui/AirportCharts.tsx` (186L, in:1s/1t, out:1, syms:4) -> `view-ui.md`
- `src/view/ui/AirportProfileDialog.tsx` (438L, in:1s/1t, out:5, syms:4) -> `view-ui.md`
- `src/view/ui/AirportSchematicMap.tsx` (205L, in:1s/1t, out:1, syms:1) -> `view-ui.md`
- `src/view/ui/AlderActionConsole.tsx` (1072L, in:1s/2t, out:12, syms:18) -> `view-ui.md`
- `src/view/ui/AlderFindPalette.tsx` (169L, in:1s/0t, out:4, syms:4) -> `view-ui.md`
- `src/view/ui/AlderInspectors.tsx` (279L, in:1s/0t, out:4, syms:4) -> `view-ui.md`
- `src/view/ui/AlderLeftRail.tsx` (156L, in:1s/0t, out:4, syms:5) -> `view-ui.md`
- `src/view/ui/AlderRadarConsole.tsx` (73L, in:1s/0t, out:5, syms:2) -> `view-ui.md`
- `src/view/ui/AlderRadioConsole.tsx` (240L, in:1s/0t, out:6, syms:4) -> `view-ui.md`
- `src/view/ui/AlderSelect.tsx` (252L, in:6s/1t, out:1, syms:9) -> `view-ui.md`
- `src/view/ui/AlderStripRail.tsx` (595L, in:1s/1t, out:8, syms:8) -> `view-ui.md`
- `src/view/ui/AlderTimetableGrid.tsx` (498L, in:1s/0t, out:6, syms:13) -> `view-ui.md`
- `src/view/ui/AlderToolbar.tsx` (463L, in:1s/1t, out:8, syms:6) -> `view-ui.md`
- `src/view/ui/FlightControlWidgets.tsx` (314L, in:1s/1t, out:3, syms:4) -> `view-ui.md`
- `src/view/ui/primitives.tsx` (453L, in:10s/1t, out:3, syms:21) -> `view-ui.md`
- `src/view/ui/tokens.ts` (52L, in:5s/0t, out:0, syms:9) -> `view-ui.md`
