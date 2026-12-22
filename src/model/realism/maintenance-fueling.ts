/** #121 Hydrant pit dispenser vs 10k-gal fuel tanker selection. */
export function selectFuelingEquipment(input: { hasHydrantPit: boolean }) {
  return {
    vehicle: input.hasHydrantPit ? ('HYDRANT_DISPENSER' as const) : ('FUEL_TANKER_10K' as const)
  }
}

/** #122 Finite Jet-A1 fuel farm inventory, rationing & tankering. */
export function createFuelFarmManager(input: { capacityLiters: number; currentLiters: number }) {
  let currentLiters = input.currentLiters
  return {
    status() {
      const pct = currentLiters / Math.max(1, input.capacityLiters)
      return {
        currentLiters,
        capacityLiters: input.capacityLiters,
        rationingActive: pct < 0.25,
        tankeringRequested: pct < 0.2
      }
    },
    dispense(liters: number) {
      if (liters > currentLiters) return { ok: false, remainingLiters: currentLiters }
      currentLiters -= liters
      return { ok: true, remainingLiters: currentLiters }
    }
  }
}

/** #123 Slow, hazardous defueling bowser operations. */
export function planDefuelingOperation(input: { litersToRemove: number }) {
  return {
    requiresDefuelBowser: true,
    durationMin: Math.max(20, Math.ceil(input.litersToRemove / 350)),
    fireWatchRequired: true
  }
}

/** #124 Apron fuel spill ARFF response & stand closure. */
export function handleApronFuelSpill(input: { standId: string; litersSpilled: number }) {
  return {
    standId: input.standId,
    arffDispatched: true,
    standClosed: true,
    cleanupDurationMin: Math.max(25, Math.ceil(input.litersSpilled * 0.4))
  }
}

/** #125 Minimum Equipment List (MEL) deferral sign-off. */
export function evaluateMelDeferral(input: { fault: 'APU_INOP' | 'WEATHER_RADAR' | 'BRAKE_DEACTIVATED'; engineerSignedOff: boolean }) {
  return {
    dispatchPermitted: input.engineerSignedOff,
    requiresAsu: input.fault === 'APU_INOP',
    placardInstalled: input.engineerSignedOff
  }
}

/** #126 AOG technical delay blocking prime gate. */
export function handleAogTechnicalDelay(input: { callsign: string; standId: string; estimatedFixMin: number }) {
  return {
    callsign: input.callsign,
    standId: input.standId,
    gateBlocked: true,
    inboundReassignmentRequired: input.estimatedFixMin >= 60
  }
}

/** #127 Mobile line maintenance van dispatch. */
export function dispatchLineMaintenanceVan(input: { task: 'HYDRAULIC_TOPUP' | 'TIRE_CHANGE' | 'AVIONICS_RESET'; distanceM: number }) {
  const repairMap = { HYDRAULIC_TOPUP: 20, TIRE_CHANGE: 45, AVIONICS_RESET: 15 }
  return {
    vanDispatched: true,
    etaMin: Math.max(3, Math.ceil(input.distanceM / 350)),
    repairMin: repairMap[input.task]
  }
}

/** #128 Acoustic blast-deflector engine run-up pen scheduling. */
export function scheduleEngineRunUpPen(input: { fullPowerRequired: boolean; penAvailable: boolean }) {
  return {
    towToRunUpPen: input.fullPowerRequired,
    approved: !input.fullPowerRequired || input.penAvailable
  }
}

/** #129 Tire tread, FOD cut & brake wear pin inspection. */
export function performTireAndBrakeInspection(input: { fodCutDetected: boolean; brakeWearPinMm: number }) {
  const grounded = input.fodCutDetected || input.brakeWearPinMm < 2
  return { grounded, reason: input.fodCutDetected ? 'FOD_TIRE_CUT' : input.brakeWearPinMm < 2 ? 'BRAKE_WEAR_LIMIT' : null }
}

/** #130 Pilot walk-around pre-flight inspection. */
export function completePilotWalkAround(input: { pitotClear: boolean; fanBladesOk: boolean; surfacesOk: boolean }) {
  return { passed: input.pitotClear && input.fanBladesOk && input.surfacesOk }
}

/** #131 Nitrogen strut & cockpit oxygen cart servicing. */
export function serviceNitrogenAndOxygen(input: { strutPressureLow: boolean; crewO2Low: boolean }) {
  const cartsDispatched: ('NITROGEN' | 'OXYGEN')[] = []
  if (input.strutPressureLow) cartsDispatched.push('NITROGEN')
  if (input.crewO2Low) cartsDispatched.push('OXYGEN')
  return { cartsDispatched, serviceMin: cartsDispatched.length * 15 }
}

/** #132 Mandatory bird strike / lightning strike engineering inspection. */
export function mandateStrikeInspection(input: { birdStrike: boolean; lightningStrike: boolean }) {
  const required = input.birdStrike || input.lightningStrike
  return { groundedUntilInspected: required, inspectionMin: required ? 60 : 0 }
}

/** #133 Overweight landing structural gear inspection. */
export function evaluateOverweightLandingInspection(input: { landingWeightKg: number; maxLandingWeightKg: number }) {
  const overweight = input.landingWeightKg > input.maxLandingWeightKg
  return { overweight, structuralInspectionRequired: overweight }
}

/** #134 Overnight hangar tow-in choreography. */
export function planOvernightHangarTow(input: { aircraftCount: number; availableTugs: number }) {
  const waves = Math.ceil(input.aircraftCount / Math.max(1, input.availableTugs))
  return { waves, totalDurationMin: waves * 25 }
}

/** #135 Spare parts courier AOG remote stand wait. */
export function trackSparePartsCourier(input: { partInLocalStock: boolean; courierEtaHours: number }) {
  return {
    moveToRemoteStand: !input.partInLocalStock && input.courierEtaHours >= 4,
    aogHours: input.partInLocalStock ? 1 : input.courierEtaHours
  }
}

/** #136 Compass swing magnetically neutral rose tow. */
export function scheduleCompassSwing(input: { compassRoseClear: boolean }) {
  return { scheduled: input.compassRoseClear, requiresTow: true }
}

/** #137 Eco exterior aircraft wash pad with water reclamation. */
export function scheduleExteriorAircraftWash(input: { aircraftCode: 'C' | 'D' | 'E' | 'F' }) {
  return {
    washPadRequired: true,
    waterReclamationActive: true,
    washMin: input.aircraftCode === 'E' || input.aircraftCode === 'F' ? 180 : 90
  }
}

/** #138 Sustainable Aviation Fuel (SAF) blending & certification (max 50%). */
export function trackSafBlendingBatch(input: { safLiters: number; jetA1Liters: number; certified: boolean }) {
  const total = Math.max(1, input.safLiters + input.jetA1Liters)
  const blendPct = (input.safLiters / total) * 100
  return { blendPct, compliant: input.certified && blendPct <= 50 }
}

/** #139 Taxiway hydraulic fluid leak sweeper truck closure. */
export function handleTaxiwayHydraulicLeak(input: { taxiwayId: string; litersLeaked: number }) {
  return {
    taxiwayId: input.taxiwayId,
    taxiwayClosed: input.litersLeaked > 0,
    sweeperDispatched: input.litersLeaked > 0
  }
}

/** #140 Forgotten landing gear lock pins forcing air-turnback. */
export function checkLandingGearPinRemoval(input: { pinsRemovedBeforePushback: boolean; airborne: boolean }) {
  const failed = !input.pinsRemovedBeforePushback && input.airborne
  return { gearRetractionFailed: failed, airTurnbackRequired: failed }
}
