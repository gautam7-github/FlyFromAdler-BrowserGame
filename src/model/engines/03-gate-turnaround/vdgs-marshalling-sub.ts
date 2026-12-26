import type { Aircraft, GateRecord, VdgsStage } from '../../types'

/**
 * 6-stage Safedock VDGS state machine (IGOM 1.1 & 1.3):
 * OFF -> STAND_READY -> CAPTURE -> AZIMUTH -> CLOSING_RATE -> STOP_OK | FAULT_OBST.
 * Automatically activates Marshaller + Wing-Walker fallback on FAULT_OBST.
 */
export interface VdgsEvaluation {
  stage: VdgsStage
  legacyState: 'OFF' | 'GUIDING' | 'STOP' | 'OK'
  expectedType: string
  marshallerFallback: boolean
}

export function evaluateVdgsStage(
  gate: Pick<GateRecord, 'standId' | 'remoteOps' | 'installedBridges'>,
  aircraft: Pick<Aircraft, 'type' | 'state' | 'distance' | 'gs' | 'beacon' | 'rampStage'> | undefined,
  eraObstructed: boolean,
  distToStopBarM: number
): VdgsEvaluation {
  if (gate.remoteOps || gate.installedBridges === 0 || !aircraft) {
    return { stage: 'OFF', legacyState: 'OFF', expectedType: '', marshallerFallback: false }
  }
  if (eraObstructed) {
    return {
      stage: 'FAULT_OBST',
      legacyState: 'STOP',
      expectedType: aircraft.type,
      marshallerFallback: true,
    }
  }
  if (aircraft.state === 'PARKED_AT_STAND') {
    const chocked = !aircraft.beacon || aircraft.rampStage !== 'PARKING_SHUTDOWN'
    return {
      stage: 'STOP_OK',
      legacyState: chocked ? 'OK' : 'STOP',
      expectedType: aircraft.type,
      marshallerFallback: false,
    }
  }
  if (aircraft.state === 'TAXI_IN') {
    if (distToStopBarM > 80) {
      return { stage: 'STAND_READY', legacyState: 'GUIDING', expectedType: aircraft.type, marshallerFallback: false }
    }
    if (distToStopBarM > 45) {
      return { stage: 'CAPTURE', legacyState: 'GUIDING', expectedType: aircraft.type, marshallerFallback: false }
    }
    if (distToStopBarM > 18) {
      return { stage: 'AZIMUTH', legacyState: 'GUIDING', expectedType: aircraft.type, marshallerFallback: false }
    }
    if (distToStopBarM > 1.5) {
      return { stage: 'CLOSING_RATE', legacyState: 'GUIDING', expectedType: aircraft.type, marshallerFallback: false }
    }
    return { stage: 'STOP_OK', legacyState: 'STOP', expectedType: aircraft.type, marshallerFallback: false }
  }
  return { stage: 'OFF', legacyState: 'OFF', expectedType: '', marshallerFallback: false }
}
