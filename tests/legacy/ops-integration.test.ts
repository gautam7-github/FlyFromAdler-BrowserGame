import {expect,it} from 'vitest'
import {createPreStagedTestSimulation as createSimulation,FT,KT,NM,along,airports,graphIndex,glide,thresholdHeight} from '../../src/model'
import {badReadback} from '../../src/model/ops/operations'
import type {Aircraft,Simulation} from '../../src/model'

function until(sim:Simulation,predicate:()=>boolean,seconds:number,step=.25){
 for(let elapsed=0;elapsed<seconds&&!predicate();elapsed+=step)sim.step(step)
 expect(predicate()).toBe(true)
}
function atHold(){
 const sim=createSimulation({airport:'ADLER',mode:'sandbox',seed:'ACTHOLD1',weather:{windSpeed:0}})
 const hold=sim.state.aircraft.find(a=>sim.actions(a.id).includes('pushback'))!
 const lead=sim.state.aircraft.find(a=>a.state==='FINAL')!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,hold);sim.state.options.traffic=0
 expect(sim.command(hold.id,'pushback').ok).toBe(true)
 until(sim,()=>hold.state==='READY_TO_TAXI',120)
 expect(sim.command(hold.id,'taxi','B1').ok).toBe(true)
 until(sim,()=>hold.state==='HOLD_SHORT',900)
 const runway=sim.state.runways.find(r=>r.id===hold.runway)!
 const place=(station:number)=>Object.assign(lead,{
  x:runway.start.x+Math.sin(runway.heading)*station,y:runway.start.y+Math.cos(runway.heading)*station,
  travel:station,distance:runway.displaced-station,
  heading:runway.heading,track:runway.heading
 })
 Object.assign(lead,{runway:runway.id,state:'FINAL',z:2*NM*glide(runway)+thresholdHeight(runway),gs:135*KT,cleared:true,fuel:1800})
 place(runway.displaced-2*NM)
 sim.state.aircraft.push(lead)
 return {sim,hold,lead,runway,place}
}
it('uses the named first arrival and local entry, not only runway threshold, for conditional lineup',()=>{
 const {sim,hold,lead,runway,place}=atHold()
 expect(sim.actions(hold.id)).toContain('conditionalLineup')
 expect(sim.command(hold.id,'conditionalLineup',lead.id+'-retired').ok).toBe(false)
 expect(sim.command(hold.id,'conditionalLineup',lead.id).ok).toBe(true)
 until(sim,()=>hold.conditional?.ready===true,14)
 const g=graphIndex(airports.ADLER.graph)
 const edge=g.edges.get(hold.conditional!.edge)!
 const entry=along(runway,g.nodes.get(edge.target)!)
 expect(entry).toBeGreaterThanOrEqual(runway.displaced)
 place(runway.displaced+1)
 Object.assign(lead,{z:0,gs:0,state:'HOLD_AFTER_VACATE',authority:null})
 sim.step(1)
 expect(hold.state).toBe('HOLD_SHORT')
 expect(hold.authority).toBeNull()
 place(entry+lead.length/2+5)
 until(sim,()=>hold.state==='LINE_UP',5)
 expect(hold.conditional).toBeUndefined()
})
it('cancels a conditional lineup on missed approach with no ground movement',()=>{
 const {sim,hold,lead}=atHold()
 expect(sim.command(hold.id,'conditionalLineup',lead.id).ok).toBe(true)
 until(sim,()=>hold.conditional?.ready===true,14)
 Object.assign(lead,{state:'GO_AROUND',z:1800*FT,since:sim.state.time})
 sim.step(1)
 expect(hold.state).toBe('HOLD_SHORT')
 expect(hold.authority).toBeNull()
 expect(hold.conditional).toBeUndefined()
})
function attemptedLanding(){
 for(let i=0;i<200;i++){
  const seed='ERR'+String(i).padStart(5,'0')
  const sim=createSimulation({airport:'ADLER',mode:'sandbox',difficulty:'ranked',seed})
  const a=sim.state.aircraft.find(a=>a.state==='FINAL')!
  if(!a||!badReadback(seed,a.id,1))continue
  sim.state.aircraft.splice(0,sim.state.aircraft.length,a)
  sim.state.options.traffic=0
  if(!sim.command(a.id,'land').ok)continue
  return {sim,id:a.id}
 }
 throw Error('No deterministic wrong-readback seed accepted')
}
const flight=(s:Simulation,id:string):Aircraft=>s.state.aircraft.find(a=>a.id===id)!
it('blocks the landing on an erroneous runway readback until Correct repeats a valid clearance',()=>{
 const {sim,id}=attemptedLanding()
 until(sim,()=>sim.actions(id).includes('correct'),15)
 expect(flight(sim,id).readbackError).toMatch(/runway/i)
 expect(flight(sim,id).authority).toBeNull()
 expect(flight(sim,id).cleared).toBe(false)
 expect(sim.command(id,'correct').ok).toBe(true)
 until(sim,()=>flight(sim,id).cleared,15)
 expect(flight(sim,id).authority).toBe('LAND')
 expect(flight(sim,id).readbackError).toBeUndefined()
})

it('expires an unverified wrong runway readback without granting original authority',()=>{
 const {sim,id}=attemptedLanding()
 until(sim,()=>sim.actions(id).includes('sayagain'),15)
 expect(flight(sim,id).radioUntil-sim.state.time).toBeGreaterThan(0)
 until(sim,()=>!flight(sim,id).pending,30)
 expect(flight(sim,id).authority).toBeNull()
 expect(flight(sim,id).cleared).toBe(false)
 expect(sim.command(id,'correct').ok).toBe(false)
})

it('repeats the heard mismatch deterministically after a rewind',()=>{
 const {sim,id}=attemptedLanding()
 until(sim,()=>sim.actions(id).includes('sayagain'),15)
 const first=flight(sim,id).readbackError
 const time=sim.state.time
 expect(sim.rewind()).toBe(true)
 expect(sim.state.time).toBeLessThan(time)
 if(!flight(sim,id).pending)expect(sim.command(id,'land').ok).toBe(true)
 until(sim,()=>sim.actions(id).includes('sayagain'),15)
 expect(flight(sim,id).readbackError).toBe(first)
})

it('allows a stationary lineup under the departure wake timer but refuses takeoff',()=>{
 const {sim,hold,lead,runway}=atHold()
 sim.state.aircraft.splice(sim.state.aircraft.indexOf(lead),1)
 Object.assign(hold,{wake:'M'})
 const s=sim.state as typeof sim.state & {wakes:{time:number;runway:string;wake:string;heading:number;low:boolean;source:string}[]}
 s.wakes.push({time:s.time,runway:runway.id,wake:'J',heading:runway.heading,low:false,source:'departure'})
 expect(sim.command(hold.id,'lineup').ok).toBe(true)
 until(sim,()=>hold.state==='LINE_UP',20)
 expect(runway.wake).toBeGreaterThan(30)
 const rejected=sim.command(hold.id,'takeoff')
 expect(rejected.ok).toBe(false)
 expect(rejected.message).toMatch(/wake/i)
 expect(hold.cleared).toBe(false)
 expect(hold.authority).toBe('LINE_UP')
})

it('completes the fictional Gatwick conditional crossing via the actual ground rail',()=>{
 const options={airport:'ADLER',mode:'sandbox',conditionalDrill:true,seed:'CROSS101'} as const
 const sim=createSimulation(options)
 const lead=sim.state.aircraft.find(a=>a.callsign==='HRP1550')!,cross=sim.state.aircraft.find(a=>a.callsign==='ALB2598')!
 expect(cross).toMatchObject({state:'HOLD_SHORT',nodeId:'26L:DRILL:CROSS',gs:0})
 expect(sim.command(lead.id,'land').ok).toBe(true)
 until(sim,()=>lead.cleared,18)
 expect(sim.command(cross.id,'conditionalCross',lead.id).ok).toBe(true)
 until(sim,()=>cross.conditional?.ready===true,18)
 expect(cross.state).toBe('HOLD_SHORT')
 expect(cross.authority).toBeNull()
 until(sim,()=>sim.state.stats.crossings===1,220)
 expect(cross.nodeId).toBe('26L:DRILL:CLEAR')
 expect(sim.state.stats.incidents.some(i=>i.text==='Runway incursion')).toBe(false)
 for(const patch of [{mode:'shift'} as const,{airport:'ADLER'} as const,{night:true} as const]){
  const other=createSimulation({...options,...patch})
  expect(other.state.aircraft.some(a=>a.nodeId==='26L:DRILL:CROSS')).toBe(false)
 }
})
