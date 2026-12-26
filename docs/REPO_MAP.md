# Fly from ALDER Repo Map (Master Index)

Auto-generated on demand by `npm run map` (`scripts/quality/build-repo-map.mjs`). Do not edit manually.
Workflow: read this index once -> pick row in Task Router -> run `npm run map -- --file <path>` or read shard -> open only target `:start-end` lines.

## Start Here (Architecture & Gotchas)
- Runtime flow: `src/main.tsx` -> `src/view/components/Game.tsx` -> `createSimulation()` (`src/model/index.ts`) -> `createAirportBrain()` (`src/model/brain/index.ts`) -> 5 live Tier-2 engines (`Airspace`, `Gate`, `Surface`, `Environment`, `ControlAndSafety`) + `flight-deck-flow`, `IGOM`, `winter-deicing`, `TCAS II v7.1`, `arrival-queue`, `meceRegistry` (13 descriptors / 53 slots), & 6 Saga Orchestrators -> read-only render in `src/view/canvas/Scope.tsx`.
- Default airport gotcha: `DEFAULT_AIRPORT_ID = 'ALDER'` in `src/model/airports/registry.ts` (both `ALDER` procedural layout and `EGLL` static `egll.json` are registered; `npm run validate:airports` validates `ALDER`).
- Scaffolding vs live: `src/model/engines/01-*`..`13-*` declare 13 MECE domain descriptors / 53 rate slots (without `tick` callbacks yet), while real gameplay runs in the live engines + directly wired helpers (`flight-deck-flow-sub`, `turnaround-igom-sub`, `vdgs-marshalling-sub`, `winter-deicing-sub`).
- Generated data: never hand-edit `src/model/data/egll.json`; regenerate with `npm run build:egll`.
- Hard guardrails: `src/model/` is DOM-free and deterministic (no `Math.random`/`Date.now`); `src/view/canvas/` is read-only on `SimState`; keep `src/model/index.ts` thin.
- Token trap: `src/view/styles/alder-v3.css` is `6216L` — check `docs/repo-map/styles.md` instead of reading the whole sheet.
- Standalone info pages: `architecture.html` (`src/pages/architecture.tsx`) & `privacy.html` (`src/pages/privacy.tsx`) read `src/controller/siteInfo.ts` and never import Rapier2D or the game canvas.
- Gate before done: `npm run guardrails && npm run typecheck && npm run validate:airports && npm test`.

## Task-to-File Router
| Task | Start here | Tests |
| :--- | :--- | :--- |
| Boot / sim kernel / orchestration | `src/main.tsx`, `src/model/index.ts`, `src/model/brain/index.ts` | `tests/engines/engines.test.ts` |
| MECE registry & saga orchestrators | `src/model/engines/mece-domains.ts`, `src/model/brain/engine-registry.ts`, `src/model/brain/orchestrator-registry.ts`, `src/model/engines/orchestrators/index.ts` | `tests/engines/mece-architecture.test.ts` |
| Commands / veto / shift loop | `src/model/engines/session-engine.ts`, `src/controller/core.ts` | `tests/legacy/sim.test.ts` |
| Taxi / rails / holds / fillets | `src/model/engines/surface-engine.ts`, `src/model/surface/rails.ts`, `src/model/surface/taxi-turn-fillet.ts`, `src/model/surface/blocker-diagnostics.ts` | `tests/legacy/cold-surface-control.test.ts`, `tests/realism/taxi-turn-fillet.test.ts` |
| Pushback / tug / GSE / people pools | `src/model/engines/gse-engine.ts`, `src/model/surface/gse-roles.ts`, `src/model/surface/gse-physics.ts`, `src/model/surface/people-flow.ts`, `src/model/surface/vehicle-kinematics.ts` | `tests/engines/gse-engine.test.ts`, `tests/realism/people-and-ground-ops.test.ts`, `tests/realism/ground-loop.test.ts` |
| Arrivals / queue / go-around | `src/model/engines/arrivals-engine.ts`, `src/model/ops/arrival-queue.ts`, `src/model/flight/arrival.ts`, `src/model/realism/cap413-arrivals.ts` | `tests/legacy/cold-arrivals.test.ts`, `tests/realism/arrival-queue.test.ts`, `tests/realism/egll-cap413-arrivals-100.test.ts` |
| Departures / flight deck / de-icing | `src/model/engines/departures-engine.ts`, `src/model/engines/airspace/index.ts`, `src/model/engines/01-airspace/flight-deck-flow-sub.ts`, `src/model/engines/08-airfield-integrity/winter-deicing-sub.ts` | `tests/ops/airborne-vectors.test.ts` |
| Stands / gates / jetbridges / IGOM | `src/model/engines/gate/index.ts`, `src/model/engines/gate/jetbridge-sub-engine.ts`, `src/model/engines/03-gate-turnaround/turnaround-igom-sub.ts`, `src/model/engines/03-gate-turnaround/vdgs-marshalling-sub.ts` | `tests/engines/gate-engine.test.ts` |
| Landside roads / shuttles / parking | `src/model/engines/landside-engine.ts`, `src/view/canvas/landside.ts`, `src/model/airports/alder/landside.ts`, `src/model/data/egll-landside-map.ts` | `tests/engines/landside-engine.test.ts` |
| Weather / wind / night shift | `src/model/engines/weather-engine.ts`, `src/model/flight/weather-instrument.ts`, `src/view/canvas/day-night.ts` | `tests/surface/cold-wind.test.ts`, `tests/ui/night-propagation.test.ts` |
| VHF radio / audio / comms | `src/model/engines/comms-engine.ts`, `src/controller/audio/vhf-radio.ts`, `src/controller/audio/audio.ts` | `tests/engines/vhf-radio.test.ts` |
| Safety / wake / incidents / TCAS | `src/model/engines/safety-engine.ts`, `src/model/brain/tcas.ts`, `src/model/flight/safety.ts` | `tests/legacy/ops-safety.test.ts`, `tests/realism/tcas.test.ts`, `tests/realism/physical-realism-guardrails.test.ts` |
| Timetable / schedules / init traffic | `src/model/ops/timetable.ts`, `src/model/ops/heathrow-schedule.ts`, `src/model/ops/init-traffic.ts` | `tests/ops/timetable.test.ts`, `tests/engines/init-traffic.test.ts` |
| Airports (ALDER default & EGLL) | `src/model/airports/registry.ts`, `src/model/airports/alder/graph-builder.ts`, `src/model/airports/egll/index.ts`, `src/controller/airport/validate.ts` | `tests/airports/alder-estuary.test.ts` |
| Rapier physics / plane brain | `src/model/brain/physics-world.ts`, `src/model/brain/plane-brain.ts` | `tests/engines/rapier-physics.test.ts`, `tests/realism/plane-brain.test.ts` |
| Canvas scope / stands / models | `src/view/canvas/Scope.tsx`, `src/view/canvas/map.ts`, `src/view/canvas/stands.ts`, `src/view/canvas/taxiways.ts`, `src/view/canvas/terminals.ts`, `src/view/canvas/aircraft-models.ts`, `src/view/canvas/vehicle-models.ts` | `tests/view/alder-visual-invariants.test.ts` |
| HUD / strips / toolbar / console | `src/view/components/Game.tsx`, `src/view/components/Chrome.tsx`, `src/view/ui/AlderActionConsole.tsx`, `src/view/ui/AlderStripRail.tsx`, `src/view/ui/AlderToolbar.tsx` | `tests/ui/ui-compliance.test.tsx`, `tests/ui/action-console-ux.test.tsx` |
| Architecture & privacy info pages | `src/pages/architecture.tsx`, `src/pages/privacy.tsx`, `src/controller/siteInfo.ts`, `src/view/styles/info-pages.css` | `tests/ui/info-pages.test.tsx` |
| Styles / layout / tokens | `src/view/styles/alder-v3.css`, `src/view/styles/workstation.css`, `src/view/styles/airport-profile.css`, `src/view/ui/tokens.ts` | `tests/ui/ui-compliance.test.tsx` |
| Save / URL state / preferences | `src/controller/core.ts`, `src/controller/urlState.ts` | `tests/engines/save-restore.test.ts`, `tests/controller/url-state.test.ts` |

## On-Demand Commands
- Rebuild full map: `npm run map`
- Check if stale: `npm run map -- --check`
- Inspect one file live: `npm run map -- --file src/model/engines/surface-engine.ts`
- Search all shards: `npm run map -- --find <term>`

Totals: 179 TS/TSX (52748L, 2068 mapped entries), 9 CSS, 4 JSON, 25 scripts, 94 tests.

## Detailed Shards
| Shard | Lines | Size | Covers |
| :--- | ---: | ---: | :--- |
| `docs/repo-map/controller.md` | 291 | 20.0 KB | Controller & App Entry (`src/controller/`, `src/main.tsx`, `src/offline.ts`) |
| `docs/repo-map/model-core.md` | 434 | 40.2 KB | Model Core (`src/model/index.ts`, `types.ts`, `airports/`, `brain/`) |
| `docs/repo-map/model-engines.md` | 599 | 42.3 KB | Model Engines (`src/model/engines/`) |
| `docs/repo-map/model-domain.md` | 526 | 42.1 KB | Model Domain (`src/model/flight/`, `ops/`, `surface/`, `data/*.ts`) |
| `docs/repo-map/model-realism.md` | 432 | 32.2 KB | Model Realism Modules (`src/model/realism/`) |
| `docs/repo-map/view-canvas.md` | 359 | 29.3 KB | View Canvas & Assets (`src/view/canvas/`, `src/view/assets/`) |
| `docs/repo-map/view-ui.md` | 416 | 28.0 KB | View Components, UI & Pages (`src/view/components/`, `src/view/ui/`, `src/pages/`) |
| `docs/repo-map/styles.md` | 146 | 7.6 KB | Stylesheets (`src/view/styles/`) |
| `docs/repo-map/data-scripts.md` | 266 | 11.7 KB | JSON Data & Tooling Scripts (`src/**/*.json`, `scripts/`) |
| `docs/repo-map/tests.md` | 1051 | 80.5 KB | Test Suites (`tests/`) |

## Hotspots
- Top fan-in (src+tests): `src/model/types.ts`(94s/17t), `src/model/index.ts`(4s/73t), `src/controller/core.ts`(25s/30t), `src/model/flight/physics.ts`(33s/14t), `src/model/airports/alder/fleet.ts`(20s/3t), `src/model/engines/context.ts`(22s/0t), `src/model/airports/index.ts`(17s/3t), `src/model/surface/rails.ts`(14s/5t), `src/view/components/Chrome.tsx`(13s/5t), `src/view/canvas/map.ts`(14s/2t), `src/model/brain/engine-registry.ts`(14s/0t), `src/view/canvas/day-night.ts`(11s/3t), `src/model/brain/tcas.ts`(11s/2t), `src/model/ops/timetable.ts`(12s/1t), `src/model/ops/arrival-queue.ts`(9s/3t), `src/view/ui/primitives.tsx`(11s/1t), `src/model/brain/event-bus.ts`(10s/1t), `src/model/airports/types.ts`(10s/0t)
- Largest files: `src/model/engines/surface-engine.ts`(1933L/49sym), `src/view/components/Game.tsx`(1755L/51sym), `src/view/canvas/landside.ts`(1719L/46sym), `src/view/canvas/stands.ts`(1539L/25sym), `src/model/engines/session-engine.ts`(1447L/32sym), `src/model/engines/gse-engine.ts`(1276L/35sym), `src/view/components/Chrome.tsx`(1255L/29sym), `src/model/data/egll-landside-map.ts`(1181L/25sym), `src/model/engines/landside-engine.ts`(1175L/38sym), `src/view/ui/AlderActionConsole.tsx`(1131L/18sym), `src/view/canvas/vehicle-models.ts`(1091L/23sym), `src/model/engines/arrivals-engine.ts`(983L/16sym), `src/model/data/egll-airfield-map.ts`(934L/34sym), `src/view/canvas/aircraft-models.ts`(921L/5sym), `src/model/surface/vehicle-kinematics.ts`(873L/28sym)
- Densest symbol files: `src/model/realism/cap413-arrivals.ts`(86sym/628L), `src/model/types.ts`(66sym/402L), `src/controller/core.ts`(61sym/432L), `src/view/components/Game.tsx`(51sym/1755L), `src/model/engines/surface-engine.ts`(49sym/1933L), `src/view/canvas/landside.ts`(46sym/1719L), `src/controller/urlState.ts`(42sym/495L), `src/model/realism/atc-airspace.ts`(42sym/399L), `src/model/engines/landside-engine.ts`(38sym/1175L), `src/model/ops/timetable.ts`(36sym/779L), `src/model/engines/gse-engine.ts`(35sym/1276L), `src/model/data/egll-airfield-map.ts`(34sym/934L)

## Source File Manifest
Format: `path` (LOC, in:src/tests, out:imports, syms:N) -> `shard`

- `src/controller/airport/airport.ts` (36L, in:3s/1t, out:2, syms:4) -> `controller.md`
- `src/controller/airport/validate.ts` (313L, in:1s/2t, out:2, syms:11) -> `controller.md`
- `src/controller/audio/audio.ts` (113L, in:3s/0t, out:3, syms:7) -> `controller.md`
- `src/controller/audio/vhf-radio.ts` (356L, in:1s/1t, out:0, syms:17) -> `controller.md`
- `src/controller/aviationGlossary.ts` (93L, in:4s/1t, out:1, syms:6) -> `controller.md`
- `src/controller/core.ts` (432L, in:25s/30t, out:6, syms:61) -> `controller.md`
- `src/controller/secureSave.ts` (367L, in:2s/1t, out:1, syms:30) -> `controller.md`
- `src/controller/siteInfo.ts` (354L, in:6s/1t, out:0, syms:20) -> `controller.md`
- `src/controller/telemetry/frameBudget.ts` (20L, in:3s/1t, out:0, syms:4) -> `controller.md`
- `src/controller/telemetry/metrics.ts` (13L, in:2s/1t, out:1, syms:1) -> `controller.md`
- `src/controller/telemetry/metrics.worker.ts` (3L, in:0s/0t, out:1, syms:0) -> `controller.md`
- `src/controller/urlState.ts` (495L, in:2s/2t, out:1, syms:42) -> `controller.md`
- `src/main.tsx` (330L, in:0s/0t, out:10, syms:13) -> `controller.md`
- `src/model/airports/alder/fixtures.ts` (27L, in:3s/0t, out:2, syms:2) -> `model-core.md`
- `src/model/airports/alder/fleet.ts` (59L, in:20s/3t, out:2, syms:6) -> `model-core.md`
- `src/model/airports/alder/graph-builder.ts` (535L, in:1s/0t, out:5, syms:10) -> `model-core.md`
- `src/model/airports/alder/index.ts` (276L, in:1s/3t, out:12, syms:20) -> `model-core.md`
- `src/model/airports/alder/landside.ts` (170L, in:1s/1t, out:2, syms:3) -> `model-core.md`
- `src/model/airports/alder/layout.ts` (67L, in:7s/1t, out:1, syms:12) -> `model-core.md`
- `src/model/airports/alder/procedures.ts` (60L, in:4s/2t, out:1, syms:5) -> `model-core.md`
- `src/model/airports/alder/stands.ts` (265L, in:2s/2t, out:0, syms:7) -> `model-core.md`
- `src/model/airports/alder/surfaceMaterials.ts` (91L, in:7s/0t, out:1, syms:4) -> `model-core.md`
- `src/model/airports/defaults.ts` (182L, in:4s/0t, out:2, syms:8) -> `model-core.md`
- `src/model/airports/egll/index.ts` (191L, in:0s/0t, out:6, syms:3) -> `model-core.md`
- `src/model/airports/index.ts` (12L, in:17s/3t, out:5, syms:5) -> `model-core.md`
- `src/model/airports/profile.ts` (664L, in:3s/0t, out:7, syms:29) -> `model-core.md`
- `src/model/airports/registry.ts` (80L, in:1s/0t, out:1, syms:8) -> `model-core.md`
- `src/model/airports/types.ts` (181L, in:10s/0t, out:3, syms:17) -> `model-core.md`
- `src/model/brain/context.ts` (3L, in:0s/0t, out:2, syms:2) -> `model-core.md`
- `src/model/brain/engine-registry.ts` (70L, in:14s/0t, out:0, syms:6) -> `model-core.md`
- `src/model/brain/event-bus.ts` (103L, in:10s/1t, out:1, syms:6) -> `model-core.md`
- `src/model/brain/index.ts` (289L, in:1s/0t, out:20, syms:4) -> `model-core.md`
- `src/model/brain/orchestrator-registry.ts` (63L, in:7s/0t, out:2, syms:3) -> `model-core.md`
- `src/model/brain/physics-world.ts` (418L, in:4s/2t, out:3, syms:12) -> `model-core.md`
- `src/model/brain/plane-brain.ts` (317L, in:2s/1t, out:6, syms:11) -> `model-core.md`
- `src/model/brain/realism-enforcer.ts` (114L, in:2s/0t, out:3, syms:4) -> `model-core.md`
- `src/model/brain/tcas.ts` (504L, in:11s/2t, out:3, syms:30) -> `model-core.md`
- `src/model/data/aircraft-doors.ts` (130L, in:4s/1t, out:0, syms:7) -> `model-domain.md`
- `src/model/data/airlines.ts` (108L, in:2s/1t, out:0, syms:4) -> `model-domain.md`
- `src/model/data/egll-airfield-map.ts` (934L, in:5s/1t, out:1, syms:34) -> `model-domain.md`
- `src/model/data/egll-landside-map.ts` (1181L, in:4s/0t, out:1, syms:25) -> `model-domain.md`
- `src/model/engines/01-airspace/flight-deck-flow-sub.ts` (102L, in:1s/2t, out:3, syms:4) -> `model-engines.md`
- `src/model/engines/01-airspace/index.ts` (22L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/02-surface/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/03-gate-turnaround/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/03-gate-turnaround/turnaround-igom-sub.ts` (258L, in:2s/1t, out:2, syms:8) -> `model-engines.md`
- `src/model/engines/03-gate-turnaround/vdgs-marshalling-sub.ts` (58L, in:1s/1t, out:1, syms:2) -> `model-engines.md`
- `src/model/engines/04-passenger-terminal/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/05-baggage-cargo/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/06-landside/index.ts` (17L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/07-maintenance/index.ts` (17L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/08-airfield-integrity/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/08-airfield-integrity/winter-deicing-sub.ts` (168L, in:3s/2t, out:2, syms:10) -> `model-engines.md`
- `src/model/engines/09-infrastructure-utilities/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/10-weather-environment/index.ts` (17L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/11-aviation-security/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/12-emergency-arff/index.ts` (18L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/13-apoc-governance/index.ts` (19L, in:1s/0t, out:1, syms:1) -> `model-engines.md`
- `src/model/engines/airport-ops-engine.ts` (308L, in:1s/0t, out:11, syms:10) -> `model-engines.md`
- `src/model/engines/airspace/index.ts` (26L, in:2s/0t, out:3, syms:2) -> `model-engines.md`
- `src/model/engines/arrivals-engine.ts` (983L, in:2s/0t, out:14, syms:16) -> `model-engines.md`
- `src/model/engines/comms-engine.ts` (157L, in:2s/0t, out:4, syms:8) -> `model-engines.md`
- `src/model/engines/context.ts` (415L, in:22s/0t, out:11, syms:34) -> `model-engines.md`
- `src/model/engines/control/index.ts` (31L, in:2s/0t, out:4, syms:2) -> `model-engines.md`
- `src/model/engines/departures-engine.ts` (261L, in:2s/0t, out:9, syms:9) -> `model-engines.md`
- `src/model/engines/environment/index.ts` (51L, in:2s/0t, out:3, syms:2) -> `model-engines.md`
- `src/model/engines/flight-trace-engine.ts` (187L, in:4s/1t, out:1, syms:12) -> `model-engines.md`
- `src/model/engines/gate/index.ts` (32L, in:2s/0t, out:4, syms:1) -> `model-engines.md`
- `src/model/engines/gate/jetbridge-sub-engine.ts` (267L, in:1s/0t, out:4, syms:9) -> `model-engines.md`
- `src/model/engines/gate/stand-allocation-sub-engine.ts` (47L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/gate/turnaround-sub-engine.ts` (56L, in:1s/0t, out:2, syms:1) -> `model-engines.md`
- `src/model/engines/gse-engine.ts` (1276L, in:3s/2t, out:14, syms:35) -> `model-engines.md`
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
- `src/model/engines/safety-engine.ts` (433L, in:2s/0t, out:10, syms:19) -> `model-engines.md`
- `src/model/engines/session-engine.ts` (1447L, in:2s/0t, out:21, syms:32) -> `model-engines.md`
- `src/model/engines/surface/index.ts` (43L, in:2s/0t, out:5, syms:2) -> `model-engines.md`
- `src/model/engines/surface-engine.ts` (1933L, in:2s/0t, out:15, syms:49) -> `model-engines.md`
- `src/model/engines/weather-engine.ts` (392L, in:3s/0t, out:7, syms:13) -> `model-engines.md`
- `src/model/flight/arrival.ts` (33L, in:3s/1t, out:2, syms:5) -> `model-domain.md`
- `src/model/flight/envelope.ts` (145L, in:4s/2t, out:2, syms:10) -> `model-domain.md`
- `src/model/flight/physics.ts` (80L, in:33s/14t, out:4, syms:32) -> `model-domain.md`
- `src/model/flight/safety.ts` (71L, in:2s/2t, out:2, syms:8) -> `model-domain.md`
- `src/model/flight/weather-instrument.ts` (24L, in:3s/1t, out:1, syms:3) -> `model-domain.md`
- `src/model/index.ts` (22L, in:4s/73t, out:7, syms:9) -> `model-core.md`
- `src/model/ops/arrival-prep.ts` (115L, in:2s/1t, out:5, syms:4) -> `model-domain.md`
- `src/model/ops/arrival-queue.ts` (412L, in:9s/3t, out:4, syms:23) -> `model-domain.md`
- `src/model/ops/exercise.ts` (24L, in:2s/0t, out:1, syms:1) -> `model-domain.md`
- `src/model/ops/heathrow-schedule.ts` (147L, in:1s/1t, out:0, syms:6) -> `model-domain.md`
- `src/model/ops/init-traffic.ts` (24L, in:2s/1t, out:1, syms:2) -> `model-domain.md`
- `src/model/ops/operations.ts` (128L, in:6s/2t, out:2, syms:10) -> `model-domain.md`
- `src/model/ops/planning.ts` (159L, in:6s/0t, out:2, syms:10) -> `model-domain.md`
- `src/model/ops/timetable.ts` (779L, in:12s/1t, out:3, syms:36) -> `model-domain.md`
- `src/model/ops/tutorial.ts` (430L, in:6s/1t, out:3, syms:13) -> `model-domain.md`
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
- `src/model/surface/airside.ts` (186L, in:7s/3t, out:1, syms:10) -> `model-domain.md`
- `src/model/surface/blocker-diagnostics.ts` (254L, in:0s/1t, out:3, syms:6) -> `model-domain.md`
- `src/model/surface/exit-availability.ts` (33L, in:4s/1t, out:3, syms:2) -> `model-domain.md`
- `src/model/surface/gse-physics.ts` (247L, in:1s/1t, out:3, syms:17) -> `model-domain.md`
- `src/model/surface/gse-roles.ts` (708L, in:6s/1t, out:1, syms:17) -> `model-domain.md`
- `src/model/surface/people-flow.ts` (295L, in:2s/1t, out:4, syms:11) -> `model-domain.md`
- `src/model/surface/rails.ts` (190L, in:14s/5t, out:1, syms:10) -> `model-domain.md`
- `src/model/surface/ramp.ts` (55L, in:8s/2t, out:2, syms:8) -> `model-domain.md`
- `src/model/surface/surface-control.ts` (38L, in:4s/1t, out:2, syms:7) -> `model-domain.md`
- `src/model/surface/taxi-turn-fillet.ts` (146L, in:2s/1t, out:2, syms:5) -> `model-domain.md`
- `src/model/surface/vehicle-kinematics.ts` (873L, in:2s/2t, out:3, syms:28) -> `model-domain.md`
- `src/model/types.ts` (402L, in:94s/17t, out:0, syms:66) -> `model-core.md`
- `src/offline.ts` (9L, in:0s/0t, out:0, syms:0) -> `controller.md`
- `src/pages/architecture.tsx` (583L, in:0s/1t, out:2, syms:2) -> `view-ui.md`
- `src/pages/features.tsx` (417L, in:0s/1t, out:3, syms:5) -> `view-ui.md`
- `src/pages/guide-diagrams.tsx` (568L, in:1s/0t, out:0, syms:5) -> `view-ui.md`
- `src/pages/how-to-play.tsx` (580L, in:0s/1t, out:3, syms:8) -> `view-ui.md`
- `src/pages/InfoDocLayout.tsx` (221L, in:4s/0t, out:1, syms:9) -> `view-ui.md`
- `src/pages/privacy.tsx` (329L, in:0s/1t, out:2, syms:3) -> `view-ui.md`
- `src/view/assets/fleetShowcase.ts` (119L, in:1s/0t, out:0, syms:9) -> `view-canvas.md`
- `src/view/assets/manifest.ts` (747L, in:1s/1t, out:0, syms:5) -> `view-canvas.md`
- `src/view/assets/registry.ts` (40L, in:2s/2t, out:1, syms:4) -> `view-canvas.md`
- `src/view/canvas/aircraft-models.ts` (921L, in:1s/1t, out:5, syms:5) -> `view-canvas.md`
- `src/view/canvas/airside.ts` (691L, in:1s/1t, out:11, syms:8) -> `view-canvas.md`
- `src/view/canvas/day-night.ts` (323L, in:11s/3t, out:0, syms:16) -> `view-canvas.md`
- `src/view/canvas/instruments.ts` (66L, in:1s/1t, out:1, syms:7) -> `view-canvas.md`
- `src/view/canvas/island-nature.ts` (409L, in:1s/0t, out:1, syms:7) -> `view-canvas.md`
- `src/view/canvas/landside.ts` (1719L, in:1s/0t, out:6, syms:46) -> `view-canvas.md`
- `src/view/canvas/lighting.ts` (16L, in:3s/1t, out:0, syms:4) -> `view-canvas.md`
- `src/view/canvas/map-symbols.ts` (457L, in:4s/1t, out:2, syms:10) -> `view-canvas.md`
- `src/view/canvas/map.ts` (482L, in:14s/2t, out:12, syms:26) -> `view-canvas.md`
- `src/view/canvas/people.ts` (113L, in:1s/1t, out:4, syms:2) -> `view-canvas.md`
- `src/view/canvas/Scope.tsx` (653L, in:3s/2t, out:20, syms:7) -> `view-canvas.md`
- `src/view/canvas/stands.ts` (1539L, in:2s/1t, out:11, syms:25) -> `view-canvas.md`
- `src/view/canvas/svg-atlas.ts` (220L, in:6s/0t, out:2, syms:14) -> `view-canvas.md`
- `src/view/canvas/taxiways.ts` (351L, in:2s/0t, out:10, syms:12) -> `view-canvas.md`
- `src/view/canvas/terminals.ts` (719L, in:1s/0t, out:9, syms:11) -> `view-canvas.md`
- `src/view/canvas/vehicle-debug.ts` (141L, in:0s/1t, out:3, syms:5) -> `view-canvas.md`
- `src/view/canvas/vehicle-models.ts` (1091L, in:3s/0t, out:2, syms:23) -> `view-canvas.md`
- `src/view/components/AirportMods.tsx` (81L, in:1s/0t, out:5, syms:1) -> `view-ui.md`
- `src/view/components/BudgetPanel.tsx` (65L, in:2s/0t, out:1, syms:3) -> `view-ui.md`
- `src/view/components/Chrome.tsx` (1255L, in:13s/5t, out:12, syms:29) -> `view-ui.md`
- `src/view/components/Debrief.tsx` (286L, in:1s/3t, out:4, syms:6) -> `view-ui.md`
- `src/view/components/Game.tsx` (1755L, in:1s/7t, out:25, syms:51) -> `view-ui.md`
- `src/view/components/WorkspaceStrips.tsx` (240L, in:1s/0t, out:3, syms:5) -> `view-ui.md`
- `src/view/ui/AirportCharts.tsx` (186L, in:1s/1t, out:1, syms:4) -> `view-ui.md`
- `src/view/ui/AirportProfileDialog.tsx` (438L, in:1s/1t, out:5, syms:4) -> `view-ui.md`
- `src/view/ui/AirportSchematicMap.tsx` (205L, in:1s/1t, out:1, syms:1) -> `view-ui.md`
- `src/view/ui/AlderActionConsole.tsx` (1131L, in:1s/2t, out:15, syms:18) -> `view-ui.md`
- `src/view/ui/AlderFindPalette.tsx` (169L, in:1s/0t, out:4, syms:4) -> `view-ui.md`
- `src/view/ui/AlderInspectors.tsx` (299L, in:1s/0t, out:6, syms:4) -> `view-ui.md`
- `src/view/ui/AlderLeftPane.tsx` (77L, in:1s/0t, out:3, syms:2) -> `view-ui.md`
- `src/view/ui/AlderLeftRail.tsx` (187L, in:1s/0t, out:4, syms:6) -> `view-ui.md`
- `src/view/ui/AlderRadarConsole.tsx` (73L, in:1s/0t, out:5, syms:2) -> `view-ui.md`
- `src/view/ui/AlderRadioConsole.tsx` (240L, in:1s/0t, out:6, syms:4) -> `view-ui.md`
- `src/view/ui/AlderSelect.tsx` (252L, in:6s/1t, out:1, syms:9) -> `view-ui.md`
- `src/view/ui/AlderStripRail.tsx` (605L, in:1s/2t, out:11, syms:8) -> `view-ui.md`
- `src/view/ui/AlderTimetableGrid.tsx` (498L, in:1s/0t, out:6, syms:13) -> `view-ui.md`
- `src/view/ui/AlderToolbar.tsx` (505L, in:1s/1t, out:9, syms:6) -> `view-ui.md`
- `src/view/ui/ArrivalQueuePanel.tsx` (127L, in:1s/2t, out:5, syms:3) -> `view-ui.md`
- `src/view/ui/FlightControlWidgets.tsx` (316L, in:1s/1t, out:3, syms:4) -> `view-ui.md`
- `src/view/ui/primitives.tsx` (453L, in:11s/1t, out:3, syms:21) -> `view-ui.md`
- `src/view/ui/tokens.ts` (54L, in:5s/0t, out:0, syms:11) -> `view-ui.md`
