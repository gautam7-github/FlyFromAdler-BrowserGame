/**
 * Airport pack authoring guide content and browser download helper.
 * Strictly isolated from Rapier2D, simulation engines, and canvas layers
 * so standalone info pages can import it cleanly.
 */

export const AIRPORT_GUIDE_FILENAME = 'fly-from-adler-build-airport-guide.md'

export const AIRPORT_GUIDE_MARKDOWN = `# Build Your Own Airport — Fly From ADLER

This guide explains how to author, validate, and load a custom airport pack into Fly From ADLER.

## 1. Canonical Folder Structure

Every custom airport pack folder must use these exact paths:

\`\`\`text
<AIRPORT>/
├── airport.json                  # REQUIRED manifest at pack root
├── airfield/
│   ├── runways.json              # REQUIRED runway strips, ends, holds, exits, ILS
│   ├── graph.json                # REQUIRED surface nodes and directed edges
│   └── airside.json              # optional depots, facilities, service roads, exclusions
├── operations/
│   ├── procedures.json           # optional SIDs, arrival fixes, runway roles
│   ├── traffic.json              # optional carriers and stand-affinity rules
│   └── routes.json               # optional route port catalogue
├── landside/
│   └── landside.json             # optional perimeter roads, zones, buildings
└── visuals/
    └── visuals.json              # optional pier styles and vector surroundings
\`\`\`

Rules:
- Match canonical relative paths exactly (no flat root shards, no \`../\`, no backslashes).
- Omit optional shards from both the folder and \`airport.json\` \`files\` when unused.
- Limits: 16 files max, 1 MiB per file, 2 MiB total, nesting depth <= 64, numbers within +/-100,000.

### Pack files

| File | Required | Role & fallback |
| :--- | :--- | :--- |
| \`airport.json\` | Yes | Root manifest: template version, airport identity, dataset coordinates, and shard paths. |
| \`airfield/runways.json\` | Yes | Runway strips, reciprocal ends, declared distances, thresholds, ILS, holds, and exits. |
| \`airfield/graph.json\` | Yes | Surface nodes, directed edges, and optional \`standMeta\` provenance. |
| \`airfield/airside.json\` | No | GSE hangars, facilities, support buildings, service roads, exclusion zones, fleet counts, and bay slots. Fallback: empty airside defaults. |
| \`operations/procedures.json\` | No | SIDs, arrival fixes, and runway-mode role maps (\`normal\`, \`reversed\`, \`maintenance\`). Fallback: generic defaults and auto-assigned roles. |
| \`operations/traffic.json\` | No | Airlines/carriers, fleet mixes, weights, default narrowbody carrier, and stand affinity rules. Fallback: built-in default carriers and neutral stand ranking. |
| \`operations/routes.json\` | No | 4-character ICAO port pools (\`domesticPorts\`, \`intlClosePorts\`, \`intlFarPorts\`, \`cargoPorts\`). Fallback: built-in port catalogue. |
| \`landside/landside.json\` | No | Perimeter roads, lanes, zones, buildings, rail lines/stops, curbs, crosswalks, parking, walkways, and shuttle metadata. Fallback: empty landside layer. |
| \`visuals/visuals.json\` | No | Pier/terminal palette styles (\`pierStyles\`) and surrounding map polygons/roads/labels (\`surroundings\`). Fallback: neutral pier styling and minimal backdrop. |

## 2. Manifest (\`airport.json\`)

Use a 3–8 character uppercase ICAO code distinct from \`ADLER\` (for example \`EXMP\`).

\`\`\`json
{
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
}
\`\`\`

Tip: Omit \`dataset.layoutHash\` while authoring, or update it to the 8-character lowercase hex hash reported by validation.

| Key | Type | Role & constraints |
| :--- | :--- | :--- |
| \`templateVersion\` | \`1\` | Pack schema version; must equal \`1\`. |
| \`meta.id\` | \`string\` | Unique 3–8 char uppercase code (\`^[A-Z0-9]{3,8}$\`), distinct from \`ADLER\`. |
| \`meta.name\` | \`string\` | Required full airport display name (max 200 chars). |
| \`meta.shortName\` | \`string?\` | Compact label used in headers and tabs. |
| \`meta.country\` | \`string?\` | Country or region label. |
| \`meta.phraseology\` | \`enum?\` | ATC radio ruleset: \`UK_CAP413\`, \`FAA\`, or \`ICAO\`. |
| \`meta.towerCallsign\` | \`string?\` | Spoken/logged tower unit callsign. |
| \`meta.workspaceSubtitle\` | \`string?\` | Subtitle in launch/top bar header. |
| \`meta.elevationFt\` | \`number\` | Field elevation in feet AMSL (\`-2,000\` to \`30,000\`). |
| \`meta.description\` | \`string?\` | Short airport summary. |
| \`meta.highlights\` | \`string[]?\` | Up to 50 short highlights (max 200 chars each). |
| \`meta.defaultSeed\` | \`string?\` | Default deterministic RNG seed. |
| \`meta.primaryFlowHeadingDeg\` | \`number\` | Primary flow true heading in degrees (\`0–360\`). |
| \`dataset.schemaVersion\` | \`string?\` | Dataset revision tag (defaults to \`template-v1\`). |
| \`dataset.layoutHash\` | \`string?\` | Optional 8-char lowercase hex hash locking graph geometry. |
| \`dataset.variation\` | \`number\` | Magnetic variation in degrees (\`-180\` to \`180\`). |
| \`dataset.arp\` | \`{ lat, lon }\` | Airport Reference Point in WGS-84 decimal degrees. |
| \`files\` | \`object\` | Canonical shard paths (\`runways\`, \`graph\` required; 6 optional roles). |

## 3. Runways (\`airfield/runways.json\`)

Coordinates are world metres (+X east, +Y north, ARP at \`(0, 0)\`).

| Key | Type | Role & constraints |
| :--- | :--- | :--- |
| \`strips\` | \`RunwayEnd[][]\` | 1–8 physical runways; each strip is a 2-element pair \`[endA, endB]\`. |
| \`id\` | \`string\` | Unique designator (\`^[A-Z0-9]{2,8}$\`, e.g. \`09\`, \`27\`, \`08L\`, \`26R\`). |
| \`reciprocal\` | \`string\` | Opposite end ID on the same strip (must match pairwise). |
| \`trueDeg\` | \`number\` | True runway heading in degrees. |
| \`length / width\` | \`number\` | Pavement length and width in metres (both > 0). |
| \`displaced\` | \`number\` | Displaced threshold distance from start in metres (\`0\` if none). |
| \`tora / lda\` | \`number\` | Take-Off Run Available and Landing Distance Available in metres. |
| \`start / end / threshold\` | \`{ x, y }\` | Strip start, strip end, and landing threshold (\`endA.start\` meets \`endB.end\`). |
| \`gate\` | \`{ x, y }\` | Required final approach gate point. |
| \`ils\` | \`{ glide, category?, cat? }\` | Glideslope angle (\`> 0\` and \`< 6\` deg) and optional category label. |
| \`holds[]\` | \`{ id, point, offset }\` | 1–24 holding points per end (\`id\` <= 24 chars). |
| \`exits[]\` | \`{ id, point, offset, rapid }\` | 1–24 vacate exits per end (\`rapid\` boolean). |

## 4. Surface Graph (\`airfield/graph.json\`)

Include at least one \`STAND\` or \`REMOTE_BAY\` and at least one \`HOLD_SHORT\` (max 900 nodes, 1,500 directed edges). \`STAND\` nodes need nose-in \`PUSHBACK_ARC\` edges aligned with heading; \`REMOTE_BAY\` nodes with \`powerOut: true\` may depart via taxi links.

### \`nodes[]\`

| Key | Type | Role & constraints |
| :--- | :--- | :--- |
| \`id\` | \`string\` | Unique node ID (max 64 chars). |
| \`kind\` | \`string\` | \`STAND\`, \`REMOTE_BAY\`, \`TAXILANE\`, \`TAXI_JUNCTION\`, \`HOLD_SHORT\`, \`HOLD_AFTER_VACATE\`, \`RWY_THRESHOLD\`, \`RWY_ENTRY\`, \`RWY_EXIT\`, or \`CROSSING_CLEAR\`. |
| \`x / y\` | \`number\` | World-metre coordinates (+X east, +Y north). |
| \`heading\` | \`number?\` | Optional node/stand nose-in heading in degrees. |
| \`terminal\` | \`string?\` | Optional terminal or pier ID. |
| \`terminalKind\` | \`enum?\` | \`COMMERCIAL\`, \`CHARTER\`, or \`CARGO\`. |
| \`standSize\` | \`enum?\` | \`SMALL\`, \`MEDIUM\`, \`LARGE\`, or \`HELI\`. |
| \`maxCode\` | \`string?\` | Optional ICAO reference code limit (e.g. \`C\`, \`E\`, \`F\`). |
| \`bridges\` | \`number?\` | Optional jetbridge count (\`1\` or \`2\`; \`0\` on \`CARGO\` stands). |
| \`remoteOps\` | \`boolean?\` | True for remote apron operations. |
| \`powerOut\` | \`boolean?\` | True for self-manoeuvring \`REMOTE_BAY\` departures. |
| \`helipad\` | \`boolean?\` | True for helicopter stands. |
| \`marsGroup / marsConflictIds\` | \`string / string[]?\` | MARS group and symmetric conflicting node IDs. |
| \`runway / hold / exit\` | \`string?\` | Linked runway designator, hold-short ID, or exit ID. |
| \`label\` | \`string?\` | Optional surface display label. |
| \`stopTurn\` | \`boolean?\` | Permits a sharp turn stop where tangency breaks. |

### \`edges[]\`

| Key | Type | Role & constraints |
| :--- | :--- | :--- |
| \`id\` | \`string\` | Unique edge ID (max 64 chars). |
| \`source / target\` | \`string\` | Existing start and end node IDs. |
| \`kind\` | \`string\` | \`PUSHBACK_ARC\`, \`TAXILANE\`, \`TAXIWAY\`, \`RWY_ENTRY\`, \`RWY_CROSSING\`, \`RWY_EXIT\`, or \`RUNWAY\`. |
| \`name\` | \`string\` | Taxiway or link designator (max 100 chars). |
| \`length\` | \`number\` | Length in metres (\`0–10,000\`), matching geometry within \`max(0.045 m, 0.05%)\`. |
| \`maxSpan\` | \`number\` | Max wingspan in metres (\`> 0\`, up to \`200\`). |
| \`speedKt\` | \`number\` | Max speed in knots (\`> 0\`; \`TAXIWAY <= 25\`, \`TAXILANE <= 12\`, \`PUSHBACK_ARC 2.5–3.5\`). |
| \`oneWay\` | \`boolean\` | Controller validation requires \`true\`. |
| \`control\` | \`{ x, y }?\` | Optional Bezier control point for curved fillets. |
| \`runway\` | \`string?\` | Optional linked runway designator. |

### \`standMeta[standId]\`

| Key | Type | Role & constraints |
| :--- | :--- | :--- |
| \`zone\` | \`string?\` | Optional apron zone label (max 32 chars). |
| \`isMarsChild\` | \`boolean?\` | True if stand is a child slot in a MARS pair. |
| \`enabledInGreybox\` | \`boolean?\` | True if active in greybox/minimal layouts. |

## 5. Optional Shards

| Shard | Schema keys | Constraints & defaults |
| :--- | :--- | :--- |
| \`airfield/airside.json\` | \`hangars\`, \`facilities\`, \`supportBuildings\`, \`serviceRoads\`, \`exclusionZones\`, \`gseFleetPerHangar\`, \`baySlot.{columnOffsets.{BAGGAGE, FUEL, TUG}, jitterX, depthOffsetM, rowSpacingM}\` | Facilities keep >= 150 m lateral RSA/ILS clearance; \`exclusionZones\` kind is \`TERMINAL\` or \`RUNWAY_SURFACE\`; \`serviceRoads\` need \`id\`, \`kind\`, and >= 2 points. |
| \`operations/procedures.json\` | \`sids[key]\`, \`arrivalFixes[].{id, bearingDeg, distanceNm, altitudeFt, x, y}\`, \`runwayRoles.{normal, reversed, maintenance}\` | Up to 200 unique arrival fixes; each \`runwayRoles\` list has one role (\`ARR\`, \`DEP\`, \`MIX\`, \`CLOSED\`) per strip. |
| \`operations/traffic.json\` | \`carriers[].{icao, name, terminal, alliance, shortHaul, longHaul, weight}\`, \`defaultNarrowbodyCarrier\`, \`standAffinity.{rules[].{carriers, preferences, heavy, prefixRanks, fallback}, carrierTerminalRank, defaultPrefixRanks, defaultFallback}\` | 1–64 unique carriers (\`weight > 0\`, >= 1 \`shortHaul\` or \`longHaul\` type); \`defaultNarrowbodyCarrier\` must exist in \`carriers\`. |
| \`operations/routes.json\` | \`routeCatalogue.{domesticPorts, intlClosePorts, intlFarPorts, cargoPorts}\` | 4-char uppercase ICAO codes, no duplicates across lists. |
| \`landside/landside.json\` | \`map.{roads, lanes, zones, buildings, railLines, railStops, curbStops, crosswalks, parkingSpots, pedestrianWalks}\`, \`undergroundShuttle\` | \`roads\`/\`lanes\`/\`railLines\` need \`id\` and >= 2 finite points; \`buildings\` need positive \`width\`/\`depth\`; \`zones\` need finite \`x\`/\`y\`. |
| \`visuals/visuals.json\` | \`pierStyles[terminal].{label, subtitle, accent, roofDay, roofNight, hullDay, hullNight, glassDay, glassNight, bayPitch}\`, \`surroundings.{airport, urban, water, rivers, roads, labels}\` | \`bayPitch > 0\`; \`surroundings\` arrays are optional. Camera presets auto-generate from runway thresholds and terminal centroids. |

## 6. Validate and Load

Validate from the repository root:

\`\`\`bash
npm run validate:airports -- --pack /path/to/EXMP
\`\`\`

Load in the browser:
1. Open Fly From ADLER.
2. Click **Airport packs** in the top-right bar (before **Settings**).
3. Click **Load folder** or drag the pack folder onto the dialog.
4. Select **Use** to launch with your airport (or **Remove** to unload it).

Camera presets for custom airports are derived automatically from runway thresholds and terminal centroids.
`

/** Triggers a client-side download of the Markdown airport pack authoring guide. */
export function downloadAirportGuide(): void {
  if (typeof document === 'undefined' || typeof URL === 'undefined' || typeof Blob === 'undefined') return
  const blob = new Blob([AIRPORT_GUIDE_MARKDOWN], { type: 'text/markdown;charset=utf-8' })
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  link.download = AIRPORT_GUIDE_FILENAME
  document.body.appendChild(link)
  link.click()
  link.remove()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
