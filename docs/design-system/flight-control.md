# Design System — Flight Control Deck

Selected-flight command surface: lifecycle, telemetry, vectors, clearances, runway bar,
approach/glideslope instruments, log, CLI and pinned footer. Rendered by
`AlderActionConsole.tsx` + `FlightControlWidgets.tsx` inside the bottom dock
(`v3-dock-fc-slot`) or as a floating console on mobile. CSS: `alder-v3.css` L1525–L2650,
L3700–L5130.

## 1. Structure (Phase-Adaptive Flight Progress Card in Right Strips Rail)

Selected flights no longer open a cramped bottom dock panel. Instead, clicking a flight
expands `AlderActionConsole` (`.v3-fpc`) **in place directly beneath the selected row inside
`AlderStripRail`** (`360 px` wide, full rail height, zero internal tabs).

```
.v3-strip-row.selected.expanded[data-flight]
  button.v3-strip-trigger   (callsign, type/wake, badges, phase)
  section.v3-fpc            (phase-adaptive vertical card)
    .v3-fpc-meta            (route, phase pill, Dist & Fuel telemetry)
    .v3-fpc-alerts          (only when TCAS / readback / EDCT / conditional / radio active)
    .v3-fpc-primary         (full-width emerald primary CTA when ready)
    .v3-fpc-rwy-grid        (2-up runway plates: HW/TW, XW, Q, veto limits, Show opposite)
    .v3-fpc-gs-bar          (inline 3° GS progress bar + expandable GlideSlopeIndicator chart)
    .v3-fpc-vec-list        (unlocked ALT/SPD/HDG rows; locked dials collapse to 1 quiet line)
    .v3-fpc-prep-drawer     (inline Stand summary + Exit segmented bar + Edit picker)
    .v3-fpc-ops-grid        (spacing, follow-me, reverse tow)
    .v3-fpc-abort           (quarantined hatched Go around with 2-step confirm inside 1.5 NM)
    .v3-fpc-foot            (latest radio line + Composer, Details, Log, Locate, Deselect Esc)
```

- **Two-speed rush-hour chip:** `.v3-map-quick-chip` floats bottom-left inside `.v3-field`
  showing only the callsign and the single next legal action (or `26R`/`26L` when unassigned).
- **Shared bottom dock:** Holds `Timetable`, `Radio`, and `Score & flow` only, collapsed by
  default to a slim `36 px` bar (`.v3-dock-host.is-bar-only`) reclaiming `+200 px` of airfield
  viewport height. Clicking an active tab or `×` collapses it again.

## 2. Hero header

| Element | Selector | Values / states |
| :--- | :--- | :--- |
| Hero head | `.v3-deck-hero-head` | Surface bg, `padding 6px 10px`, hairline bottom |
| Callsign button | `button.v3-deck-hero-id` | 26px, 17px/800, tracking .01em, transparent; hover select bg + vermilion; opens entity summary/inspect |
| Airline logo | `.v3-airline-logo` | 22×22 radius 4 bundled SVG; fallback IATA square |
| Livery swatch | `.v3-livery-swatch` | 9×9 (`.lg` 11×11) radius 2 |
| Meta text | `.v3-deck-meta-text` | 11.5px secondary tabular (type/wake/stand) |
| Phase | `.v3-deck-phase` | 11px/600 ink; `.ok` emerald (cleared), `.caution` vermilion |
| Badge | `.v3-deck-badge` | 18px, `padding 0 5px`, radius 3, mono 9px/800 tracking .04em; base canvas/hairline; `.warn` amber tint/border rgba(129,80,10,.35); `.danger` vermilion tint/border rgba(166,38,59,.4) — Priority, Emergency, sequence, TCAS TA/RA, VERIFY |
| Owner tag | `.v3-owner-tag` | 18px, `padding 0 5px`, radius 3, mono 10px/700; `.twr` vermilion tint/border, `.gnd` emerald tint |
| Sync badge | `.v3-deck-sync` | 18px, canvas-well, hairline, emerald text; `.paused` amber + dot |
| Live dot | `.v3-deck-live-dot` | 7px emerald; `.paused` amber |
| Pill | `.v3-deck-pill` | 19px, `padding 0 6px`, radius 2, canvas/hairline 10px/700; `.strong` ink fill panel text; `.quiet` transparent secondary |
| Close | `button.v3-deck-close` | 26×26 transparent secondary; hover select + vermilion; clears selection |
| Deselect hint | `button.v3-deck-deselect` | 24px, hairline, transparent secondary, 11px/500 with `kbd` 9.5px |

## 3. Five-stage lifecycle track (`.v3-deck-life`)

Grid 5 equal columns, `gap 4px`, `padding 2px 10px 7px`. Each `.v3-deck-step`:
4px bar radius 2 + 9.5px/600 label truncating.

| State | Bar | Label |
| :--- | :--- | :--- |
| Pending | `--v3-hairline` | ink-tertiary |
| Done (`.done`) | Emerald | Emerald |
| Active (`.active`) | Ink primary | Ink primary |
| Caution (`.caution`) | Vermilion | Vermilion, weight 800 |

Node-style skeleton at L4182 mirrors five-node stepper: 2px track line, 9px dots
(empty hairline, done emerald fill, active panel fill + emerald border, caution vermilion
fill), 9.5px labels; connecting line to active node turns emerald.

## 4. Telemetry grid

`.v3-deck-telem` (4 columns, surface bg, hairline bottom; `.v3-deck-telem-4` variant with
canvas bg and 4px gaps). Cells `.v3-deck-kv`: `padding 5px 7px`, hairline right/bottom
(every 4th removes right, rows after first remove bottom). Key `.v3-deck-k` 9.5px/600
tertiary; value `.v3-deck-v` 12px/700 ink truncating (`.sm` 10px/600 secondary,
`.danger` vermilion). Target suffix `.v3-deck-tgt` 10px/700 vermilion; `.muted`
secondary.

Skeleton loading state (`.v3-deck-skeleton`): shimmer bars `.v3-skel-tab`, `.v3-skel-cmd`,
`.v3-skel-kv`, `.v3-skel-vec` using surface-hover fills; `v3-skel-cmd` animates with
staggered delay (2n children +0.35s); nodes/track mirror real geometry (`.v3-skel-nodes`,
`.v3-skel-node-dot` 9px).

## 5. Commands and clearances

### Command grid (`.v3-deck-cmd-grid`)

2 equal columns, gap 5px, padding `3px 10px 0`. Buttons use `.v3-btn.v3-deck-cmd-btn`
(34px, left aligned, `padding 0 10px`, 12px/700). A lone button spans both columns.
Primary clearance (`.primary`): emerald fill, white text, hover `#12613C`; caution
(`.caution`): transparent bg, vermilion border/text, hover vermilion tint + hover border
+ hover text; disabled `.48`. `kbd` hint inset in matching currentColor tint.

### Secondary commands (`.v3-deck-sec-cmds`)

Flex wrap gap 4px, padding `6px 10px 0`. `.v3-btn.v3-deck-btn` 26px, `padding 0 8px`,
11px. Special cases:

- `Escort` on → hover amber tint/border/text.
- Reverse active → `.caution`.
- Go-around (`.v3-ga-btn`): vermilion outline/text transparent. When aircraft is inside
  1.5 NM (`gaNeedsConfirm`) first click switches to `.confirming` (vermilion fill, panel
  text, label "Confirm go-around?"); a 4-second timer (`setTimeout 4000`) resets it;
  second click within the window dispatches go-around.
- Deck links (`button.v3-deck-link`): 18px, `padding 0 4px`, 10px/700 vermilion, hover
  select bg.

### Runway bar (`.v3-deck-rwy`)

Granularity: hairline border, radius 2, **height 30px** (28px in 3-col deck), canvas
label cell `.v3-deck-rail-lbl` (`padding 0 10px`, 10.5px/600 tertiary) + flex segment
group. Each `button.v3-deck-rwy-btn`: mono 12px/600, panel bg, hairline divider; hover
accent tint + ink; `aria-pressed="true"` → ink fill, panel text. `.opposite` opacity .58.
Parent `.disabled` opacity .55. Opposite-end toggle `button.v3-rwy-opp-toggle` 10.5px
secondary; pressed = ink text underlined.

### Route line & status chips

`.v3-deck-route-line`: canvas bg, hairline top, `padding 4px 10px`, gap 6px; route text
`.v3-deck-route-txt` 11px secondary truncating. `.v3-deck-status-chip`: 10px/600 radius 2,
panel bg/hairline; `.ok` / `.warn` / `.danger` semantic tints and borders.

### Receipt lines

`.v3-receipt-line`: min-height 26px, `padding 5px 10px`, canvas bg, hairline bottom,
11.5px; `.error` vermilion tint/text; `.warn` amber tint/text. Announces issued-action
feedback inline under commands.

## 6. Hero vectors (glideslope workspace)

`.v3-deck-hero-vecs`: 3 equal columns, gap 8px, `padding 10px 12px`, surface bg.
Each `.v3-deck-hv-card`: column, align center, `padding 10px 10px 8px`, hairline border,
radius 4, canvas bg; `:focus-within` strong border + surface bg; `.disabled` opacity .72.

- Editable `input.v3-deck-hv-input.v3-num`: borderless, dashed hairline bottom, display
  20px/800, tabular, right aligned, width `4.4ch`; hover surface-hover radius 2; disabled
  underline transparent.
- Unit `.v3-deck-hv-unit` 10px/600 secondary; live readout `.v3-vec-live` 17px/700 tabular;
  sub-line `.v3-deck-hv-sub` 9.5px/600 secondary.
- Keyboard: type value, Enter commits/transmits, Escape reverts; mouse wheel fine-tunes
  (`title="Scroll wheel to fine-tune, Enter to transmit"`).
- `.v3-deck-nudge`: 2×2 grid of 20px buttons (`-10/+10`, `-1/+1` style) mono 10px/600 on
  canvas, hairline border; hover select bg + vermilion border/text.

### Glideslope/approach widgets (`FlightControlWidgets`)

| Element | Selector | Visual |
| :--- | :--- | :--- |
| GS wrap | `.v3-gs-wrap` | Column gap 4px, full width |
| GS head | `.v3-gs-head` | Space-between; title 11px/600 secondary |
| Deviation chip | `.v3-gs-dev` | 10.5px/600 radius 2 tabular; `.ok` emerald tint/text; `.warn` amber tint/text |
| Profile SVG | `.v3-fc-profile` / `.v3-fc-profile-wide` | Canvas bg, hairline border, radius 4; max-height 128px (wide 140px) |
| Radar mini SVG | `.v3-fc-radar` | 112px column row `.v3-fc-viz-row`; max-height 124px (132px in 3-col), surface bg hairline |
| Override switch | `.v3-fc-toggle` | 28×16 pill switch, see inputs shard |
| Sliders | `.v3-fc-sliders` / `.v3-fc-slider-box` | 2-col grid gap 8px; box canvas, hairline, radius 4, `padding 5px 7px`; top row 10.5px/600 secondary + `strong` 11px ink; range + 20px −/+ buttons |
| Presets | `.v3-approach-presets` | Flex wrap gap 6px of `.v3-fc-quick-btn`; `.active` ink fill; profile wide 140px |
| App grid | `.v3-fc-app-grid` | `minmax(0,1fr) 82px` grid; profile + `.v3-fc-quick-stack` column of quick buttons |

## 7. 3-column vector instrument grid

`.v3-deck-vec-grid`: 3 equal columns, surface bg, hairline bottom. Cell
`.v3-deck-vec-cell`: `padding 5px 7px 6px 9px`, column gap 2px, `transition background-color
120ms ease-out`; dividers hairline left; `:focus-within` → surface-hover bg + inset
`0 -2px 0 --focus-ring`; `.disabled` canvas bg opacity .62.

Top row `.v3-deck-vec-top`: label 10px/600 tertiary + unit 10px tertiary. Control row
`.v3-deck-vec-ctrl`: `input.v3-deck-vec-input` (mono 16px/800 tabular, borderless, no
outline) + `button.v3-deck-vec-go` (22×22, radius 3, transparent secondary; hover
vermilion fill white; disabled .35). Nudge grid 2×2 beneath (20px buttons).

## 8. Log, CLI & POH

### Radio activity log inside deck

`.v3-deck-radio-list` (gap 2px) rows `.v3-deck-radio-row`: 11px secondary, `padding 2px
5px`, radius 3; `time` 10px tertiary; speaker `b` 10px vermilion; text truncates (long
log text wraps via `.v3-log-text`). `.warning` amber tint/text; `.alert` vermilion
tint/text.

### Filterable log (workspace console tab)

`.v3-log-filter-bar` gap 4px with `.v3-log-filter-btn` (All/Radio/Ops/Sys) — active ink
fill. Tags `.v3-log-tag`: `.radio` emerald tint/text, `.ops` sunken/secondary, `.sys`
amber tint/text. Terminal area `.v3-ws-term-log` canvas bg hairline border, scrolls;
empty `.v3-ws-term-empty` 11px tertiary. Log pagination reveals 10 at a time via
`.v3-show-more`.

### Inline CLI

- `.v3-fc-cli-wrap` → optional chips `.v3-fc-cli-chips` (`button.v3-fc-cli-chip` 20px mono
  10px radius 2, active ink fill), form `.v3-fc-cli` (`role` via `aria-label="Command
  console"`), label `.v3-fc-cli-lbl` 11px/600 secondary, input 30px mono 11px strong
  border, submit `button.v3-fc-send-btn` (`.v3-btn`, 30px; 28×28 icon-only in 3-col deck).
- Hint `.v3-fc-cli-hint` 10px secondary with `Tab completes: <code>…</code>`; Tab accepts
  completion, Enter submits, Up/Down cycles history, Escape blurs.
- Error `.v3-fc-cli-err` 10px/600 vermilion with `role="alert"`.
- Workspace CLI bar `.v3-ws-cli-bar`: canvas bg, hairline top, `padding 6px 8px`; input
  28px surface hairline, button 28px.

### POH / guidebook

`.v3-deck-poh-list` / `.v3-deck-poh-item` 11px secondary; `.v3-deck-poh-grid` 2-column
canvas chip grid, hairline border, 10px/600 ink; stripped header `.v3-deck-poh-strip`
(padding 5px 8px, canvas, hairline top, 10px/600 secondary) sits above footer.

## 9. Footer & tabs

- `.v3-deck-foot`: min-height 36px, `padding 5px 10px`, canvas bg, hairline top, gap 6px;
  contains escort/settings/deck buttons, grow, CLI toggle `button.v3-deck-cli-btn` (26px).
- `.v3-deck-strip-foot`: clearance status line, 10px secondary on canvas; `b` ink 700;
  `.danger` vermilion 700.
- Workspace tabs `.v3-ws-tabs`: 34px bar, canvas bg, hairline bottom, horizontal scroll;
  contains `TabGroup` (Telemetry / Approach path / Console) + right-aligned
  `.v3-ws-tab-metrics` (10.5px secondary labels, `strong` 11px tabular ink, `.danger`
  vermilion). `.v3-ws-body` flex 1 scroll; `.v3-ws-term` grid `1fr 96px`; `.v3-ws-approach`
  profile fills; `.v3-deck-life-sec` canvas footer strip.
- Split layout `.v3-deck-body.v3-ws-split`: single column mobile; 2 columns ≥600px with
  `.v3-ws-left` hairline right, scrollable; ≥780px full 2-col overflow hidden; left
  commands 30px, secondary rows 26px, runway 30px; right tab content.

## 10. Floating composer

`.v3-composer`: absolute `left 10px; bottom 132px` (mobile bottom 50px, left/right 6px),
width `min(500px, 100% - 20px)`, panel bg, strong border, radius 4, z28, overflow hidden.
Header canvas bg, hairline bottom, `padding 4px 8px`, buttons toggling `aria-pressed`
(select bg + vermilion). Form `padding 8px`, gap 6px, wrap: selectors (native selects),
CLI wrap flex `1 1 200px` with input + send. Escape closes; focus moves to CLI.
