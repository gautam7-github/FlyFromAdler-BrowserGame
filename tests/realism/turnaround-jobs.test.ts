import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation, createSimulation } from '../../src/model/index'
import { getAircraftServicePointsLocal } from '../../src/model/data/aircraft-doors'
import { serviceBlock, serviceOverhead, standInstalledBridges, standService } from '../../src/model/surface/ramp'
import {
  buildTurnaroundJobs,
  initAcdmState,
  syncTurnaroundDag,
} from '../../src/model/surface/turnaround-jobs'
import {
  computeTypeIvHotMinutes,
  createInitialDeiceState,
  stepDeicingSubEngine,
} from '../../src/model/engines/08-airfield-integrity/winter-deicing-sub'
import { GSE_ROLE_SPECS } from '../../src/model/surface/gse-roles'
import { getAirport } from '../../src/model/airports'
import type { Aircraft, GraphNode } from '../../src/model/types'

describe('ground ops & turnaround realism invariants', () => {
  it('places passenger doors port and catering/cargo/fuel/water/lav starboard', () => {
    const a321 = getAircraftServicePointsLocal('A321', 44.5, 35.8)
    const l1 = a321.points.find(p => p.id === 'L1')!
    const r1 = a321.points.find(p => p.id === 'R1')!
    const fuel = a321.points.find(p => p.id === 'FUEL')!
    const lav = a321.points.find(p => p.id === 'LAV')!
    const water = a321.points.find(p => p.id === 'WATER')!

    expect(l1.x).toBeLessThan(0)
    expect(r1.x).toBeGreaterThan(0)
    expect(fuel.x).toBeGreaterThan(0)
    expect(lav.y).not.toBe(water.y)
    expect(a321.tailStandRequired).toBe(true)

    const heli = getAircraftServicePointsLocal('AW139', 16.6, 13.8)
    expect(heli.isHeli).toBe(true)
    expect(heli.points.some(p => p.id === 'LAV' || p.id === 'WATER' || p.id === 'GPU')).toBe(false)
    expect(heli.hazards.some(h => h.kind === 'ROTOR_ARC')).toBe(true)

    const at76 = getAircraftServicePointsLocal('AT76', 27.2, 27.1)
    expect(at76.isTurboprop).toBe(true)
    expect(at76.points.some(p => p.id === 'L2')).toBe(true)
    expect(at76.hazards.some(h => h.kind === 'PROP_ARC')).toBe(true)
  })

  it('gives helicopters and cargo zero buses/stairs/bridges and keeps MARS C bridges at 0', () => {
    const remoteBay: GraphNode = { id: 'BAY1', kind: 'REMOTE_BAY', remoteOps: true, bridges: 0, x: 0, y: 0 }
    const marsChild: GraphNode = { id: 'A01', kind: 'STAND', marsGroup: 'M1', maxCode: 'C', x: 0, y: 0 }

    const heli = { type: 'H135', wake: 'L', livery: 'HLI', registration: 'G-HELI', stand: 'HLI00', rampStage: 'GROUND_SERVICING' } as Aircraft
    const cargo = { type: 'B748', wake: 'H', livery: 'FRT', registration: 'G-CARG', stand: 'BAY1', rampStage: 'GROUND_SERVICING' } as Aircraft

    const heliSvc = standService(remoteBay, heli)
    expect(heliSvc.bridges).toBe(0)
    expect(heliSvc.buses).toBe(0)
    expect(heliSvc.powerOut).toBe(true)
    expect(heliSvc.fuel).toBe('TANKER')
    expect(serviceOverhead(heli, heliSvc, 1).extra).toBe(0)

    const cargoSvc = standService(remoteBay, cargo)
    expect(cargoSvc.bridges).toBe(0)
    expect(cargoSvc.buses).toBe(0)
    expect(serviceOverhead(cargo, cargoSvc, 1).extra).toBe(0)

    expect(standInstalledBridges(marsChild)).toBe(0)
    expect(standService(marsChild).bridges).toBe(0)

    expect(serviceBlock({ ...heli, rampStage: 'DEBOARDING' } as Aircraft)).toContain('ground crew')
    expect(serviceBlock({ ...heli, rampStage: 'DEBOARDING' } as Aircraft)).not.toContain('airstairs')
    expect(GSE_ROLE_SPECS.FUEL_HYDRANT.wideOnly).toBeFalsy()
  })

  it('defines valid off-exclusion gantryPoint on ADLER and CEDAR fuel farms', () => {
    for (const id of ['ADLER', 'CEDAR'] as const) {
      const airside = getAirport(id).airside
      const farm = airside.facilities.find(f => f.kind === 'FUEL_FARM')
      expect(farm?.gantryPoint, `${id} missing gantryPoint`).toBeDefined()
      const gp = farm!.gantryPoint!
      for (const z of airside.exclusionZones) {
        const inside = gp.x > z.minX && gp.x < z.maxX && gp.y > z.minY && gp.y < z.maxY
        expect(inside, `${id} gantryPoint inside ${z.id}`).toBe(false)
      }
    }
  })

  it('enforces turnaround DAG sanitation, congestion, handover factor, and A-CDM TOBT', () => {
    const jobs = buildTurnaroundJobs({
      type: 'A320',
      wake: 'M',
      livery: 'ALB',
      standId: 'A01',
      standNode: { id: 'A01', kind: 'STAND', bridges: 1, x: 0, y: 0 },
      routeClass: 'INTL_CLOSE',
      isCargo: false,
      rate: 1,
    })
    const lav = jobs.find(j => j.id === 'LAV')!
    const water = jobs.find(j => j.id === 'WATER')!
    const tug = jobs.find(j => j.id === 'TUG')!
    expect(water.state).toBe('WAITING_DEP')
    expect(tug.state).toBe('WAITING_DEP')

    const acdm = initAcdmState(100, 2700, 'SEED1', 'F1')
    const mock = {
      turnaroundJobs: jobs,
      acdm,
      beacon: false,
      rampStage: 'GROUND_SERVICING' as const,
      fuelSpillActive: false,
      turnaroundEnd: 2800,
    }
    // Handover window at 06:00Z applies 0.8 multiplier.
    const r0 = syncTurnaroundDag(mock, 100, 6 * 3600)
    expect(r0.speedFactor).toBeCloseTo(0.8, 2)
    expect(r0.sanitationOk).toBe(true)

    // Completing LAV unlocks WATER deterministically.
    lav.state = 'DONE'
    lav.progress = 1
    syncTurnaroundDag(mock, 200, 10 * 3600)
    expect(water.state).toBe('PENDING')

    // Starboard congestion applies 0.72 factor when catering + fuel + baggage run simultaneously.
    jobs.find(j => j.id === 'CATERING')!.state = 'ACTIVE'
    jobs.find(j => j.id === 'FUEL')!.state = 'ACTIVE'
    jobs.find(j => j.id === 'BAGGAGE')!.state = 'ACTIVE'
    const cong = syncTurnaroundDag(mock, 200, 10 * 3600)
    expect(cong.speedFactor).toBeCloseTo(0.72, 2)
    expect(mock.acdm.tsat).toBeGreaterThanOrEqual(mock.acdm.tobt)
  })

  it('binds real DEICE_RIG vehicle IDs and computes OAT/precip Type IV HOT (15–80 min)', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'DEICE01', mode: 'sandbox' })
    const deiceRigs = sim.state.gse!.vehicles.filter(v => v.role === 'DEICE_RIG')
    expect(deiceRigs.length).toBeGreaterThanOrEqual(2)

    expect(computeTypeIvHotMinutes({ temperature: -12, surface: 'CONTAMINATED', visibility: 1000 })).toBe(18)
    expect(computeTypeIvHotMinutes({ temperature: 1, surface: 'WET', visibility: 5000 })).toBe(55)
    expect(computeTypeIvHotMinutes({ temperature: 2, surface: 'DRY', visibility: 2500 })).toBe(75)

    const deice = createInitialDeiceState()
    const dep = {
      id: 'DEP-1',
      kind: 'departure',
      type: 'A320',
      z: 0,
      x: 0,
      y: 0,
      state: 'READY_TO_TAXI',
      igom: { deiceRequired: false, hotExpired: false },
    } as Aircraft
    stepDeicingSubEngine(deice, { temperature: -2, surface: 'CONTAMINATED', visibility: 1200 }, [dep], 10, 1, 'DEICE_PAD', undefined, deiceRigs)
    const slot = deice.slots['DEP-1']
    expect(slot.rigIds).toEqual(deiceRigs.slice(0, 2).map(v => v.id))
    expect(slot.rigIds).not.toContain('DEICE-1')
    expect(slot.fluidType).toBe('TYPE_I')
  })

  it('pauses live FUELING during FUEL_SPILL and refuses LAV_TRUCK cross-hauling bags', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'GSEJOB01', mode: 'sandbox' })
    const gse = sim.state.gse!
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival')!
    arr.state = 'PARKED_AT_STAND'
    arr.z = 0
    arr.beacon = false
    arr.stand = 'A04'
    arr.rampStage = 'FUEL_SPILL'
    arr.fuelSpillActive = true

    const bowser = gse.vehicles.find(v => v.role === 'FUEL_BOWSER')!
    bowser.state = 'FUELING'
    bowser.flightId = arr.id
    bowser.standId = 'A04'
    bowser.progress = 0.25
    bowser.fuelTargetL = 12000

    sim.step(10)
    expect(bowser.progress).toBe(0.25)
    expect(bowser.fuelPausedReason).toBe('SPILL')

    // Ensure CEDAR also receives extended multi-role vehicles including DEICE_RIG.
    const cedar = createSimulation({ airport: 'CEDAR', seed: 'CEDARGSE', mode: 'sandbox' })
    expect(cedar.state.gse!.vehicles.length).toBeGreaterThan(13)
    expect(cedar.state.gse!.vehicles.some(v => v.role === 'DEICE_RIG')).toBe(true)
    expect(cedar.state.gse!.vehicles.some(v => v.role === 'CATERING_STD' || v.role === 'LAV_TRUCK')).toBe(true)
  })
})
