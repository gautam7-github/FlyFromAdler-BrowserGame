# Design System — Accessibility, Motion & Quality Gates

Cross-cutting contracts for keyboard operation, focus, ARIA, contrast, reduced motion,
touch targets, CSS hygiene and automated verification. Applies to every shard.

## 1. Keyboard & focus

| Requirement | Rule |
| :--- | :--- |
| Focus visibility | Global `:is(button, a, input, select, [tabindex]):focus-visible` → `outline: 2px solid var(--v3-focus)` (`#0654AE`), `outline-offset: 2px`. Table rows use `-2px` inset; info-page summaries use `-2px` inset. |
| No outline removal | Never `outline: none` on focusable elements except where a wrapper draws the focus state: `.v3-deck-hv-card:focus-within` (strong border), `.v3-deck-vec-cell:focus-within` (inset 2px focus-ring bottom), `.v3-select-option:focus-visible` (select bg + vermilion text since roving highlight acts as focus), `.v3-deck-splitter`/resizer `::after` vermilion bar. |
| Tab order | DOM order: skip links → toolbar → rail → left queue/panels → field → right strips → bottom dock → mobile tabs. Floating overlays appear after their host region. |
| Skip links | `.v3-skip-links` (workstation) and `.info-doc-skip` (info pages) are first focusable; visible on focus only. |
| Roving/arrow keys | `AlderSelect` Arrow/Home/End/Enter/Space/Escape; resize splitters Arrow Left/Right (±16px) and double-click reset; timeline/menus rely on native button Tab unless documented otherwise. |
| Escape | Closes open popovers/dropdowns/dialogs; restores focus to opener. |
| Focus return | Dialog `onClose` returns focus to triggering control; readback chip click focuses offending flight via selection. |
| Shortcuts | Global shortcuts (Space pause, `/` find, `W` weather, `H` hamburger, `G` go-around, CLI `Tab` completion, Enter commit) are ignored while typing in inputs/selects or when a modal is open. Shortcuts are hinted in `kbd` marks but always have clickable equivalents. |

## 2. ARIA & semantics

- **Tabs:** `role="tablist"` (`aria-label`) → `role="tab"` buttons with `id`,
  `aria-selected`, `aria-controls`; panels `role="tabpanel"` with `aria-labelledby`,
  `hidden` when inactive.
- **Segments:** `role="group"` + `aria-label`, buttons with `aria-pressed`; never
  `role="tab"`.
- **Selects:** custom `AlderSelect` trigger uses `aria-haspopup="listbox"`,
  `aria-expanded`, `aria-controls`; listbox/options with `aria-selected`/`aria-disabled`;
  active option tracked for keyboard. Native selects use `<label>` association.
- **Disclosure buttons:** `aria-expanded` + `aria-controls` (group headers, submenu
  accordions, strip picker action, More button, custom strip toggles, Airport Profile
  disclosures, ATIS chip, timeline toggle `aria-pressed`).
- **Icon-only buttons:** `aria-label` required, plus `title` for pointer affordance
  where helpful. Decorative SVG `aria-hidden="true"`.
- **Status/alert:** live updates (toasts, readback, CLI errors, form status) use
  `role="status"` (polite) or `role="alert"` (assertive). Radio transcript is
  `role="log"`. Loading chart blocks `role="status"` with `aria-label`.
- **Stateful rows:** selected rows use classes + focus/selection outlines; clickable rows
  are native buttons or have `role`; `aria-current="page"` in info nav and
  `aria-current="location"` in Privacy TOC.
- **Labels:** every input has a `<label for>` or wrapping label; `aria-label` on
  search/icon controls; required/validation state via `aria-invalid`.
- **Hidden text:** `.v3-sr-only` and `.pp-sr-heading` provide visually hidden headings
  for metric-only sections.

## 3. Touch, targets & layout stability

| Rule | Implementation |
| :--- | :--- |
| Desktop control heights | 24px sm / 28px md / 36px lg (`CTRL_HEIGHTS`); dense 22px glyph buttons (`.v3-deck-head-btn`, `.v3-log-filter-btn`, `.v3-fc-cli-chip`) always have ≥20px hit boxes and live inside wider padded rows |
| Mobile targets | `.v3-mobile-tabs button` min-height 44px; info nav wraps; touch controls grow via container padding; launch buttons 32–36px; strip rows ≥44px |
| Hit areas | Splitters 6px wide/tall invisible hit strips over 2px visual lines; tooltips `pointer-events:none`; overlays limited to their cards so canvas drag works between them |
| No overlap | Resizers sit between panes, never over labels; popovers overlay content with elevation shadow |
| Stable geometry | `.mac-tab-panels` grid stack keeps tallest panel height; hidden panels `visibility:hidden` remain in flow; `.v3-toolbar-menu` fixed width/height; `AlderSelect` menu fixed max-height scroll; `.v3-strips-feed-slot`/`.v3-strip-foot-slot` reserve 28/36px; arrival rows fixed 48px; strip picker max-height 240px scrolls; Launch card scrolls ≤920px; dialogs fixed max-height scroll body |
| Touch scrolling | Tables/figure wraps use `overflow-x:auto` with momentum scrolling on iOS; menus use `overscroll-behavior: contain` |

## 4. Contrast & colour independence

| Pair | Ratio (approx.) | Use |
| :--- | :--- | :--- |
| `#141413` on `#F4F3EF` / `#FAF9F6` | >15:1 | Primary text |
| `#5C5B57` on paper | ~6.5:1 | Secondary text ≥11px |
| `#8A8881` on paper | ~3.1:1 | Non-essential hints/meta only, never sole labels |
| `#F04E45` on `#FDECEB` | ~3.3:1 | Large/bold badges + icon; paired with text |
| `#D93D34` / white on vermilion | ~3.6:1 | Primary buttons use 12–13px/600–700 with icon/label; hover darkens |
| `#16794B` on `#E8F5EE` | ~4.9:1 | OK/verified text |
| `#B45309` on `#FEF3C7` | ~5.2:1 | Warning text/paused |
| `#1D5B8A` on `#EAF2F8` | ~6.1:1 | Arrival identity |
| `#0654AE` focus ring | >5:1 on paper | Focus indicator |

- Contrast theme (`.contrast`) forces near-black text, white surfaces, and darker
  accent values (`--v3-accent #003E8A`, `--v3-danger #8A1127`, `--v3-ok #0E4D40`,
  `--v3-warn #6B3F00`) including portaled select menus.
- Colour is always paired with text, icon, border, or position (badges say EMERG/
  VERIFY/PRIORITY; phase text changes alongside colour; timeline uses line + dot shape).
- Dark canvas overlays use paper panels with strong ink borders for guaranteed
  legibility; scope text uses high-contrast light ink on `#07131f`.

## 5. Motion & microinteraction ledger

All durations are short (100–150ms) and easing is `ease`/`ease-out`; no bouncing,
springing, parallax, or looping decorative animation.

| Element | Motion | Duration / easing |
| :--- | :--- | :--- |
| Tab/segment button | `background`, `color`, `box-shadow` | 120ms ease |
| Tab divider | `opacity` | 100ms ease |
| Select chevron | `transform: rotate(180deg)` | 120ms ease |
| Menu triangle | `transform: rotate(90deg)` | 150ms ease |
| `.v3-popover` open/close | Instant mount (no scale/fade) | — |
| Rail tooltip | `v3-tooltip-in`: opacity 0→1, translateX −4→0 | 120ms ease-out |
| Splitters/resizers `::after` | `background-color` | 120ms ease-out |
| Vector cell focus | background-color | 120ms ease-out |
| FC override switch | track bg/border 140ms ease; thumb transform/bg 140ms ease | 140ms |
| Disclosures (Airport Profile) | cue rotate 90° | 120ms ease |
| Mobile tab pill | background/color/shadow | 120ms ease |
| Top banners/chips/composer | Instant mount; no slide-in | — |
| Line/area charts, canvas | Redraw per state/frame only; no decorative easing | — |
| Toast | Appears/disappears by mount; optional opacity transition clamped by reduced motion | ≤180ms |

### Reduced motion

- `@media (prefers-reduced-motion: reduce)` inside `alder-v3.css` sets
  `transition-duration: 0.01ms; animation-duration: 0.01ms` on all descendants'
  `::before`/`::after` and elements; effective animations stop.
- Privacy page smooth scroll is gated behind `prefers-reduced-motion: no-preference`.
- No simulation, focus, or state-change logic depends on `transitionend`/`animationend`;
  disabling motion never strands an overlay.

## 6. CSS hygiene & architecture rules

Enforced by `tests/ui/ui-compliance.test.tsx`, `tests/ui/design-system.test.tsx`,
`tests/ui/info-pages.test.tsx`, and `npm run css`:

1. **No `!important`** in `src/view/styles/*.css`.
2. **No `text-transform: uppercase`** anywhere in styles.
3. **No decorative left-border/inset accent stripes** (2–9px border-left or negative
   inset box-shadow accent bars) on cards/nav/rows.
4. **No duplicate selectors** across stylesheets (`npm run css -- --dupes`).
5. **Legacy tab/segment selectors removed** (`.v3-dock-tab`, `.v3-ap-tab-btn`,
   `.v3-settings-tab`, `.v3-ws-tab-ul`, `.segment`, `.v3-seg-*`) and no new surface
   clones of primitives.
6. **Canonical import order** in `src/main.tsx`; `design-system.css` imported once after
   `alder-v3.css`.
7. **Layer discipline:** base resets/legacy vars in `base.css` (`@layer base, legacy,
   workstation, utilities`); active shells in `alder-v3.css`/`workstation.css`; page CSS
   scoped by page prefix (`.pp-`, `.info-doc-`, `.feat-`, `.htp-`, `.v3-ap-*`,
   `.ws-*`).
8. **Read-only canvas, DOM-free model:** no React/DOM imports in `src/model/`; no
   mutating sim calls from `src/view/canvas/`.

## 7. Verification & contribution checklist

Before finishing any UI change:

1. Reuse an existing primitive/class; add a documented modifier instead of a new
   surface-specific clone.
2. Document new states/colours/motion in the owning `docs/design-system/*.md` shard and
   link from `docs/DESIGN_SYSTEM.md` if new.
3. Check fixed geometry for any popover/dropdown/tab panel; verify no layout jump when
   switching tabs or opening accordions.
4. Run:
   - `npx vitest run tests/ui` (design-system, ui-compliance, info-pages, workspaces)
   - `npm run css -- --dupes` and `npm run css -- --important`
   - `npm run typecheck`
   - `npm run gate` (guardrails + typecheck + validate:airports + map:check + tests)
   - `npm run build && npm run verify:build` for asset/bundle/config changes
   - `npm run diagrams -- --check` when diagram HTML/PNG/WebP changes
5. Invoke the realism guardrails review for simulation, physics, airport-data,
   canvas, or Airport CEO subsystem changes.
