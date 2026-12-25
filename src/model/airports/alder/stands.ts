export type AlderStandZone = 'PIER_A' | 'PIER_B' | 'PIER_C' | 'REMOTE' | 'CARGO'
export type StandSizeClass = 'SMALL' | 'MEDIUM' | 'LARGE' | 'HELI'
export type TerminalKind = 'COMMERCIAL' | 'CHARTER' | 'CARGO'

export interface AlderStandAuthored {
  id: string
  zone: AlderStandZone
  terminal: string
  terminalKind: TerminalKind
  sizeClass: StandSizeClass
  helipad?: boolean
  kind: 'STAND' | 'REMOTE_BAY'
  gridX: number
  gridY: number
  /** Heading in true radians (Math.PI/2 = facing East into pier, -Math.PI/2 = facing West into pier). */
  heading: number
  maxCode: 'C' | 'D' | 'E' | 'F'
  bridges?: 0 | 1 | 2
  remoteOps?: boolean
  powerOut?: boolean
  /** MARS (Multi-Aircraft Ramp System) group id linking 1 parent Code E with 2 child Code C bays. */
  marsGroup?: string
  /** Stand IDs mutually excluded when this stand is reserved or occupied. */
  marsConflictIds?: string[]
  /** True for child sub-positions belonging to a parent MARS stand (excluded from the 44-stand primary tally). */
  isMarsChild?: boolean
  /** True for live validated stands on the current ALDER graph. */
  enabledInGreybox: boolean
}

function buildPierStands(): AlderStandAuthored[] {
  const out: AlderStandAuthored[] = []
  const minY = 2290
  const maxY = 3410
  const spanY = maxY - minY - 120 // 1000 m usable face length

  // Concourse A (Code C, 16 total: 8 west A01–A08, 8 east A09–A16; 28 m center-to-wall clears A321 half-length 22.25 m)
  const aStep = spanY / 7
  for (let i = 0; i < 8; i++) {
    out.push({
      id: `A${String(i + 1).padStart(2, '0')}`,
      zone: 'PIER_A',
      terminal: 'Pier A · Northlight',
      terminalKind: 'COMMERCIAL',
      sizeClass: i < 4 ? 'SMALL' : 'MEDIUM',
      kind: 'STAND',
      gridX: 2132,
      gridY: Math.round(minY + 60 + i * aStep),
      heading: Math.PI / 2,
      maxCode: 'C',
      bridges: 1,
      enabledInGreybox: true,
    })
  }
  for (let i = 0; i < 8; i++) {
    out.push({
      id: `A${String(9 + i).padStart(2, '0')}`,
      zone: 'PIER_A',
      terminal: 'Pier A · Northlight',
      terminalKind: 'COMMERCIAL',
      sizeClass: 'MEDIUM',
      kind: 'STAND',
      gridX: 2398,
      gridY: Math.round(minY + 60 + i * aStep),
      heading: -Math.PI / 2,
      maxCode: 'C',
      bridges: 1,
      enabledInGreybox: true,
    })
  }

  // Concourse B West (Code C, 7 total: B01–B07; 28 m center-to-wall)
  const bwStep = spanY / 6
  for (let i = 0; i < 7; i++) {
    out.push({
      id: `B${String(i + 1).padStart(2, '0')}`,
      zone: 'PIER_B',
      terminal: 'Pier B · Lantern',
      terminalKind: 'COMMERCIAL',
      sizeClass: 'MEDIUM',
      kind: 'STAND',
      gridX: 3362,
      gridY: Math.round(minY + 60 + i * bwStep),
      heading: Math.PI / 2,
      maxCode: 'C',
      bridges: 1,
      enabledInGreybox: true,
    })
  }

  // Concourse B East (Code E MARS, 5 parents B08–B12 at +44 m wall clearance + 10 Code C child bays sharing parent dual bridges)
  const beStep = spanY / 4 // 250 m pitch
  for (let i = 0; i < 5; i++) {
    const parentId = `B${String(8 + i).padStart(2, '0')}`
    const childL = `${parentId}A`
    const childR = `${parentId}B`
    const marsGroup = `MARS_${parentId}`
    const py = Math.round(minY + 60 + i * beStep)
    out.push({
      id: parentId,
      zone: 'PIER_B',
      terminal: 'Pier B · Lantern',
      terminalKind: 'COMMERCIAL',
      sizeClass: 'LARGE',
      kind: 'STAND',
      gridX: 3644,
      gridY: py,
      heading: -Math.PI / 2,
      maxCode: 'E',
      bridges: 2,
      marsGroup,
      marsConflictIds: [childL, childR],
      enabledInGreybox: true,
    })
    out.push({
      id: childL,
      zone: 'PIER_B',
      terminal: 'Pier B · Lantern',
      terminalKind: 'COMMERCIAL',
      sizeClass: 'MEDIUM',
      kind: 'STAND',
      gridX: 3662.5,
      gridY: py - 30,
      heading: -Math.PI / 2,
      maxCode: 'C',
      marsGroup,
      marsConflictIds: [parentId],
      isMarsChild: true,
      enabledInGreybox: true,
    })
    out.push({
      id: childR,
      zone: 'PIER_B',
      terminal: 'Pier B · Lantern',
      terminalKind: 'COMMERCIAL',
      sizeClass: 'MEDIUM',
      kind: 'STAND',
      gridX: 3662.5,
      gridY: py + 30,
      heading: -Math.PI / 2,
      maxCode: 'C',
      marsGroup,
      marsConflictIds: [parentId],
      isMarsChild: true,
      enabledInGreybox: true,
    })
  }

  // Concourse C West (Code E, 5 total: C01–C05; 44 m center-to-wall clears B77W 36.95 m half-length)
  const cStep = spanY / 4
  for (let i = 0; i < 5; i++) {
    out.push({
      id: `C${String(i + 1).padStart(2, '0')}`,
      zone: 'PIER_C',
      terminal: 'Pier C · Breakwater',
      terminalKind: 'COMMERCIAL',
      sizeClass: 'LARGE',
      kind: 'STAND',
      gridX: 4596,
      gridY: Math.round(minY + 60 + i * cStep),
      heading: Math.PI / 2,
      maxCode: 'E',
      bridges: 2,
      enabledInGreybox: true,
    })
  }

  // Concourse C East (3 Code E + 2 Code F tips: C06 & C10; 44 m center-to-wall clears B748 38.15 m half-length)
  for (let i = 0; i < 5; i++) {
    const isSuper = i === 0 || i === 4
    out.push({
      id: `C${String(6 + i).padStart(2, '0')}`,
      zone: 'PIER_C',
      terminal: 'Pier C · Breakwater',
      terminalKind: 'COMMERCIAL',
      sizeClass: 'LARGE',
      kind: 'STAND',
      gridX: 4934,
      gridY: Math.round(minY + 60 + i * cStep),
      heading: -Math.PI / 2,
      maxCode: isSuper ? 'F' : 'E',
      bridges: 2,
      enabledInGreybox: true,
    })
  }

  return out
}

/**
 * Midfield v2.0.0 master stand inventory:
 * - 44 active midfield/cargo primary stands:
 *     Pier A (16 Code C), Pier B West (7 Code C), Pier B East (5 Code E MARS parents),
 *     Pier C West (5 Code E), Pier C East (3 Code E + 2 Code F),
 *     East Remote (4 Code C: R02–R05), East Cargo (1 Code F F01 + 1 Code E F02)
 * - 10 MARS child Code C positions (B08A/B..B12A/B) sharing Pier B East
 * - 1 Charter & Heli annex (R01) clear of both jet RSAs and approach/departure paths
 */
export const ALDER_AUTHORED_STANDS: AlderStandAuthored[] = [
  ...buildPierStands(),
  // Charter & Heli Terminal annex (R01 — clear of 08L/26R & 08R/26L RSAs and approaches)
  {
    id: 'R01',
    zone: 'REMOTE',
    terminal: 'Charter & Heli Terminal',
    terminalKind: 'CHARTER',
    sizeClass: 'HELI',
    helipad: true,
    kind: 'REMOTE_BAY',
    gridX: 1320,
    gridY: 2480,
    heading: 0,
    maxCode: 'C',
    remoteOps: true,
    powerOut: true,
    enabledInGreybox: true,
  },
  // East Remote apron (4 Code C remote stands: R02–R05 offset east on spurs off LR_E so none trap neighbors)
  ...Array.from({ length: 4 }, (_, i): AlderStandAuthored => ({
    id: `R${String(i + 2).padStart(2, '0')}`,
    zone: 'REMOTE',
    terminal: 'East Remote',
    terminalKind: 'COMMERCIAL',
    sizeClass: 'MEDIUM',
    kind: 'REMOTE_BAY',
    gridX: 5760,
    gridY: 2480 + i * 200,
    heading: Math.PI / 2,
    maxCode: 'C',
    remoteOps: true,
    powerOut: true,
    enabledInGreybox: true,
  })),
  // East Cargo apron (F01 Code F, F02 Code E — open freight ramp, zero passenger jetbridges)
  {
    id: 'F01',
    zone: 'CARGO',
    terminal: 'East Cargo',
    terminalKind: 'CARGO',
    sizeClass: 'LARGE',
    kind: 'STAND',
    gridX: 6140,
    gridY: 2520,
    heading: Math.PI / 2,
    maxCode: 'F',
    bridges: 0,
    enabledInGreybox: true,
  },
  {
    id: 'F02',
    zone: 'CARGO',
    terminal: 'East Cargo',
    terminalKind: 'CARGO',
    sizeClass: 'LARGE',
    kind: 'STAND',
    gridX: 6140,
    gridY: 2900,
    heading: Math.PI / 2,
    maxCode: 'E',
    bridges: 0,
    enabledInGreybox: true,
  },
]

export const ALDER_INVENTORY_COUNTS = {
  contact: ALDER_AUTHORED_STANDS.filter(
    s => !s.isMarsChild && (s.zone === 'PIER_A' || s.zone === 'PIER_B' || s.zone === 'PIER_C'),
  ).length,
  remote: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'REMOTE').length,
  eastRemote: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'REMOTE' && s.id !== 'R01').length,
  cargo: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'CARGO').length,
  marsParents: ALDER_AUTHORED_STANDS.filter(s => !!s.marsGroup && !s.isMarsChild).length,
  marsChildren: ALDER_AUTHORED_STANDS.filter(s => !!s.isMarsChild).length,
  totalPrimary: ALDER_AUTHORED_STANDS.filter(s => !s.isMarsChild).length,
  total: ALDER_AUTHORED_STANDS.length,
  enabledInGreybox: ALDER_AUTHORED_STANDS.filter(s => s.enabledInGreybox && !s.isMarsChild).length,
} as const
