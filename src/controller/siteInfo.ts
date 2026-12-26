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

export const SITE_INVENTORY = {
  svgAssets: 700,
  fictionalLiveries: 53,
  alderCarriers: 12,
  meceDomains: 13,
  meceSubEngines: 53,
  meceByRate: { '60': 12, '4': 11, '1': 18, EVENT: 12 },
  orchestrators: 6,
} as const

export const SITE_METADATA = {
  appName: 'Fly from ALDER',
  airportName: 'Adler Island International Airport (ALDER)',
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
    key: 'tower.1.savedShift',
    purpose: 'Manual and 5-minute autosave shift snapshot so you can resume after closing the tab.',
    retention: 'Replaced on next save or deleted on discard.',
    category: 'Local gameplay state',
  },
  {
    key: 'tower.1.layout.v4',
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
    source: 'index.html, src/main.tsx',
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
  { gate: 'airport-validation', enforces: 'Declarative ALDER graph validation (runway ends, nodes, directed edges).' },
  { gate: 'mece-isolation', enforces: 'Zero cross-domain imports, read-only orchestrators, and isolated flight-trace engine.' },
]

export const FICTIONAL_DISCLAIMER = {
  summary:
    'All airlines, callsigns, liveries, tail graphics, schedules, and airport operations in Fly from ALDER are fictional and created for software engineering demonstration and entertainment only. No real-world airline endorses, sponsors, or is affiliated with this game.',
  airportNote:
    'Adler Island International Airport (ALDER) is a fictional island airport. It is not a real aerodrome and must never be used for real-world flight planning, navigation, pilot training, or air traffic control.',
  aircraftNote:
    'Standard ICAO aircraft type designators (such as A320 or B77W) appear solely as descriptive performance references for physics simulation and imply zero manufacturer endorsement.',
  legacyNote:
    'Older internal repository filenames, asset IDs, comments, and alliance labels still contain legacy inspiration terms from early prototypes. They are not active real-world airline brands in the live ALDER roster.',
} as const

export const LEGAL_NOTICE_DISCLAIMER =
  'This notice describes the actual technical behavior of this open-source browser game. It is provided for transparency under UK data protection law and is not formal legal advice.'
