# Design System — Foundations

Shared visual language, tokens, typography, geometry, layering, themes, and global
interaction primitives. Every component shard inherits these rules.

- **Canonical CSS:** `src/view/styles/design-system.css` (unscoped tab/panel primitives),
  `src/view/styles/alder-v3.css` (`:root` tokens + workstation), `src/view/styles/workstation.css`
  (Launch + workspace strips), `src/view/styles/airport-profile.css`, `src/view/styles/info-pages.css`,
  `src/view/styles/play.css`, `src/view/styles/platform.css`, `src/view/styles/base.css`.
- **TypeScript mirror:** `src/view/ui/tokens.ts` (`V3_COLORS`, `CTRL_HEIGHTS`, `SPACING_RHYTHM`,
  `DOCK_HEIGHTS`, `LEFT_WIDTH_*`, `STRIP_WIDTH_*`).
- **Import order:** `src/main.tsx` imports `base.css` → `alder-v3.css` → `workstation.css` →
  `airport-profile.css` → `info-pages.css` → `aerolight-menus.css` → `gx-launch.css` → `play.css` →
  `platform.css` → `design-system.css` (canonical primitives loaded last).

## 1. Design Language

**Swiss/Editorial Aviation workstation.** Archival paper surfaces, ink type, flat 1px
hairlines, tabular numerals, and vermilion reserved for action/alert semantics. Light
instruments on the ground side; dark airfield canvas and radar.

### Non-negotiable rules

1. **One canonical component per job.** Never fork tabs, segmented controls, selects,
   dialogs, toggles, sliders, buttons, popovers, or chips per surface.
2. **Unscoped primitives.** Dialogs, Launch and info pages render outside `.play.alder-v3`;
   shared rules live in `design-system.css` and `primitives.tsx` without shell ancestors.
3. **No `!important`, no `text-transform: uppercase`, no left-border accent stripes,
   no duplicate selectors.** Enforced by `tests/ui/ui-compliance.test.tsx`,
   `tests/ui/design-system.test.tsx`, and `npm run css -- --dupes`.
4. **Stable geometry.** Menus, popovers, dropdowns, and tabbed panels keep fixed
   width/height when contents switch. Scroll internally; unused space stays whitespace.
5. **Keyboard + focus first.** Native `button`, `input`, `select`, or labelled custom
   listbox. Focus ring `2px solid var(--focus-ring)` at `2px` offset (inset where clipped).
6. **Semantic colour only.** Vermilion = action/danger/active route/selected target;
   emerald = verified/go/clearance; amber = warning/paused/needs-attention; arrival blue =
   inbound identity. No decorative colour.
7. **Zero webfonts and zero remote images.** System font stacks only; airline tail art is
   bundled SVG with a furled-square IATA fallback.
8. **No glass, gradients on panels, panel drop shadows, or 3D chart effects.** The only
   shadows are popover/tooltip elevation (`--mac-pill-shadow`, popover shadow).

### Layer stack

`base.css` declares `@layer base, legacy, workstation, utilities`. Legacy dark `#root`
variables and global resets live in `base.css`; active surfaces are restyled by
`alder-v3.css` + `workstation.css` onto archival paper tokens. `aerolight-menus.css`
and `gx-launch.css` adapt native `<dialog>` legacy classes (`.primary`, `.secondary`,
`.record`, `.graphs`); `play.css` owns `.notice/.toast` and Debrief report classes.

## 2. Tokens (`:root` in `alder-v3.css`)

### Colour

| Group | Token | Value | Use |
| :--- | :--- | :--- | :--- |
| Surface | `--bg-canvas` | `#F4F3EF` | App chrome, toolbars, dialog heads, footers |
| Surface | `--bg-surface` | `#FAF9F6` | Panels, cards, modal body |
| Surface | `--bg-surface-sunken` | `#ECEAE4` | Wells, table headers, deck body |
| Surface | `--bg-surface-hover` | `#E6E3DC` | Hover/selection/active rows |
| Hairline | `--border-hairline` | `#D6D4CC` | Dividers, control borders, grid lines |
| Hairline | `--border-strong` | `#141413` | Emphasis borders, overlays, outlines |
| Ink | `--ink-primary` | `#141413` | Primary text, active bars |
| Ink | `--ink-secondary` | `#5C5B57` | Labels, secondary text |
| Ink | `--ink-tertiary` | `#8A8881` | Hints, disabled text, metadata |
| Accent | `--accent-vermilion` | `#F04E45` | Primary action, danger, focus selection |
| Accent | `--accent-vermilion-hover` | `#D93D34` | Primary hover/pressed |
| Accent | `--accent-vermilion-tint` | `#FDECEB` | Danger/caution fill |
| Accent | `--accent-emerald` | `#16794B` | Verified/primary go/clearance |
| Accent | `--accent-emerald-tint` | `#E8F5EE` | Verified/ok fill |
| Accent | `--accent-amber` | `#B45309` | Warning/paused/needs |
| Accent | `--accent-amber-tint` | `#FEF3C7` | Warning/paused fill |
| Accent | `--accent-arrival` | `#1D5B8A` | Arriving traffic identity |
| Accent | `--accent-arrival-tint` | `#EAF2F8` | Arriving traffic fill |
| Focus | `--focus-ring` | `#0654AE` | Keyboard focus outline |

`V3_COLORS` (`tokens.ts`) mirrors these for inline SVG/canvas helpers:
`chrome`, `panel`, `hairline`, `ink`, `inkSecondary`, `inkMuted`, `action`, `selection`,
`attention`/`attentionBg`, `restriction`/`restrictionBg`, `verified`/`verifiedBg`,
`arrival`/`arrivalBg`, `preview` (`#141413`), `routeActive` (`#141413`).

### Shell aliases (`--v3-*`, `--al-*`, `--mac-*`)

- `--v3-chrome/panel/hairline/hairline-strong/ink/ink-2/ink-dim/accent/accent-hover/select/warn/warn-bg/danger/danger-bg/ok/ok-bg/preview/route/radius-ctrl/radius-overlay/focus/font-sans/font-mono`
  map 1:1 onto the tokens above (`select` = `--bg-surface-hover`, `radius-ctrl` =
  `radius-overlay` = `--radius-sm`).
- `--al-*` binds legacy dialog/Legacy Launch names (`--al-primary` = vermilion,
  `--al-on-primary` = `#FFFFFF`, `--al-surface-lowest` = `--bg-surface`, etc.).
- `--mac-track`, `--mac-track-ring`, `--mac-pill`, `--mac-pill-shadow`, `--mac-divider`,
  `--mac-radius-track` (7px), `--mac-radius-pill` (5px) drive tab/segment tracks.

### Contrast mode

`.contrast` elements override bindings to high-contrast values: `--v3-chrome/panel`
`#FFFFFF`, `--v3-hairline` `#1C2229`, `--v3-hairline-strong` `#000000`, `--v3-ink`
`#000000`, `--v3-ink-2` `#1C2229`, `--v3-ink-dim` `#2E3640`, `--v3-accent` `#003E8A`,
`--v3-select` `#DCEAFF`, `--v3-warn` `#6B3F00`, `--v3-danger` `#8A1127`, `--v3-ok`
`#0E4D40`. `.contrast .v3-select-menu.portaled` re-declares them because the portal lives
outside the `.contrast` subtree. The console `contrast` theme additionally switches the
`--v3-*` palette through stylesheet overrides only (no runtime style mutation).

### Typography

- `--font-display` / `--font-sans`: `system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`
- `--font-mono`: `ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace`
- Numeric readouts, callsigns, times, counts use tabular numerals (`.v3-num` sets
  `font-variant-numeric: tabular-nums; font-family: var(--v3-font-mono)`).
- Sizes: 9–10px micro labels/mono badges, 11–12px dense instrumentation, 12–13px controls,
  13–14px body, 16–17px callouts, 34px info-page title. Labels are sentence/title case as
  authored; uppercase transforms are banned (authored uppercase copy in telemetry labels is
  plain text, not CSS transform).

### Spacing, sizing, radii

| Token | Value | Use |
| :--- | :--- | :--- |
| `--sp-1` … `--sp-8` | 4, 8, 12, 16, 20, 24, 32 | 4px base grid |
| `--sp-group` / `--sp-section` | 8 / 16 | Inline group vs section rhythm |
| `--ctrl-h-sm` / `md` / `lg` | 24 / 28 / 36 | Control heights |
| `--radius-none` / `xs` / `sm` / `full` | 0 / 2 / 4 / 9999 | Archival squareness |
| `--mac-radius-track` / `pill` | 7 / 5 | Segmented tracks and pills |

Layout constants (`tokens.ts`): left desk `280px` (`LEFT_WIDTH_STD`) / `304px` (`LEFT_WIDTH_WIDE`);
strip rail `360px` (`STRIP_WIDTH_STD`) / `376px` (`STRIP_WIDTH_WIDE`); dock heights
`DOCK_HEIGHTS = { hidden: 0, sm: 180, md: 236, lg: 320 }`; shell rows toolbar `48px`,
field `minmax(200px,1fr)`, dock `--v3-dock-h`; columns rail `48px`, left, field
`minmax(240px,1fr)`, right strips.

### Elevation & z-index

| Token | Value | Layer |
| :--- | :--- | :--- |
| `--z-map-scenery` … `--z-map-labels` | 10 / 20 / 30 / 40 / 50 / 60 | Canvas internals |
| — | 20–28 | In-field overlays, banners, composer |
| — | 30–50 | Desks, dock, rail, mobile tabs |
| `--z-dock-rails` | 100 | Dock rails |
| `--z-dropdowns` | 200 | Popovers (`.v3-popover` z200, `.v3-select-menu` z210) |
| — | 220 | Rail tooltip |
| `--z-urgent-banner` | 300 | Urgent banners |
| `--z-modal-dialog` | 400 | Modal backdrop/dialog |
| — | 450 | Portaled `AlderSelect` menu |

Single shadow recipe for floating layers: `0 6px 20px rgba(20,20,19,.16)` (popovers),
`0 6px 18px rgba(20,20,19,.16)` (tooltips).

### Breakpoints

| Query | Effect |
| :--- | :--- |
| `max-width: 1320px` | Timetable grid cells tighten (4×6px padding, 11.5px) |
| `max-width: 1120px` | Launch sandbox grid 4-col; launch strip wraps; strip spacer hidden |
| `max-width: 1023px` | Strip rail `296px`; dock body single column |
| `max-width: 920px` | Launch top padding 12px; further launch compaction |
| `max-width: 899px` | Mobile shell: single column, `.v3-mobile-tabs` visible, rail/resizers hidden, dock/left/right/radar swap by `data-tab` |
| `900–1080px` | Toolbar tightens; field labels hidden |
| `max-width: 640px` | Airport Profile + info pages stack, grids collapse |

Container queries inside the dock: deck reflows at `@container (min-width: 600px)` (two
columns) and `min-width: 780px` (three columns); at `min-width: 600px/780px` workspace
`v3-ws-split` becomes two columns.

### Global interaction primitives

- **Focus ring:** `:is(button, a, input, select, [tabindex]):focus-visible` →
  `outline: 2px solid var(--v3-focus); outline-offset: 2px`. Table rows use `-2px` inset.
- **Cursors:** custom SVG pointer (`4 3`) on interactive elements inside `.play.alder-v3`,
  crosshair (`12 12`) on field canvas, `grabbing` while dragging canvas, row-resize on
  deck splitter, col-resize on vertical splitters.
- **Scrollbars:** slim 6px, archival track, thumb `#C2C8D0` on the select menu (hover
  accent), `scrollbar-width: thin` on panels; `overflow` stays inside fixed frames.
- **Reduced motion:** `@media (prefers-reduced-motion: reduce)` sets all descendants'
  transition/animation durations to `0.01ms` inside `.play.alder-v3`, and disables smooth
  scrolling on privacy TOC; no functional motion depends on animation completion.
- **Selection:** text selection uses default ink/paper contrast; buttons set
  `user-select: none` where rapid clicking is expected.
- **Skip links:** `.v3-skip-links` fixed top-left z200; links parked at `left:-9999px`
  until focused, then become static vermilion pills with ink focus outline.
