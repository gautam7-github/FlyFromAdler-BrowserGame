import { beforeAll, describe, expect, it } from 'vitest'
import { createSimulation, initRapierPhysics, isRapierReady } from '../../src/model'
import { createBrainPhysicsWorld, syncPhysicsToVehicles } from '../../src/model/brain/physics-world'
import type { GseVehicle } from '../../src/model/types'

describe('Rapier2D Rigid-Body Physics Engine (AirportBrain)', () => {
  beforeAll(async () => {
    const ok = await initRapierPhysics()
    expect(ok).toBe(true)
    expect(isRapierReady()).toBe(true)
  })

  it('physically blocks a dynamic fuel tanker rigid body from penetrating Terminal 4 wall', () => {
    const physics = createBrainPhysicsWorld()
    expect(physics.active).toBe(true)

    const truck: GseVehicle = {
      id: 'FUEL-T4-TEST',
      kind: 'FUEL',
      hangarId: 'GSE-T4',
      state: 'DISPATCHED',
      x: -40,
      y: -1330, // Just south of Terminal 4 wall (minY = -1312)
      heading: 0, // Pointing straight North toward Terminal 4 wall
      speed: 0,
      standId: 'T4-10',
      flightId: 'TEST1',
      targetX: -40,
      targetY: -1200,
      waypoints: [],
      eta: 10,
      progress: 0,
      bagsMoved: 0,
      bagsTotal: 0,
      fuelDeliveredL: 0,
      fuelTargetL: 12000,
    }

    // Drive straight North into Terminal 4 wall for 4 seconds (240 Rapier2D physics steps)
    for (let i = 0; i < 240; i++) {
      physics.stepVehicle(truck, 8.5, 0)
      syncPhysicsToVehicles(physics, [truck])
    }

    // Rapier2D static cuboid collider physically stops the truck outside Terminal 4's southern wall (minY = -1312)!
    expect(truck.y).toBeLessThanOrEqual(-1312)
    physics.dispose()
  })

  it('simulates articulated 2-dolly baggage trains using real Rapier2D RevoluteJoints through a 90-degree turn', () => {
    const physics = createBrainPhysicsWorld()
    const bagTrain: GseVehicle = {
      id: 'BAG-T5-TEST',
      kind: 'BAGGAGE',
      hangarId: 'GSE-T5',
      state: 'DISPATCHED',
      x: -1250,
      y: 0,
      heading: 0, // Starting North
      speed: 0,
      standId: 'T5A-5',
      flightId: 'TEST2',
      targetX: -1150,
      targetY: 174,
      waypoints: [],
      eta: 20,
      progress: 0,
      bagsMoved: 0,
      bagsTotal: 140,
      fuelDeliveredL: 0,
      fuelTargetL: 0,
    }

    // Drive North for 1s, then steer smoothly East (heading = +PI/2) for 2s
    for (let i = 0; i < 60; i++) {
      physics.stepVehicle(bagTrain, 7.0, 0)
      syncPhysicsToVehicles(physics, [bagTrain])
    }
    for (let i = 0; i < 120; i++) {
      physics.stepVehicle(bagTrain, 6.0, Math.PI / 2)
      syncPhysicsToVehicles(physics, [bagTrain])
    }

    expect(bagTrain.dollyHeadings).toBeDefined()
    expect(Number.isFinite(bagTrain.dollyHeadings![0])).toBe(true)
    expect(Number.isFinite(bagTrain.dollyHeadings![1])).toBe(true)
    // Tractor & articulated dollies have smoothly turned eastward (positive heading > 0.4 rad)
    expect(bagTrain.heading).toBeGreaterThan(0.8)
    expect(bagTrain.dollyHeadings![0]).toBeGreaterThan(0.4)
    expect(bagTrain.dollyHeadings![1]).toBeGreaterThan(0.2)
    physics.dispose()
  })

  it('runs full AirportBrain simulation seamlessly with Rapier2D active and disposes idempotently', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'RAPIER01' })
    sim.step(10)
    expect(sim.state.gse?.vehicles.length).toBe(115)
    expect(typeof sim.dispose).toBe('function')
    expect(() => sim.dispose?.()).not.toThrow()
    expect(() => sim.dispose?.()).not.toThrow()
  })

  it('marks disposed physics worlds inactive and ignores subsequent calls safely', () => {
    const physics = createBrainPhysicsWorld()
    expect(physics.active).toBe(true)
    physics.dispose()
    expect(physics.active).toBe(false)
    expect(() => physics.dispose()).not.toThrow()
    expect(() => physics.stepWorld()).not.toThrow()
    expect(() => physics.releaseVehicle('missing')).not.toThrow()
    expect(() => syncPhysicsToVehicles(physics, [])).not.toThrow()
  })
})
