import type { Aircraft, Options, Runway, SimState, Wake } from '../types'
import { getAirport } from '../airports'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { perf } from '../flight/physics'
import { graphIndex } from '../surface/rails'
import { resolveTurnaroundPolicy } from './turnaround-policy'

export type TimetableStatus =
  | 'SCHEDULED'
  | 'ADMITTED'
  | 'AIRBORNE'
  | 'GO_AROUND'
  | 'LANDED'
  | 'IN_BLOCK'
  | 'TURNING'
  | 'OFF_BLOCK'
  | 'TAXI_OUT'
  | 'AIRBORNE_DEP'
  | 'DELAYED'
  | 'DIVERTED'
  | 'CANCELLED'
  | 'COLLISION'

export type TimetableReason =
  | 'Awaiting inbound'
  | 'Late inbound'
  | 'Go-around'
  | 'Tug en route'
  | 'Stand occupied'
  | 'Runway closed'
  | 'Fuel delay'
  | 'Stand changed'
  | 'Runway changed'
  | 'Inbound diverted'
  | 'Inbound collision'
  | 'Collision'
  | 'Diverted'
  | 'Cancelled'
  | null

/**
 * Authoritative timetable movement ledger entry (Alder Estuary brief §3).
 *
 * All time fields are day-continuous UTC seconds from `operatingDate 00:00:00Z`
 * so midnight rollover (`>= 86400`) sorts, compares, and displays (`+1D`) cleanly.
 * `scheduled*` timestamps are immutable once seeded; `estimated*` move with live
 * conditions; `actual*` are written ONLY from real simulation state transitions.
 */
export interface TimetableMovement {
  /** Stable unique movement key — never derived from reusable callsigns. */
  movementId: string
  /** Stable rotation key linking an inbound arrival to its outbound departure. */
  rotationId: string
  /** Scheduled commercial flight number (display & search). */
  flightNumber: string
  /** Current operational callsign (label only; rotates when outbound leg readies). */
  callsign: string
  carrier: string
  type: string
  wake: Wake
  kind: 'arrival' | 'departure'
  origin: string
  destination: string
  operatingDate: string
  seed: string
  /** Shift start UTC clock (seconds since operatingDate 00:00Z) so absNow = epochStartClock + s.time. */
  epochStartClock: number
  /** Simulation second when arrival enters local airspace (separate from ETA & scheduled in-block). */
  admitAt: number | null
  admitted: boolean
  /** Linked live/historical aircraft ID — set ONLY after admission (never faked for scheduled-only rows). */
  aircraftId?: string
  registration?: string

  // Immutable planned schedule
  plannedRunway: string
  plannedStand: string
  scheduledInBlockAt: number | null
  scheduledOffBlockAt: number | null

  // Live current/used assignments
  runway: string
  stand: string

  // Dynamic forecasts (updated from simulation state; null when cleared e.g. go-around)
  estimatedLandingAt: number | null
  estimatedInBlockAt: number | null
  estimatedOffBlockAt: number | null
  estimatedTakeoffAt: number | null

  // Authoritative actuals (written ONLY from real transitions)
  actualLandingAt: number | null
  actualInBlockAt: number | null
  actualOffBlockAt: number | null
  actualTakeoffAt: number | null

  status: TimetableStatus
  reason: TimetableReason
  updatedAtTick: number
  changedStand?: boolean
  changedRunway?: boolean
  terminalOutcome?: 'DIVERTED' | 'CANCELLED' | 'COLLISION'
}

export const DEFAULT_OPERATING_DATE = '2026-12-22'
export const APPROACH_EST_SEC = 285
export const TAXI_IN_EST_SEC = 220
export const TAXI_OUT_EST_SEC = 260
export const GO_AROUND_PENALTY_SEC = 330

interface PlannedTurnInput {
  airport: Options['airport']
  type: string
  origin?: string
  carrier?: string
  standId?: string
  registration?: string
  rate?: number
}

/** Shared route- and size-aware turnaround target used by seeding and live forecasts. */
function plannedTurnSec(input: PlannedTurnInput): number {
  const mod = getAirport(input.airport)
  const wake = perf[input.type]?.wake ?? 'M'
  const standNode = input.standId ? graphIndex(mod.data.graph).nodes.get(input.standId) : undefined
  return resolveTurnaroundPolicy({
    catalogue: mod.routeCatalogue,
    origin: input.origin,
    type: input.type,
    wake,
    livery: input.carrier,
    registration: input.registration,
    standId: input.standId,
    standNode,
    rate: input.rate ?? 1,
  }).targetDurationS
}

interface SeedLeg {
  carrier: string
  type: string
  origin: string
  destination: string
  plannedStand: string
  admitAt: number
  plannedTurnSec: number
  tightTurn?: boolean
}

function hashSeed(input: string): number {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0) || 1
}

function createRng(seed: string): () => number {
  let x = hashSeed('TIMETABLE|' + seed)
  return () => {
    x ^= x << 13
    x ^= x >>> 17
    x ^= x << 5
    return (x >>> 0) / 4294967296
  }
}

function pickStandFor(carrier: string, type: string, idx: number): string {
  if (carrier === 'FRT') return type === 'B748' ? (idx % 2 === 0 ? 'F01' : 'F03') : idx % 2 === 0 ? 'F02' : 'F04'
  if (type === 'A388') return idx % 2 === 0 ? 'C11' : 'C20'
  if (carrier === 'SLV' || carrier === 'HLI' || carrier === 'CHX' || type === 'H135' || type === 'AW139' || type === 'S92') {
    return `HLI${String(idx % 6).padStart(2, '0')}`
  }
  const wake = perf[type]?.wake ?? 'M'
  if (wake === 'H' || wake === 'J') {
    const wide = [
      'B15', 'B16', 'B17', 'B18', 'B19', 'B20', 'B21', 'B22', 'B23', 'B24',
      'C01', 'C02', 'C03', 'C04', 'C05', 'C06', 'C07', 'C08', 'C09', 'C10',
      'C12', 'C13', 'C14', 'C15', 'C16', 'C17', 'C18', 'C19',
    ]
    return wide[idx % wide.length]
  }
  if (['AT76', 'DH8D', 'CRJ9', 'E75L', 'E190'].includes(type)) {
    const small = ['A01', 'A02', 'A03', 'A04', 'A05', 'A06', 'A07', 'A08']
    return small[idx % small.length]
  }
  const medium = [
    ...Array.from({ length: 24 }, (_, i) => `A${String(i + 9).padStart(2, '0')}`),
    ...Array.from({ length: 14 }, (_, i) => `B${String(i + 1).padStart(2, '0')}`),
  ]
  return medium[idx % medium.length]
}

function buildGenericSeedBank(opts: Options, rng: () => number): SeedLeg[] {
  const mod = getAirport(opts.airport)
  const rate = opts.turnaroundRate ?? 1
  const scale = Math.max(0.25, opts.traffic || 1)
  const spacing = (base: number) => Math.max(60, Math.round(base / Math.min(1.8, scale)))
  const nodes = mod.data.graph.nodes as readonly {
    id: string
    kind: string
    maxCode?: string
    standSize?: string
    helipad?: boolean
  }[]
  const codeSpan: Record<string, number> = { C: 36, D: 52, E: 65, F: 80 }
  const standNodes = nodes.filter(n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY')
  const maxStandSpan = standNodes.reduce((m, n) => Math.max(m, codeSpan[n.maxCode ?? 'C'] ?? 36), 36)
  const minRunwayLen = mod.data.strips.flat().reduce((m, r) => {
    const holdOffset = r.holds?.[0]?.offset ?? 0
    return Math.min(m, r.tora - holdOffset - 70)
  }, Infinity)
  const largeStands = standNodes.filter(n => n.standSize === 'LARGE' || n.maxCode === 'E' || n.maxCode === 'F').map(n => n.id)
  const mediumStands = standNodes
    .filter(n => !largeStands.includes(n.id) && (n.standSize === 'MEDIUM' || n.maxCode === 'D'))
    .map(n => n.id)
  const smallStands = standNodes
    .filter(n => !largeStands.includes(n.id) && !mediumStands.includes(n.id))
    .map(n => n.id)
  const fallbackStands = standNodes.map(n => n.id)
  const maintenanceActive = !!opts.maintenance && mod.data.strips.length > 1

  const canOperate = (type: string): boolean => {
    const spec = perf[type]
    if (!spec) return false
    if (isHeliType(type)) return standNodes.some(n => !!n.helipad)
    if (spec.span > maxStandSpan) return false
    if (Number.isFinite(minRunwayLen) && spec.required * 1.1 > minRunwayLen) return false
    return true
  }

  const pickStand = (type: string, idx: number): string => {
    const spec = perf[type]
    const span = spec?.span ?? 35
    const wake = spec?.wake ?? 'M'
    if (largeStands.length && (wake === 'H' || wake === 'J' || span > 52)) return largeStands[idx % largeStands.length]
    if (mediumStands.length && (span > 35.9 || ['A321', 'A21N', 'B739', 'B752', 'B763'].includes(type))) {
      return mediumStands[idx % mediumStands.length]
    }
    if (smallStands.length) return smallStands[idx % smallStands.length]
    if (mediumStands.length) return mediumStands[idx % mediumStands.length]
    if (largeStands.length) return largeStands[idx % largeStands.length]
    return fallbackStands[idx % Math.max(1, fallbackStands.length)] ?? ''
  }

  const catalogue = mod.routeCatalogue
  const allCataloguePorts = [
    ...(catalogue?.domesticPorts ?? []),
    ...(catalogue?.intlClosePorts ?? []),
    ...(catalogue?.intlFarPorts ?? []),
    ...(catalogue?.cargoPorts ?? []),
  ]
  const portsFor = (type: string): readonly string[] => {
    const wake = perf[type]?.wake ?? 'M'
    const chosen =
      wake === 'H' || wake === 'J'
        ? (catalogue?.intlFarPorts ?? [])
        : wake === 'L' || ['AT76', 'DH8D', 'C510', 'C56X'].includes(type)
          ? (catalogue?.domesticPorts ?? [])
          : (catalogue?.intlClosePorts ?? [])
    return chosen.length ? chosen : allCataloguePorts.length ? allCataloguePorts : [opts.airport]
  }

  const pairs: { carrier: string; type: string; weight: number }[] = []
  for (const c of mod.traffic.carriers) {
    for (const t of [...c.shortHaul, ...c.longHaul]) {
      if (!canOperate(t)) continue
      if (maintenanceActive && (perf[t]?.wake === 'H' || perf[t]?.wake === 'J')) continue
      pairs.push({ carrier: c.icao, type: t, weight: Math.max(1, c.weight) })
    }
  }
  const defaultCarrier = mod.traffic.defaultNarrowbodyCarrier || mod.traffic.carriers[0]?.icao || 'ALB'
  if (!pairs.length) pairs.push({ carrier: defaultCarrier, type: 'A320', weight: 1 })
  const totalWeight = pairs.reduce((s, p) => s + p.weight, 0)
  const drawPair = (): { carrier: string; type: string } => {
    let r = rng() * totalWeight
    for (const p of pairs) {
      r -= p.weight
      if (r <= 0) return p
    }
    return pairs[0]
  }

  const bank: SeedLeg[] = []
  const pushLeg = (carrier: string, type: string, admitAt: number, idx: number) => {
    const ports = portsFor(type)
    const origin = ports[Math.floor(rng() * ports.length)]
    const destination = ports[Math.floor(rng() * ports.length)]
    const plannedStand = pickStand(type, idx)
    bank.push({
      carrier,
      type,
      origin,
      destination,
      plannedStand,
      admitAt,
      plannedTurnSec: plannedTurnSec({
        airport: opts.airport,
        type,
        origin,
        carrier,
        standId: plannedStand,
        rate,
      }),
    })
  }

  // Opening wave: narrowbody first, then regional/medium, and 1 widebody when supported.
  const smallPair = pairs.find(p => perf[p.type]?.wake === 'M' && (perf[p.type]?.span ?? 36) <= 36) ?? pairs[0]
  const propPair = pairs.find(p => ['AT76', 'DH8D', 'CRJ9', 'E75L', 'C56X', 'C510'].includes(p.type)) ?? smallPair
  const medPair = pairs.find(p => ['A321', 'A21N', 'B739', 'B752', 'B763'].includes(p.type)) ?? smallPair
  const heavyPair = !maintenanceActive ? pairs.find(p => perf[p.type]?.wake === 'H' || perf[p.type]?.wake === 'J') : undefined
  const opening: { carrier: string; type: string; admitAt: number }[] = [
    { ...smallPair, admitAt: 8 },
    { ...propPair, admitAt: spacing(155) },
    { ...medPair, admitAt: spacing(320) },
    ...(heavyPair ? [{ ...heavyPair, admitAt: spacing(540) }] : []),
  ]
  opening.forEach((leg, i) => pushLeg(leg.carrier, leg.type, leg.admitAt, i))

  let cursor = bank[bank.length - 1]?.admitAt ?? 8
  for (let i = 0; i < 34; i++) {
    cursor += spacing(260 + Math.floor(rng() * 140))
    const p = drawPair()
    pushLeg(p.carrier, p.type, cursor, i + opening.length)
  }
  return bank
}

function buildSeedBank(opts: Options, rng: () => number): SeedLeg[] {
  if (opts.airport.toUpperCase() !== 'ADLER') return buildGenericSeedBank(opts, rng)
  const rate = opts.turnaroundRate ?? 1
  const scale = Math.max(0.25, opts.traffic || 1)
  const spacing = (base: number) => Math.max(60, Math.round(base / Math.min(1.8, scale)))

  // Core opening mixed bank covering EVERY core fleet row (brief §2):
  // Narrowbody first at t = 8s so cold start opens briskly on Alder Pier A.
  const coreBank: Omit<SeedLeg, 'plannedTurnSec'>[] = [
    { carrier: 'NLD', type: 'A320', origin: 'EHAM', destination: 'EKCH', plannedStand: 'A01', admitAt: 8 },
    { carrier: 'CLV', type: 'AT76', origin: 'EIDW', destination: 'EIDW', plannedStand: 'A02', admitAt: spacing(135) },
    { carrier: 'HLI', type: 'H135', origin: 'EGLW', destination: 'EGKB', plannedStand: 'HLI00', admitAt: spacing(205), tightTurn: true },
    { carrier: 'SLV', type: 'C172', origin: 'EGKB', destination: 'LFOB', plannedStand: 'HLI01', admitAt: spacing(260), tightTurn: true },
    { carrier: 'ALB', type: 'E190', origin: 'EDDF', destination: 'EBBR', plannedStand: 'A03', admitAt: spacing(390) },
    { carrier: 'VLR', type: 'B738', origin: 'LFPG', destination: 'LFPG', plannedStand: 'A09', admitAt: spacing(520) },
    { carrier: 'HLI', type: 'AW139', origin: 'EGGW', destination: 'EGLW', plannedStand: 'HLI02', admitAt: spacing(600) },
    { carrier: 'NRD', type: 'A359', origin: 'EKCH', destination: 'KJFK', plannedStand: 'B15', admitAt: spacing(680) },
    { carrier: 'TRN', type: 'B77W', origin: 'KJFK', destination: 'KLAX', plannedStand: 'B16', admitAt: spacing(845) },
    { carrier: 'CRN', type: 'A388', origin: 'OMDB', destination: 'OMDB', plannedStand: 'C11', admitAt: spacing(1030) },
    { carrier: 'FRT', type: 'B748', origin: 'ELLX', destination: 'PANC', plannedStand: 'F01', admitAt: spacing(1220) },
    { carrier: 'CHX', type: 'C510', origin: 'EGGW', destination: 'EHBK', plannedStand: 'HLI03', admitAt: spacing(1410) },
    { carrier: 'HLI', type: 'S92', origin: 'EGPB', destination: 'EGLW', plannedStand: 'HLI04', admitAt: spacing(1560) },
  ]
  const bank: SeedLeg[] = coreBank.map(leg => ({
    ...leg,
    plannedTurnSec: plannedTurnSec({
      airport: opts.airport,
      type: leg.type,
      origin: leg.origin,
      carrier: leg.carrier,
      standId: leg.plannedStand,
      rate,
    }),
  }))
  const catalogue = getAirport(opts.airport).routeCatalogue
  const allCataloguePorts = [
    ...(catalogue?.domesticPorts ?? []),
    ...(catalogue?.intlClosePorts ?? []),
    ...(catalogue?.intlFarPorts ?? []),
    ...(catalogue?.cargoPorts ?? []),
  ]
  const portsFor = (carrier: string, type: string): readonly string[] => {
    const wake = perf[type]?.wake ?? 'M'
    const chosen =
      carrier === 'FRT'
        ? (catalogue?.cargoPorts ?? [])
        : carrier === 'SLV' || carrier === 'CHX' || carrier === 'HLI'
          ? (catalogue?.domesticPorts ?? [])
          : wake === 'H' || wake === 'J'
            ? (catalogue?.intlFarPorts ?? [])
            : (catalogue?.intlClosePorts ?? [])
    return chosen.length ? chosen : allCataloguePorts.length ? allCataloguePorts : ['ADLER']
  }

  // Extend deterministically across a ~150 min bank so night shifts cross midnight (+1D).
  const pool: [string, string][] = [
    ['NLD', 'E190'],
    ['NLD', 'B738'],
    ['ALB', 'A320'],
    ['ALB', 'B789'],
    ['RHD', 'A319'],
    ['RHD', 'A359'],
    ['CLV', 'AT76'],
    ['NRD', 'A20N'],
    ['VLR', 'A320'],
    ['TRN', 'A339'],
    ['CRN', 'B77W'],
    ['FRT', 'B748'],
    ['SLV', 'C56X'],
    ['CHX', 'C510'],
    ['HLI', 'H135'],
    ['HLI', 'AW139'],
    ['HLI', 'S92'],
  ]

  let cursor = bank[bank.length - 1].admitAt
  for (let i = 0; i < 34; i++) {
    cursor += spacing(240 + Math.floor(rng() * 140))
    const pick = pool[Math.floor(rng() * pool.length)]
    const [rawCarrier, rawType] = pick
    const type = opts.maintenance && (perf[rawType]?.wake === 'H' || perf[rawType]?.wake === 'J') ? 'A320' : rawType
    const carrier = type !== rawType ? 'NLD' : rawCarrier
    const ports = portsFor(carrier, type)
    const origin = ports[Math.floor(rng() * ports.length)]
    const destination = ports[Math.floor(rng() * ports.length)]
    const plannedStand = pickStandFor(carrier, type, i + 10)
    bank.push({
      carrier,
      type,
      origin,
      destination,
      plannedStand,
      admitAt: cursor,
      plannedTurnSec: plannedTurnSec({
        airport: opts.airport,
        type,
        origin,
        carrier,
        standId: plannedStand,
        rate,
      }),
    })
  }
  return bank
}

/**
 * Generates the deterministic opening future timetable at tick 0.
 * Zero aircraft are live on stands or in airspace — every row starts `SCHEDULED`.
 */
export function createInitialTimetable(
  opts: Options,
  runways: Runway[],
  startClock: number,
  seed: string,
): TimetableMovement[] {
  const rng = createRng(seed)
  const arrRwy = runways.find(r => r.active === 'ARR' || r.active === 'MIX')?.id ?? runways[0]?.id ?? ''
  const depRwy = runways.find(r => r.active === 'DEP' || r.active === 'MIX')?.id ?? runways[0]?.id ?? ''
  const bank = buildSeedBank(opts, rng)
  const rows: TimetableMovement[] = []
  const usedNums = new Set<string>()

  bank.forEach((leg, i) => {
    const wake = perf[leg.type]?.wake ?? 'M'
    let inNum = ''
    let outNum = ''
    do {
      inNum = leg.carrier + (100 + Math.floor(rng() * 880))
    } while (usedNums.has(inNum))
    usedNums.add(inNum)
    do {
      outNum = leg.carrier + (100 + Math.floor(rng() * 880))
    } while (usedNums.has(outNum))
    usedNums.add(outNum)

    const rotationId = `ROT-${String(i + 1).padStart(4, '0')}`
    const arrId = `MV-${String(i * 2 + 1).padStart(4, '0')}`
    const depId = `MV-${String(i * 2 + 2).padStart(4, '0')}`

    const estLand = startClock + leg.admitAt + APPROACH_EST_SEC
    const estInBlock = estLand + TAXI_IN_EST_SEC
    // Tight-turn leg showcases late-inbound cascade automatically when arrival slips.
    const plannedOffBlock = estInBlock + (leg.tightTurn ? Math.max(180, leg.plannedTurnSec - 180) : leg.plannedTurnSec)
    const estOffBlock = estInBlock + leg.plannedTurnSec
    const estTakeoff = estOffBlock + TAXI_OUT_EST_SEC

    const arrRowRwy = isHeliType(leg.type) ? arrRwy : ''
    rows.push({
      movementId: arrId,
      rotationId,
      flightNumber: inNum,
      callsign: inNum,
      carrier: leg.carrier,
      type: leg.type,
      wake,
      kind: 'arrival',
      origin: leg.origin,
      destination: opts.airport,
      operatingDate: DEFAULT_OPERATING_DATE,
      seed,
      epochStartClock: startClock,
      admitAt: leg.admitAt,
      admitted: false,
      plannedRunway: arrRowRwy,
      plannedStand: leg.plannedStand,
      scheduledInBlockAt: estInBlock,
      scheduledOffBlockAt: null,
      runway: arrRowRwy,
      stand: leg.plannedStand,
      estimatedLandingAt: estLand,
      estimatedInBlockAt: estInBlock,
      estimatedOffBlockAt: null,
      estimatedTakeoffAt: null,
      actualLandingAt: null,
      actualInBlockAt: null,
      actualOffBlockAt: null,
      actualTakeoffAt: null,
      status: 'SCHEDULED',
      reason: null,
      updatedAtTick: 0,
    })

    rows.push({
      movementId: depId,
      rotationId,
      flightNumber: outNum,
      callsign: outNum,
      carrier: leg.carrier,
      type: leg.type,
      wake,
      kind: 'departure',
      origin: opts.airport,
      destination: leg.destination,
      operatingDate: DEFAULT_OPERATING_DATE,
      seed,
      epochStartClock: startClock,
      admitAt: null,
      admitted: false,
      plannedRunway: depRwy,
      plannedStand: leg.plannedStand,
      scheduledInBlockAt: null,
      scheduledOffBlockAt: plannedOffBlock,
      runway: depRwy,
      stand: leg.plannedStand,
      estimatedLandingAt: null,
      estimatedInBlockAt: null,
      estimatedOffBlockAt: estOffBlock,
      estimatedTakeoffAt: estTakeoff,
      actualLandingAt: null,
      actualInBlockAt: null,
      actualOffBlockAt: null,
      actualTakeoffAt: null,
      status: estOffBlock > plannedOffBlock ? 'DELAYED' : 'SCHEDULED',
      reason: estOffBlock > plannedOffBlock ? 'Late inbound' : 'Awaiting inbound',
      updatedAtTick: 0,
    })
  })

  return rows
}

function nowAbs(s: SimState, row: TimetableMovement): number {
  return row.epochStartClock + s.time
}

function tickOf(s: SimState): number {
  return Math.round(s.time * 60)
}

export function findInboundTimetableMovement(s: SimState, a: Aircraft): TimetableMovement | undefined {
  if (!s.timetable) return undefined
  if (a.movementId) {
    const byId = s.timetable.find(r => r.movementId === a.movementId)
    if (byId) return byId
  }
  return s.timetable.find(r => r.aircraftId === a.id && r.kind === 'arrival')
}

function findOutboundByRotation(s: SimState, rotationId: string): TimetableMovement | undefined {
  return s.timetable?.find(r => r.rotationId === rotationId && r.kind === 'departure')
}

function findOutbound(s: SimState, a: Aircraft): TimetableMovement | undefined {
  if (!s.timetable) return undefined
  const inbound = findInboundTimetableMovement(s, a)
  if (inbound) {
    const linked = findOutboundByRotation(s, inbound.rotationId)
    if (linked) return linked
  }
  return s.timetable.find(r => r.aircraftId === a.id && r.kind === 'departure')
}

export function nextScheduledArrival(s: SimState): TimetableMovement | undefined {
  return s.timetable
    ?.filter(r => r.kind === 'arrival' && !r.admitted && r.status !== 'CANCELLED' && r.status !== 'DIVERTED')
    .sort((a, b) => (a.admitAt ?? Infinity) - (b.admitAt ?? Infinity))[0]
}

export function syncTimetableAdmitted(s: SimState, row: TimetableMovement, a: Aircraft): void {
  const tick = tickOf(s)
  const abs = nowAbs(s, row)
  row.admitted = true
  row.aircraftId = a.id
  row.registration = a.registration
  row.callsign = a.callsign
  row.runway = a.runway
  if (a.stand) {
    row.stand = a.stand
    row.changedStand = a.stand !== row.plannedStand
  }
  row.status = 'ADMITTED'
  row.estimatedLandingAt = abs + Math.max(20, Math.round(a.distance / Math.max(35, a.gs || 80)))
  row.estimatedInBlockAt = row.estimatedLandingAt + TAXI_IN_EST_SEC
  row.reason = row.changedStand ? 'Stand changed' : null
  row.updatedAtTick = tick
  const out = findOutboundByRotation(s, row.rotationId)
  if (out && out.status !== 'CANCELLED') {
    out.aircraftId = a.id
    out.registration = a.registration
    if (a.stand) {
      out.stand = a.stand
      out.changedStand = a.stand !== out.plannedStand
    }
    const turn = plannedTurnSec({
      airport: s.airport,
      type: row.type,
      origin: row.origin,
      carrier: out.carrier,
      standId: out.stand,
      registration: a.registration,
      rate: s.options.turnaroundRate ?? 1,
    })
    out.estimatedOffBlockAt = row.estimatedInBlockAt + turn
    out.estimatedTakeoffAt = out.estimatedOffBlockAt + TAXI_OUT_EST_SEC
    if (out.scheduledOffBlockAt !== null && out.estimatedOffBlockAt > out.scheduledOffBlockAt) {
      out.status = 'DELAYED'
      out.reason = 'Late inbound'
    }
    out.updatedAtTick = tick
  }
}

export function syncTimetableRunwayChanged(s: SimState, a: Aircraft, newRunway: string): void {
  const row = a.kind === 'arrival' ? findInboundTimetableMovement(s, a) : findOutbound(s, a)
  if (!row) return
  row.runway = newRunway
  row.changedRunway = !!row.plannedRunway && newRunway !== row.plannedRunway
  if (row.changedRunway) row.reason = 'Runway changed'
  row.updatedAtTick = tickOf(s)
}

export function syncTimetableStandAssigned(s: SimState, a: Aircraft, standId: string): void {
  const row = findInboundTimetableMovement(s, a)
  if (!row || !standId) return
  row.stand = standId
  row.changedStand = standId !== row.plannedStand
  if (row.changedStand) row.reason = 'Stand changed'
  row.updatedAtTick = tickOf(s)
  const out = findOutboundByRotation(s, row.rotationId)
  if (out && out.actualOffBlockAt === null && !out.terminalOutcome) {
    out.stand = standId
    out.changedStand = standId !== out.plannedStand
    if (row.actualInBlockAt === null && row.estimatedInBlockAt !== null && s.timetable) {
      const turn = plannedTurnSec({
        airport: s.airport,
        type: row.type,
        origin: row.origin,
        carrier: out.carrier,
        standId,
        registration: row.registration,
        rate: s.options.turnaroundRate ?? 1,
      })
      out.estimatedOffBlockAt = row.estimatedInBlockAt + turn
      out.estimatedTakeoffAt = out.estimatedOffBlockAt + TAXI_OUT_EST_SEC
      if (out.scheduledOffBlockAt !== null && out.estimatedOffBlockAt > out.scheduledOffBlockAt) {
        out.status = 'DELAYED'
        out.reason = 'Late inbound'
      }
    }
    out.updatedAtTick = tickOf(s)
  }
}

export function syncTimetableGoAround(s: SimState, a: Aircraft): void {
  const row = findInboundTimetableMovement(s, a)
  if (!row || row.terminalOutcome) return
  const tick = tickOf(s)
  row.status = 'GO_AROUND'
  // Brief §3: Go-around clears provisional landing forecast until re-established; never writes actualLandingAt.
  row.estimatedLandingAt = null
  row.estimatedInBlockAt = null
  row.reason = 'Go-around'
  row.updatedAtTick = tick
  const out = findOutboundByRotation(s, row.rotationId)
  if (out && out.actualOffBlockAt === null && out.status !== 'CANCELLED') {
    const base = Math.max(out.estimatedOffBlockAt ?? out.scheduledOffBlockAt ?? nowAbs(s, out), nowAbs(s, out) + GO_AROUND_PENALTY_SEC)
    out.estimatedOffBlockAt = base + GO_AROUND_PENALTY_SEC
    out.estimatedTakeoffAt = out.estimatedOffBlockAt + TAXI_OUT_EST_SEC
    out.status = 'DELAYED'
    out.reason = 'Go-around'
    out.updatedAtTick = tick
  }
}

export function syncTimetableTouchdown(s: SimState, a: Aircraft): void {
  const row = findInboundTimetableMovement(s, a)
  if (!row || row.terminalOutcome) return
  const abs = nowAbs(s, row)
  row.actualLandingAt = abs
  row.estimatedLandingAt = abs
  row.estimatedInBlockAt = abs + TAXI_IN_EST_SEC
  row.runway = a.runway
  row.changedRunway = !!row.plannedRunway && a.runway !== row.plannedRunway
  row.status = 'LANDED'
  row.reason = null
  row.updatedAtTick = tickOf(s)
}

export function syncTimetableInBlock(s: SimState, a: Aircraft): void {
  const row = findInboundTimetableMovement(s, a)
  if (!row || row.terminalOutcome) return
  const abs = nowAbs(s, row)
  const tick = tickOf(s)
  row.actualInBlockAt = abs
  row.estimatedInBlockAt = abs
  row.stand = a.stand || row.stand
  row.changedStand = row.stand !== row.plannedStand
  row.status = 'IN_BLOCK'
  row.reason = null
  row.updatedAtTick = tick

  const out = findOutboundByRotation(s, row.rotationId)
  if (out && out.status !== 'CANCELLED') {
    out.stand = row.stand
    out.changedStand = out.stand !== out.plannedStand
    const turn =
      a.turnaroundEnd > s.time
        ? Math.round(a.turnaroundEnd - s.time)
        : plannedTurnSec({
            airport: s.airport,
            type: row.type,
            origin: row.origin,
            carrier: row.carrier,
            standId: out.stand,
            registration: a.registration,
            rate: s.options.turnaroundRate ?? 1,
          })
    out.estimatedOffBlockAt = abs + turn
    out.estimatedTakeoffAt = out.estimatedOffBlockAt + TAXI_OUT_EST_SEC
    out.status = out.scheduledOffBlockAt !== null && out.estimatedOffBlockAt > out.scheduledOffBlockAt ? 'DELAYED' : 'TURNING'
    out.reason = out.status === 'DELAYED' ? 'Late inbound' : null
    out.updatedAtTick = tick
  }
}

export function syncTimetableOutboundReady(s: SimState, a: Aircraft): void {
  const out = findOutbound(s, a)
  if (!out || out.terminalOutcome) return
  const abs = nowAbs(s, out)
  out.callsign = a.callsign
  out.aircraftId = a.id
  out.registration = a.registration
  out.runway = a.runway
  out.changedRunway = a.runway !== out.plannedRunway
  out.stand = a.stand || out.stand
  out.estimatedOffBlockAt = Math.max(abs, out.estimatedOffBlockAt ?? abs)
  out.estimatedTakeoffAt = out.estimatedOffBlockAt + TAXI_OUT_EST_SEC
  out.status = out.scheduledOffBlockAt !== null && out.estimatedOffBlockAt > out.scheduledOffBlockAt ? 'DELAYED' : 'TURNING'
  out.reason = null
  out.updatedAtTick = tickOf(s)
}

export function syncTimetableTobt(s: SimState, a: Aircraft): void {
  if (!a.acdm || a.acdm.aobt !== undefined) return
  const row = findInboundTimetableMovement(s, a)
  const out = row ? findOutboundByRotation(s, row.rotationId) : findOutbound(s, a)
  if (!out || out.actualOffBlockAt !== null || out.terminalOutcome) return
  const absNow = nowAbs(s, out)
  const deltaS = Math.max(0, a.acdm.tobt - s.time)
  const nextOffBlock = Math.round(absNow + deltaS)
  if (out.estimatedOffBlockAt === null || Math.abs(out.estimatedOffBlockAt - nextOffBlock) >= 1) {
    out.estimatedOffBlockAt = nextOffBlock
    out.estimatedTakeoffAt = nextOffBlock + TAXI_OUT_EST_SEC
    out.updatedAtTick = tickOf(s)
  }
}

export function syncTimetableOffBlock(s: SimState, a: Aircraft): void {
  const out = findOutbound(s, a)
  if (!out || out.terminalOutcome) return
  const abs = nowAbs(s, out)
  out.actualOffBlockAt = abs
  out.estimatedOffBlockAt = abs
  out.estimatedTakeoffAt = abs + TAXI_OUT_EST_SEC
  out.callsign = a.callsign
  out.runway = a.runway
  out.status = 'OFF_BLOCK'
  out.reason = null
  out.updatedAtTick = tickOf(s)
}

export function syncTimetableTakeoff(s: SimState, a: Aircraft): void {
  const out = findOutbound(s, a)
  if (!out || out.terminalOutcome) return
  const abs = nowAbs(s, out)
  out.actualTakeoffAt = abs
  out.estimatedTakeoffAt = abs
  out.runway = a.runway
  out.changedRunway = a.runway !== out.plannedRunway
  out.status = 'AIRBORNE_DEP'
  out.reason = null
  out.updatedAtTick = tickOf(s)
}

export function syncTimetableDiverted(s: SimState, a: Aircraft, reason: TimetableReason = 'Diverted'): void {
  const row = findInboundTimetableMovement(s, a)
  if (!row) return
  const tick = tickOf(s)
  row.status = 'DIVERTED'
  row.terminalOutcome = 'DIVERTED'
  row.estimatedLandingAt = null
  row.estimatedInBlockAt = null
  row.reason = reason
  row.updatedAtTick = tick

  const out = findOutboundByRotation(s, row.rotationId)
  if (out && out.actualOffBlockAt === null && !out.terminalOutcome) {
    out.status = 'CANCELLED'
    out.terminalOutcome = 'CANCELLED'
    out.estimatedOffBlockAt = null
    out.estimatedTakeoffAt = null
    out.reason = 'Inbound diverted'
    out.updatedAtTick = tick
  }
}

export function syncTimetableCollision(s: SimState, a: Aircraft, b: Aircraft): void {
  const tick = tickOf(s)
  const mark = (ac: Aircraft) => {
    const row = ac.kind === 'departure' ? (findOutbound(s, ac) ?? findInboundTimetableMovement(s, ac)) : (findInboundTimetableMovement(s, ac) ?? findOutbound(s, ac))
    if (!row || row.terminalOutcome) return
    row.status = 'COLLISION'
    row.terminalOutcome = 'COLLISION'
    row.estimatedLandingAt = null
    row.estimatedInBlockAt = null
    row.estimatedOffBlockAt = null
    row.estimatedTakeoffAt = null
    row.reason = 'Collision'
    row.updatedAtTick = tick
    if (row.kind === 'arrival') {
      const out = findOutboundByRotation(s, row.rotationId)
      if (out && out.actualOffBlockAt === null && !out.terminalOutcome) {
        out.status = 'CANCELLED'
        out.terminalOutcome = 'CANCELLED'
        out.estimatedOffBlockAt = null
        out.estimatedTakeoffAt = null
        out.reason = 'Inbound collision'
        out.updatedAtTick = tick
      }
    }
  }
  mark(a)
  mark(b)
}

export function cancelTimetableMovement(s: SimState, movementId: string): { ok: boolean; message: string } {
  const row = s.timetable?.find(r => r.movementId === movementId)
  if (!row) return { ok: false, message: 'Movement not found in timetable.' }
  if (row.terminalOutcome) return { ok: false, message: 'Movement already closed.' }
  if (row.admitted && row.aircraftId && s.aircraft.some(a => a.id === row.aircraftId && a.state !== 'HANDED_OFF')) {
    return { ok: false, message: 'Aircraft already active — divert or manage on frequency instead.' }
  }
  const tick = tickOf(s)
  row.status = 'CANCELLED'
  row.terminalOutcome = 'CANCELLED'
  row.estimatedLandingAt = null
  row.estimatedInBlockAt = null
  row.estimatedOffBlockAt = null
  row.estimatedTakeoffAt = null
  row.reason = 'Cancelled'
  row.updatedAtTick = tick
  if (row.kind === 'arrival') {
    const out = findOutboundByRotation(s, row.rotationId)
    if (out && out.actualOffBlockAt === null && !out.terminalOutcome) {
      out.status = 'CANCELLED'
      out.terminalOutcome = 'CANCELLED'
      out.estimatedOffBlockAt = null
      out.estimatedTakeoffAt = null
      out.reason = 'Cancelled'
      out.updatedAtTick = tick
    }
  }
  return { ok: true, message: `${row.flightNumber} cancelled in timetable.` }
}

/** Test & scenario helper: delays an inbound leg and cascades to its linked outbound without spawning replacements. */
export function applyTimetableDelay(s: SimState, movementId: string, delaySeconds: number, reason: TimetableReason = 'Late inbound'): boolean {
  const row = s.timetable?.find(r => r.movementId === movementId)
  if (!row || row.terminalOutcome || delaySeconds <= 0) return false
  const tick = tickOf(s)
  if (row.kind === 'arrival') {
    if (!row.admitted && row.admitAt !== null) row.admitAt += delaySeconds
    if (row.estimatedLandingAt !== null) row.estimatedLandingAt += delaySeconds
    if (row.estimatedInBlockAt !== null) row.estimatedInBlockAt += delaySeconds
    row.status = row.admitted ? row.status : 'DELAYED'
    row.reason = reason
    row.updatedAtTick = tick
    const out = findOutboundByRotation(s, row.rotationId)
    if (out && out.actualOffBlockAt === null && !out.terminalOutcome) {
      if (out.estimatedOffBlockAt !== null) out.estimatedOffBlockAt += delaySeconds
      if (out.estimatedTakeoffAt !== null) out.estimatedTakeoffAt += delaySeconds
      if (out.scheduledOffBlockAt !== null && (out.estimatedOffBlockAt ?? 0) > out.scheduledOffBlockAt) {
        out.status = 'DELAYED'
      }
      out.reason = 'Late inbound'
      out.updatedAtTick = tick
    }
    return true
  }
  if (row.actualOffBlockAt === null) {
    if (row.estimatedOffBlockAt !== null) row.estimatedOffBlockAt += delaySeconds
    if (row.estimatedTakeoffAt !== null) row.estimatedTakeoffAt += delaySeconds
    row.status = 'DELAYED'
    row.reason = reason
    row.updatedAtTick = tick
    return true
  }
  return false
}

/** Refreshes dynamic forecasts & blocker reasons every simulated second (never modifies immutable schedules or creates aircraft). */
export function tickTimetableForecasts(s: SimState): void {
  if (!s.timetable?.length) return
  const tick = tickOf(s)
  const hasArrRwy = s.runways.some(r => r.active === 'ARR' || r.active === 'MIX')
  const hasDepRwy = s.runways.some(r => r.active === 'DEP' || r.active === 'MIX')
  const liveById = new Map<string, Aircraft>()
  for (const a of s.aircraft) {
    if (a.state !== 'HANDED_OFF') liveById.set(a.id, a)
  }

  for (const row of s.timetable) {
    if (row.terminalOutcome) continue
    const abs = nowAbs(s, row)
    if (row.kind === 'arrival') {
      if (!row.admitted) {
        if (!hasArrRwy && row.admitAt !== null && s.time >= row.admitAt) {
          row.reason = 'Runway closed'
          row.status = 'DELAYED'
          row.updatedAtTick = tick
        } else if (row.reason === 'Runway closed' && hasArrRwy) {
          row.reason = null
          row.status = 'SCHEDULED'
          row.updatedAtTick = tick
        }
        continue
      }
      const a = row.aircraftId ? liveById.get(row.aircraftId) : undefined
      if (!a) continue
      if (a.state === 'APPROACH' || a.state === 'FINAL' || a.state === 'FLARE') {
        row.status = a.state === 'FINAL' || a.state === 'FLARE' ? 'AIRBORNE' : 'ADMITTED'
        row.estimatedLandingAt = abs + Math.max(5, Math.round(a.distance / Math.max(35, a.gs || 80)))
        row.estimatedInBlockAt = row.estimatedLandingAt + TAXI_IN_EST_SEC
        row.runway = a.runway
        row.changedRunway = !!row.plannedRunway && a.runway !== row.plannedRunway
        if (a.stand) {
          row.stand = a.stand
          row.changedStand = a.stand !== row.plannedStand
        }
        row.updatedAtTick = tick
      }
      continue
    }

    // Departure forecasts & late-inbound cascade
    if (row.actualTakeoffAt !== null) continue
    const inbound = findInboundByRotation(s, row.rotationId)
    const a = row.aircraftId ? liveById.get(row.aircraftId) : undefined
    if (row.actualOffBlockAt !== null && a) {
      if (a.state === 'TAXI_OUT' || a.state === 'HOLD_SHORT' || a.state === 'LINE_UP' || a.state === 'TAKEOFF_ROLL') {
        row.status = 'TAXI_OUT'
      }
      if (!hasDepRwy) row.reason = 'Runway closed'
      else row.reason = null
      row.updatedAtTick = tick
      continue
    }

    if (inbound && inbound.actualInBlockAt === null && !inbound.terminalOutcome) {
      const turn = plannedTurnSec({
        airport: s.airport,
        type: row.type,
        origin: inbound.origin,
        carrier: row.carrier,
        standId: row.stand,
        registration: a?.registration,
        rate: s.options.turnaroundRate ?? 1,
      })
      const earliestOff = inbound.estimatedInBlockAt !== null ? inbound.estimatedInBlockAt + turn : null
      if (earliestOff !== null && earliestOff > (row.estimatedOffBlockAt ?? 0)) {
        row.estimatedOffBlockAt = earliestOff
        row.estimatedTakeoffAt = earliestOff + TAXI_OUT_EST_SEC
      }
      if (row.scheduledOffBlockAt !== null && (abs > row.scheduledOffBlockAt || (row.estimatedOffBlockAt ?? 0) > row.scheduledOffBlockAt)) {
        row.status = 'DELAYED'
        row.reason = inbound.status === 'GO_AROUND' ? 'Go-around' : 'Late inbound'
      } else {
        row.reason = inbound.status === 'GO_AROUND' ? 'Go-around' : 'Awaiting inbound'
      }
      row.updatedAtTick = tick
      continue
    }

    if (a && a.state === 'PARKED_AT_STAND') {
      if (a.rampStage === 'FUEL_DELAY' || a.rampStage === 'FUEL_SPILL') row.reason = 'Fuel delay'
      else if (a.rampStage === 'TUG_APPROACH') row.reason = 'Tug en route'
      else if (!hasDepRwy) row.reason = 'Runway closed'
      else row.reason = null
      if (a.turnaroundEnd > s.time) {
        row.estimatedOffBlockAt = abs + Math.round(a.turnaroundEnd - s.time)
        row.estimatedTakeoffAt = row.estimatedOffBlockAt + TAXI_OUT_EST_SEC
      }
      if (
        row.scheduledOffBlockAt !== null &&
        (abs > row.scheduledOffBlockAt || (row.estimatedOffBlockAt ?? 0) > row.scheduledOffBlockAt)
      ) {
        row.status = 'DELAYED'
        if (!row.reason) row.reason = 'Late inbound'
      }
      row.updatedAtTick = tick
    } else if (a && a.state === 'PUSHING_BACK' && a.rampStage === 'TUG_APPROACH') {
      row.reason = 'Tug en route'
      row.updatedAtTick = tick
    }
  }
}

function findInboundByRotation(s: SimState, rotationId: string): TimetableMovement | undefined {
  return s.timetable?.find(r => r.rotationId === rotationId && r.kind === 'arrival')
}
