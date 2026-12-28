import type { Aircraft, FlightDeckState } from '../../types'
import { FT, KT } from '../../flight/physics'
import { isHeliType } from '../../airports/shared/aircraft-rules'

/**
 * Flight-deck flow state machine (IGOM 1.2, 2.1, 2.6, 2.7):
 * After-landing/start checklists, 180 s SETI/SETO cooldown, exterior lights DTO,
 * takeoff roll callouts (80 kt / V1 / VR / POS_RATE / GEAR_UP), SID flap retract,
 * and configurable 1000–2000 ft AGL Departure Radar handoff band.
 */
export const ENGINE_COOLDOWN_S = 180
export const DEFAULT_HANDOFF_ALT_FT = 1200

const SINGLE_ENGINE_TYPES = new Set(['C172'])

export function createInitialFlightDeckState(): FlightDeckState {
  return {
    afterLandingDone: false,
    afterStartDone: false,
    engineCooldownUntil: 0,
    setiActive: false,
    setoActive: false,
    landingLights: true,
    taxiLight: false,
    strobesAuto: true,
    tcasMode: 'STBY',
    wxRadarOn: true,
    flapsSet: false,
    callouts: [],
    sidFlapsRetracted: false,
    handoffAltFt: DEFAULT_HANDOFF_ALT_FT,
  }
}

export function updateFlightDeckFlow(a: Aircraft, timeS: number, _elevFt = 0): FlightDeckState {
  const fd = a.flightDeck ?? createInitialFlightDeckState()
  // `a.z` in simulation kinematics is already height above field datum (0 on ground).
  const aglFt = Math.max(0, a.z / FT)
  const canSingleEngineTaxi = !isHeliType(a.type) && !SINGLE_ENGINE_TYPES.has(a.type.toUpperCase())

  if (a.state === 'VACATING' || a.state === 'TAXI_IN') {
    if (!fd.afterLandingDone) {
      fd.afterLandingDone = true
      fd.engineCooldownUntil = timeS + ENGINE_COOLDOWN_S
      fd.landingLights = false
      fd.taxiLight = true
      fd.wxRadarOn = false
    }
    fd.tcasMode = 'STBY'
    fd.setiActive = canSingleEngineTaxi && timeS >= fd.engineCooldownUntil && a.gs > 2
  } else if (
    a.state === 'PARKED_AT_STAND' ||
    a.state === 'PUSHING_BACK' ||
    a.state === 'HOLD_POSITION' ||
    a.state === 'HOLD_AFTER_VACATE' ||
    a.state === 'HOLD_SHORT' ||
    a.state === 'CROSSING_RWY' ||
    a.state === 'LINE_UP' ||
    a.state === 'ROLLOUT' ||
    a.state === 'RTO'
  ) {
    fd.tcasMode = 'STBY'
    fd.setiActive = false
    fd.setoActive = false
  } else if (a.state === 'TAXI_OUT' || a.state === 'READY_TO_TAXI') {
    fd.afterStartDone = true
    fd.flapsSet = true
    fd.taxiLight = true
    fd.landingLights = false
    fd.tcasMode = 'STBY'
    fd.setoActive = canSingleEngineTaxi
  } else if (a.state === 'TAKEOFF_ROLL') {
    fd.landingLights = true
    fd.taxiLight = false
    fd.strobesAuto = true
    fd.tcasMode = 'TA_RA'
    fd.wxRadarOn = true
    fd.setoActive = false
    if (a.ias / KT >= 80 && !fd.callouts.includes('80KT')) fd.callouts.push('80KT')
    if (a.ias >= a.v1 && !fd.callouts.includes('V1')) fd.callouts.push('V1')
    if (a.ias >= a.vr && !fd.callouts.includes('VR')) fd.callouts.push('VR')
  } else if (a.state === 'CLIMB_OUT') {
    fd.taxiLight = false
    fd.tcasMode = 'TA_RA'
    if (!fd.callouts.includes('POS_RATE')) fd.callouts.push('POS_RATE')
    if (aglFt >= 100 && !fd.callouts.includes('GEAR_UP')) fd.callouts.push('GEAR_UP')
    if (aglFt >= 1000) fd.sidFlapsRetracted = true
  } else if (
    a.state === 'APPROACH' ||
    a.state === 'FINAL' ||
    a.state === 'FLARE' ||
    a.state === 'GO_AROUND'
  ) {
    fd.tcasMode = 'TA_RA'
    fd.setiActive = false
    fd.setoActive = false
  }

  a.flightDeck = fd
  return fd
}
