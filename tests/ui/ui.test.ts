import { describe,it,expect } from 'vitest'
import { createPreStagedTestSimulation as createSimulation, type Aircraft } from '../../src/model'
import {parseCommand,commands,byKey,keyAction,getPhase,kt,ft,stripGroup,urgent,time,csv} from '../../src/controller/core'

const egkk=createSimulation({airport:'EGLL',seed:'TEST2026'}),sfo=createSimulation({airport:'EGLL',seed:'TEST2026'})
function pick(a:Aircraft[],kind:string){return a.find(x=>x.kind===kind)!}
const arr=pick(egkk.state.aircraft,'arrival'),dep=pick(egkk.state.aircraft,'departure')
const parse=(v:string,a?:Aircraft)=>parseCommand(v,[...egkk.state.aircraft,...sfo.state.aircraft],a)

describe('flight board',()=>{
 it('maps arriving, departing, taxiing, crossing and lined-up traffic to the right bays',()=>{
  expect(stripGroup(arr)).toBe(3);expect(stripGroup(dep)).toBe(0)
  expect(stripGroup({...dep,state:'LINE_UP'})).toBe(2)
  expect(stripGroup({...dep,state:'TAXI_OUT'})).toBe(1)
  expect(stripGroup({...arr,state:'HOLD_SHORT',crossRunway:'28L'})).toBe(1)
 })
 it('labels the active course until established, including landing clearance',()=>{
  for(const kind of ['PATTERN','SIDESTEP','INTERCEPT'] as const){
   const a:Aircraft={...arr,state:'APPROACH',distance:23.8*1852,fms:{kind}}
   expect(getPhase(a)).toBe(kind+' · 23.8 NM')
   expect(getPhase({...a,state:'FINAL',cleared:true})).toBe(kind+' · 23.8 NM · CLEARED')
  }
  expect(getPhase({...arr,state:'FINAL',fms:undefined})).toMatch(/^FINAL/)
  expect(getPhase({...arr,state:'APPROACH',fms:undefined})).toMatch(/^APPROACH/)
 })
 it('selects an actionable aircraft and hides queued readbacks',()=>{
  const sim=createSimulation({seed:'TEST2026'})
  const first=urgent(sim.state,sim.actions)[0]
  expect(first.kind).toBe('arrival');expect(sim.command(first.id,'land').ok).toBe(true)
  expect(urgent(sim.state,sim.actions).map(a=>a.id)).not.toContain(first.id)
 })
 it('formats aviation units and session times',()=>{
  expect(kt(1852/3600*160)).toBe(160);expect(ft(304.8)).toBe(1000)
  expect(time(1800)).toBe('30:00');expect(time(3600)).toBe('01:00:00');expect(time(13,true)).toBe('00:00:13')
 })
})
describe('command input',()=>{
 it('keeps taxi and takeoff distinct and uses H contextually',()=>{
  expect(Object.values(commands).filter(([key])=>key).length).toBe(Object.keys(byKey).length+1)
  expect(keyAction('T',['taxi'])).toBe('taxi')
  expect(keyAction('K',['lineup','takeoff'])).toBe('takeoff')
  expect(keyAction('T',['lineup','takeoff'])).toBe('taxi')
  expect(keyAction('H',['hold'])).toBe('hold')
  expect(keyAction('H',['handoff'])).toBe('handoff')
  expect(keyAction('P',['pushback'])).toBe('pushback')
  expect(keyAction('Q',['hold'])).toBe('hold')
  expect(byKey.L).toBe('lineup');expect(byKey.C).toBe('land')
 })
 it('handles compact clearances on selected flights and explicit callsigns',()=>{
  expect(parse(arr.callsign.toLowerCase()+' l'+arr.runway.toLowerCase())).toEqual({id:arr.id,action:'land'})
  expect(parse(dep.callsign+' L'+dep.runway)).toEqual({id:dep.id,action:'lineup'})
  expect(parse('C'+arr.runway,arr)).toEqual({id:arr.id,action:'land'})
  expect(parse('GA',arr)).toEqual({id:arr.id,action:'goaround'})
  expect(parse('LUAW',dep)).toEqual({id:dep.id,action:'lineup'})
  expect(parse('J N2',dep)).toEqual({id:dep.id,action:'intersection',arg:'N2'})
  expect(parse('CTO '+dep.runway,dep)).toEqual({id:dep.id,action:'takeoff'})
 })
 it('parses push, named routes, stop and crossing authorities without accepting trailing commands',()=>{
  expect(parse('RWY 1R',dep)).toEqual({id:dep.id,action:'assign',arg:'01R'})
  expect(parse('RWY 28L EXTRA',dep)).toHaveProperty('error')
  expect(parse(dep.callsign+' PUSH')).toEqual({id:dep.id,action:'pushback'})
  expect(parse('TAXI A3 VIA N, J',dep)).toEqual({id:dep.id,action:'taxi',arg:'A3 VIA N J'})
  expect(parse('TAXI T2-1',arr)).toEqual({id:arr.id,action:'taxi',arg:'T2-1'})
  expect(parse('HOLD',dep)).toEqual({id:dep.id,action:'hold'})
  const x={...arr,state:'HOLD_SHORT' as const,crossRunway:'28L'}
  expect(parse('CROSS 28L',x)).toEqual({id:x.id,action:'cross'})
  for(const cmd of ['CROSS','CROSS 28R','HOLD GO','PUSH 26L','TAXI','TAXI A3 VIA','TAXI A3 EXTRA','TAXI A3 VIA A ;']){
   expect(parse(cmd,x)).toHaveProperty('error')
  }
 })
 it('converts live radio commands into explicit push, taxi, hold, and resume',()=>{
  const sim=createSimulation({airport:'ALDER',seed:'TEST2026'})
  const a=pick(sim.state.aircraft,'departure')
  const send=(cmd:string)=>{
   const parsed=parseCommand(a.callsign+' '+cmd,sim.state.aircraft)
   if('error' in parsed)throw Error(parsed.error)
   const result=sim.command(parsed.id,parsed.action,parsed.arg)
   expect(result.ok,result.message).toBe(true)
  }
  expect(getPhase(a)).toBe('STAND '+a.stand)
  send('PUSH')
  for(let i=0;i<360&&a.state!=='READY_TO_TAXI';i++)sim.step(1)
  expect(a.state).toBe('READY_TO_TAXI')
  const r=sim.previewRoute(a.id)!
  expect(r.points.length).toBeGreaterThan(2)
  send('TAXI '+r.destination+' VIA '+r.via.join(' '))
  for(let i=0;i<22;i++)sim.step(1)
  expect(a.state).toBe('TAXI_OUT')
  send('HOLD')
  for(let i=0;i<20&&a.pending;i++)sim.step(1)
  expect(a.state).toBe('HOLD_POSITION')
  expect(sim.previewRoute(a.id)?.points[0].x).toBeCloseTo(a.x,3)
  send('T')
  for(let i=0;i<22;i++)sim.step(1)
  expect(a.state).toBe('TAXI_OUT')
 })
 it('validates assignments and numbers before sending',()=>{
  expect(parse('CTO 08R',dep)).toHaveProperty('error');expect(parse('BOGUS GA',arr)).toHaveProperty('error')
  expect(parse('HDG 361',dep)).toHaveProperty('error');expect(parse('SPD 40',arr)).toHaveProperty('error')
  expect(parse('SPD 160',arr)).toEqual({id:arr.id,action:'speed',arg:160})
  expect(parse('SPD 75',arr)).toEqual({id:arr.id,action:'speed',arg:75})
  expect(parse('ALT 4500',arr)).toEqual({id:arr.id,action:'altitude',arg:4500})
  expect(parse('ALT 200',arr)).toHaveProperty('error')
  expect(parse('HDG 220',dep)).toEqual({id:dep.id,action:'heading',arg:220})
 })
 it('produces consistent CSV rows',()=>{
  expect(csv([{flight:'A"B',note:'a,b'}])).toBe('flight,note\r\n"A""B","a,b"')
 })
})

describe('surface chart',()=>{
 it('uses the graph for paved curves and runway placement, without any decorative aircraft',async()=>{
  // Canvas spy records the shared-path geometry without requiring a browser.
  const old=globalThis.Path2D
  class Path {
   curves:number[][]=[]
   constructor(readonly data=''){}
   moveTo(){}
   lineTo(){}
   quadraticCurveTo(...values:number[]){this.curves.push(values)}
   addPath(path:Path){this.curves.push(...path.curves)}
  }
  Object.defineProperty(globalThis,'Path2D',{value:Path,writable:true,configurable:true})
  try{
   const {paintBase,surface}=await import('../../src/view/canvas/map')
   const {prefDefaults}=await import('../../src/controller/core')
   const camera={x:0,y:0,cx:500,cy:400,w:1000,h:800,scale:.17}
   for(const airport of ['EGLL'] as const){
    const state=structuredClone(createSimulation({airport,seed:'TEST2026'}).state)
    const idx=surface(state),curves=new Set<string>(),translations=new Set<string>(),paths:string[]=[]
    const g=new Proxy({
     quadraticCurveTo:(...values:number[])=>curves.add(values.join(',')),
     translate:(...values:number[])=>translations.add(values.join(',')),
     stroke:(path?:Path)=>path?.curves.forEach(values=>curves.add(values.join(','))),
     fill:(path?:Path)=>{if(path)paths.push(path.data)}
    },{get:(obj,key)=>Reflect.get(obj,key)??(()=>{})}) as unknown as CanvasRenderingContext2D
    for(const r of state.runways)r.start={x:99999,y:99999}
    paintBase(g,state,camera,prefDefaults,'airport',false,true)
    for(const e of idx.graph.edges)if(e.control){
     const target=idx.nodes.get(e.target)!
     expect(curves.has([e.control.x,-e.control.y,target.x,-target.y].join(',')),e.id).toBe(true)
    }
    for(const r of state.runways){
     const origin=idx.nodes.get(idx.strips.get(r.id)![0].edge.source)!
     expect(translations.has([origin.x,-origin.y].join(','))).toBe(true)
    }
    expect(translations.has('99999,-99999')).toBe(false)
    expect(paths.some(p=>p.startsWith('M0 -15')||p.startsWith('M0 -9'))).toBe(false)
   }
  }finally{
   if(old)globalThis.Path2D=old
   else Reflect.deleteProperty(globalThis,'Path2D')
  }
 })
})
