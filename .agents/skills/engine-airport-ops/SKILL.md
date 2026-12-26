---
name: engine-airport-ops
description: Edit turnaround stage transitions, stand release tracking, timetable scheduling, or airport ops realism modules.
---

# Airport Ops Engine

Owns `src/model/engines/airport-ops-engine.ts`, `src/model/ops/{timetable,operations,init-traffic,heathrow-schedule}.ts`, and `src/model/realism/`.

## Rules
- Recycle landed airframes seamlessly from arrival into departure (preserve registration, airframe, and stand).
- Do not let distant/passing taxiing traffic indefinitely freeze a parked aircraft's turnaround progress.
- Update timetable milestones on touchdown, outbound ready, off-block, takeoff, go-around, and diversion.
- Enforce dual-bridge (`0.7×`), remote bay (`+600–900 s`, `2–5` buses), fuel delay (`5%`), and spill (`0.5%`) deterministically via seeded PRNG.

## Verify
- `npm run test:slice -- src/model/engines/airport-ops-engine.ts` (`tests/ops/timetable.test.ts`, `tests/engines/init-traffic.test.ts`, `tests/realism/people-and-ground-ops.test.ts`).
