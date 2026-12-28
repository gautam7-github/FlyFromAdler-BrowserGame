import { adlerAirport, adlerTemplatePack } from '../pack'
import { ADLER_ORIGIN_X, ADLER_ORIGIN_Y } from '../visuals/layout'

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
  /** True for live validated stands on the current ADLER graph. */
  enabledInGreybox: boolean
}

/**
 * Midfield v2.1.0 master stand inventory derived from graph.json template nodes:
 * - 88 active midfield/cargo primary stands (+6 Charter & Heli pads = 94 primary)
 * - 20 MARS child Code C positions (B15A/B..B24A/B) sharing Pier B East
 */
const standMeta = adlerTemplatePack.graph.standMeta ?? {}

export const ADLER_AUTHORED_STANDS: AlderStandAuthored[] = adlerAirport.data.graph.nodes
  .filter(n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY')
  .map((n): AlderStandAuthored => {
    const meta = standMeta[n.id] ?? {}
    return {
      id: n.id,
      zone: (meta.zone ?? 'REMOTE') as AlderStandZone,
      terminal: n.terminal ?? '',
      terminalKind: (n.terminalKind ?? 'COMMERCIAL') as TerminalKind,
      sizeClass: (n.standSize ?? 'MEDIUM') as StandSizeClass,
      ...(n.helipad ? { helipad: true } : {}),
      kind: n.kind as 'STAND' | 'REMOTE_BAY',
      gridX: n.x + ADLER_ORIGIN_X,
      gridY: n.y + ADLER_ORIGIN_Y,
      heading: n.heading ?? 0,
      maxCode: (n.maxCode ?? 'C') as 'C' | 'D' | 'E' | 'F',
      ...(n.bridges !== undefined ? { bridges: n.bridges as 0 | 1 | 2 } : {}),
      ...(n.remoteOps ? { remoteOps: true } : {}),
      ...(n.powerOut ? { powerOut: true } : {}),
      ...(n.marsGroup ? { marsGroup: n.marsGroup } : {}),
      ...(n.marsConflictIds ? { marsConflictIds: [...n.marsConflictIds] } : {}),
      ...(meta.isMarsChild ? { isMarsChild: true } : {}),
      enabledInGreybox: meta.enabledInGreybox ?? true,
    }
  })

export const ADLER_INVENTORY_COUNTS = {
  contact: ADLER_AUTHORED_STANDS.filter(
    s => !s.isMarsChild && (s.zone === 'PIER_A' || s.zone === 'PIER_B' || s.zone === 'PIER_C'),
  ).length,
  remote: ADLER_AUTHORED_STANDS.filter(s => s.zone === 'REMOTE').length,
  helipads: ADLER_AUTHORED_STANDS.filter(s => !!s.helipad).length,
  eastRemote: ADLER_AUTHORED_STANDS.filter(s => s.zone === 'REMOTE' && !s.helipad).length,
  cargo: ADLER_AUTHORED_STANDS.filter(s => s.zone === 'CARGO').length,
  marsParents: ADLER_AUTHORED_STANDS.filter(s => !!s.marsGroup && !s.isMarsChild).length,
  marsChildren: ADLER_AUTHORED_STANDS.filter(s => !!s.isMarsChild).length,
  totalPrimary: ADLER_AUTHORED_STANDS.filter(s => !s.isMarsChild).length,
  total: ADLER_AUTHORED_STANDS.length,
  enabledInGreybox: ADLER_AUTHORED_STANDS.filter(s => s.enabledInGreybox && !s.isMarsChild).length,
} as const
