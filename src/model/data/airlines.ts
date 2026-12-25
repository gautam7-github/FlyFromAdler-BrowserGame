/**
 * Canonical Fictional Airline & Livery Registry.
 * Original fictional carriers inspired by regional hub airlines (zero real-world trademarks).
 * Shared strictly read-only across Model (schedule/ops) and View (aircraft canvas + HUD badges).
 */

export interface AirlineLivery {
  icao: string
  name: string
  radioCallsign: string
  fuselage: string
  belly: string
  wing: string
  tail: string
  tailAccent: string
  engine: string
  engineLip?: string
  wingtip?: string
  cheatline?: string
  crownStripe?: string
  aftWrap?: string
  aftStyle?: 'WRAP' | 'SWEEP' | 'CHEVRON' | 'FACETS'
  raccoonMask?: boolean
  accent: string
}

export const AIRLINE_LIVERIES: Record<string, AirlineLivery> = {
  // ── Terminal 5 ────────────────────────────────────────────────────────────
  ALB: { icao: 'ALB', name: 'Albion Airways', radioCallsign: 'Albion', fuselage: '#f8fafc', belly: '#132d4f', wing: '#c9d4df', tail: '#132d4f', tailAccent: '#dc2626', engine: '#f1f5f9', engineLip: '#132d4f', wingtip: '#132d4f', cheatline: '#dc2626', crownStripe: '#132d4f', accent: '#3b82f6' },
  ALX: { icao: 'ALX', name: 'Albion Shuttle', radioCallsign: 'Albion Shuttle', fuselage: '#f8fafc', belly: '#132d4f', wing: '#c9d4df', tail: '#132d4f', tailAccent: '#dc2626', engine: '#f1f5f9', engineLip: '#132d4f', wingtip: '#132d4f', cheatline: '#dc2626', crownStripe: '#132d4f', accent: '#3b82f6' },
  SLS: { icao: 'SLS', name: 'Solis Air', radioCallsign: 'Solis Air', fuselage: '#f8fafc', belly: '#c8102e', wing: '#cfd8e3', tail: '#c8102e', tailAccent: '#f5b800', engine: '#f8fafc', engineLip: '#c8102e', wingtip: '#c8102e', cheatline: '#f5b800', aftWrap: '#c8102e', aftStyle: 'CHEVRON', accent: '#ef4444' },

  // ── Terminal 2 (The Queen's Terminal) ─────────────────────────────────────
  RHD: { icao: 'RHD', name: 'RheinAir', radioCallsign: 'RheinAir', fuselage: '#f8fafc', belly: '#0b2259', wing: '#cdd6e0', tail: '#0b2259', tailAccent: '#f8fafc', engine: '#0b2259', engineLip: '#e2e8f0', wingtip: '#0b2259', crownStripe: '#0b2259', aftWrap: '#0b2259', aftStyle: 'SWEEP', accent: '#facc15' },
  CRS: { icao: 'CRS', name: 'Crestline Air', radioCallsign: 'Crestline', fuselage: '#f8fafc', belly: '#002244', wing: '#cfd8e3', tail: '#0033a0', tailAccent: '#38bdf8', engine: '#0033a0', engineLip: '#cbd5e1', wingtip: '#0033a0', cheatline: '#005daa', crownStripe: '#0033a0', accent: '#38bdf8' },
  CLV: { icao: 'CLV', name: 'Clover Air', radioCallsign: 'Clover', fuselage: '#f8fafc', belly: '#0c6b58', wing: '#d0dae3', tail: '#0c6b58', tailAccent: '#e2e8f0', engine: '#0c6b58', engineLip: '#e2e8f0', wingtip: '#0c6b58', cheatline: '#008c7a', crownStripe: '#0c6b58', aftWrap: '#0c6b58', aftStyle: 'SWEEP', accent: '#10b981' },
  ALP: { icao: 'ALP', name: 'AlpineAir', radioCallsign: 'Alpine', fuselage: '#f8fafc', belly: '#dc2626', wing: '#d0d9e2', tail: '#d52b1e', tailAccent: '#ffffff', engine: '#f8fafc', engineLip: '#d52b1e', wingtip: '#d52b1e', crownStripe: '#d52b1e', accent: '#ef4444' },
  NRD: { icao: 'NRD', name: 'NordicLink', radioCallsign: 'NordicLink', fuselage: '#dde3ea', belly: '#163268', wing: '#c9d3de', tail: '#163268', tailAccent: '#f8fafc', engine: '#163268', engineLip: '#cbd5e1', wingtip: '#163268', aftWrap: '#163268', aftStyle: 'SWEEP', crownStripe: '#163268', accent: '#60a5fa' },
  MPL: { icao: 'MPL', name: 'MapleJet', radioCallsign: 'MapleJet', fuselage: '#f8fafc', belly: '#111827', wing: '#cfd8e3', tail: '#111827', tailAccent: '#d80621', engine: '#111827', engineLip: '#cbd5e1', wingtip: '#d80621', cheatline: '#d80621', raccoonMask: true, crownStripe: '#111827', accent: '#ef4444' },
  STR: { icao: 'STR', name: 'Straits Air', radioCallsign: 'Straits', fuselage: '#f8fafc', belly: '#0c2340', wing: '#cfd8e3', tail: '#0c2340', tailAccent: '#d4a017', engine: '#f8fafc', engineLip: '#d4a017', wingtip: '#0c2340', cheatline: '#d4a017', crownStripe: '#0c2340', accent: '#eab308' },
  BSP: { icao: 'BSP', name: 'Bosphorus Air', radioCallsign: 'Bosphorus', fuselage: '#f8fafc', belly: '#c70a0c', wing: '#cfd8e3', tail: '#c70a0c', tailAccent: '#ffffff', engine: '#f8fafc', engineLip: '#c70a0c', wingtip: '#c70a0c', cheatline: '#c70a0c', crownStripe: '#c70a0c', accent: '#ef4444' },
  DKN: { icao: 'DKN', name: 'Deccan Airways', radioCallsign: 'Deccan', fuselage: '#f8fafc', belly: '#9b1c2e', wing: '#cfd8e3', tail: '#9b1c2e', tailAccent: '#d4af37', engine: '#9b1c2e', engineLip: '#d4af37', wingtip: '#9b1c2e', cheatline: '#d4af37', aftWrap: '#581c46', aftStyle: 'SWEEP', accent: '#f59e0b' },
  NPN: { icao: 'NPN', name: 'Pacific Crest Air', radioCallsign: 'Pacific Crest', fuselage: '#f8fafc', belly: '#00469b', wing: '#cfd8e3', tail: '#00469b', tailAccent: '#38bdf8', engine: '#00469b', engineLip: '#cbd5e1', wingtip: '#00469b', cheatline: '#38bdf8', crownStripe: '#00469b', accent: '#3b82f6' },
  SYM: { icao: 'SYM', name: 'Siam Wing', radioCallsign: 'Siamwing', fuselage: '#f8fafc', belly: '#5b216b', wing: '#cfd8e3', tail: '#4b1a62', tailAccent: '#d946ef', engine: '#5b216b', engineLip: '#eab308', wingtip: '#5b216b', cheatline: '#eab308', aftWrap: '#4b1a62', aftStyle: 'SWEEP', accent: '#a855f7' },
  ATN: { icao: 'ATN', name: 'Tagus Air', radioCallsign: 'Tagus', fuselage: '#f8fafc', belly: '#00843d', wing: '#cfd8e3', tail: '#da291c', tailAccent: '#00843d', engine: '#00843d', engineLip: '#e2e8f0', wingtip: '#da291c', crownStripe: '#00843d', accent: '#22c55e' },
  DNB: { icao: 'DNB', name: 'Danube Air', radioCallsign: 'Danube', fuselage: '#f8fafc', belly: '#d81e05', wing: '#cfd8e3', tail: '#d81e05', tailAccent: '#ffffff', engine: '#d81e05', engineLip: '#e2e8f0', wingtip: '#d81e05', aftWrap: '#d81e05', aftStyle: 'CHEVRON', accent: '#ef4444' },
  FMS: { icao: 'FMS', name: 'Formosa Air', radioCallsign: 'Formosa', fuselage: '#f8fafc', belly: '#006f45', wing: '#cfd8e3', tail: '#006f45', tailAccent: '#f97316', engine: '#006f45', engineLip: '#e2e8f0', wingtip: '#f97316', cheatline: '#f97316', crownStripe: '#006f45', accent: '#22c55e' },
  HGH: { icao: 'HGH', name: 'Highland Africa Air', radioCallsign: 'Highland', fuselage: '#f8fafc', belly: '#078930', wing: '#cfd8e3', tail: '#078930', tailAccent: '#fcdd09', engine: '#f8fafc', engineLip: '#078930', wingtip: '#da121a', cheatline: '#fcdd09', aftWrap: '#078930', aftStyle: 'CHEVRON', accent: '#22c55e' },
  VST: { icao: 'VST', name: 'Vistula Air', radioCallsign: 'Vistula', fuselage: '#f8fafc', belly: '#10316b', wing: '#cfd8e3', tail: '#10316b', tailAccent: '#e2e8f0', engine: '#f8fafc', engineLip: '#10316b', wingtip: '#10316b', crownStripe: '#10316b', accent: '#3b82f6' },
  GLC: { icao: 'GLC', name: 'Glacier Air', radioCallsign: 'Glacier', fuselage: '#f8fafc', belly: '#02529c', wing: '#cfd8e3', tail: '#02529c', tailAccent: '#facc15', engine: '#02529c', engineLip: '#cbd5e1', wingtip: '#38bdf8', aftWrap: '#02529c', aftStyle: 'SWEEP', accent: '#38bdf8' },
  AZR: { icao: 'AZR', name: 'AzureHop', radioCallsign: 'AzureHop', fuselage: '#f8fafc', belly: '#00205b', wing: '#cfd8e3', tail: '#003876', tailAccent: '#38bdf8', engine: '#00205b', engineLip: '#38bdf8', wingtip: '#003876', crownStripe: '#003876', accent: '#38bdf8' },
  CRG: { icao: 'CRG', name: 'Cairn Air', radioCallsign: 'Cairn', fuselage: '#f8fafc', belly: '#b91c1c', wing: '#cfd8e3', tail: '#991b1b', tailAccent: '#1e293b', engine: '#f8fafc', engineLip: '#991b1b', wingtip: '#991b1b', cheatline: '#1e293b', accent: '#ef4444' },
  NLA: { icao: 'NLA', name: 'NileWing', radioCallsign: 'Nilewing', fuselage: '#f1f5f9', belly: '#1a2d5c', wing: '#cfd8e3', tail: '#1a2d5c', tailAccent: '#38bdf8', engine: '#1a2d5c', engineLip: '#cbd5e1', wingtip: '#1a2d5c', cheatline: '#38bdf8', accent: '#3b82f6' },
  SRL: { icao: 'SRL', name: 'Pearl South Air', radioCallsign: 'Pearl South Air', fuselage: '#f8fafc', belly: '#0072ce', wing: '#cfd8e3', tail: '#0072ce', tailAccent: '#ef4444', engine: '#0072ce', engineLip: '#e2e8f0', wingtip: '#0072ce', accent: '#38bdf8' },
  MRD: { icao: 'MRD', name: 'EastHorizon Air', radioCallsign: 'EastHorizon Air', fuselage: '#f8fafc', belly: '#1d4ed8', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#dc2626', engine: '#f8fafc', engineLip: '#dc2626', wingtip: '#dc2626', cheatline: '#1d4ed8', accent: '#ef4444' },

  // ── Terminal 3 ────────────────────────────────────────────────────────────
  SCR: { icao: 'SCR', name: 'Scarlet Air', radioCallsign: 'Scarlet', fuselage: '#f8fafc', belly: '#b50938', wing: '#cfd8e3', tail: '#b50938', tailAccent: '#e2e8f0', engine: '#b50938', engineLip: '#e2e8f0', wingtip: '#b50938', aftWrap: '#b50938', aftStyle: 'SWEEP', crownStripe: '#b50938', accent: '#f43f5e' },
  LBR: { icao: 'LBR', name: 'Liberty Air', radioCallsign: 'Liberty', fuselage: '#d5dde6', belly: '#94a3b8', wing: '#bfc9d4', tail: '#1a2d5c', tailAccent: '#d22630', engine: '#cbd5e1', engineLip: '#94a3b8', wingtip: '#d22630', cheatline: '#d22630', aftWrap: '#1a2d5c', aftStyle: 'CHEVRON', accent: '#60a5fa' },
  TRN: { icao: 'TRN', name: 'TransMeridian', radioCallsign: 'Meridian', fuselage: '#f8fafc', belly: '#1a2d5c', wing: '#cfd8e3', tail: '#1a2d5c', tailAccent: '#e01933', engine: '#1a2d5c', engineLip: '#cbd5e1', wingtip: '#1a2d5c', crownStripe: '#1a2d5c', aftWrap: '#1a2d5c', aftStyle: 'SWEEP', accent: '#ef4444' },
  CRN: { icao: 'CRN', name: 'Crown Gulf', radioCallsign: 'Crown Gulf', fuselage: '#ffffff', belly: '#d4af37', wing: '#d3dce6', tail: '#7f1d32', tailAccent: '#007a3d', engine: '#f8fafc', engineLip: '#d4af37', wingtip: '#7f1d32', cheatline: '#d4af37', crownStripe: '#d4af37', accent: '#eab308' },
  HRB: { icao: 'HRB', name: 'Harbour Air', radioCallsign: 'Harbour', fuselage: '#f8fafc', belly: '#006564', wing: '#cfd8e3', tail: '#006564', tailAccent: '#e2e8f0', engine: '#006564', engineLip: '#e2e8f0', wingtip: '#006564', cheatline: '#008c87', crownStripe: '#006564', accent: '#14b8a6' },
  SXR: { icao: 'SXR', name: 'Southern Cross Air', radioCallsign: 'Southern Cross Air', fuselage: '#ffffff', belly: '#e40000', wing: '#d0d9e2', tail: '#e40000', tailAccent: '#ffffff', engine: '#f8fafc', engineLip: '#e40000', wingtip: '#e40000', aftWrap: '#e40000', aftStyle: 'SWEEP', crownStripe: '#e40000', accent: '#ef4444' },
  SNS: { icao: 'SNS', name: 'Sunrise Air', radioCallsign: 'Sunrise', fuselage: '#ffffff', belly: '#e2e8f0', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#d91c24', engine: '#f8fafc', engineLip: '#d91c24', wingtip: '#d91c24', cheatline: '#d91c24', accent: '#ef4444' },
  SML: { icao: 'SML', name: 'Saimaa Air', radioCallsign: 'Saimaa Air', fuselage: '#ffffff', belly: '#0b1560', wing: '#d3dce6', tail: '#0b1560', tailAccent: '#f8fafc', engine: '#f8fafc', engineLip: '#0b1560', wingtip: '#0b1560', crownStripe: '#0b1560', accent: '#60a5fa' },
  TZM: { icao: 'TZM', name: 'Tasman Wing', radioCallsign: 'Tasman', fuselage: '#f8fafc', belly: '#111827', wing: '#cfd8e3', tail: '#0f172a', tailAccent: '#f8fafc', engine: '#0f172a', engineLip: '#cbd5e1', wingtip: '#0f172a', aftWrap: '#0f172a', aftStyle: 'SWEEP', crownStripe: '#0f172a', accent: '#94a3b8' },
  LVT: { icao: 'LVT', name: 'Levant Air', radioCallsign: 'Levant', fuselage: '#3a424d', belly: '#1e242b', wing: '#9aa5b1', tail: '#1f2937', tailAccent: '#dc2626', engine: '#334155', engineLip: '#d4af37', wingtip: '#d4af37', cheatline: '#d4af37', accent: '#d4af37' },
  ATS: { icao: 'ATS', name: 'Atlas Airway', radioCallsign: 'Atlasway', fuselage: '#f8fafc', belly: '#c1272d', wing: '#cfd8e3', tail: '#c1272d', tailAccent: '#006233', engine: '#f8fafc', engineLip: '#c1272d', wingtip: '#006233', cheatline: '#c1272d', accent: '#ef4444' },
  AZT: { icao: 'AZT', name: 'Azteca Air', radioCallsign: 'Azteca Air', fuselage: '#f8fafc', belly: '#0b2343', wing: '#cfd8e3', tail: '#0b2343', tailAccent: '#e11d48', engine: '#0b2343', engineLip: '#cbd5e1', wingtip: '#e11d48', aftWrap: '#0b2343', aftStyle: 'SWEEP', accent: '#3b82f6' },

  // ── Terminal 4 ────────────────────────────────────────────────────────────
  PRL: { icao: 'PRL', name: 'Pearl Gulf', radioCallsign: 'Pearlgulf', fuselage: '#e8edf2', belly: '#5c0632', wing: '#c7d2de', tail: '#5c0632', tailAccent: '#f1f5f9', engine: '#5c0632', engineLip: '#cbd5e1', wingtip: '#5c0632', aftWrap: '#5c0632', aftStyle: 'SWEEP', crownStripe: '#5c0632', accent: '#be185d' },
  DZN: { icao: 'DZN', name: 'Dune Air', radioCallsign: 'Dune', fuselage: '#f5efe6', belly: '#8c6d2c', wing: '#d6cfc2', tail: '#6b4e16', tailAccent: '#e5c158', engine: '#8c6d2c', engineLip: '#e5c158', wingtip: '#8c6d2c', aftWrap: '#8c6d2c', aftStyle: 'FACETS', crownStripe: '#b8943e', accent: '#d97706' },
  VLR: { icao: 'VLR', name: 'Valoire Air', radioCallsign: 'Valoire', fuselage: '#ffffff', belly: '#102b5e', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#e11d48', engine: '#f8fafc', engineLip: '#e11d48', wingtip: '#102b5e', cheatline: '#102b5e', crownStripe: '#102b5e', accent: '#3b82f6' },
  NLD: { icao: 'NLD', name: 'NorthSea Air', radioCallsign: 'NLD', fuselage: '#0e8fc7', belly: '#f1f5f9', wing: '#cdd6e0', tail: '#0e8fc7', tailAccent: '#ffffff', engine: '#0e8fc7', engineLip: '#e2e8f0', wingtip: '#0e8fc7', cheatline: '#003b73', crownStripe: '#003b73', accent: '#38bdf8' },
  SFA: { icao: 'SFA', name: 'Sands Air', radioCallsign: 'Sands Air', fuselage: '#f5f0e4', belly: '#10542c', wing: '#d2cfc5', tail: '#10542c', tailAccent: '#d4af37', engine: '#10542c', engineLip: '#d4af37', wingtip: '#10542c', cheatline: '#d4af37', crownStripe: '#10542c', accent: '#22c55e' },
  HNV: { icao: 'HNV', name: 'HanRiver Air', radioCallsign: 'Hanriver', fuselage: '#67c2e8', belly: '#e2e8f0', wing: '#cbd5e1', tail: '#006eb6', tailAccent: '#ef4444', engine: '#67c2e8', engineLip: '#e2e8f0', wingtip: '#006eb6', cheatline: '#006eb6', accent: '#38bdf8' },
  SLN: { icao: 'SLN', name: 'Sunda Air', radioCallsign: 'Sunda', fuselage: '#f8fafc', belly: '#002b7f', wing: '#cfd8e3', tail: '#002b7f', tailAccent: '#e4002b', engine: '#002b7f', engineLip: '#e2e8f0', wingtip: '#e4002b', cheatline: '#e4002b', aftWrap: '#002b7f', aftStyle: 'SWEEP', accent: '#3b82f6' },
  SLG: { icao: 'SLG', name: 'SunHop', radioCallsign: 'SunHop', fuselage: '#f8fafc', belly: '#ffcc00', wing: '#cfd8e3', tail: '#ffcc00', tailAccent: '#4b5563', engine: '#ffcc00', engineLip: '#4b5563', wingtip: '#ffcc00', accent: '#facc15' },
  KWT: { icao: 'KWT', name: 'Bay Reef Air', radioCallsign: 'Baygulf', fuselage: '#f8fafc', belly: '#005b96', wing: '#cfd8e3', tail: '#005b96', tailAccent: '#38bdf8', engine: '#005b96', engineLip: '#cbd5e1', wingtip: '#005b96', aftWrap: '#005b96', aftStyle: 'SWEEP', accent: '#38bdf8' },
  RFF: { icao: 'RFF', name: 'Reef Air', radioCallsign: 'Reef Air', fuselage: '#f8fafc', belly: '#a47e3b', wing: '#cfd8e3', tail: '#a47e3b', tailAccent: '#fde047', engine: '#a47e3b', engineLip: '#fde047', wingtip: '#a47e3b', cheatline: '#a47e3b', accent: '#f59e0b' },
  MUS: { icao: 'MUS', name: 'Muscatine Air', radioCallsign: 'Muscatine Air', fuselage: '#f8fafc', belly: '#007a78', wing: '#cfd8e3', tail: '#007a78', tailAccent: '#d4af37', engine: '#007a78', engineLip: '#d4af37', wingtip: '#007a78', cheatline: '#d4af37', aftWrap: '#007a78', aftStyle: 'SWEEP', accent: '#14b8a6' },
  ORH: { icao: 'ORH', name: 'Orient Sky', radioCallsign: 'Orient Sky', fuselage: '#f8fafc', belly: '#e60012', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#e60012', engine: '#f8fafc', engineLip: '#e60012', wingtip: '#003e7e', cheatline: '#003e7e', accent: '#ef4444' },
  MDN: { icao: 'MDN', name: 'MedStar Air', radioCallsign: 'Medstar', fuselage: '#f8fafc', belly: '#0038b8', wing: '#cfd8e3', tail: '#0038b8', tailAccent: '#38bdf8', engine: '#f8fafc', engineLip: '#0038b8', wingtip: '#0038b8', cheatline: '#38bdf8', accent: '#3b82f6' },
  SVN: { icao: 'SVN', name: 'Savanna Air', radioCallsign: 'Savanna', fuselage: '#f8fafc', belly: '#bb0000', wing: '#cfd8e3', tail: '#bb0000', tailAccent: '#006600', engine: '#f8fafc', engineLip: '#bb0000', wingtip: '#006600', cheatline: '#bb0000', accent: '#ef4444' },
  // ── Private Charter & Helicopter Operators (Alder FBO) ────────────────────
  HLI: { icao: 'HLI', name: 'Estuary Heli', radioCallsign: 'Estuary', fuselage: '#f8fafc', belly: '#b45309', wing: '#d1d5db', tail: '#d97706', tailAccent: '#fef3c7', engine: '#1f2937', cheatline: '#d97706', accent: '#f59e0b' },
  CHX: { icao: 'CHX', name: 'Alder Executive', radioCallsign: 'Exec', fuselage: '#f8fafc', belly: '#1e293b', wing: '#cbd5e1', tail: '#0f172a', tailAccent: '#38bdf8', engine: '#1e293b', cheatline: '#0284c7', accent: '#38bdf8' },
}

export const DEFAULT_AIRLINE_LIVERY: AirlineLivery = {
  icao: 'GEN',
  name: 'Charter Flight',
  radioCallsign: 'Charter',
  fuselage: '#e6edf5',
  belly: '#334155',
  wing: '#c2cedb',
  tail: '#3b82f6',
  tailAccent: '#93c5fd',
  engine: '#94a3b8',
  accent: '#60a5fa',
}

export function getAirlineLivery(callsignOrIcao: string): AirlineLivery {
  const prefix = callsignOrIcao.slice(0, 3).toUpperCase()
  return AIRLINE_LIVERIES[prefix] ?? DEFAULT_AIRLINE_LIVERY
}
