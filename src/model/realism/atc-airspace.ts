import { deterministicOctalSquawk } from './deterministic'

export type SectorId = 'CD' | 'AMU' | 'GND_N' | 'GND_S' | 'TWR_E' | 'TWR_W'
export type RecatCategory = 'A' | 'B' | 'C' | 'D' | 'E' | 'F'
export type LightGunSignal =
  | 'STEADY_GREEN'
  | 'FLASHING_GREEN'
  | 'STEADY_RED'
  | 'FLASHING_RED'
  | 'FLASHING_WHITE'
  | 'ALTERNATING_RED_GREEN'

export interface AcdmMilestone {
  callsign: string
  tobt: number
  tsat: number
  ttot: number
  variableTaxiTimeSec: number
  startupLeadSec: number
}

export interface ClearanceDeliveryRecord {
  callsign: string
  route: string
  initialAltitudeFt: number
  squawk: string
  viaDatalink: boolean
  dclAcked: boolean
}

export interface FlowRestriction {
  fix: string
  mdiSec: number
  mitNm: number
}

export interface FlightStrip {
  callsign: string
  sector: SectorId
  cocked: boolean
  cockReason?: string
  annotations: string[]
}

const RECAT_MATRIX: Record<RecatCategory, Record<RecatCategory, number>> = {
  A: { A: 3, B: 4, C: 5, D: 5, E: 6, F: 8 },
  B: { A: 2.5, B: 3, C: 4, D: 4, E: 5, F: 7 },
  C: { A: 2.5, B: 2.5, C: 2.5, D: 3, E: 3.5, F: 5 },
  D: { A: 2.5, B: 2.5, C: 2.5, D: 2.5, E: 2.5, F: 4 },
  E: { A: 2.5, B: 2.5, C: 2.5, D: 2.5, E: 2.5, F: 4 },
  F: { A: 2.5, B: 2.5, C: 2.5, D: 2.5, E: 2.5, F: 2.5 }
}

/** #7 RECAT 6-category wake turbulence separation matrix (NM). */
export function recatWakeSeparationNm(leader: RecatCategory, follower: RecatCategory): number {
  return RECAT_MATRIX[leader][follower]
}

/** #10 Similar callsign confusion detector. */
export function detectSimilarCallsigns(callsigns: string[]): { pair: [string, string]; reason: string }[] {
  const warnings: { pair: [string, string]; reason: string }[] = []
  for (let i = 0; i < callsigns.length; i++) {
    for (let j = i + 1; j < callsigns.length; j++) {
      const a = callsigns[i]!
      const b = callsigns[j]!
      const prefixA = a.slice(0, 3)
      const prefixB = b.slice(0, 3)
      const numA = a.slice(3)
      const numB = b.slice(3)
      if (prefixA !== prefixB) continue
      const isPrefixOverlap = numA.startsWith(numB) || numB.startsWith(numA)
      let diff = Math.abs(numA.length - numB.length)
      for (let k = 0; k < Math.min(numA.length, numB.length); k++) {
        if (numA[k] !== numB[k]) diff++
      }
      if (isPrefixOverlap || diff <= 1) {
        warnings.push({ pair: [a, b], reason: 'SIMILAR_CALLSIGN_SAME_AIRLINE' })
      }
    }
  }
  return warnings
}

/** #17 NORDO Aldis lamp light gun signal interpreter. */
export function interpretLightGunSignal(position: 'AIRBORNE' | 'GROUND', signal: LightGunSignal): string {
  if (signal === 'ALTERNATING_RED_GREEN') return 'EXERCISE_EXTREME_CAUTION'
  if (position === 'AIRBORNE') {
    switch (signal) {
      case 'STEADY_GREEN': return 'CLEARED_TO_LAND'
      case 'FLASHING_GREEN': return 'RETURN_FOR_LANDING'
      case 'STEADY_RED': return 'GIVE_WAY_AND_CONTINUE_CIRCLING'
      case 'FLASHING_RED': return 'AIRPORT_UNSAFE_DO_NOT_LAND'
      case 'FLASHING_WHITE': return 'NOT_APPLICABLE'
    }
  }
  switch (signal) {
    case 'STEADY_GREEN': return 'CLEARED_FOR_TAKEOFF'
    case 'FLASHING_GREEN': return 'CLEARED_TO_TAXI'
    case 'STEADY_RED': return 'STOP'
    case 'FLASHING_RED': return 'TAXI_CLEAR_OF_RUNWAY'
    case 'FLASHING_WHITE': return 'RETURN_TO_STARTING_POINT'
  }
}

/** #19 NADP 1/2 climb thrust-cutback and acceleration altitude profiles. */
export function computeNadpClimbProfile(procedure: 'NADP1' | 'NADP2') {
  if (procedure === 'NADP1') {
    return { procedure, thrustReductionFt: 800, accelerationFt: 3000, focus: 'CLOSE_IN_NOISE' }
  }
  return { procedure, thrustReductionFt: 800, accelerationFt: 800, focus: 'DISTANT_NOISE' }
}

export function createAtcAirspaceEngine(seed: string) {
  const acdm = new Map<string, AcdmMilestone>()
  const clearances = new Map<string, ClearanceDeliveryRecord>()
  const sectorBusyUntil = new Map<SectorId, number>()
  const apronState = new Map<string, { spot: string; controller: SectorId }>()
  const ctots = new Map<string, number>()
  const flowRules = new Map<string, FlowRestriction>()
  const lastFixDeparture = new Map<string, { timeSec: number; gsKt: number }>()
  const readbackErrors = new Map<string, string[]>()
  const stopBars = new Map<string, boolean>()
  const strips = new Map<string, FlightStrip>()

  return {
    /** #1 A-CDM milestones (TOBT / TSAT / TTOT). */
    setAcdmMilestone(
      callsign: string,
      input: { tobt: number; variableTaxiTimeSec: number; startupLeadSec: number }
    ): AcdmMilestone {
      const tsat = input.tobt
      const ttot = tsat + input.variableTaxiTimeSec
      const rec: AcdmMilestone = { callsign, ...input, tsat, ttot }
      acdm.set(callsign, rec)
      return rec
    },

    updateTobt(callsign: string, newTobt: number): AcdmMilestone {
      const prev = acdm.get(callsign)
      const vtt = prev?.variableTaxiTimeSec ?? 360
      const lead = prev?.startupLeadSec ?? 120
      const tsat = Math.max(newTobt, prev ? prev.tsat : newTobt)
      const rec: AcdmMilestone = { callsign, tobt: newTobt, tsat, ttot: tsat + vtt, variableTaxiTimeSec: vtt, startupLeadSec: lead }
      acdm.set(callsign, rec)
      return rec
    },

    /** #2 Clearance Delivery (CD) & PDC/DCL workflow. */
    issueClearanceDelivery(
      callsign: string,
      input: { route: string; initialAltitudeFt: number; viaDatalink: boolean }
    ): ClearanceDeliveryRecord {
      const rec: ClearanceDeliveryRecord = {
        callsign,
        route: input.route,
        initialAltitudeFt: input.initialAltitudeFt,
        squawk: deterministicOctalSquawk(`${seed}:${callsign}:${input.route}`),
        viaDatalink: input.viaDatalink,
        dclAcked: !input.viaDatalink
      }
      clearances.set(callsign, rec)
      return rec
    },

    acknowledgePdc(callsign: string): boolean {
      const rec = clearances.get(callsign)
      if (!rec) return false
      rec.dclAcked = true
      return true
    },

    canRequestPushback(callsign: string): boolean {
      const rec = clearances.get(callsign)
      return Boolean(rec && rec.dclAcked)
    },

    /** #3 Split Ground/Local VHF & #11 Frequency blocking ("stepped on"). */
    transmitOnSector(sector: SectorId, callsign: string, durationSec: number, nowSec: number) {
      const busyUntil = sectorBusyUntil.get(sector) ?? -Infinity
      if (nowSec < busyUntil) {
        return { sector, callsign, blocked: true, reason: 'STEPPED_ON' as const, busyUntil }
      }
      const nextBusy = nowSec + durationSec
      sectorBusyUntil.set(sector, nextBusy)
      return { sector, callsign, blocked: false, reason: null, busyUntil: nextBusy }
    },

    /** #4 Ramp Control / AMU Spot handoff to Ground. */
    registerApronAircraft(callsign: string, _stand: string, designatedSpot: string) {
      apronState.set(callsign, { spot: designatedSpot, controller: 'AMU' })
    },

    getController(callsign: string): SectorId | undefined {
      return apronState.get(callsign)?.controller
    },

    transferToGround(callsign: string, currentLocation: string) {
      const entry = apronState.get(callsign)
      if (!entry) return { ok: false, reason: 'UNKNOWN_AIRCRAFT' }
      if (currentLocation !== entry.spot) return { ok: false, reason: 'NOT_AT_DESIGNATED_SPOT' }
      entry.controller = 'GND_N'
      return { ok: true, controller: entry.controller }
    },

    /** #5 CTOT / EDCT departure window (-5 / +10 min). */
    assignCtot(callsign: string, ctotSec: number) {
      ctots.set(callsign, ctotSec)
    },

    evaluateCtotRelease(callsign: string, nowSec: number) {
      const ctot = ctots.get(callsign)
      if (ctot === undefined) return { allowed: true, missedSlot: false, holdInPenaltyBox: false }
      const windowStart = ctot - 300
      const windowEnd = ctot + 600
      if (nowSec < windowStart) return { allowed: false, missedSlot: false, holdInPenaltyBox: true }
      if (nowSec > windowEnd) return { allowed: false, missedSlot: true, holdInPenaltyBox: true }
      return { allowed: true, missedSlot: false, holdInPenaltyBox: false }
    },

    /** #6 Dynamic MDI & MIT flow restrictions per fix. */
    setFlowRestriction(rule: FlowRestriction) {
      flowRules.set(rule.fix, rule)
    },

    recordDepartureOverFix(fix: string, timeSec: number, gsKt: number) {
      lastFixDeparture.set(fix, { timeSec, gsKt })
    },

    checkFlowClearance(fix: string, nowSec: number, gsKt: number) {
      const rule = flowRules.get(fix)
      const prev = lastFixDeparture.get(fix)
      if (!rule || !prev) return { ok: true, waitSec: 0 }
      const mitTimeSec = Math.ceil((rule.mitNm / Math.max(100, gsKt)) * 3600)
      const requiredGap = Math.max(rule.mdiSec, mitTimeSec)
      const elapsed = nowSec - prev.timeSec
      if (elapsed < requiredGap) return { ok: false, waitSec: requiredGap - elapsed }
      return { ok: true, waitSec: 0 }
    },

    /** #8 Conditional clearances strictly in VMC with visual sighting. */
    issueConditionalClearance(input: {
      callsign: string
      action: 'LINE_UP' | 'CROSS'
      leadCallsign: string
      vmc: boolean
      pilotHasTrafficInSight: boolean
    }) {
      if (!input.vmc) return { ok: false, reason: 'IMC_PROHIBITED', phraseology: '' }
      if (!input.pilotHasTrafficInSight) return { ok: false, reason: 'TRAFFIC_NOT_IN_SIGHT', phraseology: '' }
      const verb = input.action === 'LINE_UP' ? 'line up behind' : 'cross behind'
      return {
        ok: true,
        reason: null,
        phraseology: `${input.callsign}, Behind ${input.leadCallsign}, ${verb}, behind.`
      }
    },

    /** #9 Readback / hearback error detection & correction. */
    evaluateReadback(input: {
      callsign: string
      issued: Record<string, string | number>
      readback: Record<string, string | number>
    }) {
      const mismatches: string[] = []
      for (const key of Object.keys(input.issued)) {
        if (input.issued[key] !== input.readback[key]) mismatches.push(key)
      }
      if (mismatches.length > 0) readbackErrors.set(input.callsign, mismatches)
      return { hasError: mismatches.length > 0, mismatches }
    },

    correctReadback(callsign: string) {
      const hadError = readbackErrors.delete(callsign)
      return { corrected: hadError }
    },

    /** #12 VFR & helicopter corridor + SVFR transitions. */
    requestCorridorTransit(input: {
      callsign: string
      type: 'HELI' | 'VFR'
      corridor: string
      svfr: boolean
      visibilitySm: number
      activeDepartureRunway: string
    }) {
      const minVis = input.type === 'HELI' ? 0.5 : 1.0
      if (input.svfr && input.visibilitySm < minVis) {
        return { approved: false, holdsDeparturesOn: [] as string[], reason: 'BELOW_SVFR_MINIMA' }
      }
      return {
        approved: true,
        holdsDeparturesOn: [input.activeDepartureRunway],
        reason: null
      }
    },

    /** #13 Visual separation delegation. */
    delegateVisualSeparation(input: { follower: string; leader: string; vmc: boolean; trafficInSight: boolean }) {
      if (!input.vmc || !input.trafficInSight) {
        return { delegated: false, reducedSpacingNm: 3.0 }
      }
      return { delegated: true, reducedSpacingNm: 1.5 }
    },

    /** #14 LAHSO clearance validation. */
    issueLahso(input: {
      callsign: string
      runway: string
      holdShortRunway: string
      availableDistanceM: number
      requiredAldM: number
      surface: 'DRY' | 'DAMP' | 'WET' | 'CONTAMINATED'
      pilotAccepts: boolean
    }) {
      if (input.surface !== 'DRY') return { approved: false, reason: 'RUNWAY_NOT_DRY' }
      if (!input.pilotAccepts) return { approved: false, reason: 'PILOT_UNABLE' }
      if (input.availableDistanceM < input.requiredAldM) return { approved: false, reason: 'INSUFFICIENT_ALD' }
      return { approved: true, reason: null }
    },

    /** #15 Automated RWSL (RELs & THLs) driven by ASDE-X tracks. */
    evaluateRwsl(input: {
      runway: string
      highSpeedTrafficOnRunway: boolean
      aircraftInPositionForTakeoff: boolean
      crossingTrafficAhead: boolean
    }) {
      return {
        runway: input.runway,
        relIlluminated: input.highSpeedTrafficOnRunway,
        thlIlluminated: input.aircraftInPositionForTakeoff && input.crossingTrafficAhead
      }
    },

    /** #16 Switchable red stop-bars in LVP. */
    setStopBar(holdId: string, illuminated: boolean) {
      stopBars.set(holdId, illuminated)
    },

    canCrossStopBar(holdId: string, lvpActive: boolean) {
      const lit = stopBars.get(holdId) ?? false
      if (lvpActive && lit) return { allowed: false, reason: 'RED_STOP_BAR_ILLUMINATED' }
      return { allowed: true, reason: null }
    },

    /** #18 Flight strip cocking & inter-sector transfer. */
    createFlightStrip(callsign: string, sector: SectorId): FlightStrip {
      const strip: FlightStrip = { callsign, sector, cocked: false, annotations: [] }
      strips.set(callsign, strip)
      return strip
    },

    cockStrip(callsign: string, reason: string) {
      const strip = strips.get(callsign)
      if (strip) {
        strip.cocked = true
        strip.cockReason = reason
        strip.annotations.push(reason)
      }
    },

    transferStrip(callsign: string, nextSector: SectorId) {
      const strip = strips.get(callsign)
      if (strip) strip.sector = nextSector
    },

    getStrip(callsign: string): FlightStrip | undefined {
      return strips.get(callsign)
    },

    /** #19 Nighttime preferential runway curfew check. */
    checkPreferentialRunway(requestedRunway: string, localHour: number, nightPreferredRunway: string) {
      const curfewActive = localHour >= 23 || localHour < 6
      return {
        curfewActive,
        preferredRunway: curfewActive ? nightPreferredRunway : requestedRunway
      }
    },

    /** #20 Missed approach coordination back into TRACON arrival sequence. */
    coordinateMissedApproach(input: {
      callsign: string
      runwayHeadingDeg: number
      departureHeadingDeg: number
      activeDeparturesAhead: boolean
      existingTraconQueue: number
    }) {
      const conflict = input.activeDeparturesAhead && Math.abs(input.runwayHeadingDeg - input.departureHeadingDeg) < 30
      const assignedHeadingDeg = conflict ? (input.runwayHeadingDeg + 45) % 360 : input.runwayHeadingDeg
      return {
        callsign: input.callsign,
        assignedHeadingDeg,
        traconSequenceSlot: input.existingTraconQueue + 1,
        rejoinDistanceNm: 10 + input.existingTraconQueue * 2
      }
    }
  }
}
