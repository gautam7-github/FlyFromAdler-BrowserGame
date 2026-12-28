import { describe,it,expect } from 'vitest'
import { airports,createPreStagedTestSimulation as createSimulation,FT,NM,KT,DEG,perf } from '../../src/model/index'
import type { Aircraft,Airport,Point,Simulation } from '../../src/model/types'
import { parseCommand } from '../../src/controller/core'
const seed='GATE0042'
const dist=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
function isolate(airport:Airport,arriving:boolean){
 const sim=createSimulation({mode:'sandbox',seed,airport,weather:{windSpeed:0}})
 const a=sim.state.aircraft.find(x=>arriving?x.state==='FINAL':x.kind==='departure')!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 return {sim,a}
}
function cli(sim:Simulation,a:Aircraft,line:string) {
 const parsed=parseCommand(a.callsign+' '+line,sim.state.aircraft)
 if('error' in parsed)throw Error(parsed.error)
 return sim.command(parsed.id,parsed.action,parsed.arg)
}
function wait(sim:Simulation,a:Aircraft,until:()=>boolean,seconds=180){
 for(let i=0;i<seconds*5&&!until();i++)sim.step(.2)
 expect(until(),a.state+' on '+a.runway+' at '+sim.state.time+' s').toBe(true)
}
describe('FRAGO-04 controller runway choice and independent course checks',()=>{
 it('vetoes insufficient departure distance, excessive tailwind, and late cross-runway changes',()=>{
  const {sim,a}=isolate('ADLER',false)
  Object.assign(a,{type:'B77W',wake:'H',length:perf.B77W.length,span:perf.B77W.span})
  const heavy=cli(sim,a,'RWY 01L')
  expect(heavy.ok).toBe(false);expect(heavy.message).toMatch(/insufficient.*distance/i)
  expect(a.pending).toBeNull()
  const uk=isolate('ADLER',true)
  uk.sim.configureWeather({windDir:260,windSpeed:14})
  const tail=cli(uk.sim,uk.a,'RWY 08R')
  expect(tail.ok).toBe(false);expect(tail.message).toMatch(/tailwind/i)
  const late=isolate('ADLER',true)
  wait(late.sim,late.a,()=>late.a.distance<2.9*NM)
  const final=cli(late.sim,late.a,'RWY 19L')
  expect(final.ok).toBe(false);expect(final.message).toMatch(/go around|too late/i)
  expect(late.sim.previewAssignment(late.a.id,'28L')?.reason).toBeFalsy()
  wait(late.sim,late.a,()=>late.a.distance<2.45*NM)
  expect(cli(late.sim,late.a,'RWY 28L').ok).toBe(false)
 })
 it('permits a new course once the late arrival has gone around and climbed clear',()=>{
  const {sim,a}=isolate('ADLER',true)
  wait(sim,a,()=>a.distance<2.8*NM)
  expect(cli(sim,a,'RWY 19L').ok).toBe(false)
  expect(cli(sim,a,'GA').ok).toBe(true)
  wait(sim,a,()=>a.state==='GO_AROUND'&&a.z>3000*FT,130)
  const changed=cli(sim,a,'RWY 19L')
  expect(changed.ok,changed.message).toBe(true)
  wait(sim,a,()=>a.runway==='19L',30)
  expect(sim.flightPath(a.id).length).toBeGreaterThan(3)
 })
 for(const [airport,target,kind] of [['ADLER','28L','SIDESTEP'],['ADLER','19L','PATTERN'],['ADLER','08R','PATTERN']] as const){
  it(airport+' recourses to '+target+' without snapping and lands on the corresponding graph',()=>{
   const {sim,a}=isolate(airport,true)
   const original=a.runway
   const end=airports[airport].strips.flat().find(r=>r.id===target)!
   expect(sim.runwayChoices(a.id)).toContain(target)
   const preview=sim.previewAssignment(a.id,target)!
   expect(preview.kind).toBe(kind)
   expect(dist(preview.points[0],a)).toBeLessThan(.01)
   expect(dist(preview.points.at(-1)!,end.threshold)).toBeLessThan(.01)
   expect(a.runway).toBe(original)
   expect(cli(sim,a,'RWY '+target).ok).toBe(true)
   sim.step(3);expect(a.runway).toBe(original)
   let peakBank=0,peakHeight=0,peakSpeed=0,maxVs=0,landed=false,seenPath=false
   const dt=.2
   for(let i=0;i<4500;i++){
    const previous={x:a.x,y:a.y,z:a.z,gs:a.gs}
    sim.step(dt)
    if(dist(a,previous)>Math.max(previous.gs,a.gs)*dt+.1)throw Error('Discontinuous recourse at '+sim.state.time)
    maxVs=Math.max(maxVs,Math.abs(a.z-previous.z)*60/dt/FT)
    peakBank=Math.max(peakBank,Math.abs(a.bank)/DEG)
    peakHeight=Math.max(peakHeight,a.z/FT)
    peakSpeed=Math.max(peakSpeed,a.ias/KT)
    if(!seenPath&&!a.pending&&a.runway===target){
     seenPath=true
     const route=sim.flightPath(a.id)
     expect(route.length).toBeGreaterThan(3)
     expect(dist(route[0],a)).toBeLessThan(.1)
     expect(dist(route.at(-1)!,end.threshold)).toBeLessThan(.1)
     expect(cli(sim,a,'CTL '+target).ok).toBe(true)
    }
    if(a.state==='ROLLOUT'){landed=true;break}
    if(a.state==='GO_AROUND')break
   }
   expect(landed).toBe(true)
   expect(peakBank).toBeGreaterThan(2);expect(peakBank).toBeLessThanOrEqual(25.1)
   expect(maxVs).toBeLessThanOrEqual(1510)
   if(kind==='PATTERN'){
    expect(peakHeight).toBeGreaterThanOrEqual(2500);expect(peakHeight).toBeLessThanOrEqual(3000)
    expect(peakSpeed).toBeGreaterThanOrEqual(180);expect(peakSpeed).toBeLessThanOrEqual(200)
   }
   const rail=airports[airport].graph.edges.find(e=>e.id===a.edgeId)!
   expect(rail.kind).toBe('RUNWAY');expect(rail.runway).toBe(target)
  },10000)
 }
 it('separates a parked RWY assignment from permission to push and a named VIA clearance',()=>{
  const {sim,a}=isolate('ADLER',false)
  const initial=[a.x,a.y,a.nodeId]
  expect(cli(sim,a,'RWY 28L').ok).toBe(true)
  wait(sim,a,()=>!a.pending,30)
  expect(a.runway).toBe('28L')
  sim.step(12)
  expect(a.authority).toBeNull();expect(a.parkingBrake).toBe(true)
  expect([a.x,a.y,a.nodeId]).toEqual(initial)
  expect(cli(sim,a,'PUSH').ok).toBe(true)
  wait(sim,a,()=>a.state==='READY_TO_TAXI')
  const taxi=cli(sim,a,'TAXI 28L VIA B F')
  expect(taxi.ok,taxi.message).toBe(true)
  expect(taxi.message).toMatch(/via B, F.*hold short runway 28L/i)
  wait(sim,a,()=>a.state==='TAXI_OUT')
  expect(a.clearanceLimitNodeId).toMatch(/^28L:/)
  expect(sim.state.radio.some(r=>r.from===a.callsign&&/via B, F.*hold short runway 28L/i.test(r.text))).toBe(true)
 })
 it('amends a moving departure at its next junction, without reversing or teleporting',()=>{
  const {sim,a}=isolate('ADLER',false)
  expect(cli(sim,a,'PUSH').ok).toBe(true)
  wait(sim,a,()=>a.state==='READY_TO_TAXI')
  expect(cli(sim,a,'TAXI 01L VIA B').ok).toBe(true)
  wait(sim,a,()=>a.gs>1&&a.state==='TAXI_OUT')
  const edge=airports.ADLER.graph.edges.find(e=>e.id===a.edgeId)!
  const start=a.edgeProgress,priorLimit=a.clearanceLimitNodeId
  const preview=sim.previewAssignment(a.id,'01R')!
  expect(preview.points.length).toBeGreaterThan(3)
  expect(dist(preview.points[0],a)).toBeLessThan(.05)
  expect(cli(sim,a,'RWY 01R').ok).toBe(true)
  let last=start
  for(let i=0;i<900&&a.edgeId===edge.id;i++){
   const prev={x:a.x,y:a.y}
   sim.step(.1)
   if(dist(a,prev)>1.4)throw Error('Re-route jumped off the taxiway')
   if(a.edgeId===edge.id){
    if(a.edgeProgress<last-.001||a.clearanceLimitNodeId!==priorLimit)throw Error('Early reversal or clearance mutation')
    last=a.edgeProgress
   }
  }
  const next=airports.ADLER.graph.edges.find(e=>e.id===a.edgeId)!
  expect(next.source).toBe(edge.target);expect(next.target).not.toBe(edge.source)
  expect(a.runway).toBe('01R');expect(a.clearanceLimitNodeId).toMatch(/^01R:/)
  wait(sim,a,()=>a.state==='HOLD_SHORT',980)
  expect(a.nodeId).toMatch(/^01R:/);expect(a.authority).toBeNull();expect(a.gs).toBe(0)
  expect(sim.state.radio.some(r=>r.from===a.callsign&&/amended taxi.*hold short/i.test(r.text))).toBe(true)
 },10000)
})
