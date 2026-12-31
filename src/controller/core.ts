import { airportNamesMap, DEFAULT_AIRPORT_ID, getAirport } from '../model/airports'
import { formatTcasBadge } from '../model/brain/tcas'
import type { Action, Aircraft, Authority, Mechanical, Options, Phase, RadioStage, RampStage, SavedSession, SimState, Simulation, Weather, Mode, Difficulty, Preset } from '../model/types'
import type { TimetableStatus } from '../model/ops/timetable'

export const AUTOSAVE_INTERVAL_MS = 5 * 60 * 1000 // 5 minutes real-world time
export interface SavedShiftRecord {
 savedAt: number
 reason: 'manual' | 'auto'
 meta: {
  airport: string
  seed: string
  mode: Mode
  difficulty: Difficulty
  zulu: number
  time: number
  movements: number
  safety: number
  score: number
  grade: string
  aircraftCount: number
 }
 payload: SavedSession
}

export const TRAFFIC_DENSITY_LEVELS = [
  { id: 'light', label: 'Light', value: 0.6 },
  { id: 'medium', label: 'Medium', value: 1.0 },
  { id: 'heavy', label: 'Heavy', value: 1.5 },
  { id: 'ultra', label: 'Ultra', value: 2.0 },
] as const

export function trafficForDensity(density: 'light' | 'medium' | 'heavy' | 'ultra'): number {
  return TRAFFIC_DENSITY_LEVELS.find(l => l.id === density)?.value ?? 1.0
}

export function densityForTraffic(traffic: number): 'light' | 'medium' | 'heavy' | 'ultra' {
  if (traffic >= 1.75) return 'ultra'
  if (traffic >= 1.25) return 'heavy'
  if (traffic >= 0.8) return 'medium'
  return 'light'
}

export const defaults: Options = {airport:DEFAULT_AIRPORT_ID,mode:'shift',difficulty:'practice',duration:15,preset:'calm',seed:'',traffic:0.6,trafficDensity:'light',turnaroundRate:1}
export const airports: Record<string, string> = new Proxy({} as Record<string, string>, {
  get: (_t, prop) => (typeof prop === 'string' ? airportNamesMap()[prop] : undefined),
  has: (_t, prop) => typeof prop === 'string' && Object.hasOwn(airportNamesMap(), prop),
  ownKeys: () => Reflect.ownKeys(airportNamesMap()),
  getOwnPropertyDescriptor: (_t, prop) => {
    if (typeof prop !== 'string') return undefined
    const map = airportNamesMap()
    if (!Object.hasOwn(map, prop)) return undefined
    return { value: map[prop], writable: false, enumerable: true, configurable: true }
  },
})
export const modes:Record<Mode,string> = {shift:'Shift',endless:'Endless',sandbox:'Sandbox'}
export const difficulties:Record<Difficulty,string> = {practice:'Practice',ranked:'Ranked',hardcore:'Hardcore'}
export const presets:Record<Preset,string> = {calm:'CAVOK calm',crosswind:'Gusty crosswind',front:'Passing front',fog:'Marine fog, LVP'}

export const radioStageLabels: Record<Exclude<RadioStage, null>, string> = {
 QUEUED:'Queued',
 ATC_TX:'Transmitting',
 PILOT_PAUSE:'Crew pausing',
 PILOT_READBACK:'Readback',
 CREW_PREP:'Crew preparing',
 READBACK_CHECK:'Verify readback',
}
export const authorityLabels: Record<Exclude<Authority, null>, string> = {
 PUSHBACK:'Pushback',
 TAXI_ROUTE:'Taxi route',
 CROSS_RWY:'Runway crossing',
 LINE_UP:'Line up',
 TAKEOFF:'Takeoff',
 LAND:'Landing',
}
export const rampStageLabels: Record<Exclude<RampStage, null>, string> = {
 PARKING_SHUTDOWN:'Chocks on',
 DEBOARDING:'Deboarding',
 GROUND_SERVICING:'Servicing',
 DISPATCH_WAIT:'Awaiting dispatch',
 BOARDING_AND_LOAD:'Boarding',
 BRIDGE_EXTENDING:'Bridge docking',
 BRIDGE_RETRACTING:'Bridge clearing',
 STAIRS_APPROACHING:'Stairs arriving',
 PAX_BUS_ARRIVAL:'Bus deboarding',
 PAX_BUS_DEPARTURE:'Bus boarding',
 STAIRS_CLEAR:'Stairs clearing',
 SERVICE_CLEAR:'Vehicles clearing',
 FUEL_DELAY:'Boarding held, fuel',
 FUEL_SPILL:'Boarding held, fire cover',
 READY_FOR_PUSHBACK:'Ready for pushback',
 TUG_APPROACH:'Tug en route',
 TUG_CONNECT:'Tug connecting',
 PUSHING_BACK:'Pushing back',
 ENGINE_START:'Engine start',
 TUG_DISCONNECT:'Tug clearing',
}
export const mechanicalLabels: Record<Exclude<Mechanical, ''>, string> = {
 BRAKE_RELEASE:'Releasing brakes',
 CROSS_BREAKAWAY:'Breakaway for crossing',
 LINEUP_RELEASE:'Releasing for line-up',
 STABILISING:'Stabilising',
 TOGA:'Go-around power',
 GA_SPOOL:'Engines spooling',
}
export const flightStateLabels: Record<Phase, string> = {
 PARKED_AT_STAND:'Parked at stand',
 PUSHING_BACK:'Pushing back',
 READY_TO_TAXI:'Ready to taxi',
 HOLD_AFTER_VACATE:'Vacated runway',
 HOLD_POSITION:'Holding position',
 SPAWNED:'Spawned',
 TAXI_OUT:'Taxi out',
 HOLD_SHORT:'Hold short',
 CROSSING_RWY:'Crossing runway',
 LINE_UP:'Line up',
 TAKEOFF_ROLL:'Takeoff roll',
 RTO:'Rejected takeoff',
 CLIMB_OUT:'Climb out',
 APPROACH:'Approach',
 FINAL:'Final',
 FLARE:'Flare',
 ROLLOUT:'Rollout',
 VACATING:'Vacating',
 TAXI_IN:'Taxi in',
 GO_AROUND:'Go-around',
 HANDED_OFF:'Handed off',
}
export const timetableStatusLabels: Record<TimetableStatus, string> = {
 SCHEDULED:'Scheduled',
 ADMITTED:'Admitted',
 AIRBORNE:'Airborne',
 GO_AROUND:'Go-around',
 LANDED:'Landed',
 IN_BLOCK:'At stand',
 TURNING:'Turnaround',
 OFF_BLOCK:'Off block',
 TAXI_OUT:'Taxi out',
 AIRBORNE_DEP:'Departed',
 DELAYED:'Delayed',
 DIVERTED:'Diverted',
 CANCELLED:'Cancelled',
 COLLISION:'Collision',
}
export const formatRadioStage = (stage: RadioStage): string => (stage ? radioStageLabels[stage] ?? stage.replaceAll('_', ' ') : 'None')
export const formatAuthority = (authority: Authority): string => (authority ? authorityLabels[authority] ?? authority.replaceAll('_', ' ') : 'None')
export const formatRampStage = (stage: RampStage): string => (stage ? rampStageLabels[stage] ?? stage.replaceAll('_', ' ') : 'None')
export const formatMechanical = (m: Mechanical): string => (m ? mechanicalLabels[m] ?? m.replaceAll('_', ' ') : '')
export const formatFlightState = (state: Phase): string => flightStateLabels[state] ?? state.replaceAll('_', ' ')
export const formatTimetableStatus = (status: TimetableStatus): string => timetableStatusLabels[status] ?? status.replaceAll('_', ' ')
import { STORAGE_PREFIX, clearAllLocalData } from './siteInfo'
import { deleteEncryptedShift, loadEncryptedShift, safeJsonParse, saveEncryptedShift } from './secureSave'
export { STORAGE_PREFIX, clearAllLocalData }
export const prefDefaults = {theme:'Auto',roofView:'exterior' as 'exterior'|'cutaway',layoutMode:'guided' as 'guided'|'expert',contrast:false,taxi:true,landside:true,vector:0,muted:true,voice:false,tutorial:true,approachLights:3,runwayLights:3,papiLights:3,taxiLights:3}
export type Preferences=Omit<typeof prefDefaults,import('../view/canvas/lighting').LightCircuit>&Partial<Pick<typeof prefDefaults,import('../view/canvas/lighting').LightCircuit>>
export const resolveShiftThemeOverride=(options?:{night?:boolean}):'Night'|null=>options?.night?'Night':null
export function applyShiftThemePref(nextPrefs:Preferences,persistedPrefs:Preferences,shiftThemeOverride:'Night'|null):{prefs:Preferences;override:'Night'|null}{
 if(shiftThemeOverride&&nextPrefs.theme===shiftThemeOverride){
  return {prefs:{...nextPrefs,theme:persistedPrefs.theme},override:shiftThemeOverride}
 }
 return {prefs:nextPrefs,override:null}
}
export type HistoryEntry={id:string;options:Options;score:number;safety:number;time:number;movements:number;grade:string;completed:boolean;reportSummary?:{gainTotal:number;lossTotal:number;peakCongestion:number;dominantBottleneck:string;decisionCount:number}}
export function save(key:string, val:unknown): boolean {try {localStorage.setItem(STORAGE_PREFIX+key,JSON.stringify(val));return true}catch{/* private browsing or quota may disable storage */return false}}
export function buildShiftRecord(sim: Simulation, reason: 'manual' | 'auto' = 'manual'): SavedShiftRecord | null {
 const payload = sim.exportSave?.()
 if (!payload) return null
 const s = sim.state
 return {
  savedAt: Date.now(),
  reason,
  meta: {
   airport: s.airport,
   seed: s.seed,
   mode: s.options.mode,
   difficulty: s.options.difficulty,
   zulu: s.zulu,
   time: s.time,
   movements: s.stats.movements,
   safety: s.stats.safety,
   score: s.stats.score,
   grade: s.stats.grade,
   aircraftCount: s.aircraft.filter(a => a.state !== 'HANDED_OFF').length,
  },
  payload,
 }
}
export function saveShift(sim: Simulation, reason: 'manual' | 'auto' = 'manual'): SavedShiftRecord | null {
 const record = buildShiftRecord(sim, reason)
 if (!record) return null
 return save('savedShift', record) ? record : null
}
export async function saveShiftSecure(sim: Simulation, reason: 'manual' | 'auto' = 'manual'): Promise<{ record: SavedShiftRecord | null; encrypted: boolean; error?: string }> {
 const record = buildShiftRecord(sim, reason)
 if (!record) return { record: null, encrypted: false, error: 'Shift export unavailable.' }
 const res = await saveEncryptedShift(record)
 if (res.ok) return { record, encrypted: true }
 // Fallback only when IndexedDB/Web Crypto is unavailable (e.g., restricted context)
 if (!save('savedShift', record)) {
  return { record: null, encrypted: false, error: 'Storage write failed: IndexedDB and localStorage are unavailable or full.' }
 }
 return { record, encrypted: false }
}
export async function loadSavedShiftSecure(): Promise<{ record: SavedShiftRecord | null; tampered: boolean }> {
 return loadEncryptedShift(() => loadSavedShift())
}
export async function clearSavedShiftSecure(): Promise<void> {
 await deleteEncryptedShift()
}
export function loadSavedShift(): SavedShiftRecord | null {
 const raw = restore<SavedShiftRecord | null>('savedShift', null)
 if (!raw || !raw.payload || raw.payload.version !== 1 || !raw.meta || !validOptions(raw.payload.options)) return null
 const airportData = getAirport(raw.payload.options.airport).data as { schemaVersion?: string; layoutHash?: string } | undefined
 if (!airportData) return null
 const savedSchema = (raw.payload as { schemaVersion?: string }).schemaVersion
 const savedHash = (raw.payload as { layoutHash?: string }).layoutHash
 if (airportData.schemaVersion && savedSchema !== airportData.schemaVersion) return null
 if (airportData.layoutHash && savedHash !== airportData.layoutHash) return null
 return raw
}
export function clearSavedShift() {
 try { localStorage.removeItem(STORAGE_PREFIX + 'savedShift') } catch { /* ignore */ }
}
export function validOptions(o:Options){
 if(!o||!Object.hasOwn(airports,o.airport)||!Object.hasOwn(modes,o.mode)||!Object.hasOwn(difficulties,o.difficulty)||!Object.hasOwn(presets,o.preset))return false
 if(![15,30,60].includes(o.duration)||typeof o.seed!=='string'||!Number.isFinite(o.traffic)||o.traffic<0||o.traffic>2)return false
 if(o.turnaroundRate!==undefined&&![1,2].includes(o.turnaroundRate))return false
 if(o.tutorial!==undefined&&typeof o.tutorial!=='boolean')return false
 if(o.trafficDensity!==undefined&&!['light','medium','heavy','ultra'].includes(o.trafficDensity))return false
 if(o.weather!==undefined){
  if(!o.weather||typeof o.weather!=='object'||Array.isArray(o.weather))return false
  for(const [k,v] of Object.entries(o.weather)){
   if(k==='surface'){if(typeof v!=='string'||!['DRY','DAMP','WET','CONTAMINATED'].includes(v))return false}
   else if(!Number.isFinite(v))return false
  }
 }
 return true
}
export function restore<T>(key:string, fallback:T):T {
 try{
  const raw=localStorage.getItem(STORAGE_PREFIX+key)
  if(!raw)return fallback
  const data=safeJsonParse<any>(raw)
  if(!data||typeof data!=='object')return fallback
  if(key==='history')return (Array.isArray(data)?data.filter((row:HistoryEntry)=>row&&validOptions(row.options)&&
   typeof row.id==='string'&&typeof row.completed==='boolean'&&typeof row.grade==='string'&&
   [row.time,row.score,row.safety,row.movements].every(Number.isFinite)).slice(0,50):fallback) as T
  if(key==='last'&&!validOptions(data))return fallback
  if(key==='prefs')return Object.fromEntries(Object.entries(prefDefaults).filter(([k,v])=>Object.hasOwn(data,k)&&typeof data[k]===typeof v&&(k!=='roofView'||data[k]==='exterior'||data[k]==='cutaway')&&(k!=='layoutMode'||data[k]==='guided'||data[k]==='expert')).map(([k])=>[k,data[k]])) as T
  return data
 }catch{return fallback}
}
export function seed() {return Array.from(crypto.getRandomValues(new Uint8Array(8)), n=>'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'[n%32]).join('')}
export const pad=(v:number,l=2)=>String(Math.max(0,Math.floor(v))).padStart(l,'0')
export function time(s:number,hours=false){return (hours||s>=3600?pad(s/3600)+':':'')+pad((s/60)%60)+':'+pad(s%60)}
export const deg=(d:number)=>pad(Math.round(d),3)+'°'
export const kt=(v:number)=>Math.round(v*3600/1852)
export const ft=(v:number)=>Math.round(v/.3048)
export const nm=(v:number)=>(Math.max(0,v)/1852).toFixed(1)
export const wind=(w:Weather)=>deg(w.windDir)+' '+Math.round(w.windSpeed)+' KT'
export const runwayName=(a:Aircraft)=>a.crossRunway && a.state==='HOLD_SHORT'?a.crossRunway:a.runway
export function getPhase(a:Aircraft) {
 if(a.tcas&&(a.tcas.phase==='RA_PENDING'||a.tcas.phase==='RA_ACTIVE'))return formatTcasBadge(a.tcas)
 if(a.emergency)return a.emergency
 if(a.radioStage)return formatRadioStage(a.radioStage)
 if(a.pending)return 'Queued'
 if(a.mechanical)return formatMechanical(a.mechanical)
 if(a.rampStage&&a.rampStage!=='READY_FOR_PUSHBACK'){
  return formatRampStage(a.rampStage)+(a.stand?' '+a.stand:'')
 }
 if(a.nodeId?.startsWith('BAY')&&a.parkingBrake)return 'Remote '+a.nodeId
 if(a.recoveryTow?.mode==='ATC_REVERSE'){
  const st=a.recoveryTow.status
  return st==='DISPATCHING'?'Reverse tug en route':st==='CONNECTING'?'Reverse connecting':st==='DISCONNECTING'?'Reverse disconnecting':'Reverse tow'
 }
 if(a.state==='HOLD_SHORT'&&a.conditional?.ready)return 'Hold for '+a.conditional.callsign
 if(a.state==='HOLD_SHORT')return a.lvpHold?'CAT II/III '+(a.crossRunway?'cross '+a.crossRunway:a.hold):a.crossRunway?'Cross '+a.crossRunway:'Hold '+a.hold+(a.towerContactDue?', contact TWR':'')
 if(a.state==='FINAL'||a.state==='APPROACH'){
  if(a.holdingAtFix)return 'Hold '+(a.arrivalFix||'IAF')+' '+nm(a.distance)+' NM'
  if(a.kind==='arrival'&&!a.runway)return 'Awaiting RWY '+nm(a.distance)+' NM'
  const phase=a.fms?.kind??a.state
  return phase+' '+nm(a.distance)+' NM'+(a.cleared?', cleared':'')
 }
 if(a.state==='PARKED_AT_STAND')return 'STAND '+a.stand
 if(a.state==='PUSHING_BACK')return 'Push '+a.stand
 if(a.state==='HOLD_AFTER_VACATE')return 'Vacated '+a.exit+(a.groundContactDue?', contact GND':a.frequency==='GND'?' GND':'')
 if(a.state==='TAXI_IN'||a.state==='TAXI_OUT')return 'Taxi to '+(a.clearanceLimitNodeId?.split(':')[1]||a.clearanceLimitNodeId||a.hold||a.stand)
 if(a.state==='VACATING')return 'Exit '+a.exit
 if(a.state==='LINE_UP')return 'Line up'
 return formatFlightState(a.state)
}
export function stripGroup(a:Aircraft) {
 if(['READY_TO_TAXI','PUSHING_BACK','HOLD_POSITION','HOLD_AFTER_VACATE','TAXI_IN','TAXI_OUT','VACATING','CROSSING_RWY'].includes(a.state))return 1
 if(a.kind==='arrival')return ['HOLD_SHORT','PARKED_AT_STAND'].includes(a.state)?1:3
 return ['LINE_UP','TAKEOFF_ROLL','CLIMB_OUT','RTO'].includes(a.state)?2:a.state==='TAXI_OUT'?1:0
}
export const commands: Record<Action,[string,string]> = {
 assign:['RWY','Assign runway'],pushback:['P','Approve Pushback'],taxi:['T','Taxi'],hold:['H','Hold position'],
 land:['C','Clear to land'],lineup:['L','Line up & wait'],takeoff:['K','Takeoff'],immediate:['I','Immediate'],cross:['X','Cross Runway'],goaround:['G','Go around'],abort:['A','Abort takeoff'],expedite:['E','Expedite vacate'],handoff:['H','Handoff'],speed:['S','Speed'],altitude:['','Altitude'],landafter:['F','Land after'],extend:['D','Extend'],heading:['Y','Heading'],minimum:['M','Min speed'],intersection:['J','Intersection'],sayagain:['','Say again'],correct:['','Correct readback'],conditionalLineup:['','Line up behind'],conditionalCross:['','Cross behind'],lahso:['','Offer game LAHSO'],visual:['','Maintain visual separation'],traffic:['','Report traffic'],release:['','Request departure release'],reverse:['','Reverse tow']
}
export const byKey = Object.fromEntries(Object.entries(commands).filter(([, [key]])=>key).map(([a,[k]])=>[k,a])) as Record<string,Action>
export function keyAction(key:string,actions:Action[]):Action{
 return key==='Q'||key==='H'&&actions.includes('hold')?'hold':byKey[key]
}
const aliases:Record<string,Action>={LAND:'land',CTL:'land',C2L:'land',CTO:'takeoff',LUAW:'lineup',TO:'takeoff',TKOF:'takeoff',GA:'goaround',RTO:'abort',CROSS:'cross',HDG:'heading',SPD:'speed',ALT:'altitude',CLB:'altitude',CLIMB:'altitude',DES:'altitude',DESCEND:'altitude',FL:'altitude',HANDOFF:'handoff',MIN:'minimum',EXT:'extend',LA:'landafter',IMMEDIATE:'immediate',EXP:'expedite',SAYAGAIN:'sayagain',CORRECT:'correct',BEHIND:'conditionalLineup',CROSSBEHIND:'conditionalCross',LAHSO:'lahso',VISUAL:'visual',TRAFFIC:'traffic',SIGHT:'traffic',APPREQ:'release',REV:'reverse',REVERSE:'reverse',TOWBACK:'reverse'}
export type Parsed = {id:string;action:Action;arg?:string|number}|{error:string}
export function parseCommand(src:string,aircraft:Aircraft[],selected?:Aircraft):Parsed {
 const words=src.trim().toUpperCase().split(/\s+/)
 const flight=aircraft.find(a=>a.callsign===words[0]) ?? selected
 if(!flight)return {error:'Use a callsign on the board, e.g. '+(aircraft[0]?.callsign??'ALB42A')+' GA.'}
 if(words[0]===flight.callsign)words.shift()
 const cmd=words[0]
 if(cmd==='PUSH'&&words[1]==='FACE'&&words.length>=3&&words.length<=4)return {id:flight.id,action:'pushback',arg:words.slice(2).join('-')}
 if(cmd==='EXP'&&words.length===2)return {id:flight.id,action:'expedite',arg:words[1]}
 if(cmd==='PUSH'||cmd==='HOLD'||cmd==='P'||cmd==='Q'){
  if(words.length!==1)return {error:'Use '+cmd+' without arguments.'}
  return {id:flight.id,action:cmd==='PUSH'||cmd==='P'?'pushback':'hold'}
 }
 if(cmd==='H'&&words.length===1&&['TAXI_IN','TAXI_OUT'].includes(flight.state))return {id:flight.id,action:'hold'}
 if(cmd==='ORBIT'&&words.length===2&&['LEFT','RIGHT'].includes(words[1]))return {id:flight.id,action:'extend',arg:words[1].toLowerCase()}
 if(cmd==='RWY'){
  if(words.length!==2||!/^\d{1,2}[LCR]?$/.test(words[1]))return {error:'Use RWY <runway>, e.g. RWY 08L.'}
  return {id:flight.id,action:'assign',arg:words[1].padStart(/[LCR]$/.test(words[1])?3:2,'0')}
 }
 if(cmd==='TAXI'){
  if(words[1]==='VIA'){
   const hold=words.indexOf('HOLD')
   const via=words.slice(2,hold),road=words.at(-1)??''
   if(hold<3||words[hold+1]!=='SHORT'||hold+3!==words.length||!via.every(v=>/^[A-Z0-9_-]+$/.test(v))||!/^[A-Z0-9_-]+$/.test(road))
    return {error:'Use TAXI VIA <taxiways> HOLD SHORT <taxiway>.'}
   const names=['ALPHA','BRAVO','CHARLIE','DELTA','ECHO','FOXTROT','GOLF','HOTEL','INDIA','JULIETT','KILO','LIMA','MIKE','NOVEMBER']
   const name=(n:string)=>names.includes(n)?n[0]:n
   return {id:flight.id,action:'taxi',arg:'IHP:BEFORE-'+name(road)+' VIA '+via.map(name).join(' ')}
  }
  if(words[1]==='TO')words.splice(1,1)
  const target=words[1]??''
  const rest=words.slice(3).join(' ').replace(/,\s*/g,' ').trim().split(/\s+/)
  if(!/^[A-Z0-9:_-]+$/.test(target)||target==='VIA'||words.length>2&&
   (words[2]!=='VIA'||rest.length>12||rest.some(w=>!/^[-A-Z0-9_]+$/.test(w))))
    return {error:'Use TAXI <stand or hold> [VIA A B].'}
  return {id:flight.id,action:'taxi',arg:target+(words.length>2?' VIA '+rest.join(' '):'')}
 }
 if(cmd==='CROSS'&&words.length!==2)return {error:'Use CROSS <runway>.'}
 if(cmd==='T'&&words.length===1&&['READY_TO_TAXI','HOLD_AFTER_VACATE','HOLD_POSITION'].includes(flight.state))return {id:flight.id,action:'taxi'}
 const token=words.shift()??''
 const directAlias=aliases[token]
 const match=directAlias?null:/^([A-Z]+)(\d{1,3}[LCR]?)?$/.exec(token)
 if(!directAlias&&!match)return {error:'Enter a clearance after the callsign.'}
 const verb=directAlias?token:match![1]
 const runway=directAlias?undefined:match![2]
 // "L26L" is a landing clearance; L alone is line up and wait.
 const act=verb==='L'&&runway&&flight.kind==='arrival'?'land':aliases[verb]??byKey[verb]
 if(!act)return {error:'Unknown command. Try RWY, PUSH, TAXI, HOLD, CROSS, CTL, LUAW or CTO.'}
 const arg=runway??words.shift()
 if(words.length)return {error:'Use one command at a time.'}
 if(act==='heading'||act==='speed'||act==='altitude'){
  const isFl=verb==='FL'
  const rawVal=arg??(act==='speed'?160:act==='altitude'?3000:'')
  const value=isFl?Number(rawVal)*100:Number(rawVal)
  if(!Number.isInteger(value)||(act==='speed'?(value<50||value>260):act==='altitude'?(value<500||value>12000):(value<1||value>360)))
   return {error:act==='speed'?'Use SPD 50–260.':act==='altitude'?'Use ALT 500–12000 or FL030.':'Use HDG 001–360.'}
  return {id:flight.id,action:act,arg:value}
 }
 if(act==='intersection'&&arg)return {id:flight.id,action:act,arg}
 if(act==='reverse'){
  if(!arg)return {id:flight.id,action:'reverse'}
  const dist=Number(arg)
  if(!Number.isFinite(dist)||dist<10||dist>200)return {error:'Use REV [10–200] (metres).'}
  return {id:flight.id,action:'reverse',arg:Math.round(dist)}
 }
 if(arg&&!runwayName(flight))return {error:flight.callsign+' has no assigned runway. Use RWY <runway> first.'}
 if(arg&&arg.padStart(/[LCR]$/.test(arg)?3:2,'0')!==runwayName(flight))return {error:flight.callsign+' is assigned runway '+runwayName(flight)+'.'}
 return {id:flight.id,action:act}
}
export function urgent(state:SimState, actions:(id:string)=>Action[]){
 function rank(a:Aircraft) {
  if(a.radioStage==='READBACK_CHECK')return -3
  if(a.pending)return 100
  if(a.emergency)return -2
  if(a.kind==='arrival'&&!a.runway&&['APPROACH','FINAL'].includes(a.state))return a.holdingAtFix?-1.5:0.5
  if(a.kind==='arrival'&&!a.cleared&&a.distance>0&&['APPROACH','FINAL'].includes(a.state))return a.distance/1852
  if(a.state==='LINE_UP')return 3
  if(a.state==='HOLD_SHORT')return a.crossRunway?4:5
  if(['READY_TO_TAXI','HOLD_AFTER_VACATE','HOLD_POSITION'].includes(a.state))return 6
  if(a.state==='PARKED_AT_STAND')return 7
  return 20
 }
 return state.aircraft.filter(a=>decision(a)&&actions(a.id).length>0).sort((a,b)=>rank(a)-rank(b))
}
export function download(filename:string,content:string,type:string){
 const url=URL.createObjectURL(new Blob([content],{type}))
 const link=document.createElement('a');link.href=url;link.download=filename;link.click()
 setTimeout(()=>URL.revokeObjectURL(url),2000)
}
export function csv(rows: Record<string,unknown>[]){
 const q=(s:unknown)=>'"'+String(s??'').replaceAll('"','""')+'"'
 if(!rows.length)return ''
 const keys=Object.keys(rows[0])
 return [keys.join(','),...rows.map(row=>keys.map(k=>q(row[k])).join(','))].join('\r\n')
}


export function decision(a:Aircraft){
 if(a.radioStage==='READBACK_CHECK')return true
 if(a.pending||a.conditional?.ready)return false
 switch(a.state){
  case 'PARKED_AT_STAND': return a.rampStage==='READY_FOR_PUSHBACK'
  case 'HOLD_SHORT': case 'READY_TO_TAXI': case 'HOLD_POSITION': case 'HOLD_AFTER_VACATE':return true
  case 'FINAL': case 'APPROACH': case 'LINE_UP':return !a.cleared
  case 'CLIMB_OUT': return ft(a.z)>=1000
  default:return !!a.emergency&&a.state==='GO_AROUND'
 }
}
export function phaseProgress(a:Aircraft,now:number){
 const [start,end]=a.radioStage?[a.radioSince,a.radioUntil]:a.mechanical?[a.mechanicalSince,a.mechanicalUntil]:[a.rampSince,a.rampUntil]
 return end>start&&now<end?Math.max(0,(now-start)/(end-start)):null
}
export function dockActions(available:Action[]){
 const basics=available.filter(a=>a!=='conditionalLineup'&&a!=='conditionalCross'&&a!=='lahso'&&a!=='visual'&&a!=='traffic')
 const emergency=basics.filter(a=>a==='abort'||a==='goaround')
 return [...basics.filter(a=>a!=='assign'&&a!=='reverse'&&a!=='abort'&&a!=='goaround').slice(0,4-emergency.length),...emergency]
}
const phrase:Partial<Record<Action,string>>={assign:'RWY',pushback:'PUSH',taxi:'TAXI',takeoff:'CTO',land:'CTL',landafter:'LA',hold:'HOLD',lineup:'LUAW',speed:'SPD',altitude:'ALT',cross:'CROSS',goaround:'GA',abort:'RTO',heading:'HDG',minimum:'MIN',extend:'EXT',expedite:'EXP',intersection:'J',traffic:'TRAFFIC',release:'APPREQ',reverse:'REV'}
export function completeCommand(raw:string,aircraft:Aircraft[],selected:Aircraft|undefined,actions:(id:string)=>Action[],choices:(id:string)=>string[],taxiways:string[],stands:string[]){
 if(!raw.trim())return ''
 const words=raw.trimStart().toUpperCase().split(/\s+/),prefix=words.pop()!
 const named=aircraft.find(a=>a.callsign===words[0])
 const a=named??selected
 if(named)words.shift()
 const finish=(values:string[])=>{
  const match=values.find(v=>v.startsWith(prefix))
  return match?raw+match.slice(prefix.length):''
 }
 if(!named&&!words.length){
  const call=finish(aircraft.map(a=>a.callsign))
  if(call)return call
 }
 if(!a)return ''
 if(!words.length)return finish([...actions(a.id).map(act=>phrase[act]??act.toUpperCase()),...(choices(a.id).length&&!a.pending?['RWY']:[])])
 if(words[0]==='RWY')return finish(choices(a.id))
 if(words[0]==='CROSS')return finish([a.crossRunway])
 if(words[0]==='TAXI'){
  if(words.length===1)return finish(a.kind==='arrival'?stands:[a.runway,...choices(a.id)])
  return finish(words.includes('VIA')?taxiways:['VIA'])
 }
 return ''
}
