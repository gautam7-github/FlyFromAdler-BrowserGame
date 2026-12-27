import { expect, it, describe } from 'vitest'
import { airports,createPreStagedTestSimulation as createSimulation } from '../../src/model/index'

const seed='GATE0042'
function makeArrival(){
 const sim=createSimulation({mode:'sandbox',seed,airport:'ALDER',weather:{windSpeed:0}})
 const a=sim.state.aircraft.find(a=>a.state==='FINAL')!
 const held=sim.state.aircraft.find(a=>a.crossRunway)!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 const graph=airports.ALDER.graph
 function occupy(runway:string){
  const exits=graph.edges.filter(e=>e.kind==='RWY_EXIT'&&e.runway===runway)
  return exits.map(e=>{
   const node=graph.nodes.find(n=>n.id===e.target)!
   const b=structuredClone(held)
   Object.assign(b,{id:'waiting:'+e.id,callsign:'TEST'+e.name,registration:'WAIT'+e.id,
     state:'HOLD_AFTER_VACATE',x:node.x,y:node.y,z:0,nodeId:node.id,edgeId:e.id,edgeProgress:e.length,
     runway,exit:e.name,crossRunway:'',gs:0,parkingBrake:true,authority:null,stand:''})
   sim.state.aircraft.push(b)
   return b
  })
 }
 return {a,sim,occupy}
}
describe('FRAGO-03 busy terminal backpressure',()=>{
 for(const runway of ['28R','19L'])it('never commits to an occupied last turnoff after a '+runway+' landing clearance',()=>{
  const {a,sim,occupy}=makeArrival()
  if(a.runway!==runway){
   expect(sim.command(a.id,'assign',runway).ok).toBe(true)
   sim.step(25)
   expect(a.runway).toBe(runway)
  }
  expect(sim.command(a.id,'land').ok).toBe(true)
  sim.step(25);expect(a.cleared).toBe(true)
  const exits=occupy(runway)
  expect(exits.length).toBeGreaterThan(1)
  for(let i=0;i<750&&a.state!=='GO_AROUND'&&a.z>0;i++)sim.step(1)
  expect(a.state).toBe('GO_AROUND')
  expect(sim.state.stats.arrivals).toBe(0)
  expect(sim.state.stats.incidents.some(i=>/No clear runway exit/i.test(i.text))).toBe(true)
  expect(exits.every(b=>b.gs===0&&!b.authority)).toBe(true)
 },10000)
 it('respects available exits after an on-runway blockage instead of dropping the airframe',()=>{
  const {a,sim,occupy}=makeArrival()
  expect(sim.command(a.id,'land').ok).toBe(true)
  for(let i=0;i<10000&&a.state!=='ROLLOUT';i++)sim.step(1/60)
  expect(a.state).toBe('ROLLOUT')
  const blockers=occupy(a.runway)
  sim.step(35)
  expect(a.state).toBe('ROLLOUT')
  expect(a.gs).toBe(0)
  expect(a.parkingBrake).toBe(true)
  expect(sim.state.aircraft).toContain(a)
  const last=blockers.at(-1)!
  sim.state.aircraft.splice(sim.state.aircraft.indexOf(last),1)
  for(let i=0;i<390&&a.state!=='HOLD_AFTER_VACATE';i++)sim.step(1)
  expect(a.state).toBe('HOLD_AFTER_VACATE')
  expect(a.nodeId).toBe(last.nodeId)
  expect(sim.state.stats.arrivals).toBe(1)
 },10000)
})
