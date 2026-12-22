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
  bridges?: 1 | 2
  remoteOps?: boolean
  powerOut?: boolean
  /** True only for the initial Greybox v1 validated & enabled graph subset. */
  enabledInGreybox: boolean
}

function buildPierStands(
  prefix: 'A' | 'B' | 'C',
  zone: AlderStandZone,
  terminal: string,
  westCount: number,
  eastCount: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  maxCode: 'C' | 'E' | 'F',
  bridges: 1 | 2,
  greyboxEnabledIds: Set<string>,
): AlderStandAuthored[] {
  const out: AlderStandAuthored[] = []
  const spanY = maxY - minY - 120
  const westStep = westCount > 1 ? spanY / (westCount - 1) : 0
  const eastStep = eastCount > 1 ? spanY / (eastCount - 1) : 0

  for (let i = 0; i < westCount; i++) {
    const id = `${prefix}${String(i + 1).padStart(2, '0')}`
    const sizeClass: StandSizeClass = prefix === 'A' ? (i < 4 ? 'SMALL' : 'MEDIUM') : 'LARGE'
    out.push({
      id,
      zone,
      terminal,
      terminalKind: 'COMMERCIAL',
      sizeClass,
      kind: 'STAND',
      gridX: minX - 24,
      gridY: Math.round(minY + 60 + i * westStep),
      heading: Math.PI / 2, // nose-in facing East toward pier
      maxCode,
      bridges,
      enabledInGreybox: greyboxEnabledIds.has(id),
    })
  }
  for (let i = 0; i < eastCount; i++) {
    const id = `${prefix}${String(westCount + i + 1).padStart(2, '0')}`
    const sizeClass: StandSizeClass = prefix === 'A' ? 'MEDIUM' : 'LARGE'
    out.push({
      id,
      zone,
      terminal,
      terminalKind: 'COMMERCIAL',
      sizeClass,
      kind: 'STAND',
      gridX: maxX + 24,
      gridY: Math.round(minY + 60 + i * eastStep),
      heading: -Math.PI / 2, // nose-in facing West toward pier
      maxCode,
      bridges,
      enabledInGreybox: greyboxEnabledIds.has(id),
    })
  }
  return out
}

const GREYBOX_IDS = new Set([
  // Pier A (full regional concourse, 14 stands)
  'A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07',
  'A08', 'A09', 'A10', 'A11', 'A12', 'A13', 'A14',
  // Pier B initial transfer bank (6 stands)
  'B01', 'B02', 'B03', 'B10', 'B11', 'B12',
  // Pier C superheavy contact pilot gate (Code F, dual jetbridge)
  'C01',
  // Remote & Cargo pilot bays (1 each)
  'R01',
  'F01',
])

/**
 * Full masterplan stand inventory (72 authored positions: 52 contact + 12 remote + 8 cargo).
 * Only the `enabledInGreybox` subset is live on the initial Greybox v1 validated graph (M21).
 */
export const ALDER_AUTHORED_STANDS: AlderStandAuthored[] = [
  ...buildPierStands('A', 'PIER_A', 'Pier A · Northlight', 7, 7, 2160, 2370, 2300, 3340, 'C', 1, GREYBOX_IDS),
  ...buildPierStands('B', 'PIER_B', 'Pier B · Lantern', 9, 9, 3390, 3600, 2290, 3370, 'E', 2, GREYBOX_IDS),
  ...buildPierStands('C', 'PIER_C', 'Pier C · Breakwater', 10, 10, 4640, 4890, 2280, 3390, 'F', 2, GREYBOX_IDS),
  ...Array.from({ length: 12 }, (_, i): AlderStandAuthored => {
    const id = `R${String(i + 1).padStart(2, '0')}`
    const row = Math.floor(i / 4)
    const col = i % 4
    const sizeClass: StandSizeClass = i < 4 ? 'SMALL' : i < 8 ? 'MEDIUM' : 'HELI'
    return {
      id,
      zone: 'REMOTE',
      terminal: 'Charter & Heli Terminal',
      terminalKind: 'CHARTER',
      sizeClass,
      helipad: i === 0 || i >= 8,
      kind: 'REMOTE_BAY',
      gridX: 1320 + col * 140,
      gridY: 2480 + row * 280,
      heading: 0,
      maxCode: i < 4 || i >= 8 ? 'C' : 'E',
      remoteOps: true,
      powerOut: true,
      enabledInGreybox: GREYBOX_IDS.has(id),
    }
  }),
  ...Array.from({ length: 8 }, (_, i): AlderStandAuthored => {
    const id = `F${String(i + 1).padStart(2, '0')}`
    const col = i % 2
    const row = Math.floor(i / 2)
    return {
      id,
      zone: 'CARGO',
      terminal: 'East Cargo',
      terminalKind: 'CARGO',
      sizeClass: 'LARGE',
      kind: 'STAND',
      gridX: 5720 + col * 320,
      gridY: 2480 + row * 190,
      heading: Math.PI / 2,
      maxCode: i === 0 ? 'F' : 'E',
      enabledInGreybox: GREYBOX_IDS.has(id),
    }
  }),
]

export const ALDER_INVENTORY_COUNTS = {
  contact: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'PIER_A' || s.zone === 'PIER_B' || s.zone === 'PIER_C').length,
  remote: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'REMOTE').length,
  cargo: ALDER_AUTHORED_STANDS.filter(s => s.zone === 'CARGO').length,
  total: ALDER_AUTHORED_STANDS.length,
  enabledInGreybox: ALDER_AUTHORED_STANDS.filter(s => s.enabledInGreybox).length,
} as const
