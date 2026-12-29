import { FT, KT, NM, clamp, wakeDistance } from '../flight/physics'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { planCourse } from './planning'
import type { Aircraft, ArrivalQueueEntry, Runway, SimState, Wake } from '../types'

/**
 * Pure deterministic per-runway arrival queue & ILS join sequencing manager.
 * - Rotorcraft (`isHeliType`) stay strictly excluded from jet runway queues (`HLI00–HLI05` isolated).
 * - Plain serializable DTOs stored on `SimState.arrivalQueues[runwayId]`.
 * - Tie-breaks deterministically by `(queuedAt, distance, aircraftId)`.
 */

export const MAX_ILS_JOIN_NM = 12.5
export const BASE_FAF_NM = 8.15
export const MIN_FAF_NM = 4.0
export const ESTABLISHED_FINAL_NM = 8.5
export const ILS_QUEUE_RELEASE_GAP_NM = 6.0
export const ILS_QUEUE_RELEASE_ALT_FT = 200

function isEstablishedFinal(a: Aircraft): boolean {
  return !a.fms && a.distance <= ESTABLISHED_FINAL_NM * NM
}

function isQueueEligible(a: Aircraft): boolean {
  return (
    a.kind === 'arrival' &&
    !isHeliType(a.type) &&
    !!a.runway &&
    (a.state === 'APPROACH' || a.state === 'FINAL' || a.state === 'FLARE')
  )
}

function asWake(a: Pick<Aircraft, 'wake' | 'type'>): Wake {
  if (a.type?.toUpperCase() === 'B752') return 'H'
  return a.wake === 'J' || a.wake === 'H' || a.wake === 'L' ? a.wake : 'M'
}

export function requiredSpacingNm(
  lead: Pick<Aircraft, 'runway' | 'wake' | 'gs' | 'type'>,
  trail: Pick<Aircraft, 'runway' | 'wake' | 'gs' | 'type'>,
  state: Pick<SimState, 'weather' | 'stats'>,
): number {
  const reduced = state.stats.avgRot > 0 && state.stats.avgRot < 50 && state.weather.surface === 'DRY'
  const base =
    lead.runway === trail.runway
      ? wakeDistance(asWake(lead), asWake(trail), reduced, state.weather.lvp)
      : state.weather.lvp
        ? 6
        : state.weather.vmc
          ? 1.5
          : 2.15
  // Account for closing groundspeed compression on approach (trailer faster than leader adds buffer).
  const closingKt = Math.max(0, ((trail.gs || 0) - (lead.gs || 0)) / KT)
  const closingBufferNm = clamp((closingKt / 60) * 0.9, 0, 2.0)
  return Number((base + closingBufferNm).toFixed(2))
}

function ensureQueues(s: SimState): Record<string, ArrivalQueueEntry[]> {
  if (!s.arrivalQueues) s.arrivalQueues = {}
  return s.arrivalQueues
}

/** Look up an aircraft's live arrival queue entry (if any). */
export function getArrivalQueueEntry(
  s: Pick<SimState, 'arrivalQueues'>,
  aircraftId: string,
): ArrivalQueueEntry | undefined {
  const qs = s.arrivalQueues
  if (!qs) return undefined
  for (const list of Object.values(qs)) {
    const hit = list.find(e => e.aircraftId === aircraftId)
    if (hit) return hit
  }
  return undefined
}

/** Remove aircraft from every runway queue and re-rank followers contiguously (1..N). */
export function dequeueArrival(s: SimState, aircraftId: string): void {
  const qs = ensureQueues(s)
  for (const rwyId of Object.keys(qs)) {
    const prev = qs[rwyId]
    const next = prev.filter(e => e.aircraftId !== aircraftId)
    if (next.length !== prev.length) {
      for (let i = 0; i < next.length; i++) {
        next[i].rank = i + 1
        next[i].leadId = i > 0 ? next[i - 1].aircraftId : undefined
      }
      if (next.length === 0) delete qs[rwyId]
      else qs[rwyId] = next
    }
  }
}

export interface ComputedQueueSlot {
  rank: number
  leadId?: string
  spacingNm: number
  requestedFafM: number
  holdRequired: boolean
}

/** Shared hybrid comparator: established final by distance, pre-final by FIFO (`queuedAt`, `queueSeq`, `distance`, `id`). */
function compareQueueEntries(
  x: Pick<ArrivalQueueEntry, 'aircraftId' | 'queuedAt' | 'queueSeq'>,
  y: Pick<ArrivalQueueEntry, 'aircraftId' | 'queuedAt' | 'queueSeq'>,
  ax: Aircraft,
  ay: Aircraft,
): number {
  const fx = isEstablishedFinal(ax)
  const fy = isEstablishedFinal(ay)
  if (fx !== fy) return fx ? -1 : 1
  if (fx && fy) {
    const d = ax.distance - ay.distance
    if (Math.abs(d) > 50) return d
    return x.aircraftId < y.aircraftId ? -1 : x.aircraftId > y.aircraftId ? 1 : 0
  }
  if (x.queuedAt !== y.queuedAt) return x.queuedAt - y.queuedAt
  const sx = x.queueSeq ?? 0
  const sy = y.queueSeq ?? 0
  if (sx !== sy) return sx - sy
  const d = ax.distance - ay.distance
  if (Math.abs(d) > 50) return d
  return x.aircraftId < y.aircraftId ? -1 : x.aircraftId > y.aircraftId ? 1 : 0
}

/** Compute where an arriving aircraft slots into `runwayId`'s arrival queue without mutating `s`. */
export function computeQueueSlot(
  s: Pick<SimState, 'aircraft' | 'arrivalQueues' | 'weather' | 'stats'>,
  a: Aircraft,
  runwayId: string,
): ComputedQueueSlot {
  if (isHeliType(a.type) || a.kind !== 'arrival') {
    return { rank: 0, spacingNm: 0, requestedFafM: BASE_FAF_NM * NM, holdRequired: false }
  }
  const byId = new Map(s.aircraft.map(ac => [ac.id, ac]))
  const existing = (s.arrivalQueues?.[runwayId] ?? []).filter(
    e => e.aircraftId !== a.id && byId.has(e.aircraftId) && isQueueEligible(byId.get(e.aircraftId)!),
  )
  const ordered = existing
    .map(e => ({ entry: e, ac: byId.get(e.aircraftId)! }))
    .sort((x, y) => compareQueueEntries(x.entry, y.entry, x.ac, y.ac))

  // Compute parallel-runway stagger baseline from any other runway's closest conflicting arrival.
  let parallelFloorNm = BASE_FAF_NM
  for (const [rId, list] of Object.entries(s.arrivalQueues ?? {})) {
    if (rId === runwayId) continue
    for (const e of list) {
      const peer = byId.get(e.aircraftId)
      if (!peer || peer.id === a.id || !isQueueEligible(peer)) continue
      const stagger = requiredSpacingNm(peer, { ...a, runway: runwayId }, s)
      if (Math.abs(peer.distance / NM - BASE_FAF_NM) < stagger * 0.5) {
        parallelFloorNm = Math.max(parallelFloorNm, peer.distance / NM + stagger)
      }
    }
  }

  // FIFO clearance order: newly cleared aircraft appends to the tail behind earlier clearances.
  const leadAc = ordered.at(-1)?.ac
  if (!leadAc) {
    const needsParallel = parallelFloorNm > BASE_FAF_NM
    return {
      rank: 1,
      spacingNm: 0,
      requestedFafM: needsParallel ? clamp(parallelFloorNm, MIN_FAF_NM, MAX_ILS_JOIN_NM) * NM : 0,
      holdRequired: parallelFloorNm > MAX_ILS_JOIN_NM,
    }
  }

  const spacingNm = requiredSpacingNm(leadAc, { ...a, runway: runwayId }, s)
  const leadRefNm = Math.max(leadAc.distance / NM, MIN_FAF_NM)
  const desiredNm = Math.max(BASE_FAF_NM, leadRefNm + spacingNm, parallelFloorNm)
  const holdRequired = desiredNm > MAX_ILS_JOIN_NM
  return {
    rank: ordered.length + 1,
    leadId: leadAc.id,
    spacingNm,
    requestedFafM: clamp(desiredNm, MIN_FAF_NM, MAX_ILS_JOIN_NM) * NM,
    holdRequired,
  }
}

/**
 * True when a newly assigned `#2+` arrival would cut ahead of or compress behind its queue leader
 * if cleared directly onto the ILS — places the aircraft into a queue-gated holding orbit instead.
 */
export function shouldAutoHoldForSequence(
  s: Pick<SimState, 'aircraft'>,
  slot: ComputedQueueSlot,
  projectedDistM: number,
): boolean {
  if (slot.rank < 2 || !slot.leadId) return false
  if (slot.holdRequired) return true
  const lead = s.aircraft.find(x => x.id === slot.leadId)
  if (!lead) return false
  // Hold if the trailing aircraft would reach final closer than wake separation behind the leader
  // (or ahead of the leader's current distance).
  const minDistM = lead.distance + slot.spacingNm * NM * 0.9
  return projectedDistM < minDistM
}

/**
 * True when a queue-held arrival can safely leave its holding orbit and join the ILS behind its leader.
 * Uses actual projected `planCourse` track distance when `runway` is passed (never straight-line hold radius),
 * and always releases rank `#1` immediately so the queue head can never deadlock.
 */
export function canReleaseQueueHold(
  s: Pick<SimState, 'aircraft' | 'weather'>,
  a: Aircraft,
  entry: ArrivalQueueEntry,
  runway?: Runway,
): boolean {
  if (!entry.queueHold && entry.rank !== 1) return false
  if (entry.rank === 1 || !entry.leadId) return true
  const lead = s.aircraft.find(x => x.id === entry.leadId)
  if (!lead || lead.state === 'HANDED_OFF' || lead.z <= 2) return true
  const gapNeededM = Math.max(3.0, entry.spacingNm) * NM
  let projectedM = a.distance
  if (runway) {
    const requestedFafM = entry.requestedFafM > 0 ? entry.requestedFafM : undefined
    const course = planCourse(a, undefined, runway, s.weather, requestedFafM ? { requestedFafM } : undefined)
    projectedM = course.length + course.final
  }
  // Never release directly into a leader that is also still holding right in front of us.
  if (lead.fms?.kind === 'HOLD') return false
  // Anti-deadlock: if a much slower leader is still 15+ NM away (at least 6 NM farther out),
  // release the faster closer aircraft onto final instead of orbiting until fuel exhaustion.
  if (lead.distance >= 15 * NM && lead.distance - projectedM >= 6 * NM && a.gs > lead.gs + 15 * KT) {
    return true
  }
  // Once the leader has entered the ILS (!lead.fms), allow the next aircraft in hold to release
  // with at least 6 NM horizontal gap (or wider wake/LVP spacing) and 200 ft height difference.
  if (!lead.fms) {
    const ilsGapM = Math.max(ILS_QUEUE_RELEASE_GAP_NM, entry.spacingNm) * NM
    const altDiffFt = Math.abs(a.z - lead.z) / FT
    if (projectedM - lead.distance >= ilsGapM && altDiffFt >= ILS_QUEUE_RELEASE_ALT_FT) {
      return true
    }
    return lead.distance <= 3.5 * NM && projectedM >= Math.max(6.5 * NM, lead.distance + gapNeededM)
  }
  // Once #1 is actively inbound to the ILS (non-HOLD course, even >= 14 NM), release #2 early
  // when its projected course preserves >= 6 NM (or wake/LVP) gap AND safe ETA spacing against closure.
  const ilsGapM = Math.max(ILS_QUEUE_RELEASE_GAP_NM, entry.spacingNm) * NM
  if (projectedM - lead.distance >= ilsGapM) {
    const leadSpd = Math.max(80 * KT, lead.gs || 0)
    const trailSpd = Math.max(80 * KT, a.gs || 0)
    const leadEtaS = lead.distance / leadSpd
    const trailEtaS = projectedM / trailSpd
    const minSepS = gapNeededM / Math.max(60 * KT, Math.min(leadSpd, trailSpd))
    if (trailEtaS - leadEtaS >= minSepS) return true
  }
  if (lead.distance <= projectedM - gapNeededM && lead.distance < 14 * NM) {
    return true
  }
  return lead.distance <= 3.5 * NM && projectedM >= Math.max(6.5 * NM, lead.distance + gapNeededM)
}

/** Enqueue or move a fixed-wing arrival into `runwayId`'s arrival queue and return its entry. */
export function enqueueArrival(
  s: SimState,
  a: Aircraft,
  runwayId: string,
  timeS: number,
  queueHold = false,
): ArrivalQueueEntry | undefined {
  if (isHeliType(a.type) || a.kind !== 'arrival' || !runwayId) {
    dequeueArrival(s, a.id)
    return undefined
  }
  const slot = computeQueueSlot(s, a, runwayId)
  dequeueArrival(s, a.id)
  const qs = ensureQueues(s)
  const list = qs[runwayId] ?? []
  const seq = (s.arrivalQueueSeq ?? 0) + 1
  s.arrivalQueueSeq = seq
  const entry: ArrivalQueueEntry = {
    aircraftId: a.id,
    callsign: a.callsign,
    runway: runwayId,
    rank: slot.rank,
    queuedAt: timeS,
    queueSeq: seq,
    requestedFafM: slot.requestedFafM,
    spacingNm: slot.spacingNm,
    leadId: slot.leadId,
    holdRequired: slot.holdRequired || queueHold,
    queueHold,
    stage: isEstablishedFinal(a) ? 'FINAL' : a.fms && !queueHold ? 'INTERCEPTING' : 'QUEUED',
  }
  list.push(entry)
  qs[runwayId] = list
  reconcileArrivalQueues(s)
  return getArrivalQueueEntry(s, a.id)
}

/** Clear `queueHold` flag once an aircraft leaves its queue-gate holding orbit for final. */
export function releaseQueueHold(s: SimState, aircraftId: string): void {
  const e = getArrivalQueueEntry(s, aircraftId)
  if (e) {
    e.queueHold = false
    e.holdRequired = false
  }
}

/**
 * Compute smooth metering IAS cap (m/s) for a `#2+` arrival behind a slower leader
 * so trailing traffic decelerates ahead of 4 NM instead of braking hard or going around late.
 */
export function recommendedMeterSpeedMps(
  lead: Pick<Aircraft, 'gs' | 'distance'>,
  trail: Pick<Aircraft, 'gs' | 'distance'>,
  spacingNm: number,
  minSpeedMps: number,
): number | undefined {
  const gapM = trail.distance - lead.distance
  if (gapM <= 0 || !(lead.gs > 0)) return undefined
  const reqM = Math.max(3.0, spacingNm) * NM
  const marginM = gapM - reqM
  if (marginM >= 3.0 * NM) return undefined
  const leadFloor = Math.max(minSpeedMps, lead.gs)
  const t = clamp(marginM / (3.0 * NM), 0, 1)
  return leadFloor + t * (45 * KT)
}

/**
 * Reconcile all runway queues against live `s.aircraft` (Real-World Hybrid Policy):
 * - Established final (`!fms && distance <= 8.5 NM`) ordered strictly by physical distance to threshold.
 * - Pre-final (`fms || distance > 8.5 NM`) ordered strictly by FIFO clearance order (`queuedAt`, `queueSeq`).
 * - Computes parallel-runway stagger, contiguous `1..N` ranks, `leadId`, `spacingNm`, and `stage`.
 */
export function reconcileArrivalQueues(s: SimState, allowedRunwayIds?: ReadonlySet<string>): void {
  const qs = ensureQueues(s)
  const byId = new Map<string, Aircraft>()
  for (const a of s.aircraft) byId.set(a.id, a)

  const prevMeta = new Map<string, { queuedAt: number; queueSeq: number; queueHold: boolean; runway: string }>()
  for (const list of Object.values(qs)) {
    for (const e of list) {
      if (!prevMeta.has(e.aircraftId)) {
        prevMeta.set(e.aircraftId, {
          queuedAt: e.queuedAt,
          queueSeq: e.queueSeq ?? 0,
          queueHold: !!e.queueHold,
          runway: e.runway,
        })
      }
    }
  }

  const buckets = new Map<string, ArrivalQueueEntry[]>()
  for (const a of s.aircraft) {
    if (!isQueueEligible(a)) continue
    if (allowedRunwayIds && !allowedRunwayIds.has(a.runway)) continue
    const prev = prevMeta.get(a.id)
    const sameRwy = prev?.runway === a.runway
    const qHold = sameRwy && !!prev?.queueHold && a.fms?.kind === 'HOLD'
    const list = buckets.get(a.runway) ?? []
    list.push({
      aircraftId: a.id,
      callsign: a.callsign,
      runway: a.runway,
      rank: 1,
      queuedAt: sameRwy ? prev!.queuedAt : s.time,
      queueSeq: sameRwy ? prev!.queueSeq : 0,
      requestedFafM: BASE_FAF_NM * NM,
      spacingNm: 0,
      holdRequired: qHold,
      queueHold: qHold,
      stage: isEstablishedFinal(a) ? 'FINAL' : a.fms && !qHold ? 'INTERCEPTING' : 'QUEUED',
    })
    buckets.set(a.runway, list)
  }

  for (const key of Object.keys(qs)) {
    if (!buckets.has(key)) delete qs[key]
  }

  for (const [rwyId, list] of buckets) {
    list.sort((x, y) => compareQueueEntries(x, y, byId.get(x.aircraftId)!, byId.get(y.aircraftId)!))
    qs[rwyId] = list
  }

  // Compute leader, spacing, parallel stagger, and holdRequired flags consistently.
  for (const [rwyId, list] of buckets) {
    for (let i = 0; i < list.length; i++) {
      const cur = list[i]
      const trail = byId.get(cur.aircraftId)!
      let parallelFloorNm = BASE_FAF_NM
      for (const [otherRwy, otherList] of buckets) {
        if (otherRwy === rwyId) continue
        for (const e of otherList) {
          const peer = byId.get(e.aircraftId)
          if (!peer || peer.id === trail.id) continue
          const stagger = requiredSpacingNm(peer, trail, s)
          if (Math.abs(peer.distance / NM - BASE_FAF_NM) < stagger * 0.5) {
            parallelFloorNm = Math.max(parallelFloorNm, peer.distance / NM + stagger)
          }
        }
      }
      cur.rank = i + 1
      if (i > 0) {
        const lead = byId.get(list[i - 1].aircraftId)!
        cur.leadId = lead.id
        cur.spacingNm = requiredSpacingNm(lead, trail, s)
        const desiredNm = Math.max(BASE_FAF_NM, Math.max(lead.distance / NM, MIN_FAF_NM) + cur.spacingNm, parallelFloorNm)
        cur.requestedFafM = clamp(desiredNm, MIN_FAF_NM, MAX_ILS_JOIN_NM) * NM
        cur.holdRequired = !!cur.queueHold || desiredNm > MAX_ILS_JOIN_NM
      } else {
        cur.leadId = undefined
        cur.spacingNm = 0
        cur.requestedFafM = parallelFloorNm > BASE_FAF_NM ? clamp(parallelFloorNm, MIN_FAF_NM, MAX_ILS_JOIN_NM) * NM : BASE_FAF_NM * NM
        cur.holdRequired = !!cur.queueHold || parallelFloorNm > MAX_ILS_JOIN_NM
      }
    }
  }
}

/** Migrate/prune queues whenever runway configuration swaps, closes, or reverses. */
export function migrateQueuesOnConfigChange(s: SimState, activeRunways: readonly Runway[]): void {
  const openIds = new Set(activeRunways.filter(r => r.active !== 'CLOSED').map(r => r.id))
  const qs = ensureQueues(s)
  for (const rwyId of Object.keys(qs)) {
    if (!openIds.has(rwyId)) delete qs[rwyId]
  }
  reconcileArrivalQueues(s, openIds)
}

/** Reconstruct queues cleanly when loading legacy saves lacking `arrivalQueues`. */
export function rebuildQueuesFromAircraft(s: SimState): void {
  s.arrivalQueues = {}
  reconcileArrivalQueues(s)
}
