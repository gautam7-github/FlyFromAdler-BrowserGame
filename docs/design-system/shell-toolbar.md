# Design System — Shell, Toolbar, Menus & Rail

In-game workstation chrome: master grid, splitters, top toolbar, clock, hamburger
popover, rail, tooltips, mobile tabs and responsive behavior.

**Sources:** `src/view/components/Game.tsx`, `src/view/ui/AlderToolbar.tsx`,
`src/view/ui/AlderLeftRail.tsx`, `src/view/styles/alder-v3.css` L152–L600, L847–L1210.

## 1. Master workstation grid

`.play.alder-v3` — fixed inset 0, CSS grid:

```
rows:    48px | minmax(200px, 1fr) | var(--v3-dock-h, 232px)
columns: var(--v3-rail-w, 48px) | var(--v3-left-w, 280px) | minmax(240px, 1fr) | var(--v3-strip-w, 360px)
areas:
  toolbar  toolbar  toolbar  toolbar
  rail     leftdesk field    rightdesk
  rail     radar    dock     rightdesk
```

- Padding honours `env(safe-area-inset-*)`.
- Background `--v3-chrome`; text `--v3-ink`; base font `--v3-font-sans` 14px/1.35.
- Shell state modifiers: `.rail-hidden` (`--v3-rail-w: 0px`, rail `display:none`),
  `.left-hidden` (`--v3-left-w: 0px`), `.right-hidden` (`--v3-strip-w: 0px`),
  `.dock-hidden` (`--v3-dock-h: 0px`, field spans rows 2–4), `.radar-hidden`
  (left desk spans rows 2–4), `.control-hidden` (strips flex 1), `.strips-folded`
  (strips display none), `.left-menu-hidden` (radar occupies column 2 rows 2–4).
- Dock re-column rules: left-hidden → dock col 2/4; right-hidden → col 3/5; both → 2/5.
- Desks: `.v3-left-desk` (panel bg, hairline right, z30), `.v3-right-desk` (panel bg,
  hairline left, z30), `.v3-dock-host` (surface bg, hairline top, z30),
  `.v3-radar-pane` (panel bg, hairline top/right, z30).

### Splitters & resizers

| Selector | Hit area | Visual | States |
| :--- | :--- | :--- | :--- |
| `.v3-resize-v` | 6px wide fixed strip (`margin-left -3px`), col-resize cursor | 2px transparent `::after` at left 2px | `:focus-visible::after` vermilion; `:active` accent bar |
| `.v3-resize-h` | 6px tall from rail edge, row-resize cursor | 2px transparent `::after` at top 2px, `transition background-color 120ms ease-out` | Focus ring suppressed on button, `::after` turns vermilion |
| `.v3-deck-splitter` | 6px inside deck slot, row-resize, touch-action none | 2px accent line transparent by default | `:active::after` → `--v3-accent` |

Resizers are pointer-drag (pointer capture) with keyboard arrow nudges where focusable;
the 6px target never overlays labels. Hidden ≤899px. JS sets `--v3-left-w`,
`--v3-strip-w`, `--v3-dock-h` custom properties on the shell.

## 2. Toolbar (`AlderToolbar`)

Host `.v3-toolbar-host` (grid-area toolbar, z40, canvas bg, hairline bottom).
Inner `.k-toolbar.v3-toolbar`: width 100%, `height 47px`, `padding 0 12px`, `gap 6px`,
no border, nowrap, `overflow visible` so popovers escape.

Groups: `.v3-toolbar-group` (inline-flex, gap 4px, min-width 0) and
`.v3-toolbar-grow` (`flex 1 1 auto`, min 4px).

### Elements

| Element | Selector | Geometry / colour | Behaviour |
| :--- | :--- | :--- | :--- |
| Rail toggle | `.v3-toolbar-icon-btn.v3-hide-narrow` | 32×32, transparent, radius 4, icon 16px | `aria-pressed={railOpen}`; pressed = select bg + accent border + accent icon; hides ≤899px |
| Brand | `.v3-brand` | inline-flex gap 8px, padding `4px 8px 4px 2px`, transparent, radius 4; logo 24px; wordmark 14px/700 tracking .04em | Hover select bg; click opens return-to-menu confirm (or launches signal) |
| Field label | `.v3-toolbar-field` / `.v3-toolbar-field-lbl` | gap 8px; label 11px/600 ink-tertiary | Wraps role/speed selects; label hidden 900–1080px and narrow |
| Role select | `AlderSelect` (sm) | 24px trigger | Roles: Combined / Tower / Ground; changes desk scope |
| Display view | `.mac-tab-track` (`Segment`) | 28px track, 24px pills, `aria-label="Display view"` | Field / Radar / split; active pill white; `.mac-tab-btn.v3-transport-btn` gap 4px padding 8px for Play/Pause |
| Transport | `.mac-tab-btn.v3-transport-btn` inside track | 24px pill with icon + word | Play/Pause; spacebar shortcut handled globally |
| Speed | `AlderSelect` | 28px trigger | Simulation speed ×1/×2/×4/etc.; disabled while paused if applicable |
| Weather chip | `.v3-chip.v3-weather-chip` | 28px, 11.5px, hairline border, tabular | Shows surface wind/vis summary (e.g. `270/08kt 10km`); click opens Weather popover; `.warn`/`.danger` when below minima; `aria-expanded` |
| Clock | `.v3-menu-clock` (`button.v3-clock-btn`) | 28px, padding `0 7px`, transparent, radius 5, `gap 6px` | Displays Zulu `HH:MMZ` 13px/600 tabular + local/speed sub 11px/500 secondary; click pauses/resumes |
| Clock dot | `.v3-clock-dot` | 6px circle emerald running | Amber + sub text bold amber when `.paused`; 7px `v3-deck-live-dot` mirrors in deck |
| Status chip | `.v3-chip` | 30px (`paused` 700 weight) | `.ok` emerald, `.warn` amber, `.danger` vermilion, `.paused` amber bold |
| Menu actions | `.v3-toolbar-icon-btn` | 32×32 | Save, quit, help etc.; icon-only always has `aria-label` |
| More / hamburger | `.v3-menu-wrap > .v3-toolbar-icon-btn[aria-haspopup]` | 32×32 | Opens `.v3-popover.v3-toolbar-menu`; `aria-expanded` toggles |

Toolbar field label, font sizes, and `.v3-wx-mono` collapse in the 900–1080px media band
(gap 6px, padding 0 8px); ≤899px gap 4px, padding `0 6px 0 10px`, brand 13px/16px logo,
`.v3-toolbar-grow` remains.

## 3. Toolbar hamburger popover

`.v3-popover.v3-toolbar-menu`: absolute below trigger (`top calc(100% + 4px); right:0`),
**fixed geometry** `width min(280px, 100vw - 24px)`, `height min(420px, 100dvh - 64px)`,
`overflow-y auto`, `overflow-x hidden`, panel bg, strong hairline border, 4px radius,
padding 4, shadow `0 6px 20px rgba(20,20,19,.16)`, z200. Opening submenus never changes
width or height; spare space stays whitespace.

### Accordion submenus

- Top **Quick ops** block (`.v3-menu-quick`, always visible above accordions): live active runway summary, remaining clock (timed shifts), **Runways & lighting** (opens `Settings` directly on `Runways`), **Weather & ATIS**, **Save shift** (`⌘S`), and **Mute/Unmute audio**.
- Header: `button.v3-menu-submenu[aria-expanded][aria-controls]`, full-width, justify
  space-between, gap 8px, `margin-top 2px`, `padding 7px 10px`, 11px/600 ink-tertiary.
- Lower sections (single-open accordion): **Airside requests** (when pending, opens first), **Inspect & workspace** (Find `⌘K`, Runway status, Airport profile, Map symbols, Reset layout, Fullscreen), **Camera views**, **Settings & docs** (All settings + external docs links), **Exit** (`End shift`).
- Expanded header: select bg, ink text.
- `.v3-menu-triangle`: 6×8px, `clip-path polygon(0 0, 100% 50%, 0 100%)`, currentColor,
  `transition transform 150ms ease`; expanded rotates 90°.
- `.v3-menu-section[hidden] { display: none }`; single-open accordion. Urgent airside
  section opens first when present, otherwise Session.
- Rows: links `.v3-popover a` and buttons — full width, `padding 7px 10px`, gap 10px,
  radius 4, transparent, 13px, ink, left aligned; hover select bg + vermilion; `svg`
  flex-shrink 0; `button[aria-pressed="true"]` select bg + vermilion; `button.danger`
  vermilion; disabled `.45`; `kbd` right-aligned mono 11px ink-tertiary, canvas bg,
  hairline border, radius 3, `padding 1px 5px`.
- Placement variant `.v3-popover.left` opens to the right side (`left calc(100% + 6px); top 0`).
- Outside pointer-down and Escape close (window listeners in `AlderToolbar`/`Chrome`).

## 4. Weather / speed / role popovers

Same `.v3-popover` shell (`min-width 220px`, padding 4, strong border, z200, 4px radius,
shadow). Width stays content-stable; speed menu rows show check on active; role menu
lists controller desks; weather popover `.v3-toolbar-menu`-style controlled height shows
wind, visibility, ceiling, runway mode, surface, and a button opening the full Weather
dialog. `aria-expanded` on trigger; selected item `aria-pressed=true`.

## 5. Camera bar (in-field overlay)

`.v3-camera-bar`: absolute right 10px, bottom 10px, panel bg, strong border, 4px radius,
2px padding, z20, inline-flex gap 2px. Buttons 30×30 min, `padding 0 7px`, transparent,
radius 4, 12px/600 gap 4px: hover select bg + vermilion; disabled opacity .4.
Includes zoom controls, fit, threshold/4NM camera presets, overlays popover
(`.v3-popover.above` opens upward: `bottom calc(100% + 6px); right 0`), and legend.

## 6. Left rail (`AlderLeftRail`)

`.v3-rail`: grid-area rail, column flex, align center, `gap 4px`, `padding 6px 4px`,
canvas bg, hairline right, z50, `overflow visible` (tooltips).

- `.v3-rail-group`: column flex, `gap 2px`, width 100%.
- `.v3-rail-lbl`: 9px/600 ink-tertiary centred label, 1.2 line-height, `margin-bottom 1px`,
  `user-select none` (short rail captions).
- `.v3-rail-btn`: width 100%, `height 34px`, `padding 0 11px`, `gap 10px`, transparent,
  radius 4, ink-secondary, 11.5px/600, left aligned, border transparent.
  - Hover: select bg, vermilion text/icon.
  - Active/`.active` (`aria-pressed=true`): select bg, **vermilion border + text**.
  - Focus-visible: global ring; also triggers tooltip display.
  - Disabled: opacity .45.
- `.v3-rail-sep`: 24×1px hairline, margin 4px 0.
- `.v3-rail-spacer`: flex 1.
- Collapsed desktop: `.v3-toolbar-icon-btn` rail toggle sets `.rail-hidden`.

### Rail tooltips

`.v3-tooltip` inside each rail button: absolute left `calc(100% + 10px)`, top 50%,
`translateY(-50%)`, width 196px, `padding 8px 10px`, strong border, panel bg, radius 4,
shadow `0 6px 18px rgba(20,20,19,.16)`, z220, left aligned, pointer-events none.
Hidden by default; shown on `.v3-rail-btn:focus-visible .v3-tooltip` / hover with
`animation: v3-tooltip-in 120ms ease-out` (`opacity 0→1`, `translateX -4→0`).
Title `b`: 12px/700 ink, `margin-bottom 3px`, line-height 1.2; body `span`: 11px/500
secondary, line-height 1.4.

## 7. Right strip rail header

`.v3-strips`: panel bg, column flex, min-height 140px, flex `1 1 46%`.
Header `.v3-strips-head`: flex, gap 4px, `padding 6px 10px`, `min-height 40px`, canvas bg,
hairline bottom; title `h2` 14px/700. Contains collapse button, filter select
`.v3-strip-filter` (max-width 118px), count `.v3-count` 12px/600 tabular, add button.
Filters row `.v3-strips-filters`: `padding 6px 8px`, gap 5px. Feed slot
`.v3-strips-feed-slot` min-height 28px; footer slot `.v3-strip-foot-slot` min-height 36px.
Full strip body documented in `strips-arrivals.md`.

## 8. Mobile shell (≤899px)

- Grid becomes single column, rows `48px | 1fr | 48px`, areas `toolbar / field / tabs`.
- `.v3-rail`, `.v3-resize-h`, `.v3-dock-bar`, `.v3-hide-narrow` hidden;
  `.v3-show-narrow` inline-flex.
- `.v3-mobile-tabs`: visible, grid-area tabs, canvas bg, hairline top, space-around, gap 2px,
  padding `4px 6px calc(4px + safe-area-bottom)`, z50. Buttons: flex 1, `min-height 44px`
  (touch target), transparent, radius 7px (track radius), ink-secondary, 11.5px/500,
  column with icon + label, `transition background/color/box-shadow 120ms ease`.
  Selected (`aria-selected="true"`): ink text, **white pill** bg `--mac-pill` +
  `--mac-pill-shadow`. Tabs: Field, Panels, Strips, Timetable, Radio, Radar.
- `data-tab` on `.play.alder-v3` drives which region occupies `field`:
  - `field`: dock hidden, field canvas fills.
  - `panels`: left desk fills, border-right 0; left menu flex 1; radar hidden.
  - `strips`: right desk fills, border-left 0; dock hidden.
  - `timetable`: dock fills (hidden otherwise); radio pane slot.
  - `radio`: dock fills `field`, border-top 0, right desk hidden.
  - `radar`: radar pane fills, borders removed, dock hidden.
- Floating action console `.v3-action-console` spans `left/right 6px`, bottom 50px above tabs.
- Top notices `width calc(100% - 16px)`, wrap, centred; timetable toolbar wraps.

## 9. Accessibility

- Toolbar is `<header role="banner">` with `<Toolbar aria-label="Controller toolbar">`.
- Every icon-only control has `aria-label`; pressed states use `aria-pressed`; popover
  triggers use `aria-haspopup` + `aria-expanded` + `aria-controls`.
- Focus order follows DOM: skip links → toolbar → rail → left pane → field → right rail →
  dock. Skip links jump to field/dock/strips.
- Escape closes open popovers; outside click closes; focus returns to trigger.
- Tooltips are supplementary only; controls remain labelled without them.
- Reduced motion removes tooltip slide and all transitions.
