/** #181 Centralized Airport Operations Center (AOC) disruption coordinator. */
export function createAocCoordinator() {
  const activePlans: { kind: string; affectedFlights: number; notifiedStakeholders: string[] }[] = []
  return {
    coordinateDisruption(input: { kind: string; affectedFlights: number; stakeholders: string[] }) {
      const plan = { active: true, kind: input.kind, affectedFlights: input.affectedFlights, notifiedStakeholders: [...input.stakeholders] }
      activePlans.push(plan)
      return plan
    },
    getActivePlans() {
      return [...activePlans]
    }
  }
}

/** #182 Level 3 15-minute slot coordination & 80/20 historic retention rule. */
export function createSlotCoordinator(input: { maxMovementsPer15Min: number }) {
  const buckets = new Map<string, number>()
  return {
    allocateSlot(_airline: string, windowKey: string) {
      const used = buckets.get(windowKey) ?? 0
      if (used >= input.maxMovementsPer15Min) return { granted: false, remaining: 0 }
      buckets.set(windowKey, used + 1)
      return { granted: true, remaining: input.maxMovementsPer15Min - (used + 1) }
    },
    evaluateHistoricRetention(stats: { operatedPct: number }) {
      return { retained: stats.operatedPct >= 80 }
    }
  }
}

/** #183 Hub-and-spoke arrival banking waves & departure pushes. */
export function computeBankingWaveDemand(input: { minuteOfHour: number; baseRatePerHour: number }) {
  const isArrivalBank = input.minuteOfHour < 30
  return {
    phase: isArrivalBank ? ('ARRIVAL_BANK' as const) : ('DEPARTURE_PUSH' as const),
    arrivalDemandMultiplier: isArrivalBank ? 1.45 : 0.7,
    departureDemandMultiplier: isArrivalBank ? 0.75 : 1.45,
    effectiveHourlyRate: Math.round(input.baseRatePerHour * (isArrivalBank ? 1.45 : 1.45))
  }
}

/** #184 Airline alliance & terminal zoning rules. */
export function checkAllianceTerminalZoning(input: {
  airlineAlliance: string
  terminalAlliance: string
  leasingApproval: boolean
}) {
  const permitted = input.airlineAlliance === input.terminalAlliance || input.leasingApproval
  return { permitted }
}

/** #185 Preferential leased gates vs Common Use (CUTE) allocation. */
export function assignLeasedOrCuteGate(input: {
  airline: string
  gates: { id: string; leaseType: 'PREFERENTIAL' | 'COMMON_USE_CUTE'; lessee?: string; occupied: boolean }[]
}) {
  const pref = input.gates.find(g => !g.occupied && g.leaseType === 'PREFERENTIAL' && g.lessee === input.airline)
  if (pref) return { assignedGate: pref.id, leaseUsed: 'PREFERENTIAL' as const }
  const cute = input.gates.find(g => !g.occupied && g.leaseType === 'COMMON_USE_CUTE')
  return { assignedGate: cute?.id ?? null, leaseUsed: cute ? ('COMMON_USE_CUTE' as const) : null }
}

/** #186 Diversion flood absorption from closed nearby hubs. */
export function absorbDiversionFlood(input: { divertedFlights: number; freeRemoteStands: number; fuelReserveLiters: number }) {
  const maxByFuel = Math.floor(input.fuelReserveLiters / 20_000)
  const acceptedCount = Math.min(input.divertedFlights, input.freeRemoteStands, maxByFuel)
  return {
    acceptedCount,
    rejectedCount: input.divertedFlights - acceptedCount,
    customsStressHigh: acceptedCount >= 4
  }
}

/** #187 Airline dispatch tail swaps for priority international flights. */
export function executeAirlineTailSwap(input: { brokenFlight: string; donorFlight: string; donorRegistration: string }) {
  return {
    swapped: true,
    brokenFlight: input.brokenFlight,
    donorFlight: input.donorFlight,
    newRegistrationForPriorityFlight: input.donorRegistration,
    gateAndCrewResyncRequired: true
  }
}

/** #188 FBO & General Aviation / Private jet integration into commercial flow. */
export function integrateFboPrivateJetFlow(input: { callsign: string; approachSpeedKt: number; commercialSpeedKt: number }) {
  const speedDiff = Math.max(0, input.commercialSpeedKt - input.approachSpeedKt)
  return {
    callsign: input.callsign,
    originApron: 'FBO_GA_APRON' as const,
    extraSpacingNm: Math.round((speedDiff / 15) * 10) / 10
  }
}

/** #189 Airline dispatch pre-pushback flight plan amendments. */
export function applyDispatchFlightPlanAmendment(input: {
  callsign: string
  oldRoute: string
  newRoute: string
  pushedBack: boolean
}) {
  return { amended: !input.pushedBack, newRoute: input.pushedBack ? input.oldRoute : input.newRoute }
}

/** #190 Nighttime curfew (23:00-06:00) departure ban. */
export function evaluateNightCurfewBan(input: { localHour: number; curfewStart: number; curfewEnd: number }) {
  const inCurfew =
    input.curfewStart > input.curfewEnd
      ? input.localHour >= input.curfewStart || input.localHour < input.curfewEnd
      : input.localHour >= input.curfewStart && input.localHour < input.curfewEnd
  return { departureBanned: inCurfew }
}

/** #191 Landing fees by MTOW and contact vs remote hourly parking charges. */
export function calculateLandingAndParkingFees(input: { mtowTonnes: number; hoursParked: number; remoteStand: boolean }) {
  const landingFeeUsd = Math.round(input.mtowTonnes * 14.5)
  const hourlyRate = input.remoteStand ? 85 : 260
  const parkingFeeUsd = Math.round(input.hoursParked * hourlyRate)
  return { landingFeeUsd, parkingFeeUsd, totalUsd: landingFeeUsd + parkingFeeUsd }
}

/** #192 Ground handling contract SLA penalties. */
export function evaluateGroundHandlingSla(input: { firstBagMin: number; pbbConnectMin: number }) {
  const bagFine = input.firstBagMin > 15 ? (input.firstBagMin - 15) * 120 : 0
  const pbbFine = input.pbbConnectMin > 2 ? (input.pbbConnectMin - 2) * 200 : 0
  const penaltyUsd = bagFine + pbbFine
  return { slaBreached: penaltyUsd > 0, penaltyUsd }
}

/** #193 FIDS synchronization across terminal screens, airline apps & ATC strips. */
export function createFidsSynchronizer() {
  const store = new Map<string, { gate: string; status: string; etdMin: number }>()
  return {
    updateFlight(callsign: string, state: { gate: string; status: string; etdMin: number }) {
      store.set(callsign, { ...state })
    },
    getSnapshot(callsign: string) {
      const s = store.get(callsign)
      if (!s) return undefined
      return {
        terminalScreens: { ...s },
        airlineApp: { ...s },
        atcStrip: { ...s }
      }
    }
  }
}

/** #194 Media & PR crisis helicopter airspace & terminal staging management. */
export function handleMediaPrCrisis(input: { incidentSeverity: 'MINOR' | 'MAJOR' }) {
  const major = input.incidentSeverity === 'MAJOR'
  return { mediaHeliRestrictionActive: major, terminalMediaStagingActive: major }
}

/** #195 Labor strikes & industrial action throughput contingency. */
export function applyLaborStrikeContingency(input: { strikingGroup: string; participationPct: number }) {
  const throughputMultiplier = Math.max(0.2, Math.round((1 - (input.participationPct / 100) * 0.75) * 100) / 100)
  return { strikingGroup: input.strikingGroup, contingencyActive: input.participationPct >= 20, throughputMultiplier }
}

/** #196 IATA Summer/Winter seasonal schedule upgauge & gate compatibility check. */
export function applySeasonalScheduleChange(input: {
  season: 'SUMMER' | 'WINTER'
  oldType: string
  newType: string
  assignedStandMaxCode: 'C' | 'D' | 'E' | 'F'
}) {
  const codeMap: Record<string, number> = { C: 1, D: 2, E: 3, F: 4 }
  const requiredCode = ['B788', 'B789', 'B77W', 'A359', 'A333'].includes(input.newType) ? 'E' : 'C'
  const gateIncompatible = codeMap[requiredCode]! > codeMap[input.assignedStandMaxCode]!
  return { season: input.season, gateIncompatible, reassignmentRequired: gateIncompatible }
}

/** #197 Military & Coast Guard SAR priority scramble preemption. */
export function prioritizeMilitaryCoastGuardScramble(input: { callsign: string; mission: string }) {
  return { callsign: input.callsign, mission: input.mission, priorityRank: 0, preemptsCommercialQueue: true }
}

/** #198 Airshow / Special event (e.g. Fleet Week) airspace closure. */
export function applyAirshowAirspaceClosure(input: { eventName: string; active: boolean }) {
  return { eventName: input.eventName, airspaceClosed: input.active, alternateApproachesRequired: input.active }
}

/** #199 Off-peak training touch-and-go / check-ride scheduling. */
export function scheduleTrainingTouchAndGo(input: { trafficLoadPct: number; touchAndGoRequested: boolean }) {
  return { approved: input.touchAndGoRequested && input.trafficLoadPct <= 60 }
}

/** #200 Post-operations debrief & official IATA Delay Codes attribution. */
export function attributeIataDelayCode(input: {
  cause: 'ATC_FLOW' | 'AIRCRAFT_DEFECT' | 'BAGGAGE_LOADING' | 'WEATHER' | 'CREW'
  delayMin: number
}) {
  const table = {
    ATC_FLOW: { code: 81, liableParty: 'ATC' as const },
    AIRCRAFT_DEFECT: { code: 41, liableParty: 'AIRLINE' as const },
    BAGGAGE_LOADING: { code: 32, liableParty: 'GROUND_HANDLER' as const },
    WEATHER: { code: 71, liableParty: 'FORCE_MAJEURE' as const },
    CREW: { code: 63, liableParty: 'AIRLINE' as const }
  }
  const entry = table[input.cause]
  return { ...entry, delayMin: input.delayMin }
}
