import type { Aircraft, IgomPhase, IgomTurnState } from '../../types'
import { isHeliType } from '../../airports/alder/fleet'

/**
 * IGOM/ICAO 9-stage critical-path turnaround state machine:
 * TAXI_IN -> ON_BLOCK_SETUP -> DEPLANING -> SERVICING -> BOARDING_LOAD ->
 * DOOR_CLOSE_ARM -> PUSHBACK_START -> TAXI_OUT -> TAKEOFF_CLIMB.
 * Pure deterministic, DOM-free, single owner of `a.igom`.
 */

const TAIL_STAND_TYPES = new Set(['A321', 'A21N', 'B739'])
const ULCC_LIVERIES = new Set(['EZS', 'RYR', 'WZZ', 'VLG'])
const SMALL_CHARTER_TYPES = new Set(['C172', 'C510', 'C56X'])

export function isTailStandType(type: string): boolean {
  return TAIL_STAND_TYPES.has(type.toUpperCase())
}

export function isCargoFlight(standId: string, type: string, livery = '', knownCargo?: boolean): boolean {
  if (knownCargo !== undefined) return knownCargo
  return standId.startsWith('F') || livery.toUpperCase() === 'FRT' || type.toUpperCase().endsWith('F')
}

export function resolveIgomTier(
  a: Pick<Aircraft, 'type' | 'wake' | 'livery' | 'stand'>,
  turnaroundRate = 1
): { tier: IgomTurnState['tier']; targetDurationS: number } {
  const rate = Math.max(1, turnaroundRate)
  const t = a.type.toUpperCase()
  if (isHeliType(t)) return { tier: 'HELI', targetDurationS: Math.round((15 * 60) / rate) }
  if (isCargoFlight(a.stand, t, a.livery)) return { tier: 'CARGO', targetDurationS: Math.round((75 * 60) / rate) }
  if (SMALL_CHARTER_TYPES.has(t)) return { tier: 'ULCC', targetDurationS: Math.round((25 * 60) / rate) }
  if (a.wake === 'H' || a.wake === 'J') return { tier: 'WIDE_LONG', targetDurationS: Math.round((119 * 60) / rate) }
  if (ULCC_LIVERIES.has(a.livery.toUpperCase())) return { tier: 'ULCC', targetDurationS: Math.round((30 * 60) / rate) }
  if (t === 'B738' || t === 'B38M') return { tier: 'NARROW_BASE', targetDurationS: Math.round((37.5 * 60) / rate) }
  return { tier: 'HUB_MEDIUM', targetDurationS: Math.round((50 * 60) / rate) }
}

export function createInitialIgomState(
  a: Pick<Aircraft, 'type' | 'wake' | 'livery' | 'stand' | 'beacon'>,
  turnaroundRate = 1
): IgomTurnState {
  const { tier, targetDurationS } = resolveIgomTier(a, turnaroundRate)
  const tailStandRequired = !isHeliType(a.type) && isTailStandType(a.type)
  const isCargo = isCargoFlight(a.stand, a.type, a.livery)
  return {
    phase: 'TAXI_IN',
    tier,
    targetDurationS,
    isCargo,
    chocksPlaced: false,
    conesPlaced: false,
    gpuConnected: false,
    pcaConnected: false,
    apuRunning: true,
    walkAroundDone: false,
    slidesDisarmed: false,
    slidesArmed: false,
    doorSynoptic: 'OPEN',
    tailStandRequired,
    tailStandPlaced: false,
    holdInspected: false,
    aftFirstOffload: tailStandRequired,
    paxOnboardFuelSafe: false,
    aaaBagMatchDone: false,
    loadsheetSigned: false,
    eraClear: false,
    bypassPinInserted: false,
    headsetConnected: false,
    saluteGiven: false,
    taxiLightFlashAck: false,
    deiceRequired: false,
  }
}

export function mapRampStageToIgomPhase(a: Pick<Aircraft, 'state' | 'rampStage' | 'z'>): IgomPhase {
  if (a.z > 0.5 || a.state === 'TAKEOFF_ROLL' || a.state === 'CLIMB_OUT') return 'TAKEOFF_CLIMB'
  if (a.state === 'TAXI_OUT' || a.state === 'READY_TO_TAXI' || a.state === 'LINE_UP') return 'TAXI_OUT'
  if (
    a.state === 'PUSHING_BACK' ||
    a.rampStage === 'TUG_APPROACH' ||
    a.rampStage === 'TUG_CONNECT' ||
    a.rampStage === 'PUSHING_BACK' ||
    a.rampStage === 'TUG_DISCONNECT'
  ) {
    return 'PUSHBACK_START'
  }
  if (a.state === 'PARKED_AT_STAND') {
    switch (a.rampStage) {
      case 'PARKING_SHUTDOWN':
      case 'BRIDGE_EXTENDING':
      case 'STAIRS_APPROACHING':
        return 'ON_BLOCK_SETUP'
      case 'DEBOARDING':
      case 'PAX_BUS_ARRIVAL':
        return 'DEPLANING'
      case 'GROUND_SERVICING':
      case 'FUEL_DELAY':
      case 'FUEL_SPILL':
        return 'SERVICING'
      case 'BOARDING_AND_LOAD':
      case 'PAX_BUS_DEPARTURE':
        return 'BOARDING_LOAD'
      case 'BRIDGE_RETRACTING':
      case 'STAIRS_CLEAR':
      case 'SERVICE_CLEAR':
      case 'DISPATCH_WAIT':
      case 'READY_FOR_PUSHBACK':
        return 'DOOR_CLOSE_ARM'
      default:
        return 'ON_BLOCK_SETUP'
    }
  }
  return 'TAXI_IN'
}

export function computeLoadsheet(
  type: string,
  wake: Aircraft['wake']
): { zfwKg: number; towKg: number; macPct: number } {
  const t = type.toUpperCase()
  if (t === 'C172') return { zfwKg: 950, towKg: 1150, macPct: 22.0 }
  if (t === 'H135') return { zfwKg: 2100, towKg: 2980, macPct: 23.0 }
  if (t === 'AW139') return { zfwKg: 4400, towKg: 6400, macPct: 23.5 }
  if (t === 'S92') return { zfwKg: 7500, towKg: 12000, macPct: 24.0 }
  if (t === 'C510' || t === 'C56X') return { zfwKg: 4200, towKg: 7500, macPct: 24.0 }
  if (t === 'AT76' || t === 'DH8D') return { zfwKg: 16500, towKg: 22800, macPct: 24.2 }
  if (t === 'CRJ9' || t === 'E75L' || t === 'E190') return { zfwKg: 31000, towKg: 41000, macPct: 24.4 }
  const baseZfw =
    wake === 'J'
      ? 360000
      : wake === 'H'
        ? 195000
        : t === 'A321' || t === 'A21N' || t === 'B739'
          ? 71000
          : 58000
  const fuel = wake === 'J' ? 145000 : wake === 'H' ? 68000 : 11500
  const macPct = wake === 'J' ? 28.4 : wake === 'H' ? 26.8 : 24.5
  return { zfwKg: baseZfw, towKg: baseZfw + fuel, macPct }
}

/** Deterministic update of IGOM turnaround milestone flags & safety interlocks. */
export function updateIgomTurnState(
  a: Aircraft,
  timeS: number,
  igomStrict: boolean,
  turnaroundRate = 1,
  deiceActive = false
): IgomTurnState {
  const st = a.igom ?? createInitialIgomState(a, turnaroundRate)
  const phase = mapRampStageToIgomPhase(a)
  st.phase = phase
  st.deiceRequired = deiceActive && !isHeliType(a.type) && a.kind === 'departure'

  const cargo = isCargoFlight(a.stand, a.type, a.livery, st.isCargo)
  st.isCargo = cargo
  const heli = isHeliType(a.type)

  if (phase === 'ON_BLOCK_SETUP') {
    if (!a.beacon) {
      st.chocksPlaced = true
      st.conesPlaced = true
      st.gpuConnected = !heli
      st.pcaConnected = !heli && !cargo
      st.apuRunning = false
      st.walkAroundDone = true
      st.tailStandPlaced = st.tailStandRequired
      st.doorSynoptic = 'OPEN'
    }
  } else if (phase === 'DEPLANING') {
    st.chocksPlaced = true
    st.conesPlaced = true
    st.gpuConnected = !heli
    st.pcaConnected = !heli && !cargo
    st.walkAroundDone = true
    st.slidesDisarmed = !cargo && !heli
    st.holdInspected = true
    st.doorSynoptic = 'OPEN'
    st.paxOnboardFuelSafe = !cargo && !heli
  } else if (phase === 'SERVICING') {
    st.chocksPlaced = true
    st.conesPlaced = true
    st.gpuConnected = !heli
    st.pcaConnected = !heli && !cargo
    st.walkAroundDone = true
    st.holdInspected = true
    st.tailStandPlaced = st.tailStandRequired
    st.paxOnboardFuelSafe = !cargo && !heli
    st.doorSynoptic = 'OPEN'
  } else if (phase === 'BOARDING_LOAD') {
    st.chocksPlaced = true
    st.conesPlaced = true
    st.gpuConnected = !heli
    st.pcaConnected = !heli && !cargo
    st.walkAroundDone = true
    st.aaaBagMatchDone = true
    const ls = computeLoadsheet(a.type, a.wake)
    st.zfwKg = ls.zfwKg
    st.towKg = ls.towKg
    st.macPct = ls.macPct
    st.loadsheetSigned = true
    st.paxOnboardFuelSafe = !cargo && !heli
    st.doorSynoptic = 'OPEN'
  } else if (phase === 'DOOR_CLOSE_ARM') {
    const ready = a.rampStage === 'READY_FOR_PUSHBACK'
    st.apuRunning = true
    st.gpuConnected = false
    st.pcaConnected = false
    st.slidesArmed = !cargo && !heli && (ready || !igomStrict || st.aaaBagMatchDone)
    st.loadsheetSigned = ready || !igomStrict ? true : st.aaaBagMatchDone
    st.eraClear = ready
    if (ready) {
      st.conesPlaced = false
      st.doorSynoptic = st.loadsheetSigned && (cargo || heli || st.slidesArmed) ? 'GREEN' : 'AMBER'
    } else {
      st.doorSynoptic = 'AMBER'
    }
  } else if (phase === 'PUSHBACK_START') {
    st.conesPlaced = false
    st.chocksPlaced = false
    st.eraClear = true
    st.doorSynoptic = 'GREEN'
    st.bypassPinInserted = a.rampStage !== 'TUG_DISCONNECT'
    st.headsetConnected = a.rampStage !== 'TUG_DISCONNECT'
    st.saluteGiven = a.rampStage === 'TUG_DISCONNECT'
    st.taxiLightFlashAck = a.rampStage === 'TUG_DISCONNECT'
  } else if (phase === 'TAXI_OUT' || phase === 'TAKEOFF_CLIMB') {
    st.bypassPinInserted = false
    st.headsetConnected = false
    st.saluteGiven = true
    st.taxiLightFlashAck = true
    st.doorSynoptic = 'GREEN'
    if (typeof st.hotExpiresAt === 'number' && timeS > st.hotExpiresAt) {
      st.hotExpired = true
    }
  }

  a.igom = st
  return st
}

/** Explicit refusal reason blocking pushback (returns null when cleared to push). */
export function igomPushbackBlockReason(a: Aircraft, timeS: number, igomStrict: boolean): string | null {
  if (!igomStrict || isHeliType(a.type)) return null
  const st = a.igom
  if (!st) return null
  const cargo = isCargoFlight(a.stand, a.type, a.livery, st.isCargo)
  if (a.flightDeck?.tsat && timeS < a.flightDeck.tsat) {
    return 'Holding for TSAT pushback window.'
  }
  if (!cargo && !st.aaaBagMatchDone) return 'Positive bag match (AAA) pending.'
  if (!st.loadsheetSigned) return 'Final loadsheet not yet signed.'
  if (!cargo && !st.slidesArmed) return 'Slides not armed for departure.'
  if (st.doorSynoptic !== 'GREEN') return 'Doors/cargo not closed and armed (DOOR synoptic not green).'
  if (!st.eraClear) return 'GSE still inside red ERA boundary.'
  return null
}
