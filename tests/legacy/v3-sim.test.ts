import {describe,expect,it} from 'vitest'
import {createPreStagedTestSimulation as createSimulation} from '../../src/model/index'

const open=()=>createSimulation({airport:'ALDER',seed:'V3SIM000',mode:'sandbox',traffic:1.25})
describe('v3 radio, geometry and peak banks',()=>{
 for(const t of [0,.1])it('revokes an unacknowledged clearance at '+t+' s',()=>{
  const sim=open(),a=sim.state.aircraft[0]
  const pos=[a.x,a.y]
  expect(sim.command(a.id,'pushback').ok).toBe(true)
  sim.step(t)
  expect(a.radioStage).toBe(t?'ATC_TX':'QUEUED')
  expect(sim.flightPath(a.id).length).toBeGreaterThan(1)
  expect(sim.cancel(a.id).ok).toBe(true)
  expect(sim.cancel(a.id).ok).toBe(false)
  expect(sim.flightPath(a.id)).toEqual([])
  sim.step(25)
  expect([a.x,a.y]).toEqual(pos)
  expect(a.pending).toBeNull()
  expect(a.authority).toBeNull()
 })
 it('locks cancellation at pilot pause and measures active stage clocks',()=>{
  const sim=open(),a=sim.state.aircraft[0]
  expect(sim.command(a.id,'pushback').ok).toBe(true)
  sim.step(.1)
  expect(a.radioSince).toBeGreaterThan(0)
  sim.step(a.radioUntil+.1)
  expect(a.radioStage).toBe('PILOT_PAUSE')
  expect(sim.cancel(a.id).ok).toBe(false)
  for(let i=0;i<150&&a.pending;i++)sim.step(.1)
  expect(a.rampSince).toBeGreaterThan(0)
  expect(a.rampUntil).toBeGreaterThan(a.rampSince)
 })
 it('draws an actual orbit rather than moving a flight backwards on final',()=>{
  const sim=open(),a=sim.state.aircraft.find(x=>x.state==='APPROACH')!
  const start={x:a.x,y:a.y,d:a.distance}
  expect(sim.command(a.id,'extend','left').ok).toBe(true)
  sim.step(15)
  expect(a.distance).toBeGreaterThan(start.d+10000)
  expect(Math.hypot(a.x-start.x,a.y-start.y)).toBeLessThan(2500)
  expect(sim.flightPath(a.id).length).toBeGreaterThan(20)
 })
 for(const airport of ['ALDER'] as const)it('stages the playable '+airport+' bank without duplicating gates',()=>{
  const sim=createSimulation({airport,mode:'shift',seed:'V3SIM000',traffic:1.25})
  const ramp=sim.state.aircraft.filter(x=>x.state==='PARKED_AT_STAND')
  expect(ramp.filter(a=>sim.actions(a.id).includes('pushback')).length).toBe(airport==='ALDER'?6:9)
  expect(new Set(ramp.map(a=>a.stand)).size).toBe(ramp.length)
 })
})

it('reuses a retired callsign without aliasing the old airframe, including after rewind',()=>{
 const sim=createSimulation({airport:'ALDER',seed:'TWR0001Y',mode:'sandbox',preset:'front',traffic:1})
 const state=sim.state as typeof sim.state & {rng:number;serial:number;nextArrival:number}
 const retired=state.aircraft.find(a=>a.registration==='N30008')!
 expect(retired.id).toBe('CRS2047')
 expect(state.aircraft.every(a=>a.id===a.callsign)).toBe(true)
 // Compact fixture for the observed second CRS2047 at t=3166: skip the
 // intervening handoffs and advance the serial and xorshift stream to
 // the next CRS2047 draw. The real approach scheduler admits the flight.
 state.aircraft.splice(0);state.serial=48;state.rng=4027;state.nextArrival=4
 const check=()=>{
  const a=sim.state.aircraft[0]
  expect(a).toMatchObject({callsign:'CRS2047',registration:'N30049',id:'CRS2047-49',state:'APPROACH'})
  expect(a.z).toBeGreaterThan(0)
  const trace=sim.exportTelemetry() as {positions: {aircraft:{id:string;registration:string}[]}[]}
  expect(trace.positions[0].aircraft).toContainEqual(expect.objectContaining({id:'CRS2047',registration:'N30008'}))
  expect(trace.positions.at(-1)!.aircraft[0]).toMatchObject({id:a.id,registration:a.registration})
 }
 sim.step(5);check()
 sim.step(27);expect(sim.rewind()).toBe(true)
 sim.step(3);check()
})
