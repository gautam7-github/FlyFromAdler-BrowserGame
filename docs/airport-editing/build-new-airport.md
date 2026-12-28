# Build a New Airport from Scratch

Back to [Airport Editing hub](../AIRPORT_EDITING.md). See also [schema-reference.md](./schema-reference.md) and [validation-and-errors.md](./validation-and-errors.md).

You can author a pack in any folder and validate it with the CLI, then install it at runtime through the backend API. To make it a built-in airport, add its pack module to `src/model/airports/` and register it explicitly. Use a 3–8 character uppercase code distinct from `ADLER` (for example `EXMP`).

## Required folders and files for acceptance

Every new airport pack folder must use this canonical layout to pass validation:

```text
<AIRPORT>/
├── airport.json                  # REQUIRED manifest (must sit at the pack root)
├── airfield/                     # REQUIRED folder
│   ├── runways.json              # REQUIRED runway data
│   ├── graph.json                # REQUIRED surface graph
│   └── airside.json              # optional
├── operations/                   # optional folder (add when using any shard inside)
│   ├── procedures.json           # optional
│   ├── traffic.json              # optional
│   └── routes.json               # optional
├── landside/                     # optional folder
│   └── landside.json             # optional
└── visuals/                      # optional folder
    └── visuals.json              # optional
```

| Path | Required? | Role in `airport.json` `files` | Contents |
| :--- | :--- | :--- | :--- |
| `airport.json` | **Required** | (manifest itself) | `templateVersion`, `meta`, `dataset`, `files` map |
| `airfield/runways.json` | **Required** | `runways` | Runway strips, ends, holds, exits, ILS and lights |
| `airfield/graph.json` | **Required** | `graph` | Surface nodes, directed edges, optional `standMeta` |
| `airfield/airside.json` | Optional | `airside` | Hangars, facilities, support buildings, service roads, exclusion zones, fleet/bay-slot config |
| `operations/procedures.json` | Optional | `procedures` | SIDs, arrival fixes, runway roles |
| `operations/traffic.json` | Optional | `traffic` | Carriers, default narrowbody carrier, stand-affinity rules |
| `operations/routes.json` | Optional | `routes` | Route port catalogue |
| `landside/landside.json` | Optional | `landside` | Landside map and underground shuttle reference data |
| `visuals/visuals.json` | Optional | `visuals` | Pier styles and surroundings |

Acceptance rules enforced by `parseAirportTemplate()`:

1. **Manifest at root:** `airport.json` must be at the root of the pack folder.
2. **Required shards exist:** `airfield/runways.json` and `airfield/graph.json` must be present and referenced by `files.runways` and `files.graph`.
3. **Canonical paths only:** every `files.<role>` value must exactly match the path in the table above. Legacy flat paths such as `runways.json` at the pack root, `../` traversal, absolute paths, and backslashes are rejected.
4. **Known roles only:** only the eight roles above are allowed in `files`; unknown keys are rejected.
5. **Optional shards are all-or-nothing by path:** omit an optional shard from both the folder and the `files` object; omitted shards use `defineAirport()` defaults.
6. **Schema/geometry validation:** run `npm run validate:airports -- --pack <dir>` (and the controller API for install) to validate content, connectivity, geometry and cold-start behavior.

The canonical contract is exported from `src/model/airports/template/layout.ts` as `AIRPORT_TEMPLATE_LAYOUT`, `AIRPORT_TEMPLATE_FILE_PATHS`, `AIRPORT_TEMPLATE_REQUIRED_FILES`, and `AIRPORT_TEMPLATE_FOLDERS`.

## Step 1 — Create the pack folder

For a minimal accepted pack, create the root and required `airfield/` folder and copy the required ADLER shards as a working reference:

```bash
mkdir -p /path/to/my-airports/EXMP/airfield
cp src/model/airports/adler/pack/airport.json /path/to/my-airports/EXMP/
cp src/model/airports/adler/pack/airfield/runways.json \
   src/model/airports/adler/pack/airfield/graph.json \
   /path/to/my-airports/EXMP/airfield/
```

To start from the full canonical ADLER pack (all optional shards included), copy the folder tree instead:

```bash
mkdir -p /path/to/my-airports/EXMP
cp -R src/model/airports/adler/pack/airfield \
      src/model/airports/adler/pack/operations \
      src/model/airports/adler/pack/landside \
      src/model/airports/adler/pack/visuals \
      src/model/airports/adler/pack/airport.json \
      /path/to/my-airports/EXMP/
```

Then replace the data; do not leave the ADLER identity in place.

## Step 2 — Edit `airport.json` manifest

Change at least:

- `meta.id` → your code (`EXMP`; 3–8 uppercase alphanumeric).
- `meta.name`, `shortName`, `country`, `towerCallsign`, `workspaceSubtitle`, `elevationFt`, `description`, `highlights`, `defaultSeed`, `primaryFlowHeadingDeg`.
- `dataset.variation`, `dataset.arp { lat, lon }`, optional `dataset.schemaVersion` (defaults `template-v1`).
- Remove `dataset.layoutHash` or update it after validation reveals the computed hash.
- Trim `files` to the shards you actually ship; required entries are `runways` and `graph` at their canonical paths.

Example (minimal pack):

```json
{
  "templateVersion": 1,
  "meta": {
    "id": "EXMP",
    "name": "Example Coast Airport",
    "shortName": "Example",
    "country": "Fictional",
    "phraseology": "ICAO",
    "towerCallsign": "Example Tower",
    "workspaceSubtitle": "EXMP TOWER",
    "elevationFt": 35,
    "description": "Single-strip example airport.",
    "highlights": ["09 / 27", "4 stands"],
    "defaultSeed": "EXMP0901",
    "primaryFlowHeadingDeg": 90
  },
  "dataset": {
    "schemaVersion": "template-v1",
    "variation": 0,
    "arp": { "lat": 51.5, "lon": 0.2 }
  },
  "files": {
    "runways": "airfield/runways.json",
    "graph": "airfield/graph.json"
  }
}
```

If you add optional shards, add them under their canonical folder and reference the exact path, for example:

```json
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
```

## Step 3 — Author `airfield/runways.json`

- One entry in `strips` per runway. Each entry is a pair of ends `[endA, endB]`.
- Set matching reciprocal IDs (`09` ↔ `27`).
- Define `trueDeg`, `length`, `width`, `displaced`, `tora`, `lda`, `start`, `end`, `threshold`, `gate`, `ils: { glide, category }`, `lights`/visual fields as needed.
- Add at least one `hold` (`id`, `point`, `offset`) and one `exit` (`id`, `point`, `offset`, `rapid`) per end; 1–24 each.
- Coordinates are metres in the airport world frame (x east, y north), ARP at `(0, 0)`.

## Step 4 — Author `airfield/graph.json`

A valid playable surface needs at least one `STAND` or `REMOTE_BAY` and enough connected nodes/edges for the controller’s connectivity checks.

1. Add nodes for each runway threshold/exit, hold-short, taxiway junction/taxilane, and every stand (`STAND` or `REMOTE_BAY`).
2. Give stands their operational attributes: `terminal`, `terminalKind` (`COMMERCIAL`/`CHARTER`/`CARGO`), `standSize` (`SMALL`/`MEDIUM`/`LARGE`/`HELI`), `maxCode`, `bridges`, `remoteOps`, `powerOut`, `heading`, `helipad`, `marsGroup`, `marsConflictIds`.
3. Add directed edges between nodes. Typical kinds:
   - `RWY_EXIT` from runway exit to taxiway/hold,
   - `TAXIWAY`/`TAXILANE` for taxi routes,
   - `RWY_ENTRY` from hold-short to runway threshold/entry,
   - `RWY_CROSSING` across a runway,
   - `PUSHBACK_ARC` from stand to taxi lane,
   - `RUNWAY` along the runway strip.
4. Set each edge’s `length` from its geometry (straight or quadratic `control` arc, tolerance 0.045 m / 0.05%), plus realistic `maxSpan`, `speedKt`, and `oneWay`.
5. Optionally add `standMeta` for ADLER-style stand query compatibility (`zone`, `isMarsChild`, `enabledInGreybox`); it is validated against node IDs and excluded from sim nodes.
6. Controller geometry validation will reject disconnected stands/holds/runways, illegal node/edge kinds, too-tight turn radii (`minimumRadius`), or runway crossings that cut corners. Start from a copy of ADLER’s graph if unsure, then simplify.

## Step 5 — Add optional shards

- **Airside (`airfield/airside.json`)**: add only if you need GSE depots/roads/facilities/custom exclusion zones. Hangars need a connected service-road network; roads are routed by `createServiceRoadRouter`. Keep exclusion zones off road paths. Include `gseFleetPerHangar` keyed by hangar IDs and optional `baySlot` config.
- **Procedures (`operations/procedures.json`)**: add arrival fixes (≤200), SIDs, and optional `runwayRoles` matching strip count.
- **Traffic (`operations/traffic.json`)**: carriers (≤64, unique ICAO, `defaultNarrowbodyCarrier` must be one of them) and optional declarative `standAffinity` rules.
- **Routes (`operations/routes.json`)**: all four port arrays; 4-character uppercase codes `[A-Z0-9]{4}`, no duplicates across lists. Empty arrays are valid.
- **Landside/visuals (`landside/landside.json`, `visuals/visuals.json`)**: only needed if the airport should draw a landside/visual identity; if included, satisfy the array keys listed in [schema-reference.md](./schema-reference.md).

## Step 6 — Validate the pack folder

```bash
npm run validate:airports -- --pack /path/to/my-airports/EXMP
```

Repeat until it prints a summary and exits `0`, then additionally check cold-start/install behavior in code or tests (below). The CLI and parser reject missing required files, non-canonical shard paths, and unknown `files` roles.

## Step 7 — Make it playable (backend install)

### Option A — Runtime/external pack (no UI change)

Use the controller API. It parses, validates, builds, registers, and runs deterministic cold-start smoke tests on `calm` and `front`; failures roll back registration.

```ts
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import {
  installAirportTemplate,
  validateAirportTemplateSource,
} from './src/controller/airport/template'
import { AIRPORT_TEMPLATE_FILE_PATHS } from './src/model/airports/template'

function loadPackFiles(dir: string): Record<string, string> {
  const manifestText = readFileSync(join(dir, 'airport.json'), 'utf8')
  const manifest = JSON.parse(manifestText) as { files?: Record<string, string> }
  const files: Record<string, string> = { 'airport.json': manifestText }
  const canonicalPaths = new Set(Object.values(AIRPORT_TEMPLATE_FILE_PATHS))
  for (const name of Object.values(manifest.files ?? {})) {
    if (!canonicalPaths.has(name)) throw new Error(`Non-canonical pack path: ${name}`)
    files[name] = readFileSync(join(dir, name), 'utf8')
  }
  return files
}

const files = loadPackFiles('/path/to/my-airports/EXMP')
const check = validateAirportTemplateSource(files)
if (!check.module) throw new Error(check.errors.join('\n'))
installAirportTemplate(files, { seed: 'EXMP0901' }) // duplicate codes require { replace: true }
```

Then `createSimulation({ airport: 'EXMP', seed: 'EXMP0901', mode: 'sandbox' })` can run it. Startup still registers only `ADLER`; the host backend must call `installAirportTemplate()` itself.

### Option B — Built-in repo airport

1. Create `src/model/airports/<id>/` with the same subfolder layout as ADLER (`pack/`, optionally `compat/` and `visuals/`). In `pack/`, create the canonical `airfield/`, optional `operations/`, `landside/`, `visuals/` folders, add the JSON shards, and add a `pack.ts` like `src/model/airports/adler/pack/pack.ts`:

   ```ts
   import manifest from './airport.json'
   import runways from './airfield/runways.json'
   import graph from './airfield/graph.json'
   // ...optional shards from ./airfield/, ./operations/, ./landside/, ./visuals/
   import type { AirportModule } from '../../types'
   import { buildAirportFromTemplate, parseAirportTemplate, type AirportTemplateFiles } from '../../template'

   export const EXMP_TEMPLATE_FILES: AirportTemplateFiles = {
     'airport.json': manifest,
     'airfield/runways.json': runways,
     'airfield/graph.json': graph,
   }
   export const exmpTemplatePack = parseAirportTemplate(EXMP_TEMPLATE_FILES)
   export const exmpAirport: AirportModule = buildAirportFromTemplate(exmpTemplatePack)
   ```

2. Export it and register in `src/model/airports/index.ts` alongside ADLER:
   ```ts
   registerAirport(exmpAirport)
   ```
   Update registry tests to expect the new startup list.
3. Add `src/model/airports/<id>/index.ts` with any airport-specific constants needed by canvas/tests (derive from `exmpAirport` like the ADLER shims).
4. Add focused tests under `tests/airports/` (validation errors, canonical layout rejection, hash/determinism, cold-start, duplicate/replace rollback) and run the full gate.

## Step 8 — Final verification for a new airport

```bash
npm run validate:airports -- --pack /path/to/my-airports/EXMP
npx vitest run tests/airports/airport-template.test.ts
npm run map          # if repo files were added/renamed
npm run gate
npm run guardrails:realism
npm run build && npm run verify:build
```
