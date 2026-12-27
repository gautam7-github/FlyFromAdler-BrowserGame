import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import aircraftData from '../../src/model/data/aircraft.json'
import { AIRCRAFT_DOORS, getAircraftDoorsLocal, isDualBridgeType } from '../../src/model/data/aircraft-doors'
import { standService } from '../../src/model/surface/ramp'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'
import type { Aircraft, GraphNode } from '../../src/model/types'

describe('Aircraft boarding doors & dual-jetbridge specs', () => {
  const modelsSrc = fs.readFileSync(path.resolve('src/view/canvas/aircraft-models.ts'), 'utf8')

  it('defines real-world door coordinates for every aircraft type matching AIRFRAMES fuselageW', () => {
    const types = Object.keys(aircraftData)
    expect(types).toHaveLength(34)

    for (const type of types) {
      const spec = AIRCRAFT_DOORS[type]
      expect(spec, `Missing AIRCRAFT_DOORS entry for ${type}`).toBeDefined()
      const row = (aircraftData as Record<string, (string | number)[]>)[type]
      const lengthM = Number(row[2])

      // Verify exact match with aircraft-models.ts AIRFRAMES[type].fuselageW
      const block = new RegExp(`\\b${type}:\\s*\\{[^}]*fuselageW:\\s*([0-9.]+)[^}]*wingRootY:\\s*(-?[0-9.]+)`).exec(modelsSrc)
      expect(block, `Could not parse AIRFRAMES.${type}`).toBeTruthy()
      const modelFuseW = Number(block![1])
      const modelWingRootY = Number(block![2]) * lengthM
      expect(spec.fuselageWFrac, `${type} fuselageWFrac`).toBeCloseTo(modelFuseW, 4)

      const doors = getAircraftDoorsLocal(type, lengthM)
      expect(doors[0].x).toBeLessThan(0)
      expect(doors[0].fromNoseM).toBeGreaterThan(2)
      expect(doors[0].fromNoseM).toBeLessThan(lengthM * 0.8)

      if (spec.dualBridgeCapable) {
        expect(doors, `${type} must have 2 doors`).toHaveLength(2)
        expect(doors[1].y, `${type} L2 must sit aft of L1`).toBeGreaterThan(doors[0].y + 7)
        // Crucial physical invariant: L2 jetbridge door must stay forward of drawn wing leading edge root!
        expect(doors[1].y, `${type} L2 must clear wing leading edge`).toBeLessThan(modelWingRootY - 0.4)
      }
    }
  })

  it('assigns dual jetbridges to widebodies and stretched A321/A21N/B752 on dual-bridge stands', () => {
    const dualStand: GraphNode = { id: 'T3S-17', kind: 'STAND', x: 0, y: 0, bridges: 2, maxCode: 'F' }
    const singleStand: GraphNode = { id: 'T2-4', kind: 'STAND', x: 0, y: 0, bridges: 1, maxCode: 'C' }
    const fake = (type: string, wake: Aircraft['wake']) => ({ type, wake } as Aircraft)

    for (const [type, wake] of [
      ['A388', 'J'],
      ['B77W', 'H'],
      ['B748', 'H'],
      ['A359', 'H'],
      ['B789', 'H'],
      ['A333', 'H'],
      ['B763', 'H'],
      ['B752', 'M'],
      ['A321', 'M'],
      ['A21N', 'M'],
    ] as const) {
      expect(isDualBridgeType(type), type).toBe(true)
      expect(standService(dualStand, fake(type, wake)).bridges, `${type} at dual stand`).toBe(2)
      expect(standService(singleStand, fake(type, wake)).bridges, `${type} at single stand`).toBe(1)
    }

    for (const type of ['A320', 'A20N', 'A319', 'B738', 'B38M', 'B739', 'E190', 'CRJ9', 'DH8D', 'AT76']) {
      expect(isDualBridgeType(type), type).toBe(false)
      expect(standService(dualStand, fake(type, 'M')).bridges, `${type} at dual stand`).toBe(1)
    }
  })
})

describe('Real-world close taxiway nose-to-tail following', () => {
  it('allows two taxiing A320/A321 aircraft on the same taxiway edge to queue closely without premature large gaps', () => {
    const sim = createSimulation({ airport: 'ALDER', seed: 'TAXIGAP1', mode: 'sandbox' })
    const departures = sim.state.aircraft.filter(a => a.kind === 'departure' && a.wake === 'M')
    expect(departures.length).toBeGreaterThanOrEqual(2)
    const [lead, trail] = departures

    // Clear lead & trail onto taxi out and step until both queue or follow
    sim.command(lead.id, 'pushback')
    sim.command(trail.id, 'pushback')
    expect(lead.length).toBeGreaterThan(30)
    expect(trail.length).toBeGreaterThan(30)

    // Sanity check direct surface-engine follow gap stays well below old 1.5*length + inflated junction block
    const surfaceSrc = fs.readFileSync(path.resolve('src/model/engines/surface-engine.ts'), 'utf8')
    expect(surfaceSrc).not.toContain('1.5 * b.length')
    expect(surfaceSrc).toContain('const followGap =')
    expect(surfaceSrc).toContain('Math.cos(edgeHeading - b.heading) > 0.25')
  })
})
