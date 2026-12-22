# TWR CTRL — London Heathrow (EGLL) ATC & Airport Operations Simulator

A Vite + React 19 + TypeScript + HiDPI Canvas ATC and airport operations simulation set exclusively at **London Heathrow Airport (`EGLL`)**, engineered for high-fidelity NATS procedures and Airport CEO–class airside operations.

## Quick Start

Use Node 20.19+ or Node 22.12+:

```sh
npm ci
npm run dev
```

## Available Scripts

```sh
npm run dev               # Start local Vite dev server
npm run build             # Validate EGLL airport data + build production dist/
npm run preview           # Preview production build locally
npm run typecheck         # Strict TypeScript check (tsc --noEmit)
npm test                  # Run Vitest suite
npm run validate:airports # Validate EGLL geometry, fillets, tail clearances & connectivity
npm run guardrails        # Zero-dependency static realism & architecture guardrails
npm run verify:build      # Verify dist/ bundle and offline service worker manifest
npm run stress            # Seeded headless stress driver on EGLL
```

## Project Layout

```text
.
├── index.html            # Vite app entry point
├── package.json          # Project manifest & scripts
├── vite.config.ts        # Vite + offline service worker build config
├── tsconfig.json         # Strict TypeScript config
├── public/               # Static PWA manifest & icons
├── src/                  # Clean MVC architecture
│   ├── model/            # DOM-free deterministic 60 Hz sim kernel (index.ts, types.ts):
│   │   ├── engines/      #   8 dedicated engines (arrivals, departures, surface, airport-ops, comms, weather, safety, session)
│   │   ├── data/         #   Declarative airport & aircraft JSON (egll.json, aircraft.json)
│   │   ├── flight/       #   Airborne physics, arrivals, safety, weather & instruments
│   │   ├── surface/      #   Ground rail graph, surface control, exits, airside & ramp
│   │   ├── ops/          #   Exercises, scheduling, planning & operations
│   │   └── realism/      #   200-pt ops, 100-pt EGLL & 100-pt CAP 413 realism modules
│   ├── view/             # Presentation layer:
│   │   ├── canvas/       #   Read-only HiDPI 2D Canvas scope, taxiways, stands, lighting, surroundings
│   │   ├── components/   #   React 19 HUD, EFPS flight strips, tactical command deck, debrief
│   │   └── styles/       #   Scoped CSS design tokens, launch, shell, actions & HUD stylesheets
│   └── controller/       # Input, comms, validation & telemetry (core.ts):
│       ├── audio/        #   Web Audio soundscape & CAP 413 VHF radio comms queue
│       ├── airport/      #   Airport data loader, mod manager & geometry validator
│       └── telemetry/    #   Frame-budget monitor & web-worker metrics pipeline
├── tests/                # Vitest suites organized by domain:
│   ├── engines/          #   AirportBrain, GateEngine, GSE, Heathrow schedule & VHF radio
│   ├── realism/          #   200-point aviation & Airport CEO realism suites
│   ├── surface/          #   Stands, surroundings, wind, lighting & validator suites
│   ├── ui/               #   Tactical HUD, flight strips & viewport suites
│   └── legacy/           #   Archived pre-Heathrow-only EGKK/KSFO suites
├── scripts/
│   ├── airport/          #   EGLL generator, surroundings pipeline & airport validator
│   ├── build/            #   Offline service worker template & production build verifier
│   └── quality/          #   Guardrails checker, stress & Monte Carlo runners
├── docs/
│   ├── architecture/     #   System architecture & realism audit/roadmap
│   ├── specs/            #   Airport data, surface & verification specs
│   ├── benchmarks/       #   Peak throughput & stress reports
│   └── history/          #   Historical build notes
├── AGENTS.md             # Always-on realism & architecture rules
└── .agents/              # Guardrails reviewer agent, hooks & repository skills
```

## Key Documentation

- [Realism Audit & Airport CEO Roadmap](./docs/architecture/REALISM_AUDIT_AND_ROADMAP.md)
- [System Architecture & Target Modularity](./docs/architecture/ARCHITECTURE.md)
- [Airport Data Schema & Provenance](./docs/specs/airport-data.md)
- [Aircraft Stands 100-Point Spec](./docs/specs/surface-stands-100.md)
- [Taxiways 100-Point Spec](./docs/surface-taxiways-100.md)
