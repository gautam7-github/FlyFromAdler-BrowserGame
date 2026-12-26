import { FT, G, NM, clamp, perf } from '../flight/physics'
import { isHeliType } from '../airports/alder/fleet'
import type { Aircraft, TcasAdvisoryKind, TcasSensitivityLevel, TcasState } from '../types'

/**
 * Pure deterministic TCAS II v7.1 / ACAS II engine (ICAO Annex 10 Vol IV).
 * - Vertical Resolution Advisories (RA) only; Mode S pairwise coordination prevents dual-climb/dual-descend.
 * - Rotorcraft (H135/AW139/S92) run TA-only to prevent spurious jet-profile RAs in low VFR corridors.
 * - Zero DOM, zero Math.random(), zero Date.now() — deterministic tie-breaking by aircraft ID.
 */

export const TCAS_RA_INHIBIT_AGL_FT = 1000
export const TCAS_DESCEND_INHIBIT_AGL_FT = 1450
export const TCAS_INITIAL_DELAY_S = 5.0
export const TCAS_REVERSAL_DELAY_S = 2.5
export const TCAS_INITIAL_ACCEL_G = 0.25
export const TCAS_STRENGTH_ACCEL_G = 0.35
export const TCAS_STD_VS_FPM = 1500
export const TCAS_INC_VS_FPM = 2500
export const TCAS_MAX_DESCENT_FPM = 3000

export interface TcasSlThresholds {
  sl: TcasSensitivityLevel
  taTauS: number
  raTauS: number
  dmodNm: number
  zthrFt: number
  alimFt: number
}

const SL_TABLE: Record<TcasSensitivityLevel, TcasSlThresholds> = {
  1: { sl: 1, taTauS: 0, raTauS: 0, dmodNm: 0, zthrFt: 0, alimFt: 0 },
  2: { sl: 2, taTauS: 20, raTauS: 0, dmodNm: 0.1, zthrFt: 850, alimFt: 0 },
  3: { sl: 3, taTauS: 25, raTauS: 15, dmodNm: 0.2, zthrFt: 600, alimFt: 300 },
  4: { sl: 4, taTauS: 30, raTauS: 20, dmodNm: 0.35, zthrFt: 600, alimFt: 300 },
  5: { sl: 5, taTauS: 40, raTauS: 25, dmodNm: 0.55, zthrFt: 600, alimFt: 350 },
  6: { sl: 6, taTauS: 45, raTauS: 30, dmodNm: 0.8, zthrFt: 600, alimFt: 400 },
  7: { sl: 7, taTauS: 48, raTauS: 35, dmodNm: 1.1, zthrFt: 700, alimFt: 600 },
}

export interface TcasCallout {
  aircraftId: string
  callsign: string
  text: string
  level: 'warning' | 'alert' | 'info'
}

export interface TcasPairMetric {
  rangeNm: number
  altDiffFt: number
  closingMps: number
  vertClosingMps: number
  rangeTauS: number
  vertTauS: number
  taHit: boolean
  raHit: boolean
}

export function createInitialTcasState(): TcasState {
  return {
    sl: 1,
    phase: 'INHIBIT',
    advisory: 'NONE',
    targetVsFpm: 0,
    currentVsFpm: 0,
    reactAt: 0,
    lastSenseChangeAt: 0,
    inhibited: true,
  }
}

export function tcasSensitivityLevel(aglFt: number, elevFt = 0, mode: 'STBY' | 'TA_RA' = 'TA_RA'): TcasSensitivityLevel {
  if (mode === 'STBY' || aglFt <= 2) return 1
  const mslFt = aglFt + elevFt
  if (aglFt < TCAS_RA_INHIBIT_AGL_FT) return 2
  if (aglFt < 2350) return 3
  if (mslFt < 5000) return 4
  if (mslFt < 10000) return 5
  if (mslFt < 20000) return 6
  return 7
}

export function getTcasThresholds(sl: TcasSensitivityLevel, mslFt = 0): TcasSlThresholds {
  const base = SL_TABLE[sl]
  if (sl === 7 && mslFt > 42000) return { ...base, zthrFt: 800, alimFt: 700 }
  return base
}

/** Estimate vertical speed (m/s) from groundspeed and pitch angle. */
export function estimateVerticalSpeedMps(a: Pick<Aircraft, 'gs' | 'pitch' | 'tas'>): number {
  const spd = Math.max(0, a.gs || a.tas || 0)
  return spd * Math.sin(a.pitch || 0)
}

function isAirborneTcasActive(a: Aircraft): boolean {
  if (a.state === 'HANDED_OFF' || a.z <= 2 * FT) return false
  if (a.flightDeck && a.flightDeck.tcasMode === 'STBY') return false
  return ['APPROACH', 'FINAL', 'FLARE', 'GO_AROUND', 'CLIMB_OUT'].includes(a.state)
}

export function evaluateTcasPair(
  a: Aircraft,
  b: Aircraft,
  thr: TcasSlThresholds,
): TcasPairMetric {
  const dx = b.x - a.x
  const dy = b.y - a.y
  const dz = b.z - a.z
  const horizM = Math.hypot(dx, dy)
  const slantM = Math.hypot(horizM, dz)
  const rangeNm = slantM / NM
  const altDiffFt = Math.abs(dz) / FT

  const vax = Math.sin(Number.isFinite(a.track) ? a.track : a.heading) * a.gs
  const vay = Math.cos(Number.isFinite(a.track) ? a.track : a.heading) * a.gs
  const vaz = estimateVerticalSpeedMps(a)
  const vbx = Math.sin(Number.isFinite(b.track) ? b.track : b.heading) * b.gs
  const vby = Math.cos(Number.isFinite(b.track) ? b.track : b.heading) * b.gs
  const vbz = estimateVerticalSpeedMps(b)

  // Positive closingMps means distance is shrinking.
  const closingMps = slantM > 1e-3 ? -((dx * (vbx - vax) + dy * (vby - vay) + dz * (vbz - vaz)) / slantM) : 0
  const vertClosingMps = Math.abs(dz) > 1e-3 ? -(Math.sign(dz) * (vbz - vaz)) : 0

  const rangeTauS = closingMps > 1e-3 ? slantM / closingMps : Infinity
  const vertTauS = vertClosingMps > 1e-3 ? Math.abs(dz) / vertClosingMps : Infinity

  const dmodM = thr.dmodNm * NM
  const taDmodM = Math.max(dmodM * 1.45, 0.3 * NM)
  const taZthrFt = Math.max(thr.zthrFt + 250, 850)

  const horizTa = (closingMps > 1e-3 && rangeTauS <= thr.taTauS) || slantM <= taDmodM
  const vertTa = (vertClosingMps > 1e-3 && vertTauS <= thr.taTauS) || altDiffFt <= taZthrFt
  const taHit = thr.sl >= 2 && horizTa && vertTa

  const horizRa = thr.raTauS > 0 && ((closingMps > 1e-3 && rangeTauS <= thr.raTauS) || slantM <= dmodM)
  const vertRa = thr.raTauS > 0 && ((vertClosingMps > 1e-3 && vertTauS <= thr.raTauS) || altDiffFt <= thr.zthrFt)
  const raHit = thr.sl >= 3 && horizRa && vertRa

  return { rangeNm, altDiffFt, closingMps, vertClosingMps, rangeTauS, vertTauS, taHit, raHit }
}

function advisoryPhrase(adv: TcasAdvisoryKind): string {
  switch (adv) {
    case 'CLIMB':
      return 'TCAS RA, climbing.'
    case 'INCREASE_CLIMB':
      return 'TCAS climb, increase climb.'
    case 'DESCEND':
      return 'TCAS RA, descending.'
    case 'INCREASE_DESCEND':
      return 'TCAS descend, increase descent.'
    case 'LEVEL_OFF':
      return 'Level off, level off — TCAS RA.'
    case 'CLEAR_OF_CONFLICT':
      return 'Clear of conflict, resuming assigned profile.'
    case 'TA':
      return 'Traffic, traffic — monitoring TCAS.'
    default:
      return ''
  }
}

export function isClimbSense(adv: TcasAdvisoryKind): boolean {
  return adv === 'CLIMB' || adv === 'INCREASE_CLIMB'
}

export function isDescendSense(adv: TcasAdvisoryKind): boolean {
  return adv === 'DESCEND' || adv === 'INCREASE_DESCEND'
}

/** Deterministic target vertical speed (fpm) for a given TCAS advisory, clamped to airframe capability. */
export function tcasTargetVsFpm(a: Pick<Aircraft, 'type'>, adv: TcasAdvisoryKind): number {
  const maxClimbFpm = Math.round(((perf[a.type]?.climb ?? (1800 * FT) / 60) * 60) / FT)
  const maxDescFpm = a.type.toUpperCase() === 'C172' ? 1000 : TCAS_MAX_DESCENT_FPM
  switch (adv) {
    case 'CLIMB':
      return Math.min(TCAS_STD_VS_FPM, maxClimbFpm)
    case 'INCREASE_CLIMB':
      return Math.min(TCAS_INC_VS_FPM, maxClimbFpm)
    case 'DESCEND':
      return -Math.min(TCAS_STD_VS_FPM, maxDescFpm)
    case 'INCREASE_DESCEND':
      return -Math.min(TCAS_INC_VS_FPM, maxDescFpm)
    case 'LEVEL_OFF':
    default:
      return 0
  }
}

function selectCoordinatedSense(
  a: Aircraft,
  b: Aircraft,
  aglAFt: number,
  aglBFt: number,
  metric: TcasPairMetric,
  alimFt: number,
  allowIncrease = false,
): [TcasAdvisoryKind, TcasAdvisoryKind] {
  const aCanRa = !isHeliType(a.type) && aglAFt >= TCAS_RA_INHIBIT_AGL_FT
  const bCanRa = !isHeliType(b.type) && aglBFt >= TCAS_RA_INHIBIT_AGL_FT
  const aNoDesc = aglAFt < TCAS_DESCEND_INHIBIT_AGL_FT
  const bNoDesc = aglBFt < TCAS_DESCEND_INHIBIT_AGL_FT
  const urgent = allowIncrease && (metric.altDiffFt < alimFt || (Number.isFinite(metric.rangeTauS) && metric.rangeTauS < 10))
  const climbAdv: TcasAdvisoryKind = urgent ? 'INCREASE_CLIMB' : 'CLIMB'
  const descAdv: TcasAdvisoryKind = urgent ? 'INCREASE_DESCEND' : 'DESCEND'
  const dz = a.z - b.z

  // Non-cooperating / TA-only intruder (e.g. rotorcraft): equipped plane climbs when above, never descends into lower heli.
  if (aCanRa && !bCanRa) {
    if (dz >= -15 * FT) return [climbAdv, 'TA']
    return [aNoDesc ? 'LEVEL_OFF' : descAdv, 'TA']
  }
  if (!aCanRa && bCanRa) {
    if (dz <= 15 * FT) return ['TA', climbAdv]
    return ['TA', bNoDesc ? 'LEVEL_OFF' : descAdv]
  }
  if (!aCanRa && !bCanRa) return ['TA', 'TA']

  // Pick complementary sense: higher aircraft climbs unless forced by low-altitude descend inhibit.
  let aUp: boolean
  if (Math.abs(dz) > 15 * FT) {
    aUp = dz > 0
  } else {
    const vas = estimateVerticalSpeedMps(a) - estimateVerticalSpeedMps(b)
    if (Math.abs(vas) > 0.25) aUp = vas > 0
    else aUp = a.id < b.id
  }

  // Prevent crossing RAs when one ship is below 1,450 ft AGL descend inhibit: lower holds LEVEL_OFF, upper climbs.
  if (aNoDesc && bNoDesc) return ['LEVEL_OFF', 'LEVEL_OFF']
  if (aNoDesc && !aUp) return ['LEVEL_OFF', climbAdv]
  if (bNoDesc && aUp) return [climbAdv, 'LEVEL_OFF']

  return aUp ? [climbAdv, descAdv] : [descAdv, climbAdv]
}

/**
 * 4 Hz TCAS II v7.1 sensing + pairwise Mode S coordination across all airborne aircraft.
 * Updates `a.tcas` deterministically and returns callouts to emit over VHF.
 */
export function updateTcasAdvisories(aircraft: readonly Aircraft[], timeS: number, elevFt = 0): TcasCallout[] {
  const callouts: TcasCallout[] = []
  const active: Aircraft[] = []

  for (const a of aircraft) {
    const tcas = a.tcas ?? createInitialTcasState()
    a.tcas = tcas
    if (!isAirborneTcasActive(a)) {
      tcas.sl = 1
      tcas.phase = 'INHIBIT'
      tcas.advisory = 'NONE'
      tcas.targetVsFpm = 0
      tcas.currentVsFpm = 0
      tcas.intruderId = undefined
      tcas.intruderCallsign = undefined
      tcas.tauS = undefined
      tcas.vertTauS = undefined
      tcas.inhibited = true
      tcas.reversal = false
      tcas.announced = false
      continue
    }
    const aglFt = Math.max(0, a.z / FT)
    const sl = tcasSensitivityLevel(aglFt, elevFt, a.flightDeck?.tcasMode ?? 'TA_RA')
    tcas.sl = sl
    tcas.inhibited = sl <= 2 || isHeliType(a.type)
    active.push(a)
  }

  // Track best threat per aircraft (smallest finite rangeTauS, then smallest slant range).
  interface Candidate {
    intruder: Aircraft
    metric: TcasPairMetric
    advisory: TcasAdvisoryKind
    priority: number
    rankTau: number
  }
  const best = new Map<string, Candidate>()
  const consider = (owner: Aircraft, intruder: Aircraft, metric: TcasPairMetric, advisory: TcasAdvisoryKind) => {
    const priority = advisory === 'NONE' ? 0 : advisory === 'TA' ? 1 : 2
    if (priority === 0) return
    const rankTau = Number.isFinite(metric.rangeTauS) ? metric.rangeTauS : metric.rangeNm * 10
    const prev = best.get(owner.id)
    if (
      !prev ||
      priority > prev.priority ||
      (priority === prev.priority &&
        (rankTau < prev.rankTau - 1e-6 || (Math.abs(rankTau - prev.rankTau) <= 1e-6 && intruder.id < prev.intruder.id)))
    ) {
      best.set(owner.id, { intruder, metric, advisory, priority, rankTau })
    }
  }

  // Sort deterministically so pairwise Mode S evaluation is order-independent.
  active.sort((x, y) => (x.id < y.id ? -1 : x.id > y.id ? 1 : 0))

  for (let i = 0; i < active.length; i++) {
    const a = active[i]
    const aglAFt = Math.max(0, a.z / FT)
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j]
      const aglBFt = Math.max(0, b.z / FT)
      // Use stricter (higher) sensitivity level of the pair, matching Mode S interrogation envelope.
      const sl = Math.max(a.tcas!.sl, b.tcas!.sl) as TcasSensitivityLevel
      const thr = getTcasThresholds(sl, Math.max(aglAFt, aglBFt) + elevFt)
      const metric = evaluateTcasPair(a, b, thr)
      if (!metric.taHit && !metric.raHit) continue
      if (metric.raHit) {
        const allowInc = a.tcas?.phase === 'RA_ACTIVE' || b.tcas?.phase === 'RA_ACTIVE'
        const [aAdv, bAdv] = selectCoordinatedSense(a, b, aglAFt, aglBFt, metric, thr.alimFt, allowInc)
        consider(a, b, metric, aAdv)
        consider(b, a, metric, bAdv)
      } else {
        consider(a, b, metric, 'TA')
        consider(b, a, metric, 'TA')
      }
    }
  }

  // Multi-intruder (3+ ship) complementarity pass: ensure no RA pair shares dual-climb or dual-descend.
  for (let i = 0; i < active.length; i++) {
    const a = active[i]
    const ca = best.get(a.id)
    if (!ca || ca.priority < 2) continue
    for (let j = i + 1; j < active.length; j++) {
      const b = active[j]
      const cb = best.get(b.id)
      if (!cb || cb.priority < 2) continue
      if (ca.intruder.id !== b.id && cb.intruder.id !== a.id) continue
      if (isClimbSense(ca.advisory) && isClimbSense(cb.advisory)) {
        if (a.z >= b.z) cb.advisory = 'LEVEL_OFF'
        else ca.advisory = 'LEVEL_OFF'
      } else if (isDescendSense(ca.advisory) && isDescendSense(cb.advisory)) {
        if (a.z >= b.z) ca.advisory = 'LEVEL_OFF'
        else cb.advisory = 'LEVEL_OFF'
      }
    }
  }

  for (const a of active) {
    const tcas = a.tcas!
    const cand = best.get(a.id)
    const aglFt = Math.max(0, a.z / FT)

    if (!cand) {
      if (tcas.phase === 'RA_ACTIVE' || tcas.phase === 'RA_PENDING') {
        tcas.phase = 'CLEAR_OF_CONFLICT'
        tcas.advisory = 'CLEAR_OF_CONFLICT'
        tcas.targetVsFpm = 0
        tcas.pendingAdvisory = undefined
        tcas.pendingTargetVsFpm = undefined
        tcas.intruderId = undefined
        tcas.intruderCallsign = undefined
        tcas.tauS = undefined
        tcas.vertTauS = undefined
        callouts.push({ aircraftId: a.id, callsign: a.callsign, text: advisoryPhrase('CLEAR_OF_CONFLICT'), level: 'info' })
      } else if (tcas.phase === 'TA') {
        tcas.phase = 'CLEAR'
        tcas.advisory = 'NONE'
        tcas.intruderId = undefined
        tcas.intruderCallsign = undefined
        tcas.tauS = undefined
        tcas.vertTauS = undefined
        tcas.announced = false
      } else if (tcas.phase === 'INHIBIT') {
        tcas.phase = 'CLEAR'
        tcas.advisory = 'NONE'
      }
      continue
    }

    tcas.intruderId = cand.intruder.id
    tcas.intruderCallsign = cand.intruder.callsign
    tcas.tauS = Number.isFinite(cand.metric.rangeTauS) ? cand.metric.rangeTauS : undefined
    tcas.vertTauS = Number.isFinite(cand.metric.vertTauS) ? cand.metric.vertTauS : undefined

    // Drop any RA immediately to TA if aircraft descends below 1,000 ft AGL or is TA-only rotorcraft,
    // while preserving CLEAR_OF_CONFLICT until arrival glideslope recovery completes.
    if (cand.advisory === 'TA' || aglFt < TCAS_RA_INHIBIT_AGL_FT || isHeliType(a.type)) {
      if (tcas.phase === 'CLEAR_OF_CONFLICT' && aglFt < TCAS_RA_INHIBIT_AGL_FT) continue
      if (tcas.phase !== 'TA') {
        tcas.phase = 'TA'
        tcas.advisory = 'TA'
        tcas.targetVsFpm = 0
        callouts.push({ aircraftId: a.id, callsign: a.callsign, text: advisoryPhrase('TA'), level: 'warning' })
      }
      continue
    }

    // RA transition (initial 5.0 s delay; strengthen / reversal 2.5 s delay with anti-oscillation dwell).
    const wasRa = tcas.phase === 'RA_ACTIVE' || tcas.phase === 'RA_PENDING'
    const currentEffective = tcas.pendingAdvisory ?? tcas.advisory
    const isReversal =
      wasRa && ((isClimbSense(tcas.advisory) && isDescendSense(cand.advisory)) || (isDescendSense(tcas.advisory) && isClimbSense(cand.advisory)))
    const isNewAdvisory = !wasRa || currentEffective !== cand.advisory
    const belowFloorEscape = aglFt < TCAS_DESCEND_INHIBIT_AGL_FT && isDescendSense(tcas.advisory)

    if (isNewAdvisory) {
      if (wasRa && !belowFloorEscape && timeS - tcas.lastSenseChangeAt < TCAS_REVERSAL_DELAY_S) continue
      const delayS = wasRa ? TCAS_REVERSAL_DELAY_S : TCAS_INITIAL_DELAY_S
      tcas.reversal = isReversal
      tcas.lastSenseChangeAt = timeS
      tcas.reactAt = timeS + delayS
      if (wasRa && tcas.phase === 'RA_ACTIVE') {
        // Hold current advisory VS across the 2.5 s pilot response delay before applying reversal/strengthen.
        tcas.pendingAdvisory = cand.advisory
        tcas.pendingTargetVsFpm = tcasTargetVsFpm(a, cand.advisory)
      } else {
        tcas.advisory = cand.advisory
        tcas.targetVsFpm = tcasTargetVsFpm(a, cand.advisory)
        tcas.pendingAdvisory = undefined
        tcas.pendingTargetVsFpm = undefined
        tcas.phase = 'RA_PENDING'
      }
      callouts.push({ aircraftId: a.id, callsign: a.callsign, text: advisoryPhrase(cand.advisory), level: 'alert' })
    }
  }

  return callouts
}

/** Advance TCAS RA reaction delay & vertical speed integration at 60 Hz. Returns true when RA owns vertical rate. */
export function stepTcasVertical(a: Aircraft, dt: number, timeS: number): { active: boolean; nextZ?: number; nextPitch?: number } {
  const tcas = a.tcas
  if (!tcas || a.z <= 2 * FT || isHeliType(a.type)) return { active: false }
  if (a.z / FT < TCAS_RA_INHIBIT_AGL_FT) {
    if (tcas.phase === 'RA_ACTIVE' || tcas.phase === 'RA_PENDING') {
      tcas.phase = 'CLEAR_OF_CONFLICT'
      tcas.advisory = 'TA'
      tcas.pendingAdvisory = undefined
      tcas.pendingTargetVsFpm = undefined
      tcas.targetVsFpm = 0
    }
    return { active: false }
  }
  if (tcas.phase === 'RA_PENDING' && timeS >= tcas.reactAt) {
    tcas.phase = 'RA_ACTIVE'
    // Seed current VS from actual flight path so transition is continuous (no instant jump to 0).
    tcas.currentVsFpm = (estimateVerticalSpeedMps(a) * 60) / FT
  }
  if (tcas.phase !== 'RA_ACTIVE') return { active: false }

  // Apply queued reversal / strengthening only once the 2.5 s pilot response delay elapses.
  if (tcas.pendingAdvisory !== undefined && timeS >= tcas.reactAt) {
    tcas.advisory = tcas.pendingAdvisory
    tcas.targetVsFpm = tcas.pendingTargetVsFpm ?? 0
    tcas.pendingAdvisory = undefined
    tcas.pendingTargetVsFpm = undefined
  }

  // Respect reversal/increase delay before boosting acceleration to 0.35g.
  const accelG =
    tcas.advisory === 'INCREASE_CLIMB' || tcas.advisory === 'INCREASE_DESCEND' || tcas.reversal
      ? TCAS_STRENGTH_ACCEL_G
      : TCAS_INITIAL_ACCEL_G
  const accelFpmPerS = ((accelG * G) / FT) * 60
  const maxStep = accelFpmPerS * dt
  const diff = tcas.targetVsFpm - tcas.currentVsFpm
  tcas.currentVsFpm += clamp(diff, -maxStep, maxStep)

  const vsMps = (tcas.currentVsFpm * FT) / 60
  const nextZ = Math.max(0.5, a.z + vsMps * dt)
  const nextPitch = Math.atan2(vsMps, Math.max(20, a.tas || a.gs || 60))
  return { active: true, nextZ, nextPitch }
}

/** True when TCAS RA currently owns vertical flight-path control (prevents conflicting GA triggers). */
export function hasActiveTcasRa(a: Pick<Aircraft, 'tcas'>): boolean {
  return a.tcas?.phase === 'RA_ACTIVE'
}

/** Mark recovery complete after aircraft recaptures ATC altitude or glideslope. */
export function completeTcasRecovery(a: Aircraft): void {
  if (a.tcas?.phase === 'CLEAR_OF_CONFLICT') {
    a.tcas.phase = 'CLEAR'
    a.tcas.advisory = 'NONE'
    a.tcas.targetVsFpm = 0
    a.tcas.currentVsFpm = 0
  }
}

export function formatTcasBadge(tcas?: TcasState): string {
  if (!tcas || tcas.phase === 'INHIBIT' || tcas.phase === 'CLEAR') return ''
  switch (tcas.advisory) {
    case 'TA':
      return 'TA'
    case 'CLIMB':
      return 'RA ↑'
    case 'INCREASE_CLIMB':
      return 'RA ↑↑'
    case 'DESCEND':
      return 'RA ↓'
    case 'INCREASE_DESCEND':
      return 'RA ↓↓'
    case 'LEVEL_OFF':
      return 'RA LVL'
    case 'CLEAR_OF_CONFLICT':
      return 'COC'
    default:
      return ''
  }
}
