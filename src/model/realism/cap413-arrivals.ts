/**
 * UK CAP 413 Phraseology, Radio Physics & Heathrow (EGLL) Arrival Operations (100 Points)
 * Pure, DOM-free, deterministic simulation module.
 */
import { deterministicUnit } from './deterministic'

const ICAO_DIGITS: Record<string, string> = {
  '0': 'zero', '1': 'one', '2': 'two', '3': 'tree', '4': 'fower',
  '5': 'fife', '6': 'six', '7': 'seven', '8': 'eight', '9': 'niner',
  '.': 'decimal'
}
const NATO_LETTERS: Record<string, string> = {
  A: 'Alfa', B: 'Bravo', C: 'Charlie', D: 'Meridian', E: 'Echo', F: 'Foxtrot',
  G: 'Golf', H: 'Hotel', I: 'India', J: 'Juliett', K: 'Kilo', L: 'Lima',
  M: 'Mike', N: 'November', O: 'Oscar', P: 'Papa', Q: 'Quebec', R: 'Romeo',
  S: 'Sierra', T: 'Tango', U: 'Uniform', V: 'Victor', W: 'Whiskey', X: 'X-ray',
  Y: 'Yankee', Z: 'Zulu'
}

// ============================================================================
// Section I: UK CAP 413 & Heathrow Radio Phraseology (1-10)
// ============================================================================

/** #1 "Monitor" vs "Contact" hand-offs. */
export function formatHandoffInstruction(input: {
  callsign: string
  unit: string
  frequency: string
  busyQueue: boolean
}): string {
  const verb = input.busyQueue ? 'Monitor' : 'Contact'
  return `${input.callsign}, ${verb} ${input.unit} ${input.frequency}.`
}

/** #2 CAP 413 mandatory readback items. */
const MANDATORY_READBACK = new Set([
  'RUNWAY_IN_USE', 'LANDING_CLEARANCE', 'TAKEOFF_CLEARANCE', 'CONDITIONAL_CLEARANCE',
  'HOLD_SHORT', 'QNH', 'SPEED', 'HEADING', 'LEVEL', 'FREQUENCY_CHANGE'
])
export function requiresMandatoryReadback(item: string): boolean {
  return MANDATORY_READBACK.has(item)
}

/** #3 UK alphanumeric callsign normalization & controller-only abbreviation. */
export function normalizeUkCallsign(input: { callsign: string; controllerAbbreviated: boolean }) {
  const prefix = input.callsign.slice(0, 3).toUpperCase()
  const rest = input.callsign.slice(3).toUpperCase()
  const carrier = prefix === 'ALX' ? 'Albion Shuttle' : prefix === 'ALB' ? 'Albion' : prefix === 'SCR' ? 'Scarlet' : prefix
  const parts = rest.split('').map(ch => (/[A-Z]/.test(ch) ? (NATO_LETTERS[ch] ?? ch) : ch))
  const spoken = `${carrier} ${/[A-Z]/.test(rest) ? parts.join(' ') : rest}`.trim()
  return { spoken, abbreviationAllowed: input.controllerAbbreviated }
}

/** #4 UK "decimal" & ICAO phonetic frequency pronunciation. */
export function pronounceUkFrequency(freq: string): string {
  return freq.split('').map(ch => ICAO_DIGITS[ch] ?? ch).join(' ')
}

/** #5 CAP 413 four-part conditional clearance syntax + readback validation. */
export function formatCap413ConditionalClearance(input: {
  callsign: string
  leadDescription: string
  clearance: string
}): string {
  return `${input.callsign}, behind ${input.leadDescription}, ${input.clearance} behind.`
}

export function validateCap413ConditionalReadback(readback: string) {
  const lower = readback.toLowerCase().trim()
  const hasLeadingBehind = lower.includes('behind ')
  const hasTrailingBehind = /behind\.?$/.test(lower)
  return { valid: hasLeadingBehind && hasTrailingBehind }
}

/** #6 "Continue approach" vs "Cleared to land". */
export function decideApproachClearance(input: { runwayOccupied: boolean; numberInSequence: number }) {
  if (input.runwayOccupied) {
    return {
      clearedToLand: false,
      instruction: `Continue approach, number ${input.numberInSequence}.`
    }
  }
  return { clearedToLand: true, instruction: 'Cleared to land.' }
}

/** #7 Short final (200 ft AGL) late landing clearance check. */
export function evaluateShortFinalLandingClearance(input: { altitudeAglFt: number; clearedToLand: boolean }) {
  if (input.clearedToLand) return { action: 'LAND' as const }
  if (input.altitudeAglFt <= 200) return { action: 'QUERY_OR_GO_AROUND' as const }
  return { action: 'CONTINUE_AWAITING_CLEARANCE' as const }
}

/** #8 Surface wind, gust (>10 kt above mean) & >=60 deg variation readout. */
export function formatSurfaceWindReadout(input: {
  dirDeg: number
  meanKt: number
  gustKt?: number
  varFromDeg?: number
  varToDeg?: number
}): string {
  let out = `Surface wind ${String(input.dirDeg).padStart(3, '0')} degrees, ${input.meanKt} knots`
  if (input.gustKt && input.gustKt - input.meanKt >= 10) out += `, gusting ${input.gustKt}`
  if (input.varFromDeg !== undefined && input.varToDeg !== undefined) {
    const spread = ((input.varToDeg - input.varFromDeg) + 360) % 360
    if (spread >= 60) out += `, varying between ${input.varFromDeg} and ${input.varToDeg} degrees`
  }
  return out
}

/** #9 "Break, break" rapid-fire dispatch chaining. */
export function chainBreakBreakDispatch(first: string, second: string): string {
  return `${first}. Break, break. ${second}.`
}

/** #10 UK vacate phraseology (must not switch frequency before tail clear). */
export function formatUkVacateInstruction(input: {
  callsign: string
  direction: 'left' | 'right'
  exit: string
  groundFreq: string
}) {
  return {
    phraseology: `${input.callsign}, vacate ${input.direction} at ${input.exit}, when vacated contact Ground ${input.groundFreq}.`,
    switchPermittedBeforeTailClear: false
  }
}

// ============================================================================
// Section II: Radio Physics, Audio Realism & Frequency Congestion (11-20)
// ============================================================================

/** #11 Half-duplex frequency blocking ("stepped on"). */
export function simulateHalfDuplexTx(input: { activeTransmitters: number }) {
  const blocked = input.activeTransmitters > 1
  return {
    blocked,
    heterodyneSqueal: blocked,
    controllerPrompt: blocked ? 'Two stations transmitting together, say again.' : null
  }
}

/** #12 Stuck microphone (hot mic 10-30s). */
export function evaluateStuckMicEvent(input: { stuckDurationSec: number }) {
  return {
    frequencyFlooded: input.stuckDurationSec > 0,
    switchToBackupFreq: input.stuckDurationSec >= 10
  }
}

/** #13 PTT clipping (first/last syllable cut). */
export function applyPttClipping(text: string, clipStart: boolean) {
  const clipped = clipStart ? '...' + text.slice(3) : text.slice(0, -3) + '...'
  return { clipped, requiresSayAgain: clipStart }
}

/** #14 VHF line-of-sight & terrain/building attenuation. */
export function computeVhfSignalQuality(input: {
  behindT5Satellites: boolean
  altitudeFt: number
  distanceNm: number
}) {
  let staticLevel = 0.05 + Math.min(0.35, input.distanceNm * 0.015)
  if (input.behindT5Satellites && input.altitudeFt < 200) staticLevel += 0.35
  return { staticLevel: Math.min(1, Math.round(staticLevel * 100) / 100), squelchTailClick: staticLevel > 0.15 }
}

/** #15 8.33 kHz channel spacing & bandpass audio profile. */
export function getChannel833Profile(frequency: string) {
  return { frequency, spacingKhz: 8.33, bandpassHz: [300, 3400] as [number, number] }
}

/** #16 Controller transmission queue & pilot reaction/readback latency. */
export function computeControllerToExecutionLatencySec(input: {
  txDurationSec: number
  reactionSec: number
  readbackSec: number
}): number {
  return Math.round((input.txDurationSec + input.reactionSec + input.readbackSec) * 10) / 10
}

/** #17 Seeded readback/hearback error generator. */
export function simulateReadbackError(input: { seed: string; issuedExit: string; errorRate?: number }) {
  const rate = input.errorRate ?? 0.03
  const hasError = deterministicUnit(`cap413-rb:${input.seed}`) < rate
  const wrongExit = hasError ? (input.issuedExit === 'N4' ? 'N5' : 'N4') : input.issuedExit
  return { hasError, wrongExit }
}

/** #18 Similar callsign confusion trap detector. */
export function detectSimilarCallsignTrap(callsigns: string[]) {
  let warningRequired = false
  for (let i = 0; i < callsigns.length; i++) {
    for (let j = i + 1; j < callsigns.length; j++) {
      if (callsigns[i]!.slice(0, 5) === callsigns[j]!.slice(0, 5)) warningRequired = true
    }
  }
  return { warningRequired }
}

/** #19 Speech-rate / multi-instruction overload. */
export function evaluateSpeechRateOverload(input: { instructionsChained: number }) {
  return { requestSpeakSlower: input.instructionsChained > 3 }
}

/** #20 121.5 MHz Guard override & Mayday frequency silence. */
export function triggerGuardOverride(input: { maydayDeclared: boolean }) {
  return {
    guardFreq: '121.500',
    allStationsSilence: input.maydayDeclared,
    broadcast: input.maydayDeclared ? 'All stations, Heathrow Tower, stop transmitting, Mayday.' : null
  }
}

// ============================================================================
// Section III: Initial Arrival Contact & Director Hand-off (21-30)
// ============================================================================

/** #21 & #24 Heathrow Director (FIN 120.400) to Tower hand-off. */
export function createDirectorHandoff(input: { callsign: string; distanceNm: number; lateHandoff?: boolean }) {
  return {
    callsign: input.callsign,
    fromFreq: '120.400',
    distanceNm: input.distanceNm,
    tightMargin: Boolean(input.lateHandoff) || input.distanceNm <= 6
  }
}

/** #22 Initial Tower check-in call structure. */
export function formatInitialTowerCheckIn(input: { callsign: string; runway: string; speedKt: number }): string {
  return `Heathrow Tower, ${input.callsign}, established ILS Runway ${input.runway}, ${input.speedKt} knots`
}

/** #23 160-to-4 DME speed-restriction continuity. */
export function evaluateSpeedRestrictionContinuity(input: { cancelledEarly: boolean; gapAheadNm: number }) {
  return { compressionRisk: input.cancelledEarly && input.gapAheadNm <= 3.5 }
}

/** #25 ATIS verification on first contact. */
export function checkAtisUpdateOnContact(input: { pilotAtis: string; currentAtis: string }) {
  return { updateRequired: input.pilotAtis !== input.currentAtis }
}

/** #26 & #27 Stand allocation pre-briefing on final/rollout. */
export function preBriefArrivalStand(input: { stand: string; preferredExit: string }) {
  return { phraseology: `Expect Stand ${input.stand}, vacate at ${input.preferredExit}.` }
}

/** #28 Wrong-runway alignment trap detection. */
export function detectWrongRunwayAlignment(input: { assignedRunway: string; trackedRunway: string }) {
  return { goAroundOrCorrectRequired: input.assignedRunway !== input.trackedRunway }
}

/** #29 Dual-frequency monitoring in TEAM mode. */
export function selectTeamArrivalFrequency(input: { teamActive: boolean; landingOnDepartureRunway: boolean }): string {
  return input.teamActive && input.landingOnDepartureRunway ? '118.705' : '118.505'
}

/** #30 Silence after "Stand By" breaking inside 4 NM. */
export function evaluateStandBySilence(input: { secondsSinceStandBy: number; distanceNm: number }) {
  return { breaksSilence: input.secondsSinceStandBy >= 20 && input.distanceNm <= 4 }
}

// ============================================================================
// Section IV: Final Approach Physics, Spacing & Compression (31-45)
// ============================================================================

/** #31 160-to-4 DME speed profile. */
export function compute160To4DmeSpeedKt(input: { distanceNm: number; vrefKt: number }): number {
  if (input.distanceNm >= 4) return 160
  if (input.distanceNm <= 1) return input.vrefKt
  const frac = (input.distanceNm - 1) / 3
  return Math.round(input.vrefKt + frac * (160 - input.vrefKt))
}

/** #32 Final approach compression inside 4 DME. */
export function computeFinalCompressionNm(input: { leaderVrefKt: number; followerVrefKt: number }): number {
  const diffKt = Math.max(0, input.followerVrefKt - input.leaderVrefKt)
  return Math.round(((diffKt / 120) * 3.0) * 100) / 100
}

/** #33 Headwind groundspeed collapse & eTBS distance minima. */
export function computeEtbsHeadwindMinimaNm(input: { headwindKt: number; baseNm: number }) {
  const refKt = 140
  const gsKt = Math.max(85, refKt - input.headwindKt)
  const adjustedNm = Math.max(2.2, Math.round(input.baseNm * (gsKt / refKt) * 100) / 100)
  return { adjustedNm, gsKt }
}

/** #34 Minimum ILS joining heights (2,500 ft day / 3,000 ft night). */
export function getMinimumIlsJoiningHeightFt(input: { isNight: boolean }): number {
  return input.isNight ? 3000 : 2500
}

/** #35 3.2° steep approach trial vs standard 3.0° glideslope altitude. */
export function computeGlideslopeAltitudeFt(input: { distanceNm: number; steep32: boolean }): number {
  const angleDeg = input.steep32 ? 3.2 : 3.0
  return Math.round(input.distanceNm * 6076.12 * Math.tan((angleDeg * Math.PI) / 180) + 50)
}

/** #36 Continuous Descent Approach (CDA) compliance. */
export function evaluateCdaCompliance(input: { levelOffs: number; sTurns: number }) {
  const compliant = input.levelOffs === 0 && input.sTurns === 0
  return { compliant, scoreBonus: compliant ? 15 : 0 }
}

/** #37 RECAT-EU wake vortex decay separation. */
export function computeRecatEuWakeNm(leader: 'SUPER' | 'HEAVY' | 'MEDIUM', follower: 'SUPER' | 'HEAVY' | 'MEDIUM'): number {
  if (leader === 'SUPER') return follower === 'MEDIUM' ? 7 : follower === 'HEAVY' ? 5 : 3
  if (leader === 'HEAVY') return follower === 'MEDIUM' ? 5 : follower === 'HEAVY' ? 4 : 3
  return 2.5
}

/** #38 Crosswind wake drift decay factor. */
export function computeCrosswindWakeDecayFactor(input: { crosswindKt: number }): number {
  if (input.crosswindKt > 10) return 1.45
  if (input.crosswindKt < 3) return 0.75
  return 1.0
}

/** #39 Unstabilized approach gate (1,000 ft IMC / 500 ft VMC). */
export function evaluateStabilizedApproachGate(input: {
  altitudeAglFt: number
  imc: boolean
  gearDown: boolean
  flapsSet: boolean
  speedDeltaKt: number
  sinkFpm: number
}) {
  const gateFt = input.imc ? 1000 : 500
  if (input.altitudeAglFt > gateFt) return { checked: false, goAround: false }
  const unstable = !input.gearDown || !input.flapsSet || input.speedDeltaKt > 10 || input.speedDeltaKt < -5 || input.sinkFpm >= 1000
  return { checked: true, goAround: unstable }
}

/** #40 Tailwind limit (>10 kt) breach. */
export function checkTailwindLimitBreach(input: { tailwindKt: number }) {
  return { mustGoAround: input.tailwindKt > 10 }
}

/** #41 Microburst & wind shear alert (±15 kt). */
export function evaluateMicroburstShear(input: { airspeedDeltaKt: number }) {
  return { escapeMandatory: Math.abs(input.airspeedDeltaKt) >= 15 }
}

/** #42 ILS Critical/Sensitive Area LVP interference. */
export function checkIlsCriticalAreaViolation(input: {
  lvpActive: boolean
  intruderInZone: boolean
  arrivalDistanceNm: number
}) {
  return { mandatoryMissedApproach: input.lvpActive && input.intruderInZone && input.arrivalDistanceNm <= 4 }
}

/** #43 2.5 NM Minimum Radar Separation (MRS) eligibility. */
export function is25NmMrsPermitted(input: {
  dry: boolean
  goodBraking: boolean
  likeCategory: boolean
  distanceNm: number
}): boolean {
  return input.dry && input.goodBraking && input.likeCategory && input.distanceNm <= 10
}

/** #44 & #45 Visual approach and Side-Step clearance validation. */
export function evaluateVisualOrSidestepRequest(input: { vmc: boolean; pilotAccepts: boolean; kind: 'VISUAL' | 'SIDESTEP' }) {
  return { approved: input.vmc && input.pilotAccepts, kind: input.kind }
}

// ============================================================================
// Section V: Touchdown, Rollout & Runway Vacating Mechanics (46-60)
// ============================================================================

/** #46 TDZ dispersion (1,000-2,200 ft). */
export function computeTdzDispersionFt(input: { seed: string; gustKt: number; floatFactor: number }): number {
  const base = 1050 + Math.round(deterministicUnit(`tdz-ft:${input.seed}`) * 450)
  const extra = Math.round(input.gustKt * 22 + input.floatFactor * 350)
  return Math.min(2200, Math.max(1000, base + extra))
}

/** #47 Autobrake setting selection & late expedite refusal. */
export function selectAutobrakeAndExit(input: { wet: boolean; lateExpediteRequest: boolean }) {
  const autobrake = input.wet ? 'MED' : 'LOW'
  return { autobrake, pilotUnable: input.wet && input.lateExpediteRequest }
}

/** #48, #49 & #53 RET high-speed turnoff vs 90-deg standard exit ROT telemetry. */
export function evaluateRetVsStandardRot(input: { isRet: boolean; rotSec: number }) {
  return {
    exitSpeedKt: input.isRet ? 45 : 13,
    within50sTarget: input.rotSec <= 50,
    goAroundRiskBehind: input.rotSec > 60
  }
}

/** #50 Night idle reverse thrust noise abatement (+15-20% rollout). */
export function computeNightIdleReverseRolloutM(input: {
  baseRolloutM: number
  isNight: boolean
  safetyOverride: boolean
}): number {
  return input.isNight && !input.safetyOverride ? Math.round(input.baseRolloutM * 1.18) : input.baseRolloutM
}

/** #51 RWYCC 6 down to 1 braking deceleration multiplier. */
export function computeRwyccBrakingFactor(rwycc: 1 | 2 | 3 | 4 | 5 | 6): number {
  return ({ 6: 1.0, 5: 0.82, 4: 0.68, 3: 0.55, 2: 0.42, 1: 0.28 })[rwycc]
}

/** #52 Tail-clear physical verification past hold-short bar. */
export function isTailPhysicallyClear(input: { nosePastBarM: number; fuselageLengthM: number }): boolean {
  return input.nosePastBarM >= input.fuselageLengthM
}

/** #54 & #55 Cross-runway vacating trap & RET blockage cascade. */
export function evaluateRetBlockageCascade(input: { tailInsideRunwayStrip: boolean }) {
  return { runwayLegallyBlocked: input.tailInsideRunwayStrip }
}

/** #56 Hot brakes (>300C) after heavy braking. */
export function evaluateArrivalHotBrakes(input: { brakeTempC: number }) {
  return { fireInspectionRequested: input.brakeTempC > 300 }
}

/** #57 & #58 Bird strike / burst tire on touchdown. */
export function handleTouchdownBirdOrTireEvent(input: { kind: 'BIRD_STRIKE' | 'BURST_TIRE' }) {
  return {
    runwayClosureMin: input.kind === 'BIRD_STRIKE' ? 3 : 15,
    fodSweepRequired: true
  }
}

/** #59 Explicit "Runway vacated" radio report required in LVPs. */
export function requiresExplicitVacatedReport(input: { lvpActive: boolean }): boolean {
  return input.lvpActive
}

/** #60 Post-vacate hold default tail-back risk (>20s without GMC route). */
export function evaluatePostVacateHoldDefault(input: { gmcRouteIssued: boolean; secondsOnExitLink: number }) {
  return { tailBackRisk: !input.gmcRouteIssued && input.secondsOnExitLink >= 20 }
}

// ============================================================================
// Section VI: Go-Arounds & Missed Approach Choreography (61-75)
// ============================================================================

/** #61 Controller-initiated go-around CAP 413 phraseology. */
export function issueControllerGoAround(callsign: string): string {
  return `${callsign}, go around, I say again, go around, acknowledge.`
}

/** #62 Autonomous pilot-initiated go-around triggers. */
export function evaluateAutonomousGoAround(input: {
  windshear: boolean
  unstabilized: boolean
  noClearanceAt200Ft: boolean
  incursion: boolean
}) {
  return { triggered: input.windshear || input.unstabilized || input.noClearanceAt200Ft || input.incursion }
}

/** #63, #64, #66 & #67 Parallel 27L/27R go-around conflict & Director hand-off. */
export function computeParallelGoAroundConflict(input: { gaRunway: '27L' | '27R'; parallelDepartureAirborne: boolean }) {
  return {
    divergingHeadingDeg: input.parallelDepartureAirborne ? (input.gaRunway === '27L' ? 240 : 300) : 270,
    missedApproachAltitudeFt: 3000,
    directorFreq: '120.400',
    resequenceDelayMin: 13
  }
}

/** #65 Balked landing below 50 ft. */
export function evaluateBalkedLanding(input: { altitudeFt: number }) {
  return { wheelsTouchedRunway: input.altitudeFt <= 50, extraOccupancySec: input.altitudeFt <= 50 ? 18 : 0 }
}

/** #68 & #69 & #70 Second go-around diversion trigger. */
export function evaluateSecondGoAroundDiversion(input: { goAroundCount: number; fuelReserveMin: number }) {
  return { diverting: input.goAroundCount >= 2 && input.fuelReserveMin <= 45, alternate: 'EGKK' }
}

/** #71 Go-around reason categorization for debrief. */
export function logGoAroundReason(category: 'ATC_SPACING' | 'LATE_VACATE' | 'WEATHER' | 'UNSTABILIZED' | 'TECHNICAL') {
  return { category }
}

/** #72 Aborted go-around prevention (committed once declared). */
export function canCancelGoAround(input: { goAroundDeclared: boolean }): boolean {
  return !input.goAroundDeclared
}

/** #73 Simultaneous TEAM dual go-around diverging vectors. */
export function computeDualTeamGoAroundVectors() {
  return { r27LHeadingDeg: 240, r27RHeadingDeg: 300 }
}

/** #74 Night noise-quota penalty for missed approaches. */
export function computeNightGoAroundNoisePenalty(input: { isNight: boolean }) {
  return { extraQuotaPenalty: input.isNight ? 2 : 0 }
}

/** #75 RIMCAS automated go-around prompt inside 1.5 NM. */
export function evaluateRimcasGoAroundPrompt(input: { predictedIncursion: boolean; arrivalDistanceNm: number }) {
  return { flashRedAlarm: input.predictedIncursion && input.arrivalDistanceNm <= 1.5 }
}

// ============================================================================
// Section VII-IX: Holding Stacks, Emergencies/NORDO & Ground Hand-offs (76-100)
// ============================================================================

/** #76 & #77 Four-stack feed pressure & Expected Approach Time (EAT). */
export function evaluateFourStackFeed(input: { stackDelayMin: number; activeLevels: number }) {
  return { eatIssued: input.stackDelayMin >= 20, activeLevels: input.activeLevels }
}

/** #78 & #79 Minimum Fuel vs Mayday Fuel declarations. */
export function evaluateFuelStateDeclaration(input: { reserveAboveFinalMin: number }) {
  if (input.reserveAboveFinalMin <= 0) return { status: 'MAYDAY_FUEL' as const, priorityLanding: true }
  if (input.reserveAboveFinalMin <= 10) return { status: 'MINIMUM_FUEL' as const, priorityLanding: false }
  return { status: 'NORMAL' as const, priorityLanding: false }
}

/** #80 06:00 Curfew stack release wave. */
export function evaluate0600CurfewWave(input: { zuluHour: number; waitingWidebodies: number }) {
  return { releaseWallImminent: input.zuluHour >= 5.9 && input.zuluHour < 6.0 && input.waitingWidebodies >= 6 }
}

/** #81 Diversion cascade after >25 min runway closure. */
export function evaluateDiversionCascade(input: { runwayClosedMin: number; lowFuelInStacks: number }) {
  return { diversionsTriggered: input.runwayClosedMin >= 25 ? input.lowFuelInStacks : 0 }
}

/** #82 Declared Airport Arrival Rate (AAR). */
export function getDeclaredAar(condition: 'NORMAL' | 'STRONG_WIND' | 'LVP'): number {
  return condition === 'LVP' ? 24 : condition === 'STRONG_WIND' ? 36 : 44
}

/** #83 Early-morning Quota Count (04:30-06:00, max 16/night). */
export function evaluateEarlyMorningQuotaCount(input: { landingsBefore0600: number; hasQuotaSlot: boolean }) {
  return { fineIncurred: !input.hasQuotaSlot || input.landingsBefore0600 >= 16 }
}

/** #84 Holding stack thunderstorm rerouting. */
export function rerouteWeatherBlockedStack(input: { blockedStack: 'BNN' | 'LAM' | 'BIG' | 'OCK' }) {
  const map = { BIG: 'OCK', OCK: 'BIG', BNN: 'LAM', LAM: 'BNN' } as const
  return { fallbackStack: map[input.blockedStack] }
}

/** #85 Priority medical / diplomatic stack bypass. */
export function evaluatePriorityStackBypass(input: { mission: 'MEDEVAC' | 'ROYAL' | 'COMMERCIAL' }) {
  return { bypassStacks: input.mission !== 'COMMERCIAL', directFinalNm: 10 }
}

/** #86 Pan-Pan vs Mayday priority classification. */
export function classifyEmergencyPriority(kind: 'PAN_PAN' | 'MAYDAY') {
  return { kind, closesRunway: kind === 'MAYDAY', hfrsFullStaging: kind === 'MAYDAY' }
}

/** #87 Gear-unsafe low flypast past Central Control Tower. */
export function planGearUnsafeFlyby(input: { noseGearUnsafe: boolean }) {
  return { towerBinocularInspection: input.noseGearUnsafe }
}

/** #88 Flapless high-speed approach (+25-35 kt, full-length rollout). */
export function computeFlaplessApproachProfile(input: { baseVrefKt: number }) {
  return { approachSpeedKt: input.baseVrefKt + 30, requiresFullLengthRollout: true }
}

/** #89 HFRS post-landing inspection runway stop (5-15 min). */
export function planHfrsPostLandingStop(input: { emergencyLanding: boolean }) {
  return { runwayClosureMin: input.emergencyLanding ? 10 : 0 }
}

/** #90 NORDO (7600) Aldis light gun arrival signals. */
export function resolveNordoArrival(input: { squawk: string; runwayClear: boolean }) {
  const isNordo = input.squawk === '7600'
  return { isNordo, lightGunSignal: input.runwayClear ? ('STEADY_GREEN' as const) : ('FLASHING_RED' as const) }
}

/** #91 Hijack squawk 7500 silent handling to isolated security stand. */
export function handleHijackSquawk7500(input: { squawk: string }) {
  const active = input.squawk === '7500'
  return { silentHandling: active, isolatedStandAssigned: active }
}

/** #92 Hydraulic failure = no nosewheel steering -> runway towbarless tug. */
export function handleHydraulicNoNosewheelSteering(input: { hydraulicFailure: boolean }) {
  return { requiresTowbarlessTugOnRunway: input.hydraulicFailure }
}

/** #93 Smoke in cabin / evacuation slides on runway. */
export function handleRunwaySmokeEvacuation(input: { slidesDeployedOnRunway: boolean }) {
  return { totalRunwayClosure: input.slidesDeployedOnRunway, emergencyBusDispatched: input.slidesDeployedOnRunway }
}

/** #94 & #95 Laser illumination warning vs drone sighting movement suspension. */
export function handleLaserOrDroneReport(input: { kind: 'LASER' | 'DRONE' }) {
  return {
    broadcastWarning: true,
    suspendAllMovements: input.kind === 'DRONE'
  }
}

/** #96 Stand-occupied remote/taxiway hold assignment. */
export function assignStandOccupiedHold(input: { stand: string; occupiedForMin: number }) {
  return { holdPoint: 'Bravo 3', phraseology: `Hold at Bravo 3, Stand ${input.stand} occupied for ${input.occupiedForMin} minutes.` }
}

/** #97 VDGS blank failure hold requiring human marshaller. */
export function handleVdgsFailureHold(input: { vdgsBlank: boolean }) {
  return { marshallerRequired: input.vdgsBlank, alleyHeld: input.vdgsBlank }
}

/** #98 T4 arrival 27R -> 27L crossing 4-stage frequency hand-off sequence. */
export function planT4CrossingHandoffSequence(): readonly string[] {
  return ['AIR_ARRIVALS_27R', 'GMC_NORTH', 'AIR_ARRIVALS_27L_CROSS', 'GMC_SOUTH_T4']
}

/** #99 APU start & broken FEGP noise-waiver. */
export function evaluateApuAndFegpWaiver(input: { fegpBroken: boolean }) {
  return { apuNoiseWaiverGranted: input.fegpBroken }
}

/** #100 Late-night (>22:30) night-stopper stand reallocation. */
export function evaluateLateNightStandReallocation(input: { localHour: number; nightStopper: boolean }) {
  const remote = input.localHour >= 22.5 && input.nightStopper
  return { assignedZone: remote ? ('REMOTE_OR_ENGINEERING' as const) : ('PRIME_TERMINAL' as const) }
}
