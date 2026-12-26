---
name: engine-departures
description: Edit departure lineup, takeoff roll guards, RTO, climbout, SID spacing, or flight-deck flow state.
---

# Departures Engine

Owns `src/model/engines/departures-engine.ts`, `src/model/engines/airspace/index.ts`, and `src/model/engines/01-airspace/flight-deck-flow-sub.ts`.

## Rules
- Enforce all 7 takeoff roll guards: runway open, no airside vehicle/incident, wake timer expired, strip clear, flow slot & SID spacing (`180 s` same / `60 s` diverging / `120 s` other), de-icing/HOT valid, sufficient TORA.
- Keep `flight-deck-flow-sub.ts` pure and isolated (never import sibling `02-*`..`13-*` domains).
- Handle HOT expiry cleanly: never trap aircraft in `LINE_UP` without a valid re-queue or hold escape path.
- Conserve airframes: departures originate from parked/turned-around aircraft or valid timetable entries.

## Verify
- `npm run test:slice -- src/model/engines/departures-engine.ts` (`tests/ops/airborne-vectors.test.ts`, `tests/engines/mece-architecture.test.ts`, `tests/realism/deadlock-and-state-fixes.test.ts`).
