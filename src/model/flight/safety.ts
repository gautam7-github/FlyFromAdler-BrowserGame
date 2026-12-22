import {FT,along,lateral,wakeTime} from './physics'
import type {Aircraft,Point,Runway,Wake} from '../types'

const isHeavy=(wake:Wake)=>wake==='H'||wake==='J'
const cross=(a:Point,b:Point)=>a.x*b.y-a.y*b.x

export function runwayIntersection(a:Runway,b:Runway){
 const u={x:a.end.x-a.start.x,y:a.end.y-a.start.y},v={x:b.end.x-b.start.x,y:b.end.y-b.start.y}
 const d=cross(u,v)
 if(Math.abs(d)<1)return
 const q={x:b.start.x-a.start.x,y:b.start.y-a.start.y}
 const t=cross(q,v)/d,w=cross(q,u)/d
 if(t<0||t>1||w<0||w>1)return
 return {x:a.start.x+t*u.x,y:a.start.y+t*u.y}
}
export type WakeEvent={time:number;runway:string;wake:Wake;heading:number;low:boolean;source?:'departure'|'arrival'|'low';station?:number}
export function wakeHold(events:readonly WakeEvent[],runways:readonly Runway[],r:Runway,follower:Wake,entry:number,now:number){
 let wait=0
 for(const e of events){
  const source=e.source??(e.low?'low':'departure')
  const same=e.runway===r.id||e.runway===r.reciprocal
  const leader=runways.find(rr=>rr.id===e.runway)??runways.find(rr=>rr.reciprocal===e.runway)
  let shared= same?undefined:leader&&runwayIntersection(r,leader)
  if(shared&&along(r,shared)<entry-20)shared=undefined
  if(shared&&source==='departure'&&e.station!==undefined&&leader){
   const station=leader.id===e.runway?along(leader,shared):leader.length-along(leader,shared)
   if(station<e.station-30)shared=undefined
  }
  if(!same&&!shared)continue
  const intermediate=entry>165
  const stronger=isHeavy(e.wake)&&!isHeavy(follower)
  const delay=source==='departure'?wakeTime(e.wake,follower,intermediate||!!shared):
    stronger?(intermediate||shared?180:120):e.wake==='J'&&follower==='H'?120:0
  wait=Math.max(wait,delay-(now-e.time))
 }
 return wait
}

type Box={x:number;y:number;u:Point;v:Point;length:number;width:number}
// A two-box silhouette (fuselage and swept-wing envelope) avoids a wingspan-
// sized circle swallowing the empty fore/aft corners of neighbouring stands.
function footprint(a:Aircraft):Box[]{
 const u={x:Math.sin(a.heading),y:Math.cos(a.heading)},v={x:u.y,y:-u.x}
 const box=(offset:number,length:number,width:number)=>({x:a.x+u.x*offset,y:a.y+u.y*offset,u,v,length,width})
 return [box(0,a.length*.49,a.span*.09),box(-a.length*.085,a.length*.16,a.span*.48),box(-a.length*.38,a.length*.085,a.span*.18)]
}
function overlap(a:Box,b:Box){
 const dx=a.x-b.x,dy=a.y-b.y
 for(const p of [a.u,a.v,b.u,b.v]){
  const radius=(q:Box)=>q.length*Math.abs(p.x*q.u.x+p.y*q.u.y)+q.width*Math.abs(p.x*q.v.x+p.y*q.v.y)
  if(Math.abs(dx*p.x+dy*p.y)>=radius(a)+radius(b))return false
 }
 return true
}
export function physicalOverlap(a:Aircraft,b:Aircraft){
 if(Math.abs(a.z-b.z)>=4)return false
 const max=(Math.max(a.span,a.length)+Math.max(b.span,b.length))*.72
 if(Math.abs(a.x-b.x)>max||Math.abs(a.y-b.y)>max)return false
 const pair=footprint(b)
 return footprint(a).some(p=>pair.some(q=>overlap(p,q)))
}

export function independentFinals(a:Aircraft,b:Aircraft,r:Runway,t:Runway){
 // Only established final corridors on distinct *parallel* strips qualify
 // for the game's closely spaced parallel minima, not crossing/departing orbits.
 return r.id!==t.id&&r.id!==t.reciprocal&&Math.cos(r.heading-t.heading)>.98
  &&Math.abs(lateral(r,t.threshold))>120&&Math.abs(lateral(r,a))<120&&Math.abs(lateral(t,b))<120
  &&Math.cos(a.track-r.heading)>.94&&Math.cos(b.track-t.heading)>.94
}
export const towerAirborne=(a:Aircraft)=>a.z>0&&(a.z>=80*FT||['CLIMB_OUT','GO_AROUND','FLARE'].includes(a.state))
