# Design System — Dialogs, Overlays & Modals

Native `<dialog>` surfaces, floating banners/toasts, error recovery, Debrief, Budget and
Airport Mods. Shared `Dialog` primitive contract is in `primitives.md`; this shard
catalogues every concrete dialog and overlay with its states.

**Sources:** `src/main.tsx` (`ActiveModal` switch), `src/view/components/Chrome.tsx`
(Settings, Weather, History, Shift interrupted), `AirportProfileDialog.tsx`,
`Debrief.tsx`, `BudgetPanel.tsx`, `AirportMods.tsx`, `src/view/styles/aerolight-menus.css`,
`gx-launch.css`, `play.css`, `platform.css`.

## 1. Modal slot & lifecycle

- Single non-nesting `ActiveModal` union: `settings`, `history`, `weather`, `airport`,
  `end`, `debrief`, `error`, or entity inspect. Opening a modal closes floating
  composers first.
- `Dialog` renders native `<dialog>` with `showModal()`; backdrop
  `rgba(20,20,19,.42)`; Escape cancels; header × button `.v3-modal-close` (26×26,
  18px glyph, transparent → hover surface-hover + ink); clicking backdrop closes
  (except destructive confirms requiring explicit choice); close restores focus to the
  opener.
- Body scrolls inside `max-height 88–90dvh`; header stays pinned; tabbed bodies use
  `.mac-tab-panels` so switching tabs never changes height.
- Error boundary `Dialog` ("Shift interrupted") has no dismiss backdrop; actions:
  **Restore snapshot** (if `canRecover`), **New shift**. Native dialog body copy explains
  the step loop stopped; focus lands on the first recovery action.

## 2. Settings dialog (`SettingsPanel`)

Title "Settings", width `580px` on desktop (`calc(100vw - 16px)` on `<= 600px`). Root `.v3-settings` column gap `20px`. Tabs row `.v3-settings-tabs-row` uses canonical `TabGroup` (`Settings sections`):
**Runways** (only while a sim is running; mounts `AlderRunwayPanel`), **Display**, **Audio**, **Save**.
Panels in `.mac-tab-panels` (height stable). Supports `initialTab` so toolbar shortcuts and `WeatherPanel` open directly to `Runways`.

| Tab | Content | Controls |
| :--- | :--- | :--- |
| Runways | Live-sim only (`AlderRunwayPanel`) | Arrivals intake `Toggle`; swap configuration + segregated preset buttons; inline top-layer feedback (`role="status"`/`role="alert"`); dynamic per-runway cards (`.v3-rwy-card`: heading-neutral strip name, dual-coded status pill, `HW`/`XW`/`TORA`/`LDA`, direction & mode segments with pre-flight guard notes from `runwayGuards.ts`); `Airfield lights` (`All circuits` + 4 circuits, steps `1–5`) |
| Display | Visual preferences | `Theme` segment (`Auto`, `Day`, `Obsidian`, `Dusk`, `Night` — distinct from `Airfield lights`), projected track segment, `Toggle` rows (taxiway labels, landside traffic, high contrast, quick guide) |
| Audio | Sound | `Toggle` rows (radio/warning audio, voice synthesis) + helper copy (`.v3-settings-note`) |
| Save | Quick local save + encrypted file export/import | Primary **Save shift now** (`saveShiftSecure`); passphrase input `.v3-save-passphrase` with live `len/min` count; `.v3-save-actions` export/import buttons; inline feedback |

States: toggles on = vermilion check; inline `.v3-rwy-feedback.is-ok`/`.is-err` renders inside the native `<dialog>` top layer (never hidden behind backdrop); no passphrase is persisted.

## 3. Shift history dialog

Title "Shift history", default width. Body lists saved shifts (`.record` rows inside
`<dialog>`): each row is a full-width button with surface-low bg, hairline border, radius
4, ink text, left aligned; hover surface-container bg + vermilion text. Row shows shift
seed, airport, score/status and timestamp; selecting loads preview/history detail.
Legacy `.record` styling lives in `aerolight-menus.css` (L105–L112). Empty state copy
when no saved shifts exist. Destructive clear uses `.danger` / `.caution`.

## 4. Weather and runways dialog

Title "Weather and runways", default width. Body `.gx-weather` (legacy class names
bridged by `aerolight-menus.css` + `gx-launch.css`):

- Runway direction swap button with `title` "Clear the runway and land or divert traffic
  inside 6 NM before swapping direction." Disabled while runway occupied; hover accent.
- Runway cards `.rwy-card` (secondary text), active/closed badges.
- Weather controls: `.field` labels (12.5px/500 ink), native selects, `.slider` rows
  (label left, range accent vermilion, value tabular right), surface/visibility/ceiling
  controls, live preview summary.
- Footer actions: native dialog `.primary` (vermilion fill, white → hover darker) and
  `.secondary` (sunken bg, hairline, ink → hover surface-high + vermilion text), styled
  by `aerolight-menus.css` L127–L145.
- Sandbox-only: sliders live-update; non-sandbox surfaces show read-only explanatory
  copy and allowed runway operations.

## 5. Airport Profile dialog

Wide dialog (750px) `.v3-airport-dialog`, max-height 88dvh, internal scroll. Title
airport name; header close. Body `.v3-ap-root` column gap 18px. Tabs row `.v3-ap-tabs-row`
uses canonical `TabGroup` — **Overview**, **Runways**, **Procedures** (plus in-game
**Shift KPI** when sim active). Full visual spec in `data-viz.md`.

## 6. End shift & Simulation stopped dialogs

- **End shift?** — confirmation with `.secondary` cancel and `.primary` confirm; confirm
  builds debrief, cancels pending radio, ends shift; focus on cancel for safety.
- **Simulation stopped** — terminal error dialog "Simulation stopped": explanation and
  actions Back to Launch / Restart. No silent recovery; snapshot restore is only in the
  interruption dialog.

## 7. Debrief (`Debrief.tsx`)

Wide dialog titled "Shift debrief" (750px). Styled by `play.css` (`.report`, `.summary`,
`.graphs`, `.bars`, `.events`, `.replay`, `.cta-row`, `.gx-report`, `.gx-retry`,
`.gx-review`) with native dialog legacy bridges.

| Block | Selector | Content / states |
| :--- | :--- | :--- |
| Grade card | `.report.gx-report` | Big grade badge `b` (aria-label "Grade X") in vermilion tint/primary border; score `h2`; `.debrief-meta`; `.gx-retry` again/done buttons; `.gx-review` link to review biggest incident |
| Loading | `.graphs[role="status"][aria-label="Loading debrief charts"]` | Skeleton cards with `.bars` placeholders and headings "Movements by time", "Separation samples (NM)" |
| Summary | `.summary` | Key metrics grid; first metric `b` vermilion; pass/fail chips |
| Charts | `.graphs` | Card per chart, `.bars` flat columns (no gradients/3D) |
| Runway occupancy | `h3` + `.rot-values` | By wake category values |
| Incidents | `h3` "Incidents (N)" + `.events` | `button.event` rows, `aria-pressed` when focused/reviewing; empty state "No incidents" |
| Replay | `.replay` | SVG radar replay `viewBox 0 0 660 230`, `aria-label="Radar replay at HH:MM:SS"`, incident timeline scrubber `aria-label="Incident timeline"`; play/pause, speed, scrub |
| CTA row | `.cta-row` | Secondary actions (review, export) and primary "Next shift"/done; wraps ≤600px |

States: loading skeleton → loaded; incident selected (`aria-pressed=true`) highlights
marker and replay; replay playing/paused; export result status text. Buttons use native
`.primary` / `.secondary`.

## 8. Budget panel & Airport Mods (Launch)

- `.budget-panel` (`BudgetPanel.tsx`, `platform.css`): floating Launch/console panel
  showing cash/funds breakdown; paper surface, hairline border, tabular values; opens
  via toolbar/menu; closes on outside click/Escape.
- `.mod-drop` (`AirportMods.tsx`): airport fixture selector/editor inside Launch's More
  popover; `.dragging` state shows dashed strong border + surface-hover while a file or
  airport mod is dragged over; otherwise hairline border. Shows active airport name,
  fixture list, reset button (`title="Reset to 15 min practice Clear"`). Errors listed
  inline in vermilion.

## 9. In-field overlays

| Overlay | Selector | Geometry / colour | States & behaviour |
| :--- | :--- | :--- | :--- |
| Weather card | `.v3-field-card.v3-wx-card` | Absolute top 10px left 10px, width 240px, panel bg, strong border, radius 4, z22 | Header 30px canvas (`v3-wx-card header`) with title button + expand; body `.v3-wx-body` button 8×10px padding, 12px, rows `.v3-wx-row`, summary `.v3-wx-mono` 11.5px tabular; click opens Weather dialog; hover header button select bg + vermilion |
| Camera bar | `.v3-camera-bar` | See `shell-toolbar.md` §5 | Buttons hover select/accent, disabled .4; overlays popover `.above` |
| Top notice | `.v3-top-notice` | Absolute top 10px centre, panel bg, strong border, radius 4, `padding 6px 12px`, 13px/500, z26, max-width calc(100%−24px), gap 10px | Inline action button 4×10px inset border panel bg; `.urgent` vermilion tint/border/text 600; `.warn` amber tint/border/text. Inline `style.top` shifts to 52/96px when tutorial/readback banners are present |
| Tutorial banner | `.v3-top-notice.v3-tutorial-banner` | Width `min(560px, 100%−24px)`, padding 8×12, wrap, gap 6px, z27 | `.v3-tutorial-copy` column; head 12.5px with `.v3-tutorial-step` mono 11px/700 sunken pill and `.v3-tutorial-chip` emerald mono pill; message 12.5px secondary; actions `.v3-tutorial-actions` wrap gap 6px; primary `.v3-tutorial-primary` ink fill panel text; disabled .55; skip button `.ws-tutorial-btn` 30px 12.5px. Steps advance when the guided action is performed; banner hides after completion/skip |
| Readback error chip | `.v3-readback-chip` | Absolute top 54px centre, `padding 6px 12px`, **2px vermilion border**, vermilion tint bg/text, 12px/700, radius 4, z27, gap 8px | Click selects/centres offending aircraft to resolve readback; announced assertively |
| Unsaved/urgent banners | `.v3-top-notice.urgent/.warn` | As above | Alert conditions (airspace conflict, emergency, config change required); action button routes to fix |
| Toast / notice | `.notice`, `.toast` (`play.css`) | Fixed bottom-centre stack above dock; ink/panel inverse with hairline; `role="status"` | Auto-dismiss timer (paused on hover); error variant vermilion border |

## 10. Skip links & focus containment

`.v3-skip-links` fixed top-left z200, pointer-events none; anchors parked off-screen
until `:focus`, then static vermilion pills 8×12px radius 4 white 13px/600 with ink focus
ring. Links: skip to field canvas, command composer, strips rail, dock.

## 11. Dialog state matrix

| State | Visual | Behaviour |
| :--- | :--- | :--- |
| Closed | Not mounted / `display:none` | Focus returns to opener |
| Open | Backdrop dim, dialog scale 1 (no entrance animation) | Focus trapped by native modal; Tab cycles inside |
| Tab switch | White pill moves; panel height fixed by grid stack | Scroll position resets to top of new panel |
| Busy/async | Save export button disabled with status text | No spinner animation required; text status |
| Error | Inline vermilion text (`role="alert"`) | Dialog stays open; user can correct |
| Destructive confirm | Vermilion `.primary`/`.caution` action, cancel focused | Escape/backdrop cancel |
| Reduced motion | Transitions clamped to .01ms | No functional dependency |

## 12. Accessibility

- Every dialog has `aria-label` or visible `<h2>`; close button `aria-label="Close"`.
- Focus is visible on all dialog controls (`2px --focus-ring`, offset 2px).
- Tabbed dialogs wire `role="tab"`/`aria-controls`/`role="tabpanel"`/`aria-labelledby`.
- Toasts/banners use `role="status"` (polite) or `role="alert"` (assertive) only for
  changes that need announcement; urgent banners also carry text and action labels.
- Colour is never the sole error/state signal: badges include text (VERIFY, EMERG,
  Priority), errors include messages.
