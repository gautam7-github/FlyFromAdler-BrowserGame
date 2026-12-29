import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { downloadAirportGuide } from '../../controller/airportGuide'
import { SITE_METADATA } from '../../controller/siteInfo'
import { DOC_NAV_LINKS } from '../shared/InfoDocLayout'
import '../../view/styles/info-pages.css'
import './build-airport.css'

type ShardId =
  | 'manifest'
  | 'runways'
  | 'graph'
  | 'airside'
  | 'procedures'
  | 'traffic'
  | 'routes'
  | 'landside'
  | 'visuals'

interface ShardSpec {
  id: ShardId
  path: string
  required: boolean
  color: string
  role: string
  fallback: string
  jumpHref: string
  jumpLabel: string
}

interface KeySpecRow {
  readonly id: string
  readonly label: string
  readonly required: boolean
  readonly type: string
  readonly role: string
}

const BUILD_AIRPORT_SECTIONS = [
  { id: 'ba-structure', num: '01', label: 'Blueprint & files' },
  { id: 'ba-manifest', num: '02', label: 'Manifest' },
  { id: 'ba-runways', num: '03', label: 'Runways' },
  { id: 'ba-graph', num: '04', label: 'Surface graph' },
  { id: 'ba-optional', num: '05', label: 'Optional shards' },
  { id: 'ba-validate', num: '06', label: 'Validate & load' },
] as const

const SHARDS: readonly ShardSpec[] = [
  {
    id: 'manifest',
    path: 'airport.json',
    required: true,
    color: '#F4F5F2',
    role: 'Root manifest: template version, airport identity, dataset coordinates, and relative paths to every shard.',
    fallback: 'None — pack fails to parse without root airport.json.',
    jumpHref: '#ba-manifest',
    jumpLabel: 'Jump to manifest keys',
  },
  {
    id: 'runways',
    path: 'airfield/runways.json',
    required: true,
    color: '#F4F5F2',
    role: 'Runway strips, reciprocal ends, declared distances, thresholds, ILS, hold-shorts, and rapid/standard exits.',
    fallback: 'None — required for arrivals, departures, and approach geometry.',
    jumpHref: '#ba-runways',
    jumpLabel: 'Jump to runway keys',
  },
  {
    id: 'graph',
    path: 'airfield/graph.json',
    required: true,
    color: '#EAB308',
    role: 'Surface routing network: stand/taxiway/runway/hold nodes, directed edges, and optional standMeta provenance.',
    fallback: 'None — required for pushback, taxi paths, and stand allocation.',
    jumpHref: '#ba-graph',
    jumpLabel: 'Jump to graph keys',
  },
  {
    id: 'airside',
    path: 'airfield/airside.json',
    required: false,
    color: '#EF4444',
    role: 'GSE hangars, facilities, support buildings, service roads, exclusion zones, fleet counts, and bay slots.',
    fallback: 'Empty airside defaults (no custom GSE depots or buildings).',
    jumpHref: '#ba-optional',
    jumpLabel: 'Jump to optional shard keys',
  },
  {
    id: 'procedures',
    path: 'operations/procedures.json',
    required: false,
    color: '#38BDF8',
    role: 'SIDs, arrival fixes, and runway-mode role maps (normal, reversed, maintenance).',
    fallback: 'Generic defaults and auto-assigned runway roles.',
    jumpHref: '#ba-optional',
    jumpLabel: 'Jump to optional shard keys',
  },
  {
    id: 'traffic',
    path: 'operations/traffic.json',
    required: false,
    color: '#34D399',
    role: 'Airlines/carriers, fleet mixes, weights, default narrowbody carrier, and stand affinity rules.',
    fallback: 'Built-in default carriers and neutral stand ranking.',
    jumpHref: '#ba-optional',
    jumpLabel: 'Jump to optional shard keys',
  },
  {
    id: 'routes',
    path: 'operations/routes.json',
    required: false,
    color: '#60A5FA',
    role: 'Origin/destination 4-character ICAO port pools (domestic, regional, long-haul, cargo).',
    fallback: 'Built-in port catalogue.',
    jumpHref: '#ba-optional',
    jumpLabel: 'Jump to optional shard keys',
  },
  {
    id: 'landside',
    path: 'landside/landside.json',
    required: false,
    color: '#F59E0B',
    role: 'Perimeter roads, lanes, zones, buildings, rail lines/stops, curbs, crosswalks, parking, walkways, and shuttle metadata.',
    fallback: 'Empty landside layer.',
    jumpHref: '#ba-optional',
    jumpLabel: 'Jump to optional shard keys',
  },
  {
    id: 'visuals',
    path: 'visuals/visuals.json',
    required: false,
    color: '#A78BFA',
    role: 'Pier/terminal palette styles (pierStyles) and surrounding polygons/roads/labels (surroundings).',
    fallback: 'Neutral pier styling and minimal backdrop.',
    jumpHref: '#ba-optional',
    jumpLabel: 'Jump to optional shard keys',
  },
]

const STRUCTURE_TREE = `<AIRPORT>/
├── airport.json                  # REQUIRED manifest
├── airfield/
│   ├── runways.json              # REQUIRED strips & ILS
│   ├── graph.json                # REQUIRED nodes & edges
│   └── airside.json              # optional GSE & RSA
├── operations/
│   ├── procedures.json           # optional SIDs & fixes
│   ├── traffic.json              # optional carriers
│   └── routes.json               # optional ICAO ports
├── landside/
│   └── landside.json             # optional roads & rail
└── visuals/
    └── visuals.json              # optional pier styles`

const MANIFEST_EXAMPLE = `{
  "templateVersion": 1,
  "meta": {
    "id": "EXMP",
    "name": "Example Coast Airport",
    "shortName": "Example",
    "country": "Fictional",
    "phraseology": "ICAO",
    "towerCallsign": "Example Tower",
    "workspaceSubtitle": "EXMP TOWER",
    "elevationFt": 35,
    "description": "Single-strip example airport.",
    "highlights": ["09 / 27", "4 stands"],
    "defaultSeed": "EXMP0901",
    "primaryFlowHeadingDeg": 90
  },
  "dataset": {
    "schemaVersion": "template-v1",
    "variation": 0,
    "arp": { "lat": 51.5, "lon": 0.2 }
  },
  "files": {
    "runways": "airfield/runways.json",
    "graph": "airfield/graph.json"
  }
}`

const MANIFEST_LINES: readonly { readonly text: string; readonly key?: string }[] = [
  { text: '{' },
  { text: '  "templateVersion": 1,', key: 'templateVersion' },
  { text: '  "meta": {' },
  { text: '    "id": "EXMP",', key: 'meta.id' },
  { text: '    "name": "Example Coast Airport",', key: 'meta.name' },
  { text: '    "shortName": "Example",', key: 'meta.shortName' },
  { text: '    "country": "Fictional",', key: 'meta.country' },
  { text: '    "phraseology": "ICAO",', key: 'meta.phraseology' },
  { text: '    "towerCallsign": "Example Tower",', key: 'meta.towerCallsign' },
  { text: '    "workspaceSubtitle": "EXMP TOWER",', key: 'meta.workspaceSubtitle' },
  { text: '    "elevationFt": 35,', key: 'meta.elevationFt' },
  { text: '    "description": "Single-strip example airport.",', key: 'meta.description' },
  { text: '    "highlights": ["09 / 27", "4 stands"],', key: 'meta.highlights' },
  { text: '    "defaultSeed": "EXMP0901",', key: 'meta.defaultSeed' },
  { text: '    "primaryFlowHeadingDeg": 90', key: 'meta.primaryFlowHeadingDeg' },
  { text: '  },' },
  { text: '  "dataset": {' },
  { text: '    "schemaVersion": "template-v1",', key: 'dataset.schemaVersion' },
  { text: '    "variation": 0,', key: 'dataset.variation' },
  { text: '    "arp": { "lat": 51.5, "lon": 0.2 }', key: 'dataset.arp' },
  { text: '  },' },
  { text: '  "files": {', key: 'files' },
  { text: '    "runways": "airfield/runways.json",', key: 'files' },
  { text: '    "graph": "airfield/graph.json"', key: 'files' },
  { text: '  }', key: 'files' },
  { text: '}' },
]

const MANIFEST_GROUPS: readonly { readonly name: string; readonly rows: readonly KeySpecRow[] }[] = [
  {
    name: 'root',
    rows: [
      { id: 'templateVersion', label: 'templateVersion', required: true, type: '1 (literal)', role: 'Pack schema version. Must equal 1.' },
      { id: 'files', label: 'files', required: true, type: 'object', role: 'Canonical pack-relative paths: runways and graph required; airside, procedures, traffic, routes, landside, and visuals optional.' },
    ],
  },
  {
    name: 'meta',
    rows: [
      { id: 'meta.id', label: 'id', required: true, type: 'string', role: 'Unique 3–8 character uppercase code (^[A-Z0-9]{3,8}$), distinct from ADLER.' },
      { id: 'meta.name', label: 'name', required: true, type: 'string', role: 'Full airport display name (max 200 chars).' },
      { id: 'meta.shortName', label: 'shortName', required: false, type: 'string', role: 'Compact label used in headers and tabs.' },
      { id: 'meta.country', label: 'country', required: false, type: 'string', role: 'Country or region label shown in airport info.' },
      { id: 'meta.phraseology', label: 'phraseology', required: false, type: 'enum', role: 'ATC radio ruleset: UK_CAP413, FAA, or ICAO.' },
      { id: 'meta.towerCallsign', label: 'towerCallsign', required: false, type: 'string', role: 'Spoken/logged tower unit callsign (for example Example Tower).' },
      { id: 'meta.workspaceSubtitle', label: 'workspaceSubtitle', required: false, type: 'string', role: 'Subtitle line shown in the launch/top bar header.' },
      { id: 'meta.elevationFt', label: 'elevationFt', required: true, type: 'number', role: 'Field elevation in feet AMSL (-2,000 to 30,000).' },
      { id: 'meta.description', label: 'description', required: false, type: 'string', role: 'Short airport summary for selector and info screens.' },
      { id: 'meta.highlights', label: 'highlights', required: false, type: 'string[]', role: 'Up to 50 short summary bullet strings (max 200 chars each).' },
      { id: 'meta.defaultSeed', label: 'defaultSeed', required: false, type: 'string', role: 'Default deterministic RNG seed for initial traffic.' },
      { id: 'meta.primaryFlowHeadingDeg', label: 'primaryFlowHeadingDeg', required: true, type: 'number', role: 'Primary runway/flow true heading in degrees (0–360).' },
    ],
  },
  {
    name: 'dataset',
    rows: [
      { id: 'dataset.schemaVersion', label: 'schemaVersion', required: false, type: 'string', role: 'Dataset revision tag (defaults to template-v1).' },
      { id: 'dataset.layoutHash', label: 'layoutHash', required: false, type: 'string', role: 'Optional 8-char lowercase hex hash locking graph geometry.' },
      { id: 'dataset.variation', label: 'variation', required: true, type: 'number', role: 'Magnetic variation in degrees (-180 to 180).' },
      { id: 'dataset.arp', label: 'arp', required: true, type: '{ lat, lon }', role: 'Airport Reference Point in WGS-84 decimal degrees.' },
    ],
  },
]

const MANIFEST_PRESENT_KEYS = new Set(MANIFEST_LINES.map(l => l.key).filter((k): k is string => Boolean(k)))

const RUNWAY_KEYS: readonly KeySpecRow[] = [
  { id: 'strips', label: 'strips', required: true, type: 'RunwayEnd[][]', role: 'Array of 1–8 physical runways. Each strip is a 2-element pair [endA, endB].' },
  { id: 'id', label: 'id', required: true, type: 'string', role: 'Unique designator (^[A-Z0-9]{2,8}$, for example 09, 27, 08L, 26R).' },
  { id: 'reciprocal', label: 'reciprocal', required: true, type: 'string', role: 'Designator of the opposite end on the same strip (must match pairwise).' },
  { id: 'trueDeg', label: 'trueDeg', required: true, type: 'number', role: 'True runway heading in degrees.' },
  { id: 'length', label: 'length / width', required: true, type: 'number', role: 'Physical pavement length and width in metres (both > 0).' },
  { id: 'displaced', label: 'displaced', required: true, type: 'number', role: 'Displaced threshold distance from strip start in metres (0 if none).' },
  { id: 'tora', label: 'tora / lda', required: true, type: 'number', role: 'Take-Off Run Available and Landing Distance Available in metres.' },
  { id: 'start', label: 'start / end / threshold', required: true, type: '{ x, y }', role: 'World-metre points (+X east, +Y north, ARP at 0, 0). endA.start meets endB.end.' },
  { id: 'gate', label: 'gate', required: true, type: '{ x, y }', role: 'Required final approach gate point where arrivals align with final.' },
  { id: 'ils', label: 'ils', required: true, type: '{ glide, category?, cat? }', role: 'ILS glideslope angle (greater than 0, less than 6 deg) and optional category label.' },
  { id: 'holds', label: 'holds[]', required: true, type: '{ id, point, offset }', role: '1–24 holding points: unique id (<= 24 chars), { x, y } point, numeric offset.' },
  { id: 'exits', label: 'exits[]', required: true, type: '{ id, point, offset, rapid }', role: '1–24 vacate exits: id (<= 24 chars), { x, y } point, offset, boolean rapid.' },
]

const GRAPH_NODE_KEYS: readonly KeySpecRow[] = [
  { id: 'n-id', label: 'id', required: true, type: 'string', role: 'Unique node identifier (max 64 chars).' },
  { id: 'n-kind', label: 'kind', required: true, type: 'string', role: 'Node type: STAND, REMOTE_BAY, TAXILANE, TAXI_JUNCTION, HOLD_SHORT, HOLD_AFTER_VACATE, RWY_THRESHOLD, RWY_ENTRY, RWY_EXIT, or CROSSING_CLEAR.' },
  { id: 'n-xy', label: 'x / y', required: true, type: 'number', role: 'World-metre coordinates (+X east, +Y north, ARP at 0, 0).' },
  { id: 'n-heading', label: 'heading', required: false, type: 'number', role: 'Optional node/stand nose-in heading in degrees.' },
  { id: 'n-terminal', label: 'terminal', required: false, type: 'string', role: 'Optional terminal or pier identifier for stand grouping.' },
  { id: 'n-terminalKind', label: 'terminalKind', required: false, type: 'enum', role: 'Optional stand category: COMMERCIAL, CHARTER, or CARGO.' },
  { id: 'n-standSize', label: 'standSize', required: false, type: 'enum', role: 'Optional stand size class: SMALL, MEDIUM, LARGE, or HELI.' },
  { id: 'n-maxCode', label: 'maxCode', required: false, type: 'string', role: 'Optional ICAO aerodrome reference code limit (for example C, E, F).' },
  { id: 'n-bridges', label: 'bridges', required: false, type: 'number', role: 'Optional jetbridge count: 1 or 2 for passenger contact stands, 0 on CARGO stands.' },
  { id: 'n-remoteOps', label: 'remoteOps', required: false, type: 'boolean', role: 'True when served by remote apron buses/stairs instead of contact bridges.' },
  { id: 'n-powerOut', label: 'powerOut', required: false, type: 'boolean', role: 'True for self-manoeuvring REMOTE_BAY departures without a pushback tug.' },
  { id: 'n-helipad', label: 'helipad', required: false, type: 'boolean', role: 'True when the node serves helicopter operations.' },
  { id: 'n-mars', label: 'marsGroup / marsConflictIds', required: false, type: 'string / string[]', role: 'MARS multi-aircraft stand group and symmetric conflicting node IDs.' },
  { id: 'n-rwy', label: 'runway / hold / exit', required: false, type: 'string', role: 'Linked runway designator, hold-short ID, or runway exit ID.' },
  { id: 'n-label', label: 'label', required: false, type: 'string', role: 'Optional display label shown on surface charts.' },
  { id: 'n-stopTurn', label: 'stopTurn', required: false, type: 'boolean', role: 'True to permit a sharp turn stop where rolling tangency is broken.' },
]

const GRAPH_EDGE_KEYS: readonly KeySpecRow[] = [
  { id: 'e-id', label: 'id', required: true, type: 'string', role: 'Unique edge identifier (max 64 chars).' },
  { id: 'e-src', label: 'source / target', required: true, type: 'string', role: 'Start and end node IDs (must exist in graph.nodes).' },
  { id: 'e-kind', label: 'kind', required: true, type: 'string', role: 'Edge type: PUSHBACK_ARC, TAXILANE, TAXIWAY, RWY_ENTRY, RWY_CROSSING, RWY_EXIT, or RUNWAY.' },
  { id: 'e-name', label: 'name', required: true, type: 'string', role: 'Taxiway or link designator (max 100 chars).' },
  { id: 'e-length', label: 'length', required: true, type: 'number', role: 'Declared length in metres (0–10,000), matching geometry within max(0.045 m, 0.05%).' },
  { id: 'e-maxSpan', label: 'maxSpan', required: true, type: 'number', role: 'Maximum aircraft wingspan in metres (> 0, up to 200).' },
  { id: 'e-speedKt', label: 'speedKt', required: true, type: 'number', role: 'Max speed in knots (> 0; TAXIWAY <= 25, TAXILANE <= 12, PUSHBACK_ARC 2.5–3.5).' },
  { id: 'e-oneWay', label: 'oneWay', required: true, type: 'boolean', role: 'Direction flag; controller validation requires true on every edge.' },
  { id: 'e-control', label: 'control', required: false, type: '{ x, y }', role: 'Optional quadratic Bezier control point for curved fillets.' },
  { id: 'e-runway', label: 'runway', required: false, type: 'string', role: 'Optional linked runway designator when on or crossing a runway.' },
]

const STAND_META_KEYS: readonly KeySpecRow[] = [
  { id: 'm-zone', label: 'zone', required: false, type: 'string', role: 'Optional apron zone label (max 32 chars).' },
  { id: 'm-mars', label: 'isMarsChild', required: false, type: 'boolean', role: 'True if stand is a child slot in a MARS stand pair.' },
  { id: 'm-grey', label: 'enabledInGreybox', required: false, type: 'boolean', role: 'True if stand stays active in greybox/minimal layouts.' },
]

const OPTIONAL_SHARD_KEYS: readonly (readonly [string, string, string])[] = [
  [
    'airfield/airside.json',
    'hangars, facilities, supportBuildings, serviceRoads, exclusionZones, gseFleetPerHangar, baySlot.{columnOffsets.{BAGGAGE, FUEL, TUG}, jitterX, depthOffsetM, rowSpacingM}',
    'Facilities keep >= 150 m lateral RSA/ILS clearance; exclusionZones kind is TERMINAL or RUNWAY_SURFACE; serviceRoads need id, kind, and >= 2 points.',
  ],
  [
    'operations/procedures.json',
    'sids[key], arrivalFixes[].{id, bearingDeg, distanceNm, altitudeFt, x, y}, runwayRoles.{normal, reversed, maintenance}',
    'Up to 200 unique arrival fixes; each runwayRoles list has one role (ARR, DEP, MIX, CLOSED) per strip.',
  ],
  [
    'operations/traffic.json',
    'carriers[].{icao, name, terminal, alliance, shortHaul, longHaul, weight}, defaultNarrowbodyCarrier, standAffinity.{rules[].{carriers, preferences, heavy, prefixRanks, fallback}, carrierTerminalRank, defaultPrefixRanks, defaultFallback}',
    '1–64 unique carriers (weight > 0, each with >= 1 shortHaul or longHaul type); defaultNarrowbodyCarrier must exist in carriers.',
  ],
  [
    'operations/routes.json',
    'routeCatalogue.{domesticPorts, intlClosePorts, intlFarPorts, cargoPorts}',
    '4-character uppercase ICAO codes, with no duplicates across all four lists.',
  ],
  [
    'landside/landside.json',
    'map.{roads, lanes, zones, buildings, railLines, railStops, curbStops, crosswalks, parkingSpots, pedestrianWalks}, undergroundShuttle',
    'roads/lanes/railLines need id and >= 2 finite points; buildings need positive width/depth; zones need finite x/y.',
  ],
  [
    'visuals/visuals.json',
    'pierStyles[terminal].{label, subtitle, accent, roofDay, roofNight, hullDay, hullNight, glassDay, glassNight, bayPitch}, surroundings.{airport, urban, water, rivers, roads, labels}',
    'bayPitch must be positive; surroundings arrays (urban, water, rivers, roads, labels) are optional. Camera presets auto-generate from runway thresholds and terminal centroids.',
  ],
]

const VALIDATE_CLI = 'npm run validate:airports -- --pack /path/to/EXMP'

const VALIDATE_STEPS: readonly (readonly [string, string])[] = [
  ['Open Airport packs', 'Open Fly From ADLER and select Airport packs in the top-right bar (before Settings).'],
  ['Load pack folder', 'Click Load folder (or drag the pack folder onto the dialog).'],
  ['Activate airport', 'Click Use to switch to your airport. Camera presets generate automatically from runway thresholds and terminal centroids.'],
]

function layerClass(active: ShardId | 'all', id: ShardId): string {
  if (active === 'all') return 'ba-layer'
  return active === id ? 'ba-layer is-active' : 'ba-layer is-dim'
}

function AirfieldBlueprintSvg({ active }: { active: ShardId | 'all' }) {
  return (
    <svg
      className="ba-cad-svg"
      viewBox="0 0 760 400"
      role="img"
      aria-label="Schematic airport blueprint showing how the 9 JSON pack shards layer onto runway 09/27 and ARP (0, 0)"
    >
      <defs>
        <pattern id="ba-grid" width="40" height="40" patternUnits="userSpaceOnUse">
          <path d="M 40 0 L 0 0 0 40" fill="none" stroke="#242C32" strokeWidth="1" />
        </pattern>
      </defs>
      <rect width="760" height="400" fill="#161B1F" />
      <rect width="760" height="400" fill="url(#ba-grid)" />

      <g className={layerClass(active, 'visuals')}>
        <path d="M 0 34 Q 140 14 260 46 T 540 28 L 760 40 L 760 0 L 0 0 Z" fill="#2A2444" stroke="#A78BFA" strokeWidth="1" />
        <path d="M 650 32 C 625 140 690 220 715 400" fill="none" stroke="#A78BFA" strokeWidth="8" opacity="0.28" />
        <rect x="276" y="250" width="208" height="36" fill="#322B52" stroke="#A78BFA" strokeWidth="1.5" />
        <text x="380" y="272" textAnchor="middle" fill="#DDD6FE" fontSize="10" fontFamily="ui-monospace, monospace">pierStyles[&quot;T1&quot;] (bayPitch)</text>
        <text x="18" y="22" fill="#C4B5FD" fontSize="10" fontFamily="ui-monospace, monospace">surroundings.water / rivers / labels</text>
      </g>

      <g className={layerClass(active, 'landside')}>
        <path d="M 40 348 L 720 348" stroke="#F59E0B" strokeWidth="6" opacity="0.32" />
        <path d="M 40 348 L 720 348" stroke="#F59E0B" strokeWidth="1.2" strokeDasharray="8 6" />
        <path d="M 40 374 L 720 374" stroke="#F59E0B" strokeWidth="2.5" />
        <rect x="332" y="366" width="96" height="16" fill="#161B1F" stroke="#F59E0B" strokeWidth="1.2" />
        <text x="380" y="378" textAnchor="middle" fill="#FDE68A" fontSize="9.5" fontFamily="ui-monospace, monospace">railStops</text>
        <rect x="190" y="308" width="96" height="28" fill="none" stroke="#F59E0B" strokeWidth="1.2" strokeDasharray="3 2" />
        <text x="238" y="326" textAnchor="middle" fill="#FDE68A" fontSize="9.5" fontFamily="ui-monospace, monospace">parkingSpots</text>
        <text x="590" y="338" textAnchor="middle" fill="#FDE68A" fontSize="9.5" fontFamily="ui-monospace, monospace">perimeter road, curbStops</text>
      </g>

      <g className={layerClass(active, 'airside')}>
        <rect x="108" y="64" width="544" height="106" fill="#EF4444" opacity="0.09" stroke="#EF4444" strokeWidth="1" strokeDasharray="6 4" />
        <text x="646" y="78" textAnchor="end" fill="#FCA5A5" fontSize="9.5" fontFamily="ui-monospace, monospace">150 m lateral RSA/ILS clearance</text>
        <rect x="86" y="218" width="68" height="44" fill="#3A1D1F" stroke="#EF4444" strokeWidth="1.5" />
        <text x="120" y="244" textAnchor="middle" fill="#FECACA" fontSize="9.5" fontFamily="ui-monospace, monospace">hangar</text>
        <path d="M 154 240 L 182 240 L 182 296 L 560 296" fill="none" stroke="#EF4444" strokeWidth="2" strokeDasharray="5 3" />
        <text x="556" y="290" textAnchor="end" fill="#FCA5A5" fontSize="9.5" fontFamily="ui-monospace, monospace">serviceRoads</text>
      </g>

      <g className={layerClass(active, 'routes')}>
        <path d="M 48 64 Q 140 12 232 96" fill="none" stroke="#60A5FA" strokeWidth="1.2" strokeDasharray="4 4" />
        <path d="M 712 68 Q 618 10 526 98" fill="none" stroke="#60A5FA" strokeWidth="1.2" strokeDasharray="4 4" />
        <text x="48" y="56" fill="#BFDBFE" fontSize="9.5" fontFamily="ui-monospace, monospace">intlClosePorts</text>
        <text x="712" y="60" textAnchor="end" fill="#BFDBFE" fontSize="9.5" fontFamily="ui-monospace, monospace">intlFar / cargoPorts</text>
        <text x="180" y="38" fill="#93C5FD" fontSize="9.5" fontFamily="ui-monospace, monospace">EGLL / LFPG / EHAM</text>
      </g>

      <g className={layerClass(active, 'procedures')}>
        <path d="M 26 116 L 136 116" stroke="#38BDF8" strokeWidth="1.8" strokeDasharray="5 3" />
        <polygon points="136,116 126,111 126,121" fill="#38BDF8" />
        <path d="M 624 116 L 732 82" stroke="#38BDF8" strokeWidth="1.8" />
        <polygon points="732,82 721,81 724,90" fill="#38BDF8" />
        <circle cx="26" cy="116" r="5" fill="none" stroke="#38BDF8" strokeWidth="1.8" />
        <text x="26" y="136" fill="#BAE6FD" fontSize="9.5" fontFamily="ui-monospace, monospace">arrivalFix</text>
        <text x="728" y="75" textAnchor="end" fill="#BAE6FD" fontSize="9.5" fontFamily="ui-monospace, monospace">SID (role: MIX)</text>
      </g>

      <g className={layerClass(active, 'runways')}>
        <polygon points="24,92 140,108 140,124 24,140" fill="#38BDF8" opacity="0.16" stroke="#38BDF8" strokeWidth="0.9" strokeDasharray="3 3" />
        <rect x="136" y="96" width="488" height="40" fill="#2A3136" stroke="#F4F5F2" strokeWidth="1.6" />
        <line x1="158" y1="116" x2="602" y2="116" stroke="#F4F5F2" strokeWidth="2" strokeDasharray="16 12" />
        <line x1="168" y1="98" x2="168" y2="134" stroke="#F4F5F2" strokeWidth="2" />
        <text x="150" y="120" textAnchor="middle" fill="#F4F5F2" fontSize="13" fontWeight="700" fontFamily="ui-monospace, monospace">09</text>
        <text x="610" y="120" textAnchor="middle" fill="#F4F5F2" fontSize="13" fontWeight="700" fontFamily="ui-monospace, monospace">27</text>
        <text x="136" y="88" fill="#E6EBE7" fontSize="9.5" fontFamily="ui-monospace, monospace">endA.start, displaced, ILS 3°</text>
        <text x="624" y="88" textAnchor="end" fill="#E6EBE7" fontSize="9.5" fontFamily="ui-monospace, monospace">endB.end, tora / lda</text>
        <path d="M 432 136 L 456 164" stroke="#F4F5F2" strokeWidth="2" />
        <text x="458" y="156" fill="#E6EBE7" fontSize="9" fontFamily="ui-monospace, monospace">rapid exit</text>
      </g>

      <g className={layerClass(active, 'graph')}>
        <path d="M 190 136 L 190 198 L 570 198 L 570 136" fill="none" stroke="#EAB308" strokeWidth="2.4" />
        <path d="M 432 136 L 456 164 L 456 198" fill="none" stroke="#EAB308" strokeWidth="2" />
        <line x1="178" y1="154" x2="202" y2="154" stroke="#F59E0B" strokeWidth="3" />
        <line x1="558" y1="154" x2="582" y2="154" stroke="#F59E0B" strokeWidth="3" />
        <path d="M 298 198 Q 312 198 312 222" fill="none" stroke="#EAB308" strokeWidth="1.6" strokeDasharray="3 2" />
        <path d="M 380 198 Q 380 212 380 222" fill="none" stroke="#EAB308" strokeWidth="1.6" strokeDasharray="3 2" />
        <path d="M 462 198 Q 448 198 448 222" fill="none" stroke="#EAB308" strokeWidth="1.6" strokeDasharray="3 2" />
        <circle cx="312" cy="226" r="5" fill="#EAB308" />
        <circle cx="380" cy="226" r="5" fill="#EAB308" />
        <circle cx="448" cy="226" r="5" fill="#EAB308" />
        <line x1="318" y1="226" x2="374" y2="226" stroke="#EF4444" strokeWidth="1.2" strokeDasharray="2 2" />
        <text x="346" y="218" textAnchor="middle" fill="#FCA5A5" fontSize="8.5" fontFamily="ui-monospace, monospace">MARS</text>
        <path d="M 570 198 L 620 226" fill="none" stroke="#EAB308" strokeWidth="1.6" />
        <circle cx="620" cy="226" r="5" fill="none" stroke="#EAB308" strokeWidth="2" />
        <text x="620" y="244" textAnchor="middle" fill="#FDE047" fontSize="9" fontFamily="ui-monospace, monospace">REMOTE powerOut</text>
        <text x="206" y="160" fill="#FCD34D" fontSize="9" fontFamily="ui-monospace, monospace">HOLD_SHORT</text>
        <text x="312" y="191" textAnchor="middle" fill="#FDE047" fontSize="9" fontFamily="ui-monospace, monospace">oneWay TAXIWAY</text>
      </g>

      <g className={layerClass(active, 'traffic')}>
        <rect x="292" y="232" width="110" height="16" fill="#064E3B" stroke="#34D399" strokeWidth="1" />
        <text x="347" y="243" textAnchor="middle" fill="#A7F3D0" fontSize="9" fontFamily="ui-monospace, monospace">T1 affinity</text>
        <rect x="410" y="232" width="76" height="16" fill="#064E3B" stroke="#34D399" strokeWidth="1" />
        <text x="448" y="243" textAnchor="middle" fill="#A7F3D0" fontSize="9" fontFamily="ui-monospace, monospace">heavy</text>
        <text x="620" y="260" textAnchor="middle" fill="#6EE7B7" fontSize="9" fontFamily="ui-monospace, monospace">carriers[].weight</text>
      </g>

      <g className={layerClass(active, 'manifest')}>
        <circle cx="380" cy="116" r="14" fill="none" stroke="#F4F5F2" strokeWidth="1.2" />
        <line x1="358" y1="116" x2="402" y2="116" stroke="#F4F5F2" strokeWidth="1.2" />
        <line x1="380" y1="94" x2="380" y2="138" stroke="#F4F5F2" strokeWidth="1.2" />
        <text x="380" y="88" textAnchor="middle" fill="#F4F5F2" fontSize="10" fontWeight="700" fontFamily="ui-monospace, monospace">ARP (0, 0)</text>
        <g transform="translate(698 164)">
          <circle cx="0" cy="0" r="22" fill="#161B1F" stroke="#F4F5F2" strokeWidth="1.1" />
          <line x1="0" y1="-16" x2="0" y2="16" stroke="#F4F5F2" strokeWidth="1.2" />
          <line x1="-16" y1="0" x2="16" y2="0" stroke="#F4F5F2" strokeWidth="1.2" />
          <text x="0" y="-26" textAnchor="middle" fill="#F4F5F2" fontSize="9" fontFamily="ui-monospace, monospace">+Y N</text>
          <text x="27" y="3" textAnchor="start" fill="#F4F5F2" fontSize="9" fontFamily="ui-monospace, monospace">+X E</text>
        </g>
        <text x="18" y="390" fill="#CFD6D1" fontSize="9.5" fontFamily="ui-monospace, monospace">meta.id: EXMP<tspan dx="14">primaryFlowHeadingDeg: 90°</tspan><tspan dx="14">templateVersion: 1</tspan></text>
      </g>
    </svg>
  )
}

function ShardWorkbench() {
  const [activeShard, setActiveShard] = useState<ShardId | 'all'>('all')
  const selected = activeShard === 'all' ? null : SHARDS.find(s => s.id === activeShard) ?? null
  const required = SHARDS.filter(s => s.required)
  const optional = SHARDS.filter(s => !s.required)

  function toggleShard(id: ShardId) {
    setActiveShard(prev => (prev === id ? 'all' : id))
  }

  return (
    <div className="ba-workbench">
      <div className="ba-cad-frame">
        <div className="ba-cad-bar">
          <span>{selected ? `Active layer: ${selected.path}` : 'Composite view: 9 / 9 pack layers'}</span>
          <span className="ba-cad-meta">
            <span>EXMP</span>
            <span>RWY 09 / 27</span>
            <span>Units: m</span>
          </span>
        </div>
        <AirfieldBlueprintSvg active={activeShard} />
        <div className="ba-cad-legend">
          <span><i className="ba-swatch" style={{ background: '#F4F5F2' }} />Manifest &amp; runways</span>
          <span><i className="ba-swatch" style={{ background: '#EAB308' }} />Graph</span>
          <span><i className="ba-swatch" style={{ background: '#EF4444' }} />Airside RSA</span>
          <span><i className="ba-swatch" style={{ background: '#38BDF8' }} />Procedures</span>
          <span><i className="ba-swatch" style={{ background: '#34D399' }} />Traffic</span>
          <span><i className="ba-swatch" style={{ background: '#F59E0B' }} />Landside</span>
          <span><i className="ba-swatch" style={{ background: '#A78BFA' }} />Visuals</span>
        </div>
      </div>

      <div className="ba-inspector-pane">
        <div className="ba-pane-top">
          <p className="ba-pane-title">Shard inspector</p>
          <button
            type="button"
            className={`ba-reset-btn${activeShard === 'all' ? ' is-active' : ''}`}
            onClick={() => setActiveShard('all')}
          >
            All layers
          </button>
        </div>

        <p className="ba-group-label">Required (solid border) — 3</p>
        <div className="ba-shard-list">
          {required.map(shard => (
            <button
              key={shard.id}
              type="button"
              aria-pressed={activeShard === shard.id}
              className={`ba-shard-btn is-req${activeShard === shard.id ? ' is-active' : ''}`}
              onClick={() => toggleShard(shard.id)}
            >
              <span className="ba-shard-left">
                <span className="ba-shard-dot" style={{ background: shard.color, border: '1px solid #15191c' }} />
                {shard.path}
              </span>
              <span className="ba-pill ba-pill-req">REQ</span>
            </button>
          ))}
        </div>

        <p className="ba-group-label">Optional (dashed border) — 6</p>
        <div className="ba-shard-list">
          {optional.map(shard => (
            <button
              key={shard.id}
              type="button"
              aria-pressed={activeShard === shard.id}
              className={`ba-shard-btn is-opt${activeShard === shard.id ? ' is-active' : ''}`}
              onClick={() => toggleShard(shard.id)}
            >
              <span className="ba-shard-left">
                <span className="ba-shard-dot" style={{ background: shard.color }} />
                {shard.path}
              </span>
              <span className="ba-pill ba-pill-opt">OPT</span>
            </button>
          ))}
        </div>

        <div className="ba-inspector-detail" aria-live="polite">
          {selected ? (
            <>
              <p><strong>{selected.path}</strong> — {selected.role}</p>
              <p className="ba-inspector-meta">
                {selected.required ? 'Required.' : 'Optional.'} Fallback: {selected.fallback}
              </p>
              <a className="ba-inspector-jump" href={selected.jumpHref}>{selected.jumpLabel}</a>
            </>
          ) : (
            <>
              <p>Select any file above to isolate its geometry and data role on the blueprint.</p>
              <p className="ba-inspector-meta">
                Solid borders mark mandatory pack files. Dashed borders fall back to built-in defaults when omitted.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  )
}

function useCopyFeedback(text: string): [boolean, () => Promise<void>] {
  const [copied, setCopied] = useState(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    return () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current)
    }
  }, [])

  async function copy() {
    try {
      await navigator.clipboard.writeText(text)
      if (timerRef.current !== null) clearTimeout(timerRef.current)
      setCopied(true)
      timerRef.current = setTimeout(() => {
        setCopied(false)
        timerRef.current = null
      }, 1800)
    } catch {
      if (timerRef.current !== null) clearTimeout(timerRef.current)
      setCopied(false)
    }
  }

  return [copied, copy]
}

function renderInlineJsonTokens(rawVal: string): React.ReactNode {
  const parts: React.ReactNode[] = []
  const re = /("[^"]+")(\s*:)|("[^"]+")|(-?\d+(?:\.\d+)?)|([{}[\],:])/g
  let last = 0
  let match: RegExpExecArray | null
  while ((match = re.exec(rawVal)) !== null) {
    if (match.index > last) parts.push(rawVal.slice(last, match.index))
    if (match[1]) {
      parts.push(
        <span key={match.index} className="ba-tok-k">{match[1]}</span>,
        <span key={`${match.index}-c`} className="ba-tok-p">{match[2]}</span>,
      )
    } else if (match[3]) {
      parts.push(<span key={match.index} className="ba-tok-s">{match[3]}</span>)
    } else if (match[4]) {
      parts.push(<span key={match.index} className="ba-tok-n">{match[4]}</span>)
    } else if (match[5]) {
      parts.push(<span key={match.index} className="ba-tok-p">{match[5]}</span>)
    }
    last = re.lastIndex
  }
  if (last < rawVal.length) parts.push(rawVal.slice(last))
  return parts
}

function renderJsonLine(text: string): React.ReactNode {
  const m = /^(\s*)("[^"]+")(: )(.+)$/.exec(text)
  if (!m) return <span className="ba-tok-p">{text}</span>
  const [, indent, key, colon, rawVal] = m
  return (
    <>
      {indent}
      <span className="ba-tok-k">{key}</span>
      <span className="ba-tok-p">{colon}</span>
      {renderInlineJsonTokens(rawVal)}
    </>
  )
}

function StatusPill({ required }: { required: boolean }) {
  return (
    <span className={`ba-pill ${required ? 'ba-pill-req' : 'ba-pill-opt'}`}>
      {required ? 'REQ' : 'OPT'}
    </span>
  )
}

function KeySpecTable({
  rows,
  emptyText,
}: {
  rows: readonly KeySpecRow[]
  emptyText?: string
}) {
  return (
    <div className="ba-table-wrap">
      <table className="ba-table">
        <thead>
          <tr>
            <th>Key</th>
            <th>Status</th>
            <th>Type</th>
            <th>Role &amp; constraints</th>
          </tr>
        </thead>
        <tbody>
          {rows.length === 0 ? (
            <tr className="ba-empty-row">
              <td colSpan={4}>{emptyText ?? 'No matching keys.'}</td>
            </tr>
          ) : (
            rows.map(row => (
              <tr key={row.id} className={row.required ? 'is-req-row' : undefined}>
                <td className="ba-key-cell"><code className="ba-code">{row.label}</code></td>
                <td className="ba-status-cell"><StatusPill required={row.required} /></td>
                <td className="ba-type-cell">{row.type}</td>
                <td>{row.role}</td>
              </tr>
            ))
          )}
        </tbody>
      </table>
    </div>
  )
}

function ManifestExplorer() {
  const [pinnedKey, setPinnedKey] = useState<string | null>(null)
  const [hoverKey, setHoverKey] = useState<string | null>(null)
  const [copied, copyManifest] = useCopyFeedback(MANIFEST_EXAMPLE)
  const activeKey = hoverKey ?? pinnedKey
  const activeMissing = activeKey !== null && !MANIFEST_PRESENT_KEYS.has(activeKey)

  function togglePin(key: string) {
    setPinnedKey(prev => (prev === key ? null : key))
  }

  return (
    <>
      <div className="ba-manifest-hint">
        <span>
          {pinnedKey
            ? `Pinned key: ${pinnedKey}`
            : 'Hover or click any JSON line or schema row to highlight its pair.'}
        </span>
        {pinnedKey && (
          <button type="button" className="ba-link-reset" onClick={() => setPinnedKey(null)}>
            Clear selection
          </button>
        )}
      </div>
      <div className="ba-manifest-split">
        <div className="ba-pre-card ba-sticky-card">
          <div className="ba-pre-head">
            <span>airport.json (minimal example)</span>
            <button type="button" className="ba-mini-copy" onClick={copyManifest}>
              {copied ? 'Copied' : 'Copy JSON'}
            </button>
          </div>
          <div className="ba-json-lines" role="region" aria-label="Interactive airport.json example">
            {MANIFEST_LINES.map((line, i) => {
              const isActive = Boolean(line.key && line.key === activeKey)
              const interactive = Boolean(line.key)
              return (
                <button
                  key={`${i}-${line.text}`}
                  type="button"
                  disabled={!interactive}
                  data-key={line.key}
                  aria-pressed={interactive ? line.key === pinnedKey : undefined}
                  className={`ba-json-line${interactive ? '' : ' is-static'}${isActive ? ' is-active' : ''}`}
                  onMouseEnter={() => line.key && setHoverKey(line.key)}
                  onMouseLeave={() => setHoverKey(null)}
                  onFocus={() => line.key && setHoverKey(line.key)}
                  onBlur={() => setHoverKey(null)}
                  onClick={() => line.key && togglePin(line.key)}
                >
                  <span className="ba-json-ln">{String(i + 1).padStart(2, '0')}</span>
                  <span className="ba-json-mark" aria-hidden="true">{isActive ? '▸' : ''}</span>
                  <span className="ba-json-code">{renderJsonLine(line.text)}</span>
                </button>
              )
            })}
          </div>
          <div className={`ba-json-note${activeMissing ? '' : ' is-calm'}`} aria-live="polite">
            {activeMissing
              ? `Optional key ${activeKey} is omitted from the minimal example above.`
              : activeKey
                ? `Highlighted: ${activeKey}`
                : 'Solid REQ badges are required. Dashed OPT badges fall back to defaults.'}
          </div>
        </div>

        <div className="ba-table-wrap">
          <table className="ba-table">
            <thead>
              <tr>
                <th>Key</th>
                <th>Status</th>
                <th>Type</th>
                <th>Role &amp; constraints</th>
              </tr>
            </thead>
            <tbody>
              {MANIFEST_GROUPS.map(group => (
                <React.Fragment key={group.name}>
                  <tr className="ba-group-row">
                    <td colSpan={4}>{group.name}</td>
                  </tr>
                  {group.rows.map(row => {
                    const isActive = row.id === activeKey
                    return (
                      <tr
                        key={row.id}
                        tabIndex={0}
                        data-key={row.id}
                        className={`ba-spec-row is-interactive${row.required ? ' is-req-row' : ''}${isActive ? ' is-active' : ''}`}
                        onMouseEnter={() => setHoverKey(row.id)}
                        onMouseLeave={() => setHoverKey(null)}
                        onFocus={() => setHoverKey(row.id)}
                        onBlur={() => setHoverKey(null)}
                        onClick={() => togglePin(row.id)}
                        onKeyDown={e => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            togglePin(row.id)
                          }
                        }}
                      >
                        <td className="ba-key-cell">
                          <code className="ba-code">{row.label}</code>
                        </td>
                        <td className="ba-status-cell">
                          <StatusPill required={row.required} />
                        </td>
                        <td className="ba-type-cell">{row.type}</td>
                        <td>{row.role}</td>
                      </tr>
                    )
                  })}
                </React.Fragment>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </>
  )
}

function GraphSchemaSection() {
  const [query, setQuery] = useState('')
  const q = query.trim().toLowerCase()
  const filterRows = (rows: readonly KeySpecRow[]) =>
    q ? rows.filter(r => r.label.toLowerCase().includes(q) || r.role.toLowerCase().includes(q) || r.type.toLowerCase().includes(q)) : rows
  const nodeRows = filterRows(GRAPH_NODE_KEYS)
  const edgeRows = filterRows(GRAPH_EDGE_KEYS)
  const metaRows = filterRows(STAND_META_KEYS)
  const totalAll = GRAPH_NODE_KEYS.length + GRAPH_EDGE_KEYS.length + STAND_META_KEYS.length
  const totalShown = nodeRows.length + edgeRows.length + metaRows.length

  return (
    <>
      <div className="ba-filter-bar">
        <label htmlFor="ba-graph-filter">Filter graph keys</label>
        <input
          id="ba-graph-filter"
          className="ba-filter-input"
          type="search"
          value={query}
          onChange={e => setQuery(e.target.value)}
          placeholder="Search key, type, or rule (for example mars, oneWay, bezier)"
        />
        <span className="ba-filter-count">
          {totalShown} / {totalAll} keys
        </span>
      </div>
      <h3 className="ba-subhead">nodes[]</h3>
      <KeySpecTable rows={nodeRows} emptyText="No matching node keys." />
      <h3 className="ba-subhead">edges[]</h3>
      <KeySpecTable rows={edgeRows} emptyText="No matching edge keys." />
      <h3 className="ba-subhead">standMeta[standId]</h3>
      <KeySpecTable rows={metaRows} emptyText="No matching standMeta keys." />
    </>
  )
}

function CliCopyBar() {
  const [copied, copyCommand] = useCopyFeedback(VALIDATE_CLI)

  return (
    <div className="ba-cli-bar">
      <code className="ba-cli-cmd">{VALIDATE_CLI}</code>
      <button type="button" className="ba-copy-btn" onClick={copyCommand}>
        {copied ? 'Copied' : 'Copy command'}
      </button>
    </div>
  )
}

function SpecTable({
  headers,
  rows,
  codeFirstCol = true,
  codeSecondCol = false,
  markRequiredCol = false,
}: {
  headers: readonly [string, string, string]
  rows: readonly (readonly [string, string, string])[]
  codeFirstCol?: boolean
  codeSecondCol?: boolean
  markRequiredCol?: boolean
}) {
  return (
    <div className="ba-table-wrap">
      <table className="ba-table">
        <thead>
          <tr>
            <th>{headers[0]}</th>
            <th>{headers[1]}</th>
            <th>{headers[2]}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(([c1, c2, c3]) => (
            <tr key={c1} className={markRequiredCol && c2 === 'Required' ? 'is-req-row' : undefined}>
              <td>{codeFirstCol ? <code className="ba-code">{c1}</code> : c1}</td>
              <td>{codeSecondCol ? <code className="ba-code">{c2}</code> : c2}</td>
              <td>{c3}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

export function BuildAirportPage() {
  const fileMatrixRows: readonly (readonly [string, string, string])[] = SHARDS.map(s => [
    s.path,
    s.required ? 'Required' : 'Optional',
    s.required ? s.role : `${s.role} Fallback: ${s.fallback}`,
  ])

  return (
    <div className="ba-page">
      <a className="info-doc-skip" href="#ba-main">
        Skip to content
      </a>

      <header className="info-doc-header">
        <div className="info-doc-header-inner">
          <a className="info-doc-brand" href="./">
            <img src="./alder-logo.svg" alt={SITE_METADATA.appName} />
          </a>
          <nav className="info-doc-nav" aria-label="Site documentation">
            {DOC_NAV_LINKS.map(link => (
              <a
                key={link.href}
                href={link.href}
                aria-current={link.id === 'build-airport' ? 'page' : undefined}
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <main id="ba-main" className="ba-shell">
        <section className="ba-masthead" aria-labelledby="ba-page-title">
          <div className="ba-masthead-lead">
            <div>
              <p className="ba-kicker">Aerodrome Survey Sheet</p>
              <h1 id="ba-page-title" className="ba-title">Build your own airport</h1>
            </div>
            <p className="ba-lead-copy">
              Author a self-contained JSON pack folder, validate geometry locally, and load it
              straight from <strong>Airport packs</strong> inside the game. Click any shard on the
              blueprint below to see where its keys land on the airfield.
            </p>
          </div>

          <div className="ba-spec-block">
            <dl className="ba-spec-grid">
              <div className="ba-spec-cell">
                <dt>Format</dt>
                <dd>Template v1</dd>
              </div>
              <div className="ba-spec-cell">
                <dt>Shards</dt>
                <dd>3 req / 6 opt</dd>
              </div>
              <div className="ba-spec-cell">
                <dt>Origin datum</dt>
                <dd>ARP (0, 0)</dd>
              </div>
              <div className="ba-spec-cell">
                <dt>Axes</dt>
                <dd>+X East / +Y North</dd>
              </div>
            </dl>
            <div className="ba-masthead-actions">
              <button type="button" className="ba-btn-primary" onClick={downloadAirportGuide}>
                Download guide (.md)
              </button>
              <a className="ba-btn-ghost" href="./">
                Back to game
              </a>
            </div>
          </div>
        </section>

        <nav className="ba-jump-rail" aria-label="Build airport guide sections">
          {BUILD_AIRPORT_SECTIONS.map(sec => (
            <a key={sec.id} className="ba-jump-link" href={`#${sec.id}`}>
              <span className="ba-jump-num">{sec.num}</span>
              <span>{sec.label}</span>
            </a>
          ))}
        </nav>

        <section id="ba-structure" className="ba-band" aria-labelledby="ba-structure-h">
          <div className="ba-band-head">
            <h2 id="ba-structure-h" className="ba-band-title">
              <span className="ba-band-num">01</span>
              <span>Canonical folder structure &amp; blueprint</span>
            </h2>
            <div className="ba-tag-list">
              <span className="ba-tag">9 files</span>
              <span className="ba-tag">16 max</span>
              <span className="ba-tag">2 MiB total</span>
            </div>
          </div>
          <ShardWorkbench />

          <div className="ba-tree-matrix">
            <div className="ba-pre-card ba-sticky-card">
              <div className="ba-pre-head">
                <span>Folder layout</span>
                <span>POSIX paths</span>
              </div>
              <pre className="ba-pre"><code>{STRUCTURE_TREE}</code></pre>
              <div className="ba-limit-strip">
                No flat root shards, ../ traversal, or backslashes. Max 1 MiB/file, depth &le; 64, numbers &plusmn;100,000.
              </div>
            </div>
            <SpecTable
              headers={['File', 'Required', 'Role & fallback']}
              rows={fileMatrixRows}
              markRequiredCol
            />
          </div>
        </section>

        <section id="ba-manifest" className="ba-band" aria-labelledby="ba-manifest-h">
          <div className="ba-band-head">
            <h2 id="ba-manifest-h" className="ba-band-title">
              <span className="ba-band-num">02</span>
              <span>Manifest (airport.json)</span>
            </h2>
            <div className="ba-tag-list">
              <span className="ba-tag ba-tag-req">Required</span>
              <span className="ba-tag">Pack root</span>
            </div>
          </div>
          <p className="ba-band-note">
            Pick a 3&ndash;8 character uppercase code distinct from <code className="ba-code">ADLER</code>.
            Omit <code className="ba-code">dataset.layoutHash</code> while editing, or set it to the
            8-character hex hash printed by the validator.
          </p>
          <ManifestExplorer />
        </section>

        <section id="ba-runways" className="ba-band" aria-labelledby="ba-runways-h">
          <div className="ba-band-head">
            <h2 id="ba-runways-h" className="ba-band-title">
              <span className="ba-band-num">03</span>
              <span>Runways (airfield/runways.json)</span>
            </h2>
            <div className="ba-tag-list">
              <span className="ba-tag ba-tag-req">Required</span>
              <span className="ba-tag">1–8 strips</span>
            </div>
          </div>
          <p className="ba-band-note">
            Defines every physical runway strip as a reciprocal pair of runway ends in world metres
            (+X east, +Y north, ARP at <code className="ba-code">(0, 0)</code>).
          </p>
          <KeySpecTable rows={RUNWAY_KEYS} />
        </section>

        <section id="ba-graph" className="ba-band" aria-labelledby="ba-graph-h">
          <div className="ba-band-head">
            <h2 id="ba-graph-h" className="ba-band-title">
              <span className="ba-band-num">04</span>
              <span>Surface graph (airfield/graph.json)</span>
            </h2>
            <div className="ba-tag-list">
              <span className="ba-tag ba-tag-req">Required</span>
              <span className="ba-tag">900 nodes max</span>
              <span className="ba-tag">1,500 edges max</span>
            </div>
          </div>
          <p className="ba-band-note">
            Include at least one <code className="ba-code">STAND</code> or{' '}
            <code className="ba-code">REMOTE_BAY</code> and at least one{' '}
            <code className="ba-code">HOLD_SHORT</code>. <code className="ba-code">STAND</code> nodes
            need nose-in <code className="ba-code">PUSHBACK_ARC</code> edges aligned to heading;{' '}
            <code className="ba-code">REMOTE_BAY</code> nodes with{' '}
            <code className="ba-code">powerOut: true</code> may depart via taxi links.
          </p>
          <GraphSchemaSection />
        </section>

        <section id="ba-optional" className="ba-band" aria-labelledby="ba-optional-h">
          <div className="ba-band-head">
            <h2 id="ba-optional-h" className="ba-band-title">
              <span className="ba-band-num">05</span>
              <span>Optional shards</span>
            </h2>
            <div className="ba-tag-list">
              <span className="ba-tag ba-tag-opt">Optional</span>
              <span className="ba-tag">Dashed blueprint layers</span>
            </div>
          </div>
          <p className="ba-band-note">
            Omit unused shards from both the folder and <code className="ba-code">airport.json</code>{' '}
            <code className="ba-code">files</code>. Missing shards fall back to built-in defaults.
          </p>
          <SpecTable
            headers={['Shard', 'Schema keys', 'Constraints & defaults']}
            rows={OPTIONAL_SHARD_KEYS}
            codeSecondCol
          />
        </section>

        <section id="ba-validate" className="ba-band" aria-labelledby="ba-validate-h">
          <div className="ba-band-head">
            <h2 id="ba-validate-h" className="ba-band-title">
              <span className="ba-band-num">06</span>
              <span>Validate and load</span>
            </h2>
            <div className="ba-tag-list">
              <span className="ba-tag">Local CLI check</span>
              <span className="ba-tag">Airport packs</span>
            </div>
          </div>
          <CliCopyBar />
          <ol className="ba-release-grid">
            {VALIDATE_STEPS.map(([title, body], i) => (
              <li key={title} className="htp-step">
                <span className="htp-step-num info-doc-num" aria-hidden="true">
                  {i + 1}
                </span>
                <div>
                  <strong>{title}</strong>
                  <p>{body}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>
      </main>

      <footer className="ba-footer">
        <span>{SITE_METADATA.appName} — Custom Airport Pack Reference</span>
        <a href="./architecture.html">Architecture and internals</a>
      </footer>
    </div>
  )
}

if (typeof document !== 'undefined') {
  const el = document.getElementById('root')
  if (el) createRoot(el).render(<BuildAirportPage />)
}
