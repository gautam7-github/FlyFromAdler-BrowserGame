import {validateAirport,type AirportData} from './validate'
import {airports,createSimulation,type Airport} from '../../model'
const originals={...airports}
export const original=(id:Airport)=>originals[id]
export const modified=(id:Airport)=>airports[id]!==originals[id]
export function resetLayout(id:Airport){ Object.assign(airports,{[id]:originals[id]}) }
export function installLayout(id:Airport,source:string){
 if(source.length>1_048_576)throw Error('Maximum file size is 1 MiB.')
 const parsed=JSON.parse(source,(k,v)=>{
  if(['__proto__','prototype','constructor'].includes(k))throw Error('Unexpected field.')
  if(typeof v==='number'&&(!Number.isFinite(v)||Math.abs(v)>100000))throw Error('Value outside supported layout range.')
  if(typeof v==='string'&&(v.length>100||/[\x00-\x1f<>]/.test(v)))throw Error('Invalid label.')
  return v
 }) as AirportData
 if(parsed?.id!==id||!Array.isArray(parsed?.graph?.nodes)||!Array.isArray(parsed.graph.edges)||!Array.isArray(parsed.strips))throw Error('Expected a '+id+' airport.json profile.')
 if(parsed.graph.nodes.length>900||parsed.graph.edges.length>1500||parsed.graph.edges.some(e=>typeof e.name!=='string'||e.length>10000))throw Error('Invalid or oversized graph.')
 if(parsed.strips.length!==originals[id].strips.length||parsed.strips.some((pair,i)=>!Array.isArray(pair)||pair.length!==2||pair.some((r,j)=>r.id!==originals[id].strips[i][j].id||r.exits.length<1||r.holds.length<1||r.exits.length>24||r.holds.length>24)))throw Error('Preserve runway order, identifiers and entry/exit points.')
 if(parsed.graph.nodes.filter(n=>n.kind==='STAND').length<12)throw Error('Not enough stands to initialise this profile.')
 const errors=validateAirport(parsed)
 if(errors.length)throw Error(errors[0].slice(0,160))
 const previous=airports[id]
 Object.assign(airports,{[id]:parsed})
 try{
  for(const preset of ['calm','front'] as const){
   const s=createSimulation({airport:id,preset,seed:'LAYOUT01'},{benchmark:true})
   if(s.state.aircraft.length!==0)throw Error('Airport did not start empty.')
   // Cold sessions have no samples at t=0. Validate through the first
   // normal admission attempt, allowing only a genuine runway-change wait.
   s.step(9)
   if((!s.state.changeRequired&&!s.state.aircraft.length)||
      !s.state.aircraft.every(a=>a.z>0&&a.kind==='arrival'&&[a.x,a.y,a.z,a.heading].every(Number.isFinite)))
    throw Error('Invalid arrival positions.')
  }
 }catch{Object.assign(airports,{[id]:previous});throw Error('Layout incompatible with '+id+' procedures.')}
}
