import type { Aircraft, DeiceState, GseVehicle, Point, Weather } from '../../types'
import { isHeliType } from '../../airports/shared/aircraft-rules'

/**
 * Winter de-icing sub-engine (IGOM 2.6):
 * Triggers when `temperature <= 3°C` with precipitation/contaminated surface.
 * Manages pad/remote queue, real DEICE_RIG TYPE_I -> TYPE_IV sequencing, glycol runoff %,
 * OAT/precip-driven Holdover Time (HOT 15–80 min), automatic HOT-expiry re-queue, and takeoff veto.
 */
export const DEICE_TRIGGER_TEMP_C = 3
export const TYPE_I_DURATION_S = 180
export const TYPE_IV_DURATION_S = 120
export const HOT_DEFAULT_S = 22 * 60 // Fallback Type IV nominal moderate snow holdover
export const DEICE_PAD_RADIUS_M = 120
export const GLYCOL_DRAIN_PER_S = 0.02

/** Compute Type IV holdover window in minutes (clamped 15–80 min) from OAT and surface/visibility. */
export function computeTypeIvHotMinutes(
  weather: Pick<Weather, 'temperature' | 'surface' | 'visibility'>,
): number {
  const t = weather.temperature
  let mins = 55
  if (weather.surface === 'CONTAMINATED') {
    mins = t <= -10 ? 18 : t <= -3 ? 25 : 35
  } else if (weather.surface === 'WET') {
    mins = t <= 0 ? 20 : 55
  } else if (weather.visibility < 4000) {
    mins = t <= -3 ? 45 : 75
  }
  return Math.max(15, Math.min(80, mins))
}

export function createInitialDeiceState(): DeiceState {
  return { active: false, glycolRunoffPct: 0, slots: {}, queue: [] }
}

export function isIcingCondition(w: Pick<Weather, 'temperature' | 'surface' | 'visibility'>): boolean {
  return w.temperature <= DEICE_TRIGGER_TEMP_C && (w.surface === 'CONTAMINATED' || w.surface === 'WET' || w.visibility < 4000)
}

export function stepDeicingSubEngine(
  state: DeiceState,
  weather: Pick<Weather, 'temperature' | 'surface' | 'visibility'>,
  aircraft: readonly Aircraft[],
  timeS: number,
  dtS: number,
  padNodeId = 'DEICE_PAD',
  padPos?: Point,
  gseVehicles?: readonly GseVehicle[],
): void {
  state.active = isIcingCondition(weather)
  if (!state.active) {
    state.queue.length = 0
    state.slots = {}
    state.glycolRunoffPct = Math.max(0, state.glycolRunoffPct - dtS * GLYCOL_DRAIN_PER_S)
    for (const a of aircraft) {
      a.hotMinutes = undefined
      if (a.igom) {
        a.igom.deiceRequired = false
        a.igom.hotExpired = false
      }
    }
    for (const v of gseVehicles ?? []) {
      if (v.role === 'DEICE_RIG') v.deiceFluidType = undefined
    }
    return
  }

  const hotMinutes = computeTypeIvHotMinutes(weather)
  const deiceRigs = (gseVehicles ?? []).filter(v => v.role === 'DEICE_RIG')
  const deployedRigs = deiceRigs.filter(v => v.state !== 'PARKED_IN_HANGAR' && v.state !== 'RETURNING')
  const rigIds = (deployedRigs.length ? deployedRigs : deiceRigs).slice(0, 2).map(v => v.id)

  for (const a of aircraft) {
    if (a.kind !== 'departure' || a.z > 0.5 || isHeliType(a.type)) continue
    if (a.igom) a.igom.deiceRequired = true
    const existing = state.slots[a.id]
    // Re-queue aircraft whose Holdover Time expired on the ground before rolling.
    if (
      existing?.stage === 'DONE' &&
      existing.hotExpiresAt &&
      timeS > existing.hotExpiresAt &&
      a.state !== 'TAKEOFF_ROLL'
    ) {
      existing.stage = 'QUEUED'
      existing.progress = 0
      existing.rigIds = []
      existing.fluidType = undefined
      existing.hotExpiresAt = undefined
      existing.hotMinutes = undefined
      existing.startedAt = timeS
      a.hotMinutes = undefined
      if (a.igom) {
        a.igom.hotExpiresAt = undefined
        a.igom.hotExpired = true
      }
      if (!state.queue.includes(a.id)) state.queue.push(a.id)
      continue
    }
    if (existing) continue
    if (a.state === 'TAXI_OUT' || a.state === 'READY_TO_TAXI' || a.state === 'HOLD_SHORT' || a.state === 'LINE_UP') {
      state.slots[a.id] = {
        flightId: a.id,
        padNodeId: padPos ? padNodeId : 'REMOTE_STAND',
        stage: 'QUEUED',
        progress: 0,
        rigIds: [],
        startedAt: timeS,
        oatC: weather.temperature,
      }
      state.queue.push(a.id)
    }
  }

  // Pick the first queued aircraft ready at the pad so an aircraft still taxiing never blocks the whole queue.
  for (let i = state.queue.length - 1; i >= 0; i--) {
    const id = state.queue[i]
    const ac = aircraft.find(a => a.id === id)
    if (!state.slots[id] || !ac || ac.z > 0.5 || ac.state === 'HANDED_OFF') state.queue.splice(i, 1)
  }
  const activeIdx = state.queue.findIndex(id => {
    const slot = state.slots[id]
    return slot?.stage === 'TYPE_I' || slot?.stage === 'TYPE_IV'
  })
  const headIdx =
    activeIdx >= 0
      ? activeIdx
      : state.queue.findIndex(id => {
          const ac = aircraft.find(a => a.id === id)
          return !padPos || !ac || Math.hypot(ac.x - padPos.x, ac.y - padPos.y) <= DEICE_PAD_RADIUS_M
        })
  const headId = headIdx >= 0 ? state.queue[headIdx] : undefined
  let spraying = false
  if (headId) {
    const slot = state.slots[headId]
    const ac = aircraft.find(a => a.id === headId)
    const atPad = !padPos || !ac || Math.hypot(ac.x - padPos.x, ac.y - padPos.y) <= DEICE_PAD_RADIUS_M
    if (!slot || !ac || ac.z > 0.5 || ac.state === 'HANDED_OFF') {
      state.queue.splice(headIdx, 1)
    } else if (slot.stage === 'QUEUED') {
      if (atPad && state.glycolRunoffPct < 100) {
        slot.stage = 'TYPE_I'
        slot.fluidType = 'TYPE_I'
        slot.oatC = weather.temperature
        slot.startedAt = timeS
        slot.progress = 0
        slot.rigIds = rigIds
        for (const rig of deployedRigs.slice(0, 2)) {
          rig.deiceFluidType = 'TYPE_I'
        }
        spraying = true
      }
    } else if (slot.stage === 'TYPE_I') {
      spraying = true
      slot.fluidType = 'TYPE_I'
      slot.oatC = weather.temperature
      slot.rigIds = rigIds
      slot.progress = Math.min(1, slot.progress + dtS / TYPE_I_DURATION_S)
      state.glycolRunoffPct = Math.min(100, state.glycolRunoffPct + dtS * 0.04)
      for (const rig of deployedRigs.slice(0, 2)) {
        rig.deiceFluidType = 'TYPE_I'
      }
      if (slot.progress >= 1) {
        slot.stage = 'TYPE_IV'
        slot.fluidType = 'TYPE_IV'
        slot.progress = 0
        for (const rig of deployedRigs.slice(0, 2)) {
          rig.deiceFluidType = 'TYPE_IV'
        }
      }
    } else if (slot.stage === 'TYPE_IV') {
      spraying = true
      slot.fluidType = 'TYPE_IV'
      slot.oatC = weather.temperature
      slot.rigIds = rigIds
      slot.progress = Math.min(1, slot.progress + dtS / TYPE_IV_DURATION_S)
      state.glycolRunoffPct = Math.min(100, state.glycolRunoffPct + dtS * 0.03)
      for (const rig of deployedRigs.slice(0, 2)) {
        rig.deiceFluidType = 'TYPE_IV'
      }
      if (slot.progress >= 1) {
        slot.stage = 'DONE'
        slot.fluidType = 'TYPE_IV'
        slot.hotMinutes = hotMinutes
        slot.hotExpiresAt = timeS + hotMinutes * 60
        ac.hotMinutes = hotMinutes
        if (ac.igom) {
          ac.igom.hotExpiresAt = slot.hotExpiresAt
          ac.igom.hotExpired = false
        }
        for (const rig of deiceRigs.slice(0, 2)) {
          rig.deiceFluidType = undefined
        }
        state.queue.splice(headIdx, 1)
      }
    }
  }
  if (!spraying) {
    state.glycolRunoffPct = Math.max(0, state.glycolRunoffPct - dtS * GLYCOL_DRAIN_PER_S)
    for (const rig of deiceRigs) rig.deiceFluidType = undefined
  }

  // Flag HOT expiry & live remaining minutes for departures waiting past holdover window.
  for (const a of aircraft) {
    const slot = state.slots[a.id]
    if (slot?.hotExpiresAt) {
      const remMin = Math.max(0, Math.ceil((slot.hotExpiresAt - timeS) / 60))
      a.hotMinutes = remMin
      if (timeS > slot.hotExpiresAt && a.z === 0 && a.igom) {
        a.igom.hotExpired = true
      }
    }
  }
}

export function deiceTakeoffBlockReason(
  state: DeiceState | undefined,
  a: Aircraft,
  timeS: number,
  hasDeicePad = true,
): string | null {
  if (!state?.active || isHeliType(a.type) || a.kind !== 'departure') return null
  const slot = state.slots[a.id]
  const remote = !hasDeicePad || slot?.padNodeId === 'REMOTE_STAND'
  const locLabel = remote ? 'remote-stand de-icing' : 'DEICE_PAD'
  if (!slot) {
    return remote
      ? 'De-icing required before takeoff — complete remote-stand de-icing first.'
      : `De-icing required before takeoff — taxi to ${locLabel}.`
  }
  if (slot.stage !== 'DONE') return `De-icing in progress (${slot.stage}) — hold short until TYPE IV complete.`
  if (slot.hotExpiresAt && timeS > slot.hotExpiresAt) {
    return remote
      ? 'HOT expired — return to stand for remote de-icing re-spray before takeoff.'
      : `HOT expired — return to ${locLabel} for re-spray before takeoff.`
  }
  return null
}
