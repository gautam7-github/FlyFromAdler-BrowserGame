# Design System — Data Visualisation & Airport Profile

Read-only charts, diagrams, tables, timeline visuals and the Airport Profile dialog.
All charts are flat archival ink/paper compositions: hairline tracks, square marks,
semantic fills only, no gradients, shadows, rounded 3D effects, or animation beyond
hover/focus transitions. Inline SVG colours come from `V3_COLORS` (`tokens.ts`);
DOM charts use CSS tokens.

**Sources:** `src/view/ui/AirportProfileDialog.tsx`, `AirportCharts.tsx`,
`AirportSchematicMap.tsx`, `AlderTimetableGrid.tsx` (Gantt), `Debrief.tsx`,
`src/view/styles/airport-profile.css`, `play.css`, `alder-v3.css` L5133–L5245.

## 1. Airport Profile dialog

`Dialog` wide (750px) with `.v3-airport-dialog`: `max-height 88dvh`, overflow hidden;
`.dialog-box` column flex 88dvh; `.v3-modal-head` fixed; `.v3-modal-body` scrolls.
Root `.v3-ap-root`: column gap 18px, ink text, sans. Tabs row `.v3-ap-tabs-row`
(space-between) hosts canonical `TabGroup`; optional right-side meta text. Active tab
pill white; panel stack `.mac-tab-panels` fixed height.

### Overview tab layout

`.v3-ap-overview`: grid `minmax(0, 1.18fr) minmax(236px, 1fr)`, gap 20px, align start.
Left = schematic map frame; right = key facts. Stacks to single column ≤640px.

#### Schematic map (`.v3-airport-schematic`)

`AirportSchematicMap` draws the airport rail graph as a straight-line SVG diagram inside
`.v3-ap-map-frame` (canvas bg, radius 4, overflow hidden, line-height 0). Read-only:
runways (ink strokes), taxiways (hairline), stands (nodes), terminals/apron tint,
labels at readable size; viewBox scales to container width with `height:auto`.
Hovering a runway/stand does not mutate sim; optional `<title>` tooltips are text-only.
No pan/zoom inside the dialog (static overview); selected runway/stand emphasis uses
ink vs vermilion accent.

#### Key facts (`.v3-ap-facts`)

2-column `<dl>` grid, gap 14×16px. Each `.v3-ap-fact`: `dt` 11.5px/500 secondary;
`dd` 17px/600 ink tabular line-height 1.2; optional `small` 11.5px secondary.
Identifiers use `.v3-ap-code` (mono 12px tabular). Facts: ICAO/IATA, elevation, magnetic
variation, tower frequency, ATIS, operating hours, surface/PCN. Values wrap; no truncation.

### Runway dimensions table

`.v3-ap-table-wrap`: overflow-x auto. `.v3-ap-table`: width 100%, collapse, 12.5px
tabular. `th`: 11.5px/500 secondary, `padding 0 10px 8px 0`, hairline bottom, nowrap.
`td`: `padding 9px 10px 9px 0`, hairline bottom, ink, nowrap; last row removes bottom
border. Numeric cells `.num`: right aligned, `padding-left/right 12px`; `.num + td`
padding-left 16px. No vertical rules. Exception tag `.v3-ap-exception`: inline-flex
`margin-left 8px`, `padding 1px 6px`, radius 2, vermilion tint bg/text, 11px/600
(e.g. displaced threshold, closure note).

### Hairline disclosures (`.v3-ap-section`)

Full-width rows separated by hairline top. Trigger `button.v3-ap-disclosure`: min-height
44px, transparent, space-between, gap 12px, 13.5px/600 ink, left aligned; hover keeps
transparent/ink (no grey flash); focus ring global. Right meta
`.v3-ap-disclosure-meta` 12px/400 secondary. Cue `.v3-ap-disclosure-cue` 15px secondary
`transition transform 120ms ease`; `.open` rotates 90° (▸→▾). Body `.v3-ap-disclosure-body`:
`padding 4px 0 14px`, column gap 16px; basis note `.v3-ap-basis` 12px secondary.

Disclosure content groups:

| Content | Selectors | Visual |
| :--- | :--- | :--- |
| Traffic mix | `.v3-ap-traffic-grid` (`2 cols`, gap 20×28) | Two sub-columns `.v3-ap-subcol` with `h3` 12px/600 secondary; stacks ≤640px |
| Share bars | `.v3-ap-share-list` / `.v3-ap-share-row` | Row grid `1fr minmax(92px,128px)`, gap 12px, min-height 22px; label 12.5px ink with optional `.v3-ap-wake` mono 11px secondary; bar wrap gap 8px; **track 6px** sunken; fill flat semantic colour; mark `.v3-ap-bar-mark` 4×10px absolute top −2px offset by value (benchmark tick); value `.v3-ap-bar-val` width 34px right aligned 12px/500 tabular |
| Show more | `.v3-ap-show-more` | 28px, `padding 0 10px`, canvas bg, radius 4, 12px/500; hover surface-hover. Lists cap at **5 rows** then reveal all |
| Weather disclosure | `.v3-ap-weather-top` | Grid `224px 1fr`, gap 20px; stacks ≤640px |

### Weather panel internals

**Wind rose** (`PolygonWindRose`, SVG `.v3-ap-rose` 216×216 in `.v3-ap-rose-wrap`;
legend `.v3-ap-rose-legend` 11px secondary, gap 6×12). 16-gon polar plot:
- Cardinal rings/axes hairline; sector polygon fill arrival blue at low opacity with
  arrival-blue stroke; mean-wind polygon uses ink; dashed outline `.v3-ap-swatch-dashed`
  (`outline 1px dashed #1d5b8a`) represents gust/variable envelope.
- Swatches `.v3-ap-swatch` 8×8 flat squares matching legend entries (one per polygon).
- Calm/variable centre note below; aria-label summarises dominant direction and speed.
- Static per weather snapshot; updates on open/refresh only (no frame animation).

**Right column** `.v3-ap-wx-right` (gap 14px):
- `.v3-ap-band-list` / `.v3-ap-band-row`: grid `72px 1fr`, gap 10px, 12px ink — ceiling/
  visibility bands as hairline track rows.
- `.v3-ap-drift-grid`: 2-col `<dl>` gap 10×16; `dt` 11px secondary, `dd` 12.5px/500
  tabular ink (drift/temp/dewpoint/sunrise-sunset).
- `.v3-ap-metar`: mono 11.5px/1.4 ink on canvas bg, radius 2, `padding 8px 10px`,
  overflow-wrap anywhere — raw METAR string.

### Shift KPI tab (in-game)

`.v3-ap-shift-grid`: 3-col `<dl>` gap 16px; `dt` 11.5px secondary; `dd` 18px/600 tabular
ink. Shows movements, on-time %, separation infringements, etc. ≤640px grid becomes 2
columns. Empty pre-shift state shows zeroes/placeholders with copy.

### Responsive & states

≤640px: overview stacks (facts below map); weather top stacks (rose first left aligned);
shift grid 2 cols; share rows remain two-column inside their column. Focus-visible:
`.v3-airport-dialog :is(button, a):focus-visible` → 2px `--focus-ring` offset 2px.
Modern disclosure open/closed state is React state (`aria-expanded`); legacy `<details>`
remain in info pages only.

## 2. Debrief charts & match event report (`Debrief.tsx`, `debrief/*` + `play.css`)

| Element | Behaviour / states |
| :--- | :--- |
| Score card `.report` / `.gx-report` | Grade badge `b`; signed `+gain` / `−loss` ledger summary in `.debrief-meta`; `.gx-retry` actions |
| Debrief tabs `.mr-tabs-row` | Canonical `TabGroup`: `Scorecard`, `Flights (N)`, `Flow & congestion` |
| Grade gate & breakdown `.mr-gates` / `.mr-split-bar` / `.mr-ledger-cols` | Two hairline tracks (`Safety gate`, `Throughput vs aim`); proportional credits/deductions tape; grouped reason rows and notable events (`±pts`, Zulu, callsign) |
| Flight score table `.mr-table-wrap` / `.mr-table` / `.mr-drawer` | Canonical `TabGroup` filter (`All`, `Arrivals`, `Departures`, `Penalized`), sort cycle (`Impact`, `Callsign`, `Delay`), expandable `aria-expanded` drawer with score events, ATC decisions, and `Replay incident` link |
| Flow & congestion chart `.mr-chart-svg` | Flat archival SVG (`640×180`, `<title>` + `aria-label`): Calm/Tight/Saturated bands, solid ink congestion line, dashed arrival-blue queue line, dotted amber departure-wait line, peak marker, LVP baseline ticks, bottleneck share bars, narrative bullets |
| Loading `.graphs[role=status]` | Three skeleton cards with `.bars` mock columns (`aria-hidden`) and headings; replaced when chart data ready |
| Movement + separation `.graphs` | Card grid; `.bars` flat column marks proportional to value, hairline baseline, no axes chrome beyond min/max labels; bar colour ink with vermilion for violations |
| Runway occupancy `.rot-values` | Key/value list by wake category, tabular |
| Incident list `.events` | `button.event` rows with `aria-pressed`; selecting syncs `.replay` |
| Radar replay `.replay` | SVG `viewBox 0 0 660 230` (responsive width 100%), dark radar field `#07131f`-compatible, trace colours from replay frames; timeline scrubber with incident markers; states: playing, paused, scrubbed, focus incident |
| CTA `.cta-row` | Wrap at ≤600px; primary/secondary buttons |

Charts are static SVG/DOM renders (no chart library, no gradients); hover/focus only on
interactive event/timeline controls.

## 3. Timetable Gantt timeline

Inline SVG-free absolute-positioned DOM in `AlderTimetableGrid` (details in
`dock-panels.md` §2): 22px tracks, 2px sunken rail, 5px square focus-ring occupancy bars
at 0.85 opacity, 11px square sunken turnaround bars with hairline border, 6px square event
dots, 1.5px now line + 6px axis marker in `--focus-ring`. No animation as sim time ticks;
positions recompute from state. Row selection applies `.v3-row-selected` to all cells
including timeline cell.

## 4. Flight Control mini-visuals

- Approach profile `.v3-fc-profile` (`FlightControlWidgets` SVG): canvas bg, hairline
  border, radius 4, max-height 128–140px. Draws runway threshold, glideslope wedge, 4NM/
  final approach arc, aircraft marker in vermilion/ink, deviation ticks.
- Glideslope deviation chip `.v3-gs-dev.ok/.warn` (emerald/amber tint pills) pairs with
  profile; profile `aria-label` summarises glideslope status.
- Mini radar `.v3-fc-radar` inside 112px `.v3-fc-viz-row`: local scope around selected
  aircraft, max-height 124–132px, same colour rules as radar scope.
- Progress bars: lifecycle track `.v3-deck-life` (5×4px bars) and node stepper
  `.v3-deck-nodes` (done emerald fill, active emerald ring, caution vermilion).
- Capacity/meter bars where used follow hairline track + flat fill with value text; never
  colour-only (numeric labels always accompany).

## 5. Legend & swatch vocabulary

| Token | Chart meaning |
| :--- | :--- |
| Ink `#141413` | Primary data/route/active |
| Vermilion `#F04E45` | Alert, restriction, selected target, active route trace |
| Emerald `#16794B` | Verified, cleared, done, primary action |
| Amber `#B45309` | Warning, paused, needs attention |
| Arrival blue `#1D5B8A` | Inbound traffic identity and wind rose envelope |
| Focus blue `#0654AE` | Timeline now marker, occupancy bars, keyboard focus |
| Sunken `#ECEAE4` | Tracks, grid rails, placeholder fills |

`.v3-legend-grid` (`auto-fill minmax(180px,1fr)`, gap 8px) and `.v3-legend-row`
(flex gap 8px, `padding 6px 8px`, hairline border, radius 4, canvas bg) list symbols
with `.v3-swatch-line` (24px line) or 7px square marks. Legend opens from camera bar
popover; every mark is paired with a text label.

## 6. Accessibility

- SVG charts carry `aria-label` or `<title>` summarising the data; purely decorative
  skeletons are `aria-hidden`.
- Interactive rows/events are native buttons with `aria-pressed`; timelines and tables
  live in accessible table semantics with sticky headers.
- Value text accompanies every bar/pill; colour is never the only differentiator.
- Tables scroll horizontally rather than squeezing columns below readable width;
  breakpoints at 1320/640px adjust padding and column count.
