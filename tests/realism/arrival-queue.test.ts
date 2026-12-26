import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model'
import {
  canReleaseQueueHold,
  computeQueueSlot,
  dequeueArrival,
  enqueueArrival,
  getArrivalQueueEntry,
  migrateQueuesOnConfigChange,
  rebuildQueuesFromAircraft,
  reconcileArrivalQueues,
  requiredSpacingNm,
  shouldAutoHoldForSequence,
} from '../../src/model/ops/arrival-queue'
import { FT, NM } from '../../src/model/flight/physics'
import type { Aircraft } from '../../src/model/types'

describe('Per-Runway Arrival Queue & ILS Sequencing', () => {
  it('starts empty on 06:00Z cold start', () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'COLDQ001', mode: 'sandbox', traffic: 0 })
    expect(sim.state.arrivalQueues).toEqual({})
    sim.step(5)
    expect(sim.state.arrivalQueues).toEqual({})
  })

  it('ranks multiple arrivals contiguously (1..N) with wake/LVP spacing and staggered FAF', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'QUEUE001', mode: 'sandbox' })
    const s = sim.state
    const arrs = s.aircraft.filter(a => a.kind === 'arrival' && a.type !== 'H135' && a.type !== 'AW139' && a.type !== 'S92')
    expect(arrs.length).toBeGreaterThanOrEqual(2)
    const lead = arrs[0]
    const trail = arrs[1]
    lead.runway = '26R'
    lead.distance = 8 * NM
    lead.wake = 'J'
    lead.state = 'APPROACH'
    trail.runway = '26R'
    trail.distance = 12 * NM
    trail.wake = 'M'
    trail.state = 'APPROACH'

    enqueueArrival(s, lead, '26R', 10)
    const slot = computeQueueSlot(s, trail, '26R')
    expect(slot.rank).toBe(2)
    expect(slot.leadId).toBe(lead.id)
    // Superheavy J -> M requires >= 7 NM wake spacing (more in LVP)
    expect(slot.spacingNm).toBeGreaterThanOrEqual(6)

    enqueueArrival(s, trail, '26R', 10)
    expect(getArrivalQueueEntry(s, lead.id)?.rank).toBe(1)
    expect(getArrivalQueueEntry(s, trail.id)?.rank).toBe(2)

    // LVP forces >= 6 NM even for narrowbody behind narrowbody.
    s.weather.lvp = true
    const m1 = { runway: '26R', wake: 'M' as const, gs: 70, type: 'A320' }
    const m2 = { runway: '26R', wake: 'M' as const, gs: 70, type: 'A320' }
    expect(requiredSpacingNm(m1, m2, s)).toBeGreaterThanOrEqual(6)
  })

  it('strictly excludes rotorcraft from jet runway arrival queues', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'HELIQ001', mode: 'sandbox' })
    const s = sim.state
    const heli = { ...s.aircraft[0], id: 'HELI1', type: 'H135', kind: 'arrival' as const, runway: '26R', state: 'APPROACH' as const }
    s.aircraft.push(heli)
    enqueueArrival(s, heli, '26R', 10)
    expect(getArrivalQueueEntry(s, 'HELI1')).toBeUndefined()
  })

  it('dequeues cleanly on go-around/removal and promotes followers to contiguous ranks', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'DEQ00001', mode: 'sandbox' })
    const s = sim.state
    const arrs = s.aircraft.filter(a => a.kind === 'arrival' && a.type !== 'H135')
    const [a1, a2] = arrs
    a1.runway = a2.runway = '26R'
    a1.distance = 6 * NM
    a2.distance = 11 * NM
    a1.state = a2.state = 'APPROACH'
    enqueueArrival(s, a1, '26R', 5)
    enqueueArrival(s, a2, '26R', 6)
    expect(getArrivalQueueEntry(s, a2.id)?.rank).toBe(2)

    dequeueArrival(s, a1.id)
    expect(getArrivalQueueEntry(s, a1.id)).toBeUndefined()
    expect(getArrivalQueueEntry(s, a2.id)?.rank).toBe(1)
  })

  it('prunes closed runways on config change and rebuilds legacy saves missing arrivalQueues', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'MIGQ0001', mode: 'sandbox' })
    const s = sim.state
    const arr = s.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135')!
    arr.runway = '26R'
    arr.state = 'APPROACH'
    reconcileArrivalQueues(s)
    expect(s.arrivalQueues?.['26R']?.length).toBeGreaterThanOrEqual(1)

    migrateQueuesOnConfigChange(s, [{ ...s.runways[0], id: '26R', active: 'CLOSED' }])
    expect(s.arrivalQueues?.['26R']).toBeUndefined()

    s.arrivalQueues = undefined
    rebuildQueuesFromAircraft(s)
    expect(getArrivalQueueEntry(s, arr.id)?.runway).toBe('26R')
  })

  it('assigns runway arrival queue entry via live sim.command("assign")', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'ASSIGNQ1', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135' && a.type !== 'AW139' && a.type !== 'S92')!
    arr.runway = ''
    arr.distance = 13 * NM
    arr.state = 'APPROACH'
    const res = sim.command(arr.id, 'assign', '26R')
    expect(res.ok).toBe(true)
    sim.step(12)
    expect(getArrivalQueueEntry(sim.state, arr.id)?.runway).toBe('26R')
  })

  it('keeps closed runway absent across ticks, treats B752 as Heavy, and sorts inserted rank consistently', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ALDER', seed: 'CLOSEQ01', mode: 'sandbox' })
    const s = sim.state
    const arr = s.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135')!
    arr.runway = '26R'
    arr.distance = 10 * NM
    arr.state = 'APPROACH'
    expect(sim.setRunwayMode?.('26L', 'MIX').ok).toBe(true)
    expect(sim.setRunwayMode?.('26R', 'CLOSED').ok).toBe(true)
    expect(s.arrivalQueues?.['26R']).toBeUndefined()
    sim.step(2)
    expect(s.arrivalQueues?.['26R']).toBeUndefined()

    const b752 = { runway: '26L', wake: 'M' as const, gs: 70, type: 'B752' }
    const a320 = { runway: '26L', wake: 'M' as const, gs: 70, type: 'A320' }
    s.weather.lvp = false
    expect(requiredSpacingNm(b752, a320, s)).toBeGreaterThanOrEqual(5)

    // Pre-final FIFO clearance order: far cleared FIRST (t=1) keeps #1; near cleared LATER (t=2) gets #2.
    const far: Aircraft = { ...arr, id: 'FAR1', callsign: 'FAR1', runway: '26L', distance: 12 * NM, fms: { kind: 'INTERCEPT' } }
    const near: Aircraft = { ...arr, id: 'NEAR1', callsign: 'NEAR1', runway: '26L', distance: 7 * NM, fms: { kind: 'INTERCEPT' } }
    s.aircraft.push(far, near)
    enqueueArrival(s, far, '26L', 1)
    expect(computeQueueSlot(s, near, '26L').rank).toBe(2)
    enqueueArrival(s, near, '26L', 2)
    expect(getArrivalQueueEntry(s, far.id)?.rank).toBe(1)
    expect(getArrivalQueueEntry(s, near.id)?.rank).toBe(2)
    // Persists across reconcile ticks regardless of live distance while pre-final.
    reconcileArrivalQueues(s)
    expect(getArrivalQueueEntry(s, far.id)?.rank).toBe(1)
    expect(getArrivalQueueEntry(s, near.id)?.rank).toBe(2)

    // Hybrid: auto-hold prevents a closer later-cleared #2 from cutting inside a far #1.
    const slotNear = computeQueueSlot(s, near, '26L')
    expect(shouldAutoHoldForSequence(s, slotNear, 7 * NM)).toBe(true)
    near.fms = { kind: 'HOLD' }
    const heldEntry = enqueueArrival(s, near, '26L', 2, true)!
    expect(heldEntry.queueHold).toBe(true)
    expect(canReleaseQueueHold(s, near, heldEntry)).toBe(false)
    // Once #1 advances well ahead of #2, #2 is cleared to leave hold for final.
    far.distance = 3 * NM
    expect(canReleaseQueueHold(s, near, heldEntry)).toBe(true)

    // Hybrid: established final (!fms && <= 8.5 NM) locks physical distance order.
    far.fms = near.fms = undefined
    far.distance = 6 * NM
    near.distance = 4 * NM
    reconcileArrivalQueues(s)
    expect(getArrivalQueueEntry(s, near.id)?.rank).toBe(1)
    expect(getArrivalQueueEntry(s, far.id)?.rank).toBe(2)

    // Anti-deadlock: rank #1 in a HOLD circle (even if queueHold dropped) always releases immediately.
    s.aircraft = s.aircraft.filter(x => x.id !== near.id && x.id !== far.id)
    const head: Aircraft = { ...near, id: 'HD1', runway: '26L', fms: { kind: 'HOLD' }, distance: 5 * NM }
    const trail: Aircraft = { ...far, id: 'TL2', runway: '26L', fms: { kind: 'HOLD' }, distance: 5 * NM }
    s.aircraft.push(head, trail)
    reconcileArrivalQueues(s)
    enqueueArrival(s, head, '26L', 100, false)
    const trailEntry = enqueueArrival(s, trail, '26L', 101, true)!
    expect(canReleaseQueueHold(s, head, getArrivalQueueEntry(s, head.id)!, s.runways[0])).toBe(true)
    expect(canReleaseQueueHold(s, trail, trailEntry, s.runways[0])).toBe(false)
    // Once head leaves hold and nears final, trail releases cleanly using projected course distance.
    head.fms = undefined
    head.distance = 3 * NM
    expect(canReleaseQueueHold(s, trail, trailEntry, s.runways[0])).toBe(true)

    // Anti-deadlock: slow far leader (e.g. C172 at 21.8 NM) releases faster closer trailer (E190 at 10.3 NM).
    const slowFar: Aircraft = {
      ...head,
      id: 'SLV1826',
      callsign: 'SLV1826',
      type: 'C172',
      wake: 'L',
      runway: '26R',
      gs: 48,
      distance: 21.8 * NM,
      fms: { kind: 'PATTERN' },
    }
    const fastNear: Aircraft = {
      ...trail,
      id: 'ALB2485',
      callsign: 'ALB2485',
      type: 'E190',
      wake: 'M',
      runway: '26R',
      gs: 95,
      distance: 10.3 * NM,
      fms: { kind: 'HOLD' },
    }
    s.aircraft = [slowFar, fastNear]
    s.arrivalQueues = {}
    enqueueArrival(s, slowFar, '26R', 200, false)
    const fastEntry = enqueueArrival(s, fastNear, '26R', 201, true)!
    expect(fastEntry.rank).toBe(2)
    expect(fastEntry.queueHold).toBe(true)
    expect(canReleaseQueueHold(s, fastNear, fastEntry)).toBe(true)

    // ILS leader release rule: requires >= 6 NM gap (or wider wake/LVP spacing) and >= 200 ft height difference.
    const ilsLead: Aircraft = {
      ...head,
      id: 'ILS1',
      callsign: 'ILS1',
      type: 'A320',
      wake: 'M',
      runway: '26R',
      fms: undefined,
      distance: 8 * NM,
      z: 2550 * FT,
    }
    const ilsTrail: Aircraft = {
      ...trail,
      id: 'ILS2',
      callsign: 'ILS2',
      type: 'A320',
      wake: 'M',
      runway: '26R',
      fms: { kind: 'HOLD' },
      distance: 13.5 * NM,
      z: 3500 * FT,
    }
    s.aircraft = [ilsLead, ilsTrail]
    s.arrivalQueues = {}
    enqueueArrival(s, ilsLead, '26R', 300, false)
    const ilsEntry = enqueueArrival(s, ilsTrail, '26R', 301, true)!
    expect(ilsEntry.rank).toBe(2)
    expect(ilsEntry.queueHold).toBe(true)
    expect(canReleaseQueueHold(s, ilsTrail, ilsEntry)).toBe(false) // 5.5 NM < 6 NM
    ilsTrail.distance = 14.2 * NM
    ilsTrail.z = 2600 * FT
    expect(canReleaseQueueHold(s, ilsTrail, ilsEntry)).toBe(false) // 50 ft < 200 ft
    ilsTrail.z = 2800 * FT
    expect(canReleaseQueueHold(s, ilsTrail, ilsEntry)).toBe(true) // 6.2 NM & 250 ft

    // Early inbound release: when #1 is actively inbound to ILS (>= 14 NM, non-HOLD), release #2
    // if projected gap >= 6 NM AND ETA separation holds; keep held if a much faster #2 would overrun.
    const inbLead: Aircraft = {
      ...head,
      id: 'INB1',
      callsign: 'INB1',
      type: 'A320',
      wake: 'M',
      runway: '26R',
      fms: { kind: 'PATTERN' },
      gs: 180 * 0.514444,
      distance: 16 * NM,
    }
    const inbTrail: Aircraft = {
      ...trail,
      id: 'INB2',
      callsign: 'INB2',
      type: 'A320',
      wake: 'M',
      runway: '26R',
      fms: { kind: 'HOLD' },
      gs: 180 * 0.514444,
      distance: 22.5 * NM,
    }
    s.aircraft = [inbLead, inbTrail]
    s.arrivalQueues = {}
    enqueueArrival(s, inbLead, '26R', 400, false)
    const inbEntry = enqueueArrival(s, inbTrail, '26R', 401, true)!
    expect(canReleaseQueueHold(s, inbTrail, inbEntry)).toBe(true) // 6.5 NM gap, equal speed
    inbLead.gs = 140 * 0.514444
    inbTrail.gs = 220 * 0.514444
    expect(canReleaseQueueHold(s, inbTrail, inbEntry)).toBe(false) // faster trailer would overrun #1
    inbTrail.distance = 27.5 * NM
    inbTrail.gs = 185 * 0.514444
    expect(canReleaseQueueHold(s, inbTrail, inbEntry)).toBe(true) // ETA-safe gap behind inbound #1
  })
})
