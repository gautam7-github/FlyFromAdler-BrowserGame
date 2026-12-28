<p align="center">
  <img src="./public/alder-logo.svg" alt="Fly From ADLER — Alder Island International Airport" width="360" />
</p>

<h1 align="center">Fly From ADLER</h1>
<p align="center">
  <strong>Alder Island International Airport (ADLER)</strong> — single-player Tower &amp; Ground air traffic control and airside operations simulator built with React 19, TypeScript, Vite, Rapier2D WASM, and a read-only HiDPI 2D canvas.
</p>

<p align="center">
  <a href="./src/pages/architecture/index.html">Architecture &amp; Internals</a> ·
  <a href="./src/pages/privacy/index.html">Privacy Policy</a> ·
  <a href="./docs/DESIGN_SYSTEM.md">Design System</a> ·
  <a href="./docs/AIRPORT_EDITING.md">Airport Editing</a> ·
  <a href="./docs/REPO_MAP.md">Repo Map</a> ·
  <a href="./LICENSE">MIT License</a>
</p>

---

## Highlights

- **DOM-free deterministic simulation:** `src/model/` runs zero-DOM physics at 60 Hz with seeded PRNG and FNV-1a hashes so shifts, replays, and `-30s` rewinds are reproducible.
- **Read-only HiDPI canvas:** `src/view/canvas/` renders runways, curved taxiway fillets, stands, glass jetbridges, GSE vehicles, typed-array people pools, lighting, and zoomable radar traces without mutating `SimState`.
- **TCAS II v7.1 &amp; FIFO/hybrid arrival queues:** 4 Hz pilot brain vertical advisories (rotorcraft TA-only) paired with per-runway arrival sequencing that auto-holds trailing traffic while preserving established-final spacing.
- **Full airframe &amp; resource conservation:** Arrivals land, vacate, taxi, dock, turn around under IGOM phases, push back with tug/escort coordination, taxi out, and climb out as departures.
- **Local-first &amp; offline-ready:** Zero accounts, zero cookies, zero analytics, zero backend servers, 700 bundled local SVG assets, and multi-page service worker precaching for `./index.html`, `./features.html`, `./how-to-play.html`, `./privacy.html`, and `./architecture.html`. Each HTML entry lives in its own folder under `src/pages/<page>/index.html` and builds to the site root.
- **Unified component design system:** Canonical `mac-tab-track` / `mac-tab-btn` tab groups and segmented controls, fixed-size dropdowns/popovers, and a complete component/state catalog across the workstation, launch screen, dialogs, field canvas, and info pages — see [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) and the [design-system shards](./docs/design-system/).
- **Verified quality bar:** `0` guardrail errors, `75/75` Vitest test files (`497/497` tests), `ADLER` graph validation (`4` runway ends, `613` nodes, `1,192` directed edges), and `2,444,527` bytes total gzip build (under `2,500,000` bytes).

---

## Architecture Diagrams

All architecture and operations diagrams from `docs/artifacts/visuals/` (`png/` renders with interactive `html/` sources). Regenerate or verify them with `npm run diagrams` / `npm run diagrams -- --check`. See [architecture.html](./src/pages/architecture/index.html) for live vs. scaffolded engine status.

### System Architecture & MVC Boundaries

[![System architecture separating UI, controller, deterministic simulation, and read-only canvas](./docs/artifacts/visuals/png/01_game_architecture.png)](./docs/artifacts/visuals/html/01_game_architecture.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/01_game_architecture.html) · [PNG](./docs/artifacts/visuals/png/01_game_architecture.png)</sub>

### Runtime Tick Loop (60 Hz / 4 Hz / 1 Hz)

[![Deterministic 60 Hz simulation step and frequency stratification](./docs/artifacts/visuals/png/02_runtime_tick_loop.png)](./docs/artifacts/visuals/html/02_runtime_tick_loop.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/02_runtime_tick_loop.html) · [PNG](./docs/artifacts/visuals/png/02_runtime_tick_loop.png)</sub>

### Exploded Control-Tower Stack

[![Exploded isometric architecture stack of Fly From ADLER](./docs/artifacts/visuals/png/03_architecture_exploded.png)](./docs/artifacts/visuals/html/03_architecture_exploded.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/03_architecture_exploded.html) · [PNG](./docs/artifacts/visuals/png/03_architecture_exploded.png)</sub>

### Engine Suite Overview

[![Engine suite sized by lines of code around AirportBrain](./docs/artifacts/visuals/png/04_engines_horology.png)](./docs/artifacts/visuals/html/04_engines_horology.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/04_engines_horology.html) · [PNG](./docs/artifacts/visuals/png/04_engines_horology.png)</sub>

### Airside Operations

[![Airside operations architecture plate](./docs/artifacts/visuals/png/05_airside_ops.png)](./docs/artifacts/visuals/html/05_airside_ops.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/05_airside_ops.html) · [PNG](./docs/artifacts/visuals/png/05_airside_ops.png)</sub>

### Ground Operations

[![Ground operations architecture plate](./docs/artifacts/visuals/png/06_ground_ops.png)](./docs/artifacts/visuals/html/06_ground_ops.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/06_ground_ops.html) · [PNG](./docs/artifacts/visuals/png/06_ground_ops.png)</sub>

### Arriving Flight Operations

[![Arriving flight operations architecture plate](./docs/artifacts/visuals/png/07_arriving_flight_ops.png)](./docs/artifacts/visuals/html/07_arriving_flight_ops.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/07_arriving_flight_ops.html) · [PNG](./docs/artifacts/visuals/png/07_arriving_flight_ops.png)</sub>

### Departing Flight Operations

[![Departing flight operations architecture plate](./docs/artifacts/visuals/png/08_departing_flight_ops.png)](./docs/artifacts/visuals/html/08_departing_flight_ops.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/08_departing_flight_ops.html) · [PNG](./docs/artifacts/visuals/png/08_departing_flight_ops.png)</sub>

### Land-to-Takeoff Conserved Airframe Lifecycle

[![Single conserved airframe lifecycle from approach through turnaround and climb-out](./docs/artifacts/visuals/png/09_land_to_takeoff_ops.png)](./docs/artifacts/visuals/html/09_land_to_takeoff_ops.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/09_land_to_takeoff_ops.html) · [PNG](./docs/artifacts/visuals/png/09_land_to_takeoff_ops.png)</sub>

### TCAS Operations

[![TCAS II v7.1 operations architecture plate](./docs/artifacts/visuals/png/10_tcas_ops.png)](./docs/artifacts/visuals/html/10_tcas_ops.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/10_tcas_ops.html) · [PNG](./docs/artifacts/visuals/png/10_tcas_ops.png)</sub>

### Gate Operations

[![Gate, stand and turnaround operations architecture plate](./docs/artifacts/visuals/png/11_gate_ops.png)](./docs/artifacts/visuals/html/11_gate_ops.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/11_gate_ops.html) · [PNG](./docs/artifacts/visuals/png/11_gate_ops.png)</sub>

### Agentic Harness Blueprint

[![Agents, guardrails, skills and scripts blueprint](./docs/artifacts/visuals/png/12_agentic_harness.png)](./docs/artifacts/visuals/html/12_agentic_harness.html)

<sub>[Open interactive diagram](./docs/artifacts/visuals/html/12_agentic_harness.html) · [PNG](./docs/artifacts/visuals/png/12_agentic_harness.png)</sub>

---

## Screenshots

QA screenshots captured by `npm run screenshots` and stored by section/page under [`docs/artifacts/screenshots/`](./docs/artifacts/screenshots). Open the [interactive gallery](./docs/artifacts/screenshots/index.html) or view the [JSON report](./docs/artifacts/screenshots/report.json). All README media lives under `docs/artifacts/`.

### Launch

| | |
| :---: | :---: |
| [![Start Menu (Top / Hero)](./docs/artifacts/screenshots/launch/01-start-menu-top.png)](./docs/artifacts/screenshots/launch/01-start-menu-top.png)<br/><sub>Start Menu (Top / Hero) — Cold-start default launch screen</sub> | [![Start Menu (Scrolled / Options)](./docs/artifacts/screenshots/launch/02-start-menu-options.png)](./docs/artifacts/screenshots/launch/02-start-menu-options.png)<br/><sub>Start Menu (Scrolled / Options) — Mode, difficulty, weather, seed & autosave options</sub> |

### Layout

| | |
| :---: | :---: |
| [![Cold Start (Dock Hidden, Radar Active)](./docs/artifacts/screenshots/layout/03-cold-start-layout.png)](./docs/artifacts/screenshots/layout/03-cold-start-layout.png)<br/><sub>Cold Start (Dock Hidden, Radar Active) — Empty Flight Control pane stays hidden so map fills center</sub> | [![Paused State (Amber Menu Bar Clock)](./docs/artifacts/screenshots/layout/04-paused-state.png)](./docs/artifacts/screenshots/layout/04-paused-state.png)<br/><sub>Paused State (Amber Menu Bar Clock)</sub> |
| [![Left Tool Rail Collapsed](./docs/artifacts/screenshots/layout/05-layout-rail-collapsed.png)](./docs/artifacts/screenshots/layout/05-layout-rail-collapsed.png)<br/><sub>Left Tool Rail Collapsed</sub> | [![Strips Folded (Full-Height Radar)](./docs/artifacts/screenshots/layout/06-layout-strips-folded.png)](./docs/artifacts/screenshots/layout/06-layout-strips-folded.png)<br/><sub>Strips Folded (Full-Height Radar)</sub> |
| [![Radar Hidden (Full-Height Strips)](./docs/artifacts/screenshots/layout/07-layout-radar-hidden.png)](./docs/artifacts/screenshots/layout/07-layout-radar-hidden.png)<br/><sub>Radar Hidden (Full-Height Strips)</sub> |  |

### Toolbar & Role Switching

| | |
| :---: | :---: |
| [![Role Dropdown Open](./docs/artifacts/screenshots/toolbar/08-toolbar-role-menu.png)](./docs/artifacts/screenshots/toolbar/08-toolbar-role-menu.png)<br/><sub>Role Dropdown Open</sub> | [![Role · TWR](./docs/artifacts/screenshots/toolbar/09-role-twr.png)](./docs/artifacts/screenshots/toolbar/09-role-twr.png)<br/><sub>Role · TWR — Tower scope filter</sub> |
| [![Role · GND](./docs/artifacts/screenshots/toolbar/09-role-gnd.png)](./docs/artifacts/screenshots/toolbar/09-role-gnd.png)<br/><sub>Role · GND — Ground scope filter</sub> | [![Role · ALL](./docs/artifacts/screenshots/toolbar/09-role-all.png)](./docs/artifacts/screenshots/toolbar/09-role-all.png)<br/><sub>Role · ALL — Combined scope</sub> |
| [![Speed Multiplier Dropdown Open](./docs/artifacts/screenshots/toolbar/10-toolbar-speed-menu.png)](./docs/artifacts/screenshots/toolbar/10-toolbar-speed-menu.png)<br/><sub>Speed Multiplier Dropdown Open</sub> | [![Menu Popover](./docs/artifacts/screenshots/toolbar/11-toolbar-more-menu.png)](./docs/artifacts/screenshots/toolbar/11-toolbar-more-menu.png)<br/><sub>Menu Popover — Session, camera views, display & help</sub> |

### Views & Camera

| | |
| :---: | :---: |
| [![Display View · RADAR](./docs/artifacts/screenshots/views/12-view-radar.png)](./docs/artifacts/screenshots/views/12-view-radar.png)<br/><sub>Display View · RADAR — Dedicated 15 NM TRACON radar with range rings</sub> | [![Display View · WX](./docs/artifacts/screenshots/views/12-view-wx.png)](./docs/artifacts/screenshots/views/12-view-wx.png)<br/><sub>Display View · WX — Precipitation & weather scope</sub> |
| [![Display View · FIELD](./docs/artifacts/screenshots/views/12-view-field.png)](./docs/artifacts/screenshots/views/12-view-field.png)<br/><sub>Display View · FIELD — Island estuary surface field</sub> | [![Camera · 4 NM final](./docs/artifacts/screenshots/views/13-cam-4nm-final.png)](./docs/artifacts/screenshots/views/13-cam-4nm-final.png)<br/><sub>Camera · 4 NM final — Approach final corridor close-up</sub> |
| [![Camera · Active threshold](./docs/artifacts/screenshots/views/13-cam-threshold.png)](./docs/artifacts/screenshots/views/13-cam-threshold.png)<br/><sub>Camera · Active threshold — Runway end threshold, ALS & markings</sub> | [![Camera · Fit airport](./docs/artifacts/screenshots/views/13-cam-fit.png)](./docs/artifacts/screenshots/views/13-cam-fit.png)<br/><sub>Camera · Fit airport — Full ADLER estuary island overview</sub> |
| [![Zoomed Apron · Piers, Stands & Labels](./docs/artifacts/screenshots/views/14-cam-zoomed-apron.png)](./docs/artifacts/screenshots/views/14-cam-zoomed-apron.png)<br/><sub>Zoomed Apron · Piers, Stands & Labels — High-zoom label collision check (Pier A/B/C, East Cargo, R01)</sub> |  |

### Overlays

| | |
| :---: | :---: |
| [![Floating Weather & ATIS Card ON](./docs/artifacts/screenshots/overlays/15-overlay-weather-card.png)](./docs/artifacts/screenshots/overlays/15-overlay-weather-card.png)<br/><sub>Floating Weather & ATIS Card ON</sub> | [![Taxiway Labels Toggled OFF](./docs/artifacts/screenshots/overlays/16-overlay-taxi-labels-off.png)](./docs/artifacts/screenshots/overlays/16-overlay-taxi-labels-off.png)<br/><sub>Taxiway Labels Toggled OFF</sub> |
| [![Landside Traffic Toggled OFF](./docs/artifacts/screenshots/overlays/17-overlay-landside-off.png)](./docs/artifacts/screenshots/overlays/17-overlay-landside-off.png)<br/><sub>Landside Traffic Toggled OFF</sub> | [![Left Rail Custom Tooltip](./docs/artifacts/screenshots/overlays/18-overlay-rail-tooltip.png)](./docs/artifacts/screenshots/overlays/18-overlay-rail-tooltip.png)<br/><sub>Left Rail Custom Tooltip</sub> |

### Dialogs & Search

| | |
| :---: | :---: |
| [![Dialog · Runway Status & Closures](./docs/artifacts/screenshots/dialogs/20-dialog-runways.png)](./docs/artifacts/screenshots/dialogs/20-dialog-runways.png)<br/><sub>Dialog · Runway Status & Closures</sub> | [![Dialog · Weather, ATIS & Runways](./docs/artifacts/screenshots/dialogs/21-dialog-weather.png)](./docs/artifacts/screenshots/dialogs/21-dialog-weather.png)<br/><sub>Dialog · Weather, ATIS & Runways</sub> |
| [![Dialog · Settings](./docs/artifacts/screenshots/dialogs/22-dialog-settings.png)](./docs/artifacts/screenshots/dialogs/22-dialog-settings.png)<br/><sub>Dialog · Settings</sub> | [![Dialog · Shift Summary](./docs/artifacts/screenshots/dialogs/24-dialog-shift-summary.png)](./docs/artifacts/screenshots/dialogs/24-dialog-shift-summary.png)<br/><sub>Dialog · Shift Summary</sub> |
| [![Find Palette (Live Search "A0")](./docs/artifacts/screenshots/dialogs/25-dialog-find-search.png)](./docs/artifacts/screenshots/dialogs/25-dialog-find-search.png)<br/><sub>Find Palette (Live Search "A0")</sub> |  |

### Flight Strips

| | |
| :---: | :---: |
| [![Strip Filter Dropdown Open](./docs/artifacts/screenshots/strips/26-strips-filter-menu.png)](./docs/artifacts/screenshots/strips/26-strips-filter-menu.png)<br/><sub>Strip Filter Dropdown Open</sub> | [![Live Strips (All Flights)](./docs/artifacts/screenshots/strips/27-strips-live-all.png)](./docs/artifacts/screenshots/strips/27-strips-live-all.png)<br/><sub>Live Strips (All Flights) — Needs action & Monitoring sorted live</sub> |
| [![Strips ⋯ Actions Menu](./docs/artifacts/screenshots/strips/28-strips-actions-menu.png)](./docs/artifacts/screenshots/strips/28-strips-actions-menu.png)<br/><sub>Strips ⋯ Actions Menu</sub> |  |

### Flight Control & Live Actions

| | |
| :---: | :---: |
| [![Flight control Approach path (3.0°)](./docs/artifacts/screenshots/action/32-fc-approach-path.png)](./docs/artifacts/screenshots/action/32-fc-approach-path.png)<br/><sub>Flight control Approach path (3.0°) — Airline SVG logo, glideslope & live Radar trace</sub> | [![Flight control Telemetry & vectors](./docs/artifacts/screenshots/action/33-fc-telemetry-vectors.png)](./docs/artifacts/screenshots/action/33-fc-telemetry-vectors.png)<br/><sub>Flight control Telemetry & vectors — Editable ALT/SPD/HDG hero cards</sub> |
| [![Flight control Console](./docs/artifacts/screenshots/action/34-fc-command-terminal.png)](./docs/artifacts/screenshots/action/34-fc-command-terminal.png)<br/><sub>Flight control Console — Per-flight radio transcript & CLI input</sub> | [![Live Clearance Transmitted](./docs/artifacts/screenshots/action/35-action-live-clearance.png)](./docs/artifacts/screenshots/action/35-action-live-clearance.png)<br/><sub>Live Clearance Transmitted — Issued: "Report traffic" — check receipt & map route</sub> |
| [![Radio Command CLI (/) Active](./docs/artifacts/screenshots/action/39-action-cli-command.png)](./docs/artifacts/screenshots/action/39-action-cli-command.png)<br/><sub>Radio Command CLI (/) Active</sub> | [![Rewind 30s Executed](./docs/artifacts/screenshots/action/40-action-rewind.png)](./docs/artifacts/screenshots/action/40-action-rewind.png)<br/><sub>Rewind 30s Executed</sub> |

### Timetable

| | |
| :---: | :---: |
| [![Timetable inline Gantt ON (UTC)](./docs/artifacts/screenshots/timetable/41-timetable-gantt-on.png)](./docs/artifacts/screenshots/timetable/41-timetable-gantt-on.png)<br/><sub>Timetable inline Gantt ON (UTC)</sub> | [![Timetable filtered & timeline OFF (UTC+1)](./docs/artifacts/screenshots/timetable/42-timetable-filtered-local.png)](./docs/artifacts/screenshots/timetable/42-timetable-filtered-local.png)<br/><sub>Timetable filtered & timeline OFF (UTC+1)</sub> |
| [![Timetable Show more expanded](./docs/artifacts/screenshots/timetable/42b-timetable-show-more.png)](./docs/artifacts/screenshots/timetable/42b-timetable-show-more.png)<br/><sub>Timetable Show more expanded</sub> |  |

### Radio & ATIS

| | |
| :---: | :---: |
| [![Radio Dock · TWR Live Transcript](./docs/artifacts/screenshots/radio/43-radio-twr-live.png)](./docs/artifacts/screenshots/radio/43-radio-twr-live.png)<br/><sub>Radio Dock · TWR Live Transcript</sub> | [![Radio Dock · ATIS Expanded](./docs/artifacts/screenshots/radio/44-radio-atis-expanded.png)](./docs/artifacts/screenshots/radio/44-radio-atis-expanded.png)<br/><sub>Radio Dock · ATIS Expanded</sub> |
| [![Radio Dock · ALL Filter](./docs/artifacts/screenshots/radio/45-radio-all.png)](./docs/artifacts/screenshots/radio/45-radio-all.png)<br/><sub>Radio Dock · ALL Filter</sub> | [![Radio Dock · RAMP Filter](./docs/artifacts/screenshots/radio/45-radio-ramp.png)](./docs/artifacts/screenshots/radio/45-radio-ramp.png)<br/><sub>Radio Dock · RAMP Filter</sub> |

### Themes

| | |
| :---: | :---: |
| [![Theme · NIGHT Lighting](./docs/artifacts/screenshots/themes/47-theme-night.png)](./docs/artifacts/screenshots/themes/47-theme-night.png)<br/><sub>Theme · NIGHT Lighting — Solar lighting across estuary, wetlands, terminals & runway lights</sub> | [![Theme · DUSK Lighting](./docs/artifacts/screenshots/themes/47-theme-dusk.png)](./docs/artifacts/screenshots/themes/47-theme-dusk.png)<br/><sub>Theme · DUSK Lighting — Solar lighting across estuary, wetlands, terminals & runway lights</sub> |
| [![Theme · OBSIDIAN Lighting](./docs/artifacts/screenshots/themes/47-theme-obsidian.png)](./docs/artifacts/screenshots/themes/47-theme-obsidian.png)<br/><sub>Theme · OBSIDIAN Lighting — Solar lighting across estuary, wetlands, terminals & runway lights</sub> |  |

### Responsive Layouts

| | |
| :---: | :---: |
| [![Standard Laptop (1280×720)](./docs/artifacts/screenshots/responsive/48-responsive-1280x720.png)](./docs/artifacts/screenshots/responsive/48-responsive-1280x720.png)<br/><sub>Standard Laptop (1280×720)</sub> | [![Wide Workstation (1920×1080)](./docs/artifacts/screenshots/responsive/49-responsive-1920x1080.png)](./docs/artifacts/screenshots/responsive/49-responsive-1920x1080.png)<br/><sub>Wide Workstation (1920×1080)</sub> |

### Mobile

| | |
| :---: | :---: |
| [![Mobile 390×844 FIELD](./docs/artifacts/screenshots/mobile/50-mobile-1-field.png)](./docs/artifacts/screenshots/mobile/50-mobile-1-field.png)<br/><sub>Mobile 390×844 FIELD</sub> | [![Mobile 390×844 STRIPS](./docs/artifacts/screenshots/mobile/50-mobile-2-strips.png)](./docs/artifacts/screenshots/mobile/50-mobile-2-strips.png)<br/><sub>Mobile 390×844 STRIPS</sub> |
| [![Mobile 390×844 TIMETABLE](./docs/artifacts/screenshots/mobile/50-mobile-3-timetable.png)](./docs/artifacts/screenshots/mobile/50-mobile-3-timetable.png)<br/><sub>Mobile 390×844 TIMETABLE</sub> | [![Mobile 390×844 RADIO](./docs/artifacts/screenshots/mobile/50-mobile-4-radio.png)](./docs/artifacts/screenshots/mobile/50-mobile-4-radio.png)<br/><sub>Mobile 390×844 RADIO</sub> |
| [![Mobile 390×844 RADAR](./docs/artifacts/screenshots/mobile/50-mobile-5-radar.png)](./docs/artifacts/screenshots/mobile/50-mobile-5-radar.png)<br/><sub>Mobile 390×844 RADAR</sub> |  |

---

## Documentation &amp; Repo Map

- **Standalone web pages (one folder per page under `src/pages/<page>/index.html`, built to the site root):**
  - [architecture.html](./src/pages/architecture/index.html) — runtime flow, live executing engines vs. descriptor-only MECE scaffolding, chunking, and guardrails.
  - [features.html](./src/pages/features/index.html) & [how-to-play.html](./src/pages/how-to-play/index.html) — feature fleet/livery showcase and the illustrated player guide.
  - [privacy.html](./src/pages/privacy/index.html) — UK privacy notice, `tower.1.*` `localStorage` inventory, URL query disclosure, optional voice synthesis caveat, fictional-airlines disclaimer, and local-data clearing control.
  - [home / game entry](./src/pages/home/index.html) — main simulator entry (`index.html`).
- **Repository navigation (`docs/`):**
  - [docs/DESIGN_SYSTEM.md](./docs/DESIGN_SYSTEM.md) — design-system landing with core rules, ownership map, and links to the shard catalog under [`docs/design-system/`](./docs/design-system/): [foundations](./docs/design-system/foundations.md), [primitives](./docs/design-system/primitives.md), [inputs](./docs/design-system/inputs.md), [shell & toolbar](./docs/design-system/shell-toolbar.md), [launch](./docs/design-system/launch.md), [flight control](./docs/design-system/flight-control.md), [dock panels](./docs/design-system/dock-panels.md), [strips & arrivals](./docs/design-system/strips-arrivals.md), [dialogs & overlays](./docs/design-system/dialogs-overlays.md), [data viz](./docs/design-system/data-viz.md), [field canvas](./docs/design-system/field-canvas.md), [info pages](./docs/design-system/info-pages.md), [accessibility & motion](./docs/design-system/accessibility-motion.md). Each shard lists component anatomy, exact tokens/geometry, every state (default/hover/active/focus/disabled/selected/warn/danger/paused/error), behaviour, interaction, and microinteraction timings.
  - [docs/REPO_MAP.md](./docs/REPO_MAP.md) — auto-generated master index, hotspots, and file manifest.
  - Shards: [controller](./docs/repo-map/controller.md), [model-core](./docs/repo-map/model-core.md), [model-engines](./docs/repo-map/model-engines.md), [model-domain](./docs/repo-map/model-domain.md), [model-realism](./docs/repo-map/model-realism.md), [view-canvas](./docs/repo-map/view-canvas.md), [view-ui](./docs/repo-map/view-ui.md), [styles](./docs/repo-map/styles.md), [data-scripts](./docs/repo-map/data-scripts.md), [tests](./docs/repo-map/tests.md).
  - **Media artifacts:** architecture diagrams in [`docs/artifacts/visuals/`](./docs/artifacts/visuals) (`html/` interactive sources, `png/` renders) and QA captures in [`docs/artifacts/screenshots/`](./docs/artifacts/screenshots) (grouped by section/page with a filterable gallery).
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
npm run dev                # Start local Vite dev server (root: src/)
npm run build              # Validate ADLER airport data + build production dist/
npm run preview            # Preview production build locally
npm run typecheck          # Strict TypeScript check (tsc --noEmit)
npm test                   # Run full Vitest suite (75 files / 497 tests)
npm run gate               # Run guardrails, typecheck, airport validation, map check & tests
npm run validate:airports  # Validate ADLER runway ends, nodes & directed edges
npm run guardrails         # Static MVC, determinism & architecture guardrails
npm run guardrails:realism # Run physical realism guardrail tests
npm run verify:build       # Verify HTML pages, chunk isolation, SW precache & < 2.5 MB gzip
npm run diagrams           # Lint/render docs/artifacts/visuals diagrams + sync WebP assets
npm run screenshots        # Capture annotated QA screenshots into docs/artifacts/screenshots/
npm run map                # Rebuild docs/REPO_MAP.md and shards
```

## Project Layout

```text
.
├── vite.config.ts        # Vite root=src/, multi-page build to dist/ root, chunk isolation & SW precache
├── public/               # ADLER logo, PWA icons/manifest, guide & diagram WebP assets
├── src/
│   ├── main.tsx          # App bootstrap & stylesheet imports
│   ├── offline.ts        # Service worker registration
│   ├── model/            # DOM-free deterministic simulation kernel
│   ├── view/             # Read-only HiDPI Canvas, 700 SVG assets, React UI, styles & design system
│   ├── controller/       # Input, commands, VHF radio, URL state, metadata & storage
│   └── pages/            # One dedicated folder per page (HTML + TSX co-located)
│       ├── home/index.html              # Game entry point → dist/index.html
│       ├── features/{index.html,index.tsx}        # Features page → dist/features.html
│       ├── how-to-play/{index.html,index.tsx}     # Player guide → dist/how-to-play.html
│       ├── how-to-play/guide-diagrams.tsx         # Guide diagram illustrations
│       ├── privacy/{index.html,index.tsx}         # Privacy Policy → dist/privacy.html
│       ├── architecture/{index.html,index.tsx}    # Architecture page → dist/architecture.html
│       └── shared/InfoDocLayout.tsx                # Shared info-page layout shell
├── tests/                # Vitest unit, engine, realism, surface & UI suites
├── scripts/              # Airport validation, QA screenshots/diagrams, SW template, build verify & repo map
└── docs/                 # Documentation, media artifacts & repo map
    ├── artifacts/        # Generated visual & QA artifacts
    │   ├── visuals/      # Architecture & operational diagrams
    │   │   ├── html/     # Interactive HTML diagram sources
    │   │   └── png/      # Rendered diagram PNGs
    │   └── screenshots/  # QA screenshots grouped by section/page + gallery
    ├── DESIGN_SYSTEM.md  # Design-system landing (rules, ownership map, shard links)
    ├── design-system/    # Component/state catalog shards (13 files)
    │   ├── foundations.md          # Tokens, typography, geometry, elevation, breakpoints
    │   ├── primitives.md           # Tabs, segments, buttons, toolbar, forms, dialog, grid, tooltip
    │   ├── inputs.md               # AlderSelect, text/search/number inputs, toggles, sliders, validation
    │   ├── shell-toolbar.md        # Workstation grid, splitters, toolbar, menus, rail, mobile shell
    │   ├── launch.md               # Launch shell, cards, sandbox, controls, More popover
    │   ├── flight-control.md       # Flight Control deck, clearances, vectors, glideslope, CLI
    │   ├── dock-panels.md          # Bottom dock, timetable, Gantt, radar, radio
    │   ├── strips-arrivals.md      # Strip rail rows/states, arrival queue, workspace strips
    │   ├── dialogs-overlays.md     # Modals, Debrief, banners, chips, toasts
    │   ├── data-viz.md             # Airport Profile, charts, wind rose, timelines, legends
    │   ├── field-canvas.md         # Field, day/night, aircraft, GSE, radar scope
    │   ├── info-pages.md           # Info page frame, how-to, privacy, features, architecture
    │   └── accessibility-motion.md # ARIA, focus, contrast, motion ledger, CSS hygiene, gates
    └── repo-map/         # Generated repository map shards
```

---

## Privacy, Disclaimer &amp; Contact

- **Developer:** ProdiGiniX Solutions (Not Registered anywhere), United Kingdom
- **Contact:** Gautam Bansal (`Gautam.Bansal@warwick.ac.uk`)
- **Hosting:** Vercel ([privacy policy](https://vercel.com/legal/privacy-policy))
- **Source:** [github.com/gautam7-github/FlyFromAdler-BrowserGame](https://github.com/gautam7-github/FlyFromAdler-BrowserGame)

All airlines, callsigns, liveries, schedules, and **Alder Island International Airport (`ADLER`)** are fictional. No real-world airline endorses, sponsors, or is affiliated with this game. Do not use this simulator for real-world flight planning, navigation, pilot training, or air traffic control.

## License

Released under the [MIT License](./LICENSE). Copyright (c) 2026 Gautam Bansal (ProdiGiniX Solutions).
