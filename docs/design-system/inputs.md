# Design System — Inputs & Selection Controls

Every typed input, dropdown, toggle, slider, textarea and search field in the game.
Shared geometry: flat archival paper fill (`--bg-surface` or `#FFFFFF`), 1px hairline
border, 4px radius, 6–10px horizontal padding, tabular numerals on numerics, vermilion
border for invalid/error, focus outline `2px --focus-ring` offset 2px.

## 1. AlderSelect — canonical custom dropdown

**Source:** `src/view/ui/AlderSelect.tsx`; CSS `alder-v3.css` L717–L845, L556–L590.
Preferred over native `<select>` everywhere in active UI. Rendered through a portal into
`document.body` so clipped panes never truncate it.

### Anatomy

| Part | Selector | Geometry / colour |
| :--- | :--- | :--- |
| Wrap | `.v3-select-wrap` | `position relative`, inline-flex, min-width 0 |
| Trigger | `.v3-select-trigger` | `height 28px`, `padding 0 6px 0 9px`, border hairline, radius 4, surface bg, ink text, `12px/600`, `gap 10px`, space-between |
| Value | `.v3-select-value` | Truncating ellipsis, left aligned |
| Chevron | `svg` | Inline 12px, ink-secondary, `transition transform 120ms ease` |
| Menu | `.v3-popover.v3-select-menu.portaled` | `position fixed`, `z-index 450`, `max-height 260px`, `min 88px`, padding 4, panel bg, strong hairline border, radius 4, shadow `0 6px 20px rgba(20,20,19,.16)`, `overflow-y auto`, `overscroll-behavior contain` |
| Option | `.v3-select-option` | Flex, `gap 10px`, full width, `padding 6px 8px`, radius 4, ink, `12px/500`, nowrap, left aligned |
| Check | `.v3-select-option svg` | Auto-left-margin (right-aligned), vermilion |

### Size modifiers

| Modifier | Height | Padding | Font | Gap |
| :--- | :--- | :--- | :--- | :--- |
| `.v3-select-sm` | 24px | `0 4px 0 7px` | 11px | 6px |
| default | 28px | `0 6px 0 9px` | 12px/600 | 10px |
| `.v3-select-lg .v3-select-trigger` | 36px | `0 6px 0 9px` | 13px | 10px |

### Positioning (`computeSelectMenuPosition`)

- Portaled fixed to viewport; margins 8px on all sides.
- `MENU_GAP = 4px` from trigger; `MENU_MAX_H = 260px`; `MENU_MIN_H = 88px`.
- Matches trigger width at minimum; grows to content; max-width `min(240px, 100vw - 16px)`
  for inline mode.
- Flips above the trigger when below-space is insufficient; clamps within viewport.
- Menu height is bounded and scrolls internally, so opening/closing never resizes the
  trigger or surrounding panel.

### States

| State | Trigger / option visual | Trigger behaviour |
| :--- | :--- | :--- |
| Default | Surface bg, hairline border, ink value, secondary chevron | Click / Space / Enter / ArrowDown opens |
| Hover | Hover | Cursor pointer; no layout shift |
| Open (`aria-expanded="true"`) | Surface-hover bg, **strong** border, ink text, chevron rotated 180° + ink | Menu rendered in portal; focus moves to selected option |
| Open hover | — | Active option gets `--v3-select` bg, vermilion text |
| Selected option | `--v3-select` bg, vermilion text, check icon | Enter/Space/click selects and closes |
| Keyboard focus option | `:focus-visible` select bg + vermilion text, outline removed (roving highlight) | ArrowDown/ArrowUp move, Home/End jump |
| Disabled trigger | `opacity .45`, `not-allowed` | Does not open |
| Disabled option | `opacity .40`, `not-allowed` | Skipped by keyboard, cannot select |
| Invalid (consumer) | Consumer sets `aria-invalid="true"`; paired input shows vermilion border | — |

### Keyboard & dismissal

- `ArrowDown`/`ArrowUp` open and move highlight; `Home`/`End` first/last; `Enter`/`Space`
  commit highlight; `Escape` closes and returns focus to trigger; `Tab` closes and moves on.
- Outside pointer down, focus loss, window scroll, and resize all close the menu.
- Consumer keyboard shortcuts (e.g. `W` weather, `H` hamburger) are not intercepted while
  the menu is open.

### Consumers

Toolbar role/speed/view selectors, Launch weather fields and difficulty seed helper,
Settings select rows, Weather dialog, Airport Profile tabs/settings, Flight Control runway
selectors, strip filter/sort, timetable filters, radio channel, workspace strips. Two
native `<select>` surfaces remain: the Command composer operator/model selectors and legacy
dialog form spots — both styled by `.play.alder-v3 select` / `.select-wrap select` (30px,
flat surface, custom chevron, hover strong border, disabled .45, options surface/ink).

## 2. Text, number & search inputs

| Control | Class | Geometry | States / notes |
| :--- | :--- | :--- | :--- |
| Search input | `.v3-strips-search` | Full width, 28px, `padding 0 8px`, `#FFFFFF`, strong border, 12px | Filters strip rail as typed; no visible clear button |
| Find input | `.v3-find-input` | 36px, `padding 0 10px`, `#FFFFFF`, strong border, 14px, margin-bottom 8 | Find palette (`/` or search shortcut) |
| Timetable search | `.v3-tt-search` | 24px, width 96px (min 72, max 150), 11px, `#FFFFFF` | Inline filter in timetable toolbar |
| Number input | `.v3-num-input` | 68px wide, 30px, mono 12px, `#FFFFFF`, strong border, tabular | Dialog numeric fields |
| Composer input | `.v3-composer input` | 30px, `padding 0 8px`, `#FFFFFF`, strong border, 12px | CLI field mono inside `.v3-cli-wrap`; expands `flex 1 1 200px` |
| Hero vector input | `.v3-deck-hv-input` | `4.4ch` wide (min 3ch, max 5.5ch), borderless with dashed hairline bottom, display 20px/800, tabular, right aligned, spin buttons hidden | Focus-within card gets strong border + surface bg; hover surface-hover + radius 2; disabled transparent underline; primary target commits with Enter/blur |
| Vector cell input | `.v3-deck-vec-input` | 26px, borderless, mono 16px/800, tabular, no outline (cell owns focus ring) | Cell `:focus-within` background-hover + `inset 0 -2px 0 --focus-ring`; disabled cell opacity .62 |
| FC CLI input | `.v3-fc-cli input` | 30px (28px in ws-cli-bar), border strong (hairline in ws), mono 11px, surface | Placeholder ink-tertiary; error text 10px/600 vermilion below |
| Launch seed input | `.ws-pop-seed input` | 108px, 32px, mono 12.5px/500, hairline | `aria-invalid="true"` → vermilion border; error message `.ws-pop-error` vermilion 12px/500 |
| Passphrase | `.v3-save-passphrase` | 36px, `padding 0 10px`, strong border, 13px | Encrypted save export/import |
| Workspace note | `.ws-note-area` | 100%, `min-height 58px`, resize vertical, `padding 7px 8px`, hairline, 12px/1.4 sans | Free-form controller notes |
| Inline CLI (strips) | `.ws-inline-cli input` | 28px, mono 11.5px, hairline | Paired 28px submit button |
| Native select | `.play.alder-v3 select` | 30px, `padding 0 24px 0 8px`, surface, chevron at `right 6px`, 12px/600 | Hover strong border + surface-hover; disabled .45 |

Focus-visible across all text inputs uses the global `2px --focus-ring` outline with 2px
offset except where the wrapping cell draws focus (`.v3-deck-vec-cell`, hero card
`focus-within`, `.v3-row-clickable` inset).

## 3. Toggles

| Control | Class | Track / box | On state | Motion |
| :--- | :--- | :--- | :--- | :--- |
| Standard toggle | `.v3-toggle input` | Native 16×16 checkbox, `accent-color: var(--accent-vermilion)` | Vermilion check | Native |
| Settings row toggle | `.v3-settings-list .v3-toggle` | Full-width row, 40px min-height, hairline divider between rows | Same | — |
| Flight Control override | `.v3-fc-toggle input` | 28×16 pill, strong border, sunken bg, 10px ink-secondary thumb at 2px | Emerald track, white thumb translated 12px | `background/border .14s ease`; thumb `transform/background .14s ease` |

`Toggle` labels sit left, controls right, label click toggles. Workspace custom strip
toggles (`.ws-custom-toggle`) are disclosure buttons with `aria-expanded`, not switches.

## 4. Sliders

| Surface | Selector | Accent | Layout |
| :--- | :--- | :--- | :--- |
| Primitive | `.v3-native-slider` | `--ink-primary` | Full width, native range |
| Launch sandbox | `.ws-sandbox-row .slider` | `--ink-primary` | 2-col label/value top row, 28px range below; 6 sliders + surface field in 7-column grid (4-col ≤1120) |
| FC sliders | `.v3-fc-slider-ctrl input` | `--ink-primary` | Range between 20px circular −/+ buttons; value readout `strong` ink-primary |
| Radio volume | `.v3-vol-wrap` | `--ink-primary` | 90px wide range, min-height 24px |
| Dialog legacy | `dialog .slider input` | `--al-primary` | Label + value row via `.slider` |

Drag updates the readout live; values use tabular numerals; keyboard arrows/Home/End work
natively; focus ring follows the global rule.

## 5. Search & filter controls

| Control | Class | Behaviour |
| :--- | :--- | :--- |
| Strip filter | `.v3-strip-filter` (`AlderSelect`, max-width 118px) | Filters strip groups (All/Needs/Each desk) |
| Strip search | `.v3-strips-search` | Instant substring filter on callsign/type/route |
| Timetable search | `.v3-tt-search` | Instant callsign/stand filter |
| Timetable offline filter | toggle button / `.v3-tt-offfilter` | When offline aircraft are hidden, amber banner `.v3-tt-offfilter` appears |
| Log filter | `.v3-log-filter-btn` (`All`, `Radio`, `Ops`, `Sys`) | `.active` ink fill; filters radio/console log |
| Log filter bar | `.v3-log-filter-bar` | Flex gap 4 |
| Find palette | `.v3-find-input` + `.v3-find-list` | Listed below |
| Legend popover | `.v3-legend-grid` / `.v3-legend-row` | Auto-fill `minmax(180px,1fr)`, 8px gap; rows 6×8px with hairline |

### Find palette (`AlderFindPalette`)

Modal-like popover opened by the toolbar search affordance / shortcut. Input 36px white
strong-bordered, results list `max-height 340px` scrollable bordered container. Rows
`.v3-find-item`: full-width 8×10px padding, 13px, hairline bottom (last child none), panel
bg; hover select bg + vermilion text; right-aligned `.v3-find-badge` 10px/700 ink-secondary
border; `.live` badge emerald border/text/tint. Keyboard: Arrow keys move active row,
Enter selects and focuses the target, Escape closes. Empty query shows the full entity
list up to the 340px scroll bound; no-results shows muted copy.

## 6. Checkboxes & radio rows

- Native checkbox inside `.v3-toggle` (16px, vermilion accent).
- Launch "More" popover toggles: `.ws-pop-toggles .toggle` 13px ink, checkbox accent ink.
- Radio-style exclusive choices use `Segment` (`.mac-tab-track-fill`) with `aria-pressed`,
  never raw radio inputs.
- Workspace custom-strip row choices use `.ws-picker-item` cards (8px padding, hairline,
  radius 4, surface; hover strong border + surface-hover; strong 12px/600 title, small
  11px secondary description).

## 7. Validation & error states

| Surface | Error presentation |
| :--- | :--- |
| Launch seed | Input border vermilion (`aria-invalid`), `.ws-pop-error` below; Start primary disabled until 8 characters |
| FC CLI / composer | `.v3-fc-cli-err` 10px/600 vermilion under input; command rejected without clearing text |
| Number inputs | Clamped on commit; rejected values revert to last valid target |
| Dialogs | Inline message text; destructive confirm buttons `.caution` / vermilion |
| Strip readback | Chip `.v3-readback-chip` + strip row `.readback-error` vermilion-tint |

All error text pairs colour with a text message (never colour alone); `aria-invalid` marks
the field; `role="alert"` is used on transient banners/toasts.
