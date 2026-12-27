# Design System — Launch Screen

Pre-shift setup surface (`Launch` in `src/view/components/Chrome.tsx`; CSS
`src/view/styles/workstation.css` L302–L1019). Full-bleed archival paper over the live
airfield canvas, with a bottom-flush setup card.

## 1. Shell

| Part | Selector | Geometry / colour |
| :--- | :--- | :--- |
| Root | `.launch.ws-launch` | `height/width 100%`, column flex, overflow hidden, `--bg-canvas`, ink, sans |
| Background | `.ws-launch-bg` | Absolute inset 0 z0; renders the airfield field canvas backdrop |
| Top bar | `.ws-launch-top` | Relative z10, space-between, `padding 20px 24px 0`, pointer-events none |
| Corner chip | `.ws-launch-corner` | 44px high, panel bg, hairline border, radius 4, pointer-events auto |
| Brand | `.ws-launch-corner.ws-launch-brand` | `padding 0 14px 0 8px`, logo `.ws-brand-logo` 28px high, alt "Fly From ADLER"; click returns to home |
| Nav | `.ws-launch-corner.ws-launch-nav` | `gap 2px`, `padding 4px`, `aria-label="Utilities"` |
| Nav buttons | `.ws-launch-nav-btn` | 34px, `padding 0 12px`, transparent, radius 2, 13px/500 ink; hover `--bg-surface-sunken`; Airport, History, Settings |
| Main | `.ws-launch-main` | Relative z5, flex 1, column, `justify-content flex-end`, pointer-events none |
| Hero caption | `.ws-launch-hero` | Self-centred, `margin-bottom 12px`, `padding 4px 10px`, radius 2, `rgba(20,20,19,.55)`, surface text, 12px/500, tracking .04em; names airport |
| Card | `.ws-launch-card` | Pointer-events auto, width 100%, `--bg-surface`, hairline top, column flex; ≤920px `max-height 76dvh; overflow-y auto` |

## 2. Card rows

### Dock meta row (`.ws-dock-meta`)

Min-height 48px, `padding 6px 24px`, canvas bg, hairline bottom, space-between, gap 16px.
Left slot `.ws-dock-meta-left` holds the resume/replay card; when empty it collapses and
the conditions brief takes full width.

| Element | Selector | States |
| :--- | :--- | :--- |
| Saved shift card | `.ws-resume-card` (role status/alert) | Shows "Saved shift", seed (`.ws-resume-seed` mono 12px/500 secondary), Resume primary button, discard |
| Resume | `.ws-resume-btn` | 32px, `padding 0 14px`, vermilion fill, white 12.5px/600, radius 4; hover darker vermilion |
| Discard | `.ws-resume-discard` | 28×28 transparent, ink-secondary, radius 4; hover surface-hover + ink; icon × |
| Outdated / failed | `.ws-resume-card[role="status"\|"alert"]` | Copy explains outdated layout or integrity failure; only discard action offered |
| Replay | `.ws-replay-btn` | 32px, `padding 0 10px`, transparent, gap 10px, 12.5px/500; hover surface-hover; meta `.ws-replay-meta` tabular secondary |
| Conditions brief | `.ws-field-brief` | Inline-flex, gap 20px, margin-left auto, tabular; pairs `.ws-brief-pair` (label 12px/500 secondary + value 12.5px/600 ink) for wind with 24px wind rose, QNH, visibility, runway config; `[data-tip]` hover/focus tooltips |
| Reset conditions | `.ws-brief-reset` | 28px, `padding 0 8px`, transparent, 12px/500 secondary, gap 5px; hover surface-hover + ink |

### Sandbox weather row (`.ws-sandbox-row`)

Shown only in Sandbox mode. `padding 10px 24px 12px`, canvas bg, hairline bottom.
Grid `.sliders`: 6 slider columns + surface select `minmax(136px,168px)`, gap `0 24px`.
Each `.slider`: 2-col label/value row (`11.5px/500` secondary / `12px/600` tabular ink),
28px range underneath with `accent-color: var(--ink-primary)`, stacked 4px gap.
Surface field `.field.surface`: label 11.5px/500 secondary, 28px `AlderSelect` full width.
Responsive: 4 columns ≤1120px (gap 10/16), 2 columns ≤520px (surface spans 2).

### Launch strip (`.ws-launch-strip`)

`padding 12px 24px 16px`, surface bg, flex align-end, gap 18px. Controls `.ws-ctrl`:
column, gap 6px, flex-shrink 0, label 11.5px/500 secondary.

| Control | Widget | Values / states |
| :--- | :--- | :--- |
| Difficulty | `Segment` (`.mac-tab-track-fill`) | Practice / Standard / Ranked (or sandbox variants); 36px track, 32px buttons, 13px, icons hidden ≤520px; `aria-pressed` |
| Weather preset | `Segment` | Preset chips; same large track grammar |
| Seed | Text field + randomise icon (in More popover) | 8-char seed; monospace |
| Surface | `AlderSelect` | Dry / Wet / Snow etc. |
| More button | `.ws-more-btn` | 36px, `padding 0 12px`, canvas bg, radius 4, 13px/500, gap 6px, chevron `.ws-more-chevron` rotated 180° when open (`.open` 0°) |
| Start primary | `.ws-launch .start.primary` | 36px, `padding 0 18px`, vermilion fill/border, white 13px/600; hover `--accent-vermilion-hover`; disabled `.45` + not-allowed (e.g. invalid seed) |
| Start secondary | `.start.secondary` | Panel bg, **strong ink border**, ink text; hover sunken bg; disabled `.45` |
| Spacer | `.ws-strip-spacer` | Flex 1; hidden ≤1120px |
| Actions | `.ws-strip-actions` | Relative, gap 8px, margin-left auto when wrapped |

### More popover (`.ws-more-popover`)

Absolute above actions (`right 0; bottom calc(100% + 12px)`), width 304px, `padding 16px`,
panel bg, hairline border, radius 4, column gap 14px, z40. Opens on `aria-expanded=true`;
closes on Escape, outside pointer-down, or action. Contains:

- `.ws-pop-toggles`: toggle rows (`.toggle` 13px ink, checkbox accent ink), gap 8px.
- `.ws-pop-seed`: hairline top, padding-top 12px, label 12.5px/500 secondary pushing
  right; input 108×32 mono 12.5px/500; invalid → vermilion border + `.ws-pop-error`
  12px/500 vermilion; dice/tool button 32×32 canvas.
- `.ws-pop-foot`: hairline top, padding-top 10px, right aligned `.ws-pop-reset` 28px
  transparent secondary → hover sunken + ink.
- ≤920px: popover becomes static full-width row (`order 3`).

### Hover / focus tooltips

`[data-tip]` inside `.ws-launch` / `.ws-workstation`: on `:hover`/`:focus-visible` an
`::after` ink pill (`ink-primary` bg, panel text, 11.5px/500, radius 4, `padding 5px 8px`,
nowrap) appears 6px above; `.ws-topbar` flips it below. z60. Suppressed on touch via
:focus-visible semantics.

### Footer (`.ws-launch-footer`)

Inside the strip / card bottom: documentation and legal links, 11.5px secondary inline
links; hover ink + underline.

## 3. Focus & keyboard

`.ws-launch :is(button, a, input, select):focus-visible` → `2px solid --focus-ring`,
offset 2px. Tab order: brand → nav utilities → resume/replay → brief reset → sandbox
sliders/select → difficulty preset → weather preset → seed → More → Start buttons →
footer links. Segment `role="group"` buttons use `aria-pressed`; the More button controls
the popover with `aria-expanded`; Escape closes it.

## 4. Responsive

| Width | Changes |
| :--- | :--- |
| ≤1120px | Sandbox grid 4-col; strip wraps (`gap 12px 16px`); spacer hidden; actions right |
| ≤920px | Top padding 12px; nav 12px padding/font-size; hero hidden; card scrolls internally; dock meta stacks; resume card wraps, resume button stretches; brief wraps; strip padding/gap 12px; controls full width; segment fills width; actions full width; start buttons flex 1; More popover static full width |
| ≤520px | Top gap 6px; corners 36px; brand padding `0 8px 0 5px`; logo 20px; nav padding 3px, 28px buttons, 11.5px; sandbox 2-col; segment buttons 12px, icons hidden |

## 5. Microinteractions

- Nav/button hover background changes are instantaneous (no transform scale).
- More chevron rotates 180° via class swap; popover mounts above without layout shift.
- Resume primary darkens on hover; Start buttons change fill/border only.
- Wind rose is a static 24px glyph; brief values update live only in sandbox reset.
- No entrance animation; reduced-motion has nothing to suppress beyond global transition
  clamp.
