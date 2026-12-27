import {describe,it,expect} from 'vitest'
import {createPreStagedTestSimulation as createSimulation, KT, FT, NM, airports, perf} from '../../src/model/index'
import type {Aircraft, Simulation} from '../../src/model/types'

const seed='GATE0042'
function prepare(){
 const sim=createSimulation({airport:'ALDER',mode:'sandbox',seed,weather:{windSpeed:0}})
 sim.state.options.traffic=0
 return sim
}
function wait(sim:Simulation,cond:()=>boolean,max=150,dt=.05){
 for(let i=0;i<max/dt&&!cond();i++)sim.step(dt)
 expect(cond(),'Timed out at '+sim.state.time).toBe(true)
}
function isolatedPush(heavy=false){
 const sim=prepare(),a=sim.state.aircraft[0]
 sim.state.aircraft.splice(1)
 if(heavy){
  // Force the largest stand and a heavy aircraft so the test does not rely
  // on a lucky traffic mixture. The simulator must select the correct arc.
  const n=airports.ALDER.graph.nodes.find(n=>n.kind==='STAND'&&n.maxCode==='F')!
  Object.assign(a,{type:'B77W',wake:'H',span:perf.B77W.span,length:perf.B77W.length,
   x:n.x,y:n.y,heading:n.heading,track:n.heading,stand:n.id,nodeId:n.id})
 }
 expect(sim.command(a.id,'pushback').ok).toBe(true)
 return {sim,a}
}
describe('FRAGO-02 radio and mechanical gates',()=>{
 it('times all four phases before changing physics and rejects duplicate transmissions',()=>{
  const {sim,a}=isolatedPush()
  expect(sim.command(a.id,'pushback').ok).toBe(false)
  const stamps=new Map<string,number>(),start=[a.x,a.y]
  for(let i=0;i<480&&a.pending;i++){
   if(a.radioStage&&!stamps.has(a.radioStage))stamps.set(a.radioStage,sim.state.time)
   if(a.authority||a.gs||!a.parkingBrake||a.state!=='PARKED_AT_STAND')throw Error('Premature tug clearance in '+a.radioStage)
   sim.step(.05)
  }
  expect(a.pending).toBeNull()
  expect([a.x,a.y]).toEqual(start)
  const ordered=['ATC_TX','PILOT_PAUSE','PILOT_READBACK','CREW_PREP']
  const ranges=[[1.5,3.5],[.6,1.2],[1.5,3.5],[1,4]]
  expect([...stamps.keys()].filter(k=>k!=='QUEUED')).toEqual(ordered)
  for(const [i,key] of ordered.entries()){
   const duration=(stamps.get(ordered[i+1])??sim.state.time)-stamps.get(key)!
   expect(duration,key).toBeGreaterThanOrEqual(ranges[i][0]-.06)
   expect(duration,key).toBeLessThanOrEqual(ranges[i][1]+.06)
  }
 })
 it('serialises VHF speech while urgent traffic overtakes queued routine transmissions',()=>{
  const sim=prepare()
  const [a,b]=sim.state.aircraft
  const arrival=sim.state.aircraft.find(x=>x.state==='FINAL')!
  expect(sim.command(a.id,'pushback').ok).toBe(true)
  expect(sim.command(b.id,'pushback').ok).toBe(true)
  wait(sim,()=>a.radioStage==='ATC_TX',30)
  expect(sim.command(arrival.id,'goaround').ok).toBe(true)
  const tx=[a.id]
  for(let i=0;i<1000;i++){
   const voices=sim.state.aircraft.filter(x=>x.radioStage==='ATC_TX'||x.radioStage==='PILOT_READBACK')
   if(voices.length>1)throw Error('Concurrent VHF speakers: '+voices.map(a=>a.callsign).join(','))
   for(const v of voices)if(v.radioStage==='ATC_TX'&&!tx.includes(v.id))tx.push(v.id)
   if(![a,b,arrival].some(x=>x.pending))break
   sim.step(.05)
  }
  expect(tx).toEqual([a.id,arrival.id,b.id])
  expect([a,b,arrival].every(x=>!x.pending)).toBe(true)
 })
 for(const heavy of [false,true])it((heavy?'Heavy':'Medium')+' pushback is a timed tug operation, then taxi breaks away at limited acceleration',()=>{
  const {sim,a}=isolatedPush(heavy)
  const starts=new Map<string,number>()
  let max=0,stopped=0
  for(let i=0;i<3000&&a.state!=='READY_TO_TAXI';i++){
   const stage=a.rampStage
   if(stage&&!starts.has(stage))starts.set(stage,sim.state.time)
   if(a.gs>0){
    if(a.authority!=='PUSHBACK'||a.rampStage!=='PUSHING_BACK')throw Error('Unexpected movement in '+stage)
    max=Math.max(max,a.gs/KT)
   }
   if(!stopped&&stage==='TUG_DISCONNECT'&&!a.gs)stopped=sim.state.time
   if(stage==='TUG_CONNECT'&&!a.beacon)throw Error('Missing beacon')
   if((stage==='TUG_DISCONNECT'||stage==='ENGINE_START')&&(a.gs!==0||!a.parkingBrake))throw Error('Tug disconnect with brakes released')
   sim.step(.05)
  }
  const t=(stage:string)=>starts.get(stage)!
  expect(a.state).toBe('READY_TO_TAXI')
  expect(max).toBeGreaterThanOrEqual(2.49);expect(max).toBeLessThanOrEqual(3.51)
  expect(t('TUG_CONNECT')-t('TUG_APPROACH')).toBeCloseTo(heavy?14:10,0)
  expect(t('PUSHING_BACK')-t('TUG_CONNECT')).toBeCloseTo(heavy?12:8,0)
  expect(t('ENGINE_START')-t('TUG_DISCONNECT')).toBeCloseTo(heavy?43:32,0)
  expect(sim.state.time-t('ENGINE_START')).toBeCloseTo(heavy?25:15,0)
  expect(stopped-t('PUSHING_BACK')).toBeCloseTo(heavy?40:25,0)
  expect([...starts.keys()]).toEqual(['READY_FOR_PUSHBACK','TUG_APPROACH','TUG_CONNECT','PUSHING_BACK','TUG_DISCONNECT','ENGINE_START'])
  expect(sim.state.radio.some(r=>r.aircraftId===a.id&&r.channel==='INTPH')).toBe(true)
  expect(sim.command(a.id,'taxi').ok).toBe(true)
  wait(sim,()=>!a.pending)
  const released=sim.state.time
  wait(sim,()=>a.gs>0,12)
  const delta=sim.state.time-released
  expect(delta).toBeGreaterThanOrEqual(2.94);expect(delta).toBeLessThanOrEqual(5.06)
  let peak=0
  for(let i=0;i<80;i++){const v=a.gs;sim.step(.1);peak=Math.max(peak,(a.gs-v)/.1)}
  expect(peak).toBeGreaterThan(.1);expect(peak).toBeLessThanOrEqual(heavy?.461:.681)
 })
 it('ties mechanics and VHF to simulation time rather than frame count at 1×/2×/4×',()=>{
  const samples=[1,2,4].map(scale=>{
   const {sim,a}=isolatedPush()
   const states:unknown[]=[]
   for(let wall=0;wall<100*60/scale;wall++){
    sim.step(scale/60)
    if((wall+1)%(60/scale)===0)states.push([sim.state.time,a.radioStage,a.rampStage,a.edgeProgress,a.x,a.y,a.state])
   }
   expect(a.state).toBe('READY_TO_TAXI')
   return states
  })
  expect(samples[0]).toEqual(samples[1]);expect(samples[1]).toEqual(samples[2])
 })
 it('delays the climb during a go-around, loses 30–50 ft and triggers 1× recovery',()=>{
  const sim=prepare(),a=sim.state.aircraft.find(x=>x.state==='FINAL')!
  expect(sim.command(a.id,'goaround').ok).toBe(true)
  wait(sim,()=>a.state==='GO_AROUND',35)
  expect(sim.state.slowUntil).toBeGreaterThan(sim.state.time)
  const start=sim.state.time,z=a.z
  let low=z
  for(let i=0;i<100;i++){
   sim.step(.05);low=Math.min(low,a.z)
   if(a.z>low+.05)break
  }
  expect(sim.state.time-start).toBeGreaterThanOrEqual(2.4)
  expect(sim.state.time-start).toBeLessThanOrEqual(3.65)
  expect((z-low)/FT).toBeGreaterThanOrEqual(29);expect((z-low)/FT).toBeLessThanOrEqual(51)
 })
})

describe('FRAGO-02/03 live safety and peer transmissions',()=>{
 it('detects a simultaneous pilot key-up, retries both calls, and applies the +5 kt PIREP margin',()=>{
  const sim=createSimulation({airport:'ALDER',mode:'sandbox',seed,weather:{windSpeed:0,shear:5}})
  const lead=sim.state.aircraft.find(a=>a.state==='FINAL')!
  const trail=sim.state.aircraft.find(a=>a.state==='APPROACH')!
  const r=sim.state.runways.find(r=>r.id===lead.runway)!
  // Arrange shear report and visual sighting on the same awareness tick.
  Object.assign(lead,{distance:3.95*NM,travel:r.displaced-3.95*NM})
  sim.step(12)
  const air=sim.state.radio.filter(m=>m.channel==='TWR'&&m.duration)
  expect(air.some(m=>m.blocked&&m.duration===.4&&/say again/i.test(m.text))).toBe(true)
  expect(air.some(m=>m.peer&&/PIREP/i.test(m.text))).toBe(true)
  expect(air.some(m=>m.peer&&/in sight/i.test(m.text))).toBe(true)
  expect(trail.approachMargin).toBe(5)
  for(let i=1;i<air.length;i++)expect(air[i].time).toBeGreaterThanOrEqual(air[i-1].time+air[i-1].duration!-.001)
 })
 it('measures Foxtrot breakaway and crossing separately from the VHF loop',()=>{
  const sim=createSimulation({airport:'ALDER',mode:'sandbox',seed})
  const a=sim.state.aircraft.find(x=>x.crossRunway)!
  expect(sim.command(a.id,'cross','28L').ok).toBe(true)
  wait(sim,()=>!a.pending)
  expect(a.mechanical).toBe('CROSS_BREAKAWAY')
  const release=sim.state.time
  wait(sim,()=>a.gs>0,7)
  const roll=sim.state.time
  expect(roll-release).toBeGreaterThanOrEqual(2.45);expect(roll-release).toBeLessThanOrEqual(4.05)
  wait(sim,()=>a.state==='HOLD_AFTER_VACATE',40)
  expect(sim.state.time-roll).toBeGreaterThanOrEqual(22)
  expect(sim.state.time-release).toBeLessThanOrEqual(32.05)
  expect(a.nodeId).toBe('28L:F:done');expect(a.authority).toBeNull()
 })
 it('hard-locks an invalidated ground clearance and calls a peer incursion alert',()=>{
  const sim=createSimulation({airport:'ALDER',mode:'sandbox',seed})
  const a=sim.state.aircraft.find(x=>x.crossRunway)!
  expect(sim.command(a.id,'cross').ok).toBe(true)
  wait(sim,()=>a.edgeProgress>65)
  const before=[a.x,a.y,a.edgeProgress]
  a.authority=null // fault injection after a valid, live crossing has started
  sim.step(.5)
  expect([a.x,a.y,a.edgeProgress]).toEqual(before)
  expect(a.gs).toBe(0);expect(a.parkingBrake).toBe(true)
  expect(sim.state.slowUntil).toBeGreaterThan(sim.state.time)
  sim.step(4)
  expect(sim.state.radio.some(m=>m.channel==='TWR'&&m.peer&&m.level==='alert'&&/stop/i.test(m.text))).toBe(true)
 })
})

describe('FRAGO-02 departure timing on the entry rail',()=>{
 it('times runway breakaway, stabilisation and TOGA, with a shorter rolling takeoff',()=>{
  function departure(action:'takeoff'|'immediate'){
   const sim=prepare(),a=sim.state.aircraft[0]
   sim.state.aircraft.splice(1)
   const r=sim.state.runways.find(r=>r.id===a.runway)!,h=r.holds[0]
   Object.assign(a,{state:'HOLD_SHORT',nodeId:r.id+':'+h.id,rampStage:null,stand:'',hold:h.id,offset:h.offset,...h.point})
   expect(sim.command(a.id,action).ok).toBe(true)
   wait(sim,()=>a.state==='LINE_UP')
   const start=sim.state.time
   expect(a.mechanical).toBe('LINEUP_RELEASE')
   wait(sim,()=>a.gs>0,6)
   expect(sim.state.time-start).toBeGreaterThanOrEqual(2.94)
   expect(sim.state.time-start).toBeLessThanOrEqual(5.06)
   wait(sim,()=>a.state==='TAKEOFF_ROLL',40)
   const rollingAt=sim.state.time
   expect(rollingAt-start).toBeGreaterThanOrEqual(25)
   expect(rollingAt-start).toBeLessThanOrEqual(40)
   if(action==='takeoff'){
    expect(a.mechanical).toBe('STABILISING')
    expect(a.gs).toBe(0);expect(a.parkingBrake).toBe(true)
    wait(sim,()=>a.mechanical==='TOGA',3)
    expect(sim.state.time-rollingAt).toBeCloseTo(2,1)
    expect(a.gs).toBe(0)
    wait(sim,()=>a.gs>0,5)
    expect(sim.state.time-rollingAt).toBeGreaterThanOrEqual(4.44)
    expect(sim.state.time-rollingAt).toBeLessThanOrEqual(6.06)
   }else expect(a.gs).toBeGreaterThan(3)
   wait(sim,()=>a.state==='CLIMB_OUT',75)
   return sim.state.time-start
  }
  const saving=departure('takeoff')-departure('immediate')
  expect(saving).toBeGreaterThanOrEqual(7.9)
  expect(saving).toBeLessThanOrEqual(12.1)
 })
})
