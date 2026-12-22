import {graphIndex} from '../surface/rails'
import type {SurfaceGraph} from '../types'
import type {Airport,Runway,Point,Wake,Surface,Weather,Options} from '../types'
import { airportDatasets, getAirport } from '../airports'
import fleet from '../data/aircraft.json'
export const NM=1852, KT=NM/3600, FT=.3048, DEG=Math.PI/180, G=9.80665
export const clamp=(x:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,x))
export const norm=(x:number)=>((x%360)+360)%360
export const delta=(x:number)=>Math.atan2(Math.sin(x),Math.cos(x))
export const toward=(x:number,to:number,d:number)=>x+clamp(to-x,-d,d)
export const airports = airportDatasets
export function toENU(airport:Airport,lat:number,lon:number){
 const a=getAirport(airport).data.arp
 return {x:6378137*(lon-a.lon)*DEG*Math.cos(a.lat*DEG),y:6378137*(lat-a.lat)*DEG}
}
export function makeRunways(airport:Airport,reversed=false,maintenance=false):Runway[]{
 const mod=getAirport(airport)
 const roles=mod.resolveRunwayRoles(reversed,maintenance)
 return mod.data.strips.map((pair,i)=>{
  const r=pair[reversed?1:0] ?? pair[0]
  const active=roles[i] ?? 'MIX'
  return {...structuredClone(r),heading:r.trueDeg*DEG,active,status:active==='CLOSED'?'CLOSED':'FREE',wake:0,headwind:0,crosswind:0}
 })
}
export const perf=Object.fromEntries(Object.entries(fleet).map(([type,arr])=>{
 const [,span,length,vapp,v1,vr,v2,climb,required,limit]=arr as [Wake,...number[]]
 return [type,{wake:arr[0] as Wake,span,length,vapp:vapp*KT,v1:v1*KT,vr:vr*KT,v2:v2*KT,climb:climb*FT/60,required,limit}]
}))
export const range=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
export function locate(r:Runway,t:number,u=0):Point {
 const x=Math.sin(r.heading),y=Math.cos(r.heading)
 return {x:r.start.x+t*x+u*y,y:r.start.y+t*y-u*x}
}
export const along=(r:Runway,p:Point)=>(p.x-r.start.x)*Math.sin(r.heading)+(p.y-r.start.y)*Math.cos(r.heading)
export const lateral=(r:Runway,p:Point)=>(p.x-r.start.x)*Math.cos(r.heading)-(p.y-r.start.y)*Math.sin(r.heading)
export function densityRatio(height:number,temp=15){
 const t=Math.max(200,288.15-.0065*height)
 return Math.pow(t/288.15,4.25588)*288.15/(273.15+temp)
}
export const trueSpeed=(ias:number,height:number,temp=15)=>ias/Math.sqrt(densityRatio(height,temp))
export function windTriangle(tas:number,track:number,from:number,speed:number){
 const w=from-track,cross=speed*Math.sin(w)
 return {heading:track+Math.asin(clamp(cross/Math.max(.001,tas),-1,1)),gs:Math.sqrt(Math.max(0,tas*tas-cross*cross))-speed*Math.cos(w)}
}
export const turnRadius=(tas:number,bank:number)=>tas*tas/(G*Math.tan(bank))
export const canAbort=(ias:number,v1:number)=>ias<v1
export const braking=(surface:Surface,max=false)=>({DRY:max?3.8:2.8,DAMP:max?3.3:2.5,WET:max?2.7:2,CONTAMINATED:max?2:1.5}[surface])
export function wakeDistance(leader:Wake,follower:Wake,reduced=false,lvp=false){
 const base=reduced?2.5:3
 const n=leader==='J'?({J:base,H:6,M:7,L:8}[follower]):leader==='H'?({J:base,H:4,M:5,L:6}[follower]):leader==='M'&&follower==='L'?5:base
 return Math.max(n,lvp?6:0)
}
export function wakeTime(leader:Wake,follower:Wake,intersection=false){
 if(leader==='J')return follower==='J'?0:follower==='H'?120:180
 if(leader==='H'&&(follower==='M'||follower==='L'))return intersection?180:120
 return 0
}
export const landAfterAllowed=(_apt:Airport,w:Weather,night:boolean,roll:number)=>!night&&w.vmc&&!w.lvp&&roll>=1500
export const glide=(r:Runway & {ils?:{glide?:number}})=>Math.tan(DEG*(r.ils?.glide??3))
export const thresholdHeight=(_r:Runway)=>FT*50
export const weatherDefaults=(o:Options):Weather=>{
 const fog=o.preset==='fog',cross=o.preset==='crosswind'
 return {windDir:cross?190:260,windSpeed:cross?20:fog?4:11,gust:cross?29:0,
 visibility:fog?450:9999,ceiling:fog?160:5200,temperature:13,pressure:1013,
 surface:fog?'DAMP':'DRY',lvp:fog,vmc:!fog,atis:'A',metar:'',rvr:[],shear:0,...o.weather}
}
export const pad=(n:number,k=2)=>Math.round(n).toString().padStart(k,'0')
export function metar(airport:Airport,w:Weather,zulu:number){
 const vis=pad(Math.min(w.visibility,9999),4)
 const temp=(x:number)=>(x<0?'M':'')+pad(Math.abs(x))
 return airport+' 14'+pad(Math.floor(zulu/3600))+pad(Math.floor(zulu/60)%60)+'Z '+pad(w.windDir||360,3)+pad(w.windSpeed)+(w.gust>w.windSpeed?'G'+pad(w.gust):'')+'KT '+vis+' '+(w.lvp?'FG ':w.surface==='WET'?'RA ':w.surface==='CONTAMINATED'?'+RA ':'')+(w.ceiling<3500?'OVC':'FEW')+pad(w.ceiling/100,3)+' '+temp(w.temperature)+'/'+temp(w.temperature-(w.lvp?1:5))+' Q'+pad(w.pressure,4)
}
// Legacy geometric route query now shares the movement graph and arc sampler.
export function taxiPath(apt:Airport,start:string,end:string,span:number):Point[]{
 const graph=graphIndex(getAirport(apt).data.graph as SurfaceGraph)
 const path=graph.route(start,end,span)
 if(!path)return []
 return graph.points(path).map(({x,y})=>({x,y}))
}
