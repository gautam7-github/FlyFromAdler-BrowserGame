# Validation, Errors & Author Checklist

Back to [Airport Editing hub](../AIRPORT_EDITING.md). See also [schema-reference.md](./schema-reference.md).

## Common validator errors and fixes

| Error message | Cause | Fix |
| :--- | :--- | :--- |
| `manifest.meta.id must be a 3-8 character uppercase code.` | Lowercase/short/invalid ID | Use `[A-Z0-9]{3,8}`; keep built-in ID `ADLER`. |
| `Missing airport.json template manifest.` | Manifest not named `airport.json` or missing from passed map/files. | Include manifest as `'airport.json'`. |
| `Missing template file: <name>` | Manifest points to a canonical path whose file is not present in the file map/folder. | Add the required/optional shard at its canonical path (e.g. `airfield/graph.json`) or omit that optional shard from the folder and `files` map. |
| `Invalid template file reference for <role>: ...` | Manifest path uses `..`, an absolute/directory-only/bad extension, or a legacy flat name. | Use the exact canonical path for the role (`airfield/runways.json`, `airfield/graph.json`, `airfield/airside.json`, `operations/procedures.json`, `operations/traffic.json`, `operations/routes.json`, `landside/landside.json`, `visuals/visuals.json`). |
| `Invalid template file reference for <role>: ... (expected canonical path "...")` | Shard exists but was placed outside its canonical folder/path. | Move the shard to the canonical path and update `airport.json files.<role>`. |
| `Unknown template file role "<role>" in airport.json files.` | `files` contains a key other than the eight known roles. | Remove the unknown key or rename it to a valid role. |
| `... must be a pair of runway ends.` | `strips` entry is not `[endA, endB]`. | Pair both reciprocal runway ends. |
| `... reciprocal designators must match each other.` | End A’s `reciprocal` ≠ End B’s `id` (or vice versa). | Fix IDs/reciprocals to mirror each other. |
| `edge length does not match geometry.` | Edge `length` doesn’t match straight/quadratic arc distance. | Recompute from node/control coordinates (tolerance `max(0.045 m, 0.05%)`). |
| `manifest.dataset.layoutHash mismatch: declared ..., computed ...` | Geometry or schema version changed while old hash remained. | Paste computed hash into `pack/airport.json` or omit `dataset.layoutHash`. |
| `... exceeds the ... limit.` | Too many nodes/edges/roads/points/carriers/etc. | Reduce collection size; see limits in [schema-reference.md](./schema-reference.md). |
| `... nesting too deep.` / `... invalid label.` / `... unexpected field.` | Hostile/oversized strings, deep object nesting, or forbidden keys. | Keep labels plain (≤500 chars), avoid `<>`/control chars, depth ≤64, no `__proto__`/`prototype`/`constructor`. |
| `... must contain one role per runway strip` / `... must be ARR, DEP, MIX, or CLOSED` | `procedures.runwayRoles` length/values mismatch. | Supply one legal role for each strip in all three modes, or omit `runwayRoles`. |
| `routes.routeCatalogue... must be a 4-character uppercase port code.` / `duplicates port` | Bad or repeated port code. | Use `[A-Z0-9]{4}` and keep codes unique across all four arrays. |
| `Airport <ID> is already installed.` | Installing duplicate ICAO without replacement. | Pass `{ replace: true }` intentionally or unregister first. |

## Golden rules for authors

1. **Use the canonical pack layout** — `airport.json` at the pack root, required `airfield/runways.json` + `airfield/graph.json`, optional `airfield/airside.json`, `operations/{procedures,traffic,routes}.json`, `landside/landside.json`, `visuals/visuals.json`; manifest `files` entries must use those exact paths.
2. **JSON shards are the source of truth** — never duplicate derived data in TS unless it is a static visual/grid compatibility constant with a clear reason.
3. **Keep model code deterministic and DOM-free** — no `Math.random()`, `Date.now()`, `new Date()`, `window`, `document`, or React inside `src/model/`.
4. **Respect the real graph contract** — every edge needs honest length/geometry, valid kinds, and connected runway→stand→hold paths; no teleport routes or invented shortcuts.
5. **Production validation is the controller API** — `validateAirportTemplateSource()` / `installAirportTemplate()` adds operational connectivity, geometry, route-catalogue and cold-start checks beyond pure schema parsing.
6. **Do not grow `src/model/index.ts`** — place airport features in focused modules under `src/model/airports/`.
7. **Finish with the gate** — `npm run gate`, `npm run guardrails:realism`, and (when build/assets change) `npm run build && npm run verify:build`.

## Final verification checklist

- [ ] New/changed packs use the canonical layout: `airport.json` at the root, `airfield/runways.json` + `airfield/graph.json` (required), optional `airfield/airside.json`, `operations/{procedures,traffic,routes}.json`, `landside/landside.json`, `visuals/visuals.json`, with matching paths in `files`.
- [ ] Edited the JSON shard(s) in `src/model/airports/adler/pack/` (or your custom pack folder), not derived TS data.
- [ ] `npm run validate:airports -- --pack <pack-dir>` exits `0` with no schema errors (and no layout-hash mismatch).
- [ ] If geometry/schema identity changed intentionally, updated `dataset.layoutHash` (and parity expectations in `tests/airports/airport-template.test.ts` only when intentional).
- [ ] If static grid/visual landmarks changed, updated the matching constants in `src/model/airports/adler/visuals/`.
- [ ] Focused tests pass (`tests/airports/airport-template.test.ts`, `tests/airports/adler-estuary.test.ts`, `tests/realism/physical-realism-guardrails.test.ts`).
- [ ] `npm run map` run after adding/removing/renaming files, and `npm run map:check` passes.
- [ ] `npm run gate` passes 5/5 with zero hard failures.
- [ ] `npm run guardrails:realism` passes.
- [ ] `npm run build && npm run verify:build` passes when build/assets/bundle config changed.
- [ ] Realism guardrails reviewer invoked for non-trivial simulation, geometry, autogen/diagram, physics, airport-chart, or Airport CEO subsystem changes.
