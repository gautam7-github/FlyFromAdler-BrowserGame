// World position, length and distance in metres, velocities in m/s, time in seconds.
// Headings & tracks are true radians clockwise from north. Weather is a METAR display DTO.
export type Airport = 'ADLER' | (string & {})
export type Mode = 'shift'|'endless'|'sandbox'
export type Difficulty = 'practice'|'ranked'|'hardcore'
export type Preset = 'calm'|'crosswind'|'front'|'fog'
export type Wake = 'J'|'H'|'M'|'L'
export type Surface = 'DRY'|'DAMP'|'WET'|'CONTAMINATED'
export type Phase = 'PARKED_AT_STAND'|'PUSHING_BACK'|'READY_TO_TAXI'|'HOLD_AFTER_VACATE'|'HOLD_POSITION'|'SPAWNED'|'TAXI_OUT'|'HOLD_SHORT'|'CROSSING_RWY'|'LINE_UP'|'TAKEOFF_ROLL'|'RTO'|'CLIMB_OUT'|'APPROACH'|'FINAL'|'FLARE'|'ROLLOUT'|'VACATING'|'TAXI_IN'|'GO_AROUND'|'HANDED_OFF'
export type RadioStage='QUEUED'|'ATC_TX'|'PILOT_PAUSE'|'PILOT_READBACK'|'CREW_PREP'|'READBACK_CHECK'|null
export type RampStage='PARKING_SHUTDOWN'|'DEBOARDING'|'GROUND_SERVICING'|'DISPATCH_WAIT'|'BOARDING_AND_LOAD'|'BRIDGE_EXTENDING'|'BRIDGE_RETRACTING'|'STAIRS_APPROACHING'|'PAX_BUS_ARRIVAL'|'PAX_BUS_DEPARTURE'|'STAIRS_CLEAR'|'SERVICE_CLEAR'|'FUEL_DELAY'|'FUEL_SPILL'|'READY_FOR_PUSHBACK'|'TUG_APPROACH'|'TUG_CONNECT'|'PUSHING_BACK'|'ENGINE_START'|'TUG_DISCONNECT'|null
export type Mechanical='BRAKE_RELEASE'|'CROSS_BREAKAWAY'|'LINEUP_RELEASE'|'STABILISING'|'TOGA'|'GA_SPOOL'|''
export type Action = 'assign'|'pushback'|'taxi'|'hold'|'land'|'lineup'|'takeoff'|'immediate'|'cross'|'goaround'|'abort'|'expedite'|'handoff'|'speed'|'altitude'|'landafter'|'extend'|'heading'|'minimum'|'intersection'|'sayagain'|'correct'|'conditionalLineup'|'conditionalCross'|'lahso'|'visual'|'traffic'|'release'|'reverse'
export interface Point { x:number; y:number }
export interface Weather {
 windDir:number; windSpeed:number; gust:number; visibility:number; ceiling:number; temperature:number; pressure:number; surface:Surface;
 lvp:boolean; vmc:boolean; atis:string; metar:string; rvr:number[]; shear:number
}
export type TrafficDensity = 'light' | 'medium' | 'heavy' | 'ultra'
export interface Options {
 airport:Airport; mode:Mode; difficulty:Difficulty; duration:15|30|60; seed:string; preset:Preset;
 conditionalDrill?:boolean; emptyStart?:boolean; tutorial?:boolean; turnaroundRate?:1|2; traffic:number; trafficDensity?:TrafficDensity; igomStrict?:boolean; weather?:Partial<Weather>; emergencies?:boolean; maintenance?:boolean; night?:boolean
}
export interface Runway {
 id:string; reciprocal:string; start:Point; end:Point; threshold:Point; heading:number; length:number; width:number;
 active:'ARR'|'DEP'|'MIX'|'CLOSED'; status:'FREE'|'OCCUPIED'|'LUAW'|'WAKE'|'CLOSED'; wake:number;
 headwind:number; crosswind:number; // knots
 displaced:number; tora:number; lda:number; holds:{id:string;point:Point;offset:number}[]; exits:{id:string;point:Point;offset:number;rapid:boolean}[]
}
export interface GraphNode extends Point {
 id:string; kind:string; bridges?:number; remoteOps?:boolean; powerOut?:boolean; stopTurn?:boolean; heading?:number; terminal?:string; terminalKind?:'COMMERCIAL'|'CHARTER'|'CARGO'; standSize?:'SMALL'|'MEDIUM'|'LARGE'|'HELI'; helipad?:boolean; maxCode?:string; marsGroup?:string; marsConflictIds?:string[]; runway?:string; label?:string; hold?:string; exit?:string
}
export interface GraphEdge {
 id:string; source:string; target:string; kind:string; name:string; length:number; maxSpan:number; speedKt:number; oneWay:boolean; control?:Point; runway?:string
}
export interface SurfaceGraph {nodes:GraphNode[];edges:GraphEdge[]}
export interface RoutePreview {points:Point[];destination:string;via:string[];limit:string;nodeId:string}
export type Authority='PUSHBACK'|'TAXI_ROUTE'|'CROSS_RWY'|'LINE_UP'|'TAKEOFF'|'LAND'|null
export type VdgsStage = 'OFF' | 'STAND_READY' | 'CAPTURE' | 'AZIMUTH' | 'CLOSING_RATE' | 'STOP_OK' | 'FAULT_OBST'
export type IgomPhase =
  | 'TAXI_IN'
  | 'ON_BLOCK_SETUP'
  | 'DEPLANING'
  | 'SERVICING'
  | 'BOARDING_LOAD'
  | 'DOOR_CLOSE_ARM'
  | 'PUSHBACK_START'
  | 'TAXI_OUT'
  | 'TAKEOFF_CLIMB'
export type DoorSynoptic = 'OPEN' | 'AMBER' | 'GREEN'
export interface IgomTurnState {
  phase: IgomPhase
  tier: 'ULCC' | 'NARROW_BASE' | 'HUB_MEDIUM' | 'WIDE_LONG' | 'HELI' | 'CARGO'
  targetDurationS: number
  /** Optional persisted route-aware turnaround provenance; old saves may omit these. */
  routeClass?: 'DOMESTIC' | 'INTL_CLOSE' | 'INTL_FAR' | 'CARGO'
  sizeClass?: 'HELI' | 'LIGHT' | 'REGIONAL' | 'NARROW' | 'WIDE' | 'SUPER'
  chocksPlaced: boolean
  conesPlaced: boolean
  gpuConnected: boolean
  pcaConnected: boolean
  apuRunning: boolean
  walkAroundDone: boolean
  slidesDisarmed: boolean
  slidesArmed: boolean
  doorSynoptic: DoorSynoptic
  tailStandRequired: boolean
  tailStandPlaced: boolean
  holdInspected: boolean
  aftFirstOffload: boolean
  paxOnboardFuelSafe: boolean
  aaaBagMatchDone: boolean
  loadsheetSigned: boolean
  zfwKg?: number
  towKg?: number
  macPct?: number
  eraClear: boolean
  isCargo?: boolean
  bypassPinInserted: boolean
  headsetConnected: boolean
  saluteGiven: boolean
  taxiLightFlashAck: boolean
  deiceRequired: boolean
  hotExpiresAt?: number
  hotExpired?: boolean
}
export interface FlightDeckState {
  afterLandingDone: boolean
  afterStartDone: boolean
  engineCooldownUntil: number
  setiActive: boolean
  setoActive: boolean
  landingLights: boolean
  taxiLight: boolean
  strobesAuto: boolean
  tcasMode: 'STBY' | 'TA_RA'
  wxRadarOn: boolean
  flapsSet: boolean
  callouts: string[]
  sidFlapsRetracted: boolean
  handoffAltFt: number
  tsat?: number
  ctot?: number
  pdcIssued?: boolean
}
export interface DeicePadSlot {
  flightId: string
  padNodeId: string
  stage: 'QUEUED' | 'TYPE_I' | 'TYPE_IV' | 'DONE'
  progress: number
  rigIds: string[]
  startedAt: number
  hotExpiresAt?: number
  fluidType?: 'TYPE_I' | 'TYPE_IV'
  oatC?: number
  hotMinutes?: number
}

export type TurnaroundJobRole =
  | 'BAGGAGE'
  | 'CARGO'
  | 'FUEL'
  | 'CATERING'
  | 'LAV'
  | 'WATER'
  | 'CLEANING'
  | 'GPU'
  | 'ASU'
  | 'AIRSTAIRS'
  | 'BUS'
  | 'DEICE'
  | 'TUG'

export type TurnaroundJobState =
  | 'PENDING'
  | 'WAITING_DEP'
  | 'QUEUED_VEHICLE'
  | 'DISPATCHED'
  | 'ACTIVE'
  | 'PAUSED'
  | 'DONE'
  | 'SKIPPED'

export interface TurnaroundJob {
  id: string
  role: TurnaroundJobRole
  label: string
  side: 'PORT' | 'STARBOARD' | 'UNDERWING' | 'NOSE' | 'TAIL' | 'PAD'
  doorId?: string
  dependsOn: string[]
  state: TurnaroundJobState
  vehicleId?: string
  requiredRole?: import('./surface/gse-roles').GseVehicleRole
  progress: number
  durationS: number
  blocker?: string
  startedAt?: number
  completedAt?: number
  targetL?: number
  deliveredL?: number
  unitsDone?: number
  unitsTotal?: number
}

export interface AcdmState {
  mtttS: number
  tobt: number
  tsat: number
  asrt?: number
  asat?: number
  aobt?: number
  ttot?: number
}
export interface DeiceState {
  active: boolean
  glycolRunoffPct: number
  slots: Record<string, DeicePadSlot>
  queue: string[]
}
export type TcasSensitivityLevel = 1 | 2 | 3 | 4 | 5 | 6 | 7
export type TcasAdvisoryKind =
  | 'NONE'
  | 'TA'
  | 'CLIMB'
  | 'DESCEND'
  | 'LEVEL_OFF'
  | 'INCREASE_CLIMB'
  | 'INCREASE_DESCEND'
  | 'CLEAR_OF_CONFLICT'
export interface TcasState {
  sl: TcasSensitivityLevel
  phase: 'INHIBIT' | 'CLEAR' | 'TA' | 'RA_PENDING' | 'RA_ACTIVE' | 'CLEAR_OF_CONFLICT'
  advisory: TcasAdvisoryKind
  targetVsFpm: number
  currentVsFpm: number
  pendingAdvisory?: TcasAdvisoryKind
  pendingTargetVsFpm?: number
  intruderId?: string
  intruderCallsign?: string
  tauS?: number
  vertTauS?: number
  reactAt: number
  lastSenseChangeAt: number
  inhibited: boolean
  reversal?: boolean
  announced?: boolean
}
export interface ArrivalQueueEntry {
  aircraftId: string
  callsign: string
  runway: string
  rank: number
  queuedAt: number
  queueSeq?: number
  requestedFafM: number
  spacingNm: number
  leadId?: string
  holdRequired: boolean
  queueHold?: boolean
  stage: 'QUEUED' | 'INTERCEPTING' | 'FINAL'
}
export interface Aircraft extends Point {
 fms?:Pick<import('./ops/planning').Course,'kind'>
 radioSince:number; mechanicalSince:number; radioStage:RadioStage; radioUntil:number; rampStage:RampStage; rampSince:number; rampUntil:number; turnaroundEnd:number
 conditional?:{action:'lineup'|'cross';lead:string;callsign:string;runway:string;edge:string;at:number;ready:boolean;passed?:boolean};
 visualTraffic?:string; lahsoLimit?:number; readbackError?:string; groundContactDue?:boolean; towerContactDue?:boolean; frequency?:'TWR'|'GND'|'RMP'|'DEP';
 flow?:{required:boolean;slot:number;releaseUntil?:number};
 igom?:IgomTurnState;
 turnaroundJobs?:TurnaroundJob[];
 acdm?:AcdmState;
 fuelSpillActive?:boolean;
 towMode?:'TOWBAR'|'TLT';
 pinShown?:boolean;
 hotMinutes?:number;
 gseDone?:{BAGGAGE?:boolean;FUEL?:boolean};
 flightDeck?:FlightDeckState;
 tcas?:TcasState;
 registration:string; livery:string; sid:string; beacon:boolean; mechanical:Mechanical; mechanicalUntil:number; approachMargin:number

 stand:string; movementId?:string; lvpHold?:string; exitMode?:'auto'|'early'|'full'; arrivalFix?:string; holdingAtFix?:boolean; holdReminderAt?:number; followMe?:Point&{heading:number;waiting:boolean}; taxiTurn?:import('./surface/taxi-turn-fillet').TaxiTurnFillet; recoveryTow?:{blockerId:string;startedAt:number;targetProgress:number;engaged:boolean;tugClass:'NARROW'|'WIDE'|'SUPER';tugId?:string;mode?:'RECOVERY'|'ATC_REVERSE';status?:'DISPATCHING'|'CONNECTING'|'TOWING'|'DISCONNECTING';escortRequired?:boolean;escortSaved?:boolean;priorEdgeId?:string;disconnectAt?:number;reverseRemainingM?:number}; authority:Authority; nodeId:string; edgeId:string; edgeProgress:number; parkingBrake:boolean; clearanceLimitNodeId:string

 id:string; callsign:string; type:string; wake:Wake; kind:'arrival'|'departure'; state:Phase;
 z:number; heading:number; track:number; ias:number; tas:number; gs:number; bank:number; pitch:number; length:number; span:number;
 runway:string; distance:number; cleared:boolean; hold:string; crossRunway:string; exit:string;
 pending:Action|null; since:number; spawned:number; fuel:number; priority:boolean; emergency:string;
 history:Point[]; v1:number; vr:number; v2:number; assignedHeading:number; assignedAltitude?:number; speedTarget:number; expedited:boolean
}
export interface Radio { channel:'TWR'|'INTPH';aircraftId?:string;peer?:boolean;blocked?:boolean;duration?:number;time:number; from:string; text:string; level:'info'|'warning'|'alert'|'success' }
export interface Movement { time:number; callsign:string; kind:'arrival'|'departure'; runway:string; wake:Wake; rot:number; sid?:string; heading?:number }
export interface ReplayFrame { time:number; aircraft:(Point & {id:string; registration:string; callsign:string; z:number; heading:number})[] }
export interface Incident { time:number; callsign:string; text:string; penalty:number; replay:ReplayFrame[]; flightId?:string; eventId?:string }
export interface Stats {
 score:number; safety:number; movements:number; rate:number; avgRot:number; goArounds:number; avgDelay:number; grade:'S'|'A'|'B'|'C'|'F';
 arrivals:number; departures:number; crossings:number; history:Movement[]; incidents:Incident[]; separations:number[];
 /** Match event report (optional so legacy saves/state without it stay valid). */
 report?:import('./report/types').MatchReport
}
export type GseKind = 'BAGGAGE' | 'FUEL' | 'TUG'
export type TugClass = 'NARROW' | 'WIDE' | 'SUPER'
export type GseVehicleState =
  | 'PARKED_IN_HANGAR'
  | 'DISPATCHED'
  | 'ESA_HOLD'
  | 'STAGED_AT_STAND'
  | 'DEBOARDING_BAGS'
  | 'LOADING_BAGS'
  | 'FUELING'
  | 'SERVICING'
  | 'TUG_CONNECTED'
  | 'TOWING'
  | 'RETURNING'
  | 'REFUELING_AT_FARM'
export interface GseHangar extends Point {
 id:string; name:string; terminal:string; heading:number; width:number; depth:number
}
export interface GseVehicle extends Point {
 id:string; kind:GseKind; tugClass?:TugClass; hangarId:string; state:GseVehicleState; heading:number; speed:number
 role?:import('./surface/gse-roles').GseVehicleRole
 fuelPct?:number
 priority?:number
 dockingMode?:'FWD'|'REV'|'NOSE_OUT'
 refilling?:boolean
 activeJobId?:string
 towMode?:'TOWBAR'|'TLT'
 pinShown?:boolean
 deiceFluidType?:'TYPE_I'|'TYPE_IV'
 gantryQueued?:boolean
 tankCapacityL?:number
 fuelPausedReason?:'DELAY'|'SPILL'|'BEACON'
 dollyHeadings?:[number,number]
 rearAxleX?:number; rearAxleY?:number; steerAngle?:number; cornerFitBlocked?:boolean
 dollyPoses?:{x:number;y:number;heading:number;rearAxleX:number;rearAxleY:number;wheelAngle:number}[]
 standId:string; flightId:string; targetX:number; targetY:number; waypoints:Point[]; eta:number; progress:number
 bagsMoved:number; bagsTotal:number; fuelDeliveredL:number; fuelTargetL:number
}
export interface AirfieldFacility extends Point {
 id:string; name:string; kind:'TOWER'|'FIRE_GARAGE'|'FUEL_FARM'; width:number; depth:number; bays?:number; tanks?:number; gantryPoint?:Point
}
export interface GseState {
 hangars:GseHangar[]; facilities:AirfieldFacility[]; roads:Point[][]; vehicles:GseVehicle[]
}
export type JetbridgeArmState = 'RETRACTED' | 'EXTENDING' | 'DOCKED' | 'RETRACTING'
export interface JetbridgeArm {
 armIndex: 0 | 1
 door: 'L1' | 'L2'
 state: JetbridgeArmState
 extension: number
 active: boolean
}
export type GateStatus = 'AVAILABLE' | 'RESERVED' | 'OCCUPIED' | 'TURNAROUND' | 'READY' | 'PUSHBACK'
export interface GateRecord {
 standId: string
 terminal: string
 maxCode: string
 remoteOps: boolean
 installedBridges: 0 | 1 | 2
 status: GateStatus
 occupiedBy?: string
 reservedBy?: string
 bridges: JetbridgeArm[]
 vdgsState: 'OFF' | 'GUIDING' | 'STOP' | 'OK'
 vdgsStage?: VdgsStage
 vdgsExpectedType?: string
 vdgsMarshallerFallback?: boolean
 verticalGapNote?: string
}
export interface GateSystemState {
 gates: Record<string, GateRecord>
}
export type LandsideVehicleKind = 'CAR_SEDAN' | 'CAR_SUV' | 'TAXI_BLACK_CAB' | 'BUS_TFL' | 'COACH'
export type LandsideVehicleState = 'APPROACHING' | 'DECELERATING' | 'STOPPED_CURB' | 'YIELDING_CROSSWALK' | 'DEPARTING'
export interface LandsideVehicle extends Point {
 id: string
 kind: LandsideVehicleKind
 laneId: string
 distance: number
 speed: number        // m/s
 accel: number        // m/s^2 (negative = braking -> illuminates brake lights)
 heading: number      // true radians clockwise from north (0 = +y north, pi/2 = +x east)
 length: number       // metres
 width: number        // metres
 color: string        // body paint hex
 accentColor: string  // trim/roof hex
 state: LandsideVehicleState
 passengers: number
 dwellUntil: number
 turnSignal: -1 | 0 | 1
 braking: boolean
 parked?: boolean
}
export type LandsidePersonState = 'WALKING_TO_TERMINAL' | 'WALKING_TO_CURB' | 'CROSSING' | 'WAITING_BUS'
export interface LandsidePerson extends Point {
 id: string
 state: LandsidePersonState
 heading: number
 speed: number        // m/s
 stridePhase: number  // radians
 hasLuggage: boolean
 coatColor: string
 bagColor: string
 targetX: number
 targetY: number
 zoneId: string
}
export interface LandsideRoadPath {
 id: string
 kind: 'BOULEVARD' | 'APPROACH' | 'CURB_LANE' | 'ROUNDABOUT' | 'CARPARK_AISLE' | 'PERIMETER'
 width: number
 lanes: number
 oneWay: boolean
 underground?: boolean
 points: Point[]
}
export interface LandsideZone {
 id: string
 kind: 'GRASS_FIELD' | 'GRASS_ISLAND' | 'SIDEWALK' | 'CROSSWALK' | 'CARPARK' | 'BUS_BAY' | 'DROP_OFF' | 'TERMINAL_DOOR' | 'TREE' | 'POND'
 x: number
 y: number
 width?: number
 depth?: number
 radius?: number
 heading?: number
 label?: string
}
export interface LandsideBuilding extends Point {
 id: string
 label: string
 subtitle?: string
 kind: 'TERMINAL_HEADHOUSE' | 'CARPARK_MSCP' | 'BUS_STATION' | 'RAIL_STATION' | 'HOTEL' | 'POD_STATION' | 'CONTROL_PLAZA'
 width: number
 depth: number
 levels?: number
 accent?: string
 linkedTerminal?: string
}
export type LandsideRailKind = 'EXPRESS' | 'METRO' | 'LOCAL' | 'POD'
export interface LandsideRailLine {
 id: string
 name: string
 kind: LandsideRailKind
 color: string
 underground: boolean
 points: Point[]
}
export interface LandsideTrain extends Point {
 id: string
 lineId: string
 kind: LandsideRailKind
 heading: number
 speed: number
 distance: number
 cars: number
 carLength: number
 width: number
 color: string
 accentColor: string
 underground: boolean
 state: 'CRUISING' | 'DECELERATING' | 'STOPPED_STATION' | 'ACCELERATING'
 dwellUntil: number
 reverse?: boolean
}
export interface LandsideState {
 vehicles: LandsideVehicle[]
 people: LandsidePerson[]
 roads: LandsideRoadPath[]
 zones: LandsideZone[]
 buildings?: LandsideBuilding[]
 railLines?: LandsideRailLine[]
 trains?: LandsideTrain[]
 arrivedPeopleTotal: number
 departedPeopleTotal: number
}
export interface SimState {
 windObservations:import('./flight/weather-instrument').WindObservation[];
 airside?:import('./surface/airside').AirsideState;
 gse?:GseState;
 gates?:GateSystemState;
 deice?:DeiceState;
 arrivalQueues?:Record<string,ArrivalQueueEntry[]>;
 arrivalQueueSeq?:number;
 landside?:LandsideState;
 airportOps?:import('./realism').AirportOpsSummary;
 arrivalFeed?:{nextAt:number|null;pending:number;admitted:number};
 timetable?:import('./ops/timetable').TimetableMovement[];
 arrivalsPaused?:boolean;
 vhfBusyUntil:number;
 airport:Airport; options:Options; seed:string; time:number; zulu:number; // seconds since midnight
 duration:number; // seconds; 0 endless/sandbox
 variation:number; // degrees east
 aircraft:Aircraft[]; runways:Runway[]; weather:Weather; radio:Radio[]; stats:Stats;
 config:string; changeRequired:boolean; changeIn:number; alert:string; alertUntil:number; slowUntil:number;
 ended:boolean; canRewind:boolean; recovered?:boolean
}
export interface Result {ok:boolean;message:string}
export interface SavedSession {
 version: 1
 schemaVersion?: string
 layoutHash?: string
 options: Options
 state: Record<string, unknown>
}
export interface Simulation {
 surfaceClear?(id:string):Result;
 cancel(id:string):Result
 previewAssignment(id:string,runway:string):{points:Point[];reason?:string;kind:string}|null
 flightPath(id:string):Point[];runwayChoices(id:string):string[]

 previewRoute(id:string,argument?:string):RoutePreview|null;
 readonly state:SimState; step(seconds:number):void; actions(id:string):Action[];
 command(id:string,action:Action,argument?:string|number):Result; rewind():boolean; recover():boolean;
 configureWeather(partial:Partial<Weather>):Result; changeConfiguration():Result; setFollowMe(id:string,enabled:boolean):Result;
 setArrivalsEnabled?(enabled:boolean):Result; setRunwayMode?(runwayId:string,mode:Runway['active']):Result; setRunwayDirection?(runwayId:string,targetId:string):Result;
 assignStand?(id:string,standId:string):Result; setExitPreference?(id:string,mode:'auto'|'early'|'full'):Result; standChoices?(id:string):string[];
 exportSave():SavedSession; loadSave?(saved:SavedSession):boolean;
 cancelTimetableMovement?(movementId:string):Result;
 exportTelemetry():unknown;
 dispose?():void
}
