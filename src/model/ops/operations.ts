import type {Action,Aircraft,Radio} from '../types'

import type {TurnTask} from '../surface/ramp'

export type OpsFlight=Aircraft & {
 queueNumber:number; readback:string; radioUrgent:boolean; readbackRetry?:boolean; pilotUnable?:string
 turnPlan:TurnTask[]
 spoolDuration:number; goAroundDrop:number; rolling:boolean
 calledTraffic:boolean; reported:boolean; gaveWay:boolean; serviceAdvisory:boolean
}
export interface OpsState {
 time:number; vhfBusyUntil:number; aircraft:OpsFlight[]; radioSerial:number
 calls:Radio[]; pendingMargin:boolean
}
export const emergency=(act:Action)=>act==='hold'||act==='abort'||act==='goaround'
const airtime=(text:string)=>Math.min(3.5,Math.max(1.5,1.05+text.trim().split(/\s+/).length*.19))
const wide=(a:Aircraft)=>a.wake==='H'||a.wake==='J'
export function newOperations(serial:number,carrier:string,uk:boolean){
 return {
  registration:uk?'G-'+[17576,676,26,1].map(d=>String.fromCharCode(65+Math.floor((serial+24872)/d)%26)).join(''):'N'+(30000+serial),
  livery:carrier,sid:'',beacon:true,mechanical:'' as const,mechanicalSince:0,mechanicalUntil:0,
  rampStage:null,rampSince:0,rampUntil:0,turnaroundEnd:0,turnPlan:[],
  radioSince:0,radioStage:null,radioUntil:0,radioUrgent:false,queueNumber:0,readback:'',
  spoolDuration:0,goAroundDrop:0,rolling:false,approachMargin:0,
  calledTraffic:false,reported:false,gaveWay:false,serviceAdvisory:false
 }
}
export function enqueue(o:OpsState,a:OpsFlight,action:Action,message:string){
 a.readbackError=undefined;a.readbackRetry=false;a.pending=action;a.radioSince=o.time;a.radioStage='QUEUED';a.radioUntil=0
 a.queueNumber=++o.radioSerial;a.radioUrgent=emergency(action);a.readback=message
}
export function clearCommand(a:OpsFlight){
 a.radioStage=null;a.radioUntil=0;a.radioUrgent=false;a.pending=null;a.readbackError=undefined;a.pilotUnable=undefined
}
// A command transaction reserves the silent PTT pause, but urgent messages
// can claim the next available slot. Cockpit preparation frees the channel.
// Every clock/queue is in SimState so rewind and accelerated play agree.
export function badReadback(seed:string,flight:string,serial:number){
 let h=2166136261
 for(const c of seed+':'+flight+':'+serial)h=Math.imul(h^c.charCodeAt(0),16777619)
 return (h>>>0)%100<4
}
function mismatch(text:string){
 // Alter a cockpit response only, never the original transaction's arguments.
 if(/turn heading \d+/i.test(text))return text.replace(/(turn heading )(\d+)/i,(_all,prefix,num)=>prefix+String((Number(num)+9)%360+1).padStart(3,'0'))
 return text.replace(/(runway )(\d+)( Left| Right)?/i,(_all,prefix,num,side)=>prefix+(side?num+(side===' Left'?' Right':' Left'):String(+num===36?1:+num+1)))
}
export function radioTick<T extends OpsFlight>(o:OpsState&{aircraft:T[]},rand:()=>number,emit:(r:Radio)=>void,execute:(a:T)=>void,seed?:string,reject?:(a:T)=>void,acceptHeard?:(a:T)=>boolean){
 const now=o.time
 let paused=false,first:T|undefined,ready:T|undefined
 for(const a of o.aircraft as T[]){
  if(!a.pending)continue
  if(a.radioStage==='READBACK_CHECK'&&now>=a.radioUntil){
   if(acceptHeard?.(a))continue
   emit({time:now,aircraftId:a.id,channel:'TWR',from:a.callsign,text:'Readback not confirmed. Disregarding clearance.',level:'warning'})
   reject?.(a);clearCommand(a);continue
  }
  if(a.radioStage==='CREW_PREP'&&now>=a.radioUntil){
   a.radioStage=null;a.radioUntil=0
   execute(a);continue
  }
  if(a.radioStage==='ATC_TX'&&now>=a.radioUntil){
   a.radioSince=now;a.radioStage='PILOT_PAUSE';a.radioUntil=now+.6+rand()*.59
  }
  if(a.radioStage==='PILOT_READBACK'&&now>=a.radioUntil){
   if(a.pilotUnable){reject?.(a);clearCommand(a);continue}
   if(a.readbackError){a.radioStage='READBACK_CHECK';a.radioSince=now;a.radioUntil=now+20;continue}
   a.radioSince=now;a.radioStage='CREW_PREP';a.radioUntil=now+1+rand()*2.98
  }
  if(a.radioStage==='PILOT_PAUSE'){
   if(now<a.radioUntil)paused=true
   else if(!ready||a.radioUrgent&&!ready.radioUrgent||a.radioUrgent===ready.radioUrgent&&a.queueNumber<ready.queueNumber)ready=a
  }
  if(a.radioStage==='QUEUED'&&(!first||a.radioUrgent&&!first.radioUrgent||a.radioUrgent===first.radioUrgent&&a.queueNumber<first.queueNumber))first=a
 }
 if(now<o.vhfBusyUntil)return
 const urgent=first?.radioUrgent&&!ready?.radioUrgent
 const warning=o.calls[0]?.peer&&o.calls[0].level==='alert'
 if(warning&&!urgent&&!ready?.radioUrgent){
  // A safety interjection takes the next free voice slot.
 }else if(paused&&!urgent&&!ready){
  return
 }else if(first||ready){
  const a=urgent?first!:ready??first!
  const read=a===ready
  const wrong=read&&!a.readbackRetry&&!a.pilotUnable&&!!seed&&!emergency(a.pending!)&&/(runway |turn heading )/i.test(a.readback)&&badReadback(seed,a.id,a.queueNumber)?mismatch(a.readback):''
  if(wrong&&wrong!==a.readback)a.readbackError=wrong
  const text=read&&a.pilotUnable?'Unable, '+a.pilotUnable+' '+a.callsign+'.':read&&a.readbackError?a.readbackError+', '+a.callsign+'.':read?a.readback+', '+a.callsign+'.':a.callsign+', '+a.readback+'.'
  const duration=airtime(text)
  a.radioSince=now;a.radioStage=read?'PILOT_READBACK':'ATC_TX'
  a.radioUntil=o.vhfBusyUntil=now+duration
  emit({time:now,aircraftId:a.id,channel:'TWR',duration,from:read?a.callsign:'TOWER',
    text,level:read?a.pilotUnable||a.readbackError?'warning':'success':a.radioUrgent?'warning':'info'})
  return
 }
 if(!o.calls.length)return
 const call=o.calls[0],next=o.calls[1]
 if(next&&call.time===next.time&&call.from!==next.from){
  // Two independent microphones keyed in one frame: neither message is
  // lost; the second pilot retries after the first pilot's replay.
  emit({time:now,channel:'TWR',duration:.4,from:'VHF',text:'Blocked / Say again',level:'warning',blocked:true})
  o.vhfBusyUntil=now+.4;next.time+=.01
  return
 }
 o.calls.shift()
 const duration=airtime(call.text)
 o.vhfBusyUntil=now+duration;emit({...call,time:now,duration})
}

// Seat load determines service proportions. Heavy dispatch/slot time is
// extra: the four individual stage maxima together total only 50.5 minutes.
export function turnaround(a:OpsFlight,rand:()=>number,rate:number){
 const low=['RYR','EZY','VLG','WZZ','SWA'].includes(a.livery),big=wide(a)
 const total=60*(big?60+30*rand():low?25+10*rand():35+15*rand())
 const shutdown=20+rand()*10
 const work=total-shutdown
 const load=big?1:Math.min(1,Math.max(.05,(a.length-20)/30))
 const deboard=Math.min(600,Math.max(240+load*160,work-2400))
 const boarding=Math.min(900,Math.max(360+load*240,work-deboard-1500))
 const service=Math.min(1500,work-deboard-boarding)
 const wait=Math.max(0,work-deboard-boarding-service)
 const tasks:[TurnTask['stage'],number][]=[
  ['PARKING_SHUTDOWN',shutdown],['DEBOARDING',deboard],['GROUND_SERVICING',service],
  ['DISPATCH_WAIT',wait],['BOARDING_AND_LOAD',boarding]
 ]
 return tasks.filter(([,seconds])=>seconds>.01).map(([stage,seconds])=>({stage,seconds:seconds/rate}))
}
