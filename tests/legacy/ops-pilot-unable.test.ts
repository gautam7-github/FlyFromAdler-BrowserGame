import {expect,it} from 'vitest'
import {createPreStagedTestSimulation as createSimulation,graphIndex,airports,KT,locate} from '../../src/model'

it('transmits an intersection request and the pilot requests full length without moving',()=>{
 const sim=createSimulation({mode:'sandbox',seed:'UNABLE01'}),s=sim.state,a=s.aircraft[0]
 const hold=graphIndex(airports.ALDER.graph).nodes.get('26L:A3')!
 s.aircraft.splice(1);s.options.traffic=0
 Object.assign(a,{type:'A388',wake:'J',state:'HOLD_SHORT',nodeId:hold.id,runway:'26L',hold:'A3',offset:62,parkingBrake:true,authority:null,x:hold.x,y:hold.y})
 expect(sim.actions(a.id)).toContain('intersection')
 expect(sim.command(a.id,'intersection','B1')).toMatchObject({ok:true,message:'Await pilot response.'})
 sim.step(20)
 expect(s.radio.some(x=>x.from==='TOWER'&&x.text.includes('use intersection B1'))).toBe(true)
 expect(s.radio.some(x=>x.from===a.callsign&&/Unable, intersection departure, require full length/.test(x.text))).toBe(true)
 expect(a).toMatchObject({nodeId:hold.id,state:'HOLD_SHORT',gs:0,parkingBrake:true,authority:null})
})

it('reads back unable for an unreachable rapid exit, rather than inventing a route',()=>{
 const sim=createSimulation({mode:'sandbox',seed:'UNABLE02'}),s=sim.state,a=s.aircraft.find(a=>a.kind==='arrival')!
 s.aircraft.splice(0,s.aircraft.length,a);s.options.traffic=0
 const r=s.runways.find(r=>r.id===a.runway)!,travel=r.length-15
 Object.assign(a,{...locate(r,travel),travel,z:0,gs:0*KT,ias:0,state:'ROLLOUT',authority:'LAND',rolled:0})
 expect(sim.actions(a.id)).toContain('expedite')
 expect(sim.command(a.id,'expedite')).toMatchObject({ok:true,message:'Await pilot response.'})
 sim.step(20)
 expect(s.radio.some(x=>x.from==='TOWER'&&x.text.includes('expedite vacate'))).toBe(true)
 expect(s.radio.some(x=>x.from===a.callsign&&/Unable, rapid exit/.test(x.text))).toBe(true)
 expect(a.expedited).toBe(false)
 expect(a.gs).toBe(0)
})
