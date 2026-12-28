import {describe,it,expect} from 'vitest'
import {nearest,crossing,ease,pathLength,decision,hazards} from '../../src/view/canvas/instruments'
import {createPreStagedTestSimulation as createSimulation} from '../../src/model'
describe('v3 scope instruments',()=>{
 it('eases a north-up camera over a bounded continuous interval',()=>{
  expect(ease(0)).toBe(0);expect(ease(1)).toBe(1)
  expect(ease(.34)).toBeGreaterThan(.78)
  for(let i=1;i<=100;i++)expect(ease(i/100)).toBeGreaterThan(ease((i-1)/100))
 })
 it('resolves overlapping 36 px silhouette boxes and floating tags',()=>{
  const hits=[{id:'a',x:0,y:0,w:36,h:36},{id:'b',x:25,y:0,w:36,h:36},{id:'a',x:100,y:80,w:122,h:34}]
  expect(nearest(hits,{x:35,y:20})?.id).toBe('b')
  expect(nearest(hits,{x:221,y:112})?.id).toBe('a')
  expect(nearest(hits,{x:62,y:20})).toBeUndefined()
 })
 it('projects intersecting route segments without extending past a clearance limit',()=>{
  const a={x:0,y:0},b={x:4,y:0},c={x:2,y:1},d={x:2,y:-1}
  expect(crossing(a,b,c,d)).toEqual({x:2,y:0})
  expect(crossing(a,{x:1,y:0},c,d)).toBeUndefined()
  expect(pathLength([a,b,{x:4,y:3}])).toBe(7)
 })
 it('projects a 45 second occupied threshold warning and honours pending radio',()=>{
  const sim=createSimulation({airport:'ADLER',seed:'V3SCOPE1'})
  const a=sim.state.aircraft.find(a=>a.state==='FINAL')!
  expect(decision(a)).toBe(true)
  const r=sim.state.runways.find(r=>r.id===a.runway)!
  r.status='LUAW';a.x=r.threshold.x-300*Math.sin(r.heading);a.y=r.threshold.y-300*Math.cos(r.heading);a.track=r.heading
  expect(hazards(sim,'').length).toBeGreaterThan(0)
  a.pending='land';expect(decision(a)).toBe(false)
 })
})
