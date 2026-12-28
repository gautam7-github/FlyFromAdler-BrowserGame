import {expect,it} from 'vitest'
import {airports,createPreStagedTestSimulation as createSimulation,FT,graphIndex,KT} from '../../src/model'
import {blastBehind,declaredDistances,pushbackFacing,taxiDynamics,taxiLimit} from '../../src/model/surface/surface-control'
import {parseCommand} from '../../src/controller/core'

const until=(s:ReturnType<typeof createSimulation>,fn:()=>boolean,seconds:number)=>{
 for(let i=0;i<seconds&&!fn();i++)s.step(1)
 expect(fn()).toBe(true)
}
it('speaks the connected nose-out pushback, locks the released stand, and physically stops at the intermediate hold',()=>{
 const sim=createSimulation({airport:'ADLER',mode:'sandbox',seed:'DYNAMIC1',weather:{windSpeed:0}})
 const a=sim.state.aircraft.find(a=>sim.actions(a.id).includes('pushback'))!,oldStand=a.stand
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 const g=graphIndex(airports.ADLER.graph),arc=g.outgoing.get(oldStand)!.find(e=>e.kind==='PUSHBACK_ARC')!
 const face=pushbackFacing(g.sample(arc,arc.length).heading+Math.PI)
 expect(sim.command(a.id,'pushback','NOT A DIRECTION').ok).toBe(false)
 expect(sim.command(a.id,'pushback',face)).toMatchObject({ok:true,message:expect.stringContaining('face '+face)})
 until(sim,()=>a.state==='READY_TO_TAXI',180)
 const internal=sim.state as typeof sim.state&{standBuffers?:Record<string,number>}
 expect(internal.standBuffers?.[oldStand]).toBeGreaterThan(sim.state.time+245)
 const plan=sim.previewRoute(a.id,'IHP:APRON')!
 expect(plan.limit).toBe('APRON')
 expect(sim.command(a.id,'taxi','IHP:APRON').ok).toBe(true)
 until(sim,()=>a.nodeId==='APRON'&&a.state==='HOLD_POSITION',540)
 expect(a).toMatchObject({gs:0,authority:null,parkingBrake:true})
 expect(sim.actions(a.id)).toContain('taxi')
 expect(parseCommand('TAXI VIA NOVEMBER HOLD SHORT JULIETT',[a],a)).toMatchObject({action:'taxi',arg:'IHP:BEFORE-J VIA N'})
})
it('limits turning geometry and scales ground acceleration/braking with weight and surface',()=>{
 const sim=createSimulation({airport:'ADLER',mode:'sandbox',seed:'DYNAMIC1'})
 const a=sim.state.aircraft[0],g=graphIndex(airports.ADLER.graph)
 const lane=g.graph.edges.find(e=>e.kind==='TAXILANE')!,long=g.graph.edges.find(e=>e.kind==='TAXIWAY'&&e.speedKt>=20)!
 expect(taxiLimit(lane)).toBeLessThanOrEqual(8);expect(taxiLimit(long)).toBeGreaterThanOrEqual(20)
 const narrow=taxiDynamics({...a,wake:'M',fuel:1100},'DRY'),wide=taxiDynamics({...a,wake:'H',fuel:2500},'WET')
 expect(wide.accel).toBeLessThan(narrow.accel);expect(wide.brake).toBeLessThan(narrow.brake)
 const leader={...a,wake:'H' as const,x:0,y:0,z:0,heading:0,length:60,parkingBrake:false,authority:'TAXI_ROUTE' as const,gs:4*KT}
 expect(blastBehind(leader,{x:0,y:-90})).toBe(true)
 expect(blastBehind(leader,{x:0,y:-109})).toBe(false)
 expect(blastBehind(leader,{x:55,y:-90})).toBe(false)
 expect(blastBehind({...leader,authority:'PUSHBACK'},{x:0,y:-90})).toBe(false)
})
it('requires both EDCT and timed APPREQ; issues a one-minute LUAW warning without taking off',()=>{
 const sim=createSimulation({airport:'ADLER',mode:'sandbox',seed:'FLOW2026',weather:{windSpeed:0}})
 const a=sim.state.aircraft.find(a=>a.kind==='departure')!,r=sim.state.runways.find(r=>r.id===a.runway)!,h=r.holds[0]
 const n=airports.ADLER.graph.nodes.find(n=>n.id===r.id+':'+h.id)!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 Object.assign(a,{state:'HOLD_SHORT',stand:'',rampStage:null,authority:null,parkingBrake:true,nodeId:n.id,edgeId:'',edgeProgress:0,runway:r.id,hold:h.id,x:n.x,y:n.y,offset:h.offset,gs:0,flow:{required:true,slot:480}})
 expect(declaredDistances(r,300).tora).toBeLessThan(declaredDistances(r,0).tora)
 expect(sim.command(a.id,'takeoff')).toMatchObject({ok:false,message:expect.stringContaining('EDCT')})
 sim.step(180)
 expect(sim.command(a.id,'takeoff')).toMatchObject({ok:false,message:expect.stringContaining('release required')})
 expect(sim.command(a.id,'release').ok).toBe(true)
 until(sim,()=>!!a.flow?.releaseUntil,20)
 expect(a.authority).toBeNull()
 expect(sim.command(a.id,'lineup').ok).toBe(true)
 until(sim,()=>a.state==='LINE_UP'&&a.gs===0&&!a.authority,75)
 sim.step(65)
 expect(a.state).toBe('LINE_UP');expect(a.z).toBe(0)
 expect(sim.state.radio.some(m=>m.text.includes('lined up for one minute'))).toBe(true)
 expect(sim.command(a.id,'takeoff').ok).toBe(true)
 until(sim,()=>a.z>0,100)
 expect(a.z).toBeGreaterThan(0*FT)
})
