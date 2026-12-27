import {describe,expect,it} from 'vitest'
import {createPreStagedTestSimulation as createSimulation,FT,NM,makeRunways} from '../../src/model'
import {independentFinals,physicalOverlap,runwayIntersection,wakeHold} from '../../src/model/flight/safety'
import type {Aircraft} from '../../src/model'

describe('TWR safety monitor',()=>{
 for(const phase of ['CLIMB_OUT','GO_AROUND'] as const)it('detects nearby inbound versus '+phase+' aged 70 seconds',()=>{
  const sim=createSimulation({seed:'CHECKAIR',airport:'ALDER',difficulty:'ranked',mode:'sandbox'})
  const s=sim.state,a=s.aircraft.find(a=>a.kind==='arrival'&&a.z>0)!,b=s.aircraft.find(a=>a.kind==='departure')!
  s.aircraft.splice(0,s.aircraft.length,a,b)
  Object.assign(b,{x:a.x+185,y:a.y,z:a.z,since:-70,state:phase,runway:a.runway,kind:phase==='GO_AROUND'?'arrival':'departure',pending:null,moveAt:0,rejoin:999})
  sim.step(.25)
  expect(s.stats.incidents.some(i=>i.text.includes('Loss of separation'))).toBe(true)
 })
 it('records off-runway physical overlap, but distinct aligned stand neighbours are not collisions',()=>{
  const sim=createSimulation({seed:'CHECKGND',airport:'ALDER',mode:'sandbox'})
  const s=sim.state,[a,b]=s.aircraft.filter(a=>a.kind==='departure')
  s.aircraft.splice(0,s.aircraft.length,a,b)
  Object.assign(a,{x:-240,y:130,heading:0,state:'PARKED_AT_STAND',authority:null,gs:0,z:0})
  Object.assign(b,{x:a.x+(a.span+b.span)/2+1,y:a.y,heading:0,state:'PARKED_AT_STAND',authority:null,gs:0,z:0})
  expect(physicalOverlap(a,b)).toBe(false)
  sim.step(.25)
  expect(s.stats.incidents).toHaveLength(0)
  Object.assign(b,{x:a.x+2,y:a.y+3})
  sim.step(.25)
  expect(s.stats.incidents).toContainEqual(expect.objectContaining({text:'Collision with '+b.callsign,penalty:1000}))
 })
 it('does not exempt converging missed approaches or crossing finals as parallel traffic',()=>{
  const rs=makeRunways('ALDER',false,false)
  const r=rs.find(x=>x.id==='28L')!,t=rs.find(x=>x.id==='28R')!,cross=rs.find(x=>x.id==='01L')!
  const aligned=(u:typeof r)=>({...u.threshold,z:1500*FT,track:u.heading} as Aircraft)
  expect(independentFinals(aligned(r),aligned(t),r,t)).toBe(true)
  expect(independentFinals(aligned(r),aligned(cross),r,cross)).toBe(false)
  expect(independentFinals({...aligned(r),track:r.heading+Math.PI/2},aligned(t),r,t)).toBe(false)
 })
})
describe('runway wake footprints',()=>{
 const rs=makeRunways('ALDER',false,false),r=rs.find(r=>r.id==='28L')!,p=rs.find(r=>r.id==='28R')!,x=rs.find(r=>r.id==='01L')!
 for(const source of ['arrival','low'] as const)it('holds local and crossing departures after a heavy '+source,()=>{
  expect(runwayIntersection(r,x)).toBeDefined()
  const e={time:70,runway:r.id,wake:'H' as const,heading:r.heading,low:source==='low',source}
  expect(wakeHold([e],rs,r,'M',0,90)).toBe(100)
  expect(wakeHold([e],rs,x,'M',0,90)).toBe(160)
  expect(wakeHold([e],rs,p,'M',0,90)).toBe(0)
  expect(wakeHold([e],rs,x,'M',NM*5,90)).toBe(0)
  expect(wakeHold([e],rs,x,'M',0,250)).toBe(0)
 })
})

it('records actual heavy touchdown and an uncleared low miss as wake sources',()=>{
 const sim=createSimulation({seed:'GROUNDWX',airport:'ALDER',mode:'sandbox',difficulty:'ranked'})
 const s=sim.state,a=s.aircraft.find(a=>a.kind==='arrival'&&a.z>0)!
 s.aircraft.splice(0,s.aircraft.length,a)
 const r=s.runways.find(r=>r.id===a.runway)!
 const setup=(travel:number,cleared:boolean)=>Object.assign(a,{type:'B77W',wake:'H',state:'FINAL',distance:r.displaced-travel,travel,cleared,z:60*FT,pending:null,track:r.heading,heading:r.heading})
 setup(r.displaced-20,false)
 sim.step(.25)
 expect(a.state).toBe('GO_AROUND')
 expect(r.wake).toBeGreaterThan(110)
 // Configure a safe synthetic flare snapshot after the displaced threshold;
 // run the actual approach tick to touchdown, not wakeHold with a hand-made event.
 setup(r.displaced+1200,true)
 sim.step(.25)
 expect(a.state).toBe('ROLLOUT')
 expect((s as typeof s&{wakes:{source:string}[]}).wakes.map(w=>w.source)).toEqual(['low','arrival'])
})

it('keeps a 1,200-foot vertically separated mixed pair out of loss-of-separation scoring',()=>{
 const sim=createSimulation({seed:'CHECKAIR',airport:'ALDER',difficulty:'ranked',mode:'sandbox'})
 const s=sim.state,a=s.aircraft.find(a=>a.kind==='arrival'&&a.z>0)!,b=s.aircraft.find(a=>a.kind==='departure')!
 s.aircraft.splice(0,s.aircraft.length,a,b)
 Object.assign(b,{x:a.x+185,y:a.y,z:a.z+1200*FT,since:0,state:'CLIMB_OUT',runway:a.runway,pending:null,moveAt:0})
 sim.step(.25)
 expect(s.stats.incidents.some(i=>i.text.includes('Loss of separation'))).toBe(false)
})
