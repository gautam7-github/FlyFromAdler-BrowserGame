import {DEG,FT,KT,braking,glide,thresholdHeight} from './physics'
import type {Aircraft,Runway,Weather} from '../types'

/** Game-model variation, in metres; keeps flare, exit preview and touchdown in agreement. */
export function touchdownSpan(a:Pick<Aircraft,'registration'>,r:Runway,w:Weather){
 let h=0
 for(const char of a.registration)h=(Math.imul(h,31)+char.charCodeAt(0))>>>0
 const wind=Math.min(1,Math.max(0,w.gust-w.windSpeed)/12)
 return 2*thresholdHeight(r)/(glide(r)+.011)+(h%101/100-.5)*(100+22*wind)
}
export function arrivalBrake(w:Weather,night:boolean,expedited:boolean){
 const baseline=braking(w.surface,expedited)
 // Safety requests and contaminated runways override idle reverse.
 return baseline*(night&&!expedited&&w.surface==='DRY'?.88:1)
}
export function weatherSensors(w:Weather,override?:number[]){
 const rvr=override??[w.visibility,Math.round(w.visibility*.96),Math.round(w.visibility*.9)]
 return {rvr:[...rvr],lvp:w.visibility<550||w.ceiling<200||Math.min(...rvr)<366}
}
export function significantAtis(a:Weather,b:Weather){
 const turn=(b.windDir-a.windDir)*DEG
 return Math.abs(Math.atan2(Math.sin(turn),Math.cos(turn))/DEG)>=30||
 Math.abs(b.windSpeed-a.windSpeed)>=8||Math.abs(b.pressure-a.pressure)>=2||
 Math.abs(b.temperature-a.temperature)>=5||a.lvp!==b.lvp||a.vmc!==b.vmc||
 b.surface!==a.surface||Math.abs(a.ceiling-b.ceiling)>=800||Math.abs(a.visibility-b.visibility)>=2500
}
export function unstableReason(a:Pick<Aircraft,'ias'|'z'|'distance'>,nextZ:number,target:number){
 if(nextZ>1000*FT)return ''
 if(a.ias>target+25*KT||a.ias<target-18*KT||Math.abs(a.z-nextZ)>100*FT)return 'Unstable approach'
 if(nextZ<=100*FT&&a.ias>160*KT)return 'Excessive threshold speed'
 return ''
}
