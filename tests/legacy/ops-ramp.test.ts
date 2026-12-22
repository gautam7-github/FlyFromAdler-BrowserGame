import {expect,it} from 'vitest'
import {airports,createPreStagedTestSimulation as createSimulation,graphIndex,KT} from '../../src/model'
import {fuelEvent,serviceSchedule,standService,type TurnTask} from '../../src/model/surface/ramp'

it('docks and retracts with aircraft stopped, and refuses pushback against attached service equipment',()=>{
 const sim=createSimulation({airport:'EGLL',mode:'sandbox',seed:'RAMPTEST'})
 sim.state.aircraft.splice(1)
 sim.state.options.traffic=0
 const a=sim.state.aircraft[0]
 const start={x:a.x,y:a.y}
 for(const stage of ['BRIDGE_EXTENDING','GROUND_SERVICING','SERVICE_CLEAR','BRIDGE_RETRACTING'] as const){
  a.rampStage=stage
  expect(sim.actions(a.id)).not.toContain('pushback')
  expect(sim.command(a.id,'pushback')).toMatchObject({ok:false,message:expect.stringMatching(/jetbridge|fuel hose/i)})
  sim.step(.3)
  expect(a).toMatchObject({...start,gs:0,authority:null,parkingBrake:true})
 }
})

it('dual passenger bridges reduce both boarding stages by 30%; bus turns add 10–15 minutes',()=>{
 const sim=createSimulation({seed:'RAMPTEST'})
 const a={...sim.state.aircraft[0],wake:'H' as const}
 const graph=airports.EGLL.graph
 const stand=(id:string)=>graph.nodes.find(x=>x.id===id)!
 const single=standService(stand('NT3'),a),dual=standService(stand('NT6'),a),remote=standService(stand('BAY3'),a)
 expect(single).toMatchObject({bridges:1,fuel:'HYDRANT'})
 expect(dual.bridges).toBe(2)
 expect(remote).toMatchObject({bridges:0,buses:4,powerOut:true,fuel:'TANKER'})
 const base:TurnTask[]=[{stage:'PARKING_SHUTDOWN',seconds:25},{stage:'DEBOARDING',seconds:500},{stage:'BOARDING_AND_LOAD',seconds:800}]
 const durations=(profile:typeof single)=>Object.fromEntries(serviceSchedule(a,base,profile,1).map(({stage,seconds})=>[stage,seconds]))
 const s=durations(single),d=durations(dual),r=durations(remote)
 expect(d.DEBOARDING).toBe(s.DEBOARDING*.7)
 expect(d.BOARDING_AND_LOAD).toBe(s.BOARDING_AND_LOAD*.7)
 const delay=r.PAX_BUS_ARRIVAL+r.PAX_BUS_DEPARTURE-s.DEBOARDING-s.BOARDING_AND_LOAD
 expect(delay).toBeGreaterThanOrEqual(600)
 expect(delay).toBeLessThanOrEqual(900)
})

it.each(['EGLL'] as const)('%s LVP taxis at 10kt to a physical protected hold then lines up continuously', airport=>{
 const sim=createSimulation({airport,mode:'sandbox',seed:'RAMPTEST',weather:{visibility:350,ceiling:150,windSpeed:0}})
 sim.state.aircraft.splice(1);sim.state.options.traffic=0
 const a=sim.state.aircraft[0],g=graphIndex(airports[airport].graph)
 expect(sim.command(a.id,'pushback').ok).toBe(true)
 for(let i=0;i<140&&a.state!=='READY_TO_TAXI';i++)sim.step(1)
 expect(a.state).toBe('READY_TO_TAXI')
 expect(sim.setFollowMe(a.id,true).ok).toBe(true)
 const plan=sim.previewRoute(a.id)!
 expect(plan).toBeTruthy()
 const nominal=g.nodes.get(plan.limit)!
 expect(Math.hypot(plan.points.at(-1)!.x-nominal.x,plan.points.at(-1)!.y-nominal.y)).toBeGreaterThan(60)
 expect(sim.command(a.id,'taxi').ok).toBe(true)
 let max=0
 for(let i=0;i<950&&a.state!=='HOLD_SHORT';i++){sim.step(1);max=Math.max(max,a.gs/KT)}
 expect(a.state).toBe('HOLD_SHORT')
 expect(a.lvpHold).toBe(plan.limit)
 expect(a.nodeId).toBe('')
 expect(a.authority).toBeNull()
 expect(a.parkingBrake).toBe(true)
 expect(max).toBeGreaterThan(9.8)
 expect(max).toBeLessThanOrEqual(10.00001)
 expect(a.followMe).toBeDefined()
 expect(sim.command(a.id,'lineup').ok).toBe(true)
 const position={x:a.x,y:a.y}
 for(let i=0;i<60&&a.state==='HOLD_SHORT';i++){sim.step(.25);expect(Math.hypot(a.x-position.x,a.y-position.y)).toBeLessThan(2)}
 expect(a.state).toBe('LINE_UP')
 expect(a.followMe).toBeUndefined()
 for(let i=0;i<65&&!a.parkingBrake;i++)sim.step(1)
 expect(sim.state.stats.incidents.some(x=>x.text==='Runway incursion')).toBe(false)
})

it.each(['BAY3','BAY4'])('%s uses explicit bus operations with the correct onward procedure',id=>{
 const sim=createSimulation({airport:'EGLL',mode:'sandbox',seed:'RAMPPATH',turnaroundRate:2,weather:{windSpeed:0}})
 const a=sim.state.aircraft.find(a=>a.state==='FINAL')!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 expect(sim.command(a.id,'land').ok).toBe(true)
 for(let i=0;i<330&&a.state!=='HOLD_AFTER_VACATE';i++)sim.step(1)
 expect(sim.command(a.id,'handoff').ok).toBe(true);sim.step(13)
 expect(sim.command(a.id,'taxi',id).ok).toBe(true)
 for(let i=0;i<1100&&a.state!=='PARKED_AT_STAND';i++)sim.step(1)
 expect(a.stand).toBe(id)
 const stages=new Set<string>();const registration=a.registration
 for(let i=0;i<2500&&a.state!=='READY_TO_TAXI'&&a.rampStage!=='READY_FOR_PUSHBACK';i++){
  if(a.rampStage)stages.add(a.rampStage)
  sim.step(1)
 }
 expect(stages).toContain('PAX_BUS_ARRIVAL')
 expect(stages).toContain('PAX_BUS_DEPARTURE')
 expect(a.registration).toBe(registration)
 if(id==='BAY4'){
  expect(a.rampStage).toBe('READY_FOR_PUSHBACK')
  expect(sim.command(a.id,'pushback').ok).toBe(true)
  for(let i=0;i<140&&a.state!=='READY_TO_TAXI';i++)sim.step(1)
  expect(a.nodeId).toMatch(/^BAY4:release/)
 }else{
  expect(stages).toContain('ENGINE_START')
  expect(a.nodeId).toBe(id)
 }
 expect(sim.actions(a.id)).toContain('taxi')
 expect(sim.previewRoute(a.id)).toBeTruthy()
})

it('a deterministic ramp spill holds boarding with brakes set and calls for apron fire cover',()=>{
 const create=(i:number)=>createSimulation({mode:'sandbox',seed:'FIRE'+String(i).padStart(4,'0'),turnaroundRate:2,emergencies:true,weather:{windSpeed:0}})
 let sim=create(0),a=sim.state.aircraft.find(a=>a.state==='FINAL')!
 for(let i=1;i<1800&&(a.emergency||fuelEvent(sim.state.seed,a.id+'|'+a.callsign,true)!=='FUEL_SPILL');i++){
  sim=create(i);a=sim.state.aircraft.find(a=>a.state==='FINAL')!
 }
 expect(fuelEvent(sim.state.seed,a.id+'|'+a.callsign,true)).toBe('FUEL_SPILL')
 expect(fuelEvent(sim.state.seed,a.id+'|'+a.callsign,false)).toBe(null)
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 expect(sim.command(a.id,'land').ok).toBe(true)
 const stepUntil=(cond:()=>boolean,max:number)=>{for(let i=0;i<max&&!cond();i++)sim.step(1);expect(cond()).toBe(true)}
 stepUntil(()=>a.state==='HOLD_AFTER_VACATE',350)
 expect(sim.command(a.id,'handoff').ok).toBe(true);stepUntil(()=>a.frequency==='GND',20)
 expect(sim.command(a.id,'taxi').ok).toBe(true)
 stepUntil(()=>a.rampStage==='FUEL_SPILL',2200)
 const here={x:a.x,y:a.y}
 expect(sim.command(a.id,'pushback')).toMatchObject({ok:false,message:expect.stringMatching(/fire cover/i)})
 sim.step(4)
 expect(a).toMatchObject({...here,gs:0,parkingBrake:true})
 expect(sim.state.radio.some(r=>r.text.includes('Request standby fire cover'))).toBe(true)
 expect(sim.state.airside?.vehicles.some(v=>v.kind==='ARFF')).toBe(true)
 stepUntil(()=>a.rampStage==='BOARDING_AND_LOAD',180)
 expect(a.emergency).toBe('')
 expect(sim.state.runways.some(r=>r.status==='CLOSED'&&r.active!=='CLOSED')).toBe(false)
})
