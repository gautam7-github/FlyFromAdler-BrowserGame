# Design System — Primitives

Unscoped building blocks exported from `src/view/ui/primitives.tsx` with canonical CSS in
`src/view/styles/design-system.css` and shared rules in `alder-v3.css`. These render
anywhere (dialogs, Launch, info pages, workstation) and never depend on `.play.alder-v3`.

Exports: `AirlineLogo`, `Button`, `ButtonGroup`, `Toolbar`, `ToolbarItem`,
`ToolbarSeparator`, `ToolbarSpacer`, `TabGroup`, `Slider`, `Toggle`, `Tooltip`, `Dialog`,
`Grid`, `GridColumn`, plus `Icon` (from `Chrome.tsx`) and `AlderSelect` (own shard).

## 1. TabGroup — canonical section switcher

**Reference implementation:** bottom dock tabs in `Game.tsx` (`Flight control | Timetable | Radio`).
Every section switcher uses this exact structure.

```tsx
import { TabGroup } from '../ui/primitives'

<TabGroup
  label="Telemetry views"
  value={tab}
  onChange={setTab}
  tabs={[
    { id: 'vectors', label: 'Telemetry' },
    { id: 'approach', label: 'Approach path' },
    { id: 'console', label: 'Console' },
  ]}
/>
```

Props: `label` (aria-label on track), `value`, `onChange(id)`, `tabs[{ id, label, tabId?, controls?, disabled? }]`.
Rendered structure:

```html
<div class="mac-tab-track" role="tablist" aria-label="…">
  <button type="button" role="tab" id="…-tab-x" aria-selected="true" aria-controls="…"
          class="mac-tab-btn active">…</button>
  <button type="button" role="tab" aria-selected="false" class="mac-tab-btn">…</button>
</div>
```

### Anatomy & geometry

| Part | Selector | Geometry / colour | Source |
| :--- | :--- | :--- | :--- |
| Track | `.mac-tab-track` | `inline-flex`, `gap 2px`, `padding 2px`, radius `7px`, bg `rgba(20,20,19,.065)`, ring `inset 0 0 0 .5px rgba(20,20,19,.06)`, `max-width 100%`, `overflow-x auto` | `design-system.css` L4 |
| Tab | `.mac-tab-btn` | `height 24px`, `padding 0 11px`, radius `5px`, transparent, `12px/500`, ink-secondary, `letter-spacing 0`, nowrap | L17 |
| Divider | `.mac-tab-btn + .mac-tab-btn::before` | `1px × (100% - 10px)` at `left:-1.5px`, `rgba(20,20,19,.14)`, `opacity 100ms ease` | L37 |
| Active | `.mac-tab-btn.active` (+ `aria-selected="true"`) | bg `#FFFFFF`, ink-primary, `0 1px 2px rgba(20,20,19,.09), 0 0 0 .5px rgba(20,20,19,.07)` | L23–L32 |
| Fill track | `.mac-tab-track-fill` | `grid auto-flow column`, `auto-columns 1fr`, `width 100%`, `overflow visible` | L87 |
| Large track | `.mac-tab-track-lg` | track `36px`; buttons `32px`, `13px`, `gap 5px` | L96–L100 |
| Panels | `.mac-tab-panels` / `.mac-tab-panel` | CSS grid stack (`grid-area:1/1`); hidden keeps `display:flex; visibility:hidden; pointer-events:none` | L108–L119 |

### States

| State | Visual | Behaviour |
| :--- | :--- | :--- |
| Default | ink-secondary on transparent | Hover: ink-primary, background stays transparent |
| Divider | 1px hairline between neighbours | Hidden when next tab is hovered; hidden adjacent to active pill |
| Active | White pill, ink text, hairline shadow | `active` class + `aria-selected="true"` always together |
| Active + hover | Pill persists, ink-primary | No colour flash to vermilion |
| Disabled | `opacity .45`, `cursor not-allowed` | Click suppressed; skipped in arrow-key order |
| Focus-visible | `2px solid --focus-ring`, offset 2px | Arrow Left/Right move between tabs, Home/End jump |
| Overflow | Track scrolls horizontally (`overflow-x auto`) | Scrollbar hidden via slim styling; no wrapping |

### Interaction

- Mouse: click switches panel; hover previews ink text only.
- Keyboard: native buttons are tabbable; Left/Right/Home/End handled by the owning surface
  or browser-native focus movement; Enter/Space activate.
- Microinteraction: background/colour/shadow transition `120ms ease`; divider fades in
  `100ms ease`.

### Consumers

Bottom dock (`Game.tsx`), Settings dialog (`Chrome.tsx`), Airport Profile dialog
(`AirportProfileDialog.tsx`), Flight Control telemetry tabs (`AlderActionConsole.tsx`),
Launch strip switcher (`Chrome.tsx` via `Segment`). Retired duplicates: `.v3-dock-tab`,
`.v3-ap-tab-btn`, `.v3-settings-tab`, `.v3-ws-tab-ul`, `.segment`, `.v3-seg-*`.

## 2. Segmented controls (`Segment`)

Same grammar as tabs for **choice/action groups** (`role="group"`, `aria-pressed`), never
`role="tab"`.

```tsx
<div className="mac-tab-track mac-tab-track-fill" role="group" aria-label="Display view">
  <button type="button" className="mac-tab-btn active" aria-pressed="true">Field</button>
  <button type="button" className="mac-tab-btn" aria-pressed="false">Radar</button>
</div>
```

| Variant | Class | Geometry | Use |
| :--- | :--- | :--- | :--- |
| Inline | `.mac-tab-track` | Fit-content, 28px high | Toolbar display view switch, Play/Pause transport |
| Fill | `.mac-tab-track-fill` | Full width, equal columns | Settings radio rows, Launch setup, weather presets |
| Large | `.mac-tab-track-lg` / `.ws-launch .mac-tab-track-fill` | Track 36px, button 32px, 13px, divider `top/bottom 7px`, columns `max-content` in Launch | Launch dock strip |
| Transport | `.mac-tab-btn.v3-transport-btn` | `gap 4px`, `padding 0 8px` | Toolbar Play/Pause |

States match TabGroup. Weather presets in Launch map onto the same track; the selected
pill is the only white surface. `Segment` renders `aria-pressed` and toggles on click; no
keyboard roving beyond native button tab order.

## 3. Buttons

### `Button` (`primitives.tsx` → `.k-button`)

| State | Visual | Notes |
| :--- | :--- | :--- |
| Default | `height 28px`, `padding 0 8px`, border `1px --border-hairline`, bg `--bg-surface`, ink, `12px/600`, radius 0 (grouped) | Standalone button uses 4px radius via parent |
| Hover | `background --bg-surface-hover` | Cursor pointer |
| Selected (`aria-pressed=true`, `.k-selected`) | `--bg-surface-hover` bg, ink text | Joins with `ButtonGroup` |
| Focus-visible | 2px `--focus-ring` offset 2px | Interactive surface sets this globally |
| Disabled | opacity ~.45, `not-allowed` | Suppresses hover |

`ButtonGroup` → `.k-button-group`: inline-flex joined row; first child rounds left 4px,
last rounds right 4px, middle buttons lose left border (`border-left:0`).

### Workstation buttons (`.v3-btn`)

| Variant | Default | Hover | Disabled |
| :--- | :--- | :--- | :--- |
| Default (`.v3-btn`) | 30px, `padding 0 10px`, border `--v3-hairline-strong`, bg panel, ink, 12px/600, radius 4 | bg `--v3-select`, border/text `--v3-accent` | opacity .48, `not-allowed` |
| Primary (`.primary`) | Vermilion fill, white text | `--accent-vermilion-hover` fill, white | opacity .48 |
| Caution (`.caution`) | `--v3-danger-bg` fill, vermilion border/text | Vermilion fill, white text | opacity .48 |
| With `kbd` | Mono 10px keycap inset border `currentColor`, opacity .8 | Inverts on primary/caution hover | — |

Shell hover guard `.play.alder-v3 button:hover:not(:disabled)` sets accent text +
`--v3-select` background; variant-specific rules (primary/caution, strip trigger, mobile
tabs, row cues) override it to preserve semantics.

### Contextual button variants

| Class | Source | Geometry | States |
| :--- | :--- | :--- | :--- |
| `.v3-toolbar-icon-btn` | Toolbar | 32×32, transparent, radius 4 | hover select/accent; pressed select bg + accent border; disabled .45 |
| `.v3-chip` | Toolbar status/filter | 30px, `padding 0 9px`, `--v3-hairline-strong`, panel, 12px/500, tabular | hover accent border; `.ok`/`.warn`/`.danger`/`.paused`; disabled .55 |
| `.v3-weather-chip` | Toolbar weather | 28px, 11.5px, hairline border | Same hover; opens weather popover |
| `.v3-deck-cmd-btn` | Flight Control | 34px (`30px` in split cols), left-aligned, 12px/700 | `.primary` emerald fill/white; `.caution` vermilion outline; disabled opacity .48 |
| `.v3-deck-btn` | Deck secondary | 26px, `padding 0 8px`, 11px | Hover accent/select; `.v3-ga-btn` vermilion outline → `.confirming` vermilion fill |
| `.v3-deck-head-btn` | Deck header | 22px, 10px/700, radius 2 | Hover surface-hover + strong border |
| `.v3-start` | Launch start buttons | 36px, `padding 0 18px`, 13px/600, radius 4 | `.primary` vermilion fill → hover darker; `.secondary` panel + ink border → hover sunken; disabled .45 |
| `.ws-resume-btn` | Launch resume | 32px, `padding 0 14px`, vermilion fill, white, 12.5px/600 | Hover `--accent-vermilion-hover` |
| `.ws-mini-icon` | Workspace strip controls | 24×24, radius 4, hairline, panel | Hover select/accent |
| `.v3-fc-quick-btn` | FC quick presets | min 18px (24px touch), 9px/700, radius 2 | Hover surface-hover + strong border; `.active` ink fill; disabled .4 |
| `.v3-exit-btn` | Exit-mode segment | 24px, 10.5px/500, flex 1 | `.active` ink fill, panel text; hairline dividers |
| `.v3-deck-rwy-btn` | Runway bar segment | 100% × 30px, mono 12px/600, panel | Hover accent tint; `aria-pressed=true` ink fill, panel text; `.opposite` opacity .58 |
| `.v3-fc-cli` / `.v3-fc-cli-chip` | CLI chips | 20px, mono 10px, radius 2 | `.active` ink fill |
| `.v3-log-filter-btn` | Log filter | 22px, `padding 0 8px`, 10.5px/500 | `.active` ink fill |
| `.v3-show-more` | List disclosure | 28px, hairline top, canvas bg, 12px/500 | Hover surface-hover, ink text |
| `.v3-tutorial-primary` | Tutorial banner primary | ink fill, panel text | Disabled .55 |
| `.v3-modal-close` | Dialog close | 26×26, 18px glyph, transparent | Hover surface-hover, ink |

Buttons never carry icons without an `aria-label` when icon-only; every button is
`type="button"` unless it submits a form.

## 4. Toolbar primitives

```tsx
<Toolbar>
  <ToolbarItem>…</ToolbarItem>
  <ToolbarSeparator />
  <ToolbarSpacer />
  <ToolbarItem>…</ToolbarItem>
</Toolbar>
```

| Class | Geometry | Notes |
| :--- | :--- | :--- |
| `.k-toolbar` | flex, `gap 6px`, width 100% | Single row only |
| `.k-toolbar-item` | inline-flex, `gap 4px`, flex-shrink 0 | Groups label + control |
| `.k-toolbar-separator` | `1px × 22px`, hairline, `margin 0 2px` | Visual divider |
| `.k-toolbar-spacer` | `flex 1 1 auto`, min 4px | Pushes trailing group right |

Host surface (`.v3-toolbar-host`) applies a 47px inner toolbar, `padding 0 12px`, gap 6px,
`z-index 40`; see `shell-toolbar.md` for the full toolbar contract.

## 5. Form primitives

### Toggle

`Toggle` renders `label.v3-toggle` + native checkbox:

| Property | Value |
| :--- | :--- |
| Layout | Flex, label left, checkbox right, `justify-content space-between`, `gap 12px` |
| Height | `min-height 28px` (`--ctrl-h-md`); settings rows 40px |
| Checkbox | 16×16, `accent-color: var(--accent-vermilion)`, `margin 0` |
| Text | 13px ink-primary |
| States | Unchecked native box; checked vermilion fill with white tick; focus-visible ring; disabled inherits `.45` opacity from ancestors |
| Interaction | Whole row is a `<label>`; click/Space toggle; Enter submits if inside a form |

Variant `.v3-preset-toggle` (12px, ink-secondary, 28px height) used inside popovers.

Flight Control override switch `.v3-fc-toggle` is a bespoke 28×16 pill switch (shadcn-style):
unchecked sunken track + ink-secondary thumb at 2px; checked emerald track, white thumb
slid `translateX(12px)`; transitions `background .14s, border-color .14s`, thumb `transform
.14s, background .14s`.

### Slider

`Slider` renders paired label/value plus native `input[type=range].v3-native-slider`:
full width, `accent-color: var(--ink-primary)`. Launch sandbox sliders use `--ink-primary`;
dialog sliders map accent to `--al-primary`. FC sliders pair a range with 20×20 circular
−/+ buttons (hairline border, radius full, hover surface-hover + strong border). Minimum
hit height 24px in radio toolbar and 28px in launch rows.

### Segmented choice

`Segment` → `.mac-tab-track.mac-tab-track-fill` (see §2); radio-style single choice.

### Grid / Data Table

`Grid` + `GridColumn` render a native HTML table:

| Part | Selector | Geometry |
| :--- | :--- | :--- |
| Shell | `.k-grid.v3-native-grid` | Flex column, height 100% |
| Scroll | `.v3-native-grid-scroll` | `flex 1`, `overflow auto` |
| Table | `table.k-table` | `width 100%`, `border-collapse collapse`, `table-layout fixed` |
| Header | `th` | Sticky top z3, left aligned, no text-transform, sortable cursor pointer |
| Body rows | `tbody tr` | Pointer cursor; hover cells `--bg-surface-hover`; `.v3-row-selected > td` gets `--v3-select` bg + vermilion text |
| Clickable row | `.v3-row-clickable` | Focus-visible inset outline; `.v3-row-cue` (14px tertiary `›`) in `.v3-row-cue-cell` 24px right cell |
| Pager | `.v3-native-pager` | Right-aligned, canvas bg, hairline top, controls 24×22 radius 2, bold |

Empty states use `.v3-left-menu-empty` / `.v3-deck-empty-title` (centered muted text).

## 6. Dialog primitive

`Dialog` renders a native `<dialog>` with `aria-label`, `className="v3-modal-dialog"`
(plus `wide` modifier), optional `v3-modal-backdrop`, `.dialog-box`, header
`.v3-modal-head` with `<h2>` and `.v3-modal-close` (×), body `.v3-modal-body`.

| Part | Values |
| :--- | :--- |
| Width | Inline style `min(520px, 94vw)` default, `min(750px, 94vw)` wide; CSS fallback `min(540px, 95vw)` / `min(750px, 95vw)` |
| Height | `max-height 88dvh` (CSS fallback 90dvh), flex column, body scrolls |
| Chrome | Border `1px --border-strong`, radius 4, bg `--bg-surface`, color-scheme light |
| Backdrop | `rgba(20,20,19,.42)`, z400 |
| Head | Surface-sunken, padding `10px 14px`, hairline bottom, title 15px/800, close 26px |
| Body | Padding `18px 20px 20px`, `gap 16px`, internal scroll |

States: default, open (`showModal`), closing, error (global `ErrorBoundary` dialog with
Restore/New shift actions), wide. Escape and backdrop click close; `onClose` restores
focus to the invoking control. Full catalog in `dialogs-overlays.md`.

## 7. Tooltip

`Tooltip` renders `.v3-tooltip` inside a rail button: title `<b>` + description `<span>`.
Shown on `:hover` and `:focus-visible` of `.v3-rail-btn`; positioned `left: calc(100% + 10px)`,
vertically centred, width 196px, padding `8px 10px`, strong hairline border, panel bg,
shadow `0 6px 18px rgba(20,20,19,.16)`, z220, pointer-events none. Animation
`v3-tooltip-in 120ms ease-out` (opacity 0→1, translateX −4px→0). Not used for
essential-only info. Workspace-specific `[data-tip]` pseudo tooltips are ink-on-paper
above the target (below in `.ws-topbar`), z60, 11.5px/500, nowrap.

## 8. AirlineLogo

`AirlineLogo` renders a bundled SVG (22×22, radius 4, `object-fit contain`) resolved from
airline code. Fallback `.v3-airline-logo-fallback` is a 22×22 sunken square with radius 4
and IATA text in ink-secondary; never fetches remote images. `.v3-livery-swatch` (9×9,
radius 2; `.lg` 11×11) shows aircraft livery colour beside callsigns.

## 9. Icon

`Icon` (in `Chrome.tsx`) renders inline 1.6px-stroke SVGs sized via `size` (default 16);
inherits `currentColor`; `aria-hidden="true"` unless given a label. Icon-only buttons
supply `aria-label`.

## 10. Ownership & compliance

| Surface | File | Primitives / classes |
| :--- | :--- | :--- |
| Primitives | `src/view/ui/primitives.tsx` | `Button`, `ButtonGroup`, `Toolbar*`, `TabGroup`, `Slider`, `Toggle`, `Tooltip`, `Dialog`, `Grid`, `GridColumn`, `AirlineLogo` |
| Canonical CSS | `src/view/styles/design-system.css` | `.mac-tab-*`, `.k-*`, `.v3-modal-*`, `.v3-toggle`, `.v3-show-more`, `.v3-native-*`, `.v3-airline-logo-fallback` |
| Tests | `tests/ui/ui-compliance.test.tsx`, `tests/ui/design-system.test.tsx` | No `!important`, no uppercase transforms, no left-accent stripes, canonical imports |

Adding a variant: extend `design-system.css` or a documented semantic class, update the
owning shard, and run `npm run css -- --dupes` + `npx vitest run tests/ui`.
