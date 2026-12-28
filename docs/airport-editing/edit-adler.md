# Edit the Built-in ADLER Airport

Back to [Airport Editing hub](../AIRPORT_EDITING.md). See also [schema-reference.md](./schema-reference.md) for full field limits.

Work in `src/model/airports/adler/pack/`. The JSON shards in the canonical subfolders (`airfield/`, `operations/`, `landside/`, `visuals/`) are the single source of truth for the built-in airport code **`ADLER`**.

## Step 1 — Identify the shard you need

| Change you want | Edit this file |
| :--- | :--- |
| Airport name, ID, callsign, elevation, ARP, variation, description, highlights, seed, schema version/hash | `pack/airport.json` |
| Runway ends, headings, lengths, thresholds, holds, exits, ILS | `pack/airfield/runways.json` |
| Taxiway/stand/remote-bay nodes, connectors, stand attributes (terminal, size, bridges, MARS), `standMeta` zones | `pack/airfield/graph.json` |
| GSE depots/hangars, facilities, support buildings, service roads, exclusion zones, bay-slot layout, fleet per hangar | `pack/airfield/airside.json` |
| SIDs, arrival fixes, runway role per strip for normal/reversed/maintenance | `pack/operations/procedures.json` |
| Carrier mix, default narrowbody carrier, stand-affinity rules | `pack/operations/traffic.json` |
| Route port catalogue | `pack/operations/routes.json` |
| Landside roads/rail/parking/pedestrian map | `pack/landside/landside.json` |
| Pier visual styles and surrounding map/water/roads/labels | `pack/visuals/visuals.json` |

## Step 2 — Edit JSON with the schema rules in mind

- **Manifest (`pack/airport.json`)**:
  - `templateVersion` must be `1`.
  - `meta.id` must be 3–8 uppercase alphanumeric characters; keep `ADLER` for the built-in airport.
  - `meta.elevationFt` and `primaryFlowHeadingDeg` are required finite numbers.
  - `dataset.variation` must be `-180..180`; `dataset.arp.lat` must be `-90..90`, `lon` `-180..180`.
  - `files` must name `runways` and `graph`; other shards are optional. Every value must exactly match its canonical path (`airfield/runways.json`, `airfield/graph.json`, `airfield/airside.json`, `operations/procedures.json`, `operations/traffic.json`, `operations/routes.json`, `landside/landside.json`, `visuals/visuals.json`); flat/legacy paths and unknown roles are rejected.
  - Optional `dataset.layoutHash` is 8 lowercase hex characters. When present, it must exactly match the computed layout hash (see Step 4).
- **Runways (`pack/airfield/runways.json`)**:
  - `strips` is an array of two-end pairs `[[endA, endB], ...]`; 1–8 strips allowed.
  - The two ends in each pair must have reciprocal IDs (`pair[0].reciprocal === pair[1].id` and vice versa).
  - Each end requires `trueDeg`, `length`, `width`, `displaced`, `tora`, `lda`, `start`, `end`, `threshold`, `ils.glide`, `holds` (1–24), `exits` (1–24); keep `gate` and visual fields populated like ADLER.
  - Preserve strip order when editing ADLER: `08L/26R` first, `08R/26L` second.
- **Graph (`pack/airfield/graph.json`)**:
  - Nodes need unique `id`, `kind`, finite `x`/`y`; at most 900 nodes and 1500 edges. At least one `STAND` or `REMOTE_BAY` is required.
  - Supported surface node kinds include `STAND`, `REMOTE_BAY`, `TAXILANE`, `TAXI_JUNCTION`, `HOLD_SHORT`, `HOLD_AFTER_VACATE`, `RWY_THRESHOLD`, `RWY_ENTRY`, `RWY_EXIT`, `CROSSING_CLEAR`.
  - Supported edge kinds include `PUSHBACK_ARC`, `TAXILANE`, `TAXIWAY`, `RWY_ENTRY`, `RWY_CROSSING`, `RWY_EXIT`, `RUNWAY`.
  - Every edge needs unique `id`, valid `source`/`target` node IDs, `kind`, `name`, positive `length`, `maxSpan`, `speedKt`, boolean `oneWay`; optional `control` is a quadratic Bézier control point.
  - **Edge length rule**: `length` must match straight-line distance between endpoints, or the quadratic arc length when `control` is set. Tolerance is `max(0.045 m, 0.05%)`; validation reports `edge length does not match geometry` if it drifts.
  - `standMeta` is optional provenance keyed by stand node ID (`zone`, `isMarsChild`, `enabledInGreybox`). It is validated and kept out of simulation `graph.nodes`; `ADLER_AUTHORED_STANDS` reads it.
  - ADLER world coordinates are metres centred on ARP; grid-to-world helpers live in `adler/visuals/layout.ts` (`adlerToWorld` / `worldToAdler`). If you move named landmarks referenced by `ADLER_GRID`, update `adler/visuals/layout.ts` and any visual constants that reference it too.
- **Airside (`pack/airfield/airside.json`)**:
  - `hangars`: `id`, `name`, `x`, `y`, `heading`, `width`, `depth` (max 100).
  - `serviceRoads`: at most 200 roads, each with 2–128 points, total ≤2000 road points. Roads should form connected spines/connectors touching depot driveways and apron areas; the shared router snaps start/target to the nearest clear road point and takes a shortest path.
  - `exclusionZones`: `id`, `kind` (`TERMINAL` or `RUNWAY_SURFACE`), `minX/maxX/minY/maxY`; keep service routes clear of them. Max 200 zones.
  - `facilities` max 200, `supportBuildings` max 200, `gseFleetPerHangar` values integers 0–50, max 100 keys.
  - `baySlot`: `columnOffsets` for `BAGGAGE`/`FUEL`/`TUG`, `jitterX`, `depthOffsetM`, `rowSpacingM`.
- **Procedures (`pack/operations/procedures.json`)**:
  - `runwayRoles.normal`, `.reversed`, `.maintenance` must each contain exactly one role per runway strip; allowed roles are `ARR`, `DEP`, `MIX`, `CLOSED`.
  - `arrivalFixes` max 200; each needs `id`, `bearingDeg`, `distanceNm`, `altitudeFt`, `x`, `y`.
  - `sids` maps a key (e.g. runway ID) to an array of SID strings.
- **Traffic (`pack/operations/traffic.json`)**:
  - `carriers` max 64; each needs unique `icao`, `name`, `terminal`, `weight`, `shortHaul`, `longHaul` (and `alliance` like ADLER). `defaultNarrowbodyCarrier` must exist in `carriers`.
  - `standAffinity.rules` (max 32) are evaluated in order. A rule matches by `carriers`, `preferences` (e.g. `HELI`), or `heavy`; it checks `prefixRanks` against the stand ID prefix, then returns its `fallback`. If no rule matches, carrier terminal prefix gives `carrierTerminalRank`, then `defaultPrefixRanks`, then `defaultFallback`.
- **Routes (`pack/operations/routes.json`)**:
  - All four arrays (`domesticPorts`, `intlClosePorts`, `intlFarPorts`, `cargoPorts`) are required.
  - Every port must match `^[A-Z0-9]{4}$` and must be unique across all four lists.
- **Landside/visuals (`pack/landside/landside.json`, `pack/visuals/visuals.json`)**:
  - If `landside/landside.json` is present, `map` must include all landside array keys (`roads`, `lanes`, `zones`, `buildings`, `railLines`, `railStops`, `curbStops`, `crosswalks`, `parkingSpots`, `pedestrianWalks`), even when empty.
  - `visuals/visuals.json` accepts `pierStyles` and `surroundings` objects.
- **Global parser limits** (all shards):
  - max 16 files, 1 MiB per file, 2 MiB total, nesting depth 64;
  - numbers finite and `|n| ≤ 100000`; strings ≤500 characters (specific fields have stricter caps);
  - labels reject control characters and `<>`; keys `__proto__`, `prototype`, `constructor` are rejected;
  - no `Math.random()`, `Date.now()`, `new Date()` or DOM APIs in airport/model code; keep arrays deterministic.

## Step 3 — Validate the edited pack

```bash
npm run validate:airports -- --pack src/model/airports/adler/pack
```

The command prints:

```text
ADLER: 4 runway ends, 613 graph nodes, 1192 directed edges, 25 route ports validated. Template pack schema validated.
```

Fix every reported error; exit code must be `0`.

## Step 4 — Update the layout hash (only if geometry changed)

`computeLayoutHash` hashes `schemaVersion` + each node `[id, x, y, kind]` + each edge `[id, source, target, length]`. Any of those changes invalidates a pinned `dataset.layoutHash`.

- For a locked pack (ADLER expects `ef7fe11a`), validation error prints the computed hash:
  `manifest.dataset.layoutHash mismatch: declared ..., computed ...`
- Put the computed 8-hex value into `pack/airport.json` `dataset.layoutHash`.
- For a new/unlocked pack you may omit `dataset.layoutHash`; the builder computes it at runtime.
- Changing ADLER geometry also changes parity expectations/tests (`airport-template.test.ts` asserts `ef7fe11a`, 613 nodes, 1192 edges); update those only if the layout change is intentional.

## Step 5 — Keep compatibility constants aligned

- `adler/compat/stands.ts`, `procedures.ts`, `fleet.ts`, `routes.ts`, `landside.ts` derive from the built pack; no manual edits normally.
- If you change ADLER manifest values mirrored by `layout.ts` (`ADLER_SCHEMA_VERSION`, `ADLER_ELEVATION_FT`, `ADLER_ARP`, origin/grid dimensions) or visible landmarks in `ADLER_GRID`, update `adler/visuals/layout.ts` (and `surfaceMaterials.ts` / `fixtures.ts` if visuals moved). These constants are imported by canvas/fixtures and view tests.
- Keep `ADLER` registration as the sole startup airport in `src/model/airports/index.ts` unless you intentionally ship another built-in airport (then update registry tests).

## Step 6 — Test and gate the edit

```bash
npx vitest run tests/airports/airport-template.test.ts tests/airports/adler-estuary.test.ts tests/realism/physical-realism-guardrails.test.ts
npm run map          # only when files were added/removed/renamed
npm run gate         # guardrails, typecheck, validate:airports, map:check, full tests
npm run guardrails:realism
npm run build && npm run verify:build
```

If you changed a simulation, geometry, or airside/GSE behavior, also run the realism guardrails review described in `.agents/skills/realism-guardrails/SKILL.md`.
