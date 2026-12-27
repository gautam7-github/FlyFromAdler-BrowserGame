import {describe,expect,it} from 'vitest'
import {createPreStagedTestSimulation as createSimulation} from '../../src/model'
import {completeCommand,decision,dockActions,phaseProgress,parseCommand,urgent} from '../../src/controller/core'
describe('Avionics command deck',()=>{
 const sim=createSimulation({seed:'HUD',airport:'ALDER'})
 const arrival=sim.state.aircraft.find(a=>a.kind==='arrival')!
 const departure=sim.state.aircraft.find(a=>a.kind==='departure')!
 it('reserves an emergency slot without adding stale or disabled verbs',()=>{
  expect(dockActions(['land','goaround','speed','minimum','extend'])).toEqual(['land','speed','minimum','goaround'])
  expect(dockActions(['abort'])).toEqual(['abort'])
  expect(dockActions([])).toEqual([])
 })
 it('uses real phase clocks, including pauses and cleanup',()=>{
  const a={...arrival,radioStage:'PILOT_READBACK' as const,radioSince:10,radioUntil:14}
  expect(phaseProgress(a,12)).toBe(.5)
  expect(phaseProgress(a,14)).toBeNull()
  expect(phaseProgress({...a,radioStage:null,mechanical:'TOGA' as const,mechanicalSince:5,mechanicalUntil:15},10)).toBe(.5)
 })
 it('skips autonomous and cleared movements when cycling pending decisions',()=>{
  expect(decision({...arrival,cleared:true})).toBe(false)
  expect(decision({...departure,state:'TAXI_OUT'})).toBe(false)
  expect(decision({...departure,state:'READY_TO_TAXI'})).toBe(true)
  expect(urgent(sim.state,sim.actions)).toContain(arrival)
 })
 it('completes legal verbs, actual runway choices and taxiway tokens',()=>{
  const complete=(v:string)=>completeCommand(v,[arrival,departure],arrival,sim.actions,()=>['28L','28R'],['A','B1'],['R1'])
  expect(complete(arrival.callsign.slice(0,-1))).toBe(arrival.callsign)
  expect(complete(arrival.callsign+' CT')).toBe(arrival.callsign+' CTL')
  expect(complete('RWY 28')).toBe('RWY 28L')
  expect(complete('TAXI R1 VIA B')).toBe('TAXI R1 VIA B1')
  expect(parseCommand('ORBIT RIGHT',[arrival],arrival)).toMatchObject({action:'extend',arg:'right'})
 })
})
