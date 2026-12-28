import { describe,it,expect } from 'vitest'
import { createPreStagedTestSimulation as createSimulation, NM,KT,DEG,FT, G, airports, perf, makeRunways, turnRadius,canAbort,braking,windTriangle,trueSpeed, wakeDistance,wakeTime,landAfterAllowed,toENU } from '../../src/model/index'
import type {Wake,Simulation,Aircraft} from '../../src/model/index'
const categories:Wake[]=['J','H','M','L']
const seed='GATE0042'
const firstArrival=(s:Simulation)=>s.state.aircraft.find(a=>a.state==='FINAL')!
// Isolate runway rule fixtures only: place a stopped aircraft exactly on the graph
// hold, never at an arbitrary location. Full pushback/taxi journeys live in frago*.
function atHold(sim:Simulation, a:Aircraft, runway=a.runway, index=0){
 const r=sim.state.runways.find(r=>r.id===runway)!
 const h=r.holds[index]
 const n=airports[sim.state.airport].graph.nodes.find(n=>n.id===r.id+':'+h.id)!
 expect(n.kind).toBe('HOLD_SHORT')
 Object.assign(a,{state:'HOLD_SHORT',rampStage:null,authority:null,parkingBrake:true,nodeId:n.id,edgeId:'',edgeProgress:0,stand:'',runway:r.id,hold:h.id,x:n.x,y:n.y,offset:h.offset,heading:r.heading,track:r.heading,gs:0})
 return a
}
function until(sim:Simulation,fn:()=>boolean,seconds:number){
 for(let i=0;!fn()&&i<seconds*10;i++)sim.step(.1)
 expect(fn()).toBe(true)
}
describe('flight model',()=>{
 it('projects ARPs and ENU signs',()=>{
  for(const id of ['ADLER'] as const){
   const {arp}=airports[id];expect(toENU(id,arp.lat,arp.lon)).toEqual({x:0,y:0})
   expect(toENU(id,arp.lat+.01,arp.lon+.01).x).toBeGreaterThan(600)
  }
 })
 it('maintains sea-level IAS and increasing TAS with altitude and heat',()=>{
  expect(trueSpeed(100,0)).toBeCloseTo(100)
  expect(trueSpeed(100,5000*FT)).toBeGreaterThan(106)
  expect(trueSpeed(100,0,40)).toBeGreaterThan(103)
 })
 it('resolves a direct headwind, crosswind crab and tailwind',()=>{
  expect(windTriangle(100,0,0,10).gs).toBe(90)
  expect(windTriangle(100,0,Math.PI,10).gs).toBe(110)
  const v=windTriangle(100,0,90*DEG,10)
  expect(v.gs).toBeCloseTo(Math.sqrt(9900));expect(Math.sin(v.heading)*100).toBeCloseTo(10)
 })
 it('turns at a 25° bank and 180 kt in the expected radius',()=>{
  expect(turnRadius(180*KT,25*DEG)).toBeCloseTo((180*KT)**2/(G*Math.tan(25*DEG)))
  expect(turnRadius(180*KT,25*DEG)).toBeCloseTo(1875,-1)
 })
 it('has a hard V1 boundary',()=>{expect(canAbort(61.99,62)).toBe(true);expect(canAbort(62,62)).toBe(false)})
 it('requires more stopping distance on progressively wetter surfaces',()=>{
  const distances=(['DRY','DAMP','WET','CONTAMINATED'] as const).map(surface=>(140*KT)**2/(2*braking(surface)))
  expect(distances).toEqual([...distances].sort((a,b)=>a-b))
  expect(distances[3]/distances[0]).toBeGreaterThan(1.7)
 })
 it('provides 18 types and a connected route to each hold',()=>{
  expect(Object.keys(perf)).toHaveLength(18)
  for(const apt of ['ADLER'] as const)for(const rev of [false,true])for(const r of makeRunways(apt,rev))for(const h of r.holds){
   const {nodes,edges}=airports[apt].graph
   const reachable=new Set(nodes.filter(n=>n.kind==='STAND').map(n=>n.id))
   for(const n of reachable) for(const e of edges) if(e.source===n&&e.maxSpan>=35.8&&['PUSHBACK_ARC','TAXILANE','TAXIWAY','RWY_CROSSING'].includes(e.kind))reachable.add(e.target)
   const id=r.id+':'+h.id
   expect(reachable.has(id)).toBe(true)
   expect(nodes.find(n=>n.id===id)).toMatchObject(h.point)
  }
 })
})
describe('tower separation',()=>{
 for(const [i,lead] of categories.entries())for(const [j,follow] of categories.entries()){
  it('applies '+lead+' → '+follow+' wake gates',()=>{
   const distance=[[3,6,7,8],[3,4,5,6],[3,3,3,5],[3,3,3,3]][i][j]
   expect(wakeDistance(lead,follow)).toBe(distance)
   expect(wakeDistance(lead,follow,false,true)).toBe(Math.max(6,distance))
   expect(wakeTime(lead,follow)).toBe([[0,120,180,180],[0,0,120,120],[0,0,0,0],[0,0,0,0]][i][j])
   expect(wakeTime(lead,follow,true)).toBe([[0,120,180,180],[0,0,180,180],[0,0,0,0],[0,0,0,0]][i][j])
  })
 }
 it('gates land after by day, airport, rollout, visibility and LVP',()=>{
  const w=createSimulation({seed}).state.weather
  expect(landAfterAllowed('ADLER',w,false,1500)).toBe(true)
  expect(landAfterAllowed('ADLER',w,false,1499)).toBe(false)
  expect(landAfterAllowed('ADLER',w,true,1600)).toBe(false)
  expect(landAfterAllowed('ADLER',w,false,1600)).toBe(false)
  expect(landAfterAllowed('ADLER',{...w,lvp:true},false,1600)).toBe(false)
 })
 it('transmits a pilot refusal for a 28L crossing on short final and protects the intersection',()=>{
  const sim=createSimulation({airport:'ADLER',seed})
  const cross=sim.state.aircraft.find(a=>!!a.crossRunway)!
  const arrival=sim.state.aircraft.find(a=>a.runway==='28L'&&a.kind==='arrival')!
  const dep=sim.state.aircraft.find(a=>a.runway==='01L')!
  atHold(sim,dep)
  arrival.distance=1.1*NM
  expect(sim.command(cross.id,'cross').ok).toBe(true)
  expect(sim.command(dep.id,'takeoff').ok).toBe(false)
  until(sim,()=>cross.pending===null,14)
  expect(cross.authority).toBeNull();expect(cross.gs).toBe(0)
  expect(sim.state.radio.some(m=>m.from===cross.callsign&&m.text.startsWith('Unable,'))).toBe(true)
  arrival.distance=4.2*NM
  expect(sim.command(cross.id,'cross').ok).toBe(true)
  until(sim,()=>sim.state.stats.crossings===1,65)
  expect(sim.state.stats.crossings).toBe(1)
 })
 it('reserves a runway immediately, even while a readback is pending',()=>{
  const sim=createSimulation({seed})
  const [one,two]=sim.state.aircraft
  atHold(sim,one,'26L');atHold(sim,two,'26L',1)
  expect(sim.command(one.id,'lineup').ok).toBe(true)
  expect(sim.command(two.id,'takeoff').ok).toBe(false)
  sim.step(1);expect(one.state).toBe('HOLD_SHORT')
  sim.step(2);expect(one.state).toBe('HOLD_SHORT')
  until(sim,()=>one.state==='LINE_UP',25)
 })
 it('reacts to a pre-V1 rejected takeoff and refuses a late abort',()=>{
  for(const early of [true,false]){
   const sim=createSimulation({seed})
   const a=atHold(sim,sim.state.aircraft[0])
   expect(sim.command(a.id,'takeoff').ok).toBe(true)
   until(sim,()=>a.state==='TAKEOFF_ROLL'&&a.ias>=(early?a.v1*.27:a.v1),85)
   const result=sim.command(a.id,'abort')
   expect(result.ok).toBe(early)
   if(early)until(sim,()=>a.state==='RTO',20)
   else {sim.step(.1);expect(a.state).toBe('TAKEOFF_ROLL')}
   sim.step(35);expect(sim.state.stats.departures).toBe(early?0:1)
  }
 })
})
describe('playable loop',()=>{
 it('executes the tutorial sequence and counts one landing and one departure',()=>{
  const sim=createSimulation({seed})
  const a=firstArrival(sim),b=sim.state.aircraft[0],c=sim.state.aircraft[4]
  atHold(sim,b)
  expect(sim.command(a.id,'land').ok).toBe(true)
  expect(sim.command(b.id,'lineup').ok).toBe(true)
  until(sim,()=>b.state==='LINE_UP',32);expect(sim.command(b.id,'takeoff').ok).toBe(true)
  sim.step(5);expect(sim.command(c.id,'goaround').ok).toBe(true)
  sim.step(210);expect(sim.state.stats.arrivals).toBe(1);expect(sim.state.stats.departures).toBe(1)
  expect(sim.state.stats.goArounds).toBe(1)
 })
 it('automatically sends an uncleared arrival around',()=>{
  const sim=createSimulation({seed})
  const a=firstArrival(sim)
  sim.step(150);expect(a.state).toBe('GO_AROUND')
  expect(sim.state.stats.incidents[0].replay.length).toBeGreaterThan(10)
 })
 it('accepts a wind-driven change only after clearing the final approach',()=>{
  const sim=createSimulation({mode:'sandbox',seed})
  expect(sim.configureWeather({windDir:80,windSpeed:18}).ok).toBe(true)
  expect(sim.state.changeRequired).toBe(true)
  expect(sim.changeConfiguration().ok).toBe(false)
  const a=firstArrival(sim);expect(sim.command(a.id,'goaround').ok).toBe(true)
  until(sim,()=>a.state==='GO_AROUND',30)
  expect(sim.changeConfiguration().ok).toBe(true)
  expect(sim.state.runways[0].id).toBe('08R')
  expect(sim.state.aircraft.filter(a=>a.kind==='departure').every(a=>a.runway==='08R')).toBe(true)
 })
 it('replays deterministically independent of frame size',()=>{
  const a=createSimulation({seed}),b=createSimulation({seed})
  a.step(15);for(let i=0;i<15*144;i++)b.step(1/144)
  expect(a.state.aircraft).toEqual(b.state.aircraft)
  expect(a.state.time).toBe(b.state.time)
 })
 it('rewinds a full 30 seconds even between samples, not in ranked shift',()=>{
  const sim=createSimulation({seed}),ranked=createSimulation({seed,difficulty:'ranked'})
  sim.step(11.25);const before=structuredClone(sim.state.aircraft)
  sim.step(30);expect(sim.rewind()).toBe(true)
  expect(sim.state.time).toBe(11.25);expect(sim.state.aircraft).toEqual(before)
  ranked.step(40);expect(ranked.rewind()).toBe(false)
 })
 it('ends exactly at selected duration and exports positions from the shift',()=>{
  const sim=createSimulation({seed,duration:15})
  sim.step(901);expect(sim.state.time).toBe(900);expect(sim.state.ended).toBe(true)
  const dump=sim.exportTelemetry() as {positions:unknown[]}
  expect(dump.positions.length).toBe(181)
 })
})
describe('regressions',()=>{
 it('replays clearances and weather edits between adjacent snapshots',()=>{
  const sim=createSimulation({mode:'sandbox',seed})
  sim.step(10.2)
  const id=firstArrival(sim).id
  sim.command(id,'land')
  sim.step(.1)
  sim.configureWeather({temperature:34})
  sim.step(.55)
  const before=structuredClone(sim.state.aircraft)
  sim.step(30);expect(sim.rewind()).toBe(true)
  expect(sim.state.time).toBeCloseTo(10.85)
  expect(sim.state.aircraft).toEqual(before)
  expect(sim.state.weather.temperature).toBe(34)
  until(sim,()=>sim.state.aircraft.find(a=>a.id===id)?.cleared===true,25)
 })
 it('protects an intersecting 01R departure during a 28L crossing',()=>{
  const sim=createSimulation({airport:'ADLER',seed})
  const c=sim.state.aircraft.find(a=>!!a.crossRunway)!
  const dep=sim.state.aircraft.find(a=>a.runway==='01R')!
  atHold(sim,dep)
  const r=sim.state.runways.find(r=>r.id==='01R')!
  // Move the synthetic protection axis, not the crossing aircraft: F stays on its real rail.
  r.start={x:c.x-935*Math.sin(r.heading),y:c.y-935*Math.cos(r.heading)}
  expect(sim.command(c.id,'cross').ok).toBe(true)
  expect(sim.command(dep.id,'takeoff').message).toMatch(/crossing/i)
  sim.step(3)
  expect(sim.command(dep.id,'immediate').ok).toBe(false)
 })
 it('blocks a 28L crossing that overlaps an existing 01R departure clearance',()=>{
  const sim=createSimulation({airport:'ADLER',seed})
  const c=sim.state.aircraft.find(a=>!!a.crossRunway)!
  const dep=sim.state.aircraft.find(a=>a.runway==='01R')!
  atHold(sim,dep)
  const r=sim.state.runways.find(r=>r.id==='01R')!
  expect(sim.command(dep.id,'takeoff').ok).toBe(true)
  // Move the synthetic protection axis, not the crossing aircraft: F stays on its real rail.
  r.start={x:c.x-935*Math.sin(r.heading),y:c.y-935*Math.cos(r.heading)}
  expect(sim.command(c.id,'cross').ok).toBe(false)
 })
})
describe('KSFO departure intersection reservation',()=>{
 for(const [first,second] of [['01L','28L'],['28L','01L']]){
  it('reserves '+first+' against '+second+' through readback, lineup and roll',()=>{
   const sim=createSimulation({airport:'ADLER',seed,mode:'sandbox',weather:{windSpeed:0}})
   const [one,two]=sim.state.aircraft
   sim.state.aircraft.splice(2)
   for(const [a,id] of [[one,first],[two,second]] as const){
    atHold(sim,a,id)
   }
   expect(sim.command(one.id,'immediate').ok).toBe(true)
   expect(sim.command(two.id,'takeoff').message).toMatch(/Intersecting/)
   sim.step(3);expect(one.pending).toBe('immediate')
   until(sim,()=>one.pending===null,25)
   expect(one.pending).toBeNull();expect(one.state).toBe('LINE_UP');expect(one.cleared).toBe(true)
   expect(sim.command(two.id,'immediate').message).toMatch(/Intersecting/)
   // A plain LUAW does not use the intersection and cannot deadlock the two flights.
   expect(sim.command(two.id,'lineup').ok).toBe(true)
   until(sim,()=>one.state==='TAKEOFF_ROLL',65)
   expect(one.state).toBe('TAKEOFF_ROLL')
   expect(sim.command(two.id,'takeoff').message).toMatch(/Intersecting/)
   sim.step(40)
   expect(sim.command(two.id,'takeoff').ok).toBe(true)
   until(sim,()=>sim.state.stats.departures===2,95)
   expect(sim.state.stats.incidents.some(i=>i.text.includes('Collision'))).toBe(false)
  })
 }
})
