/** #81 Automated BHS conveyor & tilt-tray sorting. */
export function simulateBhsSorting(input: { incomingBags: number; sorterCapacityPerMin: number; readErrorRate: number }) {
  const manualRejects = Math.round(input.incomingBags * input.readErrorRate)
  const sortedBags = input.incomingBags - manualRejects
  const clearTimeMin = Math.ceil(input.incomingBags / Math.max(1, input.sorterCapacityPerMin))
  return { sortedBags, manualRejects, clearTimeMin }
}

/** #82 BHS belt jam manual fallback. */
export function handleBhsJam(input: { jamDurationMin: number; affectedFlights: number }) {
  return {
    manualSortingActive: true,
    departureDelayMin: Math.max(20, input.jamDurationMin + input.affectedFlights * 2)
  }
}

/** #83 Positive Passenger Bag Match (PPBM) offload requirement. */
export function enforcePositivePassengerBagMatch(input: { noShowPaxIds: string[]; bagsInHold: number }) {
  const bagsToOffload = input.noShowPaxIds.length
  return {
    departureBlockedUntilOffload: bagsToOffload > 0,
    bagsToOffload,
    offloadTimeMin: bagsToOffload > 0 ? Math.ceil(6 + Math.log2(Math.max(2, input.bagsInHold)) + bagsToOffload * 3) : 0
  }
}

/** #84 ULD (LD3/LD6) container build-up & weighing. */
export function buildUldContainers(input: { bagsCount: number; cargoKg: number; containerType: 'LD3' | 'LD6' }) {
  const bagCap = input.containerType === 'LD3' ? 40 : 80
  const cargoCapKg = input.containerType === 'LD3' ? 1588 : 3175
  const containersBuilt = Math.ceil(input.bagsCount / bagCap) + Math.ceil(input.cargoKg / cargoCapKg)
  return { containersBuilt, allWeightedAndNetted: true }
}

/** #85 Weight & Balance / CG loadsheet calculation. */
export function calculateLoadsheetWeightAndBalance(input: {
  fwdHoldKg: number
  aftHoldKg: number
  paxKg: number
  fuelKg: number
}) {
  const totalHold = Math.max(1, input.fwdHoldKg + input.aftHoldKg)
  const aftRatio = input.aftHoldKg / totalHold
  const cgMacPct = Math.round((18 + aftRatio * 24) * 10) / 10
  return {
    cgMacPct,
    withinCgEnvelope: cgMacPct >= 19 && cgMacPct <= 36,
    trimUnits: Math.round((28 - cgMacPct) * 0.4 * 10) / 10
  }
}

/** #86 Last-Minute Loadsheet Amendment (LMC) via ACARS. */
export function applyLastMinuteLoadsheetAmendment(input: {
  baseZfwKg: number
  deltaWeightKg: number
  hold: 'FWD' | 'AFT'
}) {
  return {
    newZfwKg: input.baseZfwKg + input.deltaWeightKg,
    holdAdjusted: input.hold,
    acarsTransmitted: true
  }
}

/** #87 Tail-to-tail hot-bag transfer van dispatch. */
export function dispatchHotBagTransferVan(input: { connectionMin: number; bagCount: number; apronDistanceM: number }) {
  const directTailToTail = input.connectionMin <= 35 && input.bagCount > 0
  const etaMin = Math.ceil(input.apronDistanceM / 350 + 2)
  return { directTailToTail, etaMin }
}

/** #88 Mishandled / left-behind bags rerouting. */
export function evaluateMishandledBags(input: { checkedBags: number; loadedBags: number; weightRestricted: boolean }) {
  const leftBehindCount = Math.max(0, input.checkedBags - input.loadedBags)
  return {
    leftBehindCount,
    rerouteRequired: leftBehindCount > 0,
    cause: input.weightRestricted ? 'WEIGHT_RESTRICTION' : 'TIGHT_TURNAROUND'
  }
}

/** #89 Dangerous Goods (DG/HAZMAT) NOTOC & hold segregation. */
export function validateDangerousGoodsNotoc(input: { items: string[] }) {
  const hasDg = input.items.length > 0
  return { notocIssued: hasDg, segregatedHoldRequired: hasDg, itemCount: input.items.length }
}

/** #90 Live Animals (AVI) hold & tarmac temperature embargo. */
export function planLiveAnimalLoading(input: { tarmacTempC: number; holdVentilatedAndHeated: boolean }) {
  const embargoedByTemp = input.tarmacTempC > 30 || input.tarmacTempC < 7
  return {
    embargoedByTemp,
    permitted: !embargoedByTemp && input.holdVentilatedAndHeated,
    loadOrder: 'LAST_ON_FIRST_OFF' as const
  }
}

/** #91 Perishables & cold-chain pharma refrigerated dolly handling. */
export function planColdChainPharmaHandling(input: {
  ambientC: number
  maxExposureMin: number
  apronTransitMin: number
}) {
  return {
    refrigeratedDollyRequired: input.ambientC > 20 || input.ambientC < 2,
    coldChainIntact: input.apronTransitMin <= input.maxExposureMin
  }
}

/** #92 Belly cargo vs passenger baggage weight competition. */
export function allocateBellyCargoVsBags(input: { maxHoldKg: number; paxBagsKg: number; commercialCargoKg: number }) {
  const loadedBagsKg = Math.min(input.maxHoldKg, input.paxBagsKg)
  const remaining = Math.max(0, input.maxHoldKg - loadedBagsKg)
  const loadedCargoKg = Math.min(remaining, input.commercialCargoKg)
  return { loadedBagsKg, loadedCargoKg, offloadedCargoKg: input.commercialCargoKg - loadedCargoKg }
}

/** #93 Dedicated freighter cargo apron & nose-loader assignment. */
export function assignCargoApronOperation(input: { isFreighter: boolean; aircraftType: string }) {
  return {
    apron: input.isFreighter ? ('CARGO_APRON' as const) : ('PASSENGER_APRON' as const),
    noseLoaderRequired: input.isFreighter && (input.aircraftType.startsWith('B74') || input.aircraftType.startsWith('AN12'))
  }
}

/** #94 Baggage claim carousel allocation avoiding widebody bunching. */
export function allocateBaggageClaimCarousel(input: {
  widebody: boolean
  carousels: { id: string; activeWidebodies: number }[]
}) {
  const sorted = [...input.carousels].sort((a, b) => a.activeWidebodies - b.activeWidebodies)
  return { assignedCarousel: sorted[0]?.id ?? 'B1' }
}

/** #95 Oversized / odd-size baggage manual routing. */
export function routeOversizedBaggage(input: { itemType: 'SKIS' | 'SURFBOARD' | 'STROLLER' | 'STANDARD' }) {
  const oversized = input.itemType !== 'STANDARD'
  return { bypassAutomatedBhs: oversized, manualTransportRequired: oversized }
}

/** #96 High-Value Cargo (VAL) armed ramp security escort. */
export function arrangeHighValueCargoEscort(input: { cargoClass: string; armedEscortAvailable: boolean }) {
  const requiresArmed = input.cargoClass.startsWith('VAL')
  return { loadingPermitted: !requiresArmed || input.armedEscortAvailable }
}

/** #97 Mail & express courier contractual SLA cutoff. */
export function checkMailCourierSla(input: { loadedAtMin: number; cutoffMin: number }) {
  const lateMin = Math.max(0, input.loadedAtMin - input.cutoffMin)
  return { slaBreached: lateMin > 0, penaltyUsd: lateMin * 250 }
}

/** #98 Baggage tug train legal dolly limit (4-6 dollies). */
export function validateBaggageTugTrainLength(input: { dollyCount: number; maxAllowed: number }) {
  return { legal: input.dollyCount <= input.maxAllowed, excessDollies: Math.max(0, input.dollyCount - input.maxAllowed) }
}

/** #99 Customs & agricultural screening of inbound international bags. */
export function screenInternationalInboundBags(input: { international: boolean; bagCount: number }) {
  if (!input.international) return { customsScreeningRequired: false, addedClaimDelayMin: 0 }
  return { customsScreeningRequired: true, addedClaimDelayMin: Math.ceil(5 + input.bagCount / 40) }
}

/** #100 Empty ULD network inventory balancing. */
export function balanceEmptyUldInventory(input: { stationEmptyUlds: number; minRequiredUlds: number }) {
  const shortage = Math.max(0, input.minRequiredUlds - input.stationEmptyUlds)
  return { shortage, repositionRequired: shortage > 0 }
}
