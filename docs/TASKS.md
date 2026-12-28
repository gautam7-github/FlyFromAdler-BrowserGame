# Match Event Report & Flow Analytics — Atomic Task Queue

Goal: Every shift produces a deterministic, inspectable **match event report** showing:
what gained score, what lost score, per-flight scores, ATC decisions made,
airport congestion, and flow over time — visible both live and in Debrief.

Rules for every task:
- `src/model/` stays 100% DOM-free & deterministic (no `Math.random`, `Date.now`, `new Date`).
- Never grow `src/model/index.ts`; add focused modules under `src/model/report/`.
- `src/view/canvas/` stays read-only on `SimState`.
- No CSS `!important` or duplicate selectors.
- Never read full >400-line files (such as `session-engine.ts`); read targeted line ranges or use `node scripts/quality/peek.mjs`.
- Load ONLY the skills listed under each task's `Skills:` line via the `skill` tool (if `none`, do not load skills). Run `realism-guardrails` via the `realism-guardrails` subagent where listed.
- Run shell commands one at a time (never chain with `&&` or `;`).
- Run targeted tests after each task; run `npm run gate` before checking off.
- Keep existing score totals identical unless a task explicitly changes rules.

- [x] **T1 — Define match-report data contracts**
  - Skills: `none`
  - Files: `src/model/types.ts`, new `src/model/report/types.ts`
  - Add bounded, `structuredClone`-safe types: `ScoreReason` union (movement, priorityMovement, rapidExit, crossing, timelyHandoff, lateHandoff, departureDelay, goAround, fuelDiverted, lineUpExcess, runwayExcursion, runwayIncursion, collision, wakeViolation, lossOfSeparation, other), `ScoreEvent { id, at, simTime, callsign?, flightId?, reason, label, delta, safetyDelta?, decisionId? }`, `DecisionRecord { id, at, simTime, callsign, flightId?, action, argument?, outcome: 'accepted' | 'rejected' | 'pending' | 'auto', resultMessage?, scoreDelta? }`, `FlightScoreLine { flightId, callsign, type, wake, kind, spawnedAt, closedAt, status, scoreDelta, gainTotal, lossTotal, movements, penalties, delayS, rotS, decisionCount }`, `FlowSample { at, simTime, congestionIndex, movementsPerHour, arrivalsQueueDepth, departuresWaiting, holdShortCount, taxiingCount, finalCount, occupiedRunways, occupiedStands, totalStands, avgDelayS, lvp }`, `MatchReport { version, events, decisions, flights, flow, bottleneckCounts, totals }`.
  - Add optional `report?: MatchReport` to `Stats` (or `SimState`) with legacy-safe defaults.
  - Tests: type-level + construct/round-trip via `structuredClone`.

- [ ] **T2 — Implement deterministic score ledger & decision log module**
  - Skills: `none`
  - Files: new `src/model/report/score-ledger.ts`, new `tests/report/score-ledger.test.ts`
  - Pure factory `createMatchReport()` with `recordScore`, `recordDecision`, `upsertFlight`, `closeFlight`, `recordFlowSample`, `truncateTo(tick)`, bounded caps.
  - Deterministic IDs derived from tick/sequence (no randomness, no `Date.now`).
  - Tests: ordering, caps, truncation, clone-safety, deterministic replay equality.

- [ ] **T3 — Instrument all score penalties and incidents**
  - Skills: `engine-safety`, `realism-guardrails` (subagent before completion)
  - Files: `src/model/engines/safety-engine.ts` (`penalty()` at ~L43-53), `src/model/engines/context.ts` types if needed
  - Route every penalty through the ledger with reason classification and link to incident (`incidentId` / decision).
  - Preserve exact score, safety, `gradeCap`, incident records, and comms text.
  - Tests: `tests/legacy/ops-safety.test.ts` unchanged pass + new assertions that penalties emit loss events with labels.

- [ ] **T4a — Instrument positive score changes (session & arrivals)**
  - Skills: `engine-session`, `engine-arrivals`, `realism-guardrails` (subagent before completion)
  - Files: `src/model/engines/session-engine.ts` (~L966 handoff +10, ~L1001 movement +100/+50), `src/model/engines/arrivals-engine.ts` (~L900 rapid exit +15)
  - Emit gain events keyed by callsign + flightId + tick with human labels ("Movement cleared", "Priority movement", "Rapid exit bonus", "Timely handoff").
  - Tests: targeted arrival/session score tests pass with byte-identical totals.

- [ ] **T4b — Instrument remaining score changes (surface & departures) + ledger invariant**
  - Skills: `engine-surface`, `engine-departures`, `realism-guardrails` (subagent before completion)
  - Files: `src/model/engines/surface-engine.ts` (~L880 crossing +25), `src/model/engines/departures-engine.ts` (~L250 late handoff if scoring), any remaining `st.score` / `s.stats.score` writes, new `tests/report/score-invariant.test.ts`
  - Emit gain/loss events with human labels ("Runway crossing", "Late handoff", etc.).
  - Tests: existing score totals byte-identical; ledger sum (gains − losses) equals `stats.score` at every sampled tick on a seeded run.

- [ ] **T5 — Instrument ATC decisions made**
  - Skills: `engine-session`, `engine-comms` *(only if touching `comms-engine.ts`)*, `realism-guardrails` (subagent before completion)
  - Files: `src/model/engines/session-engine.ts` (`command`, `execute`, `veto`, `cancel`, `record` ~L56-60 and command path), `src/model/engines/comms-engine.ts` if readbacks relevant, new `tests/report/decisions.test.ts`
  - Record every accepted/rejected/vetoed controller action with callsign, action, argument, tick, and outcome; attach `decisionId` to correlated score events where possible.
  - Deterministic; bounded; zero behavior change to command resolution.
  - Tests: accepted command appears once; rejected veto records rejection reason; rewind/journal replay doesn't duplicate decisions.

- [ ] **T6 — Per-flight score roll-up & lifecycle closure**
  - Skills: `engine-session`, `realism-guardrails` (subagent before completion)
  - Files: `src/model/report/score-ledger.ts`, `src/model/engines/session-engine.ts` spawn (~L89-222), `movement` (~L986-1012), handoff (~L964-984), removal filter (~L1134-1139), diversions (~L1046-1050)
  - On spawn: create flight line. On movement/handoff/divert/removal: update `scoreDelta`, gain/loss totals, movements, delay, ROT, penalty count, decision count, final status (`arrived`, `departed`, `diverted`, `handedOff`, `active`).
  - Handle handoff-without-movement, RTO, go-around retry; never delete airframe lines.
  - Tests: per-flight deltas sum to global score; closing twice is idempotent; rewind restores pre-event lines.

- [ ] **T7 — Deterministic flow & congestion sampler**
  - Skills: `engine-session`, `stand-state-derive`, `realism-guardrails` (subagent before completion)
  - Files: new `src/model/report/flow-sampler.ts`, hook into `src/model/engines/session-engine.ts` tick (~L1147-1195 on 60s/mod-15 cadence), new `tests/report/flow-sampler.test.ts`
  - Sample at fixed sim cadence (e.g., every 15 s, bounded ring): arrivals queue depth (`s.arrivalQueues`), departures waiting (`HOLD_SHORT` / `READY_TO_TAXI` / `PUSHING_BACK` counts), taxiing count, final/approach count, occupied runways (excluding `CLOSED`), occupied/available stands, rolling movements/hour (`s.stats.rate` or computed), avg delay, LVP flag.
  - Pure over `SimState`; no DOM; no extra O(n²).
  - Tests: cold-start `06:00Z` empty field yields zeroed sample; deterministic sequence for seed; bounded memory.

- [ ] **T8 — Congestion index & bottleneck attribution**
  - Skills: `realism-guardrails` (subagent before completion)
  - Files: new `src/model/report/congestion.ts`, new `tests/report/congestion.test.ts`
  - Compute normalized 0–100 `congestionIndex` from weighted factors (runway occupancy saturation, arrival stack depth, departures waiting, taxi/hold-short queue, stand occupancy, rolling rate vs airport capacity aim, LVP/weather penalty).
  - Deterministic bottleneck classification per sample: `RUNWAY`, `STANDS`, `TAXI`, `ARRIVAL_STACK`, `WEATHER_LVP`, `TURNAROUND`, `BALANCED`, with top factors and human explanation. Track `bottleneckCounts` over run.
  - Tests: low traffic → low index/`BALANCED`; synthetic runway block/queue spike → index rises and `RUNWAY` labeled; pure deterministic.

- [ ] **T9a — Snapshots, rewind & recover consistency**
  - Skills: `engine-session`, `realism-guardrails` (subagent before completion)
  - Files: `src/model/engines/session-engine.ts` `snap()` (~L1101-1114), `rewind()` (~L1230-1255), `recover()` (~L1214-1228), new `tests/report/rewind-report.test.ts`
  - Ensure `report` survives `structuredClone`, snapshots, and `-30s` rewind truncation/recompute consistency.
  - Tests: rewind consistency test (ledger sum == `stats.score`, no orphan flight lines, no duplicate decisions).

- [ ] **T9b — Save/load serialization & legacy save compatibility**
  - Skills: `engine-session`, `surface-hosted-upgrade`, `realism-guardrails` (subagent before completion)
  - Files: `src/model/engines/session-engine.ts` `exportSave` / `loadSave` (~L1257-1385), `src/controller/secureSave.ts` if schema whitelist matters, `tests/engines/save-restore.test.ts`
  - Ensure `report` persists across save/load and tolerates legacy saves missing `report` (initialize empty or derive baseline without failing load).
  - Tests: extend `tests/engines/save-restore.test.ts` for both modern and legacy saves.

- [ ] **T10 — Report selectors, narrative summary, telemetry export & shift history**
  - Skills: `engine-session`
  - Files: new `src/model/report/summarize.ts` (pure selectors: `summarizeScoreBreakdown`, `topDrivers`, `flightScoreTable`, `flowKpis`, `buildNarrativeBullets`), `src/model/engines/session-engine.ts` `exportTelemetry` (~L1387-1398), `src/controller/core.ts` (`HistoryEntry` / `SavedShiftRecord` ~L7-24, 153-177, 228-230)
  - `exportTelemetry()` includes `matchReport` (events, decisions, flights, flow, congestion summary).
  - Optionally persist compact `reportSummary` in history records with strict finite-field validation and backward-compatible restore.
  - Tests: selector unit tests; export JSON contains report and remains JSON-safe; legacy history rows still restore.

- [ ] **T11 — Debrief UI: “What scored you” breakdown**
  - Skills: `ui-ux-pro-max`
  - Files: `src/view/components/Debrief.tsx`, `src/view/styles/play.css` (or design tokens), new `tests/ui/debrief-report.test.tsx`
  - Add a score-breakdown section: total gained vs total lost, grouped by reason with count and points, top positive and negative events list (labels, time, callsign, ±points), dual-coded (text + sign + icon/color), empty-state for zero events.
  - Explain grading inputs (safety, throughput) from existing stats.
  - Tests: seeded sim renders breakdown labels; gains/losses match `stats.score`; no overflow at 390×844.

- [ ] **T12 — Debrief UI: per-flight scores & decisions drill-down**
  - Skills: `ui-ux-pro-max`
  - Files: `src/view/components/Debrief.tsx` (or new `src/view/components/debrief/FlightScoreTable.tsx`), `src/view/styles/play.css`, tests under `tests/ui/`
  - Table/cards of every flight: callsign, type/wake, kind, score delta (gain/loss split), movements, penalties, delay, ROT, status; expandable row showing that flight's decisions and score events; filter by arrivals/departures/penalized.
  - Link incident rows to flight where possible; keep existing replay behavior intact.
  - Tests: per-flight rows appear; expand shows decisions; sorting stable; a11y roles/headings.

- [ ] **T13 — Debrief UI: congestion & flow visualisation**
  - Skills: `ui-ux-pro-max`, `surface-schematic-disclosure`
  - Files: `src/view/components/Debrief.tsx` or new `src/view/components/debrief/FlowChart.tsx`, `src/view/styles/play.css`, tests under `tests/ui/`
  - SVG timeline (no canvas mutation): congestion index over time with shaded bands/labels, arrivals queue depth, departures waiting, movements/hour, runway occupancy; bottleneck legend/summary counts; plain-language narrative bullets (“Peak congestion 14:20Z — runway saturation, 6 holding short”).
  - Handles single-sample/empty data and mobile width; accessible `<title>` / aria labels; color-blind dual coding.
  - Tests: renders for empty, mid, and complete shift; bottleneck label shown; snapshot SVG includes aria labels.

- [ ] **T14 — Live in-shift visibility: running score events & flow gauge**
  - Skills: `ui-ux-pro-max`, `surface-mobile-hit-targets`
  - Files: `src/view/components/Game.tsx`, `src/view/components/Chrome.tsx`, new `src/view/ui/AdlerMatchPanel.tsx` (read-only on `SimState`), tests under `tests/ui/`
  - Add a compact live panel/tab showing current congestion index, queue/rate snapshot, and recent score events (gain/loss feed) sourced from `SimState` only; no mutating calls.
  - Responsive for mobile tab layout; hidden/collapsed when empty at cold start.
  - Tests: render with seeded state; no crash with missing report; keyboard/aria tab behavior.

- [ ] **T15a — Styling & mobile parity polish**
  - Skills: `improve-ui`, `ui-ux-pro-max`
  - Files: `src/view/styles/*.css` (tokens only, zero `!important` or duplicate selectors), UI layout tests under `tests/ui/`
  - Audit and polish CSS for all new report and live panels using existing design tokens; verify 390×844 and 1280×720 parity with zero horizontal overflow or token drift.

- [ ] **T15b — End-to-end report test & full verification gate**
  - Skills: `realism-guardrails` (subagent), `surface-offline-doubleclick`
  - Files: new `tests/report/e2e-match-report.test.ts`, `REPO_MAP.md` refresh via `npm run map`
  - Add deterministic end-to-end report test (seeded shift → report totals match stats, flights sum to score, decisions captured, flow samples present, export/load/rewind consistent).
  - Run separately (never chained): `npm run gate` (0 hard failures), `npm run guardrails:realism`, `npm run build`, `npm run verify:build`, `npm run map`; record PASS/WARN/BLOCK evidence in `docs/PROGRESS.md`.
