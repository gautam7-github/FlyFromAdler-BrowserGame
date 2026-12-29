# Design System — Bottom Dock, Timetable, Radar & Radio

Bottom dock host and its Flight Control / Timetable / Radio panels, plus the radar
console and radio transcript. CSS: `alder-v3.css` L3013–L3175, L3178–L3470, L5133–L5245.

## 1. Dock host

`.v3-dock.v3-dock-host`: grid-area dock, column flex, surface bg, hairline top,
overflow hidden, z30. Flight control moved into the expanded right strip (`AlderStripRail`);
the bottom dock now holds shared views only (`Timetable`, `Radio`, `Score & flow`) and
defaults to `.is-bar-only` (`dock-hidden`, `36 px` slim bar pinned bottom of the center
column, reclaiming `+200 px` of airfield height). Clicking an active tab or `×` collapses
it back to `.is-bar-only`.

### Dock tabs bar

`.v3-dock-tabs`: `flex 0 0 36px`, `padding 0 8px`, gap 8px, canvas bg, hairline bottom.
Uses **canonical `TabGroup`** with tabs `Timetable`, `Radio`, `Score & flow`
(`aria-label="Shared workspace views"`). Clicking an inactive tab expands the dock to
`md` height; clicking the active tab or trailing × collapses it back to `36 px`.

`Score & flow` mounts `AdlerMatchPanel` (read-only over `SimState`, zero `data-flight`
attributes): 10-tick precision congestion gauge, `role="status" aria-atomic="true"`
status summary, 4 tabular readouts (`Ledger`, `Rate`, `Arr queue`, `Dep wait`), and
reverse-chronological tape of the latest 12 score events.

`.v3-dock-panel`: flex 1, column flex, overflow hidden, `container-type: inline-size`,
so inner deck reflows on container width. Inactive panels stay mounted with
`display:none` (Radio and Timetable) to preserve scroll/filter state. Empty FC slot
shows `.v3-dock-fc-empty` "No flight selected.".

### Expanded dock sizing

Dock heights come from `DOCK_HEIGHTS` (`hidden 0`, `sm 180`, `md 236`, `lg 320`); the deck
splitter (`.v3-deck-splitter`) drags the dock height with a 2px accent bar on active.
`@media (max-width:1023px)` dock body becomes single column; mobile uses full-screen
tabs (§5).

## 2. Timetable panel (`AlderTimetableGrid`)

Section `.v3-dock` inside `.v3-dock-tt-slot` with `aria-label="Live timetable"`, rendered
in a 2-column `.v3-dock-body` (`minmax(0,1.4fr) minmax(260px,1fr)`) where the main pane
holds the grid and the optional side pane holds detail.

### Toolbar

`.v3-tt-toolbar`: min-height 33px, `padding 4px 8px`, gap 4px, canvas bg, hairline bottom,
nowrap, horizontal scroll (wraps ≤899px). Contents:

| Control | Selector | Geometry / states |
| :--- | :--- | :--- |
| Title | `.v3-tt-title` | 12px/700 ink nowrap |
| Divider | `.v3-toolbar-divider` | 1×22px hairline |
| Filter controls | `AlderSelect` / compact buttons | `.v3-tt-compact-btn` 24px, `padding 0 7px`, 11px |
| Size group | `.v3-tt-size-group` | Inline-flex gap 4px: row size selectors |
| Search | `.v3-tt-search` | 24px, 96px wide (min 72, max 150), 11px, white, strong border |
| Timeline toggle | `.v3-btn.v3-tt-compact-btn[aria-pressed]` | Adds/removes the Gantt timeline column |
| Offline filter notice | `.v3-tt-offfilter` | Amber tint bg/text, `padding 3px 8px`, hairline bottom, 11px/600; inline link `.v3-radio-speaker` |

### Grid

`.v3-tt-grid-wrap`: flex 1, overflow auto. Hosts `Grid` (`table.k-table` 12px, panel bg).
- Header cells: 11px/600, sunken bg, secondary text, hairline bottom, `padding 6px 8px`;
  sticky top; sortable headers toggle asc/desc with `aria-sort` and chevron.
- Body cells: `padding 4px 8px`, hairline bottom, tabular, nowrap. Selected row
  (`tr.v3-row-selected`) → cells `--v3-select` bg + vermilion text.
- Rows per page: **12** (`TIMETABLE_PAGE_SIZE`); `.v3-show-more` reveals +12. Pager
  `.v3-native-pager` with 24×22px buttons.
- Status text `.v3-tt-status` 11px/600 with semantic tone class (`.ok`/`.warn`/`.danger`
  consumer-side), or plain `.v3-tt-status-plain` 11.5px secondary.

### Inline Gantt timeline

Optional rightmost column (header `th.v3-tt-tl-th`, cell `td.v3-tt-tl-cell`, min-width
180px / 140px ≤1320px, hairline left border, `padding 0 8px`).

| Element | Selector | Geometry / colour |
| :--- | :--- | :--- |
| Axis | `.v3-tt-tl-axis` | 22px high, relative; tick labels 9px/600 secondary at top 4px, translateX −50% |
| Now marker dot | `.v3-tt-tl-now-dot` | 6×6 square `--focus-ring`, bottom −3px |
| Track | `.v3-tt-tl-track` | 22px, relative, flex centre; 2px `--bg-surface-sunken` rail `::before` |
| Now line | `.v3-tt-tl-now` | 1.5px wide, `--focus-ring`, top/bottom −6px, z2 |
| Turnaround bar | `.v3-tt-tl-turn` | 11px high, square, sunken bg, hairline border |
| Occupancy bar | `.v3-tt-tl-bar` | 5px high, square, `--focus-ring` at opacity .85 |
| Event dot | `.v3-tt-tl-dot` | 6×6 square `--focus-ring`, translateX −50%, z1 |

Bars/dots are absolutely positioned from `left`/`width` percentages of the schedule
window; all corners square; focus-visible ring applies to interactive rows.

### Selected movement detail bar

`.v3-tt-detail`: `padding 4px 8px`, min-height 28px, gap 6px, canvas bg, hairline top,
11px, wrap, `aria-label="Selected movement detail"`. Shows callsign (`strong.v3-num`),
route/link button `.v3-radio-speaker`, grow, cancel button (`.caution` when destructive),
count `.v3-count`. Cancel calls `sim.cancelTimetableMovement` and notifies via toast.

## 3. Radar console (`AlderRadarConsole` + `Scope`)

`.v3-radar-pane`: grid-area radar, column flex, panel bg, hairline top/right, overflow
hidden, z30. Collapsed left menu lets radar span columns 2/3 rows 2/4 (`border-top 0`).

| Part | Selector | Visual |
| :--- | :--- | :--- |
| Header | `.v3-radar-head` | 36px in pane (`padding 0 8px 0 10px`, canvas bg) or compact `padding 4px 6px` surface; hairline bottom; 12px |
| Title | `strong.v3-hide-narrow` | "Radar" |
| Channel select | `.v3-radio-channel` | `AlderSelect` sm for frequency/channel focus |
| Status | `.v3-radar-status` | 11px secondary, truncating |
| Icon buttons | `.v3-toolbar-icon-btn` | Range/rings/labels toggles with `aria-pressed` |
| Scope | `.v3-radar-scope` | Flex 1, bg `#07131f`, relative, overflow hidden |
| Scope SVG | `.v3-radar-scope .scope` | Absolute inset 0, 100%, crosshair cursor |
| Footer | `.v3-radar-foot` | min-height 24px, `padding 3px 8px`, canvas bg, hairline top, 10px/600 secondary, wrap |
| Footer key | `.v3-radar-key` | Inline-flex gap 4px; swatch `i` 7×7 square; `i.trace` 11px wide 2px vermilion top border |
| Fixes label | `.v3-radar-fixes` | Margin-left auto, ink-tertiary, truncating |

Scope colours (drawn by `Scope.tsx`): background `#07131f`; range rings, fixes, runway
extended centre lines, route trace (vermilion accent line), aircraft blips painted from
livery palette with selected target highlighted in vermilion and leader line; conflict
alerts use vermilion/amber. The scope is read-only; pointer drag pans and wheel zooms the
same camera state as the field.

## 4. Radio console (`AlderRadioConsole`)

`.v3-radio-pane` (`.v3-radio-docked` inside dock: `grid-area auto`, `border 0`, z auto).
`aria-label="Radio"`.

### Header / toolbar (`.v3-radio-head`)

Flex, gap 5px, `padding 4px 6px`, hairline bottom, panel bg, 12px.

| Control | Selector | Geometry / states |
| :--- | :--- | :--- |
| Title | `strong.v3-hide-narrow` | "Radio" |
| Channel | `.v3-radio-channel` (`AlderSelect` sm) | Tower / Ground / ATIS channels |
| Waiting count | `.v3-count.v3-num.v3-radio-status` | Airframes queued on half-duplex VHF; tabular |
| Mute | `.v3-toolbar-icon-btn` | `aria-label` toggles Mute/Unmute; `aria-pressed` state |
| Volume | `.v3-vol-wrap` | 90px range, min-height 24px, `accent-color: --ink-primary` |
| Command bar | `.v3-toolbar-icon-btn` | `aria-label="Open command bar"` focuses CLI/radio composer |

### ATIS bar (`.v3-atis-bar`)

Column gap 3px, `padding 4px 6px`, hairline bottom, canvas bg. Chip `.v3-atis-chip`
(button, `aria-expanded`): full width, space-between, `padding 2px 4px`, transparent,
10.5px/600 secondary, tabular summary + ▸/▾ glyph; hover select bg + ink. Expanded
detail `.v3-atis-detail`: mono 10.5px secondary, line-height 1.4, `padding 0 4px 2px`,
word-break normal; text is live METAR.

### Transcript (`.v3-radio-log`)

Flex 1, overflow-y auto, `padding 4px 8px`, gap 2px, 12px, `role="log"` with
`aria-label="Radio transcript"`. Default renders last 10 messages and offers
`.v3-show-more` "Show earlier (N)" reveal. Each message `.v3-radio-msg`: baseline flex,
gap 6px, `padding 3px 6px`, radius 3, completed calls ignored (readbacks only), colour
secondary.

| State | Visual |
| :--- | :--- |
| `.selected` | Select bg, ink text (message tied to selected flight) |
| `.warning` | Amber tint bg/text |
| `.alert` | Vermilion tint bg/text, weight 600 |
| Time | `time` mono 11px tertiary tabular, flex-shrink 0 |
| Speaker | `button.v3-radio-speaker`: borderless transparent vermilion 12px/700; click selects that flight |

Message layout: `[time] [speaker] text`. Long messages wrap within the log. New
messages append and scroll to bottom unless the user scrolled up.

### Footer (`.v3-radio-foot`)

`padding 4px 8px`, hairline top, canvas bg, gap 8px, 11px. Holds volume wrap, channel
status, transmit queue hint; docked variant inherits same rules.

## 5. Mobile dock / panel switching

At ≤899px, the bottom `.v3-mobile-tabs` (see `shell-toolbar.md`) switches regions via
`data-tab` on `.play.alder-v3`. The Radio dock fills the field area when `data-tab="radio"`
(`border-top:0`), Timetable fills the field when `data-tab="timetable"`, and the flight
control console becomes a floating overlay (`left/right 6px; max-width none; bottom 50px`).

## 6. State & accessibility summary

| Feature | Keyboard | Mouse | ARIA |
| :--- | :--- | :--- | :--- |
| Dock tabs | Arrow/Tab focus, Enter/Space select | Click tab | `role=tablist`, `role=tab`, `aria-selected`, `aria-controls`; panels `role=tabpanel` |
| Timetable | Tab to toolbar, sortable headers Enter toggles sort | Row click selects & fills detail; link buttons locate/select | `aria-label`, `aria-sort`, `aria-pressed` timeline toggle |
| Radar | Tab to header controls; canvas pan/zoom via camera controls | Wheel zoom, drag pan, click blip selects | Icon buttons labelled; scope SVG `aria-hidden` with textual header status |
| Radio | Tab through channel/volume/log; Enter on speaker selects flight | Click message/speaker, drag volume, expand ATIS | `role="log"`, `aria-expanded`, `aria-pressed`, `aria-label` |

Microinteractions: `.v3-show-more` hover surface-hover → ink; `.v3-radio-msg` selection
is instant state swap; timeline now-line updates on sim ticks without animation;
transport/tab colour transitions 120ms ease; `prefers-reduced-motion` clamps transitions.
