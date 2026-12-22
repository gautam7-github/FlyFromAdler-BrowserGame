/** Replayable virtual anemometer: 5-second mean-wind samples over up to 2 minutes. */
import type { Weather } from '../types'

export interface WindObservation { at:number; east:number; north:number }
const DEG = Math.PI / 180
const windowSeconds = 120

export function sampleWind(samples:WindObservation[], time:number, weather:Pick<Weather,'windDir'|'windSpeed'>) {
 const radians=weather.windDir*DEG
 const point={at:time,east:Math.sin(radians)*weather.windSpeed,north:Math.cos(radians)*weather.windSpeed}
 if(samples.at(-1)?.at===time) samples[samples.length-1]=point
 else samples.push(point)
 while(samples.length>1 && time-samples[0]!.at>windowSeconds) samples.shift()
}
export function averageWind(samples:readonly WindObservation[], time:number) {
 const window=samples.filter(s=>s.at<=time&&s.at>=time-windowSeconds)
 if(!window.length)return null
 const east=window.reduce((total,s)=>total+s.east,0)/window.length
 const north=window.reduce((total,s)=>total+s.north,0)/window.length
 const speed=Math.hypot(east,north)
 return {speed, direction:speed<.5?null:(Math.atan2(east,north)/DEG+360)%360,
   seconds:Math.round(window.at(-1)!.at-window[0]!.at)}
}
