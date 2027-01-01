import type {Aircraft,GraphEdge,GraphNode,RampStage} from '../types'
import {isDualBridgeType} from '../data/aircraft-doors'
import {isHeliType} from '../airports/shared/aircraft-rules'

export type StandService={bridges:0|1|2;remote:boolean;powerOut:boolean;buses:number;fuel:'HYDRANT'|'TANKER'}
export const catHoldSetback=(edge:GraphEdge)=>Math.min(80,edge.length*.58)
export const widebody=(a:Aircraft)=>a.wake==='H'||a.wake==='J'
const isCargoAircraft=(a?:Pick<Aircraft,'livery'|'igom'>)=>!!a&&(a.livery==='FRT'||a.igom?.isCargo===true)
/** Physical installed jetbridge count for a stand node (shared by JetbridgeSubEngine and standService). */
export function standInstalledBridges(n:GraphNode|undefined):0|1|2{
 const remote=n?.kind==='REMOTE_BAY'&&n.remoteOps===true
 const isMarsChild=!!n?.marsGroup&&n.maxCode==='C'
 if(remote||isMarsChild||n?.bridges===0)return 0
 return n?.bridges===2?2:1
}
export function standService(n:GraphNode|undefined,a?:Aircraft):StandService{
 const heli=!!a&&isHeliType(a.type)
 const cargo=isCargoAircraft(a)
 const wide=!!a&&widebody(a),remote=n?.kind==='REMOTE_BAY'&&n.remoteOps===true
 const dual=!!a&&(wide||isDualBridgeType(a.type))
 const installed=standInstalledBridges(n)
 const bridges:0|1|2=heli||cargo||installed===0?0:dual&&installed===2?2:1
 const buses=heli||cargo||!remote?0:wide?(a?.wake==='J'?5:4):2
 const powerOut=heli||(remote&&n?.powerOut===true)
 return {remote,bridges,powerOut,buses,fuel:heli||remote?'TANKER':'HYDRANT'}
}
export type TurnTask={stage:NonNullable<RampStage>;seconds:number}
export function fuelEvent(seed:string,id:string,enabled:boolean):'FUEL_DELAY'|'FUEL_SPILL'|null{
 if(!enabled)return null
 const h=[...(seed+'|'+id)].reduce((n,c)=>Math.imul(n^c.charCodeAt(0),16777619),2166136261)>>>0
 const roll=h%200
 return roll===0?'FUEL_SPILL':roll<11?'FUEL_DELAY':null
}
export function serviceModel(a:Pick<Aircraft,'registration'>,lo:number,hi:number,rate:number){
 const reg=a.registration??''
 return (lo+(reg.split('').reduce((n,c)=>n+c.charCodeAt(0),0)%19)/18*(hi-lo))/rate
}
export interface ServiceOverhead{extra:number;walk:number;retract:number;secure:number}
/** Shared deterministic stand-door/equipment overhead used by both legacy serviceSchedule and route-aware policy. */
export function serviceOverhead(a:Pick<Aircraft,'registration'>,p:StandService,rate:number):ServiceOverhead{
 // Passenger bus shuttles apply only to remote passenger stands (never helipads or cargo freighters).
 const extra=p.remote&&p.buses>0?serviceModel(a,600,900,rate):0
 const walk=p.remote?serviceModel(a,55,80,rate):serviceModel(a,45,90,rate)
 const retract=p.remote?serviceModel(a,40,55,rate):serviceModel(a,30,60,rate)
 const secure=serviceModel(a,20,30,rate)
 return {extra,walk,retract,secure}
}
export function fuelDelaySeconds(a:Pick<Aircraft,'registration'>,delay:'FUEL_DELAY'|'FUEL_SPILL'|null,rate:number){
 if(!delay)return 0
 return delay==='FUEL_SPILL'?serviceModel(a,45,75,rate):serviceModel(a,18,38,rate)
}
export function serviceSchedule(a:Aircraft,base:TurnTask[],p:StandService,rate:number,delay:'FUEL_DELAY'|'FUEL_SPILL'|null=null):TurnTask[]{
 const passengers=base.map(t=>({...t}))
 const overhead=serviceOverhead(a,p,rate)
 const extra=overhead.extra
 const heli=isHeliType(a.type)
 const cargo=isCargoAircraft(a)
 const board=(stage:TurnTask['stage'])=>{
  const time=passengers.find(x=>x.stage===stage)?.seconds??0
  return time*(p.bridges===2?.7:1)+extra/2
 }
 const deboard=board('DEBOARDING'),boarding=board('BOARDING_AND_LOAD')
 const walk=overhead.walk
 const retract=overhead.retract
 const secure=overhead.secure
 if(heli){
  return [
   {stage:'PARKING_SHUTDOWN',seconds:passengers.find(x=>x.stage==='PARKING_SHUTDOWN')?.seconds??20/rate},
   {stage:'DEBOARDING',seconds:Math.max(45/rate,deboard*0.2)},
   ...passengers.filter(t=>t.stage==='GROUND_SERVICING'),
   ...(delay?[{stage:delay,seconds:fuelDelaySeconds(a,delay,rate)}]:[]),
   {stage:'SERVICE_CLEAR',seconds:secure},
   {stage:'BOARDING_AND_LOAD',seconds:Math.max(45/rate,boarding*0.2)},
  ]
 }
 if(cargo){
  return [
   {stage:'PARKING_SHUTDOWN',seconds:passengers.find(x=>x.stage==='PARKING_SHUTDOWN')?.seconds??25/rate},
   ...passengers.filter(t=>t.stage==='GROUND_SERVICING'),
   ...(delay?[{stage:delay,seconds:fuelDelaySeconds(a,delay,rate)}]:[]),
   {stage:'SERVICE_CLEAR',seconds:secure},
   ...passengers.filter(t=>t.stage==='DISPATCH_WAIT'),
  ]
 }
 return [
  {stage:'PARKING_SHUTDOWN',seconds:passengers.find(x=>x.stage==='PARKING_SHUTDOWN')?.seconds??25/rate},
  {stage:p.remote?'STAIRS_APPROACHING':'BRIDGE_EXTENDING',seconds:walk},
  {stage:p.remote?'PAX_BUS_ARRIVAL':'DEBOARDING',seconds:deboard},
  ...passengers.filter(t=>t.stage==='GROUND_SERVICING'),
  ...(delay?[{stage:delay,seconds:fuelDelaySeconds(a,delay,rate)}]:[]),
  {stage:'SERVICE_CLEAR',seconds:secure},
  ...passengers.filter(t=>t.stage==='DISPATCH_WAIT'),
  {stage:p.remote?'PAX_BUS_DEPARTURE':'BOARDING_AND_LOAD',seconds:boarding},
  {stage:p.remote?'STAIRS_CLEAR':'BRIDGE_RETRACTING',seconds:retract}
 ]
}
const attached=new Set<RampStage>(['BRIDGE_EXTENDING','DEBOARDING','GROUND_SERVICING','FUEL_DELAY','FUEL_SPILL','DISPATCH_WAIT','SERVICE_CLEAR','BOARDING_AND_LOAD','BRIDGE_RETRACTING'])
const remotePaxStages=new Set<RampStage>(['STAIRS_APPROACHING','PAX_BUS_ARRIVAL','PAX_BUS_DEPARTURE','STAIRS_CLEAR'])
export function serviceBlock(a:Aircraft):string{
 const stage=a.rampStage
 if(stage==='FUEL_SPILL')return 'Standby, fuel spill. Fire cover requested; remain chocked.'
 if(stage==='GROUND_SERVICING'||stage==='FUEL_DELAY'||stage==='SERVICE_CLEAR')return 'Standby, fuel hose or service vehicles still attached.'
 if(a.stand.startsWith('HLI')||isHeliType(a.type)){
  return stage&&stage!=='READY_FOR_PUSHBACK'?'Standby, ground crew or refueller not clear.':''
 }
 if((a.stand.startsWith('BAY')||remotePaxStages.has(stage))&&stage&&stage!=='READY_FOR_PUSHBACK'){
  return isCargoAircraft(a)?'Standby, cargo loaders not clear.':'Standby, airstairs or passenger buses not clear.'
 }
 if(attached.has(stage))return isCargoAircraft(a)?'Standby, cargo loaders or loadsheet not clear.':'Standby, jetbridge still attached.'
 return stage==='PARKING_SHUTDOWN'?'Standby, aircraft not secured for turn.':''
}
