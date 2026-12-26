<p align="center">
  <img src="./public/alder-logo.svg" alt="Fly from ALDER — Alder Island International Airport" width="360" />
</p>

<h1 align="center">Fly from ALDER</h1>
<p align="center">
  <strong>Alder Island International Airport (ALDER)</strong> — single-player Tower &amp; Ground air traffic control and airside operations simulator built with React 19, TypeScript, Vite, Rapier2D WASM, and a read-only HiDPI 2D canvas.
</p>

<p align="center">
  <a href="./architecture.html">Architecture &amp; Internals</a> ·
  <a href="./privacy.html">Privacy Policy</a> ·
  <a href="./docs/REPO_MAP.md">Repo Map</a> ·
  <a href="./LICENSE">MIT License</a>
</p>

---

## Highlights

- **DOM-free deterministic simulation:** `src/model/` runs zero-DOM physics at 60 Hz with seeded PRNG and FNV-1a hashes so shifts, replays, and `-30s` rewinds are reproducible.
- **Read-only HiDPI canvas:** `src/view/canvas/` renders runways, curved taxiway fillets, stands, glass jetbridges, GSE vehicles, typed-array people pools, lighting, and zoomable radar traces without mutating `SimState`.
- **TCAS II v7.1 &amp; FIFO/hybrid arrival queues:** 4 Hz pilot brain vertical advisories (rotorcraft TA-only) paired with per-runway arrival sequencing that auto-holds trailing traffic while preserving established-final spacing.
- **Full airframe &amp; resource conservation:** Arrivals land, vacate, taxi, dock, turn around under IGOM phases, push back with tug/escort coordination, taxi out, and climb out as departures.
- **Local-first &amp; offline-ready:** Zero accounts, zero cookies, zero analytics, zero backend servers, 700 bundled local SVG assets, and multi-page service worker precaching (`./index.html`, `./privacy.html`, `./architecture.html`).
- **Verified quality bar:** `0` guardrail errors, `70/70` Vitest suites (`470/470` tests), `ALDER` graph validation (`4` runway ends, `393` nodes, `735` directed edges), and `1,728,317` bytes total gzip build (under `2,500,000` bytes).

---

## Architecture Visuals

> Diagrams below are architectural snapshots from `visuals/`. Earlier plates (`01`–`04`) use the repository's prior working name (`TWR CTRL`) and snapshot counts (`62` suites / `411` tests). Current verified state is **Fly from ALDER** (`70` suites / `470` tests, `ALDER` sole registered airport, `393` nodes, `735` edges). See [architecture.html](./architecture.html) for live vs. scaffolded engine status.

### System Architecture &amp; MVC Boundaries

![System architecture separating UI, controller, deterministic simulation, and read-only canvas](./visuals/01_game_architecture.png)

### Exploded Control-Tower Stack

![Exploded isometric architecture stack of Fly from ALDER](./visuals/03_architecture_exploded.png)

### Runtime Tick Loop (60 Hz / 4 Hz / 1 Hz)

![Deterministic 60 Hz simulation step and frequency stratification](./visuals/02_runtime_tick_loop.png)

### Engine Suite Overview

![Engine suite sized by lines of code around AirportBrain](./visuals/04_engines_horology.png)

### Land-to-Takeoff Conserved Airframe Lifecycle

![Single conserved airframe lifecycle from approach through turnaround and climb-out](./visuals/09_land_to_takeoff_ops.png)

### Additional Operations Plates

| Plate | Image | Interactive HTML |
| :--- | :--- | :--- |
| Airside operations | [05_airside_ops.png](./visuals/05_airside_ops.png) | [05_airside_ops.html](./visuals/05_airside_ops.html) |
| Ground operations | [06_ground_ops.png](./visuals/06_ground_ops.png) | [06_ground_ops.html](./visuals/06_ground_ops.html) |
| Arriving flight operations | [07_arriving_flight_ops.png](./visuals/07_arriving_flight_ops.png) | [07_arriving_flight_ops.html](./visuals/07_arriving_flight_ops.html) |
| Departing flight operations | [08_departing_flight_ops.png](./visuals/08_departing_flight_ops.png) | [08_departing_flight_ops.html](./visuals/08_departing_flight_ops.html) |

---

## Documentation &amp; Repo Map

- **Standalone web pages (built with the app):**
  - [architecture.html](./architecture.html) — runtime flow, live executing engines vs. descriptor-only MECE scaffolding, chunking, and guardrails.
  - [privacy.html](./privacy.html) — UK privacy notice, `tower.1.*` `localStorage` inventory, URL query disclosure, optional voice synthesis caveat, fictional-airlines disclaimer, and local-data clearing control.
- **Repository navigation (`docs/`):**
  - [docs/REPO_MAP.md](./docs/REPO_MAP.md) — auto-generated master index, hotspots, and file manifest.
  - Shards: [controller](./docs/repo-map/controller.md), [model-core](./docs/repo-map/model-core.md), [model-engines](./docs/repo-map/model-engines.md), [model-domain](./docs/repo-map/model-domain.md), [model-realism](./docs/repo-map/model-realism.md), [view-canvas](./docs/repo-map/view-canvas.md), [view-ui](./docs/repo-map/view-ui.md), [styles](./docs/repo-map/styles.md), [data-scripts](./docs/repo-map/data-scripts.md), [tests](./docs/repo-map/tests.md).
- **Status audits (`docs/audit/`):**
  - [ALDER Estuary Status](./docs/audit/ALDER_ESTUARY_STATUS.md)
  - [Ground Ops Handoff Status](./docs/audit/GROUND_OPS_HANDOFF_STATUS.md)
  - [Handoff Baseline Status](./docs/audit/HANDOFF_BASELINE_STATUS.md)
- **Engineering guardrails:** [AGENTS.md](./AGENTS.md)

---

## Quick Start

Requires Node 20.19+ or Node 22.12+:

```sh
npm ci
npm run dev
```

## Scripts

```sh
npm run dev                # Start local Vite dev server
npm run build              # Validate ALDER airport data + build production dist/
npm run preview            # Preview production build locally
npm run typecheck          # Strict TypeScript check (tsc --noEmit)
npm test                   # Run full Vitest suite (70 suites / 470 tests)
npm run validate:airports  # Validate ALDER runway ends, nodes & directed edges
npm run guardrails         # Static MVC, determinism & architecture guardrails
npm run guardrails:realism # Run physical realism guardrail tests
npm run verify:build       # Verify HTML pages, chunk isolation, SW precache & < 2.5 MB gzip
npm run map                # Rebuild docs/REPO_MAP.md and shards
```

## Project Layout

```text
.
├── index.html            # Game entry point
├── privacy.html          # Dedicated Privacy Policy page
├── architecture.html     # Dedicated Architecture and Internals page
├── vite.config.ts        # Multi-page Vite build, chunk isolation & SW precache
├── public/               # ALDER logo, SVG/PNG icons & PWA manifest
├── src/
│   ├── model/            # DOM-free deterministic simulation kernel
│   ├── view/             # Read-only HiDPI Canvas, 700 SVG assets, React UI & CSS
│   ├── controller/       # Input, commands, VHF radio, URL state, metadata & storage
│   └── pages/            # Standalone React entries for privacy.html & architecture.html
├── tests/                # Vitest unit, engine, realism, surface & UI suites
├── scripts/              # Airport validation, offline SW template, build verify & repo map
├── visuals/              # Architecture & operational diagrams (PNG + HTML)
└── docs/                 # Repo map & audit notes
```

---

## Privacy, Disclaimer &amp; Contact

- **Developer:** ProdiGiniX Solutions (Not Registered anywhere), United Kingdom
- **Contact:** Gautam Bansal (`Gautam.Bansal@warwick.ac.uk`)
- **Hosting:** Vercel ([privacy policy](https://vercel.com/legal/privacy-policy))
- **Source:** [github.com/gautam7-github/FlyFromAdler-BrowserGame](https://github.com/gautam7-github/FlyFromAdler-BrowserGame)

All airlines, callsigns, liveries, schedules, and **Adler Island International Airport (`ALDER`)** are fictional. No real-world airline endorses, sponsors, or is affiliated with this game. Do not use this simulator for real-world flight planning, navigation, pilot training, or air traffic control.

## License

Released under the [MIT License](./LICENSE). Copyright (c) 2026 Gautam Bansal (ProdiGiniX Solutions).
