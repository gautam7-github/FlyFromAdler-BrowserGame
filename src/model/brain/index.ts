import { DEFAULT_AIRPORT_ID, getAirport } from '../airports'
import { createAirportOperationsEngine } from '../realism'
import { createInitialTimetable, cancelTimetableMovement } from '../ops/timetable'
import { assignArrivalStand, getStandChoices, setArrivalExitPreference } from '../ops/arrival-prep'
import { crossingDrillGraph } from '../ops/exercise'
import { newAirside } from '../surface/airside'
import { graphIndex } from '../surface/rails'
import type { Options, ReplayFrame, Result, Simulation, SurfaceGraph } from '../types'
import { DEG, FT, clamp, makeRunways, weatherDefaults } from '../flight/physics'
import { createBrainEventBus } from './event-bus'
import { createBrainRealismEnforcer } from './realism-enforcer'
import { createBrainPhysicsWorld } from './physics-world'
import { createPlaneBrainRegistry } from './plane-brain'
import { createMatchReport } from '../report/score-ledger'
export {
  buildPlaneGuidebook,
  createPlaneBrain,
  createPlaneBrainRegistry,
  evaluatePlaneInstruction,
  getPhaseChecklist,
  type InstructionFeasibility,
  type PlaneBrain,
  type PlaneCategory,
  type PlaneGuidebook,
} from './plane-brain'
export {
  TCAS_DESCEND_INHIBIT_AGL_FT,
  TCAS_INC_VS_FPM,
  TCAS_INITIAL_DELAY_S,
  TCAS_RA_INHIBIT_AGL_FT,
  TCAS_REVERSAL_DELAY_S,
  TCAS_STD_VS_FPM,
  createInitialTcasState,
  evaluateTcasPair,
  formatTcasBadge,
  getTcasThresholds,
  tcasSensitivityLevel,
  updateTcasAdvisories,
} from './tcas'
import { buildProcedureProfile } from '../engines/context'
import {
  createAirportOpsEngine,
  createInitialGseState,
  createInitialLandsideState,
  createLandsideEngine,
  firstArrivalAt,
  mask,
  type APIOptions,
  type EngineContext,
  type EngineRegistry,
  type Snap,
  type State,
} from '../engines'
import { createAirspaceEngine } from '../engines/airspace'
import { createGateEngine } from '../engines/gate'
import { createSurfaceDomainEngine } from '../engines/surface'
import { createEnvironmentEngine } from '../engines/environment'
import { createControlAndSafetyEngine } from '../engines/control'

/**
 * Tier 1: AirportBrain — Single Deterministic Simulation Kernel & Orchestrator.
 *
 * Owns the shared BrainContext, deterministic RNG, typed BrainEventBus, and
 * instantiates the 5 Tier 2 Modular Domain Engines (which in turn control
 * their respective Tier 3 Submodular Engines):
 *   1. AirspaceEngine         (arrivals, departures)
 *   2. GateEngine             (standAllocation, jetbridges, turnaround)
 *   3. SurfaceDomainEngine    (railRouting, gseDispatch, airsideEmergency)
 *   4. EnvironmentEngine      (weather, runwayConfig)
 *   5. ControlAndSafetyEngine (comms, safety, session)
 */
export function createAirportBrain(
  input: Partial<Options>,
  internal: APIOptions,
  fixture: boolean
): Simulation {
  const o: Options = {
    airport: DEFAULT_AIRPORT_ID,
    mode: 'shift',
    difficulty: 'practice',
    duration: 15,
    preset: 'calm',
    traffic: 1,
    seed: '',
    ...input,
  }
  const airportMod = getAirport(o.airport)
  o.airport = airportMod.meta.id
  // Deterministic fallback seed if omitted (no Math.random() in src/model/)
  o.seed = mask(o.seed || airportMod.meta.defaultSeed)
  o.traffic = clamp(o.traffic, 0, 2)
  o.turnaroundRate = o.mode === 'sandbox' && o.difficulty === 'practice' && o.turnaroundRate === 2 ? 2 : 1

  const peak = o.traffic >= 1.2
  const procedures = buildProcedureProfile(airportMod.meta.phraseology)
  const data = airportMod.data
  const elev = data.elevationFt * FT
  const bench = !!internal.benchmark
  const startClock = 6 * 3600
  const weather = weatherDefaults(o)
  const initialReverse = Math.cos((weather.windDir - airportMod.meta.primaryFlowHeadingDeg) * DEG) < 0
  const maintenance = !!o.maintenance && data.strips.length > 1
  o.maintenance = maintenance
  o.conditionalDrill =
    fixture &&
    !!o.conditionalDrill &&
    procedures.allowConditionalClearances &&
    o.mode === 'sandbox' &&
    !initialReverse &&
    !maintenance &&
    !o.night &&
    weather.vmc

  const surface = graphIndex(crossingDrillGraph(data.graph as SurfaceGraph, o.conditionalDrill))
  const knownTaxiways = new Set(
    surface.graph.edges
      .filter(e => e.kind === 'TAXIWAY' || e.kind === 'TAXILANE')
      .map(e => e.name.toUpperCase())
  )

  const state: State = {
    airport: o.airport,
    options: o,
    seed: o.seed,
    time: 0,
    ticks: 0,
    zulu: startClock,
    startClock,
    duration: o.mode === 'shift' ? o.duration * 60 : 0,
    variation: data.variation,
    aircraft: [],
    runways: makeRunways(o.airport, initialReverse, maintenance),
    weather,
    radio: [],
    stats: {
      score: 0,
      safety: 100,
      movements: 0,
      rate: 0,
      goArounds: 0,
      avgRot: 0,
      avgDelay: 0,
      grade: 'S',
      arrivals: 0,
      departures: 0,
      crossings: 0,
      history: [],
      incidents: [],
      separations: [],
      report: createMatchReport(),
    },
    windObservations: [],
    config: '',
    changeRequired: false,
    changeIn: 0,
    alert: '',
    alertUntil: 0,
    slowUntil: 0,
    ended: false,
    canRewind: false,
    rng: [...o.seed].reduce((n, c) => Math.imul(n ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0 || 1,
    serial: 0,
    issuedIds: new Set<string>(),
    arrivals: 0,
    departures: 0,
    nextArrival: fixture ? (procedures.id !== 'FAA' ? 86 : 52) : firstArrivalAt,
    arrivalFeed: fixture ? undefined : { nextAt: o.traffic > 0 ? firstArrivalAt : null, pending: 0, admitted: 0 },
    radioSerial: 0,
    calls: [],
    pendingMargin: false,
    vhfBusyUntil: 0,
    wakes: [],
    reverse: initialReverse,
    maintenance,
    lastPairs: {},
    baseWind: weather.windSpeed,
    baseDir: weather.windDir,
    targetDir: weather.windDir,
    targetWind: weather.windSpeed,
    targetCeiling: weather.ceiling,
    targetVisibility: weather.visibility,
    targetPressure: weather.pressure,
    nextWeather: 240,
    front: false,
    gradeCap: false,
    transcript: [],
    stormAt: 300,
    stateChange: 0,
    lastLanding: 0,
    normalRate: 0,
    airside: newAirside(makeRunways(o.airport, initialReverse, maintenance), !!o.emergencies, getAirport(o.airport).airside.facilities),
    gse: createInitialGseState(o.airport),
    gates: { gates: {} },
    arrivalQueues: {},
    landside: createInitialLandsideState(o.airport, o.seed),
    airportOps: createAirportOperationsEngine({ airport: o.airport, seed: o.seed }).snapshot(0),
  }

  const snapshots: Snap[] = []
  const frames: ReplayFrame[] = []
  const telemetry: unknown[] = []
  const journal: { tick: number; apply: () => Result }[] = []
  const bus = createBrainEventBus()

  const ctx: EngineContext = {
    s: state,
    o,
    peak,
    procedures,
    airport: airportMod,
    data,
    elev,
    bench,
    fixture,
    rewindable: !bench && (o.mode === 'sandbox' || o.difficulty === 'practice'),
    surface,
    knownTaxiways,
    snapshots,
    frames,
    telemetry,
    journal,
    bus,
    planeBrains: createPlaneBrainRegistry(),
    accumulator: 0,
    engines: {} as EngineRegistry,
  }

  // Instantiate Tier 2 Modular Domain Engines (which own their Tier 3 Submodular Engines)
  const control = createControlAndSafetyEngine(ctx)
  const environment = createEnvironmentEngine(ctx, initialReverse)
  const airportOps = createAirportOpsEngine(ctx)
  const gate = createGateEngine(ctx)
  const surfaceDomain = createSurfaceDomainEngine(ctx)
  const airspace = createAirspaceEngine(ctx)

  // Register unified engine handles onto BrainContext
  ctx.engines.comms = control.comms
  ctx.engines.safety = control.safety
  ctx.engines.session = control.session
  ctx.engines.weather = environment.weather
  ctx.engines.airportOps = airportOps
  ctx.engines.gate = gate
  ctx.engines.surface = surfaceDomain.railRouting
  ctx.engines.gse = surfaceDomain.gseDispatch
  ctx.engines.landside = createLandsideEngine(ctx)
  ctx.engines.arrivals = airspace.arrivals
  ctx.engines.departures = airspace.departures
  ctx.physics = createBrainPhysicsWorld(airportMod)
  ctx.realism = createBrainRealismEnforcer(ctx)

  // Boot sequence: initialize all physical gates/jetbridges, populate future timetable, spawn scenario traffic, and enforce invariants
  gate.initGates()
  if (!fixture && o.traffic > 0 && !o.emptyStart) {
    state.timetable = createInitialTimetable(o, state.runways, startClock, o.seed)
    const firstRow = state.timetable.find(r => r.kind === 'arrival')
    if (firstRow?.admitAt != null) {
      state.nextArrival = firstRow.admitAt
      if (state.arrivalFeed) state.arrivalFeed.nextAt = firstRow.admitAt
    }
  }
  control.session.initScenario()
  gate.tick()
  ctx.realism.enforceTick()

  return {
    get state() {
      return ctx.s
    },
    step: control.session.step,
    actions: control.session.actions,
    rewind: control.session.rewind,
    recover: control.session.recover,
    exportSave: control.session.exportSave,
    loadSave: control.session.loadSave,
    exportTelemetry: control.session.exportTelemetry,
    previewRoute: surfaceDomain.railRouting.previewRoute,
    previewAssignment: surfaceDomain.railRouting.previewAssignment,
    flightPath: surfaceDomain.railRouting.flightPath,
    runwayChoices: environment.runwayConfig.runwayChoices,
    cancel: id => control.session.record(() => control.session.cancel(id)),
    setFollowMe: (id, enabled) => control.session.record(() => surfaceDomain.railRouting.setFollowMe(id, enabled)),
    setArrivalsEnabled: enabled => control.session.record(() => airspace.arrivals.setArrivalsEnabled(enabled)),
    setRunwayMode: (runwayId, mode) => control.session.record(() => environment.runwayConfig.setRunwayMode(runwayId, mode)),
    setRunwayDirection: (runwayId, targetId) =>
      control.session.record(() => environment.runwayConfig.setRunwayDirection(runwayId, targetId)),
    assignStand: (id, standId) => control.session.record(() => assignArrivalStand(ctx, id, standId)),
    setExitPreference: (id, mode) => control.session.record(() => setArrivalExitPreference(ctx, id, mode)),
    standChoices: id => getStandChoices(ctx, id),
    surfaceClear: id => control.session.record(() => surfaceDomain.airsideEmergency.authorizeCrossing(id)),
    cancelTimetableMovement: movementId => control.session.record(() => cancelTimetableMovement(ctx.s, movementId)),
    command: (id, action, arg) => control.session.record(() => control.session.command(id, action, arg)),
    configureWeather: patch => {
      const copy = structuredClone(patch)
      return control.session.record(() => environment.runwayConfig.configureWeather(copy))
    },
    changeConfiguration: () => control.session.record(environment.runwayConfig.changeConfiguration),
    dispose: () => ctx.physics?.dispose(),
  }
}
