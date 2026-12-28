import { describe,it,expect } from 'vitest'
import { createPreStagedTestSimulation as createSimulation, airports, FT, perf } from '../../src/model/index'
import type {Aircraft} from '../../src/model/types'

function quiet(windDir=250){
 const sim=createSimulation({airport:'ADLER',seed:'TWR00001',mode:'sandbox',weather:{windDir,windSpeed:0}})
 sim.state.options.traffic=0
 return sim
}
describe('sustained-traffic regressions at Gatwick',()=>{
 it('stacks two missed approaches separately while they await re-entry',()=>{
  const sim=quiet()
  const arrived=sim.state.aircraft.filter(a=>a.z>0)
  sim.state.aircraft.splice(0,sim.state.aircraft.length,...arrived)
  sim.step(63)
  for(const a of arrived)expect(sim.command(a.id,'goaround').ok).toBe(true)
  sim.step(145)
  expect(arrived.map(a=>a.state)).toEqual(['GO_AROUND','GO_AROUND'])
  expect(Math.abs(arrived[0].z-arrived[1].z)/FT).toBeGreaterThanOrEqual(999.99)
  const levels=arrived.map(a=>a.z)
  sim.step(40)
  expect(arrived.map(a=>a.z)).toEqual(levels)
 })
 it('does not assign adjacent holding points when their wingspans conflict',()=>{
  const sim=quiet()
  sim.state.aircraft.splice(2)
  const [a,b]=sim.state.aircraft
  for(const f of [a,b])expect(sim.command(f.id,'pushback').ok).toBe(true)
  for(let i=0;i<150&&[a,b].some(f=>f.state!=='READY_TO_TAXI');i++)sim.step(1)
  expect(sim.previewRoute(b.id,'M3')).toBeTruthy()
  expect(sim.command(a.id,'taxi','A1').ok).toBe(true)
  expect(sim.previewRoute(b.id,'M3')).toBeNull()
  expect(sim.previewRoute(b.id,'A3')).toBeTruthy()
 })
 it('protects a heavy release after the tug stops and through disconnect',()=>{
  const sim=quiet(80)
  sim.state.aircraft.splice(2)
  const [a,b]=sim.state.aircraft
  function ready(a:Aircraft,stand:string,type:string){
   const n=airports.ADLER.graph.nodes.find(n=>n.id===stand)!
   const {length,span,wake}=perf[type]
   Object.assign(a,{x:n.x,y:n.y,heading:n.heading,track:n.heading,stand,nodeId:stand,type,wake,length,span})
  }
  ready(a,'NT8','B789');ready(b,'NT6','A388')
  expect(sim.command(a.id,'pushback').ok).toBe(true)
  for(let i=0;i<170&&a.state!=='READY_TO_TAXI';i++)sim.step(1)
  const before=sim.previewRoute(a.id,'H3')!
  expect(before).toBeTruthy()
  expect(sim.command(b.id,'pushback').ok).toBe(true)
  for(let i=0;i<120&&b.rampStage!=='TUG_DISCONNECT';i++)sim.step(1)
  expect(b.rampStage).toBe('TUG_DISCONNECT')
  const sep=Math.max((a.span+b.span)/2+3,(a.length+b.length)/2+5)
  const gap=(p:{x:number;y:number})=>Math.hypot(b.x-p.x,b.y-p.y)
  expect(Math.min(...before.points.map(gap))).toBeLessThan(sep)
  const during=sim.previewRoute(a.id,'H3')
  if(during)expect(Math.min(...during.points.map(gap))).toBeGreaterThan(sep)
 })
})
