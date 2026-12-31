# Fly From ADLER — Component Design System

Single source of truth for every visual element, component, state, colour, interaction,
and microinteraction across the Launch screen, in-game workstation, dialogs/overlays,
field canvas, and standalone info pages.

The full catalog is split into repo-map-style shards under
[`docs/design-system/`](./design-system/):

| Shard | Covers |
| :--- | :--- |
| [foundations.md](./design-system/foundations.md) | Design language, colour/typography/geometry tokens, elevation & z-index, layers, breakpoints, focus/cursor/scrollbars, reduced motion, contrast theme |
| [primitives.md](./design-system/primitives.md) | `TabGroup`, `Segment`, `Button`/`ButtonGroup` + all `.v3-*` button variants, `Toolbar*`, `Toggle`, `Slider`, `Grid`/`GridColumn`, `Dialog`, `Tooltip`, `AirlineLogo`, `Icon` |
| [cards.md](./design-system/cards.md) | Standardised `<WorkstationCard>` 5-slot anatomy, `<CardGrid>` equal-height contract, densities, control height ladder, motion tokens & microinteractions |
| [inputs.md](./design-system/inputs.md) | `AlderSelect` (portal, positioning, keyboard), native selects, text/number/search/CLI inputs, toggles, sliders, filters, find palette, validation states |
| [shell-toolbar.md](./design-system/shell-toolbar.md) | Master workstation grid, pane resizers/splitters, toolbar elements (brand, role/view/speed, weather chip, clock, status), hamburger accordion popover, camera bar, left rail + tooltips, mobile shell & tabs |
| [launch.md](./design-system/launch.md) | Launch shell, brand/nav, hero caption, resume/replay cards, conditions brief, sandbox weather grid, launch controls, More popover, footer, responsive |
| [flight-control.md](./design-system/flight-control.md) | Flight Control deck: hero header/badges, 5-stage lifecycle, telemetry grid, commands & clearances, runway bar, hero vectors, glideslope/approach widgets, vector grid, log/CLI/POH, footer, workspace tabs, floating composer |
| [dock-panels.md](./design-system/dock-panels.md) | Bottom dock host & tabs, Timetable toolbar/grid/inline Gantt/detail, Radar console, Radio toolbar/ATIS/transcript/footer |
| [strips-arrivals.md](./design-system/strips-arrivals.md) | Strip rail header/filters/feed/footer, row anatomy and every row state, group paging, Arrival Queue, Workspace Strips (picker, stack, runway/ATIS/approach/notes/CLI) |
| [dialogs-overlays.md](./design-system/dialogs-overlays.md) | Modal slot & lifecycle, Settings, History, Weather, Airport Profile, End/Stopped/Interrupted dialogs, Debrief, Budget/Airport Mods, all in-field banners/chips/toasts, skip links |
| [data-viz.md](./design-system/data-viz.md) | Airport Profile overview/schematic/facts/tables/disclosures, traffic share bars, 16-gon wind rose, weather/band/drift/METAR, shift KPIs, Debrief charts & replay, Gantt timeline, FC mini-visuals, legend vocabulary |
| [field-canvas.md](./design-system/field-canvas.md) | Field container & camera, day/night solar phases and lighting, surface layers, aircraft livery/states, ground-vehicle badge palette, radar scope, overlays, interaction, fidelity constraints |
| [info-pages.md](./design-system/info-pages.md) | Shared `.info-doc-*` info-page frame, How to Play, Privacy TOC/sections/glance, Features galleries, Architecture page, responsive & accessibility |
| [accessibility-motion.md](./design-system/accessibility-motion.md) | Keyboard & focus, ARIA contracts, touch/targets, layout stability, contrast pairs, complete motion ledger, reduced motion, CSS hygiene rules, verification checklist |

## Sources

- **Canonical CSS:** `src/view/styles/design-system.css` (imported once from `src/main.tsx`
  after `alder-v3.css`). Tokens + shell/feature CSS: `alder-v3.css`, `workstation.css`,
  `airport-profile.css`, `info-pages.css`, `aerolight-menus.css`, `gx-launch.css`,
  `play.css`, `platform.css`, `base.css`.
- **Tokens:** `:root` in `src/view/styles/alder-v3.css`; mirrored in `src/view/ui/tokens.ts`.
- **React primitives:** `src/view/ui/primitives.tsx` + `AlderSelect.tsx`.
- **World rendering:** `src/view/canvas/` (strictly read-only over `SimState`).
- **Compliance gates:** `tests/ui/ui-compliance.test.tsx`,
  `tests/ui/design-system.test.tsx`, `tests/ui/info-pages.test.tsx`, and
  `npm run css -- --dupes|--important`.

## Core rules (summary — full detail in shards)

1. **One canonical component per job.** Never fork tabs, segments, selects, dialogs,
   toggles, sliders, buttons, popovers, or chips per surface.
2. **Unscoped primitives.** Shared rules never depend on `.play.alder-v3`; dialogs and
   info pages sit outside the game shell.
3. **No `!important`, no `text-transform: uppercase`, no left-border accent stripes,
   no duplicate selectors.**
4. **Stable geometry.** Fixed-size menus, popovers, dropdowns, and tabbed panel stacks;
   lists scroll internally; whitespace is preserved.
5. **Keyboard + focus first.** Native controls or labelled listboxes; visible focus
   `2px solid var(--focus-ring)` at 2px offset; Escape closes overlays and restores focus.
6. **Semantic colour only.** Vermilion = action/danger/selected target; emerald =
   verified/go/clearance; amber = warning/paused/needs; arrival blue = inbound identity.
   Paper surfaces (`#F4F3EF`/`#FAF9F6`), ink type `#141413`, 1px hairlines `#D6D4CC`.
7. **Zero webfonts, zero remote images.** System stacks; bundled airline SVGs with IATA
   fallback.
8. **Motion is short and purposeful.** 100–150ms hover/selection transitions; no looping
   ornament; `prefers-reduced-motion` clamps all animation.

## Component ownership map

| Surface | Component file | Canonical classes / primitives | Shard |
| :--- | :--- | :--- | :--- |
| Primitives | `src/view/ui/primitives.tsx` | `Button`, `ButtonGroup`, `Toolbar*`, `TabGroup`, `WorkstationCard`, `CardGrid`, `Slider`, `Toggle`, `Tooltip`, `Dialog`, `Grid`, `GridColumn`, `AirlineLogo` | primitives, cards |
| Dropdown | `src/view/ui/AlderSelect.tsx` | `.v3-select-*`, `.v3-popover.v3-select-menu.portaled` | inputs |
| Toolbar / menus | `src/view/ui/AlderToolbar.tsx` | `.k-toolbar`, `.v3-toolbar-*`, `.mac-tab-track`, `.v3-popover.v3-toolbar-menu` | shell-toolbar |
| Left rail / queue | `AlderLeftRail.tsx`, `AlderLeftPane.tsx`, `ArrivalQueuePanel.tsx` | `.v3-rail-*`, `.v3-tooltip`, `.v3-left-*`, `.v3-aq-*` | shell-toolbar, strips-arrivals |
| Flight Control | `AlderActionConsole.tsx`, `FlightControlWidgets.tsx` | `TabGroup`, `.v3-fc-*`, `.v3-deck-*`, `.v3-ws-*` | flight-control |
| Bottom dock | `Game.tsx`, `AlderTimetableGrid.tsx`, `AlderRadarConsole.tsx`, `AlderRadioConsole.tsx` | `.v3-dock-*`, `.v3-tt-*`, `.v3-radar-*`, `.v3-radio-*`, `TabGroup` | dock-panels |
| Strips / workspace | `AlderStripRail.tsx`, `WorkspaceStrips.tsx` | `.v3-strip-*`, `.ws-custom-*`, `.ws-picker-*` | strips-arrivals |
| Dialogs / Settings / Launch | `Chrome.tsx` | `Dialog`, `TabGroup`, `Segment`, `.v3-settings-*`, `.ws-launch-*`, `.ws-dock-*`, `.ws-more-*` | dialogs-overlays, launch |
| Airport Profile | `AirportProfileDialog.tsx`, `AirportCharts.tsx`, `AirportSchematicMap.tsx` | `Dialog`, `TabGroup`, `.v3-ap-*` | data-viz |
| Debrief | `Debrief.tsx` | `.report`, `.summary`, `.graphs`, `.bars`, `.events`, `.replay`, `.cta-row` | dialogs-overlays, data-viz |
| Field / radar | `src/view/canvas/*` | `.v3-field`, `.scope`, canvas palettes | field-canvas |
| Info pages | `src/pages/shared/InfoDocLayout.tsx`, `src/pages/*` | `.info-doc-*`, `.pp-*`, `.htp-*`, `.feat-*` | info-pages |
| Canonical CSS | `src/view/styles/design-system.css` | `.mac-tab-track`, `.mac-tab-btn`, `.mac-tab-panels`, `.mac-tab-panel`, `.k-*`, `.v3-modal-*` | primitives, foundations |
| Style audit | `scripts/quality/css-find.mjs` | `npm run css -- --dupes\|--important\|--tokens` | accessibility-motion |

## Change checklist

1. Reuse an existing primitive/class; add a documented modifier instead of a
   surface-specific clone.
2. Update the owning `docs/design-system/*.md` shard with any new state, colour, or
   microinteraction.
3. Verify fixed dimensions for popovers/dropdowns/tabbed panels.
4. Run `npx vitest run tests/ui`, `npm run css -- --dupes`, `npm run typecheck`, and the
   full `npm run gate` (plus `npm run build && npm run verify:build` for assets/config and
   `npm run diagrams -- --check` for diagram changes).
