import {describe,expect,it} from 'vitest'
import {createPreStagedTestSimulation as createSimulation} from '../../src/model'
import {authorizeAirside,opsRunwayBlocked,tickAirside} from '../../src/model/surface/airside'

describe('airside services and runway authority',()=>{
 it.each(['ADLER'] as const)('holds the inspection van pending positive tower approval at %s',airport=>{
  const sim=createSimulation({airport,mode:'sandbox',traffic:0,seed:'OPSROADS'})
  const ops=sim.state.airside!
  ops.nextInspection=0
  sim.step(18)
  const v=ops.vehicles.find(v=>v.kind==='OPS')!
  const r=sim.state.runways.find(r=>r.id===v.runway)!
  expect(v.stage).toBe('REQUEST')
  const hold={x:v.x,y:v.y}
  sim.step(6)
  expect({x:v.x,y:v.y}).toEqual(hold)
  expect(opsRunwayBlocked(ops,r)).toBe(false)
  expect(sim.surfaceClear!(v.id).ok).toBe(true)
  expect(opsRunwayBlocked(ops,r)).toBe(true)
  expect(() => sim.step(45)).not.toThrow()
  expect(opsRunwayBlocked(ops,r)).toBe(false)
  expect(sim.state.radio.some(x=>x.from==='Ops 1'&&x.text.includes('vacated'))).toBe(true)
 })
 it('refuses an inspection crossing without claiming the runway if a departure is lined up',()=>{
  const sim=createSimulation({traffic:1,seed:'OPSHOLD1'})
  const s=sim.state,ops=s.airside!,r=s.runways.find(r=>r.active==='MIX')!
  ops.nextInspection=0
  for(let i=0;i<90;i++)tickAirside(ops,{...s,time:i/4,aircraft:[]},()=>{})
  const v=ops.vehicles[0]
  expect(v.stage).toBe('REQUEST')
  const departure={...s.aircraft.find(a=>a.kind==='departure')!,state:'LINE_UP' as const,runway:r.id}
  expect(authorizeAirside(ops,{...s,aircraft:[departure]},v.id,()=>{})).toContain('priority')
  expect(opsRunwayBlocked(ops,r)).toBe(false)
 })
 it('dispatch alone cannot authorize a fire tender crossing',()=>{
  const sim=createSimulation({mode:'sandbox',traffic:0,seed:'PRIORITY'})
  const state=sim.state,ops=state.airside!,r=state.runways.find(x=>x.active==='MIX')!
  const at=(offset:number)=>({x:r.threshold.x+Math.cos(r.heading)*offset,y:r.threshold.y-Math.sin(r.heading)*offset})
  ops.vehicles.push({...at(65),kind:'ARFF',id:'TENDER-1',name:'Fire 1',stage:'EN_ROUTE',runway:'',path:[at(-120)],target:0})
  const v=ops.vehicles[0]
  const calls:string[]=[]
  for(let t=0;t<15;t+=.25)tickAirside(ops,{...state,time:t},(_from,line)=>calls.push(line))
  expect(v.stage).toBe('REQUEST')
  expect(calls.some(x=>x.includes('priority crossing'))).toBe(true)
  expect(opsRunwayBlocked(ops,r)).toBe(false)
  expect(sim.surfaceClear!(v.id).ok).toBe(true)
  expect(opsRunwayBlocked(ops,r)).toBe(true)
  sim.step(65)
  expect(v.stage).toBe('STANDBY')
  expect(opsRunwayBlocked(ops,r)).toBe(false)
 })
 it('keeps a stopped-aircraft runway closed through a tow and inspection, including reciprocal direction',()=>{
  const s=createSimulation({traffic:1,seed:'OPSFIRE1'}).state,ops=s.airside!,r=s.runways.find(r=>r.active==='MIX')!
  const a={...s.aircraft[0],id:'CASUALTY',emergency:'Hot brakes',runway:r.id,state:'ROLLOUT' as const,z:0,gs:0,x:r.threshold.x,y:r.threshold.y}
  const field={...s,aircraft:[a]},log=()=>{}
  tickAirside(ops,field,log); expect(ops.vehicles.filter(v=>v.kind==='ARFF').length).toBeGreaterThan(1)
  tickAirside(ops,{...field,time:1},log)
  expect(opsRunwayBlocked(ops,r)).toBe(true)
  expect(opsRunwayBlocked(ops,{...r,id:r.reciprocal,reciprocal:r.id})).toBe(true)
  ops.vehicles[0].stage='STANDBY'
  tickAirside(ops,{...field,time:40},log);expect(ops.incident?.phase).toBe('TOW')
  tickAirside(ops,{...field,time:85},log);expect(opsRunwayBlocked(ops,r)).toBe(true)
  tickAirside(ops,{...field,time:90,aircraft:[]},log);expect(ops.incident?.phase).toBe('INSPECT')
  tickAirside(ops,{...field,time:129,aircraft:[]},log);expect(opsRunwayBlocked(ops,r)).toBe(true)
  tickAirside(ops,{...field,time:131,aircraft:[]},log);expect(opsRunwayBlocked(ops,r)).toBe(false)
 })
 it('uses the real rollout and exit rails to tow an emergency landing clear before reopening',()=>{
  const sim=createSimulation({mode:'sandbox',traffic:1,seed:'GXREADY1'})
  const a=sim.state.aircraft.find(x=>x.kind==='arrival')!
  sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
  a.priority=true;a.emergency='Hydraulic fault'
  expect(sim.command(a.id,'land').ok).toBe(true)
  const r=sim.state.runways.find(r=>r.id===a.runway)!
  let closure=false,tow=false,inspect=false
  for(let i=0;i<550;i++){
   sim.step(1)
   const phase=sim.state.airside?.incident?.phase
   if(phase==='ATTENDING'){closure=true;expect(r.status).toBe('CLOSED')}
   if(phase==='TOW'&&a.gs>0){tow=true;expect(r.status).toBe('CLOSED')}
   if(phase==='INSPECT'){inspect=true;expect(r.status).toBe('CLOSED')}
  }
  expect([closure,tow,inspect]).toEqual([true,true,true])
  expect(r.status).toBe('FREE')
  expect(sim.state.radio.some(q=>q.text.startsWith('Under tow via '))).toBe(true)
 })

})
