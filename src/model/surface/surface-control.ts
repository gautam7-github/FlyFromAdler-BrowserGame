import {DEG,FT,clamp,delta,norm} from '../flight/physics'
import type {Aircraft,GraphEdge,Point,Runway,Weather} from '../types'

export function pushbackFacing(heading:number){
 return ['North','North-East','East','South-East','South','South-West','West','North-West'][Math.round(norm(heading/DEG)/45)%8]
}
export function taxiLimit(e:GraphEdge){
 // Cap the drawn path, never interpret a sparse graph as permission to cut across.
 const cap=e.kind==='TAXILANE'?8:e.control?11:e.kind==='TAXIWAY'?25:22
 return Math.min(cap,e.speedKt||cap)
}
export function taxiDynamics(a:Aircraft,surface:Weather['surface']){
 const freight=clamp(a.fuel/2700,0,1)
 const wide=a.wake==='J'||a.wake==='H'
 return {accel:wide?.46-.11*freight:.68-.1*freight,
   brake:(wide?1.31-.16*freight:1.55-.13*freight)*({DRY:1,DAMP:.93,WET:.81,CONTAMINATED:.67}[surface])}
}
export function blastBehind(leader:Aircraft,p:Point){
 // Only actual moving/breaking-away powered widebodies radiate; a tug does not.
 if(leader.z!==0||!(leader.wake==='H'||leader.wake==='J')||leader.authority!=='TAXI_ROUTE'&&leader.authority!=='TAKEOFF'||leader.parkingBrake&&leader.mechanical!=='BRAKE_RELEASE')return false
 if(leader.gs<=.02&&leader.mechanical!=='BRAKE_RELEASE')return false
 const dx=p.x-leader.x,dy=p.y-leader.y
 const aft=-(dx*Math.sin(leader.heading)+dy*Math.cos(leader.heading))-leader.length*.45
 const side=Math.abs(dx*Math.cos(leader.heading)-dy*Math.sin(leader.heading))
 return aft>0&&aft<250*FT&&side<12+.28*aft
}
export function declaredDistances(r:Runway,entry:number){
 const geometric=Math.max(0,r.length-Math.max(0,entry))
 const tora=Math.max(0,Math.min(geometric,r.tora-entry))
 // No surveyed stopway in the game graph: use the conservative same bound.
 return {tora,asda:tora}
}
export function takeoffLength(base:number,r:Runway,entry:number,w:Weather){
 return base*(entry>165?1.15:1)*(1+(w.temperature-15)*.002)
  *clamp(1-r.headwind*.012,.8,1.27)*({DRY:1,DAMP:1.02,WET:1.1,CONTAMINATED:1.27}[w.surface])
}
export const headingDiverges=(a:number,b:number)=>Math.abs(delta((a-b)*DEG))>=15*DEG
