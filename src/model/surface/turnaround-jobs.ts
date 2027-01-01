/**
 * Coordinated multi-task turnaround DAG & Eurocontrol A-CDM milestones.
 *
 * Pure, DOM-free, deterministic module wrapping `src/model/realism/ground-handling.ts`
 * without duplicating any ground-handling formulas.
 */
import type { AcdmState, Aircraft, GraphNode, TurnaroundJob, Wake } from '../types'
import { isHeliType } from '../airports/shared/aircraft-rules'
import { standService } from './ramp'
import {
  checkServiceSideCongestion,
  computeCleaningDurationSec,
  computeShiftHandoverMultiplier,
  selectBaggageLoaderType,
  validateWaterLavatorySanitation,
} from '../realism/ground-handling'
import type { GseVehicleRole } from './gse-roles'

export type RouteClassTag = 'DOMESTIC' | 'INTL_CLOSE' | 'INTL_FAR' | 'CARGO'

const TURBOPROP_TYPES = new Set(['AT76', 'DH8D'])
const LIGHT_TYPES = new Set(['C172', 'C510', 'C56X'])
const REGIONAL_TYPES = new Set(['CRJ9', 'E75L', 'E190'])

/** Deterministic hash in [0, 0xffffffff] using FNV-1a. */
function hash32(text: string): number {
  let h = 2166136261
  for (let i = 0; i < text.length; i++) {
    h = Math.imul(h ^ text.charCodeAt(i), 16777619)
  }
  return h >>> 0
}

/** Realistic uplift fuel target (litres) by airframe class and route length. */
export function estimateFuelTargetL(type: string, wake: Wake, routeClass: RouteClassTag): number {
  const t = type.toUpperCase()
  if (isHeliType(t)) return t === 'S92' ? 1800 : t === 'AW139' ? 950 : 480
  if (t === 'C172') return 140
  if (LIGHT_TYPES.has(t)) return routeClass === 'DOMESTIC' ? 1800 : 2800
  if (TURBOPROP_TYPES.has(t)) return routeClass === 'DOMESTIC' ? 2400 : 3800
  if (REGIONAL_TYPES.has(t)) return routeClass === 'DOMESTIC' ? 4600 : 6800
  if (wake === 'J') return routeClass === 'CARGO' ? 115000 : routeClass === 'INTL_FAR' ? 140000 : 85000
  if (wake === 'H') return routeClass === 'CARGO' ? 68000 : routeClass === 'INTL_FAR' ? 76000 : 48000
  // Narrowbody commercial jet (sized realistically while still exhausting 45k L bowsers over 3-4 turns).
  return routeClass === 'DOMESTIC' ? 11500 : routeClass === 'INTL_FAR' ? 17500 : 12500
}

/** Realistic checked-bag and ULD counts for load planning. */
export function estimateBagAndUldCounts(
  type: string,
  wake: Wake,
  isCargo: boolean,
): { bags: number; ulds: number } {
  const t = type.toUpperCase()
  if (isHeliType(t)) return { bags: 12, ulds: 0 }
  if (t === 'C172') return { bags: 4, ulds: 0 }
  if (LIGHT_TYPES.has(t)) return { bags: 14, ulds: 0 }
  if (isCargo) return { bags: 0, ulds: wake === 'J' ? 38 : wake === 'H' ? 28 : 14 }
  if (wake === 'J') return { bags: 460, ulds: 36 }
  if (wake === 'H') return { bags: 280, ulds: 20 }
  if (TURBOPROP_TYPES.has(t)) return { bags: 58, ulds: 0 }
  if (REGIONAL_TYPES.has(t)) return { bags: 84, ulds: 0 }
  return { bags: 155, ulds: 0 }
}

export interface BuildTurnaroundJobsInput {
  type: string
  wake: Wake
  livery: string
  standId: string
  standNode?: GraphNode
  routeClass: RouteClassTag
  isCargo: boolean
  rate: number
  deiceRequired?: boolean
  apuInop?: boolean
  fuelDelay?: 'FUEL_DELAY' | 'FUEL_SPILL' | null
}

/**
 * Builds the aircraft-class-specific turnaround DAG with realistic port/starboard sides,
 * dependencies (e.g. water serialized after lavatory), and matching GSE vehicle roles.
 */
export function buildTurnaroundJobs(input: BuildTurnaroundJobsInput): TurnaroundJob[] {
  const safeRate = Number.isFinite(input.rate) && input.rate > 0 ? Math.max(1, input.rate) : 1
  const t = input.type.toUpperCase()
  const heli = isHeliType(t)
  const turboprop = TURBOPROP_TYPES.has(t)
  const cargo = input.isCargo
  const wide = input.wake === 'H' || input.wake === 'J'
  const isSuper = input.wake === 'J' || t === 'A388'
  const svc = standService(input.standNode, { type: input.type, wake: input.wake, livery: input.livery, igom: { isCargo: cargo } } as Aircraft)
  const fuelRole: GseVehicleRole = svc.fuel === 'HYDRANT' ? 'FUEL_HYDRANT' : 'FUEL_BOWSER'
  const fuelTargetL = estimateFuelTargetL(input.type, input.wake, input.routeClass)
  const { bags, ulds } = estimateBagAndUldCounts(input.type, input.wake, cargo)
  const loaderType = selectBaggageLoaderType(input.type)
  const intl = input.routeClass === 'INTL_CLOSE' || input.routeClass === 'INTL_FAR'
  const scaleDur = (sec: number) => Math.max(15, Math.round(sec / safeRate))
  const flowLpm = fuelRole === 'FUEL_HYDRANT' ? (wide ? 3000 : 1200) : heli ? 220 : wide ? 1100 : 750
  const fuelDurS = scaleDur(Math.max(90, (fuelTargetL / flowLpm) * 60))

  const jobs: TurnaroundJob[] = []

  // 1. Helicopters: zero buses, zero stairs, zero bridges, zero catering, zero pushback tug.
  if (heli) {
    jobs.push({
      id: 'FUEL',
      role: 'FUEL',
      label: 'Rotorcraft refuel',
      side: 'STARBOARD',
      dependsOn: [],
      state: 'PENDING',
      requiredRole: 'FUEL_BOWSER',
      progress: 0,
      durationS: fuelDurS,
      targetL: fuelTargetL,
      deliveredL: 0,
      blocker: input.fuelDelay === 'FUEL_SPILL' ? 'Fuel spill containment' : input.fuelDelay === 'FUEL_DELAY' ? 'Fuel delay' : undefined,
    })
    if (input.deiceRequired) {
      jobs.push({
        id: 'DEICE',
        role: 'DEICE',
        label: 'Anti-ice treatment',
        side: 'PAD',
        dependsOn: ['FUEL'],
        state: 'WAITING_DEP',
        requiredRole: 'DEICE_RIG',
        progress: 0,
        durationS: scaleDur(240),
      })
    }
    return jobs
  }

  // 2. Cargo freighters: MDL/ULD exchange + fueling + GPU/ASU + optional de-ice + tug (zero pax/catering/bus/stairs).
  if (cargo) {
    jobs.push(
      {
        id: 'GPU',
        role: 'GPU',
        label: 'Ground power (GPU)',
        side: 'NOSE',
        dependsOn: [],
        state: 'PENDING',
        requiredRole: 'GPU_CART',
        progress: 0,
        durationS: scaleDur(90),
      },
      {
        id: 'CARGO',
        role: 'CARGO',
        label: 'Main-deck ULD exchange',
        side: 'STARBOARD',
        doorId: 'FWD_CARGO',
        dependsOn: [],
        state: 'PENDING',
        requiredRole: 'CARGO_LOADER',
        progress: 0,
        durationS: scaleDur(wide ? 3600 : 1800),
        unitsDone: 0,
        unitsTotal: ulds,
      },
      {
        id: 'FUEL',
        role: 'FUEL',
        label: fuelRole === 'FUEL_HYDRANT' ? 'Hydrant refuel' : 'Bowser refuel',
        side: 'UNDERWING',
        doorId: 'FUEL',
        dependsOn: [],
        state: 'PENDING',
        requiredRole: fuelRole,
        progress: 0,
        durationS: fuelDurS,
        targetL: fuelTargetL,
        deliveredL: 0,
      },
    )
    if (input.apuInop) {
      jobs.push({
        id: 'ASU',
        role: 'ASU',
        label: 'Air start unit (ASU)',
        side: 'NOSE',
        doorId: 'ASU',
        dependsOn: ['CARGO', 'FUEL'],
        state: 'WAITING_DEP',
        requiredRole: 'ASU_TRUCK',
        progress: 0,
        durationS: scaleDur(240),
      })
    }
    if (input.deiceRequired) {
      jobs.push({
        id: 'DEICE',
        role: 'DEICE',
        label: 'De-icing (Type I/IV)',
        side: 'PAD',
        dependsOn: ['CARGO', 'FUEL'],
        state: 'WAITING_DEP',
        requiredRole: 'DEICE_RIG',
        progress: 0,
        durationS: scaleDur(360),
      })
    }
    if (!svc.powerOut) {
      jobs.push({
        id: 'TUG',
        role: 'TUG',
        label: wide ? 'TLT pushback' : 'Towbar pushback',
        side: 'NOSE',
        doorId: 'NOSE_GEAR',
        dependsOn: input.deiceRequired ? ['CARGO', 'FUEL', 'DEICE'] : ['CARGO', 'FUEL'],
        state: 'WAITING_DEP',
        requiredRole: wide ? 'TUG_HEAVY' : 'TUG_NARROW',
        progress: 0,
        durationS: scaleDur(180),
      })
    }
    return jobs
  }

  // 3. Passenger airliners & regional turboprops.
  if (svc.remote) {
    if (!turboprop) {
      jobs.push({
        id: 'AIRSTAIRS',
        role: 'AIRSTAIRS',
        label: 'Mobile airstairs',
        side: 'PORT',
        doorId: 'L1',
        dependsOn: [],
        state: 'PENDING',
        requiredRole: 'AIRSTAIRS',
        progress: 0,
        durationS: scaleDur(90),
      })
    }
    if (svc.buses > 0) {
      jobs.push({
        id: 'BUS',
        role: 'BUS',
        label: `Apron shuttle (${svc.buses} trips)`,
        side: 'PORT',
        doorId: 'L1',
        dependsOn: turboprop ? [] : ['AIRSTAIRS'],
        state: turboprop ? 'PENDING' : 'WAITING_DEP',
        requiredRole: 'APRON_BUS',
        progress: 0,
        durationS: scaleDur(svc.buses * 210),
        unitsDone: 0,
        unitsTotal: svc.buses,
      })
    }
  }

  // Turboprops run hotel mode on #2 prop brake when APU/GPU omitted.
  if (!turboprop && t !== 'C172') {
    jobs.push({
      id: 'GPU',
      role: 'GPU',
      label: 'Ground power (GPU)',
      side: 'NOSE',
      doorId: 'GPU',
      dependsOn: [],
      state: 'PENDING',
      requiredRole: 'GPU_CART',
      progress: 0,
      durationS: scaleDur(120),
    })
  }

  // Baggage / ULD hold service (BELT_LOADER / BAG_TRAIN for narrow, CARGO_LOADER / ULD_TRAIN for wide).
  jobs.push({
    id: 'BAGGAGE',
    role: 'BAGGAGE',
    label: loaderType === 'K_LOADER' ? 'ULD offload & reload' : 'Bulk baggage turn',
    side: 'STARBOARD',
    doorId: 'AFT_CARGO',
    dependsOn: [],
    state: 'PENDING',
    requiredRole: loaderType === 'K_LOADER' ? 'ULD_TRAIN' : 'BAG_TRAIN',
    progress: 0,
    durationS: scaleDur(wide ? 2100 : turboprop ? 660 : 960),
    unitsDone: 0,
    unitsTotal: ulds > 0 ? ulds : bags,
  })

  // Under-wing / starboard fueling (parallel with pax/bags after chocks & cones).
  jobs.push({
    id: 'FUEL',
    role: 'FUEL',
    label: fuelRole === 'FUEL_HYDRANT' ? 'Hydrant refuel' : 'Bowser refuel',
    side: 'UNDERWING',
    doorId: 'FUEL',
    dependsOn: [],
    state: 'PENDING',
    requiredRole: fuelRole,
    progress: 0,
    durationS: fuelDurS,
    targetL: fuelTargetL,
    deliveredL: 0,
    blocker: input.fuelDelay === 'FUEL_SPILL' ? 'Fuel spill containment' : input.fuelDelay === 'FUEL_DELAY' ? 'Fuel delay' : undefined,
  })

  // Cabin cleaning, catering, lavatory & potable water (skipped for light GA C172).
  if (t !== 'C172') {
    const cleanSec = computeCleaningDurationSec({ widebody: wide, international: intl, biohazardIncident: false })
    jobs.push({
      id: 'CLEANING',
      role: 'CLEANING',
      label: 'Cabin cleaning',
      side: 'STARBOARD',
      doorId: 'R1',
      dependsOn: [],
      state: 'PENDING',
      requiredRole: 'CLEANING_VAN',
      progress: 0,
      durationS: scaleDur(Math.min(cleanSec, wide ? 1500 : 720)),
    })

    if (!LIGHT_TYPES.has(t)) {
      jobs.push({
        id: 'CATERING',
        role: 'CATERING',
        label: isSuper ? 'Multi-deck catering' : wide ? 'Dual-galley catering' : 'Galley catering',
        side: 'STARBOARD',
        doorId: wide ? 'R2' : 'R1',
        dependsOn: [],
        state: 'PENDING',
        requiredRole: isSuper ? 'CATERING_A380' : 'CATERING_STD',
        progress: 0,
        durationS: scaleDur(isSuper ? 2100 : wide ? 1500 : 660),
      })

      // Enforce potable water / lavatory sanitation separation: WATER waits for LAV to finish.
      jobs.push(
        {
          id: 'LAV',
          role: 'LAV',
          label: 'Lavatory waste service',
          side: 'STARBOARD',
          doorId: 'LAV',
          dependsOn: [],
          state: 'PENDING',
          requiredRole: 'LAV_TRUCK',
          progress: 0,
          durationS: scaleDur(wide ? 540 : 300),
        },
        {
          id: 'WATER',
          role: 'WATER',
          label: 'Potable water uplift',
          side: 'STARBOARD',
          doorId: 'WATER',
          dependsOn: ['LAV'],
          state: 'WAITING_DEP',
          requiredRole: 'WATER_TRUCK',
          progress: 0,
          durationS: scaleDur(wide ? 480 : 270),
        },
      )
    }
  }

  if (input.apuInop) {
    jobs.push({
      id: 'ASU',
      role: 'ASU',
      label: 'Air start unit (ASU)',
      side: 'NOSE',
      doorId: 'ASU',
      dependsOn: ['FUEL', 'BAGGAGE'],
      state: 'WAITING_DEP',
      requiredRole: 'ASU_TRUCK',
      progress: 0,
      durationS: scaleDur(240),
    })
  }

  if (input.deiceRequired) {
    jobs.push({
      id: 'DEICE',
      role: 'DEICE',
      label: 'De-icing (Type I/IV)',
      side: 'PAD',
      dependsOn: ['FUEL', 'BAGGAGE'],
      state: 'WAITING_DEP',
      requiredRole: 'DEICE_RIG',
      progress: 0,
      durationS: scaleDur(360),
    })
  }

  if (!svc.powerOut && t !== 'C172') {
    const tugDeps = ['FUEL', 'BAGGAGE']
    if (jobs.some(j => j.id === 'CLEANING')) tugDeps.push('CLEANING')
    if (jobs.some(j => j.id === 'CATERING')) tugDeps.push('CATERING')
    if (jobs.some(j => j.id === 'WATER')) tugDeps.push('WATER')
    if (jobs.some(j => j.id === 'DEICE')) tugDeps.push('DEICE')
    jobs.push({
      id: 'TUG',
      role: 'TUG',
      label: wide ? 'TLT pushback' : 'Towbar pushback',
      side: 'NOSE',
      doorId: 'NOSE_GEAR',
      dependsOn: tugDeps,
      state: 'WAITING_DEP',
      requiredRole: wide ? 'TUG_HEAVY' : 'TUG_NARROW',
      progress: 0,
      durationS: scaleDur(180),
    })
  }

  return jobs
}

/** Initialize deterministic A-CDM milestones (MTTT -> TOBT -> TSAT within +/- 5 min). */
export function initAcdmState(nowS: number, mtttS: number, seed: string, flightId: string): AcdmState {
  const safeMttt = Math.max(60, Math.round(mtttS))
  const tobt = Math.round(nowS + safeMttt)
  // Deterministic slot delta within +/- 180 s (inside Eurocontrol +/- 5 min TSAT window).
  const offset = (hash32(`${seed}|${flightId}|TSAT`) % 301) - 120
  const tsat = Math.max(tobt, tobt + offset)
  return { mtttS: safeMttt, tobt, tsat }
}

export interface TurnaroundDagTickResult {
  readonly speedFactor: number
  readonly sanitationOk: boolean
  readonly allCoreDone: boolean
  readonly remainingS: number
  readonly activeBlockers: readonly string[]
}

/**
 * Recompute dependency unlocks, starboard congestion, sanitation separation,
 * shift handover factor, and live TOBT projection in one deterministic pass.
 */
export function syncTurnaroundDag(
  a: Pick<Aircraft, 'turnaroundJobs' | 'acdm' | 'beacon' | 'rampStage' | 'fuelSpillActive' | 'turnaroundEnd'>,
  nowS: number,
  secondsOfDay: number,
): TurnaroundDagTickResult {
  const jobs = a.turnaroundJobs
  if (!jobs?.length) {
    return {
      speedFactor: computeShiftHandoverMultiplier(secondsOfDay),
      sanitationOk: true,
      allCoreDone: true,
      remainingS: Math.max(0, a.turnaroundEnd - nowS),
      activeBlockers: [],
    }
  }

  const byId = new Map<string, TurnaroundJob>()
  for (const j of jobs) byId.set(j.id, j)

  // Unlock WAITING_DEP jobs strictly once every prerequisite is DONE or SKIPPED.
  for (const j of jobs) {
    if (j.state === 'WAITING_DEP' || j.state === 'PENDING') {
      const ready = j.dependsOn.every(depId => {
        const dep = byId.get(depId)
        return !dep || dep.state === 'DONE' || dep.state === 'SKIPPED'
      })
      if (ready && j.state === 'WAITING_DEP') j.state = 'PENDING'
      else if (!ready && j.state === 'PENDING') j.state = 'WAITING_DEP'
    }
  }

  const cateringActive = byId.get('CATERING')?.state === 'ACTIVE'
  const fuelActive = byId.get('FUEL')?.state === 'ACTIVE'
  const aftBeltActive = byId.get('BAGGAGE')?.state === 'ACTIVE' || byId.get('CARGO')?.state === 'ACTIVE'
  const lavActive = byId.get('LAV')?.state === 'ACTIVE'
  const waterActive = byId.get('WATER')?.state === 'ACTIVE'

  const cong = checkServiceSideCongestion({
    cateringActive,
    fuelTruckRightSide: fuelActive,
    aftBeltActive,
  })
  const sanitation = validateWaterLavatorySanitation({
    sameTruckUsed: false,
    simultaneousAdjacentPorts: lavActive && waterActive,
  })
  const handover = computeShiftHandoverMultiplier(secondsOfDay)
  const speedFactor = cong.speedFactor * handover

  // Compute remaining critical-path seconds across unfinished non-TUG jobs.
  let remainingS = 0
  const activeBlockers: string[] = []
  let allCoreDone = true
  for (const j of jobs) {
    if (j.role === 'TUG') continue
    if (j.state !== 'DONE' && j.state !== 'SKIPPED') {
      allCoreDone = false
      const left = Math.max(0, (1 - j.progress) * j.durationS)
      if (left > remainingS) remainingS = left
      if (j.blocker) activeBlockers.push(j.blocker)
      else if (j.state === 'QUEUED_VEHICLE') activeBlockers.push(`Waiting for ${j.requiredRole ?? j.role}`)
      else if (j.state === 'PAUSED' && a.fuelSpillActive) activeBlockers.push('Fuel spill containment')
    }
  }

  if (a.acdm && a.acdm.aobt === undefined) {
    const projectedTobt = Math.round(nowS + Math.max(remainingS, Math.max(0, a.turnaroundEnd - nowS)))
    a.acdm.tobt = Math.max(nowS, projectedTobt)
    if (a.acdm.tsat < a.acdm.tobt) {
      a.acdm.tsat = a.acdm.tobt
    }
  }

  return {
    speedFactor,
    sanitationOk: sanitation.compliant,
    allCoreDone,
    remainingS,
    activeBlockers,
  }
}
