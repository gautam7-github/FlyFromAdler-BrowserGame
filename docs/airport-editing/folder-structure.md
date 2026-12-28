# Airport Model Folder Structure

Back to [Airport Editing hub](../AIRPORT_EDITING.md).

## `src/model/airports/`

```text
src/model/airports/
├── index.ts                  # Public barrel; registers built-in ADLER on startup
├── types.ts                  # AirportModule, airside, traffic, runway and route types
├── layout-types.ts           # Landside map + service-road + support-building types
├── registry.ts               # Runtime AirportRegistry (register/get/list/unregister)
├── defaults.ts               # defineAirport() generic defaults + fallback helpers
├── profile.ts                # Airport profile/weather/traffic analysis helpers
│
├── shared/                   # Airport-agnostic rules reused by engines and packs
│   ├── aircraft-rules.ts     # HELI_TYPES, isHeliType(), preferredStandSizeFor()
│   └── airside-defaults.ts   # Bay slots, apron checks, service-road router, nearestSafeY
│
├── template/                 # Pure Airport Template Pack v1 engine (DOM-free, deterministic)
│   ├── index.ts              # Re-exports parse/validate/build/hash/types/layout
│   ├── types.ts              # Manifest, shard, pack and bundle interfaces
│   ├── layout.ts             # Canonical pack folder/file layout (required + optional shards)
│   ├── parse.ts              # Safe JSON parsing, canonical path checks, size/depth/label limits
│   ├── validate.ts           # Schema, graph geometry, runway roles, caps, layout hash
│   ├── hash.ts               # Deterministic FNV-1a layout hash (computeLayoutHash)
│   └── build.ts              # buildAirportFromTemplate() -> defineAirport() module
│
└── adler/                    # Built-in ADLER airport (pack + compat shims + visuals)
    ├── index.ts              # Public ADLER exports barrel
    ├── pack/                 # Declarative Airport Template Pack v1 (single source of truth)
    │   ├── index.ts          # Barrel re-exporting pack.ts
    │   ├── pack.ts           # Imports JSON shards, builds adlerAirport/adlerTemplatePack
    │   ├── airport.json      # Manifest: meta + dataset identity + canonical file map
    │   ├── airfield/         # Required folder: runway and surface shards
    │   │   ├── runways.json  # Runway strips, ends, holds, exits, ILS data
    │   │   ├── graph.json    # 613 surface nodes, 1192 directed edges, standMeta
    │   │   └── airside.json  # Hangars, facilities, service roads, exclusion zones, baySlot
    │   ├── operations/       # Operational shards
    │   │   ├── procedures.json # SIDs, arrival fixes, runway roles
    │   │   ├── traffic.json  # Carriers, default carrier, stand-affinity rules
    │   │   └── routes.json   # Route port catalogue
    │   ├── landside/
    │   │   └── landside.json # Landside map pack
    │   └── visuals/
    │       └── visuals.json  # Pier styles + surroundings
    ├── compat/               # Compatibility shims derived from the built pack
    │   ├── stands.ts         # ADLER_AUTHORED_STANDS + inventory counts derived from pack
    │   ├── procedures.ts     # ADLER_ARRIVAL_FIXES / ADLER_SIDS / role resolver shims
    │   ├── fleet.ts          # ADLER_CARRIERS / pickAdlerFlight / affinity shim
    │   ├── routes.ts         # ADLER_ROUTE_CATALOGUE shim
    │   └── landside.ts       # ADLER_LANDSIDE_MAP / underground shuttle shim
    └── visuals/              # Static visual/grid compatibility constants
        ├── layout.ts         # Grid/origin/schema/elevation/ARP constants + coordinate transforms
        ├── surfaceMaterials.ts # ADLER pier/roof/surface material visual constants
        └── fixtures.ts       # ADLER camera/grid visual fixtures
```

## Responsibilities

| Folder / file | Responsibility | Edit when… |
| :--- | :--- | :--- |
| `template/` | Generic pack loader, validator, layout hash, module builder. Must stay airport-agnostic, DOM-free, deterministic. | You need a new validated schema field or generic build behavior. |
| `shared/` | Helpers shared by template packs and engines. Must not hardcode airport IDs. | You need a reusable aircraft/airside rule for all airports. |
| `adler/pack/` | The built-in ADLER declarative pack (`airport.json`, `airfield/*.json`, `operations/*.json`, `landside/landside.json`, `visuals/visuals.json`, `pack.ts`), the single source of truth for ADLER data. | You are editing ADLER airport data, layout, procedures, traffic or visuals. |
| `adler/compat/` | Compatibility shims that derive legacy export names from the built module for existing imports/tests/views. | You add or adjust a derived compatibility export; do not copy data into these by hand. |
| `adler/visuals/` | Static grid/origin/layout constants, camera fixtures and surface material palettes used by canvas/views. | You move drawn ADLER geometry, landmarks or visual material constants. |
| Root `types.ts`, `layout-types.ts`, `defaults.ts`, `registry.ts`, `profile.ts` | Shared module contracts, fallback `defineAirport()`, registry and analysis helpers. | A type/default affects every airport module. |
| `src/controller/airport/template.ts` | Backend validation + atomic install API for runtime packs. | You change install/validation behavior. |
| `scripts/airport/validate-airports.ts` | CLI for built-in and external pack validation (`npm run validate:airports [-- --pack <dir>]`). | You add schema checks exposed to authors. |

## Compatibility and visual layers

- `adler/compat/` (`stands.ts`, `procedures.ts`, `fleet.ts`, `routes.ts`, `landside.ts`) contains compatibility exports derived from the built pack. Most ADLER data derives from the JSON pack automatically; do not copy data manually into these files.
- `adler/visuals/` (`layout.ts`, `surfaceMaterials.ts`, `fixtures.ts`) holds ADLER’s static grid/origin/visual coordinate contract and visual constants. Update these only when moving ADLER’s drawn geometry or landmarks.
- `adler/index.ts` re-exports the public ADLER surface: airport module, template files/pack, compat exports, visuals and `buildAdlerDataset()`.

## Canonical pack layout (all airports)

```text
<pack-folder>/
├── airport.json                  # REQUIRED root manifest
├── airfield/                     # REQUIRED folder (contains required runways + graph)
│   ├── runways.json              # REQUIRED
│   ├── graph.json                # REQUIRED
│   └── airside.json              # optional
├── operations/                   # optional folder
│   ├── procedures.json           # optional
│   ├── traffic.json              # optional
│   └── routes.json               # optional
├── landside/                     # optional folder
│   └── landside.json             # optional
└── visuals/                      # optional folder
    └── visuals.json              # optional
```

`src/model/airports/template/layout.ts` exports this contract as `AIRPORT_TEMPLATE_LAYOUT`, `AIRPORT_TEMPLATE_FILE_PATHS`, `AIRPORT_TEMPLATE_REQUIRED_FILES`, and `AIRPORT_TEMPLATE_FOLDERS`. Manifest `files.<role>` values must exactly match the canonical paths; misplaced/legacy flat paths and unknown roles are rejected. See [schema-reference.md](./schema-reference.md#pack-folder-layout).

## Boundaries

- `src/model/` must remain DOM-free and deterministic. Never use `window`, `document`, `localStorage`, `navigator`, `requestAnimationFrame`, React, `Math.random()`, `Date.now()`, or `new Date()` in model code.
- Airport data belongs in declarative JSON + template validation; do not grow `src/model/index.ts`.
- No UI/editor/file-picker lives in this release; airport packs are backend-only.
- Canvas code (`src/view/canvas/`) stays read-only on `SimState`; do not mutate simulation state from views.
