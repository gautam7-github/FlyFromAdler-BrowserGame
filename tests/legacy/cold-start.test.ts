import {describe,expect,it} from 'vitest'
import {createSimulation,NM,type Aircraft,type Airport,type Mode,type Options,type Simulation} from '../../src/model'

const fixture={seed:'COLD0001',preset:'calm',weather:{windSpeed:0}} as const
function until(sim:Simulation,condition:()=>boolean,max:number){
 for(let n=0;n<max&&!condition();n++)sim.step(1)
 expect(condition(),`condition not met at ${sim.state.time}s`).toBe(true)
}
describe('public cold-start sessions',()=>{
 const starts:Options['airport'][]=['ADLER']
 const modes:Mode[]=['shift','endless','sandbox']
 it.each(starts.flatMap(airport=>modes.map(mode=>[airport,mode] as const)))('%s %s starts empty even with an old pre-staged drill setting',(airport,mode)=>{
  const sim=createSimulation({...fixture,airport,mode,conditionalDrill:true,traffic:1.25,emergencies:true})
  expect(sim.state.options.conditionalDrill).toBe(false)
  expect(sim.state.time).toBe(0)
  expect(sim.state.aircraft).toEqual([])
  expect(sim.state.airside?.vehicles??[]).toEqual([])
  expect(sim.state.stats).toMatchObject({departures:0,arrivals:0,movements:0})
  expect(sim.state.arrivalFeed).toEqual({nextAt:8,pending:0,admitted:0})
  sim.step(7.99)
  expect(sim.state.aircraft).toHaveLength(0)
  sim.step(.02)
  expect(sim.state.aircraft).toHaveLength(1)
  expect(sim.state.arrivalFeed?.admitted).toBe(1)
  const a=sim.state.aircraft[0]
  expect(a).toMatchObject({kind:'arrival',state:'APPROACH',spawned:8,z:expect.any(Number),stand:'',nodeId:'',edgeId:'',authority:null})
  expect(a.z).toBeGreaterThan(0)
  expect(a.distance).toBeCloseTo(12.5*NM,0)
  sim.step(15)
  expect(sim.state.radio.some(r=>r.aircraftId===a.id&&r.from===a.callsign&&r.text.includes('with information '+sim.state.weather.atis))).toBe(true)
 })
 it('zero-traffic stays empty; benchmark flags cannot bypass a cold start',()=>{
  const sim=createSimulation({mode:'sandbox',seed:'NODMNDFT',traffic:0},{benchmark:true})
  sim.step(1800)
  expect(sim.state.aircraft).toHaveLength(0)
  expect(sim.state.arrivalFeed).toEqual({nextAt:null,pending:0,admitted:0})
  expect(createSimulation({mode:'sandbox',seed:'NOFILLIN',traffic:2},{benchmark:true}).state.aircraft).toHaveLength(0)
 })
 it.each(['ADLER'] as const)('%s only admits newly seen airframes airborne and does not reuse a retired ID',airport=>{
  const sim=createSimulation({...fixture,airport,mode:'sandbox',traffic:2})
  const seen=new Map<string,{registration:string;spawned:number}>()
  for(let n=0;n<500;n++){
   sim.step(1)
   for(const a of sim.state.aircraft){
    const past=seen.get(a.id)
    if(past)expect([a.registration,a.spawned]).toEqual([past.registration,past.spawned])
    else{
     expect(a.kind).toBe('arrival');expect(a.z).toBeGreaterThan(0)
     expect(a.stand+a.edgeId+a.nodeId).toBe('')
     seen.set(a.id,{registration:a.registration,spawned:a.spawned})
    }
   }
  }
  expect(seen.size).toBeGreaterThan(2)
  expect(sim.state.arrivalFeed?.admitted).toBe(seen.size)
 })
 it.each(['ADLER'] as const)('%s rewinds to the empty start and replays an identical admission',(airport:Airport)=>{
  const sim=createSimulation({...fixture,airport})
  sim.step(30)
  const arrival=structuredClone(sim.state.aircraft)
  const feed=structuredClone(sim.state.arrivalFeed)
  expect(arrival).toHaveLength(1)
  expect(sim.rewind()).toBe(true)
  expect(sim.state.time).toBe(0)
  expect(sim.state.aircraft).toEqual([])
  sim.step(30)
  expect(sim.state.aircraft).toEqual(arrival)
  expect(sim.state.arrivalFeed).toEqual(feed)
 })
 it('holds demand off-screen until a valid runway direction is in use',()=>{
  const sim=createSimulation({...fixture,airport:'ADLER',mode:'sandbox'})
  expect(sim.configureWeather({windDir:80,windSpeed:28,gust:28}).ok).toBe(true)
  expect(sim.state.changeRequired).toBe(true)
  sim.step(20)
  expect(sim.state.aircraft).toEqual([])
  expect(sim.state.arrivalFeed).toEqual({nextAt:8,pending:1,admitted:0})
  expect(sim.changeConfiguration().ok).toBe(true)
  sim.step(1)
  expect(sim.state.arrivalFeed).toMatchObject({pending:0,admitted:1})
  expect(sim.state.aircraft[0]).toMatchObject({runway:'08R',kind:'arrival',state:'APPROACH',spawned:21})
  expect(sim.state.aircraft[0].z).toBeGreaterThan(0)
 })
 it('produces a departure only after the same admitted aircraft lands, parks and turns',()=>{
  const sim=createSimulation({...fixture,airport:'ADLER',mode:'sandbox',traffic:1,turnaroundRate:2})
  expect(sim.state.aircraft).toEqual([])
  sim.step(8)
  const a:Aircraft=sim.state.aircraft[0],identity=[a.id,a.registration],arrivalCallsign=a.callsign
  sim.state.options.traffic=0 // Isolate the admitted aircraft's public lifecycle after contact.
  expect(sim.command(a.id,'land').ok).toBe(true)
  until(sim,()=>a.state==='HOLD_AFTER_VACATE',540)
  if(sim.actions(a.id).includes('handoff')){
   expect(sim.command(a.id,'handoff').ok).toBe(true)
   until(sim,()=>sim.actions(a.id).includes('taxi'),30)
  }
  expect(sim.command(a.id,'taxi').ok).toBe(true)
  until(sim,()=>a.state==='PARKED_AT_STAND',900)
  expect(a.kind).toBe('arrival')
  expect(a.parkingBrake).toBe(true)
  expect(a.stand).toBeTruthy()
  expect(sim.state.stats.arrivals).toBe(1)
  expect(sim.state.stats.departures).toBe(0)
  until(sim,()=>a.rampStage==='READY_FOR_PUSHBACK',3400)
  expect(a.kind).toBe('departure')
  expect(a.callsign).not.toBe(arrivalCallsign)
  expect([a.id,a.registration]).toEqual(identity)
  expect(sim.state.aircraft).toEqual([a])
  expect(sim.state.arrivalFeed?.admitted).toBe(1)
  expect(sim.command(a.id,'pushback').ok).toBe(true)
  until(sim,()=>a.state==='READY_TO_TAXI',155)
  expect(sim.command(a.id,'taxi').ok).toBe(true)
  until(sim,()=>a.state==='HOLD_SHORT',950)
  expect(sim.command(a.id,'takeoff').ok).toBe(true)
  until(sim,()=>a.state==='CLIMB_OUT',125)
  expect(a.z).toBeGreaterThan(0)
  expect([a.id,a.registration]).toEqual(identity)
  expect(sim.state.stats.departures).toBe(1)
 })
})
