export interface StorageEntry {
  key: string
  purpose: string
  retention: string
  category: string
}

export interface UrlParamGroup {
  keys: string
  purpose: string
  note?: string
}

export interface ArchitectureItem {
  name: string
  role: string
  source: string
}

export interface QualityGateInfo {
  gate: string
  enforces: string
}

export const STORAGE_PREFIX = 'tower.1.'
export const SECURE_SAVE_DB_NAME = 'fly-from-adler-secure-saves'

export function clearAllLocalData(): { ok: boolean; removed: number } {
  try {
    if (typeof localStorage === 'undefined') return { ok: false, removed: 0 }
    const keys: string[] = []
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i)
      if (key && key.startsWith(STORAGE_PREFIX)) keys.push(key)
    }
    for (const key of keys) localStorage.removeItem(key)
    return { ok: true, removed: keys.length }
  } catch {
    return { ok: false, removed: 0 }
  }
}

export async function clearAllBrowserData(): Promise<{ ok: boolean; removed: number; idbCleared: boolean }> {
  const local = clearAllLocalData()
  let idbCleared = true
  if (typeof indexedDB !== 'undefined') {
    idbCleared = await new Promise<boolean>(resolve => {
      try {
        const req = indexedDB.deleteDatabase(SECURE_SAVE_DB_NAME)
        req.onsuccess = () => resolve(true)
        req.onerror = () => resolve(false)
        req.onblocked = () => resolve(false)
      } catch {
        resolve(false)
      }
    })
  }
  return { ...local, idbCleared }
}

export const SITE_INVENTORY = {
  svgAssets: 340,
  fictionalLiveries: 53,
  adlerCarriers: 12,
  aircraftTypes: 34,
  meceDomains: 13,
  meceSubEngines: 53,
  meceByRate: { '60': 12, '4': 11, '1': 18, EVENT: 12 },
  orchestrators: 6,
} as const

// [icao, name, radioCallsign, tailHex, accentHex, adlerTerminalOrNull]
export const AIRLINE_DIRECTORY: readonly [string, string, string, string, string, string | null][] = [
  ['ALB', 'Albion Airways', 'Albion', '#132d4f', '#3b82f6', 'B'],
  ['ALX', 'Albion Shuttle', 'Albion Shuttle', '#132d4f', '#3b82f6', null],
  ['SLS', 'Solis Air', 'Solis Air', '#c8102e', '#ef4444', null],
  ['RHD', 'RheinAir', 'RheinAir', '#0b2259', '#facc15', 'B'],
  ['CRS', 'Crestline Air', 'Crestline', '#0033a0', '#38bdf8', null],
  ['CLV', 'Clover Air', 'Clover', '#0c6b58', '#10b981', 'A'],
  ['ALP', 'AlpineAir', 'Alpine', '#d52b1e', '#ef4444', null],
  ['NRD', 'NordicLink', 'NordicLink', '#163268', '#60a5fa', 'A'],
  ['MPL', 'MapleJet', 'MapleJet', '#111827', '#ef4444', null],
  ['STR', 'Straits Air', 'Straits', '#0c2340', '#eab308', null],
  ['BSP', 'Bosphorus Air', 'Bosphorus', '#c70a0c', '#ef4444', null],
  ['DKN', 'Deccan Airways', 'Deccan', '#9b1c2e', '#f59e0b', null],
  ['NPN', 'Pacific Crest Air', 'Pacific Crest', '#00469b', '#3b82f6', null],
  ['SYM', 'Siam Wing', 'Siamwing', '#4b1a62', '#a855f7', null],
  ['ATN', 'Tagus Air', 'Tagus', '#da291c', '#22c55e', null],
  ['DNB', 'Danube Air', 'Danube', '#d81e05', '#ef4444', null],
  ['FMS', 'Formosa Air', 'Formosa', '#006f45', '#22c55e', null],
  ['HGH', 'Highland Africa Air', 'Highland', '#078930', '#22c55e', null],
  ['VST', 'Vistula Air', 'Vistula', '#10316b', '#3b82f6', null],
  ['GLC', 'Glacier Air', 'Glacier', '#02529c', '#38bdf8', null],
  ['AZR', 'AzureHop', 'AzureHop', '#003876', '#38bdf8', null],
  ['CRG', 'Cairn Air', 'Cairn', '#991b1b', '#ef4444', null],
  ['NLA', 'NileWing', 'Nilewing', '#1a2d5c', '#3b82f6', null],
  ['SRL', 'Pearl South Air', 'Pearl South Air', '#0072ce', '#38bdf8', null],
  ['MRD', 'EastHorizon Air', 'EastHorizon Air', '#f8fafc', '#ef4444', null],
  ['SCR', 'Scarlet Air', 'Scarlet', '#b50938', '#f43f5e', null],
  ['LBR', 'Liberty Air', 'Liberty', '#1a2d5c', '#60a5fa', null],
  ['TRN', 'TransMeridian', 'Meridian', '#1a2d5c', '#ef4444', 'C'],
  ['CRN', 'Crown Gulf', 'Crown Gulf', '#7f1d32', '#eab308', 'C'],
  ['HRB', 'Harbour Air', 'Harbour', '#006564', '#14b8a6', null],
  ['SXR', 'Southern Cross Air', 'Southern Cross Air', '#e40000', '#ef4444', null],
  ['SNS', 'Sunrise Air', 'Sunrise', '#f8fafc', '#ef4444', null],
  ['SML', 'Saimaa Air', 'Saimaa Air', '#0b1560', '#60a5fa', null],
  ['TZM', 'Tasman Wing', 'Tasman', '#0f172a', '#94a3b8', null],
  ['LVT', 'Levant Air', 'Levant', '#1f2937', '#d4af37', null],
  ['ATS', 'Atlas Airway', 'Atlasway', '#c1272d', '#ef4444', null],
  ['AZT', 'Azteca Air', 'Azteca Air', '#0b2343', '#3b82f6', null],
  ['PRL', 'Pearl Gulf', 'Pearlgulf', '#5c0632', '#be185d', null],
  ['DZN', 'Dune Air', 'Dune', '#6b4e16', '#d97706', null],
  ['VLR', 'Valoire Air', 'Valoire', '#f8fafc', '#3b82f6', 'B'],
  ['NLD', 'NorthSea Air', 'NLD', '#0e8fc7', '#38bdf8', 'A'],
  ['SFA', 'Sands Air', 'Sands Air', '#10542c', '#22c55e', null],
  ['HNV', 'HanRiver Air', 'Hanriver', '#006eb6', '#38bdf8', null],
  ['SLN', 'Sunda Air', 'Sunda', '#002b7f', '#3b82f6', null],
  ['SLG', 'SunHop', 'SunHop', '#ffcc00', '#facc15', null],
  ['KWT', 'Bay Reef Air', 'Baygulf', '#005b96', '#38bdf8', null],
  ['RFF', 'Reef Air', 'Reef Air', '#a47e3b', '#f59e0b', null],
  ['MUS', 'Muscatine Air', 'Muscatine Air', '#007a78', '#14b8a6', null],
  ['ORH', 'Orient Sky', 'Orient Sky', '#f8fafc', '#ef4444', null],
  ['MDN', 'MedStar Air', 'Medstar', '#0038b8', '#3b82f6', null],
  ['SVN', 'Savanna Air', 'Savanna', '#bb0000', '#ef4444', null],
  ['HLI', 'Estuary Heli', 'Estuary', '#d97706', '#f59e0b', 'R'],
  ['CHX', 'Alder Executive', 'Exec', '#0f172a', '#38bdf8', 'R'],
]

// Active ADLER carriers without a custom entry in AIRLINE_LIVERIES (use fallback livery)
export const ADLER_EXTRA_CARRIERS: readonly [string, string, string][] = [
  ['FRT', 'FreightLine', 'F'],
  ['SLV', 'SilverWing Jets', 'R'],
]

// [type, wake, spanM, lengthM, vappKt, vrKt, climbFpm, reqRunwayM, xwindKt, kind]
export const AIRCRAFT_DIRECTORY: readonly [string, string, number, number, number, number, number, number, number, string][] = [
  ['A319', 'M', 34.1, 33.8, 127, 136, 2650, 1570, 35, 'Narrowbody'],
  ['A320', 'M', 35.8, 37.6, 133, 139, 2500, 1690, 35, 'Narrowbody'],
  ['A20N', 'M', 35.8, 37.6, 132, 138, 2550, 1650, 35, 'Narrowbody'],
  ['A321', 'M', 35.8, 44.5, 138, 146, 2300, 1850, 35, 'Narrowbody'],
  ['A21N', 'M', 35.8, 44.5, 137, 145, 2350, 1820, 35, 'Narrowbody'],
  ['B738', 'M', 35.8, 39.5, 137, 143, 2450, 1710, 33, 'Narrowbody'],
  ['B38M', 'M', 35.9, 39.5, 136, 142, 2500, 1690, 33, 'Narrowbody'],
  ['B739', 'M', 35.8, 42.1, 140, 148, 2300, 1890, 33, 'Narrowbody'],
  ['B752', 'M', 38.1, 47.3, 136, 145, 2780, 1680, 35, 'Narrowbody'],
  ['A333', 'H', 60.3, 63.7, 140, 150, 1950, 2280, 36, 'Widebody'],
  ['A339', 'H', 64.0, 63.7, 139, 149, 2020, 2260, 36, 'Widebody'],
  ['A346', 'H', 63.5, 75.4, 147, 157, 1750, 2650, 36, 'Widebody'],
  ['A359', 'H', 64.8, 66.8, 138, 151, 2090, 2340, 36, 'Widebody'],
  ['A35K', 'H', 64.8, 73.8, 143, 154, 2020, 2480, 36, 'Widebody'],
  ['B744', 'H', 64.4, 70.7, 148, 158, 1760, 2680, 36, 'Widebody'],
  ['B748', 'H', 68.4, 76.3, 150, 160, 1740, 2750, 36, 'Widebody'],
  ['B763', 'H', 47.6, 54.9, 138, 148, 2150, 2180, 36, 'Widebody'],
  ['B772', 'H', 60.9, 63.7, 142, 150, 1950, 2360, 38, 'Widebody'],
  ['B77W', 'H', 64.8, 73.9, 149, 157, 1820, 2500, 38, 'Widebody'],
  ['B788', 'H', 60.1, 56.7, 136, 147, 2180, 2240, 36, 'Widebody'],
  ['B789', 'H', 60.1, 62.8, 139, 151, 2100, 2400, 36, 'Widebody'],
  ['B78X', 'H', 60.1, 68.3, 142, 153, 2020, 2480, 36, 'Widebody'],
  ['A388', 'J', 79.8, 72.7, 146, 156, 1720, 2770, 35, 'Super'],
  ['E190', 'M', 28.7, 36.2, 125, 131, 2480, 1470, 31, 'Regional'],
  ['E75L', 'M', 28.7, 31.7, 124, 128, 2520, 1430, 31, 'Regional'],
  ['CRJ9', 'M', 24.9, 36.4, 130, 132, 2380, 1510, 30, 'Regional'],
  ['DH8D', 'M', 28.4, 32.8, 119, 117, 1760, 1270, 25, 'Turboprop'],
  ['AT76', 'M', 27.1, 27.2, 115, 113, 1580, 1180, 25, 'Turboprop'],
  ['C56X', 'M', 17.2, 16.0, 110, 112, 2900, 1150, 25, 'Bizjet'],
  ['C510', 'L', 13.2, 12.4, 101, 101, 2200, 1030, 25, 'Bizjet'],
  ['C172', 'L', 11.0, 8.3, 65, 60, 700, 420, 15, 'GA'],
  ['H135', 'L', 10.2, 12.2, 55, 40, 1450, 220, 25, 'Helicopter'],
  ['AW139', 'L', 13.8, 16.6, 65, 46, 1650, 260, 30, 'Helicopter'],
  ['S92', 'M', 17.2, 20.9, 72, 52, 1550, 310, 30, 'Helicopter'],
]

export const SITE_METADATA = {
  appName: 'Fly From ADLER',
  airportName: 'Alder Island International Airport (ADLER)',
  developerName: 'ProdiGiniX Solutions (Not Registered anywhere)',
  contactName: 'Gautam Bansal',
  contactEmail: 'Gautam.Bansal@warwick.ac.uk',
  repositoryUrl: 'https://github.com/gautam7-github/FlyFromAdler-BrowserGame',
  licenseSpdx: 'MIT',
  hostingProvider: 'Vercel',
  hostingPrivacyUrl: 'https://vercel.com/legal/privacy-policy',
  effectiveDate: '2026-12-26',
  jurisdiction: 'United Kingdom',
} as const

export const LOCAL_STORAGE_INVENTORY: readonly StorageEntry[] = [
  {
    key: 'tower.1.prefs',
    purpose: 'Display theme, contrast, taxiway labels, landside toggle, audio mute, voice synthesis, tutorial flag, and airfield light levels.',
    retention: 'Until cleared by you or browser site data removal.',
    category: 'Functional preference',
  },
  {
    key: 'tower.1.last',
    purpose: 'Last launch setup (mode, duration, difficulty, weather preset, traffic, seed).',
    retention: 'Overwritten when starting a new shift.',
    category: 'Functional preference',
  },
  {
    key: 'tower.1.history',
    purpose: 'Up to 50 completed shift summaries (score, safety, duration, movements, grade, seed).',
    retention: 'Rolling cap of 50 entries on this device.',
    category: 'Local gameplay state',
  },
  {
    key: 'tower.1.savedShift (legacy)',
    purpose: 'Older plaintext save slot automatically migrated into encrypted IndexedDB storage and deleted once migrated.',
    retention: 'Deleted automatically on migration or discard.',
    category: 'Legacy migration only',
  },
  {
    key: 'IndexedDB: fly-from-adler-secure-saves',
    purpose: 'Stores your active shift snapshot encrypted with AES-256-GCM using a non-extractable per-origin Web Crypto key.',
    retention: 'Replaced on next save or wiped when clearing local data.',
    category: 'Encrypted local gameplay state',
  },
  {
    key: 'tower.1.layout.v5',
    purpose: 'Workspace pane widths, bottom dock height, icon rail toggle, and left menu toggle.',
    retention: 'Updated as you resize or toggle panels.',
    category: 'Functional preference',
  },
  {
    key: 'tower.1.workspace.strips',
    purpose: 'Extra workspace panels added to the left pane, including optional free-text scratchpad notes.',
    retention: 'Stored locally until removed or cleared.',
    category: 'User-entered local state',
  },
]

export const URL_PARAM_GROUPS: readonly UrlParamGroup[] = [
  {
    keys: 'mode, dur, diff, wx, seed, night, emg, maint, traffic',
    purpose: 'Launch configuration shared in the address bar via history.replaceState.',
  },
  {
    keys: 'view, desk, dock, mtab, dtab, sf, ramp, ch',
    purpose: 'Active display view, controller role, dock tab, strip filter, and radio channel.',
  },
  {
    keys: 'tk, tw, tm, tz, tl, tsort, tp',
    purpose: 'Timetable movement filter, window, milestone mode, timezone, timeline toggle, sort, and page.',
  },
  {
    keys: 'sq, tq',
    purpose: 'Search text typed into the strip filter or timetable filter (up to 64 characters).',
    note: 'Query strings can appear in browser history, shared links, and hosting provider server logs. Avoid typing personal information into filter boxes.',
  },
  {
    keys: 'performance',
    purpose: 'Optional debug flag enabling the local frame-budget panel.',
  },
]

export const RUNTIME_FLOW_STEPS: readonly ArchitectureItem[] = [
  {
    name: 'Browser entry',
    role: 'Renders boot skeleton, initializes Rapier2D WASM with no-op fallback, mounts React 19 UI.',
    source: 'src/pages/home/index.html, src/main.tsx',
  },
  {
    name: 'Controller facade',
    role: 'Parses ATC commands, manages preferences, URL state, localStorage persistence, audio, and debounced saves.',
    source: 'src/controller/core.ts, urlState.ts, audio/vhf-radio.ts',
  },
  {
    name: 'Simulation kernel',
    role: 'DOM-free deterministic tick engine using AirportBrain, seeded PRNG, and FNV-1a hashes for reproducible rewind and replay.',
    source: 'src/model/index.ts, src/model/brain/index.ts',
  },
  {
    name: 'Read-only render',
    role: 'HiDPI 2D canvas drawing airfield, aircraft, ground vehicles, people, lighting, and radar trails without mutating SimState.',
    source: 'src/view/canvas/Scope.tsx, svg-atlas.ts',
  },
]

export const LIVE_ENGINES: readonly ArchitectureItem[] = [
  {
    name: 'AirspaceEngine',
    role: 'Arrivals, departures, approach sequencing, go-arounds, and climb-outs.',
    source: 'src/model/engines/airspace/index.ts, arrivals-engine.ts, departures-engine.ts',
  },
  {
    name: 'GateEngine',
    role: 'Stand compatibility, telescoping jetbridge articulation, and turnaround state.',
    source: 'src/model/engines/gate/index.ts, jetbridge-sub-engine.ts',
  },
  {
    name: 'SurfaceDomainEngine',
    role: 'Runway occupancy, taxi routing, curved fillets, pushback locks, and GSE dispatch.',
    source: 'src/model/engines/surface/index.ts, surface-engine.ts, gse-engine.ts',
  },
  {
    name: 'EnvironmentEngine',
    role: 'Weather instruments, wind gusts, LVP state, and runway configuration flips.',
    source: 'src/model/engines/environment/index.ts, weather-engine.ts',
  },
  {
    name: 'ControlAndSafetyEngine',
    role: 'Command execution, VHF queue, readback checks, wake/separation, and shift scoring.',
    source: 'src/model/engines/control/index.ts, comms-engine.ts, safety-engine.ts, session-engine.ts',
  },
  {
    name: 'PhysicsWorld (Rapier2D WASM)',
    role: 'Zero-gravity 60 Hz rigid-body collision layer synced for ground vehicles with graceful no-op fallback.',
    source: 'src/model/brain/physics-world.ts',
  },
  {
    name: 'TCAS II v7.1 & PlaneBrain',
    role: '4 Hz pilot brain issuing advisory TA/RA vertical commands (rotorcraft TA-only) with reaction delays.',
    source: 'src/model/brain/plane-brain.ts, src/model/brain/tcas.ts',
  },
  {
    name: 'Arrival Queue & GSE/People Pools',
    role: '1 Hz FIFO/hybrid arrival queue (excluding rotorcraft), Pure Pursuit/Ackermann GSE kinematics, and typed-array people pool (MAX_PEOPLE = 2000).',
    source: 'src/model/ops/arrival-queue.ts, src/model/surface/gse-physics.ts, people-flow.ts',
  },
  {
    name: 'Directly wired IGOM helpers',
    role: 'Flight deck flow, IGOM turnaround phases, winter de-icing, and VDGS docking logic called directly from active engines.',
    source: 'src/model/engines/01-airspace/flight-deck-flow-sub.ts, 03-gate-turnaround/, 08-airfield-integrity/',
  },
  {
    name: 'Client flight-trace engine',
    role: 'Read-only trajectory ring buffer (up to 240 samples per aircraft) rendered on the radar scope; isolated outside EngineRegistry.',
    source: 'src/model/engines/flight-trace-engine.ts',
  },
]

export const QUALITY_GATES: readonly QualityGateInfo[] = [
  { gate: 'sim-dom-free', enforces: 'No window, document, localStorage, navigator, or React inside src/model/.' },
  { gate: 'sim-deterministic', enforces: 'No Math.random(), Date.now(), or new Date() inside src/model/.' },
  { gate: 'render-read-only', enforces: 'No mutating sim calls inside src/view/canvas/.' },
  { gate: 'sim-monolith-cap', enforces: 'Prevents src/model/index.ts from growing beyond its thin facade.' },
  { gate: 'airport-validation', enforces: 'Declarative ADLER graph validation (runway ends, nodes, directed edges).' },
  { gate: 'mece-isolation', enforces: 'Zero cross-domain imports, read-only orchestrators, and isolated flight-trace engine.' },
]

export const FICTIONAL_DISCLAIMER = {
  summary:
    'All airlines, callsigns, liveries, tail graphics, schedules, and airport operations in Fly From ADLER are fictional and created for software engineering demonstration and entertainment only. No real-world airline endorses, sponsors, or is affiliated with this game.',
  airportNote:
    'Alder Island International Airport (ADLER) is a fictional island airport. It is not a real aerodrome and must never be used for real-world flight planning, navigation, pilot training, or air traffic control.',
  aircraftNote:
    'All aircraft display codes and manufacturer names (such as AV20 or BR7W) are fictional. Internal simulation keys remain legacy performance references for physics calculations and imply zero manufacturer endorsement.',
  legacyNote:
    'Older internal repository filenames, asset IDs, comments, and alliance labels still contain legacy inspiration terms from early prototypes. They are not active real-world airline brands in the live ADLER roster.',
} as const

export const LEGAL_NOTICE_DISCLAIMER =
  'This notice describes the actual technical behavior of this open-source browser game. It is provided for transparency under UK data protection law and is not formal legal advice.'
