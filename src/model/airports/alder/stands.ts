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

  // Concourse A (Code C, 32 total: 16 west A01–A16, 16 east A17–A32; 66.7 m pitch, 28 m center-to-wall)
  const aStep = spanY / 15
  for (let i = 0; i < 16; i++) {
    out.push({
      id: `A${String(i + 1).padStart(2, '0')}`,
      zone: 'PIER_A',
      terminal: 'Pier A · Northlight',
      terminalKind: 'COMMERCIAL',
      sizeClass: i < 8 ? 'SMALL' : 'MEDIUM',
      kind: 'STAND',
      gridX: 2132,
      gridY: Math.round(minY + 60 + i * aStep),
      heading: Math.PI / 2,
      maxCode: 'C',
      bridges: 1,
      enabledInGreybox: true,
    })
  }
  for (let i = 0; i < 16; i++) {
    out.push({
      id: `A${String(17 + i).padStart(2, '0')}`,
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

  // Concourse B West (Code C, 14 total: B01–B14; 76.9 m pitch, 28 m center-to-wall)
  const bwStep = spanY / 13
  for (let i = 0; i < 14; i++) {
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

  // Concourse B East (Code E MARS, 10 parents B15–B24 at 111.1 m pitch + 20 Code C child bays sharing parent dual bridges)
  const beStep = spanY / 9
  for (let i = 0; i < 10; i++) {
    const parentId = `B${String(15 + i).padStart(2, '0')}`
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

  // Concourse C West (Code E, 10 total: C01–C10; 111.1 m pitch, 44 m center-to-wall)
  const cStep = spanY / 9
  for (let i = 0; i < 10; i++) {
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

  // Concourse C East (8 Code E + 2 Code F tips: C11 & C20; 111.1 m pitch, 44 m center-to-wall)
  for (let i = 0; i < 10; i++) {
    const isSuper = i === 0 || i === 9
    out.push({
      id: `C${String(11 + i).padStart(2, '0')}`,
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
 * Midfield v2.1.0 master stand inventory:
 * - 88 active midfield/cargo primary stands:
 *     Pier A (32 Code C: A01–A32), Pier B West (14 Code C: B01–B14), Pier B East (10 Code E MARS parents: B15–B24),
 *     Pier C West (10 Code E: C01–C10), Pier C East (8 Code E + 2 Code F: C11–C20),
 *     East Remote (8 Code C: R02–R09), East Cargo (2 Code F + 2 Code E: F01–F04)
 * - 20 MARS child Code C positions (B15A/B..B24A/B) sharing Pier B East
 * - 6 Charter & Heli pads (HLI00–HLI05) clear of both jet RSAs and approach/departure paths
 */
export const ALDER_AUTHORED_STANDS: AlderStandAuthored[] = [
  ...buildPierStands(),
  // Charter & Heli Terminal annex (HLI00–HLI05 — 110 m pitch, clear of 08L/26R & 08R/26L RSAs and approaches)
  ...Array.from({ length: 6 }, (_, i): AlderStandAuthored => ({
    id: `HLI${String(i).padStart(2, '0')}`,
    zone: 'REMOTE',
    terminal: 'Charter & Heli Terminal',
    terminalKind: 'CHARTER',
    sizeClass: 'HELI',
    helipad: true,
    kind: 'REMOTE_BAY',
    gridX: 1320,
    gridY: 2480 + i * 110,
    heading: 0,
    maxCode: 'C',
    remoteOps: true,
    powerOut: true,
    enabledInGreybox: true,
  })),
  // East Remote apron (8 Code C remote stands: R02–R09 offset east on spurs off LR_E so none trap neighbors)
  ...Array.from({ length: 8 }, (_, i): AlderStandAuthored => ({
    id: `R${String(i + 2).padStart(2, '0')}`,
    zone: 'REMOTE',
    terminal: 'East Remote',
    terminalKind: 'COMMERCIAL',
    sizeClass: 'MEDIUM',
    kind: 'REMOTE_BAY',
    gridX: 5760,
    gridY: 2420 + i * 100,
    heading: Math.PI / 2,
    maxCode: 'C',
    remoteOps: true,
    powerOut: true,
    enabledInGreybox: true,
  })),
  // East Cargo apron (F01/F03 Code F, F02/F04 Code E — open freight ramp, zero passenger jetbridges)
  ...Array.from({ length: 4 }, (_, i): AlderStandAuthored => ({
    id: `F${String(i + 1).padStart(2, '0')}`,
    zone: 'CARGO',
    terminal: 'East Cargo',
    terminalKind: 'CARGO',
    sizeClass: 'LARGE',
    kind: 'STAND',
    gridX: 6140,
    gridY: 2410 + i * 220,
    heading: Math.PI / 2,
    maxCode: i % 2 === 0 ? 'F' : 'E',
    bridges: 0,
    enabledInGreybox: true,
  })),
]

export const ALDER_INVENTORY_COUNTS = {
  contact: ALDER_AUTHORED_STANDS.filter(
    s => !s.isMarsChild && (s.zone === 'PIER_A' || s.zone === 'PIER_B' || s.zone === 'PIER_C'),
  ).length,
  remote: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'REMOTE').length,
  helipads: ALDER_AUTHORED_STANDS.filter(s => !!s.helipad).length,
  eastRemote: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'REMOTE' && !s.helipad).length,
  cargo: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'CARGO').length,
  marsParents: ALDER_AUTHORED_STANDS.filter(s => !!s.marsGroup && !s.isMarsChild).length,
  marsChildren: ALDER_AUTHORED_STANDS.filter(s => !!s.isMarsChild).length,
  totalPrimary: ALDER_AUTHORED_STANDS.filter(s => !s.isMarsChild).length,
  total: ALDER_AUTHORED_STANDS.length,
  enabledInGreybox: ALDER_AUTHORED_STANDS.filter(s => s.enabledInGreybox && !s.isMarsChild).length,
} as const
