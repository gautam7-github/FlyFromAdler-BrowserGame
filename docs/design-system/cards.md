# Design System — Standardised Cards & Motion

Canonical contract for every card surface, card grid, control-height ladder, and
GPU-composited microinteraction in Fly From ADLER. Load alongside
[foundations.md](./foundations.md) and [accessibility-motion.md](./accessibility-motion.md).

## 1. Card Anatomy (5 Locked Slots)

Every card in the Flight Control Panel, Left Desk, Score & flow, modals, and info
surfaces uses `<WorkstationCard>` (`.ws-card`) from `src/view/ui/primitives.tsx`.

```text
┌──────────────────────────────────────────────────────────┐
│ [icon] Card Title                       [headerRight]    │  header (min 20px, locked)
│ [Status pill]                                            │  status (optional, 22px)
│                                                          │
│ Body content (flex: 1 1 auto, gap = density gap)         │  body
│                                                          │
│ [icon] Single-line tabular metadata (ellipsis)           │  meta (optional, 18px)
├──────────────────────────────────────────────────────────┤
│ Footer / pinned actions (margin-top: auto)               │  footer (optional)
└──────────────────────────────────────────────────────────┘
```

Rules:
- Icon and title always group inside `.ws-card-title` flush left (`gap: 5px`). Never split icon left and title right with `justify-content: space-between`.
- Footer always anchors via `margin-top: auto` so sibling cards share one bottom baseline.
- No drop shadows on cards. State communicates via `1px` border + semantic tint + text/icon (`default`, `ok`, `warn`, `danger`).
- No decorative left-border stripes or `text-transform: uppercase`.

## 2. Density Variants

| Variant | `data-density` | Padding | Internal gap | Use |
| :--- | :--- | :--- | :--- | :--- |
| Compact | `"compact"` | `8px 10px` | `6px` | Control deck, Left Desk, side panels |
| Standard | `"standard"` | `12px 14px` | `8px` | Dialogs, Settings, Launch summary, standalone cards |

## 3. Equal-Height Card Grids (`<CardGrid>`)

- `<CardGrid columns={2}>` renders `display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: stretch; gap: 10px;`.
- Every `.ws-card` inside sets `height: 100%; display: flex; flex-direction: column; min-width: 0;`.
- Responsive collapse: `columns={2}` stacks to 1 column at `<= 560px`.
- Never mix bare unwrapped controls beside a `.ws-card` in the same row; wrap both slots in `.ws-card` for matched left/right geometry.

## 4. Control Height Ladder

| Tier | Token / Height | Controls |
| :--- | :--- | :--- |
| Micro | `--ctrl-h-micro` (`26px`) | Header icon buttons (`Locate`, `Collapse`), `Deselect Esc`, `L30°`/`R30°` |
| Standard | `--ctrl-h-md` (`28px`) | `.mac-tab-track`, phase badge, `AlderSelect`, exit segmented track |
| Primary CTA | `32px` (mobile `44px`) | Primary clearance action (`Clear to land`, `Pushback approved`) |
| Runway / Touch tile | `44px` | Physical runway buttons (`grid-auto-rows: 44px`), mobile tap targets |

## 5. Motion & Layout-Stability Contract

**Primary engine:** Native CSS (`linear()` spring easing, `@starting-style`, compositor
`transform`/`opacity`) + `@formkit/auto-animate` (`~2 KB` gzip) for dynamic lists.

| Token | Value | Use |
| :--- | :--- | :--- |
| `--ease-out` | `cubic-bezier(0.22, 1, 0.36, 1)` | Tab indicator, drawers, popovers, tab cross-fade |
| `--ease-spring` | `linear(0, 0.018, 0.072, 0.155, 0.264, 0.388, 0.517, 0.642, 0.755, 0.85, 0.923, 0.974, 1.004, 1.016, 1.015, 1.008, 1.001, 0.998, 1)` | Tactile micro-feedback (hover/press snap without bounce) |
| `--dur-fast` | `100ms` | Button press, border/color feedback |
| `--dur-med` | `160ms` | Sliding tab pill, tab panel cross-fade, popover entrance |
| `--dur-panel` | `200ms` | Timetable GPU slide-over drawer |

Microinteraction rules:
1. **Never animate CSS Grid track widths** (`grid-template-columns`) over live canvases. Left Desk stays fixed (`280px` / `300px`); wide Timetable opens as a GPU slide-over drawer (`transform: translate3d()` + `opacity`).
2. **Sliding segmented tab pill:** `.mac-tab-track` moves a single `.mac-tab-indicator` pill via `transform: translate3d(x, 0, 0)` and `width` (`160ms var(--ease-out)`).
3. **Panel & popover entry:** `@starting-style` animates `opacity: 0 → 1` and `translateY(±3px) → 0` without JS timers.
4. **Tactile press:** Interactive buttons apply `transform: scale(0.985)` on `:active:not(:disabled)` (`80ms ease-out`).
5. **Dynamic lists:** Strips, arrival queue, and urgent alerts use `useListMotion()` (`@formkit/auto-animate`, `140ms`) for smooth add/remove/reorder.
6. **Reduced motion:** `@media (prefers-reduced-motion: reduce)` clamps all transitions/animations and skips auto-animate hooks. No logic may depend on `transitionend` or `animationend`.
