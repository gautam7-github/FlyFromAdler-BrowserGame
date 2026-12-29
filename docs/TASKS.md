# Air & Ground Traffic Smoothness — Atomic Task Queue

Goal: Eliminate step jumps, stop-start oscillations, instant heading/pitch snaps, and binary yield freezes across airborne arrivals/departures/TCAS/helicopters (`S1`–`S10`) and ground taxi/pushback/Follow-Me/GSE motion (`S11`–`S20`).

Previous queue (`T1`–`T15b`, Match Event Report & Flow Analytics) completed and logged in `docs/PROGRESS.md`.

Rules for every task:
- `src/model/` stays 100% DOM-free & deterministic (no `Math.random`, `Date.now`, `new Date`, or closure-held mutable maps that break rewind/save).
- Never grow `src/model/index.ts`; keep edits focused inside existing modules or small helpers.
- `src/view/canvas/` stays read-only on `SimState`.
- Preserve existing physics limits, ICAO/RECAT separation, wake timers, and score totals unless a task explicitly says otherwise.
- Never read full >400-line files; use `adler_peek` (`scripts/quality/peek.mjs`) and `adler_context`.
- Load ONLY skills listed under each task's `Skills:` line (`none` = skip). Run `realism-local` subagent where listed.
- Run shell commands one at a time (never chain with `&&` or `;`).
- Run targeted tests via `vitest` after each task; run `adler_verify(mode='quick')` (or `npm run gate`) before checking off with `adler_task`.

## Air Traffic Smoothness (`S1`–`S10`)

- [x] **S1 — Smooth FMS course transition & speed ramp into final**
  - Skills: `engine-arrivals`, `realism-local`
  - Files: `src/model/ops/planning.ts:L111-L133`, `src/model/engines/arrivals-engine.ts:L585-L591`
  - Taper `advanceCourse()` speed smoothly across 2–5 NM remaining (no step jump at `remaining === 2 * NM`), align bank/track smoothly over final 0.4 NM instead of snapping `a.bank = 0` and `a.track = r.heading` at `completed`, and match IAS decel slew (`0.98 * dt` vs `DT * 1.2` in `approach()`).
  - Tests: extend or add arrival FMS transition test asserting continuous `ias`, `bank`, and `track` deltas across course completion.

- [x] **S2 — Eliminate 1-tick stall on queue-gated HOLD exit**
  - Skills: `engine-arrivals`, `realism-local`
  - Files: `src/model/engines/arrivals-engine.ts:L546-L565`
  - After `releaseQueueHold()` and `planCourse()` on `fmsKind === 'HOLD'`, do not `return` early for a dead tick; advance 1 step on the new course preserving entry `a.ias` and bounded `a.bank`.
  - Tests: verify released holding arrival advances position continuously with zero 1-tick `gs`/position stall.

- [x] **S3 — Smooth altitude capture & pitch-rate limiting on approach**
  - Skills: `engine-arrivals`, `realism-local`
  - Files: `src/model/engines/arrivals-engine.ts:L572-L582`, `src/model/engines/arrivals-engine.ts:L636-L656`
  - Replace instant `a.pitch = Math.atan2(...)` snaps on `CLEAR_OF_CONFLICT`, `heldAlt`, and `>100 ft` glideslope recapture with proportional vertical-speed easing inside ±250 ft and bounded pitch-rate slewing (`<= 3°/s`).
  - Tests: verify bounded per-tick `pitch` delta on level-off and glideslope recapture.

- [x] **S4 — Smooth approach speed breakpoints & asymmetric accel/decel**
  - Skills: `engine-arrivals`, `realism-local`
  - Files: `src/model/engines/arrivals-engine.ts:L54-L70`, `src/model/engines/arrivals-engine.ts:L611-L621`
  - Remove sharp target shifts at `nm` breakpoints (`4`, `5`, `8`, `12`) and speed override releases; use realistic asymmetric IAS accel vs decel rates instead of symmetric `DT * 1.2`.
  - Tests: verify continuous monotonic deceleration from 14 NM to 3 NM with no speed spikes.

- [x] **S5 — Smooth TCAS RA ease-in/out & low-altitude exit blend**
  - Skills: `engine-tcas`, `realism-local`
  - Files: `src/model/brain/tcas.ts:L575-L617`
  - Ease `currentVsFpm` smoothly inside ±250 fpm of `targetVsFpm` and slew `nextPitch` continuously instead of jumping on RA entry/exit. Keep `TCAS_RA_INHIBIT_AGL_FT` inhibit rule and `CLEAR_OF_CONFLICT` phase intact.
  - Tests: extend TCAS tests confirming zero pitch/VS step jumps on RA initiation, reversal, and inhibit.

- [x] **S6 — Add arrival-queue speed metering to prevent final bunching**
  - Skills: `engine-arrivals`, `realism-local`
  - Files: `src/model/ops/arrival-queue.ts:L127-L255`, `src/model/engines/arrivals-engine.ts:L546-L565`
  - Add pure helper computing recommended metering IAS for `#2+` behind a slower lead (`AT76`/`C172`) using `requiredSpacingNm()` and lead speed, and feed `a.metered` smoothly inside `approach()` instead of late go-arounds or braking slams.
  - Tests: fast jet trailing `C172` decelerates smoothly ahead of 4 NM and preserves `requiredSpacingNm()`.

- [x] **S7 — Remove instant track snap on go-around rejoin & phase climb speeds**
  - Skills: `engine-departures`, `realism-local`
  - Files: `src/model/engines/departures-engine.ts:L182-L235`
  - Replace instant `a.track = a.trackTarget` snap at `>15 NM` (L234) with banked turning toward the field; phase `desiredIas` smoothly across `300 ft` and `1,000 ft` AGL (no step jump from `v2 + 10` to `250 kt`); slew `a.pitch` with `toward()`.
  - Tests: go-around past 15 NM turns smoothly under bank limit; departure climb pitch/IAS deltas stay bounded.

- [x] **S8 — Smooth departure spacing lookup & takeoff roll transition**
  - Skills: `engine-departures`, `realism-local`
  - Files: `src/model/engines/departures-engine.ts:L40-L121`
  - In `departureFlow()`, evaluate all recent matching departures in `s.stats.history.slice(-24)` (not only `findLast()`) so a diverging prop does not mask an earlier Heavy/same-SID wake wait; keep `startRoll()`/`align()` throttle transition continuous.
  - Tests: Heavy + diverging prop + trailing jet enforces full Heavy/SID spacing; smooth `align` → `TAKEOFF_ROLL` speed curve.

- [x] **S9 — Smooth helicopter approach deceleration & pad flare**
  - Skills: `engine-arrivals`, `realism-local`
  - Files: `src/model/engines/arrivals-engine.ts:L123-L231`
  - Audit `heliApproach()` for abrupt heading, bank, airspeed, or descent-rate jumps into FATO/TLOF hover (`R01`+); replace step clamps with smooth deceleration and flare curve preserving helipad safety rules.
  - Tests: helicopter approach to `R01` shows bounded speed, altitude, and heading deltas per tick.

- [x] **S10 — Smooth rollout braking into RET & remove `towWaitById` closure map**
  - Skills: `engine-arrivals`, `engine-session`, `realism-local`
  - Files: `src/model/engines/arrivals-engine.ts:L278`, `src/model/engines/arrivals-engine.ts:L762-L870`, `src/model/types.ts`
  - Move `towWaitById` timer onto `Flight` (`towWaitAt?: number`) so rewind/save stay deterministic (resolves open `realism-guardrails` WARN). Taper `rollout()` deceleration toward the chosen RET exit speed limit instead of hard-clamping at exit turn-off.
  - Tests: save/rewind mid-RTO preserves tow timer; rollout enters RET near exit speed with no step drop.

## Ground Traffic Smoothness (`S11`–`S20`)

- [x] **S11 — Unify jerk-limited braking & accel curve in `railStep`**
  - Skills: `engine-surface`, `realism-local`
  - Files: `src/model/engines/surface-engine.ts:L1134-L1163`, `src/model/engines/surface-engine.ts:L1182-L1245`
  - Remove sudden fillet `stepRate` jump to `Math.max(brake, 3.2)` (L1140) and blend accel/decel smoothly across straight-to-fillet and fillet-to-straight transitions while keeping stop-bar safety guarantees.
  - Tests: aircraft braking on taxiway and fillet exhibits continuous deceleration without single-tick rate jumps.

- [x] **S12 — Replace stop-start jitter in `trafficAhead` & `filletTrafficAhead` with IDM following**
  - Skills: `engine-surface`, `realism-local`
  - Files: `src/model/engines/surface-engine.ts:L785-L840`, `src/model/engines/surface-engine.ts:L988-L1052`
  - Smooth aligned taxi car-following (`aligned` / `alignedNext`) by matching lead `b.gs` with a distance-based speed cap instead of oscillating between full `taxiLimit` and hard `stop`. Interpolate/refine fillet arc clearance checks to prevent discrete sample-step jumps (L999, L1045).
  - Tests: queue of 3 taxiing jets holds steady gaps with reduced acceleration reversals.

- [x] **S13 — Add 2-edge look-ahead speed preview for short connectors**
  - Skills: `engine-surface`, `realism-local`
  - Files: `src/model/engines/surface-engine.ts:L1180-L1245`
  - When `next.length < 120 m`, inspect `a.route[2]` for upcoming sharp turns, lower `speedKt`, or `HOLD_SHORT` bars so aircraft begin slowing smoothly before entering short apron/taxilane links.
  - Tests: aircraft traversing a short connector slows smoothly before the downstream turn or hold-short bar.

- [x] **S14 — Ease fallback nosewheel pivot turns without abrupt lock**
  - Skills: `engine-surface`, `realism-local`
  - Files: `src/model/engines/surface-engine.ts:L1164-L1177`
  - Scale fallback turn `yawRate` proportionally to remaining angle `diff` (soft arrival without overshooting or hard-stopping heading) and keep `parkingBrake` transitions consistent with `a.gs === 0`.
  - Tests: reversal/micro-segment turn finishes with smooth decaying yaw rate and zero heading snap.

- [x] **S15 — Smooth Follow-Me escort spacing with proportional speed matching**
  - Skills: `engine-surface`, `realism-local`
  - Files: `src/model/engines/surface-engine.ts:L1095-L1133`, `src/model/engines/surface-engine.ts:L1258-L1284`
  - Replace binary `target = 0` stops (L1131, L1282) when `distance < wanted - 3` with proportional speed matching against escort lead advance so escorted aircraft glide smoothly behind the van.
  - Tests: escorted jet in LVP tracks Follow-Me without repeated halt-and-lunge cycles.

- [x] **S16 — Smooth pushback breakaway & final spot-stop S-curve**
  - Skills: `engine-surface`, `realism-local`
  - Files: `src/model/engines/surface-engine.ts:L1185-L1196`
  - Replace flat `PUSHBACK` plateau speed with soft ramp-up over initial 4 m breakaway and smooth ease-out over final 6 m into parking brake set, preserving ~40 s heavy / ~25 s narrow push duration.
  - Tests: pushback starts/stops smoothly with bounded acceleration and hits release point cleanly.

- [x] **S17 — Scale GSE curvature lookahead & remove parked heading snap**
  - Skills: `engine-gse`, `realism-local`
  - Files: `src/model/engines/gse-engine.ts:L225-L248`, `src/model/engines/gse-engine.ts:L910-L935`
  - Scale `curvatureSpeedLimit()` lookahead (L233, currently fixed `36 m`) to stopping distance at `maxSpeed` and `brakeEff`; replace L913 instant `nextHeading = nextPose.heading` / `v.steerAngle = 0` snap (`route.s < 2`) with smooth steering ramp from bay heading.
  - Tests: fast bowser decelerates ahead of tight curves; departing bay shows zero 1-frame heading snap.

- [x] **S18 — Smooth GSE yield ramps & fix opposing-lane speed clamp**
  - Skills: `engine-gse`, `realism-local`
  - Files: `src/model/engines/gse-engine.ts:L782-L820`, `src/model/engines/gse-engine.ts:L838-L879`
  - Replace binary `targetSpeed = 0` flickers at exact `22 m` / `30 m` / `80 m` yield boundaries (L785, L792, L860, L874) with distance-scaled braking + hysteresis; clamp winning opposing vehicle speed smoothly until lateral `passOffset` clears the oncoming lane.
  - Tests: GSE crossing aircraft/ARFF/opposing lane decelerates smoothly with zero pass-through ghosting or boundary flicker.

- [x] **S19 — Remove abrupt 1.2 m/s GSE terminal stop snap**
  - Skills: `engine-gse`, `realism-local`
  - Files: `src/model/engines/gse-engine.ts:L730-L733`, `src/model/engines/gse-engine.ts:L881-L906`
  - Replace fixed `1.2 m/s` minimum crawl floor (L732) that hard-snaps to `0` at `remTotal <= 0.35` (L886) with a smooth taper down to `0.25 m/s` in the final 2 m and ease final pose alignment before parking.
  - Tests: GSE bay/stand arrival slows continuously below `0.4 m/s` before stopping; preserve `24/24/27` core fleet invariant.

- [x] **S20 — Deterministic air & ground smoothness regression suite + full gate**
  - Skills: `realism-local`
  - Files: new `tests/realism/traffic-smoothness.test.ts`, `docs/PROGRESS.md`
  - Run seeded headless 60 Hz shift (`ADLER`, medium/heavy density) asserting zero `NaN`, bounded per-tick deltas for airborne `ias`/`pitch`/`bank`/`track`/`z`, ground `gs`/`heading`, and GSE `speed`/`heading`, plus reduced oscillation/reversal counts across full arrival→turnaround→departure cycles.
  - Run separately (never chained): `npm run gate`, `npm run guardrails:realism`, `npm run map`; record PASS/WARN/BLOCK evidence in `docs/PROGRESS.md`.
