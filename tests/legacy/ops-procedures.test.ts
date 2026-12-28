import {expect,it} from 'vitest'
import type {WakeEvent} from '../../src/model/flight/safety'
import {badReadback} from '../../src/model/ops/operations'
import {createPreStagedTestSimulation as createSimulation,airports,along,glide,thresholdHeight,FT,KT,NM} from '../../src/model'

it('novel procedure actions remain airport- and scenario-scoped',()=>{
 for(const airport of ['ADLER'] as const){
  const sim=createSimulation({seed:'PROCEDUR',airport,mode:'shift'})
  const a=sim.state.aircraft.find(a=>a.kind==='arrival'&&a.z>0)!
  expect(sim.command(a.id,'lahso').ok).toBe(false)
  expect(sim.command(a.id,'conditionalLineup').ok).toBe(false)
  expect(sim.command(a.id,'visual','NOT_TRAFFIC').ok).toBe(false)
  expect(sim.command(a.id,'correct').ok).toBe(false)
 }
})
it('a seeded misheard airborne heading can take effect only after the verification window expires',()=>{
 let hit=false
 for(let i=0;i<175&&!hit;i++){
  const seed='HDG'+String(i).padStart(5,'0'),sim=createSimulation({seed,mode:'sandbox',difficulty:'ranked'})
  const a=sim.state.aircraft.find(a=>a.kind==='departure')!
  if(!badReadback(sim.state.seed,a.id,1))continue
  sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
  Object.assign(a,{state:'CLIMB_OUT',z:2500*FT,gs:180*KT,ias:180*KT,tas:180*KT,x:0,y:0,assignedHeading:150})
  expect(sim.command(a.id,'heading',90).ok).toBe(true)
  for(let i=0;i<14&&a.radioStage!=='READBACK_CHECK';i++)sim.step(1)
  expect(a.radioStage).toBe('READBACK_CHECK');expect(a.readbackError).toContain('100')
  expect(a.assignedHeading).toBe(150)
  sim.step(21)
  expect(a.assignedHeading).toBe(100)
  expect(a.pending).toBeNull();expect(a.lahsoLimit).toBeUndefined()
  expect(sim.state.radio.some(m=>m.text.includes('Incorrect readback was not corrected'))).toBe(true)
  hit=true
 }
 expect(hit).toBe(true)
})
it('requires manual contact Departure in practice inside the tower area',()=>{
 const sim=createSimulation({seed:'DEPHDOFF',mode:'sandbox',difficulty:'practice'})
 const a=sim.state.aircraft.find(a=>a.kind==='departure')!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 Object.assign(a,{state:'CLIMB_OUT',z:1600*FT,gs:150*KT,ias:150*KT,tas:150*KT,x:0,y:0})
 sim.step(2)
 expect(sim.state.aircraft).toContain(a)
 expect(sim.actions(a.id)).toContain('handoff')
 expect(sim.command(a.id,'handoff').ok).toBe(true)
 sim.step(15)
 expect(sim.state.aircraft).not.toContain(a)
 expect(sim.state.radio.some(m=>m.text.includes('Contacting Departure'))).toBe(true)
})
it('seeded readback rate is approximately four percent without consuming the dynamics RNG',()=>{
 const samples=10000
 const positives=Array.from({length:samples},(_,i)=>badReadback('FIXED123','TNG123',i+1)).filter(Boolean).length
 expect(positives/samples).toBeGreaterThan(.03)
 expect(positives/samples).toBeLessThan(.05)
})

it('runs the fictional KSFO Sandbox LAHSO on connected eastbound geometry without crossing its limit',()=>{
 const sim=createSimulation({seed:'PROCEDUR',airport:'ADLER',mode:'sandbox',weather:{windSpeed:13,windDir:100}})
 const a=sim.state.aircraft.find(a=>a.kind==='arrival'&&a.state==='APPROACH')!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 expect(sim.command(a.id,'assign','10L').ok).toBe(true)
 for(let i=0;i<900&&(a.state!=='FINAL'||!sim.actions(a.id).includes('lahso'));i++)sim.step(1)
 const r=sim.state.runways.find(r=>r.id==='10L')!
 expect(sim.command(a.id,'lahso').ok).toBe(true)
 let max=0
 for(let i=0;i<295&&a.state!=='HOLD_AFTER_VACATE';i++){sim.step(1);if(a.z===0)max=Math.max(max,along(r,a))}
 expect(a.state).toBe('HOLD_AFTER_VACATE')
 expect(a.lahsoLimit).toBeDefined()
 expect(max).toBeLessThan(a.lahsoLimit!)
 expect(a.groundContactDue).toBe(true)
})

it('limits visual separation to pilot-confirmed named parallel traffic and revokes it in LVP',()=>{
 const sim=createSimulation({seed:'VISUAL01',airport:'ADLER',mode:'sandbox',weather:{windSpeed:0}})
 const [trail,lead]=sim.state.aircraft.filter(a=>a.kind==='arrival'&&a.z>0)
 sim.state.aircraft.splice(0,sim.state.aircraft.length,trail,lead);sim.state.options.traffic=0
 const put=(a:typeof trail,id:string,d:number)=>{
  const r=sim.state.runways.find(r=>r.id===id)!,v=d*NM
  Object.assign(a,{state:'FINAL',runway:id,track:r.heading,heading:r.heading,travel:r.displaced-v,distance:v,
   z:v*glide(r)+thresholdHeight(r),x:r.threshold.x-v*Math.sin(r.heading),y:r.threshold.y-v*Math.cos(r.heading),
   fms:undefined,emergency:'',priority:false})
 }
 put(trail,'28L',5.7);put(lead,'28R',4)
 expect(sim.command(trail.id,'visual','STALE-ID').ok).toBe(false)
 expect(sim.command(trail.id,'visual',lead.id).ok).toBe(true)
 expect(trail.visualTraffic).toBeUndefined()
 sim.step(12)
 expect(trail.visualTraffic).toBe(lead.id)
 put(trail,'28L',5.7);put(lead,'28R',4.45);sim.step(.25)
 expect(sim.state.stats.incidents).toHaveLength(0)
 sim.configureWeather({visibility:500,ceiling:100})
 sim.step(.25)
 expect(trail.visualTraffic).toBeUndefined()
 expect(sim.state.stats.incidents.some(x=>x.text.includes('Loss of separation'))).toBe(true)
})

it('allows ordinary Gatwick lineup behind wake, but still rejects takeoff and a physically occupied lineup',()=>{
 const sim=createSimulation({seed:'WKLU2026',airport:'ADLER',mode:'sandbox',weather:{windSpeed:0}})
 const [a,b]=sim.state.aircraft.filter(a=>a.kind==='departure')
 const r=sim.state.runways.find(r=>r.id===a.runway)!,hold=r.holds[0]
 const n=airports.ADLER.graph.nodes.find(n=>n.id===r.id+':'+hold.id)!
 Object.assign(a,{state:'HOLD_SHORT',rampStage:null,authority:null,parkingBrake:true,nodeId:n.id,edgeId:'',edgeProgress:0,runway:r.id,hold:hold.id,x:n.x,y:n.y,offset:hold.offset,gs:0})
 Object.assign(b,{state:'LINE_UP',runway:r.id,z:0})
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a,b);sim.state.options.traffic=0
 const internal=sim.state as typeof sim.state&{wakes:WakeEvent[]}
 internal.wakes.push({time:0,runway:r.id,wake:'H',heading:r.heading,low:false,source:'departure',station:1400})
 expect(sim.command(a.id,'lineup')).toMatchObject({ok:false,message:expect.stringMatching(/runway occupied/i)})
 Object.assign(b,{state:'CLIMB_OUT',travel:1500,z:130*FT,gs:150*KT,ias:150*KT,tas:150*KT})
 expect(sim.command(a.id,'lineup').ok).toBe(true)
 sim.state.aircraft.splice(1)
 for(let i=0;i<90&&(a.state!=='LINE_UP'||a.authority);i++)sim.step(1)
 expect(a.state).toBe('LINE_UP');expect(a.gs).toBe(0)
 expect(sim.command(a.id,'takeoff')).toMatchObject({ok:false,message:expect.stringMatching(/wake turbulence/i)})
})
