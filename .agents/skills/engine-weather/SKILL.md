---
name: engine-weather
description: Edit weather evolution, wind/gusts, runway mode/direction flips, LVP/VMC flags, or winter de-icing pads.
---

# Weather and Environment Engine

Owns `src/model/engines/weather-engine.ts`, `src/model/engines/environment/index.ts`, `src/model/flight/weather-instrument.ts`, and `src/model/engines/08-airfield-integrity/winter-deicing-sub.ts`.

## Rules
- Keep runway mode changes from closing every active runway simultaneously.
- Handle runway direction reversals safely so queued/taxiing aircraft do not strand on the opposite end.
- Trigger de-icing deterministically (`<= 3°C` wet/contaminated or visibility `< 4 km`), tracking Type I (`180 s`), Type IV (`120 s`), holdover expiry, and glycol runoff.
- Propagate night/LVP/weather changes cleanly to view layers without leaking browser globals into `src/model/`.

## Verify
- `npm run test:slice -- src/model/engines/weather-engine.ts` (`tests/surface/cold-wind.test.ts`, `tests/ui/night-propagation.test.ts`, `tests/engines/mece-architecture.test.ts`).
