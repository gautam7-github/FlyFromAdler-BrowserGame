import {describe,it,expect} from 'vitest'
import {createPreStagedTestSimulation as createSimulation, airports, perf} from '../../src/model/index'
import type {Aircraft, Simulation} from '../../src/model/types'
const seed='GATE0042'
const capacity:Record<string,number>={C:36,D:52,E:65,F:80}
function wait(sim:Simulation,a:Aircraft,when:()=>boolean,max=1050,dt=1){
 for(let i=0;i<max/dt&&!when();i++)sim.step(dt)
 expect(when(),a.callsign+' at '+sim.state.time+'s remained '+a.state+' / '+a.rampStage+' on '+(a.nodeId||a.edgeId)).toBe(true)
}
function vacate(rate:1|2,type?:'B738'|'B77W'){
 const sim=createSimulation({mode:'sandbox',airport:'EGLL',weather:{windSpeed:0},seed,turnaroundRate:rate})
 const a=sim.state.aircraft.find(a=>a.state==='FINAL')!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 if(type)Object.assign(a,{type,livery:'BAW',wake:perf[type].wake,length:perf[type].length,span:perf[type].span})
 expect(sim.command(a.id,'land').ok).toBe(true)
 wait(sim,a,()=>a.state==='HOLD_AFTER_VACATE',400,.5)
 expect(a.groundContactDue).toBe(true)
 expect(sim.command(a.id,'taxi').ok).toBe(false)
 expect(sim.command(a.id,'handoff').ok).toBe(true)
 wait(sim,a,()=>a.frequency==='GND',20,.25)
 return {sim,a}
}
describe('FRAGO-03 ramp inventory and same-airframe turnaround',()=>{
 for(const airport of ['EGLL'] as const){
  it(airport+' starts with a reproducible staggered ramp and admits only airborne arrivals afterwards',()=>{
   const args={airport,seed,mode:'sandbox' as const,traffic:2}
   const sim=createSimulation(args)
   const ramp=sim.state.aircraft.filter(a=>a.state==='PARKED_AT_STAND')
   expect(ramp.length).toBeGreaterThanOrEqual(airport==='EGLL'?10:18)
   expect(ramp.length).toBeLessThanOrEqual(airport==='EGLL'?16:26)
   expect(new Set(ramp.map(a=>a.stand)).size).toBe(ramp.length)
   expect(new Set(ramp.map(a=>a.registration)).size).toBe(ramp.length)
   expect(new Set(ramp.map(a=>a.rampStage)).size).toBeGreaterThanOrEqual(3)
   expect(createSimulation(args).state.aircraft).toEqual(sim.state.aircraft)
   for(const a of ramp){
    const n=airports[airport].graph.nodes.find(n=>n.id===a.nodeId)!
    expect(n.kind).toBe('STAND');expect(n.id).toBe(a.stand)
    expect(capacity[n.maxCode!]).toBeGreaterThanOrEqual(a.span)
    expect(a.registration).toBeTruthy();expect(a.livery).toBeTruthy()
   }
   const ready=()=>ramp.filter(a=>sim.actions(a.id).includes('pushback')).length
   const initialReady=ready()
   expect(initialReady).toBeGreaterThan(0)
   expect(initialReady).toBeLessThan(ramp.length)
   const seen=new Set(sim.state.aircraft.map(a=>a.id))
   let newcomers=0
   for(let i=0;i<420;i++){
    sim.step(1)
    for(const a of sim.state.aircraft)if(!seen.has(a.id)){
     seen.add(a.id);newcomers++
     expect(a.kind).toBe('arrival');expect(a.z).toBeGreaterThan(0)
     expect(a.stand).toBe('');expect(a.edgeId).toBe('')
     expect(['APPROACH','FINAL']).toContain(a.state)
    }
   }
   expect(newcomers).toBeGreaterThan(0)
   expect(ready()).toBeGreaterThan(initialReady)
  },15000)
 }
 for(const rate of [1,2] as const)it('retains the arriving airframe, turns it at '+rate+'× and starts a real outbound leg',()=>{
  const {sim,a}=vacate(rate)
  const physical=[a.id,a.registration,a.type,a.livery]
  const initial=a.callsign
  expect(sim.command(a.id,'taxi').ok).toBe(true)
  wait(sim,a,()=>a.state==='PARKED_AT_STAND',1100,.25)
  const stand=a.stand,at=sim.state.time
  const stages=new Map<string,number>()
  expect(a.rampStage).toBe('PARKING_SHUTDOWN')
  for(let i=0;i<3200&&a.rampStage!=='READY_FOR_PUSHBACK';i++){
   if(a.rampStage&&!stages.has(a.rampStage))stages.set(a.rampStage,sim.state.time)
   if(!sim.state.aircraft.includes(a)||a.stand!==stand||a.nodeId!==stand||a.gs||a.authority||!a.parkingBrake)
    throw Error('Occupied airframe disappeared, moved or lost stand during '+a.rampStage)
   if(sim.actions(a.id).includes('pushback'))throw Error('Premature pushback during '+a.rampStage)
   sim.step(1)
  }
  expect(a.rampStage).toBe('READY_FOR_PUSHBACK')
  expect(a.kind).toBe('departure')
  expect([a.id,a.registration,a.type,a.livery]).toEqual(physical)
  expect(a.callsign).not.toBe(initial);expect(a.sid).toBeTruthy()
  expect([...stages.keys()]).toEqual(['PARKING_SHUTDOWN','BRIDGE_EXTENDING','DEBOARDING','GROUND_SERVICING','SERVICE_CLEAR','BOARDING_AND_LOAD','BRIDGE_RETRACTING'])
  const starts=[...stages.values(),sim.state.time]
  for(const [i,[lo,hi]] of [[20,30],[45,90],[240,600],[480,1500],[20,30],[360,900],[30,60]].entries()){
   const duration=(starts[i+1]-starts[i])*rate
   expect(duration).toBeGreaterThanOrEqual(lo-2);expect(duration).toBeLessThanOrEqual(hi+2)
  }
  expect((sim.state.time-at)*rate).toBeGreaterThanOrEqual(1498)
  expect((sim.state.time-at)*rate).toBeLessThanOrEqual(2282)
  expect(sim.state.radio.some(r=>r.channel==='INTPH'&&r.aircraftId===a.id)).toBe(true)
  expect(sim.command(a.id,'pushback').ok).toBe(true)
  wait(sim,a,()=>a.state==='READY_TO_TAXI',150,.25)
  expect(a.stand).toBe('');expect(a.registration).toBe(physical[1])
 },15000)
 for(const [type,min,max] of [['B738',35,50],['B77W',60,90]] as const)it(type+' uses the legacy or heavy turnaround band and retains registration',()=>{
  const {sim,a}=vacate(1,type)
  const identity=[a.id,a.registration,a.livery,a.type]
  expect(sim.command(a.id,'taxi').ok).toBe(true)
  wait(sim,a,()=>a.state==='PARKED_AT_STAND')
  const start=sim.state.time
  expect(a.turnaroundEnd-start).toBeGreaterThanOrEqual(min*60-1)
  expect(a.turnaroundEnd-start).toBeLessThanOrEqual(max*60+180)
  sim.step(min*60-2)
  expect(a.kind).toBe('arrival')
  wait(sim,a,()=>a.rampStage==='READY_FOR_PUSHBACK',(max-min)*60+185,2)
  expect([a.id,a.registration,a.livery,a.type]).toEqual(identity)
  expect(a.kind).toBe('departure')
  expect(sim.state.time-start).toBeLessThanOrEqual(max*60+182)
 },20000)
 it('disables compressed turnaround in ranked play',()=>{
  const rated=createSimulation({mode:'shift',difficulty:'ranked',seed,turnaroundRate:2})
  expect(rated.state.options.turnaroundRate??1).toBe(1)
 })
 it('routes to a remote bay when every compatible stand is occupied, waits, then takes an explicit taxi clearance',()=>{
  const {sim,a}=vacate(1)
  const graph=airports.EGLL.graph
  // Occupy each valid gate with a stationary, uniquely identified fixture.
  // Keep the actual arrival, controller, planner and surface physics live.
  const occupants=graph.nodes.filter(n=>n.kind==='STAND'&&capacity[n.maxCode!]>=a.span).map(n=>{
   const b=structuredClone(a)
   Object.assign(b,{id:'occ-'+n.id,registration:'OCC-'+n.id,callsign:'OCC'+n.id,kind:'departure',
    state:'PARKED_AT_STAND',x:n.x,y:n.y,heading:n.heading,stand:n.id,nodeId:n.id,edgeId:'',edgeProgress:0,
    rampStage:'READY_FOR_PUSHBACK',rampUntil:0,parkingBrake:true,authority:null,gs:0})
   return b
  })
  sim.state.aircraft.push(...occupants)
  const provisional=sim.previewRoute(a.id)!
  expect(provisional.destination).toMatch(/^BAY/)
  expect(sim.command(a.id,'taxi',occupants[0].stand).ok).toBe(false)
  expect(sim.command(a.id,'taxi').ok).toBe(true)
  wait(sim,a,()=>a.nodeId===provisional.nodeId)
  expect(a.authority).toBeNull();expect(a.gs).toBe(0);expect(a.parkingBrake).toBe(true)
  const gate=occupants[0].stand
  sim.state.aircraft.splice(sim.state.aircraft.indexOf(occupants[0]),1)
  sim.step(12);expect(a.nodeId).toBe(provisional.nodeId)
  expect(sim.previewRoute(a.id,gate)?.destination).toBe(gate)
  expect(sim.command(a.id,'taxi',gate).ok).toBe(true)
  wait(sim,a,()=>a.state==='PARKED_AT_STAND')
  expect(a.stand).toBe(gate)
 },15000)
})
