import { describe, expect, it } from 'vitest'
import { ADLER_ROUTE_CATALOGUE } from '../../src/model/airports/adler/compat/routes'
import { createInitialIgomState, resolveIgomTier } from '../../src/model/engines/03-gate-turnaround/turnaround-igom-sub'
import {
  TURNAROUND_BASELINE_MINUTES,
  TURNAROUND_STAGE_SHARES,
  baselineTurnaroundMinutes,
  baselineTurnaroundSec,
  classifySizeClass,
  hasCargoCue,
  resolveTurnaroundPolicy,
  validateRouteCatalogue,
  type TurnaroundRouteClass,
  type TurnaroundSizeClass,
} from '../../src/model/ops/turnaround-policy'
import type { StandService } from '../../src/model/surface/ramp'
import type { Wake } from '../../src/model/types'

const contact: StandService = {
  bridges: 1,
  remote: false,
  powerOut: false,
  buses: 0,
  fuel: 'HYDRANT',
}

const dual: StandService = { ...contact, bridges: 2 }
const remote: StandService = {
  bridges: 0,
  remote: true,
  powerOut: false,
  buses: 2,
  fuel: 'TANKER',
}

const SIZES: { size: TurnaroundSizeClass; type: string; wake: Wake }[] = [
  { size: 'HELI', type: 'H135', wake: 'L' },
  { size: 'LIGHT', type: 'C172', wake: 'L' },
  { size: 'REGIONAL', type: 'AT76', wake: 'M' },
  { size: 'NARROW', type: 'A320', wake: 'M' },
  { size: 'WIDE', type: 'B77W', wake: 'H' },
  { size: 'SUPER', type: 'A388', wake: 'J' },
]

const ROUTE_ORIGIN: Record<TurnaroundRouteClass, string> = {
  DOMESTIC: 'EGLW',
  INTL_CLOSE: 'EHAM',
  INTL_FAR: 'KJFK',
  CARGO: 'ELLX',
}

describe('Route- and aircraft-size-aware turnaround policy', () => {
  it('classifies ADLER catalogue ports into domestic, close, far, and cargo routes', () => {
    for (const port of ADLER_ROUTE_CATALOGUE.domesticPorts) {
      const policy = resolveTurnaroundPolicy({
        catalogue: ADLER_ROUTE_CATALOGUE,
        origin: port,
        type: 'A320',
        wake: 'M',
        livery: 'NLD',
        standId: 'A01',
        serviceProfile: contact,
      })
      expect(policy.routeClass, port).toBe('DOMESTIC')
      expect(policy.source).toBe('CATALOGUE')
    }
    for (const port of ADLER_ROUTE_CATALOGUE.intlClosePorts) {
      const policy = resolveTurnaroundPolicy({
        catalogue: ADLER_ROUTE_CATALOGUE,
        origin: port,
        type: 'A320',
        wake: 'M',
        livery: 'NLD',
        standId: 'A01',
        serviceProfile: contact,
      })
      expect(policy.routeClass, port).toBe('INTL_CLOSE')
      expect(policy.source).toBe('CATALOGUE')
    }
    for (const port of ADLER_ROUTE_CATALOGUE.intlFarPorts) {
      const policy = resolveTurnaroundPolicy({
        catalogue: ADLER_ROUTE_CATALOGUE,
        origin: port,
        type: 'A320',
        wake: 'M',
        livery: 'NLD',
        standId: 'A01',
        serviceProfile: contact,
      })
      expect(policy.routeClass, port).toBe('INTL_FAR')
      expect(policy.source).toBe('CATALOGUE')
    }
    for (const port of ADLER_ROUTE_CATALOGUE.cargoPorts) {
      const policy = resolveTurnaroundPolicy({
        catalogue: ADLER_ROUTE_CATALOGUE,
        origin: port,
        type: 'A320',
        wake: 'M',
        livery: 'NLD',
        standId: 'A01',
        serviceProfile: contact,
      })
      expect(policy.routeClass, port).toBe('CARGO')
      expect(policy.source).toBe('CARGO_PORT')
      expect(policy.isCargo).toBe(true)
    }
  })

  it('gives cargo operation cues precedence over origin and suppresses them only with explicit knownCargo=false', () => {
    const base = {
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'EGLW',
      type: 'B77W',
      wake: 'H' as const,
      livery: 'NLD',
      standId: 'A01',
      serviceProfile: contact,
    }
    expect(hasCargoCue('F01', 'B77W', 'NLD')).toBe(true)
    expect(hasCargoCue('A01', 'B77W', 'FRT')).toBe(true)
    expect(hasCargoCue('A01', 'B748F', 'NLD')).toBe(true)
    expect(hasCargoCue('A01', 'B77W', 'NLD')).toBe(false)
    expect(resolveTurnaroundPolicy({ ...base, origin: 'KJFK', standId: 'F01' }).routeClass).toBe('CARGO')
    expect(resolveTurnaroundPolicy({ ...base, origin: 'KJFK', livery: 'FRT' }).routeClass).toBe('CARGO')
    expect(resolveTurnaroundPolicy({ ...base, origin: 'KJFK', type: 'B77WF', wake: 'H' }).routeClass).toBe('CARGO')
    const suppressed = resolveTurnaroundPolicy({ ...base, origin: 'KJFK', standId: 'F01', knownCargo: false })
    expect(suppressed.routeClass).toBe('INTL_FAR')
    expect(suppressed.isCargo).toBe(false)
  })

  it('classifies all six aircraft size classes independently of livery', () => {
    for (const item of SIZES) {
      expect(classifySizeClass(item.type, item.wake), item.type).toBe(item.size)
    }
    expect(classifySizeClass('C510', 'L')).toBe('LIGHT')
    expect(classifySizeClass('C56X', 'M')).toBe('LIGHT')
    expect(classifySizeClass('E190', 'M')).toBe('REGIONAL')
    expect(classifySizeClass('B789', 'H')).toBe('WIDE')
    const ezs = resolveTurnaroundPolicy({
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'EHAM',
      type: 'A320',
      wake: 'M',
      livery: 'EZS',
      standId: 'A01',
      serviceProfile: contact,
    })
    const baw = resolveTurnaroundPolicy({
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'EHAM',
      type: 'A320',
      wake: 'M',
      livery: 'BAW',
      standId: 'A01',
      serviceProfile: contact,
    })
    expect(ezs.sizeClass).toBe('NARROW')
    expect(ezs.tier).toBe(baw.tier)
    expect(ezs.targetDurationS).toBe(baw.targetDurationS)
    expect(ezs.tasks).toEqual(baw.tasks)
  })

  it('uses deterministic size fallback for missing, stale, or unknown origins', () => {
    const cases: [string, Wake, TurnaroundRouteClass, TurnaroundSizeClass][] = [
      ['H135', 'L', 'DOMESTIC', 'HELI'],
      ['C172', 'L', 'DOMESTIC', 'LIGHT'],
      ['AT76', 'M', 'DOMESTIC', 'REGIONAL'],
      ['A320', 'M', 'INTL_CLOSE', 'NARROW'],
      ['B77W', 'H', 'INTL_FAR', 'WIDE'],
      ['A388', 'J', 'INTL_FAR', 'SUPER'],
    ]
    for (const [type, wake, routeClass, sizeClass] of cases) {
      for (const origin of [undefined, '', 'ZZZZ']) {
        const policy = resolveTurnaroundPolicy({
          catalogue: ADLER_ROUTE_CATALOGUE,
          origin,
          type,
          wake,
          livery: 'NLD',
          standId: 'A01',
          serviceProfile: contact,
        })
        expect(policy.routeClass, `${type}/${origin}`).toBe(routeClass)
        expect(policy.sizeClass, type).toBe(sizeClass)
        expect(policy.source).toBe('FALLBACK')
        expect(Number.isFinite(policy.targetDurationS)).toBe(true)
        expect(policy.targetDurationS).toBeGreaterThan(0)
      }
    }
    // A custom airport with no catalogue still resolves safely.
    const noCatalogue = resolveTurnaroundPolicy({
      origin: 'EGLW',
      type: 'A320',
      wake: 'M',
      standId: 'A01',
      serviceProfile: contact,
    })
    expect(noCatalogue.routeClass).toBe('INTL_CLOSE')
    expect(noCatalogue.source).toBe('FALLBACK')
  })

  it('implements the full route x size baseline matrix and scales with rate', () => {
    expect(TURNAROUND_BASELINE_MINUTES).toEqual({
      DOMESTIC: { HELI: 15, LIGHT: 20, REGIONAL: 30, NARROW: 35, WIDE: 55, SUPER: 75 },
      INTL_CLOSE: { HELI: 20, LIGHT: 25, REGIONAL: 40, NARROW: 45, WIDE: 70, SUPER: 95 },
      INTL_FAR: { HELI: 30, LIGHT: 35, REGIONAL: 55, NARROW: 60, WIDE: 90, SUPER: 120 },
      CARGO: { HELI: 20, LIGHT: 30, REGIONAL: 50, NARROW: 60, WIDE: 105, SUPER: 135 },
    })
    expect(TURNAROUND_STAGE_SHARES.CARGO).toEqual([20, 55, 25, 0])

    for (const routeClass of Object.keys(TURNAROUND_BASELINE_MINUTES) as TurnaroundRouteClass[]) {
      for (const item of SIZES) {
        const minutes = baselineTurnaroundMinutes(routeClass, item.size)
        expect(baselineTurnaroundSec(routeClass, item.size, 1)).toBe(minutes * 60)
        expect(baselineTurnaroundSec(routeClass, item.size, 2)).toBe((minutes * 60) / 2)
        const one = resolveTurnaroundPolicy({
          catalogue: ADLER_ROUTE_CATALOGUE,
          origin: ROUTE_ORIGIN[routeClass],
          type: item.type,
          wake: item.wake,
          livery: 'NLD',
          standId: 'A01',
          serviceProfile: contact,
          rate: 1,
        })
        const two = resolveTurnaroundPolicy({
          catalogue: ADLER_ROUTE_CATALOGUE,
          origin: ROUTE_ORIGIN[routeClass],
          type: item.type,
          wake: item.wake,
          livery: 'NLD',
          standId: 'A01',
          serviceProfile: contact,
          rate: 2,
        })
        expect(one.routeClass, `${routeClass}/${item.size}`).toBe(routeClass)
        expect(one.sizeClass, `${routeClass}/${item.size}`).toBe(item.size)
        expect(one.nominalBlockSec).toBe(minutes * 60)
        expect(one.targetDurationS).toBe(minutes * 60)
        expect(two.nominalBlockSec).toBe((minutes * 60) / 2)
        expect(two.targetDurationS).toBe((minutes * 60) / 2)
        expect(one.targetDurationS).toBeGreaterThan(two.targetDurationS)
        expect(one.targetDurationS).toBe(one.tasks.reduce((sum, task) => sum + task.seconds, 0))
        expect(two.targetDurationS).toBe(two.tasks.reduce((sum, task) => sum + task.seconds, 0))
      }
    }
  })

  it('allocates stage shares deterministically, omits cargo dispatch wait, and sums tasks to target', () => {
    for (const routeClass of Object.keys(TURNAROUND_BASELINE_MINUTES) as TurnaroundRouteClass[]) {
      const policy = resolveTurnaroundPolicy({
        catalogue: ADLER_ROUTE_CATALOGUE,
        origin: ROUTE_ORIGIN[routeClass],
        type: 'B77W',
        wake: 'H',
        livery: 'NLD',
        standId: 'A01',
        serviceProfile: contact,
      })
      const stages = policy.tasks.map(task => task.stage)
      expect(stages).toEqual(
        routeClass === 'CARGO'
          ? ['PARKING_SHUTDOWN', 'GROUND_SERVICING', 'SERVICE_CLEAR']
          : [
              'PARKING_SHUTDOWN',
              'BRIDGE_EXTENDING',
              'DEBOARDING',
              'GROUND_SERVICING',
              'SERVICE_CLEAR',
              'DISPATCH_WAIT',
              'BOARDING_AND_LOAD',
              'BRIDGE_RETRACTING',
            ]
      )
      expect(policy.targetDurationS).toBe(policy.tasks.reduce((sum, task) => sum + task.seconds, 0))
      expect(policy.tasks.every(task => Number.isInteger(task.seconds) && task.seconds > 0)).toBe(true)
    }
  })

  it('applies dual-bridge, remote-bus, and deterministic fuel overlays onto the same policy total', () => {
    const baseInput = {
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'KJFK',
      type: 'B77W',
      wake: 'H' as const,
      livery: 'TRN',
      standId: 'B16',
      registration: 'G-ABCD',
    }
    const single = resolveTurnaroundPolicy({ ...baseInput, serviceProfile: contact })
    const dualPolicy = resolveTurnaroundPolicy({ ...baseInput, serviceProfile: dual })
    const remotePolicy = resolveTurnaroundPolicy({ ...baseInput, serviceProfile: remote })
    expect(single.targetDurationS).toBe(90 * 60)
    expect(dualPolicy.targetDurationS).toBeLessThan(single.targetDurationS)
    expect(remotePolicy.targetDurationS).toBeGreaterThan(single.targetDurationS)
    expect(remotePolicy.tasks.map(task => task.stage)).toContain('STAIRS_APPROACHING')
    expect(remotePolicy.tasks.map(task => task.stage)).toContain('STAIRS_CLEAR')
    expect(remotePolicy.tasks.map(task => task.stage)).toContain('PAX_BUS_ARRIVAL')
    expect(remotePolicy.tasks.map(task => task.stage)).toContain('PAX_BUS_DEPARTURE')

    const delay = resolveTurnaroundPolicy({ ...baseInput, serviceProfile: contact, fuelDelay: 'FUEL_DELAY' })
    const spill = resolveTurnaroundPolicy({ ...baseInput, serviceProfile: contact, fuelDelay: 'FUEL_SPILL' })
    expect(delay.tasks.some(task => task.stage === 'FUEL_DELAY')).toBe(true)
    expect(spill.tasks.some(task => task.stage === 'FUEL_SPILL')).toBe(true)
    expect(delay.targetDurationS).toBeGreaterThan(single.targetDurationS)
    expect(spill.targetDurationS).toBeGreaterThan(delay.targetDurationS)
    expect(delay.targetDurationS).toBe(delay.tasks.reduce((sum, task) => sum + task.seconds, 0))
    expect(spill.targetDurationS).toBe(spill.tasks.reduce((sum, task) => sum + task.seconds, 0))
    expect(resolveTurnaroundPolicy({ ...baseInput, serviceProfile: contact, fuelDelay: 'FUEL_DELAY' })).toEqual(delay)

    const scaledRemote = resolveTurnaroundPolicy({ ...baseInput, serviceProfile: remote, rate: 2 })
    expect(scaledRemote.targetDurationS).toBeLessThan(remotePolicy.targetDurationS)
    expect(scaledRemote.targetDurationS).toBe(scaledRemote.tasks.reduce((sum, task) => sum + task.seconds, 0))
    expect(scaledRemote.tasks.every(task => task.seconds > 0)).toBe(true)
  })

  it('is repeatable and maps IGOM target/tier/cargo fields from the same resolved policy', () => {
    const input = {
      catalogue: ADLER_ROUTE_CATALOGUE,
      origin: 'EHAM',
      type: 'A320',
      wake: 'M' as const,
      livery: 'NLD',
      registration: 'N30001',
      standId: 'A01',
      serviceProfile: contact,
    }
    const first = resolveTurnaroundPolicy(input)
    const second = resolveTurnaroundPolicy(input)
    expect(second).toEqual(first)
    expect(JSON.stringify(second)).toBe(JSON.stringify(first))

    const igom = createInitialIgomState(
      { type: 'A320', wake: 'M', livery: 'NLD', stand: 'A01', beacon: false, registration: 'N30001' },
      1,
      { catalogue: ADLER_ROUTE_CATALOGUE, origin: 'EHAM', serviceProfile: contact }
    )
    expect(igom.tier).toBe(first.tier)
    expect(igom.targetDurationS).toBe(first.targetDurationS)
    expect(igom.isCargo).toBe(first.isCargo)
    expect(igom.routeClass).toBe('INTL_CLOSE')
    expect(igom.sizeClass).toBe('NARROW')
    expect(resolveIgomTier({ type: 'B748', wake: 'H', livery: 'FRT', stand: 'F01' })).toMatchObject({
      tier: 'CARGO',
      routeClass: 'CARGO',
      sizeClass: 'WIDE',
      isCargo: true,
    })
  })

  it('validates ADLER route catalogue format, duplicates, and cross-category overlap', () => {
    expect(validateRouteCatalogue(ADLER_ROUTE_CATALOGUE)).toEqual([])
    expect(
      validateRouteCatalogue({
        domesticPorts: ['EGLW', 'EGLW'],
        intlClosePorts: ['EGLW', 'eham'],
        intlFarPorts: ['KJFK'],
        cargoPorts: ['ELLX'],
      }).join('\n')
    ).toMatch(/duplicate port "EGLW"/)
    expect(
      validateRouteCatalogue({
        domesticPorts: ['EGLW'],
        intlClosePorts: ['EGLW'],
        intlFarPorts: ['KJFK'],
        cargoPorts: ['ELLX'],
      }).join('\n')
    ).toMatch(/appears in both domesticPorts and intlClosePorts/)
    expect(
      validateRouteCatalogue({
        domesticPorts: [],
        intlClosePorts: ['eham'],
        intlFarPorts: ['KJFK'],
        cargoPorts: ['ELLX'],
      }).join('\n')
    ).toMatch(/4-character uppercase/)
  })
})
