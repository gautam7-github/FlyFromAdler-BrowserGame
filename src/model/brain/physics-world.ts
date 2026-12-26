import RAPIER from '@dimforge/rapier2d-compat'
import type { GseVehicle, Point } from '../types'
import { delta } from '../flight/physics'
import { getAirport, type AirportModule } from '../airports'

let rapierReady = false
let initPromise: Promise<boolean> | null = null

/**
 * Initializes the @dimforge/rapier2d-compat WASM physics engine once at app/test boot.
 * Safe to call multiple times; returns true once Rapier2D WASM is ready.
 */
export async function initRapierPhysics(): Promise<boolean> {
  if (rapierReady) return true
  if (!initPromise) {
    initPromise = RAPIER.init()
      .then(() => {
        rapierReady = true
        return true
      })
      .catch(() => false)
  }
  return initPromise
}

export function isRapierReady(): boolean {
  return rapierReady
}

interface VehiclePhysicsRig {
  body: RAPIER.RigidBody
  collider: RAPIER.Collider
  kinematic: boolean
  poseX: number
  poseY: number
  poseHeading: number
  poseSpeed: number
  dollies?: {
    body: RAPIER.RigidBody
    collider: RAPIER.Collider
    joint: RAPIER.ImpulseJoint
    distBack: number
  }[]
}

export interface BrainPhysicsWorld {
  readonly active: boolean
  /**
   * Synchronizes a GSE vehicle onto its road-locked kinematic target via Rapier2D
   * kinematicPositionBased rigid body + RevoluteJoint dynamic articulated baggage dollies.
   */
  stepVehicle(v: GseVehicle, desiredSpeed: number, desiredHeading: number, targetPos?: Point): void
  /** Releases a vehicle's Rapier2D rigid bodies & joints when parked in hangar. */
  releaseVehicle(vehicleId: string): void
  /** Advances the Rapier2D deterministic 60 Hz physics world by one step. */
  stepWorld(): void
  /** Frees underlying WASM memory when a simulation is disposed. */
  dispose(): void
}

/**
 * Converts our Heathrow navigation heading (0 = North/+y, +pi/2 = East/+x, clockwise)
 * into Rapier2D standard counter-clockwise angle (0 = +y, +theta = CCW -> -heading).
 */
const toRapierAngle = (navHeading: number) => -navHeading
const fromRapierAngle = (rapierAngle: number) => -rapierAngle

/**
 * Tier 1 Physics Kernel: BrainPhysicsWorld (owned by AirportBrain).
 *
 * Uses @dimforge/rapier2d-compat (Rust/WASM rigid-body engine) with zero gravity
 * (top-down 2D airfield plane), static solid colliders for terminal buildings &
 * active runways, dynamic rigid bodies for ground vehicles, and real RevoluteJoint
 * chains for articulated 2-dolly baggage trains.
 */
export function createBrainPhysicsWorld(airport?: AirportModule): BrainPhysicsWorld {
  if (!rapierReady) {
    return {
      active: false,
      stepVehicle() {},
      releaseVehicle() {},
      stepWorld() {},
      dispose() {},
    }
  }

  const activeAirport = airport ?? getAirport()
  const { exclusionZones, supportBuildings } = activeAirport.airside

  // Top-down 2D plane: zero gravity, fixed 60 Hz deterministic timestep
  const world = new RAPIER.World({ x: 0, y: 0 })
  world.timestep = 1 / 60
  let disposed = false

  // 1. Register solid static colliders for Terminal Buildings & Active Runway Barriers
  for (const zone of exclusionZones) {
    const cx = (zone.minX + zone.maxX) * 0.5
    const cy = (zone.minY + zone.maxY) * 0.5
    const hx = (zone.maxX - zone.minX) * 0.5
    const hy = (zone.maxY - zone.minY) * 0.5
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(cx, cy))
    world.createCollider(RAPIER.ColliderDesc.cuboid(hx, hy).setRestitution(0).setFriction(0.1), body)
  }

  // 2. Register solid static colliders for major support buildings (APOC, hangars, cargo, etc.)
  for (const b of supportBuildings) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(b.x, b.y))
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(b.width * 0.5, b.depth * 0.5).setRestitution(0).setFriction(0.1),
      body
    )
  }

  // 3. Register solid static colliders for GSE hangar buildings themselves (leaving forecourts wide open)
  for (const h of activeAirport.airside.hangars) {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(h.x, h.y))
    world.createCollider(
      RAPIER.ColliderDesc.cuboid(h.width * 0.5, h.depth * 0.5).setRestitution(0).setFriction(0.1),
      body
    )
  }

  const rigs = new Map<string, VehiclePhysicsRig>()

  function spawnRig(v: GseVehicle, kinematic: boolean): VehiclePhysicsRig {
    const isFuel = v.kind === 'FUEL'
    const isTug = v.kind === 'TUG'
    const halfW = isFuel ? 2.2 : isTug ? 2.0 : 1.7
    const halfL = isFuel ? 5.6 : isTug ? 3.6 : 3.3
    const angle = toRapierAngle(v.heading)

    // Routed vehicles use kinematicPositionBased targets locked strictly to the paved road curve.
    // Un-routed direct callers use dynamic rigid bodies colliding natively with static cuboid walls.
    const bodyDesc = kinematic
      ? RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(v.x, v.y)
          .setRotation(angle)
      : RAPIER.RigidBodyDesc.dynamic()
          .setTranslation(v.x, v.y)
          .setRotation(angle)
          .setLinearDamping(2.4)
          .setAngularDamping(5.5)
          .setCanSleep(false)

    const body = world.createRigidBody(bodyDesc)
    const collider = world.createCollider(
      RAPIER.ColliderDesc.cuboid(halfW, halfL).setDensity(isFuel ? 2.2 : 1.8).setRestitution(0).setFriction(0.25),
      body
    )

    const rig: VehiclePhysicsRig = {
      body,
      collider,
      kinematic,
      poseX: v.x,
      poseY: v.y,
      poseHeading: v.heading,
      poseSpeed: v.speed,
    }

    // Attach 2 real articulated baggage dollies via Rapier2D RevoluteJoints!
    if (v.kind === 'BAGGAGE') {
      const dollies: NonNullable<VehiclePhysicsRig['dollies']> = []
      const dollyHalfW = 1.5
      const dollyHalfL = 2.4
      const hitchGap = 1.6
      const bx = -Math.sin(v.heading)
      const by = -Math.cos(v.heading)

      let prevBody = body
      let prevHalfL = halfL
      let distBack = halfL

      for (let i = 0; i < 2; i++) {
        distBack += hitchGap + dollyHalfL
        const dx = v.x + bx * distBack
        const dy = v.y + by * distBack

        const dBody = world.createRigidBody(
          RAPIER.RigidBodyDesc.dynamic()
            .setTranslation(dx, dy)
            .setRotation(angle)
            .setLinearDamping(1.8)
            .setAngularDamping(2.6)
            .setCanSleep(false)
        )
        const dCollider = world.createCollider(
          RAPIER.ColliderDesc.cuboid(dollyHalfW, dollyHalfL)
            .setDensity(0.55)
            .setRestitution(0)
            .setFriction(0.15)
            .setSensor(true),
          dBody
        )

        // Pin joint connecting rear hitch of previous vehicle to front drawbar of this dolly
        const jointData = RAPIER.JointData.revolute(
          { x: 0, y: -(prevHalfL + hitchGap * 0.5) },
          { x: 0, y: dollyHalfL + hitchGap * 0.5 }
        )
        const joint = world.createImpulseJoint(jointData, prevBody, dBody, true)
        joint.setContactsEnabled(false)

        dollies.push({ body: dBody, collider: dCollider, joint, distBack })
        prevBody = dBody
        prevHalfL = dollyHalfL
      }
      rig.dollies = dollies
    }

    rigs.set(v.id, rig)
    return rig
  }

  function releaseVehicle(vehicleId: string) {
    if (disposed) return
    const rig = rigs.get(vehicleId)
    if (!rig) return
    if (rig.dollies) {
      for (const d of rig.dollies) {
        world.removeImpulseJoint(d.joint, true)
        world.removeRigidBody(d.body)
      }
    }
    world.removeRigidBody(rig.body)
    rigs.delete(vehicleId)
  }

  function stepDollies(rig: VehiclePhysicsRig, leadX0: number, leadY0: number, leadHeading0: number, leadSpeed: number, jumpReset: boolean) {
    if (!rig.dollies) return
    const bx = -Math.sin(leadHeading0)
    const by = -Math.cos(leadHeading0)
    let leadHeading = leadHeading0
    let leadX = leadX0
    let leadY = leadY0
    const segSpacing = 6.4
    for (let i = 0; i < rig.dollies.length; i++) {
      const d = rig.dollies[i]
      const dp = d.body.translation()
      const expectedDist = i === 0 ? 7.3 : segSpacing
      const curGap = Math.hypot(dp.x - leadX, dp.y - leadY)

      if (!Number.isFinite(dp.x) || !Number.isFinite(dp.y) || jumpReset || Math.abs(curGap - expectedDist) > 2.2) {
        const rx = leadX0 + bx * d.distBack
        const ry = leadY0 + by * d.distBack
        d.body.setTranslation({ x: rx, y: ry }, true)
        d.body.setRotation(toRapierAngle(leadHeading0), true)
        d.body.setLinvel({ x: Math.sin(leadHeading0) * leadSpeed, y: Math.cos(leadHeading0) * leadSpeed }, true)
        d.body.setAngvel(0, true)
        leadHeading = leadHeading0
        leadX = rx
        leadY = ry
        continue
      }

      const dh = fromRapierAngle(d.body.rotation())
      const dfx = Math.sin(dh)
      const dfy = Math.cos(dh)
      const dv = d.body.linvel()
      const fwd = dv.x * dfx + dv.y * dfy
      const latX = dv.x - dfx * fwd
      const latY = dv.y - dfy * fwd
      d.body.setLinvel({ x: dfx * fwd + latX * 0.08, y: dfy * fwd + latY * 0.08 }, true)
      const towSpeed = Math.max(Math.hypot(dv.x, dv.y), leadSpeed)
      let hitchErr = delta(leadHeading - dh)
      if (Math.abs(hitchErr) > 1.15) {
        const clampedH = leadHeading - Math.sign(hitchErr) * 1.15
        d.body.setRotation(toRapierAngle(clampedH), true)
        hitchErr = Math.sign(hitchErr) * 1.15
      }
      d.body.setAngvel(-hitchErr * Math.min(4.2, 0.55 * towSpeed + 0.6), true)
      leadHeading = dh
      leadX = dp.x
      leadY = dp.y
    }
  }

  function stepVehicle(v: GseVehicle, desiredSpeed: number, desiredHeading: number, targetPos?: Point) {
    if (disposed) return
    const wantKinematic = targetPos !== undefined
    let rig = rigs.get(v.id)
    if (!rig || rig.kinematic !== wantKinematic) {
      if (rig) releaseVehicle(v.id)
      rig = spawnRig(v, wantKinematic)
    }
    const body = rig.body

    if (!rig.kinematic) {
      // Dynamic rigid-body path: real Rapier2D tire grip & solid cuboid collision against walls/runways
      const curHeading = fromRapierAngle(body.rotation())
      const headingErr = delta(desiredHeading - curHeading)
      const maxAngVel = Math.min(1.85, 0.55 + Math.abs(desiredSpeed) * 0.24)
      const targetAngVel = Math.max(-maxAngVel, Math.min(maxAngVel, -headingErr * 4.2))
      body.setAngvel(targetAngVel, true)

      const fx = Math.sin(curHeading)
      const fy = Math.cos(curHeading)
      const curVel = body.linvel()
      const curForward = curVel.x * fx + curVel.y * fy
      const maxDeltaV = (desiredSpeed >= curForward ? 3.8 : 5.2) * world.timestep
      const nextForward =
        curForward + Math.max(-maxDeltaV, Math.min(maxDeltaV, desiredSpeed - curForward))
      body.setLinvel({ x: fx * nextForward, y: fy * nextForward }, true)

      const bp = body.translation()
      stepDollies(rig, bp.x, bp.y, curHeading, Math.abs(nextForward), false)
      return
    }

    const nextX = targetPos!.x
    const nextY = targetPos!.y
    const nextHeading = Number.isFinite(desiredHeading) ? desiredHeading : rig.poseHeading
    const nextSpeed = Number.isFinite(desiredSpeed) ? Math.max(0, desiredSpeed) : 0

    const jumpDist = Math.hypot(nextX - rig.poseX, nextY - rig.poseY)
    rig.poseX = nextX
    rig.poseY = nextY
    rig.poseHeading = nextHeading
    rig.poseSpeed = nextSpeed

    // Drive kinematic tractor strictly onto its road-locked arc-length curve target.
    // On large jumps (initial spawn / recall), snap translation cleanly so RevoluteJoints never explode.
    if (jumpDist > 4) {
      body.setTranslation({ x: nextX, y: nextY }, true)
      body.setRotation(toRapierAngle(nextHeading), true)
    } else {
      body.setNextKinematicTranslation({ x: nextX, y: nextY })
      body.setNextKinematicRotation(toRapierAngle(nextHeading))
    }

    if (rig.dollies && v.dollyPoses?.length === rig.dollies.length) {
      // Single authoritative pose model: keep Rapier dollies strictly locked to exact hitch-computed poses.
      for (let i = 0; i < rig.dollies.length; i++) {
        const dp = v.dollyPoses[i]
        rig.dollies[i].body.setTranslation({ x: dp.x, y: dp.y }, true)
        rig.dollies[i].body.setRotation(toRapierAngle(dp.heading), true)
        rig.dollies[i].body.setLinvel(
          jumpDist > 4 ? { x: 0, y: 0 } : { x: Math.sin(dp.heading) * nextSpeed, y: Math.cos(dp.heading) * nextSpeed },
          true,
        )
        rig.dollies[i].body.setAngvel(0, true)
      }
    } else {
      stepDollies(rig, nextX, nextY, nextHeading, nextSpeed, jumpDist > 4)
    }
  }

  function syncBackToVehicles(vehicles: GseVehicle[]) {
    if (disposed) return
    for (const v of vehicles) {
      if (v.state === 'PARKED_IN_HANGAR') {
        if (rigs.has(v.id)) releaseVehicle(v.id)
        continue
      }
      const rig = rigs.get(v.id)
      if (!rig) continue
      if (rig.kinematic) {
        v.x = rig.poseX
        v.y = rig.poseY
        v.heading = rig.poseHeading
        v.speed = rig.poseSpeed
      } else {
        const pos = rig.body.translation()
        const vel = rig.body.linvel()
        v.x = pos.x
        v.y = pos.y
        v.heading = fromRapierAngle(rig.body.rotation())
        v.speed = Math.hypot(vel.x, vel.y)
      }
      if (rig.dollies && rig.dollies.length === 2) {
        const h1 = fromRapierAngle(rig.dollies[0].body.rotation())
        const h2 = fromRapierAngle(rig.dollies[1].body.rotation())
        const safeH1 = Number.isFinite(h1) ? v.heading - Math.max(-1.15, Math.min(1.15, delta(v.heading - h1))) : v.heading
        const safeH2 = Number.isFinite(h2) ? safeH1 - Math.max(-1.15, Math.min(1.15, delta(safeH1 - h2))) : safeH1
        v.dollyHeadings = [safeH1, safeH2]
      }
    }
  }

  return {
    get active() {
      return !disposed
    },
    stepVehicle,
    releaseVehicle,
    stepWorld() {
      if (disposed) return
      world.step()
    },
    dispose() {
      if (disposed) return
      disposed = true
      world.free()
      rigs.clear()
    },
    // Internal helper attached for Brain tick sync
    ...({ _sync: syncBackToVehicles } as Record<string, unknown>),
  } as BrainPhysicsWorld & { _sync?: (vehicles: GseVehicle[]) => void }
}

export function syncPhysicsToVehicles(
  physics: BrainPhysicsWorld | undefined,
  vehicles: GseVehicle[]
) {
  if (!physics || !physics.active) return
  physics.stepWorld()
  const sync = (physics as BrainPhysicsWorld & { _sync?: (v: GseVehicle[]) => void })._sync
  sync?.(vehicles)
}

export function isPointBlockedByBuilding(p: Point, airportId?: string): boolean {
  const zones = getAirport(airportId).airside.exclusionZones
  for (const z of zones) {
    if (p.x > z.minX && p.x < z.maxX && p.y > z.minY && p.y < z.maxY) return true
  }
  return false
}
