# Airport Template Pack Schema & API Reference

Back to [Airport Editing hub](../AIRPORT_EDITING.md). For task walkthroughs see [edit-adler.md](./edit-adler.md) and [build-new-airport.md](./build-new-airport.md).

TWR CTRL builds every playable airport from a declarative JSON **Airport Template Pack v1**. The built-in airport (`ADLER`) is itself a pack under `src/model/airports/adler/pack/`, so custom airports use the same parser, validator, geometry checks, and runtime module builder as the built-in one.

The pack format and loader are backend-only: nothing in `src/model/` touches the DOM, and pack parsing is deterministic and side-effect free.

## Pack folder layout

A pack is a folder with a required root manifest named `airport.json` plus shards in fixed `airfield/`, `operations/`, `landside/`, and `visuals/` subfolders. Manifest `files.<role>` values must be the exact canonical pack-relative paths below; flat/legacy filenames, other directories, absolute paths, backslashes, and `..` are rejected.

```text
my-airport/
├── airport.json                  # manifest: meta, dataset identity, file map (required)
├── airfield/                     # required folder
│   ├── runways.json              # runway strips, ends, holds, exits, ILS (required)
│   ├── graph.json                # nodes, edges, optional standMeta (required)
│   └── airside.json              # hangars, facilities, service roads, exclusion zones, bay-slot config (optional)
├── operations/                   # optional folder
│   ├── procedures.json           # SIDs, arrival fixes, runway roles (optional)
│   ├── traffic.json              # carriers, default carrier, stand-affinity rules (optional)
│   └── routes.json               # 4-character ICAO port catalogue (optional)
├── landside/                     # optional folder
│   └── landside.json             # landside map / rail reference data (optional)
└── visuals/                      # optional folder
    └── visuals.json              # pier styles and surroundings (optional)
```

**Minimum files required to be accepted:** `airport.json`, `airfield/runways.json`, and `airfield/graph.json` (referenced as `files.runways` and `files.graph`). Every canonical `files` key must match a known role; unknown roles are rejected. Optional shards (and omitted sections inside them) fall back to the generic defaults in `src/model/airports/defaults.ts`; omit an optional shard from both the folder and the `files` object.

The canonical contract is exported from `src/model/airports/template/layout.ts`: `AIRPORT_TEMPLATE_LAYOUT`, `AIRPORT_TEMPLATE_FILE_PATHS`, `AIRPORT_TEMPLATE_REQUIRED_FILES`, and `AIRPORT_TEMPLATE_FOLDERS`.

## Manifest (`airport.json`)

```json
{
  "templateVersion": 1,
  "meta": {
    "id": "EXMC",
    "name": "Example Coast Airport",
    "shortName": "Example",
    "country": "Fictional",
    "phraseology": "ICAO",
    "towerCallsign": "Example Tower",
    "workspaceSubtitle": "EXMC TOWER",
    "elevationFt": 42,
    "description": "Short airport description.",
    "highlights": ["One line", "Another line"],
    "defaultSeed": "EXMC0001",
    "primaryFlowHeadingDeg": 90
  },
  "dataset": {
    "schemaVersion": "template-v1",
    "layoutHash": "optional-8-hex-lock",
    "variation": 0,
    "arp": { "lat": 51.42, "lon": 0.78 }
  },
  "files": {
    "runways": "airfield/runways.json",
    "graph": "airfield/graph.json",
    "airside": "airfield/airside.json",
    "procedures": "operations/procedures.json",
    "traffic": "operations/traffic.json",
    "routes": "operations/routes.json",
    "landside": "landside/landside.json",
    "visuals": "visuals/visuals.json"
  }
}
```

- `meta.id` must be a 3–8 character uppercase airport code. Startup registers only `ADLER`; custom codes are registered explicitly via `installAirportTemplate()`.
- `dataset.schemaVersion` defaults to `template-v1`; `dataset.layoutHash` is optional. When present it must equal the deterministic geometry hash computed from the pack (see `computeLayoutHash` in `src/model/airports/template/hash.ts`), so locked layouts cannot drift silently.
- `meta.defaultSeed` seeds deterministic traffic and simulation runs.

## Shards

- **`airfield/runways.json`** (required) — `{ "strips": RunwayEndSpec[][] }`. Each strip lists its runway ends (e.g. `08L` and `26R`) with bearing, length, width, threshold/end/gate coordinates, holds, exits, ILS and lighting data. At least one strip is required.
- **`airfield/graph.json`** (required) — `{ "nodes": GraphNode[], "edges": GraphEdge[], "standMeta"?: Record<standId, {...}> }`. Nodes cover runway thresholds/exits, holds, taxiway junctions, stands (`STAND`), remote bays (`REMOTE_BAY`), and helipads (`HELIPAD`). Edges are directed surface links with matching geometry lengths. At least one `STAND` or `REMOTE_BAY` node is required.
  - `standMeta` is optional authoring provenance (`zone`, `isMarsChild`, `enabledInGreybox`) used by compatibility shims; it is validated, never injected into simulation graph nodes.
- **`airfield/airside.json`** (optional, role `airside`) — hangars (with `id`, name, position, heading, width, depth), facilities, support buildings, service roads (`id`, `kind`, `points`), exclusion zones (`id`, `kind`, bounds), `gseFleetPerHangar`, and `baySlot` config (`columnOffsets`, `jitterX`, `depthOffsetM`, `rowSpacingM`). Aprons, bay slots and safe-Y clearance are derived generically from these fields. When absent, the module uses generic defaults. Service-road routing uses the shared `createServiceRoadRouter` (shortest path along the road network with snapped endpoints and filleted turns).
- **`operations/procedures.json`** (optional, role `procedures`) — `{ "sids"?: Record<string, string[]>, "arrivalFixes"?: ArrivalFix[], "runwayRoles"?: { normal, reversed, maintenance } }`. Each role array must contain one role per runway strip (`ARR`, `DEP`, `MIX`, `CLOSED`). Missing `runwayRoles` falls back to `normal/reversed = [DEP, ARR]`, `maintenance = [CLOSED, MIX]` (or the generic default for custom strips).
- **`operations/traffic.json`** (optional, role `traffic`) — `{ "carriers"?: CarrierSpec[], "defaultNarrowbodyCarrier"?: string, "standAffinity"?: { rules, carrierTerminalRank?, defaultPrefixRanks, defaultFallback } }`. Affinity rules are evaluated in order:
  - matching rule conditions (`carriers`, `preferences` such as `HELI`, or `heavy`) apply its `prefixRanks` by stand-id prefix and return that rule's `fallback`;
  - otherwise a carrier serving the stand's terminal prefix returns `carrierTerminalRank`, then `defaultPrefixRanks` apply, then `defaultFallback`.
- **`operations/routes.json`** (optional, role `routes`) — `{ "routeCatalogue": { domesticPorts, intlClosePorts, intlFarPorts, cargoPorts } }`. Every port must be a 4-character uppercase ICAO code and must not appear in more than one list.
- **`landside/landside.json`** (optional, role `landside`) — `{ "map": LandsideMapPack, "undergroundShuttle"?: unknown }`.
- **`visuals/visuals.json`** (optional, role `visuals`) — `{ "pierStyles"?: Record<string, PierStyle>, "surroundings"?: AirportSurroundings }`.

## Authoring limits and validation

`parseAirportTemplate()` applies hard limits before any schema or geometry work:

- at most 16 files, 1 MiB per file, 2 MiB total, nesting depth 64;
- file map keys must be safe relative POSIX `.json` paths (no `..`, backslashes, absolute paths, or empty segments);
- manifest `files.<role>` values must exactly match the canonical paths in the pack layout table, and unknown roles are rejected;
- required files (`airport.json`, `airfield/runways.json`, `airfield/graph.json`) must exist;
- numbers must be finite and within `±100000`, strings at most 500 characters;
- labels reject control characters and `<>`; JSON keys `__proto__`, `prototype`, and `constructor` are rejected.

`validateAirportTemplate()` then checks schema, unique ids, edge endpoints and declared edge length vs geometry, runway ends/holds/exits and reciprocal pairing, runway roles, carriers and affinity rules, route ports, collection size caps (runways, street network, buildings, carriers, arrival fixes, etc.), and the optional layout hash. `validateAirport()` from the controller adds operational checks (node/edge kinds, connectivity, turn radii, runway crossings, facilities) and `validateRouteCatalogue()` verifies the route catalogue. Pure `buildAirportFromTemplate()` calls perform the model schema/geometry checks; use `validateAirportTemplateSource()`/`installAirportTemplate()` when installing a pack at runtime.

## Backend API

Model layer (`src/model/airports/template/`, re-exported from `src/model/airports`):

```ts
import {
  parseAirportTemplate,
  validateAirportTemplate,
  buildAirportFromTemplate,
  computeLayoutHash,
} from './src/model/airports/template'

const pack = parseAirportTemplate(files) // Record<filename, string | object> or { files }
const errors = validateAirportTemplate(pack)
if (errors.length === 0) {
  const module = buildAirportFromTemplate(pack) // AirportModule via defineAirport()
}
```

Controller layer (`src/controller/airport/template.ts`):

```ts
import {
  validateAirportTemplateSource,
  installAirportTemplate,
} from './src/controller/airport/template'

const check = validateAirportTemplateSource(files) // { module?, errors }
installAirportTemplate(files, { replace?: boolean, seed?: string })
```

`installAirportTemplate()`:

1. parses, validates and builds the pack, then runs the controller's full airport and route-catalogue validation without touching the registry;
2. rejects an already-registered ICAO code unless `{ replace: true }`;
3. registers the module and runs deterministic cold-start smoke tests (`calm` and `front` presets; empty start, valid arriving aircraft positions);
4. restores the previous module (or removes the new one) if installation or smoke testing fails.

Starting the app registers only `ADLER`. Callers that install custom airports at runtime are responsible for arranging the module or pack source in their own backend; this release is backend-only and adds no UI/file picker.

## CLI

```bash
# Validate every built-in registered airport and the ADLER template schema
npm run validate:airports

# Validate the built-in ADLER pack folder directly
npm run validate:airports -- --pack src/model/airports/adler/pack

# Validate an external template pack folder (reads airport.json and referenced shards)
npm run validate:airports -- --pack path/to/my-airport
```

The CLI exits with code 1 and prints all errors when validation fails.

## Built-in ADLER pack

`src/model/airports/adler/` is organized as:

- `pack/airport.json`, `pack/airfield/runways.json`, `pack/airfield/graph.json`, `pack/airfield/airside.json`, `pack/operations/procedures.json`, `pack/operations/traffic.json`, `pack/operations/routes.json`, `pack/landside/landside.json`, and `pack/visuals/visuals.json` are the single source of truth in the canonical pack layout;
- `pack/pack.ts` imports them and builds `adlerAirport` via `buildAirportFromTemplate`; `pack/index.ts` re-exports it;
- `compat/` (`stands.ts`, `procedures.ts`, `fleet.ts`, `routes.ts`, `landside.ts`) holds compatibility shims over the built module;
- `visuals/` (`layout.ts`, `surfaceMaterials.ts`, `fixtures.ts`) holds static grid/layout, camera fixtures and surface material constants;
- `index.ts` re-exports the public ADLER surface;
- ADLER identity is locked to `schemaVersion: "adler-v2.1.0"`, `layoutHash: "ef7fe11a"`, 613 graph nodes and 1192 directed edges.

When editing ADLER data, update the JSON shards, run `npm run map` if files changed, and verify with `npm run gate` and `npm run guardrails:realism`.
