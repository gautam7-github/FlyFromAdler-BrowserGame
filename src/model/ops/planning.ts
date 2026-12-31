// Schematic gameplay trajectories, not operational procedures. The arc chain
// is serializable: replays, snapshots and the chart evaluate the same curve.
import type {Aircraft,Point,Runway,Weather} from '../types'
import {DEG,FT,G,KT,NM,clamp,delta,glide,locate,perf,range,thresholdHeight,toward,trueSpeed,windTriangle} from '../flight/physics'
type Pose=Point&{h:number}
type Segment=Pose&{length:number;k:number}
export type Course={kind:'SIDESTEP'|'PATTERN'|'INTERCEPT'|'HOLD';segments:Segment[];length:number;s:number;final:number;z0:number}
const circle=2*Math.PI
const wrap=(x:number)=>((x%circle)+circle)%circle
const offset=(p:Pose,u:number,v:number)=>({x:p.x+Math.sin(p.h)*u+Math.cos(p.h)*v,y:p.y+Math.cos(p.h)*u-Math.sin(p.h)*v,h:p.h})
function sample(p:Segment,s:number):Pose{
 if(!p.k)return offset(p,s,0)
 const h=p.h+s*p.k
 return {x:p.x+(Math.cos(p.h)-Math.cos(h))/p.k,y:p.y+(Math.sin(h)-Math.sin(p.h))/p.k,h}
}
const length=(segs:Segment[])=>segs.reduce((t,l)=>t+l.length,0)
function bend(p:Pose,h:number,k:number):Segment{
 const d=wrap((h-p.h)*Math.sign(k))
 return {...p,length:(d>circle-1e-8?0:d)/Math.abs(k),k}
}
// Tangents between signed circles give all four CSC Dubins families. Do not
// interpolate a straight chord when the turning circles overlap.
function dubins(a:Pose,b:Pose,r:number){
 let best:Segment[]=[],cost=Infinity
 for(const first of [-1,1])for(const last of [-1,1]){
  const c=offset(a,0,r*first),d=offset(b,0,r*last)
  const span=range(c,d),diff=(last-first)*r
  if(span<Math.abs(diff)||span<1e-6)continue
  const h=Math.atan2(d.x-c.x,d.y-c.y)-Math.asin(diff/span)
  const one=bend(a,h,first/r),straight={...sample(one,one.length),h,k:0,length:Math.sqrt(Math.max(0,span*span-diff*diff))}
  const two=bend(sample(straight,straight.length),b.h,last/r)
  const path=[one,straight,two].filter(x=>x.length>1e-5),distance=length(path)
  if(distance<cost){best=path;cost=distance}
 }
 return best
}
export function planHoldOrbit(a:Aircraft,heading:number,radius:number,targetZ:number,turnDir:1|-1=1):Course{
 const length=2*Math.PI*radius
 const seg:Segment={x:a.x,y:a.y,h:heading,k:turnDir/radius,length}
 return {kind:'HOLD',segments:[seg],length,s:0,final:0,z0:targetZ}
}
export function planCourse(a:Aircraft,from:Runway|undefined,to:Runway,w:Weather,opts?:{requestedFafM?:number}):Course{
 const start={x:a.x,y:a.y,h:a.track}
 const ahead=(to.threshold.x-a.x)*Math.sin(to.heading)+(to.threshold.y-a.y)*Math.cos(to.heading)
 const parallel=!!from&&Math.abs(delta(from.heading-to.heading))<.06&&from.id!==to.id
 const direct=a.state!=='GO_AROUND'&&(!from?ahead>2.5*NM&&Math.abs(delta(a.track-to.heading))<=135*DEG:Math.abs(delta(a.track-to.heading))<=45*DEG&&ahead>2*NM)
 const kind=parallel&&direct?'SIDESTEP':direct?'INTERCEPT':'PATTERN'
 const nominalKt=clamp(perf[a.type].vapp/KT+45,85,190)
 const v=Math.max(a.gs,(nominalKt+w.windSpeed+12)*KT)
 const r=Math.max(750,v*v/(G*Math.tan(25*DEG)))
 const baseFaf=kind==='SIDESTEP'?Math.max(1.0*NM,Math.min(8.4*NM,ahead-1.45*NM)):kind==='INTERCEPT'?clamp(ahead-1.7*NM,1*NM,8.5*NM):6.0*NM
 const faf=opts?.requestedFafM!==undefined?clamp(Math.max(baseFaf,opts.requestedFafM),1.0*NM,12.5*NM):baseFaf
 const fix={...locate(to,to.displaced-faf),h:to.heading}
 let segments:Segment[]=[]
 if(kind==='PATTERN'){
  let best=Infinity
  // Fly a compact parallel downwind, quarter turns and straight base.
  for(const side of [-1,1]){
   const base=1.25*NM,width=2*r+base
   const legLen=Math.max(1.5*NM,faf-3.2*NM)
   const entry={...offset(fix,legLen,side*width),h:fix.h+Math.PI}
   const lead=dubins(start,entry,r)
   const path=[...lead,{...entry,k:0,length:legLen}]
   const add=(k:number,length:number)=>{
    const last=path.at(-1)!
    path.push({...sample(last,last.length),k,length})
   }
   add(side/r,Math.PI*r/2);add(0,base);add(side/r,Math.PI*r/2)
   if(length(path)<best){segments=path;best=length(path)}
  }
 }else segments=dubins(start,fix,r)
 return {kind,segments,s:0,length:length(segments),final:faf,z0:a.z}
}
function pointAt(course:Course,s:number){
 for(const seg of course.segments){
  if(s<=seg.length)return {...sample(seg,s),k:seg.k}
  s-=seg.length
 }
 const seg=course.segments.at(-1)!
 return {...sample(seg,seg.length),k:seg.k}
}
export function coursePoints(a:Aircraft,r:Runway|undefined,c?:Course){
 const points:Point[]=[{x:a.x,y:a.y}]
 if(c){
  for(let i=c.s+210;i<c.length;i+=210){const p=pointAt(c,i);points.push({x:p.x,y:p.y})}
  if(r&&c.kind!=='HOLD')points.push(locate(r,r.displaced-c.final))
 }
 if(r&&c?.kind!=='HOLD')points.push(r.threshold)
 return points
}
export function advanceCourse(a:Aircraft,c:Course,r:Runway|undefined,w:Weather,variation:number,elev:number,dt:number){
 if(c.kind==='HOLD'||!r){
  const so=(a as Aircraft&{speedOverride?:number}).speedOverride
  const nominal=clamp(perf[a.type].vapp/KT+35,85,195)
  const speed=so===1&&a.speedTarget>0?a.speedTarget:so===2?Math.round(perf[a.type].vapp/KT):nominal
  const targetIas=speed*KT
  a.ias=toward(a.ias,targetIas,(a.ias<targetIas?.85:1.25)*dt)
  a.tas=trueSpeed(a.ias,a.z+elev,w.temperature)
  const pose=pointAt(c,c.s),wind=windTriangle(a.tas,pose.h,(w.windDir+variation)*DEG,w.windSpeed*KT)
  a.gs=Math.max(20,wind.gs)
  c.s=c.kind==='HOLD'?(c.s+a.gs*dt)%c.length:Math.min(c.length,c.s+a.gs*dt)
  const next=pointAt(c,c.s)
  a.heading=wind.heading;a.track=next.h;a.x=next.x;a.y=next.y
  a.bank=toward(a.bank,Math.atan(next.k*a.gs*a.gs/G),10*DEG*dt)
  a.distance=c.kind==='HOLD'?Math.hypot(a.x,a.y):Math.hypot(a.x,a.y)+Math.max(0,c.length-c.s)
  const targetZ=a.assignedAltitude!==undefined?a.assignedAltitude*FT:c.z0
  const old=a.z
  a.z=toward(a.z,targetZ,(600*FT/60)*dt)
  a.pitch=toward(a.pitch,Math.atan2(a.z-old,Math.max(1,a.gs*dt)),3*DEG*dt)
  return c.kind==='HOLD'?false:c.s>=c.length-1e-6
 }
 const remaining=c.length-c.s
 const finalZ=c.final*glide(r)+thresholdHeight(r)
 const finalSpeed=clamp(perf[a.type].vapp/KT+5+Math.max(0,(c.final+remaining)/NM-3)*5,perf[a.type].vapp/KT+5,185)
 const patternBlend=c.kind==='PATTERN'?(()=>{const t=clamp((remaining/NM-2)/3,0,1);return t*t*(3-2*t)})():0
 const nominalSpeed=finalSpeed+(190-finalSpeed)*patternBlend
 const so=(a as Aircraft&{speedOverride?:number}).speedOverride
 const distNm=(c.final+remaining)/NM
 const speed=distNm<4?nominalSpeed:so===1&&a.speedTarget>0?a.speedTarget:so===2?Math.round(perf[a.type].vapp/KT):nominalSpeed
 const targetIas=speed*KT
 a.ias=toward(a.ias,targetIas,(a.ias<targetIas?.85:1.25)*dt)
 a.tas=trueSpeed(a.ias,a.z+elev,w.temperature)
 const pose=pointAt(c,c.s),wind=windTriangle(a.tas,pose.h,(w.windDir+variation)*DEG,w.windSpeed*KT)
 a.gs=Math.max(25,wind.gs)
 c.s=Math.min(c.length,c.s+a.gs*dt)
 const next=pointAt(c,c.s)
 const remAfter=Math.max(0,c.length-c.s)
 // Smoothly align bank and track with runway centerline over the final 0.4 NM so handoff never snaps.
 const alignBlend=clamp(1-remAfter/(0.4*NM),0,1)
 const smoothAlign=alignBlend*alignBlend*(3-2*alignBlend)
 const desiredTrack=next.h+delta(r.heading-next.h)*smoothAlign
 const desiredBank=clamp(Math.atan(next.k*a.gs*a.gs/G),-30*DEG,30*DEG)*(1-smoothAlign)
 const outWind=windTriangle(a.tas,desiredTrack,(w.windDir+variation)*DEG,w.windSpeed*KT)
 a.heading=outWind.heading;a.track=desiredTrack;a.x=next.x;a.y=next.y
 a.bank=toward(a.bank,desiredBank,10*DEG*dt)
 a.distance=remAfter+c.final
 // Maintain 3,000 ft on downwind/pattern legs so re-vectoring traffic stays
 // vertically separated (>= 1,000 ft) above aircraft on lower final approach.
 const defaultTarget=c.kind==='PATTERN'&&remAfter>2.2*NM?Math.max(3000*FT,finalZ):finalZ
 const holdAlt=a.assignedAltitude!==undefined&&a.distance>=4*NM
 const target=holdAlt?a.assignedAltitude!*FT:defaultTarget
 const vs=clamp((target-a.z)/Math.max(.01,Math.max(remAfter,1)/a.gs),-1500*FT/60,1400*FT/60)
 // Descend toward the pattern altitude before turning base, then capture
 // the localizer from level flight. No step changes to position or altitude.
 const rate=(c.kind==='PATTERN'||holdAlt)&&Math.abs(target-a.z)>FT?Math.sign(vs)*Math.max(Math.abs(vs),600*FT/60):vs
 const old=a.z
 a.z=toward(a.z,target,Math.abs(rate)*dt)
 a.pitch=toward(a.pitch,Math.atan2(a.z-old,Math.max(1,a.gs*dt)),3*DEG*dt)
 return c.s>=c.length-1e-6
}
export function runwayVeto(a:Aircraft,r:Runway,from:Runway|undefined,w:Weather){
 const flight=a.kind==='arrival',name=r.id.replace(/^0/,'').replace('L',' Left').replace('R',' Right')
 const reason='Unable Runway '+name+', '
 const required=perf[a.type].required
 if(r.active==='CLOSED')return reason+'runway closed.'
 if(flight?r.lda<required*.88:r.tora<required||r.length-r.holds[0].offset-70<required){
  return reason+'insufficient '+(flight?'landing':'takeoff')+' distance.'
 }
 const maxTailwind=w.surface==='DRY'?15:10
 if(r.headwind< -maxTailwind)return reason+'tailwind '+Math.round(-r.headwind)+' knots (limit '+maxTailwind+' kt).'
 if(Math.abs(r.crosswind)>perf[a.type].limit)return reason+'crosswind exceeds limits.'
 if(flight&&a.state==='GO_AROUND'){
  // The distance field during a missed approach still describes the old
  // final. Only the climb/spool gate applies before accepting new vectors.
  return a.mechanical==='GA_SPOOL'||a.z<1000*FT?reason+'establish the go-around climb first.':''
 }
 if(flight&&from&&from.id!==r.id){
  const parallel=Math.abs(delta(from.heading-r.heading))<.06
  if(parallel&&w.vmc?a.distance<2.5*NM:a.distance<3*NM||a.z<1000*FT)
   return reason+'too late to re-course. Go around first.'
 }
 return ''
}
