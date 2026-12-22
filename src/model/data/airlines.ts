/**
 * Canonical London Heathrow (EGLL) Airline & Livery Registry.
 * Exact real-world top-down color palettes researched from carrier brand liveries.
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
  BAW: { icao: 'BAW', name: 'British Airways', radioCallsign: 'Speedbird', fuselage: '#f8fafc', belly: '#0b2545', wing: '#c9d4df', tail: '#0b2545', tailAccent: '#dc2626', engine: '#f1f5f9', engineLip: '#0b2545', wingtip: '#0b2545', cheatline: '#dc2626', crownStripe: '#0b2545', accent: '#3b82f6' },
  SHT: { icao: 'SHT', name: 'BA Shuttle', radioCallsign: 'Shuttle', fuselage: '#f8fafc', belly: '#0b2545', wing: '#c9d4df', tail: '#0b2545', tailAccent: '#dc2626', engine: '#f1f5f9', engineLip: '#0b2545', wingtip: '#0b2545', cheatline: '#dc2626', crownStripe: '#0b2545', accent: '#3b82f6' },
  IBE: { icao: 'IBE', name: 'Iberia', radioCallsign: 'Iberia', fuselage: '#f8fafc', belly: '#c8102e', wing: '#cfd8e3', tail: '#c8102e', tailAccent: '#f5b800', engine: '#f8fafc', engineLip: '#c8102e', wingtip: '#c8102e', cheatline: '#f5b800', aftWrap: '#c8102e', aftStyle: 'CHEVRON', accent: '#ef4444' },

  // ── Terminal 2 (The Queen's Terminal) ─────────────────────────────────────
  DLH: { icao: 'DLH', name: 'Lufthansa', radioCallsign: 'Lufthansa', fuselage: '#f8fafc', belly: '#05164d', wing: '#cdd6e0', tail: '#05164d', tailAccent: '#f8fafc', engine: '#05164d', engineLip: '#e2e8f0', wingtip: '#05164d', crownStripe: '#05164d', aftWrap: '#05164d', aftStyle: 'SWEEP', accent: '#facc15' },
  UAL: { icao: 'UAL', name: 'United Airlines', radioCallsign: 'United', fuselage: '#f8fafc', belly: '#002244', wing: '#cfd8e3', tail: '#0033a0', tailAccent: '#38bdf8', engine: '#0033a0', engineLip: '#cbd5e1', wingtip: '#0033a0', cheatline: '#005daa', crownStripe: '#0033a0', accent: '#38bdf8' },
  EIN: { icao: 'EIN', name: 'Aer Lingus', radioCallsign: 'Shamrock', fuselage: '#f8fafc', belly: '#006259', wing: '#d0dae3', tail: '#006259', tailAccent: '#e2e8f0', engine: '#006259', engineLip: '#e2e8f0', wingtip: '#006259', cheatline: '#008c7a', crownStripe: '#006259', aftWrap: '#006259', aftStyle: 'SWEEP', accent: '#10b981' },
  SWR: { icao: 'SWR', name: 'SWISS', radioCallsign: 'Swiss', fuselage: '#f8fafc', belly: '#dc2626', wing: '#d0d9e2', tail: '#d52b1e', tailAccent: '#ffffff', engine: '#f8fafc', engineLip: '#d52b1e', wingtip: '#d52b1e', crownStripe: '#d52b1e', accent: '#ef4444' },
  SAS: { icao: 'SAS', name: 'Scandinavian Airlines', radioCallsign: 'Scandinavian', fuselage: '#dde3ea', belly: '#001e62', wing: '#c9d3de', tail: '#001e62', tailAccent: '#f8fafc', engine: '#001e62', engineLip: '#cbd5e1', wingtip: '#001e62', aftWrap: '#001e62', aftStyle: 'SWEEP', crownStripe: '#001e62', accent: '#60a5fa' },
  ACA: { icao: 'ACA', name: 'Air Canada', radioCallsign: 'Air Canada', fuselage: '#f8fafc', belly: '#111827', wing: '#cfd8e3', tail: '#111827', tailAccent: '#d80621', engine: '#111827', engineLip: '#cbd5e1', wingtip: '#d80621', cheatline: '#d80621', raccoonMask: true, crownStripe: '#111827', accent: '#ef4444' },
  SIA: { icao: 'SIA', name: 'Singapore Airlines', radioCallsign: 'Singapore', fuselage: '#f8fafc', belly: '#0c2340', wing: '#cfd8e3', tail: '#0c2340', tailAccent: '#d4a017', engine: '#f8fafc', engineLip: '#d4a017', wingtip: '#0c2340', cheatline: '#d4a017', crownStripe: '#0c2340', accent: '#eab308' },
  THY: { icao: 'THY', name: 'Turkish Airlines', radioCallsign: 'Turkish', fuselage: '#f8fafc', belly: '#c70a0c', wing: '#cfd8e3', tail: '#c70a0c', tailAccent: '#ffffff', engine: '#f8fafc', engineLip: '#c70a0c', wingtip: '#c70a0c', cheatline: '#c70a0c', crownStripe: '#c70a0c', accent: '#ef4444' },
  AIC: { icao: 'AIC', name: 'Air India', radioCallsign: 'Airindia', fuselage: '#f8fafc', belly: '#9b1c2e', wing: '#cfd8e3', tail: '#9b1c2e', tailAccent: '#d4af37', engine: '#9b1c2e', engineLip: '#d4af37', wingtip: '#9b1c2e', cheatline: '#d4af37', aftWrap: '#581c46', aftStyle: 'SWEEP', accent: '#f59e0b' },
  ANA: { icao: 'ANA', name: 'All Nippon Airways', radioCallsign: 'All Nippon', fuselage: '#f8fafc', belly: '#00469b', wing: '#cfd8e3', tail: '#00469b', tailAccent: '#38bdf8', engine: '#00469b', engineLip: '#cbd5e1', wingtip: '#00469b', cheatline: '#38bdf8', crownStripe: '#00469b', accent: '#3b82f6' },
  THA: { icao: 'THA', name: 'Thai Airways', radioCallsign: 'Thai', fuselage: '#f8fafc', belly: '#5b216b', wing: '#cfd8e3', tail: '#4b1a62', tailAccent: '#d946ef', engine: '#5b216b', engineLip: '#eab308', wingtip: '#5b216b', cheatline: '#eab308', aftWrap: '#4b1a62', aftStyle: 'SWEEP', accent: '#a855f7' },
  TAP: { icao: 'TAP', name: 'TAP Air Portugal', radioCallsign: 'Air Portugal', fuselage: '#f8fafc', belly: '#00843d', wing: '#cfd8e3', tail: '#da291c', tailAccent: '#00843d', engine: '#00843d', engineLip: '#e2e8f0', wingtip: '#da291c', crownStripe: '#00843d', accent: '#22c55e' },
  AUA: { icao: 'AUA', name: 'Austrian Airlines', radioCallsign: 'Austrian', fuselage: '#f8fafc', belly: '#d81e05', wing: '#cfd8e3', tail: '#d81e05', tailAccent: '#ffffff', engine: '#d81e05', engineLip: '#e2e8f0', wingtip: '#d81e05', aftWrap: '#d81e05', aftStyle: 'CHEVRON', accent: '#ef4444' },
  EVA: { icao: 'EVA', name: 'EVA Air', radioCallsign: 'Eva', fuselage: '#f8fafc', belly: '#006f45', wing: '#cfd8e3', tail: '#006f45', tailAccent: '#f97316', engine: '#006f45', engineLip: '#e2e8f0', wingtip: '#f97316', cheatline: '#f97316', crownStripe: '#006f45', accent: '#22c55e' },
  ETH: { icao: 'ETH', name: 'Ethiopian Airlines', radioCallsign: 'Ethiopian', fuselage: '#f8fafc', belly: '#078930', wing: '#cfd8e3', tail: '#078930', tailAccent: '#fcdd09', engine: '#f8fafc', engineLip: '#078930', wingtip: '#da121a', cheatline: '#fcdd09', aftWrap: '#078930', aftStyle: 'CHEVRON', accent: '#22c55e' },
  LOT: { icao: 'LOT', name: 'LOT Polish Airlines', radioCallsign: 'Pollot', fuselage: '#f8fafc', belly: '#10316b', wing: '#cfd8e3', tail: '#10316b', tailAccent: '#e2e8f0', engine: '#f8fafc', engineLip: '#10316b', wingtip: '#10316b', crownStripe: '#10316b', accent: '#3b82f6' },
  ICE: { icao: 'ICE', name: 'Icelandair', radioCallsign: 'Iceair', fuselage: '#f8fafc', belly: '#02529c', wing: '#cfd8e3', tail: '#02529c', tailAccent: '#facc15', engine: '#02529c', engineLip: '#cbd5e1', wingtip: '#38bdf8', aftWrap: '#02529c', aftStyle: 'SWEEP', accent: '#38bdf8' },
  JBU: { icao: 'JBU', name: 'JetBlue', radioCallsign: 'JetBlue', fuselage: '#f8fafc', belly: '#00205b', wing: '#cfd8e3', tail: '#003876', tailAccent: '#38bdf8', engine: '#00205b', engineLip: '#38bdf8', wingtip: '#003876', crownStripe: '#003876', accent: '#38bdf8' },
  LOG: { icao: 'LOG', name: 'Loganair', radioCallsign: 'Logan', fuselage: '#f8fafc', belly: '#b91c1c', wing: '#cfd8e3', tail: '#991b1b', tailAccent: '#1e293b', engine: '#f8fafc', engineLip: '#991b1b', wingtip: '#991b1b', cheatline: '#1e293b', accent: '#ef4444' },
  MSR: { icao: 'MSR', name: 'EgyptAir', radioCallsign: 'Egyptair', fuselage: '#f1f5f9', belly: '#003366', wing: '#cfd8e3', tail: '#003366', tailAccent: '#38bdf8', engine: '#003366', engineLip: '#cbd5e1', wingtip: '#003366', cheatline: '#38bdf8', accent: '#3b82f6' },
  CSN: { icao: 'CSN', name: 'China Southern', radioCallsign: 'China Southern', fuselage: '#f8fafc', belly: '#0072ce', wing: '#cfd8e3', tail: '#0072ce', tailAccent: '#ef4444', engine: '#0072ce', engineLip: '#e2e8f0', wingtip: '#0072ce', accent: '#38bdf8' },
  CCA: { icao: 'CCA', name: 'Air China', radioCallsign: 'Air China', fuselage: '#f8fafc', belly: '#1d4ed8', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#dc2626', engine: '#f8fafc', engineLip: '#dc2626', wingtip: '#dc2626', cheatline: '#1d4ed8', accent: '#ef4444' },

  // ── Terminal 3 ────────────────────────────────────────────────────────────
  VIR: { icao: 'VIR', name: 'Virgin Atlantic', radioCallsign: 'Virgin', fuselage: '#f8fafc', belly: '#b50938', wing: '#cfd8e3', tail: '#b50938', tailAccent: '#e2e8f0', engine: '#b50938', engineLip: '#e2e8f0', wingtip: '#b50938', aftWrap: '#b50938', aftStyle: 'SWEEP', crownStripe: '#b50938', accent: '#f43f5e' },
  AAL: { icao: 'AAL', name: 'American Airlines', radioCallsign: 'American', fuselage: '#d5dde6', belly: '#94a3b8', wing: '#bfc9d4', tail: '#003366', tailAccent: '#d22630', engine: '#cbd5e1', engineLip: '#94a3b8', wingtip: '#d22630', cheatline: '#d22630', aftWrap: '#003366', aftStyle: 'CHEVRON', accent: '#60a5fa' },
  DAL: { icao: 'DAL', name: 'Delta Air Lines', radioCallsign: 'Delta', fuselage: '#f8fafc', belly: '#003366', wing: '#cfd8e3', tail: '#003366', tailAccent: '#e01933', engine: '#003366', engineLip: '#cbd5e1', wingtip: '#003366', crownStripe: '#003366', aftWrap: '#003366', aftStyle: 'SWEEP', accent: '#ef4444' },
  UAE: { icao: 'UAE', name: 'Emirates', radioCallsign: 'Emirates', fuselage: '#ffffff', belly: '#d4af37', wing: '#d3dce6', tail: '#d71920', tailAccent: '#007a3d', engine: '#f8fafc', engineLip: '#d4af37', wingtip: '#d71920', cheatline: '#d4af37', crownStripe: '#d4af37', accent: '#eab308' },
  CPA: { icao: 'CPA', name: 'Cathay Pacific', radioCallsign: 'Cathay', fuselage: '#f8fafc', belly: '#006564', wing: '#cfd8e3', tail: '#006564', tailAccent: '#e2e8f0', engine: '#006564', engineLip: '#e2e8f0', wingtip: '#006564', cheatline: '#008c87', crownStripe: '#006564', accent: '#14b8a6' },
  QFA: { icao: 'QFA', name: 'Qantas', radioCallsign: 'Qantas', fuselage: '#ffffff', belly: '#e40000', wing: '#d0d9e2', tail: '#e40000', tailAccent: '#ffffff', engine: '#f8fafc', engineLip: '#e40000', wingtip: '#e40000', aftWrap: '#e40000', aftStyle: 'SWEEP', crownStripe: '#e40000', accent: '#ef4444' },
  JAL: { icao: 'JAL', name: 'Japan Airlines', radioCallsign: 'Japanair', fuselage: '#ffffff', belly: '#e2e8f0', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#d91c24', engine: '#f8fafc', engineLip: '#d91c24', wingtip: '#d91c24', cheatline: '#d91c24', accent: '#ef4444' },
  FIN: { icao: 'FIN', name: 'Finnair', radioCallsign: 'Finnair', fuselage: '#ffffff', belly: '#0b1560', wing: '#d3dce6', tail: '#0b1560', tailAccent: '#f8fafc', engine: '#f8fafc', engineLip: '#0b1560', wingtip: '#0b1560', crownStripe: '#0b1560', accent: '#60a5fa' },
  ANZ: { icao: 'ANZ', name: 'Air New Zealand', radioCallsign: 'New Zealand', fuselage: '#f8fafc', belly: '#111827', wing: '#cfd8e3', tail: '#0f172a', tailAccent: '#f8fafc', engine: '#0f172a', engineLip: '#cbd5e1', wingtip: '#0f172a', aftWrap: '#0f172a', aftStyle: 'SWEEP', crownStripe: '#0f172a', accent: '#94a3b8' },
  RJA: { icao: 'RJA', name: 'Royal Jordanian', radioCallsign: 'Jordanian', fuselage: '#3a424d', belly: '#1e242b', wing: '#9aa5b1', tail: '#1f2937', tailAccent: '#dc2626', engine: '#334155', engineLip: '#d4af37', wingtip: '#d4af37', cheatline: '#d4af37', accent: '#d4af37' },
  RAM: { icao: 'RAM', name: 'Royal Air Maroc', radioCallsign: 'Royalair Maroc', fuselage: '#f8fafc', belly: '#c1272d', wing: '#cfd8e3', tail: '#c1272d', tailAccent: '#006233', engine: '#f8fafc', engineLip: '#c1272d', wingtip: '#006233', cheatline: '#c1272d', accent: '#ef4444' },
  AMX: { icao: 'AMX', name: 'Aeromexico', radioCallsign: 'Aeromexico', fuselage: '#f8fafc', belly: '#0b2343', wing: '#cfd8e3', tail: '#0b2343', tailAccent: '#e11d48', engine: '#0b2343', engineLip: '#cbd5e1', wingtip: '#e11d48', aftWrap: '#0b2343', aftStyle: 'SWEEP', accent: '#3b82f6' },

  // ── Terminal 4 ────────────────────────────────────────────────────────────
  QTR: { icao: 'QTR', name: 'Qatar Airways', radioCallsign: 'Qatari', fuselage: '#e8edf2', belly: '#5c0632', wing: '#c7d2de', tail: '#5c0632', tailAccent: '#f1f5f9', engine: '#5c0632', engineLip: '#cbd5e1', wingtip: '#5c0632', aftWrap: '#5c0632', aftStyle: 'SWEEP', crownStripe: '#5c0632', accent: '#be185d' },
  ETD: { icao: 'ETD', name: 'Etihad Airways', radioCallsign: 'Etihad', fuselage: '#f5efe6', belly: '#8c6d2c', wing: '#d6cfc2', tail: '#6b4e16', tailAccent: '#e5c158', engine: '#8c6d2c', engineLip: '#e5c158', wingtip: '#8c6d2c', aftWrap: '#8c6d2c', aftStyle: 'FACETS', crownStripe: '#b8943e', accent: '#d97706' },
  AFR: { icao: 'AFR', name: 'Air France', radioCallsign: 'Airfrans', fuselage: '#ffffff', belly: '#002157', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#e11d48', engine: '#f8fafc', engineLip: '#e11d48', wingtip: '#002157', cheatline: '#002157', crownStripe: '#002157', accent: '#3b82f6' },
  KLM: { icao: 'KLM', name: 'KLM Royal Dutch', radioCallsign: 'KLM', fuselage: '#00a1de', belly: '#f1f5f9', wing: '#cdd6e0', tail: '#00a1de', tailAccent: '#ffffff', engine: '#00a1de', engineLip: '#e2e8f0', wingtip: '#00a1de', cheatline: '#003b73', crownStripe: '#003b73', accent: '#38bdf8' },
  SVA: { icao: 'SVA', name: 'Saudia', radioCallsign: 'Saudia', fuselage: '#f5f0e4', belly: '#10542c', wing: '#d2cfc5', tail: '#10542c', tailAccent: '#d4af37', engine: '#10542c', engineLip: '#d4af37', wingtip: '#10542c', cheatline: '#d4af37', crownStripe: '#10542c', accent: '#22c55e' },
  KAL: { icao: 'KAL', name: 'Korean Air', radioCallsign: 'Koreanair', fuselage: '#67c2e8', belly: '#e2e8f0', wing: '#cbd5e1', tail: '#006eb6', tailAccent: '#ef4444', engine: '#67c2e8', engineLip: '#e2e8f0', wingtip: '#006eb6', cheatline: '#006eb6', accent: '#38bdf8' },
  MAS: { icao: 'MAS', name: 'Malaysia Airlines', radioCallsign: 'Malaysian', fuselage: '#f8fafc', belly: '#002b7f', wing: '#cfd8e3', tail: '#002b7f', tailAccent: '#e4002b', engine: '#002b7f', engineLip: '#e2e8f0', wingtip: '#e4002b', cheatline: '#e4002b', aftWrap: '#002b7f', aftStyle: 'SWEEP', accent: '#3b82f6' },
  VLG: { icao: 'VLG', name: 'Vueling', radioCallsign: 'Vueling', fuselage: '#f8fafc', belly: '#ffcc00', wing: '#cfd8e3', tail: '#ffcc00', tailAccent: '#4b5563', engine: '#ffcc00', engineLip: '#4b5563', wingtip: '#ffcc00', accent: '#facc15' },
  KAC: { icao: 'KAC', name: 'Kuwait Airways', radioCallsign: 'Kuwaiti', fuselage: '#f8fafc', belly: '#005b96', wing: '#cfd8e3', tail: '#005b96', tailAccent: '#38bdf8', engine: '#005b96', engineLip: '#cbd5e1', wingtip: '#005b96', aftWrap: '#005b96', aftStyle: 'SWEEP', accent: '#38bdf8' },
  GFA: { icao: 'GFA', name: 'Gulf Air', radioCallsign: 'Gulf Air', fuselage: '#f8fafc', belly: '#a47e3b', wing: '#cfd8e3', tail: '#a47e3b', tailAccent: '#fde047', engine: '#a47e3b', engineLip: '#fde047', wingtip: '#a47e3b', cheatline: '#a47e3b', accent: '#f59e0b' },
  OMA: { icao: 'OMA', name: 'Oman Air', radioCallsign: 'Oman Air', fuselage: '#f8fafc', belly: '#007a78', wing: '#cfd8e3', tail: '#007a78', tailAccent: '#d4af37', engine: '#007a78', engineLip: '#d4af37', wingtip: '#007a78', cheatline: '#d4af37', aftWrap: '#007a78', aftStyle: 'SWEEP', accent: '#14b8a6' },
  CES: { icao: 'CES', name: 'China Eastern', radioCallsign: 'China Eastern', fuselage: '#f8fafc', belly: '#e60012', wing: '#cfd8e3', tail: '#f8fafc', tailAccent: '#e60012', engine: '#f8fafc', engineLip: '#e60012', wingtip: '#003e7e', cheatline: '#003e7e', accent: '#ef4444' },
  ELY: { icao: 'ELY', name: 'El Al', radioCallsign: 'Elal', fuselage: '#f8fafc', belly: '#0038b8', wing: '#cfd8e3', tail: '#0038b8', tailAccent: '#38bdf8', engine: '#f8fafc', engineLip: '#0038b8', wingtip: '#0038b8', cheatline: '#38bdf8', accent: '#3b82f6' },
  KQA: { icao: 'KQA', name: 'Kenya Airways', radioCallsign: 'Kenya', fuselage: '#f8fafc', belly: '#bb0000', wing: '#cfd8e3', tail: '#bb0000', tailAccent: '#006600', engine: '#f8fafc', engineLip: '#bb0000', wingtip: '#006600', cheatline: '#bb0000', accent: '#ef4444' },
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
