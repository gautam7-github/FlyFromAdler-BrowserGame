# Design System — Flight Strips, Arrival Queue & Workspace Strips

Right-hand strip rail (live flight strips), left arrival queue rows, and user-added
workspace strip cards. Sources: `src/view/ui/AlderStripRail.tsx`,
`src/view/ui/ArrivalQueuePanel.tsx`, `src/view/components/WorkspaceStrips.tsx`,
`src/view/ui/AlderLeftPane.tsx`; CSS `alder-v3.css` L2733–L3010, L5746–L5938;
`workstation.css` L4–L300.

## 1. Strip rail shell

Section `#v3-strips-region.v3-strips` (`aria-label="Flight strips"`): panel bg, column
flex, `flex 1 1 46%`, `min-height 140px`, overflow hidden. Sits in `.v3-right-desk`
bordered hairline left. Collapsed via `.strips-folded` (display none) or
`.control-hidden` (strips grow to fill).

### Header (`.v3-strips-head`)

Min-height 40px, `padding 6px 10px`, gap 4px, canvas bg, hairline bottom. Contents:

| Control | Selector | Geometry / behaviour |
| :--- | :--- | :--- |
| Title | `h2` | "Strips" 14px/700 ink |
| Desk tag | `.v3-owner-tag` | `.twr` vermilion / `.gnd` emerald tint; shows desk focus filter (BOTH/TWR/GND) |
| Grow | `.v3-toolbar-grow` | Pushes controls right |
| Filter select | `.v3-strip-filter` (`AlderSelect` sm) | Max-width 118px; All / Needs action / desk |
| Add / actions | `.v3-toolbar-icon-btn` | 32×32 (24px variant in rail), `aria-label`; opens `.v3-popover[role=menu]` strip actions |
| Collapse | `.v3-toolbar-icon-btn` | Hides right rail |
| Sort select | `AlderSelect` sm | Sort order of live strips |

Strip action popover `.v3-popover` (`role="menu"`, min-width 220px, padding 4, strong
border, z200): rows 7×10px, 13px; toggles `aria-pressed`; hover select + vermilion.

### Filters / search / warnings

`.v3-strips-filters`: `padding 6px 8px`, gap 5px, hairline bottom, panel bg.
Search `.v3-strips-search`: 28px, `#FFFFFF`, strong border, 12px. Filter select optional
row. When a filter hides strips, an amber notice `.v3-tt-offfilter`
(equiv. `.v3-strips-feed`/strip filter warning) explains the hidden count with a
clear-filter link (`.v3-radio-speaker` vermilion text button).

### Feed slot & footer

- `.v3-strips-feed-slot` fixed min-height 28px reserves space for `.v3-strips-feed`
  (flex, gap 6px, min-height 28px, `padding 5px 10px`, canvas bg, hairline bottom, 12px
  secondary; `b` right-aligned ink tabular) so list height never jumps between messages.
- `.v3-strips-scroll`: flex 1, overflow-y auto, overflow-x hidden.
- `.v3-strip-foot-slot` min-height 36px reserves `.v3-strip-foot` (space-between, gap 8px,
  min-height 36px, `padding 6px 10px`, canvas bg, hairline top): ready count
  `.v3-count` and `Next` button. Reserving the footer slot prevents strip-list jump when
  the action label wraps.

### Group headers

`.v3-strip-group-btn`: full-width, gap 6px, `padding 6px 10px`, canvas bg, hairline
bottom, ink-secondary, 11px/600, tracking .01em, left aligned, `aria-expanded`.
`.needs` state: amber text on amber tint. Chevron rotates with expanded state; collapsed
hides the group's rows.

Groups: **Needs action** (ready for clearance, readback mismatch, emergencies),
**Monitoring**, **Completed** (muted rows). Each group paginates at **8** rows
(`GROUP_PAGE_SIZE = 8`) via `.v3-show-more` "Show more (N)" which raises the cap by 8;
completed rows render at opacity .7, 12px text. Group header only renders when the group
has rows; empty rail shows `.v3-strip-empty` (`padding 16px 12px`, 12px secondary, gap
8px) with pause/resume or next-flight actions.

### Strip row

`.v3-strip-row`: hairline bottom, panel bg. Inner button `.v3-strip-trigger`: full-width
column, gap 3px, `padding 7px 10px`, transparent, left aligned, normal wrapping disabled
by layout. Line 1 `.v3-strip-line1`: flex, gap 6px, align centre:
`AirlineLogo` 18px, callsign `.v3-strip-cs` (display 17px/800, tracking −.01em, tabular),
type `.v3-strip-type` (11px mono secondary), badges (`.v3-deck-badge` `danger` EMERG,
`warn`/`danger` TCAS, `warn` PRIORITY, `danger` VERIFY), runway `.v3-strip-rwy` (mono
11px/700 ink or `.v3-deck-badge.warn` when unassigned), row cue `.v3-row-cue` (`›`,
tertiary 14px). Line 2 `.v3-strip-line2`: flex, gap 8px, 11px secondary tabular (route,
altitude, distance/ETA) + phase `.v3-strip-phase` (margin-left auto, weight 600; `.warn`
amber, `.ok` emerald, `.danger` vermilion).

| Row state | Class | Visual |
| :--- | :--- | :--- |
| Default | — | Panel bg, hairline bottom |
| Hover | `.v3-strip-trigger:hover` | `--bg-surface-hover` bg, ink text |
| Active press | `:active` | Reset to transparent/ink while pressed |
| Selected | `.v3-strip-row.selected` | Surface-hover bg, **1px ink outline** inset `-1px`; selected trigger active stays select bg |
| Needs action | `.needs` (not selected) | Amber tint background |
| Readback error | `.readback-error` | Vermilion tint background; VERIFY badge + "Verify readback" action |
| Other desk | `.other-desk` | `opacity .72` (non-focused role desk) |
| Collapsed/expand | row toggle | Expands `.v3-strip-expand`: `padding 6px 10px 8px 13px`, **dashed hairline top**, 12px secondary; key/value rows `.v3-strip-kv` (`strong` ink 600) with detail and quick actions |
| Empty | `.v3-strip-empty` | Explanatory text + `.v3-btn` (resume incoming / next) |

### Strip interactions

- Click row selects flight (connects dock deck + radar highlight); click again toggles
  expand/collapse on touch, desktop expands with a chevron-free direct toggle.
- `Next` in footer selects next awaiting-clearance flight; footer also supports pause
  toggle in empty states.
- Keyboard: rows are native buttons; Tab moves through rows, Enter/Space selects,
  Arrow focus follows DOM order. Focus-visible global ring.
- Microinteractions: hover background swaps instantly; no slide-in animations; show-more
  grows list with hairline top; readback error pulse is static colour (no flashing).

## 2. Left pane shell (`AlderLeftPane`)

`section#v3-left-menu.v3-left-menu` (`aria-label="Arrival queue and panels"`): panel bg,
column flex, overflow hidden, occupies left desk above radar.

Header `.v3-left-menu-head`: min-height 36px, `padding 6px 8px 6px 10px`, canvas bg,
hairline bottom, gap 6px; `h2` 13px/700 ink ("Queue & panels"); grow; add-strip button
`.v3-btn.v3-left-add-btn` (24px, `padding 0 8px`, 11px, gap 4px, `aria-expanded`) toggles
the strip picker. Collapse button hides the pane (`aria-label`). Body
`.v3-left-menu-scroll`: scrollable; empty `.v3-left-menu-empty` (`padding 10px`, 11.5px
secondary).

### Arrival queue panel (`ArrivalQueuePanel`)

`.v3-aq` section inside left pane: hairline bottom, panel bg.

- Header `.v3-deck-head.v3-aq-head` (space-between) with title and count `.v3-aq-count`
  mono tabular ink.
- Body `.v3-aq-body`: column. Per-runway group `.v3-aq-group` with hairline top and
  group label `.v3-aq-rwy`: space-between, `padding 4px 10px`, sunken bg, mono 10.5px/600
  secondary; meta `.v3-aq-rwy-meta` sans secondary tertiary.
- Row `button.v3-aq-row`: **height 48px**, width 100%, 2-row grid (`20px 16px`,
  row-gap 2px), `padding 0 10px`, border 0, hairline top, panel bg, 11px, left aligned,
  overflow hidden. Top row `.v3-aq-row-top` (20px) + bottom `.v3-aq-row-bot`: grid
  `44px minmax(0,1fr) 78px`, gap 4px.

| Row cell | Selector | Values / states |
| :--- | :--- | :--- |
| Rank | `.v3-aq-rank` | Mono 700 tabular, left |
| Ident | `.v3-aq-ident` | Centred inline-flex gap 5px, logo 18px, callsign |
| Callsign | `.v3-aq-cs` | Display 700 truncating |
| Badges | `.v3-aq-badges` | Right aligned gap 3px (deck badges, emergency/danger, priority/warn) |
| Type | `.v3-aq-type` | Mono 10px secondary truncating |
| Stage pill | `.v3-aq-stage` | Mono 9.5px/600 radius 2, sunken/secondary; `.ok` emerald tint/text; `.warn` amber tint/text |
| Distance | `.v3-aq-dist` | Centred |
| Gap | `.v3-aq-gap` | Mono 10px tabular tertiary, right aligned |

States: default panel; `:hover` surface-hover; `:focus-visible` inset 2px **strong**
outline; `.selected` surface-hover bg + **1px strong outline inset −1px**. Clicking
selects the flight; rows keep fixed 48px height so selection never shifts list geometry.

## 3. Workspace strips (`WorkspaceStrips`)

User-added controller panels stacked in the left pane below the arrival queue.

### Strip picker (`.ws-strip-picker`)

Canvas bg, hairline bottom, `padding 8px 12px 12px`, **max-height 240px**, internal
vertical scroll. Header `.ws-picker-head` (space-between, 12px/600 secondary, margin-bottom
8px). List `.ws-picker-list` column gap 4px. Item `button.ws-picker-item`: flex,
align-start, gap 8px, full width, `padding 8px`, radius 4, hairline, surface, ink, left
aligned, wraps; hover strong border + surface-hover. Icon svg secondary, margin-top 2px.
`strong` 12px/600 ink; `small` 11px secondary, line-height 1.3, margin-top 2px.

### Custom stack & cards

`.ws-custom-stack`: column, gap 8px, scrollable, flex 1. Card `.ws-custom-strip`: surface
bg, hairline border, radius 4, flex-shrink 0, relative.

Header `.ws-custom-head`: row, space-between, `padding 6px 8px 6px 12px`, hairline bottom,
canvas bg. Toggle `button.ws-custom-toggle`: borderless transparent, gap 6px, 12px/600
ink, `aria-expanded`; icon 13px. Controls `.ws-custom-controls`: gap 4px of
`button.ws-mini-icon` — 24×24, radius 4, hairline, surface, secondary; hover
select bg + vermilion. Buttons: move up ↑, move down ↓ (hidden at stack edges), remove ×.

Body `.ws-custom-body`: `padding 8px 12px`, 12px ink. Empty `.ws-empty-strip` 11.5px
secondary.

| Strip type | Selector | Content / states |
| :--- | :--- | :--- |
| Runway status | `.ws-rwy-strip-row` | Space-between, `padding 6px 8px`, radius 4, canvas bg, tabular; `.ws-rwy-strip-id` (`b` 12.5px ink) + wind `.ws-rwy-strip-wind` 11px secondary; pills `.ws-rwy-pill` 10.5px/600 radius 2 — `.emerald` tint/text, `.amber` tint/text |
| ATIS | `.ws-atis-strip` | Column gap 6px; `.ws-atis-top` space-between tabular; `.ws-atis-meta` 11px secondary; `.ws-atis-metar` mono 11px/1.35 on sunken bg, radius 4, `padding 6px 8px`, word-break |
| Approach list | `.ws-approach-strip` | Column gap 4px; `button.ws-app-row`: grid `1.2fr .7fr .9fr .9fr auto`, gap 6px, `padding 6px 8px`, radius 4, canvas bg, 11.5px tabular, left aligned; hover surface-hover (selects aircraft) |
| Notes | `textarea.ws-note-area` | 100%, min-height 58px, vertical resize, `padding 7px 8px`, hairline, surface, 12px/1.4 sans |
| Inline CLI | `.ws-inline-cli` | Flex gap 6px; input 28px mono 11.5px hairline surface; button 28px, `padding 0 10px`, 11.5px/600; hover select bg + vermilion |

Workspace strip input focus uses the global focus ring. Textareas grow from their 58px
minimum only by user resize (never auto-expand the pane).

## 4. Accessibility & state matrix

| Element | Role / ARIA | Keyboard | Touch |
| :--- | :--- | :--- | :--- |
| Strip row | Native `button`, `aria-expanded` when collapsible | Tab, Enter/Space | 48px-safe row height |
| Group header | `button[aria-expanded]` | Enter/Space collapse | Full-width |
| Filter/sort | `AlderSelect` combobox/listbox | Arrows, Enter, Escape | 24–28px trigger |
| Arrival row | Native `button` | Tab, Enter/Space | 48px row |
| Strip picker item | Native `button` | Enter/Space adds strip | 44px+ with padding |
| Custom strip controls | Icon buttons with `aria-label` + `title` | Tab + Enter | 24px desktop controls |
| Notes / CLI | Native input/textarea | Typing; Enter submits CLI | Focus zoom disabled by 16px? inputs use ≥11.5px design size; mobile relies on viewport scaling rules |

Reduced motion clamps hover transitions; strip state colours never animate or blink
(only background/colour transitions from the global button rule, none exceeding 120ms).
