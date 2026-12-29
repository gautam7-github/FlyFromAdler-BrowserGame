# Design System — Field Canvas, Radar & World Rendering

Airfield map, day/night lighting, aircraft and ground-vehicle rendering, radar scope and
in-field overlays. All world rendering lives in `src/view/canvas/` and is strictly
read-only over `SimState`; visual constants derive from `V3_COLORS`, `day-night.ts`, and
livery/vehicle palettes.

**Sources:** `src/view/canvas/day-night.ts`, `building-style.ts`, `map.ts`, `lighting.ts`,
`aircraft-models.ts`, `airside.ts`, `terminals.ts`, `landside.ts`, `vehicle-models.ts`,
`map-symbols.ts`, `instruments.ts`, `Scope.tsx`; `alder-v3.css` L1204–L1495, L3178–L3268.

## 1. Field container

`.v3-field`: grid-area field, relative, overflow hidden, background `#0c131d`,
min-width/height 0. Direct `<canvas>` block, crosshair cursor (`12 12`), `grabbing`
while dragging. Camera pans by drag, zooms by wheel/pinch; camera persists across
resizes; `Fit`/`Threshold`/`4NM final` presets on the camera bar. Canvas DPR-aware
(`surface-canvas-hidpi` rules), so all coordinates are device-pixel scaled.

Canvas z-order tokens: scenery 10, pavement 20, routes 30, stops 40, entities 50,
labels 60 (overlays sit 20–28 in DOM above canvas).

## 2. Day/night and weather backdrop

`day-night.ts` derives a solar phase from sim Zulu time:

`NIGHT → PREDAWN → DAWN → MORNING → DAY → GOLDEN → DUSK → BLUE_HOUR → NIGHT`

Each phase provides interpolated colours for sky/ground base, water, base pavement,
taxiway, apron, grass, and lamp/beacon intensity. Representative ramp: night backdrop
`#03080e` → day `#566d3b` with dusk mix `#2c2f3b`. Solar elevation drives:
- Runway/taxiway edge and centreline lamp brightness; PAPI/approach lighting glow at
  night/low visibility.
- Aircraft beacon (red anti-collision), navigation lights (red/green wingtip, white
  tail), landing/taxi light cones and cockpit glow at dusk/night.
- Vehicle headlights and amber beacons.
- Weather modifiers (rain/fog/snow, low visibility/LVP) dim the palette, add surface
  wetness tint and reduce lit range; the map remains readable in all phases.

Scene layers: water/coast backdrop → grass/apron/pavement fills → runway strips with
markings (threshold piano keys, centreline, TDZ, designators, displaced threshold
arrows) → taxiway lines and shoulders → stand centreline/envelope/stop bar → service
roads/rail → movement routes and hold bars → vehicles → aircraft → labels.

Surface colours use archival flat fills composited over the dark base; runway asphalt
is the darkest neutral, taxiway slightly lighter, apron lighter still, grass green
desaturated, water blue-slate. Night multiplies toward the night backdrop; lamps are
the only additive glow (restrained warm white/amber).

### 2.1 Building style & roof grammar (`building-style.ts`)

Airside, terminal, and landside structures share one 2.5D exterior depth system
(`paintBuildingDepth`) inspired by Airport CEO / SimAirport read-clarity:
- **Solar cast shadow** + **tight contact AO skirt** grounding every hull to pavement.
- **Rounded parapet rim** with subtle sunlit top/left bevel and shadow-side inner bevel
  in daylight/dusk (suppressed in tactical dark mode).
- **Two-tier ATC tower shadow** (shaft + wider octagonal cab crown) to read height.
- **District roof decks:** corrugated standing-seam steel (`paintCorrugatedDeck`,
  zoom-gated ≥ `0.14`) on cargo/GSE sheds; white cylindrical tanks + concrete bund wall
  on Jet-A1 farms; red appliance-bay roofs + hatched keep-clear apron on RFFS stations;
  spiral ramps, EV bays, taxi canopy, and hotel atrium skylight on landside roofs.
- **Cutaway mode (`prefs.roofView`):** `Settings → Display → Roof view` switches
  between `'exterior'` (default) and `'cutaway'`, rendering static schematic terminal
  interiors (`paintPierCutaway`: concourse spine, baggage belt strip, holdroom bays,
  and zoom-gated seat rows) with zero simulated interior AI or per-frame cost. The
  static `bg` cache key includes `prefs.roofView`.
- **Bundled building SVGs (all 17 wired with procedural fallbacks & zoom LOD):**
  `airside.ts` wires `fuel-tank-med`, `fuel-tank-small`, `fuel-bund-wall`,
  `cargo-shed-roof`, `radar-tower-base`, `fire-station-bay`, `anemometer-mast`,
  `noise-monitor-post`, `substation-box`, `security-gatehouse`, `cctv-mast`, and
  `acoustic-wall`; `terminals.ts` wires `cooling-tower-pair` and `cargo-shed-roof`;
  `landside.ts` wires `mscp-spiral-ramp`, `hotel-atrium-roof`, `taxi-rank-canopy`,
  and `ev-charging-bay`.
- **All-airport perimeter parity:** `paintAirsideBase` uses pure
  `computePerimeterSensorPoints` to site `anemometer-mast` (one per physical strip,
  165 m lateral, shifted clear of midpoint RFFS) and `noise-monitor-post` (190 m past
  each end, 175 m lateral) outside all 160 m runway strips/90 m RESA, graph edges
  (≥ 55 m), nodes (≥ 45 m), exclusion boxes, and buildings — skipping any mast when
  neither side is clear. Drawn at `z ≥ 0.35` in world-scaled size with fallbacks.
- **Night/Obsidian attenuation:** `roofSvgAlpha(st)` dims daylight-palette building
  SVGs (`0.42` in Obsidian, `≤ 0.55` in Night) and Day cutaway slabs cap below
  `#b9c0c6` so aircraft, taxi routes, stop bars, and runway markings stay brightest.
- **Live bay indicators:** `paintAirside` draws dual-coded RFFS appliance bay-door
  indicators (occupied red bay + green dot for standby, dark bay + amber dot when
  deployed). Night hotel atrium tint stays capped (`≤ 0.26` alpha).

## 3. Aircraft rendering

`aircraft-models.ts` draws 2D top-down silhouettes keyed by ICAO type code
(categories: heavy/wide-body, narrow-body, regional turboprop, light GA, helicopter).
Dimensions/wingspan scale from type so stand fit and clearance read visually truthful.

| State | Visual |
| :--- | :--- |
| Normal | Livery palette body/wings/tail; dark cockpit windows; swept wings; engine nacelles for jets |
| Selected | Accent outline (`accentColor`, `lineWidth 1.4`) around silhouette plus selection halo/label emphasis; target route highlighted |
| Hovered / picked target | Subtle outline/leader tint; pointer hint |
| Emergency | Red/vermilion flashing beacon/outline, emergency label badge; no teleport — follows same physics |
| Quiet / parked | Reduced light rendering; stand/apron power-off look |
| Helicopter | Rotor disc + fuselage silhouette; helipad corridors |
| Livery | Airline tail colour from bundled livery palette; swatch mirrored in UI (`v3-livery-swatch`) |

Labels (`map-symbols.ts`): callsign tag + optional stand/runway/flight tag; collision
avoidance offsets labels around aircraft; labels scale/declutter at low zoom; selected
and hovered labels get paper pill with strong hairline; labels hidden at far zoom where
declutter rules require.

Trails: radar/field history trail of recent positions (compacted samples) drawn in ink
or vermilion for selected; faded older samples. Runway occupancy/proposed route lines
use `V3_COLORS` routeActive/action/preview semantics — solid active route, vermilion
conflict, preview ink/vermilion per selection.

## 4. Ground vehicles (GSE)

`vehicle-models.ts` renders silhouettes with a **rounded-square/diamond badge** carrying
a two-letter role glyph, colour-coded per class:

| Vehicle | Badge bg | Border/icon | Text |
| :--- | :--- | :--- | :--- |
| TUG | `#2c2208f0` | `#f59e0b` | `#fde68a` |
| FUEL (bowser/gantry) | `#301d07f0` | `#fb923c` | `#ffedd5` |
| BAGGAGE | `#0d2638f0` | `#38bdf8` | `#e0f2fe` |
| ARFF | `#3b0e13f5` | `#ef4444` (square rounded badge) | `#ffffff` |
| OPS (runway inspection van) | `#1e293bf0` | `#facc15` (diamond badge) | `#fef08a` |

States: parked at stand/gate, enroute on service roads, coupled/pushing (tug with
aircraft), emergency response (ARFF flashing beacon + alert colours), inspection
(amber beacon). Vehicles obey physical road/taxiway constraints and never teleport;
labels/badges appear at zoom above clutter threshold.

## 5. Radar scope (`Scope.tsx`)

`.v3-radar-scope`: background `#07131f`, relative, overflow hidden; `.scope` SVG fills
100% with crosshair cursor. Contents:
- Range rings + bearing ticks in low-contrast slate/ink lines; centre airport/runway
  layout simplified as hairlines; fixes/waypoints with mono labels.
- Aircraft blips: position symbol (square/chevron) + leader line + data block (callsign,
  altitude/flight level, ground speed/vertical trend) in tabular mono; livery or
  semantic colour. Selected blip highlighted (vermilion, brighter trace + full data block);
  emergency/conflict blips use vermilion/amber.
- History dots/trace line: selected aircraft trace uses `--v3-accent` vermilion line
  (footer key `.v3-radar-key i.trace`); others use muted blue-grey dots.
- Weather/range overlays optional; read-only camera pan/zoom mirrors field camera when
  set, otherwise independent radar camera.

Radar footer key legend: squares for arrivals (blue), departures (emerald/ink),
conflicts/selected (vermilion), amber warnings; line swatch for trace; right-aligned
fixes count `.v3-radar-fixes`. Scope has no animation beyond state redraws each frame;
no blinking (steady highlight).

## 6. In-field overlay vocabulary

| Overlay | Class | Visual |
| :--- | :--- | :--- |
| Weather card | `.v3-wx-card` | See `dialogs-overlays.md` §9 |
| Camera bar | `.v3-camera-bar` | Panel pill bar bottom-right, 30px buttons |
| Top notice | `.v3-top-notice` | Paper pill with strong border; urgent/warn tints |
| Tutorial banner | `.v3-tutorial-banner` | Wider paper card with mono step/chip pills |
| Readback chip | `.v3-readback-chip` | Vermilion 2px bordered alert chip top 54px |
| Composer | `.v3-composer` | Paper panel bottom-left 132px above dock |
| Selection box / tooltip | canvas-drawn | Paper pill with strong border, 1px hairline pointer |
| Skip links | `.v3-skip-links` | Hidden until focused, vermilion pills |

Overlays are absolutely positioned within `.v3-field` and share the archival paper
surface (`--v3-panel`) contrasted against the dark canvas; urgent/warn states swap
to semantic tints. `pointer-events` are limited to the overlay cards so canvas drag/zoom
works everywhere else.

## 7. Interaction & feedback

| Input | Behaviour |
| :--- | :--- |
| Click aircraft | Selects flight (syncs strips, dock deck, arrival queue); highlights outline + route |
| Click empty ground | Clears selection unless a drag occurred |
| Click stand/runway | Opens Airport Profile anchored to entity or sets target depending on mode |
| Drag | Pans camera; cursor becomes grabbing; no accidental selection on drag end |
| Wheel / pinch | Zoom about cursor; clamps min/max camera scale |
| Keyboard | Camera controls and presets reachable via camera bar buttons; arrow keys pan when field focused |
| Camera presets | Fit, Threshold, 4NM final, zoom in/out, overlays, legend — 30px buttons, hover select/accent, disabled .4 |

Microinteractions: hover highlights are instant colour/outline swaps (no scaling bounce);
selection outline persists; moving entities update at 60Hz sim ticks; reduced-motion
disables any CSS transitions on DOM overlays.

## 8. Fidelity constraints

- No teleporting aircraft/vehicles: positions always come from sim state (physics/surface
  rail). Canvas painting must never mutate the sim.
- The field is a stylised schematic map (not surveyed chart); labels and disclosures on
  info pages state this scope. Runway/taxiway geometry comes from declarative airport
  data validated by `npm run validate:airports`.
- Labels never obscure the selected aircraft's immediate path; declutter priority:
  selected > emergency > hovered > needs-action > others.
- Day/night rendering must keep aircraft/runway contrast legible; night mode is a
  derived visual state, not a separate map.
