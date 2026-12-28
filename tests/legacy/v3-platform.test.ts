import {it,expect} from 'vitest'
import {installLayout,modified,original,resetLayout} from '../../src/controller/airport/airport'
import {summarize} from '../../src/controller/telemetry/metrics'
import {airports,createPreStagedTestSimulation as createSimulation} from '../../src/model'
import {recordPhysics,recordRender,reportBudget,resetBudget} from '../../src/controller/telemetry/frameBudget'
for(const airport of ['ADLER'] as const)it('imports a real '+airport+' layout, rejecting broken replacements atomically',()=>{
 const source=structuredClone(original(airport))
 source.elevationFt=365
 try{
  installLayout(airport,JSON.stringify(source))
  expect(modified(airport)).toBe(true)
  expect(airports[airport].elevationFt).toEqual(365)
  const test=createSimulation({airport,mode:'sandbox',seed:'LAYOUT02'})
  test.step(2);expect(test.state.time).toBe(2)
  const invalid=structuredClone(source)
  invalid.strips[0][0].ils.glide=0
  expect(()=>installLayout(airport,JSON.stringify(invalid))).toThrow()
  source.graph.edges[0].target='INVALID'
  expect(()=>installLayout(airport,JSON.stringify(source))).toThrow()
  expect(airports[airport].elevationFt).toEqual(365)
 }finally{resetLayout(airport)}
 expect(modified(airport)).toBe(false)
})
it('restores the last good snapshot without unlocking ranked rewind',()=>{
 const sim=createSimulation({difficulty:'ranked',seed:'RECOVER1'})
 sim.step(2);const aircraft=structuredClone(sim.state.aircraft);sim.step(.75)
 sim.state.aircraft[0].x=NaN
 expect(sim.recover()).toBe(true)
 expect(sim.state.time).toBe(2);expect(sim.state.aircraft).toEqual(aircraft)
 expect(sim.rewind()).toBe(false);expect(sim.state.recovered).toBe(true)
 sim.step(1);expect(sim.state.time).toBe(3)
})
it('aggregates debrief metrics with correct endpoint bins and occupancy',()=>{
 const m=summarize({history:[{callsign:'AA',time:60,kind:'departure',wake:'M',runway:'26L',rot:42}],separations:[0,3.1,4,6],time:60})
 expect(m.bins).toEqual([0,0,0,0,0,1]);expect(m.separations).toEqual([1,1,1,1]);expect(m.rot[1].seconds).toBe(42)
})
it('rolls a bounded CPU budget window independently of frame spacing',()=>{
 resetBudget()
 for(let i=0;i<700;i++){recordPhysics(1);recordRender(1.2,40)}
 expect(reportBudget()).toMatchObject({aircraft:40,cpuP95:2.2,samples:600})
})
