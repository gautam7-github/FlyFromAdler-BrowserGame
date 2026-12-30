import type {Aircraft,Runway} from '../types'
import type {SurfaceIndex} from './rails'
import {KT,along,lateral,range} from '../flight/physics'

export function exitClear(a:Aircraft,r:Runway,e:Runway['exits'][number],traffic:readonly Aircraft[],runways:readonly Runway[],surface:SurfaceIndex){
 let edge=surface.outgoing.get(r.id+':'+e.id+':out')?.find(x=>x.kind==='RWY_EXIT'&&x.runway===r.id)
 if(!edge){for(const x of surface.edges.values())if(x.kind==='RWY_EXIT'&&x.runway===r.id&&x.name===e.id){edge=x;break}}
 if(!edge||edge.maxSpan<a.span)return false
 if(runways.some(other=>Math.abs(Math.sin(other.heading-r.heading))>.5&&Math.abs(lateral(other,e.point))<210))return false
 const clear=surface.nodes.get(edge.target)!
 return !traffic.some(b=>b!==a&&b.state!=='HANDED_OFF'&&(
  b.nodeId===clear.id||b.clearanceLimitNodeId===clear.id||
  (b.z===0&&range(b,clear)<Math.max((a.span+b.span)/2+3,(a.length+b.length)/2+5))
 ))
}

// Use identical exit eligibility on short final and after touchdown. A
// congested last turnoff is not a fallback: it leaves no legal way to vacate.
export function availableExit(a:Aircraft,r:Runway,traffic:Aircraft[],runways:Runway[],surface:SurfaceIndex,
                              brake:number,station:number,limit=Infinity,rapidOnly=false,preferred?:string,preferLast=false) {
 let selected:Runway['exits'][number]|undefined
 for(const e of r.exits){
  const exitPos=along(r,e.point)
  if((preferred&&e.id!==preferred)||(rapidOnly&&!e.rapid)||exitPos>=limit)continue
  const remaining=exitPos-station
  const speed=(e.rapid?45:14)*KT
  if(remaining<=Math.max(0,(a.gs*a.gs-speed*speed)/(2*brake))+8)continue
  if(!exitClear(a,r,e,traffic,runways,surface))continue
  selected=e
  if(!preferLast&&a.emergency!=='Hydraulic fault')break
 }
 return selected
}
