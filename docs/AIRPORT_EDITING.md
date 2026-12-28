# Fly From ADLER — Airport Editing & Template Packs

TWR CTRL builds every playable airport from a declarative JSON **Airport Template Pack v1**. The built-in airport code is **`ADLER`** (Alder Island International Airport, used by the “Fly From ADLER” brand), and its own data is a template pack under `src/model/airports/adler/pack/`.

This hub gathers the airport-editing documentation. The detailed guides are split into shards under [`docs/airport-editing/`](./airport-editing/):

| Shard | Covers |
| :--- | :--- |
| [folder-structure.md](./airport-editing/folder-structure.md) | Full `src/model/airports/` tree, folder responsibilities, `adler/pack`, `adler/compat`, `adler/visuals`, shared/template layers and backend boundaries |
| [edit-adler.md](./airport-editing/edit-adler.md) | Step-by-step edits to the built-in `ADLER` airport: pick a shard, edit JSON, validate, update layout hash, keep compatibility constants aligned, test |
| [build-new-airport.md](./airport-editing/build-new-airport.md) | Required folder/file list for acceptance, step-by-step creation of a new airport pack from scratch, validation, runtime `installAirportTemplate()` or built-in repo registration |
| [schema-reference.md](./airport-editing/schema-reference.md) | Pack folder layout, manifest, all shards, parser limits, validation split, backend API, CLI and built-in ADLER identity |
| [validation-and-errors.md](./airport-editing/validation-and-errors.md) | Common validator errors and fixes, author golden rules and final verification checklist |

## Quick start

```bash
# Validate the built-in ADLER pack directly
npm run validate:airports -- --pack src/model/airports/adler/pack

# Validate an external/custom pack folder
npm run validate:airports -- --pack path/to/my-airport

# Full verification gate
npm run gate
npm run guardrails:realism
npm run build && npm run verify:build
```

## Core contract

- **Built-in airport code:** `ADLER` (`DEFAULT_AIRPORT_ID = 'ADLER'` in `src/model/airports/registry.ts`). Startup registers only `ADLER`.
- **Built-in ADLER identity:** `schemaVersion: "adler-v2.1.0"`, `layoutHash: "ef7fe11a"`, 613 graph nodes, 1192 directed edges, 114 authored stands (94 primary).
- **Canonical pack structure:** required `airport.json` manifest + `airfield/runways.json` + `airfield/graph.json`; optional `airfield/airside.json`, `operations/procedures.json`, `operations/traffic.json`, `operations/routes.json`, `landside/landside.json`, `visuals/visuals.json`. Manifest `files` entries must use these exact canonical paths; any other path or role is rejected. See [schema-reference.md](./airport-editing/schema-reference.md#pack-folder-layout).
- **Backend-only format:** nothing in `src/model/` touches the DOM; pack parsing is deterministic and side-effect free. No `Math.random()`, `Date.now()`, `new Date()`, `window`, `document`, or React in `src/model/`.
- **Single source of truth:** edit the canonical JSON shards inside `src/model/airports/adler/pack/` (`airfield/`, `operations/`, `landside/`, `visuals/`), not derived TypeScript data. `adler/compat/` exports and `adler/visuals/` constants are compatibility/visual layers around the built module.
- **Production validation:** use the controller API (`validateAirportTemplateSource()` / `installAirportTemplate()`) for operational connectivity, geometry, route-catalogue and cold-start checks.

## Common tasks

| I want to… | Start here |
| :--- | :--- |
| Change an ADLER runway, stand, taxiway, carrier, route, SID or visual | [edit-adler.md](./airport-editing/edit-adler.md) |
| Understand what every file in `src/model/airports/` does | [folder-structure.md](./airport-editing/folder-structure.md) |
| Add a new airport or custom pack | [build-new-airport.md](./airport-editing/build-new-airport.md) |
| Look up a manifest/shard field, limit or API | [schema-reference.md](./airport-editing/schema-reference.md) |
| Fix a validation error | [validation-and-errors.md](./airport-editing/validation-and-errors.md) |
