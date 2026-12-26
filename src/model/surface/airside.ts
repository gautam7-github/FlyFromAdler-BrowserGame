import type {Aircraft, Point, Runway, SimState} from '../types'

export type SurfaceStage='EN_ROUTE'|'STANDBY'|'REQUEST'|'CROSSING'|'INSPECTING'|'RESPONDING'|'RETURNING'
export type SurfaceVehicle=Point & {id:string;name:string;kind:'OPS'|'ARFF';stage:SurfaceStage;runway:string;path:Point[];target:number;resume?:{stage:SurfaceStage;runway:string;path:Point[];target:number}}
export type AirsideState={
 vehicles:SurfaceVehicle[]; roads:Point[][]; stations:Point[]; nextInspection:number; serial:number; responded:string[];
 incident?:{flightId:string; runway:string; phase:'STANDBY'|'ATTENDING'|'TOW'|'INSPECT'; deadline:number}
}
type Field = Pick<SimState,'aircraft'|'runways'|'time'|'weather'>
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
const strip=(r:Runway,id:string)=>r.id===id||r.reciprocal===id
const at=(r:Runway,along:number,offset:number):Point=>({x:r.start.x+Math.sin(r.heading)*along+Math.cos(r.heading)*offset,y:r.start.y+Math.cos(r.heading)*along-Math.sin(r.heading)*offset})
const lateral=(r:Runway,p:Point)=>(p.x-r.start.x)*Math.cos(r.heading)-(p.y-r.start.y)*Math.sin(r.heading)
const station=(r:Runway,p:Point)=>(p.x-r.start.x)*Math.sin(r.heading)+(p.y-r.start.y)*Math.cos(r.heading)
const onStrip=(r:Runway,p:Point,pad=0)=>Math.abs(lateral(r,p))<=r.width/2+pad&&station(r,p)>-pad&&station(r,p)<r.length+pad
const protectedZone=(r:Runway,p:Point)=>onStrip(r,p,115)
const physical=(r:Runway,p:Point)=>onStrip(r,p,15)
const inbound=(a:Aircraft)=>['APPROACH','FINAL','FLARE'].includes(a.state)
const airportRunway=(r:Runway[])=>r.find(r=>r.active==='MIX'||r.active==='ARR')??r[0]
export function newAirside(runways:Runway[],enabled:boolean,facilities?:{kind:string;x:number;y:number}[]):AirsideState{
 const r=airportRunway(runways)
 const fireStations=facilities?.filter(f=>f.kind==='FIRE_GARAGE').map(f=>({x:f.x,y:f.y}))??[]
 const st=fireStations.length>=2?fireStations:[at(r,r.length*.25,305),at(r,r.length*.72,-305)]
 // Keep each station's perimeter patrol road strictly on its own side of its runway (zero runway/pier cuts).
 const roads=fireStations.length>=2
  ? st.map(p=>[{x:p.x-260,y:p.y},p,{x:p.x+260,y:p.y}])
  : st.map((p,i)=>[p,at(r,r.length*(i?.68:.29),i?-220:220),at(r,r.length*(i?.60:.38),i?-166:166)])
 return {vehicles:[],roads,stations:st,nextInspection:enabled?260:Infinity,serial:0,responded:[]}
}
export function airsideVehiclePriority(kind: 'ARFF' | 'OPS'): number {
  return kind === 'ARFF' ? 0 : 3
}

export function opsRunwayBlocked(ops:AirsideState|undefined,r:Runway):boolean{
 return !!ops&&(!!ops.incident&&ops.incident.phase!=='STANDBY'&&strip(r,ops.incident.runway)||ops.vehicles.some(v=>((v.stage==='CROSSING'&&(strip(r,v.runway)||protectedZone(r,v)))||(v.stage==='RESPONDING'&&physical(r,v)))))
}
function drive(v:SurfaceVehicle,field:Field,dt:number,log:Log){
 const p=v.path[v.target];if(!p)return true
 const d=dist(v,p),speed=v.stage==='CROSSING'?8:v.kind==='ARFF'?15:9
 const n=Math.min(speed*dt,d),q=d?{x:v.x+(p.x-v.x)*n/d,y:v.y+(p.y-v.y)*n/d}:p
 // Yield at both parked and moving aircraft; emergency crews can stop
 // just outside the casualty's envelope without touching the airframe.
 const protectedRunway=field.runways.find(r=>physical(r,q)&&!(v.stage==='CROSSING'&&strip(r,v.runway))&&!(v.stage==='RESPONDING'&&strip(r,v.runway)))
 if(protectedRunway&&!physical(protectedRunway,v)){
  if(v.kind==='ARFF'&&v.stage!=='CROSSING'&&d>0&&!physical(protectedRunway,p)){
   // Do not let a dispatch order double as runway crossing authority.
   // Continue along this service segment until clear of the strip.
   const step=5,dir={x:(p.x-v.x)/d,y:(p.y-v.y)/d}
   let clear:Point|undefined,entered=false
   for(let k=step;k<d;k+=step){
    const pt={x:v.x+k*dir.x,y:v.y+k*dir.y}
    if(physical(protectedRunway,pt))entered=true
    else if(entered){clear={x:pt.x+8*dir.x,y:pt.y+8*dir.y};break}
   }
   if(clear){
    v.resume={stage:v.stage,runway:v.runway,path:v.path,target:v.target}
    v.runway=protectedRunway.id;assign(v,'REQUEST',[clear])
    log(v.name,'Request priority crossing runway '+v.runway+'.','warning')
   }
  }
  return false
 }
 if(field.aircraft.some(a=>a.z===0&&dist(a,q)<Math.max(a.span*.54,a.length*.55)+6))return false
 v.x=q.x;v.y=q.y;if(n>=d)v.target++
 return v.target>=v.path.length
}
function roadFor(ops:AirsideState,p:Point){return ops.roads.reduce((best,r)=>dist(r.at(-1)!,p)<dist(best.at(-1)!,p)?r:best)}
function assign(v:SurfaceVehicle,stage:SurfaceStage,path:Point[]){v.stage=stage;v.path=path;v.target=0}
function clearToCross(field:Field,v:SurfaceVehicle,r:Runway){
 // Refuse a crossing that overlaps a runway reserved by an aircraft or
 // will conflict with an approach before the van can leave the strip.
 if(r.active==='CLOSED')return false
 const end=v.path.at(-1)??v, centre={x:(v.x+end.x)/2,y:(v.y+end.y)/2}, length=dist(v,end), window=length/8+20
 const strips=field.runways.filter(x=>strip(x,r.id)||protectedZone(x,centre)||protectedZone(x,end)||protectedZone(x,v))
 if(strips.some(q=>!strip(q,r.id)&&[v,centre,end].some(pt=>physical(q,pt))))return false
 return !field.aircraft.some(a=>a.state!=='HANDED_OFF'&&strips.some(x=>(a.z===0&&physical(x,a))||((strip(x,a.runway)||strip(x,a.crossRunway))&&(
  inbound(a)&&a.distance/Math.max(35,a.gs)<window||
  ['LINE_UP','TAKEOFF_ROLL','RTO','ROLLOUT','VACATING','CROSSING_RWY'].includes(a.state)||
  ['LINE_UP','TAKEOFF','CROSS_RWY'].includes(a.authority??'')||
  ['lineup','takeoff','immediate','cross'].includes(a.pending??'')
 ))))
}
type Log=(from:string,text:string,level?:'info'|'warning'|'alert'|'success')=>void
export function authorizeAirside(ops:AirsideState,field:Field,id:string,log:Log):string{
 const v=ops.vehicles.find(q=>q.id===id&&q.stage==='REQUEST')
 const r=field.runways.find(q=>q.id===v?.runway)
 if(!v||!r)return 'No pending vehicle crossing.'
 const isIncidentArff=v.kind==='ARFF'&&!!ops.incident&&ops.incident.phase!=='STANDBY'&&strip(r,ops.incident.runway)&&v.id.startsWith('fire:'+ops.incident.flightId+':')
 if(!isIncidentArff&&(opsRunwayBlocked(ops,r)||!clearToCross(field,v,r)))return 'Hold short. Aircraft or vehicles have priority.'
 v.stage='CROSSING';log('TOWER',v.name+', cross runway '+r.id+'.')
 log(v.name,'Crossing runway '+r.id+'.');return ''
}
export function tickAirside(ops:AirsideState,field:Field,log:Log,dt=.25){
 const {time,aircraft,runways}=field
 const current=ops.incident
 if(!current){
  const a=aircraft.find(q=>q.emergency&&q.state!=='HANDED_OFF'&&!ops.responded.includes(q.id))
  if(a){
   ops.responded.push(a.id);if(ops.responded.length>100)ops.responded.shift()
   const r=runways.find(r=>strip(r,a.runway))??airportRunway(runways)
   const point=a.z>0?at(r,r.length*.42,125):a
   const approach=(road:Point[],i=0)=>{
    const beside=at(r,Math.min(r.length-50,Math.max(50,station(r,point)))+i*19,lateral(r,road.at(-1)!)>=0?119:-119)
    return a.z>0||physical(r,a)?beside:{x:point.x+(i+1)*18,y:point.y-45}
   }
   const score=(road:Point[])=>{
    const route=[...road,approach(road)]
    return route.slice(1).reduce((sum,to,i)=>{
     const from=route[i],len=dist(from,to)
     let closed=0
     for(let k=0;k<=len;k+=12){
      const p=len?{x:from.x+(to.x-from.x)*k/len,y:from.y+(to.y-from.y)*k/len}:to
      if(runways.some(q=>q.active==='CLOSED'&&physical(q,p)))closed++
     }
     return sum+len+closed*1200
    },0)
   }
   const road=ops.roads.reduce((best,path)=>score(path)<score(best)?path:best),n=a.wake==='J'?4:a.wake==='H'?3:2
   for(let i=0;i<n;i++){
    const start=road[0],staging=approach(road,i)
    ops.vehicles.push({...start,id:'fire:'+a.id+':'+i,name:'Fire '+(i+1),kind:'ARFF',stage:'EN_ROUTE',runway:r.id,path:[...road.slice(1),staging],target:0})
   }
   ops.incident={flightId:a.id,runway:r.id,phase:'STANDBY',deadline:time+180}
   log('FIRE 1',a.z>0?'Emergency standby for '+a.callsign+'.':'Responding to '+a.callsign+' on the apron.','warning')
  }
 }else{
  const a=aircraft.find(q=>q.id===current.flightId),r=runways.find(r=>strip(r,current.runway)),fire=ops.vehicles.filter(v=>v.id.startsWith('fire:'+current.flightId+':'))
  if(current.phase==='STANDBY'&&r&&a?.z===0&&a.gs<1&&physical(r,a)){
   current.phase='ATTENDING';current.deadline=time+25
   for(const [i,v] of fire.entries()){
    // Stage to the side of the affected jet; never target its centre.
    const side=lateral(r,v)>=0?1:-1
    const target=at(r,station(r,a)+(i?20+i*14:0),side*(Math.max(a.span*.56,a.length*.55,r.width/2)+17))
    if(v.stage!=='REQUEST'&&v.stage!=='CROSSING')assign(v,'RESPONDING',[target])
   }
   log('FIRE 1','Operating on runway '+r.id+'; runway closed.','alert')
  }else if(current.phase==='STANDBY'&&(!a||a.z===0&&(!r||!physical(r,a))&&fire.every(v=>v.stage==='STANDBY'))){
   current.phase='INSPECT';current.deadline=time+25;current.runway=''
   log('FIRE 1','Apron incident attended; runway unaffected.')
  }else if(current.phase==='STANDBY'&&time>=current.deadline){
   if(r&&a?.z===0&&physical(r,a)){
    current.phase='ATTENDING';current.deadline=time+25
    for(const [i,v] of fire.entries()){
     const side=lateral(r,v)>=0?1:-1
     const target=at(r,station(r,a)+(i?20+i*14:0),side*(Math.max(a.span*.56,a.length*.55,r.width/2)+17))
     if(v.stage!=='REQUEST'&&v.stage!=='CROSSING'){v.resume=undefined;assign(v,'RESPONDING',[target])}
    }
    log('FIRE 1','Standby deadline reached; attending runway '+r.id+'.','warning')
   }else if(a&&a.z>0&&a.state!=='HANDED_OFF'){
    current.deadline=time+60
   }else{
    current.phase='INSPECT';current.deadline=time+25;current.runway=''
    log('FIRE 1','Standby deadline reached; clearing runway for inspection.','warning')
   }
  }else if(current.phase==='ATTENDING'&&time>=current.deadline&&(fire.length===0||fire.some(v=>v.stage==='STANDBY'))){
   current.phase='TOW';current.deadline=time+30;log('FIRE 1','Preparing aircraft removal; runway remains closed.','warning')
  }else if(current.phase==='TOW'&&time>=current.deadline&&(!a||!r||a.z>0||!physical(r,a)&&a.state!=='VACATING')){
   current.phase='INSPECT';current.deadline=time+40;log('OPS 1','Runway inspection underway.','warning')
  }else if(current.phase==='INSPECT'&&time>=current.deadline){
   if(current.runway)log('OPS 1','Inspection complete. Runway '+current.runway+' available.','success')
   for(const v of fire)assign(v,'RETURNING',[...roadFor(ops,v)].reverse())
   ops.incident=undefined
  }
 }
 if(time>=ops.nextInspection&&!ops.vehicles.some(v=>v.kind==='OPS')){
  const r=airportRunway(runways),along=r.length*.73,edge=r.width/2+45,start=at(r,along,edge+65)
  ops.vehicles.push({...start,id:'ops-'+(++ops.serial),name:'Ops 1',kind:'OPS',stage:'EN_ROUTE',runway:r.id,path:[at(r,along,edge)],target:0})
  ops.nextInspection=time+780
 }
 for(const v of ops.vehicles){
  if(v.stage==='REQUEST'||v.stage==='STANDBY'||v.stage==='INSPECTING')continue
  if(!drive(v,field,dt,log))continue
  if(v.kind==='OPS'&&v.stage==='EN_ROUTE'){
   const r=runways.find(r=>strip(r,v.runway))
   if(r){assign(v,'REQUEST',[at(r,station(r,v),-lateral(r,v))]);log(v.name,'Request cross runway '+r.id+' for surface inspection.')}
   else v.stage='RETURNING'
  }else if(v.kind==='ARFF'&&v.stage==='CROSSING'&&v.resume){
   log(v.name,'Runway '+v.runway+' vacated.');const resume=v.resume;v.resume=undefined
   v.runway=resume.runway;v.stage=resume.stage;v.path=resume.path;v.target=resume.target
  }else if(v.kind==='OPS'&&v.stage==='CROSSING'){
   const r=runways.find(q=>strip(q,v.runway));log(v.name,'Runway '+v.runway+' vacated.');assign(v,'RETURNING',r?[at(r,station(r,v),Math.sign(lateral(r,v))*190)]:[])
  }else if(v.stage!=='RETURNING')v.stage='STANDBY'
 }
 ops.vehicles=ops.vehicles.filter(v=>v.stage!=='RETURNING'||v.target<v.path.length)
}
