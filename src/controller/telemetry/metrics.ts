import type {Movement} from '../../model/types'
type Payload={history:Movement[];separations:number[];time:number}
export function summarize({history,separations:values,time}:Payload){
 const bins=[0,0,0,0,0,0],separations=[0,0,0,0]
 for(const m of history)bins[Math.min(5,Math.floor(m.time*6/Math.max(1,time)))]++
 for(const v of values)separations[Math.min(3,Math.max(0,Math.floor(v)-2))]++
 const rot=['L','M','H','J'].map(k=>{
  const ms=history.filter(m=>m.wake===k)
  return {wake:k,seconds:ms.length?Math.round(ms.reduce((total,m)=>total+m.rot,0)/ms.length):null}
 })
 return {bins,separations,rot}
}
