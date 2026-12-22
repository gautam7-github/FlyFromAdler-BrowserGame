# Alder Estuary International (`ALDER`) — Implementation Status (`M01`–`M64`)

**Decision implemented:** `ALDER` (fictional coastal transfer hub, schema `alder-v1.0.0`) is the **sole** playable airport (`DEFAULT_AIRPORT_ID = 'ALDER'`; `EGLL` removed from registry, runtime, and production bundle). The current brief is [Alder-Estuary-Tower-and-Ground-Handoff.md](../Alder-Estuary-Tower-and-Ground-Handoff.md) (supersedes the earlier builder handoff). All coordinates, procedures, and capacities are fictional game data — not real aviation charts or regulatory designs.

## New Package (`src/model/airports/alder/`)
- [layout.ts](../../src/model/airports/alder/layout.ts) — `8,400 × 5,600 m` grid, reversible `alderToWorld` / `worldToAlder` transforms, `variation: +10° E` (`+X` = `080° mag`), `ALDER_SCHEMA_VERSION`, `fnv1aHex` layout hash.
- [stands.ts](../../src/model/airports/alder/stands.ts) — Full 72-position masterplan inventory (`52` contact + `12` remote + `8` cargo); Greybox v1 enables `23` (`A01–A14`, `B01–B03/B10–B12`, `C01` Code F contact gate, `R01`, `F01` Code F cargo).
- [procedures.ts](../../src/model/airports/alder/procedures.ts) — Fictional SIDs (`ESTRY`, `TIDAL`, `REEDY`, `GULLS`, `MARSH`, `SHORE`, `BEACN`) and runway role resolver (`08L`/`08R` or `26R`/`26L`, maintenance south mixed mode).
- [fleet.ts](../../src/model/airports/alder/fleet.ts) — Coastal transfer-hub carrier mix using valid `aircraft.json` keys (`E75L` fixed from `E195`).
- [landside.ts](../../src/model/airports/alder/landside.ts) — Tide Hall headhouse, arrivals/departures curb lanes, southeast cargo approach, and isolated `zLayer: -1` underground shuttle spine (`ALDER_UNDERGROUND_SHUTTLE`).
- [surfaceMaterials.ts](../../src/model/airports/alder/surfaceMaterials.ts) — 4 material families & architectural styles for Piers A/B/C and East Cargo.
- [fixtures.ts](../../src/model/airports/alder/fixtures.ts) — 10 portable camera presets (`overview`, `approach08L/26R`, `pierA/B/C`, `westRemote`, `eastCargo`, `tideHall`, `estuary`).
- [graph-builder.ts](../../src/model/airports/alder/graph-builder.ts) — Deterministic generator producing `4` runway ends, `189` nodes, `419` directed edges, crossing-free infield collector rings (`N1/N2/S1/S2` + West/East Links + 3 Feeders), `≥ 220 m` exit tail clearance, exact Simpson Bezier pushback arcs.
- [index.ts](../../src/model/airports/alder/index.ts) — `defineAirport` module including coastal estuary/marsh/rail `visuals.surroundings`.

## Shared Engine Generality Fixes
- [timetable.ts](../../src/model/ops/timetable.ts) & [TimetablePanel.tsx](../../src/view/components/TimetablePanel.tsx) — Authoritative seeded future timetable populated at tick 0 with zero live aircraft, covering `C172`, `C510`, `AT76`, `E190`, `A320`, `B738`, `A359`, `B77W`, `A388` (`C01`), and `B748` (`F01`), midnight rollover (`+1D`), go-around/diversion/cancellation cascades, rotation links, UTC/Local toggle, and Stand/Runway milestone comparison.
- [validate.ts](../../src/controller/airport/validate.ts) — Dynamic flow plans & active directions derived from `data.strips` (no hardcoded `27R/27L/09R/09L`).
- [exit-availability.ts](../../src/model/surface/exit-availability.ts) & [surface-engine.ts](../../src/model/engines/surface-engine.ts) — Removed `:out`-only exit-node assumption; falls back to matching `RWY_EXIT` by `runway` + `name`.
- [session-engine.ts](../../src/model/engines/session-engine.ts) — Cross-airport & `layoutHash` save isolation (`M06`), airport-agnostic tower callsign (`M01`/`M02`).
- [airport-ops-engine.ts](../../src/model/engines/airport-ops-engine.ts) & [arrivals-engine.ts](../../src/model/engines/arrivals-engine.ts) — Airport-agnostic Ground & Approach callsigns.
- [landside-engine.ts](../../src/model/engines/landside-engine.ts) — Guarded empty `pedestrianWalks` array so greybox landside packs never crash.
- [Game.tsx](../../src/view/components/Game.tsx) & [WorkstationDocks.tsx](../../src/view/components/WorkstationDocks.tsx) — Airport-agnostic empty-opening & standby comms labels (removed hardcoded `Heathrow` / `118.505`).

## Acceptance Status (`M01`–`M64`)
| Range | Status | Evidence / Notes |
|---|---|---|
| **M01–M07** | **Fixed / Pass** | Verified in [alder-estuary.test.ts](../../tests/airports/alder-estuary.test.ts): default `ALDER`, zero Heathrow callsigns/IDs, reversible grid transform, cold start (`traffic: 1`), `EGLL`/`ALDER` save isolation, deterministic `layoutHash`. |
| **M08** | **Partial** | 10 preset coordinates authored in [fixtures.ts](../../src/model/airports/alder/fixtures.ts); UI preset switcher wiring open. |
| **M09–M16** | **Fixed / Pass** | `validateAirport()` returns `0` errors for both `ALDER` (`4` ends, `189` nodes, `419` edges) and `EGLL` (`4` ends, `787` nodes, `1439` edges); crossing-free `08`/`26` routes & independent West/East link closure proven. |
| **M17–M19** | **Partial / Open** | Dynamic closure rerouting & staging pockets at pier mouths remain open. |
| **M20–M21** | **Fixed / Pass** | Underground shuttle isolated on `zLayer: -1` (zero graph joins); 72-stand inventory authored (`52+12+8`), `22` enabled in Greybox v1. |
| **M22–M24** | **Fixed / Pass** | Full same-airframe `ALDER` cycle (`cold 08L → tail-clear → Tower→Ground → stand → real tug → South 08R → Ground→Tower`, zero crossings) passes in [alder-estuary.test.ts](../../tests/airports/alder-estuary.test.ts). Overlapping MARS stand exclusivity (`M23`) open. |
| **M25–M36** | **Open** | Phase 2–4: full Pier B/C/R/F activation, overlap-free per-family GSE pockets, bespoke architectural roofs (Tide Hall glass vaults, Northlight, Lantern, Breakwater, Beacon tower sightlines, cargo docks, RFFS yard, cutaways). |
| **M37** | **Partial** | Data model isolates `ALDER_UNDERGROUND_SHUTTLE` on `zLayer: -1`; live animated shuttle trains open. |
| **M38–M44** | **Open** | Detailed headhouse curb stack, SE cargo approach routing, West/East de-ice pads, stormwater drainage, expansion plots. |
| **M45–M52** | **Partial / Open** | 4 material families & pier styles authored in [surfaceMaterials.ts](../../src/model/airports/alder/surfaceMaterials.ts); bespoke Alder SVG kit, dynamic wet/weather shading pass, monochrome legibility check, and wayfinding layer open. |
| **M53–M60** | **Open / Not Run** | Dual Tower/Ground desk UI split, guided scenarios, viewer cutaway route, in-game overview page. |
| **M61** | **Pass (core)** | `npm run validate:airports` validates both `ALDER` and `EGLL` with `0` errors. Malformed-fixture negative tests & building-overlap auditor open. |
| **M62–M63** | **Not Run** | Paired benchmark suite (`08/26`, fog, blocked apron mouth, finite GSE) & dawn/day/wet dusk/night/fog browser captures not yet run. |
| **M64** | **Partial** | `guardrails`, `typecheck`, `validate:airports`, `test`, `build`, `verify:build` verified; standalone package & private preview sign-off open. |

## Next Milestones (Not Yet Built)
1. Live browser verification & visual capture pass of `ALDER` day/dusk/night/fog greybox views (plus checking `WorkstationDocks.tsx` brand logo / Start Menu copy for `aeroHeathrow` branding still present on the chrome).
2. Expand Greybox v1 → full Pier B/C, `R02–R12`, `F02–F08`, de-ice pads, and bespoke Tide Hall / Northlight / Lantern / Breakwater SVG architecture.
3. Add negative malformed-geometry tests for `M61` and paired seeded benchmark (`M62`).
