# Design System — Info Pages (How to Play, Features, Privacy, Architecture)

Standalone documentation/legal pages served from `src/pages/<page>/` with shared
`src/pages/shared/InfoDocLayout.tsx`. CSS: `src/view/styles/info-pages.css` (shared
`.info-doc-*`, Privacy `.pp-*`, How-to `.htp-*`, Features `.feat-*`) and `.ws-launch-footer`
in the same stylesheet. These pages never import Rapier or the game canvas.

HTML entries: `home` (Launch app), `features`, `how-to-play`, `privacy`, `architecture`.
Clean URLs are rewritten by Vite dev middleware; build flattens page entries to `dist/`
roots and rewrites `"../../` asset paths to `"./"`.

## 1. Shared page frame (`.info-doc-*`)

| Part | Selector | Geometry / colour |
| :--- | :--- | :--- |
| Page | `.info-doc-page` | min-height 100vh, bg `#F4F3EF`, ink `#141413`, sans 14px/1.55, antialiased |
| Skip link | `.info-doc-skip` | Parked `left:-9999px; top:8px`; on focus `left:12px`, ink bg, panel text, `padding 6px 12px`, radius 4, z20 |
| Header | `.info-doc-header` | Sticky top 0, z10, canvas bg, hairline bottom |
| Header inner | `.info-doc-header-inner` | max-width 960px, centred, `padding 12px 24px`, wrap, space-between, gap 12px |
| Brand | `.info-doc-brand` | inline-flex gap 10px, ink, 14px/700; logo img 26px high |
| Nav | `.info-doc-nav` | Wrap, gap 16px; links 13px/500 secondary; hover ink underline; current page `aria-current="page"` → ink + underline offset 4px |
| Main | `.info-doc-main` | max-width 960px, centred, `padding 32px 24px 48px` |
| Title | `.info-doc-title` | 34px/700, tracking −.025em, line-height 1.15, margin-bottom 10px |
| Lead | `.info-doc-lead` | 16.5px/1.65, colour `#2B2B29`, **justified**, hyphens auto, text-wrap pretty |
| Sublead | `.info-doc-sublead` | 14px/1.6 secondary, justified |
| Section | `.info-doc-section` | `padding 20px 0`, hairline top; `h2` 17px/700 tracking −.01em, margin-bottom 10px; paragraphs `#2B2B29` inline links `#0654AE` underlined offset 2px |
| Subhead | `.info-doc-subhead` | 15px/700, margins 18/8px |
| Definition list | `.info-doc-kv` | Grid `190px 1fr`, gap 8×20px; `dt` 13px/600 secondary; `dd` 13.5px ink, overflow-wrap anywhere. ≤640px single column with 10px bottom gap per `dd` |
| Table | `.info-doc-table-wrap` / `.info-doc-table` | Wrap: overflow-x auto, hairline border, radius 6, surface bg; table 13px left; `td` 10×12px padding, hairline `#E6E3DC` bottom, top aligned; `th` `#EEECE6` bg, 12px/600 ink; last row borderless |
| Code | `.info-doc-code` | Mono 12px ink on `#EEECE6`, `padding 1px 5px`, radius 3, anywhere wrap |
| List | `.info-doc-list` | Left padding 18px, grid gap 6px, `#2B2B29` |
| Metrics | `.info-doc-metrics` / `.info-doc-metric` | 4 equal columns, gap 12px, margin-bottom 16px; card surface, hairline, radius 6, `padding 12px 14px`; `strong` mono 20px/700 tabular; `span` 12px secondary. Collapses at mobile |
| Flow | `.info-doc-flow` / `.info-doc-flow-card` | 4 columns gap 12px; card surface, hairline, radius 6, padding 12px; `strong` 13px/700, `p` 12.5px secondary, `.info-doc-flow-src` mono 11px secondary. 1 column ≤640px |
| Diagrams | `.info-doc-diagrams` | Grid 1 column; 2 columns ≥1100px; gap 16px |
| Figure | `.info-doc-figure` | Surface bg, hairline, radius 6, overflow hidden; img full width auto height; `figcaption` `padding 10px 14px`, hairline top `#E6E3DC`, 12.5px/1.55 secondary justified. `.info-doc-figure-spaced` margin-top 16px. All images live under `docs/artifacts/` and are referenced by `public/` copies |
| Disclosures | `.info-doc-disclosures` / `.info-doc-details` | Grid gap 10px; native `<details>` card surface hairline radius 6; `summary` flex space-between, `padding 13px 16px`, 14.5px/600 ink, no native marker, `::after` mono "+" 16px secondary → open content "−" ink; hover `#EEECE6`; focus-visible inset 2px `#0654AE`; body `padding 4px 16px 16px`, hairline top `#E6E3DC`, grid gap 12px |
| Swatch grid | `.info-doc-swatch-grid` | Auto-fill `minmax(195px,1fr)`, gap 8px |
| Airline chip | `.info-doc-airline-chip` | Flex gap 8px, `padding 7px 10px`, hairline, radius 4, canvas bg, 12.5px; `.info-doc-swatch` 14×14 radius 3 hairline border; meta strong 12.5px truncating, span mono 11px secondary |
| Numerals | `.info-doc-num` | Mono tabular nowrap |
| Actions | `.info-doc-actions` / `.info-doc-btn` | Wrap gap 10px; button 34px, `padding 0 14px`, ink border, radius 6, surface, ink 13px/600; hover `#E6E3DC`; `.danger` `#B91C1C` fill/border white text → hover `#991B1B`. Used for interactive demos (e.g. privacy local-storage controls) |
| Note | `.info-doc-note` | Margin-top 10px, `padding 10px 12px`, surface, hairline, radius 6, 13px `#2B2B29` |
| Status | `.info-doc-status` | 13px/600 emerald `#16794B` |
| Footer | `.info-doc-footer` | Hairline top, `#EEECE6` bg; inner max-width 960px, `padding 16px 24px`, wrap space-between, 12.5px secondary. Launch footer variant `.ws-launch-footer`: canvas bg, `padding 8px 16px`, right aligned, gap 8×16px, 12px; links secondary 500 → hover ink underline; focus ring radius 3 |

### Info page focus & motion

All links/buttons/summary use `:focus-visible` 2px `#0654AE` offset 2px (summary uses
−2px inset). Disclosure `+`/`−` swap is content change (no animation); no page entrance
motion.

## 2. How to Play (`.htp-*`)

Extends `.info-doc-*` with a step-by-step guide:

| Element | Selector | Visual |
| :--- | :--- | :--- |
| Step | `.htp-step` | Grid with 28px numbered marker column + content; marker circle/square uses ink/paper mono numerals |
| Tip | `.htp-tip` | Muted callout (secondary text, hairline left-free box / sunken note) |
| Diagrams | `.guide-diagrams` TSX (`guide-diagrams.tsx`) | Interactive diagram figure embeds matching `info-doc-figure` with captions; assets under `docs/artifacts/visuals` |
| Sections | `.pp-section` reuse | How-to uses shared Privacy section layout with `.pp-shell` for TOC |

States: disclosure details open/closed; anchor links use `scroll-margin-top` so sticky
header doesn't overlap headings; interactive demo buttons show status text on click.

## 3. Privacy Policy (`.pp-*`)

| Part | Selector | Geometry / colour |
| :--- | :--- | :--- |
| Container | `.pp-container` | Full width, `padding 0 32px` |
| Shell | `.pp-shell` | Grid `248px 1fr`, gap 40px, `padding 32px 32px 56px`, align start |
| Sidebar | `.pp-sidebar` | Sticky top 72px, `max-height calc(100vh - 96px)`, overflow-y auto, padding-right 12px |
| Sidebar title | `.pp-sidebar-title` | 12px/600 secondary, `margin 0 0 10px`, padding 0 10px |
| TOC list | `.pp-toc-list` / `.pp-toc-link` | Grid gap 2px; link block, `padding 6px 10px`, radius 5, 13px/500 secondary, line-height 1.35; hover ink + `#EEECE6` bg; active `[aria-current="location"]` ink + **`#E6E3DC` bg** (scroll-spy) |
| Sidebar meta | `.pp-sidebar-meta` | Margin-top 20px, padding-top 14px, hairline top, grid gap 8px; row flex space-between, 12px; `dt` secondary, `dd` ink 500 right |
| Sidebar action | `.pp-sidebar-action` | Full-width 32px, `padding 0 12px`, hairline, radius 6, surface, 12.5px/500; hover `#E6E3DC` + ink border |
| Content | `.pp-content` | Min-width 0, overflow-wrap break-word; links `#0654AE` underlined offset 2px |
| Hero | `.pp-hero` | Padding-bottom 24px, margin-bottom 24px, hairline bottom |
| Mobile TOC | `.pp-mobile-toc` | Hidden ≥900px; below 899px shown (sidebar hidden), card surface hairline radius 6, native `<details>` summary 13px/600 with +/− cue (mono), nav padding 6×10px, hairline top |
| Section | `.pp-section` | `padding 28px 0`, hairline top, `scroll-margin-top 76px`; `.pp-section-first` padding-top 0, no border; `h2` 21px/700 tracking −.015em, padding-bottom 8px, hairline bottom `#E6E3DC`, margin-bottom 14px; paragraphs 1.65 line-height justified; `.pp-sr-heading` visually hidden heading for metrics-only sections |
| Glance grid | `.pp-glance` | 4-col grid gap 1px on `#D6D4CC` bg, hairline border, radius 6, overflow hidden; each cell surface `padding 12px 14px`; `dt` 12px secondary, `dd` 13.5px/600 ink. ≤640px 2 columns |
| Summary note | `.pp-summary-note` | Margin-top 12px, 13.5px secondary |

Smooth scrolling on TOC anchor clicks is enabled only under
`@media (prefers-reduced-motion: no-preference)`. Scroll-spy sets `aria-current="location"`
on the active TOC link; skip link jumps to `.pp-content`.

## 4. Features page (`.feat-*`)

Extends `.info-doc-*` with feature galleries:

| Element | Selector | Visual |
| :--- | :--- | :--- |
| SVG grid | `.feat-svg-grid` | Responsive grid of diagram tiles with hairline cards, captions secondary |
| Aircraft art card | `.feat-ac-card` | Dark illustration panel `#1B242C` with light typography and tail art; rounded 6px; used in the fleet showcase grid |
| Filter row | `.feat-filter-row` | Flex wrap of filter chips/buttons (segmented styling) to narrow aircraft/livery lists |
| Livery grid | `.feat-livery-grid` / `.feat-livery-card` | Card grid showing airline tail art chips, livery swatches, names; hover hairline strong |
| Disclosures | `.info-doc-details` | Native details for architecture/feature detail |
| Status buttons | `.info-doc-btn` / `.info-doc-btn.danger` | Interactive storage-clearing demos with `.info-doc-status` feedback |

States: filter active pill/underline, filtered grid reflows without resizing cards; no
card entrance animations.

## 5. Architecture page

Uses `.pp-shell` + `.pp-section` layout: hidden `pp-sr-heading` on metrics section,
`.info-doc-metrics` (4 metric cards: nodes, edges, engines, tests), `.info-doc-flow`
(4 flow cards with source file paths), diagram figures (`info-doc-figure-spaced`), and
`.info-doc-details` disclosures for deep dives. Content links to `docs/REPO_MAP.md`
and source paths.

## 6. Responsive summary

| Width | Changes |
| :--- | :--- |
| ≥1100px | `.info-doc-diagrams` 2 columns |
| ≤899px | Privacy sidebar hidden; `.pp-mobile-toc` visible; content single column |
| ≤640px | Footer inner padding 16px; header/main padding 16px; kv single column; flow 1 col; metrics 1–2 cols; glance 2 cols; figures single col; actions wrap |

## 7. Accessibility

- Each page has skip link, sticky header nav with `aria-current="page"`, single `h1`
  (`.info-doc-title`), section `aria-labelledby`, and footer.
- Native `<details>/<summary>` give built-in keyboard toggle; `+`/`−` are generated
  content so screen readers announce expanded/collapsed state.
- Tables use real `<table>`/`<th>` with captions where needed; wrappers scroll
  horizontally without hiding content.
- All images have descriptive `alt` and figure captions; interactive demos announce
  results via `.info-doc-status` (`role="status"`).
- Contrast: ink `#141413` on `#F4F3EF`/`#FAF9F6` far exceeds AA; links `#0654AE` on paper
  pass AA; secondary `#5C5B57` on paper passes AA at 13px+; status emerald `#16794B`
  reserved for bold 13px confirmations.
