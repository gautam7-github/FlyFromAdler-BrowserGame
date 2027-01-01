import { formatTcasBadge } from '../model/brain/tcas'
import type { Action, Aircraft, SimState } from '../model/types'
import {
  formatAuthority,
  formatFlightState,
  formatRadioStage,
  formatRampStage,
  formatTimetableStatus,
} from './core'

export type ReceiptState =
  | 'Ready'
  | 'Queued'
  | 'Sending'
  | 'Readback check'
  | 'Accepted'
  | 'Monitoring'
  | 'Rejected'
  | 'Cancelled'

export interface EphemeralReceipt {
  state: 'Rejected' | 'Cancelled'
  detail: string
  at: number
}

export interface FlightDimensions {
  physicalPhase: string
  radio: string
  authority: string
  ramp: string
  tcas: string
  timetable: string
  gse: string
}

export interface ReceiptProjection {
  state: ReceiptState
  detail: string
  dimensions: FlightDimensions
}

/**
 * Derive one of 8 command receipt states while keeping all 7 aircraft dimensions
 * strictly independent (physical phase, radio, authority, ramp/IGOM, TCAS, timetable, VDGS/GSE).
 * Pure and deterministic: zero DOM, zero wall clock, zero SimState mutation.
 */
export function deriveReceiptState(
  a: Aircraft,
  actions: readonly Action[],
  s?: Pick<SimState, 'timetable'>,
  ephemeral?: EphemeralReceipt,
): ReceiptProjection {
  const movement = a.movementId
    ? s?.timetable?.find(m => m.movementId === a.movementId)
    : undefined

  const tcasBadge = formatTcasBadge(a.tcas)
  let gseLabel = '—'
  if (a.recoveryTow) {
    gseLabel = `Tow ${a.recoveryTow.status ?? a.recoveryTow.mode ?? 'ACTIVE'}`.replaceAll('_', ' ')
  } else if (a.followMe) {
    gseLabel = a.followMe.waiting ? 'Follow-me waiting' : 'Follow-me escort'
  } else if (a.fuelSpillActive) {
    gseLabel = 'Fuel spill — ARFF'
  } else if (a.turnaroundJobs?.length) {
    const core = a.turnaroundJobs.filter(j => j.role !== 'TUG')
    const done = core.filter(j => j.state === 'DONE' || j.state === 'SKIPPED').length
    const blocker = core.find(j => j.blocker)?.blocker
    gseLabel = blocker ? `${done}/${core.length} · ${blocker}` : `${done}/${core.length} jobs`
  } else if (a.stand) {
    gseLabel = `Stand ${a.stand}`
  }

  const dimensions: FlightDimensions = {
    physicalPhase: formatFlightState(a.state),
    radio: a.radioStage ? formatRadioStage(a.radioStage) : 'Idle',
    authority: a.authority ? formatAuthority(a.authority) : 'None',
    ramp: a.rampStage ? formatRampStage(a.rampStage) : '—',
    tcas: tcasBadge || 'Clear',
    timetable: movement ? formatTimetableStatus(movement.status) : '—',
    gse: gseLabel,
  }

  // Ephemeral feedback from the latest command/cancel call stays visible until superseded by radio activity or roll/flare.
  if (ephemeral && (!a.radioStage || a.radioStage === null) && a.state !== 'TAKEOFF_ROLL' && a.state !== 'FLARE') {
    return { state: ephemeral.state, detail: ephemeral.detail, dimensions }
  }
  if (a.radioStage === 'READBACK_CHECK') {
    return {
      state: 'Readback check',
      detail: a.readbackError ? `Mismatch: ${a.readbackError}` : 'Verify readback',
      dimensions,
    }
  }
  if (a.radioStage === 'QUEUED') {
    return { state: 'Queued', detail: 'Waiting for clear VHF', dimensions }
  }
  if (a.radioStage === 'ATC_TX' || a.radioStage === 'PILOT_PAUSE' || a.radioStage === 'PILOT_READBACK') {
    return { state: 'Sending', detail: formatRadioStage(a.radioStage), dimensions }
  }
  if (a.radioStage === 'CREW_PREP') {
    return { state: 'Accepted', detail: 'Readback accepted — crew executing', dimensions }
  }
  if (a.cleared || a.state === 'TAKEOFF_ROLL' || a.state === 'FLARE') {
    return { state: 'Accepted', detail: 'Clearance active', dimensions }
  }
  if (actions.length > 0 && !a.pending) {
    return { state: 'Ready', detail: 'Awaiting controller clearance', dimensions }
  }
  return { state: 'Monitoring', detail: dimensions.authority !== 'None' ? dimensions.authority : 'No action due', dimensions }
}
