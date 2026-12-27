import { describe, expect, it } from 'vitest'
import { createPreStagedTestSimulation as createSimulation, airports, KT } from '../../src/model/index'
import type { Action, Aircraft, Airport, GraphEdge, Point, Simulation, SurfaceGraph } from '../../src/model/types'

const seed='GATE0042'
const distance=(a:Point,b:Point)=>Math.hypot(a.x-b.x,a.y-b.y)
const groundFields=(a:Aircraft)=>[a.x,a.y,a.heading,a.nodeId,a.edgeId,a.edgeProgress]
function checkIdle(sim:Simulation,a:Aircraft,seconds=5){
  const before=groundFields(a)
  expect(a.authority).toBeNull()
  expect(a.parkingBrake).toBe(true)
  expect(a.gs).toBe(0)
  sim.step(seconds)
  expect(groundFields(a)).toEqual(before)
  expect(a.gs).toBe(0)
}
function approve(sim:Simulation,a:Aircraft,act:Action,arg?:string){
  const result=sim.command(a.id,act,arg)
  expect(result.ok,a.callsign+' '+act+' in '+a.state+': '+result.message).toBe(true)
}
function wait(sim:Simulation,a:Aircraft,when:()=>boolean,timeout=60) {
  for(let i=0;i<timeout*5&&!when();i++)sim.step(.2)
  expect(when(),a.callsign+' still '+a.state+' at '+sim.state.time+'s on '+(a.nodeId||a.edgeId)).toBe(true)
}
// Only isolate independent traffic to exercise long single-aircraft chains; keep
// live motion, normal readbacks/timers, engine commands, and the original graph.
function solo(airport:Airport,kind:'departure'|'arrival'){
  const sim=createSimulation({airport,mode:'sandbox',seed,weather:{windSpeed:0}})
  const flight=sim.state.aircraft.find(a=>a.kind===kind&&(kind==='departure'||a.state==='FINAL'))!
  sim.state.aircraft.splice(0,sim.state.aircraft.length,flight)
  sim.state.options.traffic=0
  return {sim,flight}
}
// Orthogonal projection against the JSON itself; do not reuse engine sampleEdge,
// which could otherwise "verify" its own erroneous parametrisation.
function positionError(a:Point,e:GraphEdge,b:Point,p:Aircraft) {
  const dx=b.x-a.x,dy=b.y-a.y
  if(!e.control){
    const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.y-a.y)*dy)/(dx*dx+dy*dy)))
    if(p.gs>0&&Math.cos(p.heading-Math.atan2(dx,dy))<.99999)throw Error('Straight rail heading mismatch: '+e.id)
    return distance(p,{x:a.x+dx*t,y:a.y+dy*t})
  }
  const c=e.control
  let l=0,h=1
  const at=(t:number)=>distance(p,{x:(1-t)**2*a.x+2*(1-t)*t*c.x+t*t*b.x,y:(1-t)**2*a.y+2*(1-t)*t*c.y+t*t*b.y})
  for(let i=0;i<38;i++){
    const a=l+(h-l)/3,b=h-(h-l)/3
    if(at(a)<at(b))h=b;else l=a
  }
  const t=(l+h)/2
  const tangent=Math.atan2((1-t)*(c.x-a.x)+t*(b.x-c.x),(1-t)*(c.y-a.y)+t*(b.y-c.y))
  const expected=tangent+(e.kind==='PUSHBACK_ARC'?Math.PI:0)
  if(p.gs>0&&Math.cos(p.heading-expected)<.99999)throw Error('Curved rail heading mismatch: '+e.id)
  return Math.min(at(0),at(1),at(t))
}
function follow(sim:Simulation,a:Aircraft,done:()=>boolean,seconds=970) {
  const g:SurfaceGraph=airports[sim.state.airport].graph
  const byEdge=new Map(g.edges.map(e=>[e.id,e])), byNode=new Map(g.nodes.map(n=>[n.id,n]))
  const kinds=new Set<string>()
  const dt=.2
  let samples=0, peak=0
  for(let step=0;step<seconds/dt&&!done();step++){
    const before={x:a.x,y:a.y,gs:a.gs,token:a.authority}
    sim.step(dt)
    if(a.z>0 || a.state==='HANDED_OFF') continue
    const moved=distance(a,before)
    const context=()=>a.callsign+' '+a.state+' at '+sim.state.time+' on '+a.edgeId+' / '+a.nodeId
    if(moved>.0001&&!a.authority&&!before.token)throw Error('Ground movement without authority: '+context())
    if(moved>Math.max(before.gs,a.gs)*dt+.25)throw Error('Position jumped '+moved.toFixed(2)+'m: '+context())
    if(!a.authority&&(a.gs!==0||!a.parkingBrake))throw Error('Missing zero-speed parking lock: '+context())
    if(!a.edgeId) {
      if(a.gs>0)throw Error('Moving off an edge: '+context())
      const point=byNode.get(a.nodeId)
      if(!point||distance(a,point)>.06)throw Error('Stopped off-node: '+context())
      continue
    }
    const e=byEdge.get(a.edgeId)
    if(!e)throw Error('Unknown rail: '+context())
    if(a.edgeProgress<-.001||a.edgeProgress>e.length+.001)throw Error('Progress outside rail: '+context())
    if(positionError(byNode.get(e.source)!,e,byNode.get(e.target)!,a)>.06)throw Error('Not on JSON centreline: '+context())
    if(a.gs>e.speedKt*KT+.05&&['TAXIWAY','TAXILANE','PUSHBACK_ARC'].includes(e.kind))throw Error('Above taxi speed on '+e.name+': '+context())
    if(a.authority==='TAXI_ROUTE'&&(!a.clearanceLimitNodeId||!['TAXIWAY','TAXILANE'].includes(e.kind)))throw Error('Taxi exceeded route authority: '+context())
    if(a.authority==='PUSHBACK'&&e.kind!=='PUSHBACK_ARC')throw Error('Pushback not on assigned arc: '+context())
    if(a.authority==='CROSS_RWY'&&e.kind!=='RWY_CROSSING')throw Error('Crossing off crossing edge: '+context())
    samples++;kinds.add(e.kind);peak=Math.max(peak,a.gs)
  }
  expect(done(),a.callsign+' still '+a.state+' at '+sim.state.time+'s; last node '+a.nodeId+' / '+a.edgeId).toBe(true)
  expect(samples).toBeGreaterThan(0)
  return {kinds,peak}
}

describe('FRAGO-01 authority and rails',()=>{
  for(const airport of ['ALDER'] as const){
    it(airport+' keeps pre-shift departures parked until ready and explicitly cleared',()=>{
      const sim=createSimulation({airport,mode:'sandbox',seed})
      const positions=new Map<string,unknown[]>()
      for(let i=0;i<7;i++){
        const active=sim.state.aircraft.filter(a=>a.kind==='departure')
        expect(active.length).toBeGreaterThan(0)
        expect(new Set(active.map(a=>a.stand)).size).toBe(active.length)
        for(const a of active){
          expect(a.state).toBe('PARKED_AT_STAND')
          expect(a.authority).toBeNull();expect(a.gs).toBe(0);expect(a.parkingBrake).toBe(true)
          const n=airports[airport].graph.nodes.find(n=>n.id===a.nodeId)!
          expect(n.kind).toBe('STAND');expect(distance(n,a)).toBeLessThan(.03)
          expect(sim.actions(a.id).includes('pushback')).toBe(a.rampStage==='READY_FOR_PUSHBACK')
          expect(sim.command(a.id,'taxi').ok).toBe(false)
          expect(sim.command(a.id,'takeoff').ok).toBe(false)
          if(positions.has(a.id))expect(groundFields(a)).toEqual(positions.get(a.id))
          positions.set(a.id,groundFields(a))
        }
        sim.step(30)
      }
      expect(positions.size).toBeGreaterThan(3)
    })
    it(airport+' commands pushback, taxi, hold and resume, lineup, then takeoff on actual rails',()=>{
      const {sim,flight:a}=solo(airport,'departure')
      approve(sim,a,'pushback')
      const before=groundFields(a)
      sim.step(.5);expect(groundFields(a)).toEqual(before)
      const pushed=follow(sim,a,()=>a.state==='READY_TO_TAXI',135)
      expect(sim.state.time).toBeGreaterThan(60)
      expect(pushed.kinds.has('PUSHBACK_ARC')).toBe(true);expect(pushed.peak/KT).toBeGreaterThanOrEqual(2.5);expect(pushed.peak/KT).toBeLessThanOrEqual(3.5)
      checkIdle(sim,a)
      expect(sim.command(a.id,'taxi','IMPOSSIBLE VIA ZZ').ok).toBe(false)
      expect(sim.command(a.id,'cross').ok).toBe(false)
      const route=sim.previewRoute(a.id)!
      expect(route.points.length).toBeGreaterThan(1)
      expect(distance(route.points[0],a)).toBeLessThan(.06)
      expect(sim.command(a.id,'taxi',route.destination+' VIA ZZ').ok).toBe(false)
      expect(route.via.length).toBeGreaterThan(0)
      approve(sim,a,'taxi',route.destination+' VIA '+route.via.join(' '))
      wait(sim,a,()=>a.state==='TAXI_OUT'&&a.gs>.5)
      expect(a.authority).toBe('TAXI_ROUTE')
      expect(a.clearanceLimitNodeId).toBe(route.limit)
      approve(sim,a,'hold')
      sim.step(.1)
      expect(a.pending).toBe('hold')
      wait(sim,a,()=>a.state==='HOLD_POSITION')
      checkIdle(sim,a)
      approve(sim,a,'taxi')
      const taxi=follow(sim,a,()=>a.state==='HOLD_SHORT')
      expect(taxi.kinds.has('TAXIWAY')).toBe(true)
      expect(a.nodeId).toBe(route.limit)
      checkIdle(sim,a,10)
      expect(sim.command(a.id,'cross').ok).toBe(false)
      approve(sim,a,'lineup')
      const lineup=follow(sim,a,()=>a.state==='LINE_UP'&&a.gs===0&&!a.pending&&!a.authority&&sim.state.time-a.since>5,90)
      expect(lineup.kinds.has('RWY_ENTRY')).toBe(true)
      approve(sim,a,'takeoff')
      const roll=follow(sim,a,()=>a.state==='CLIMB_OUT',100)
      expect(roll.kinds.has('RUNWAY')).toBe(true)
      expect(sim.state.stats.departures).toBe(1)
    })
    it(airport+' keeps an occupied release clear under incoming traffic',()=>{
      const sim=createSimulation({airport,mode:'sandbox',seed,traffic:3,weather:{windSpeed:0}})
      const a=sim.state.aircraft[0], stand=a.stand
      approve(sim,a,'pushback')
      wait(sim,a,()=>a.state==='READY_TO_TAXI',135)
      for(let i=0;i<30;i++){
        checkIdle(sim,a,10)
        const parked=sim.state.aircraft.find(b=>b!==a&&b.stand===stand)
        if(parked)expect(distance(a,parked)).toBeGreaterThanOrEqual((a.span+parked.span)/2+3)
      }
      expect(sim.state.aircraft.filter(b=>b.kind==='departure').length).toBeGreaterThan(3)
    },15000)
    it(airport+' revokes the current taxi token in place on a runway switch',()=>{
      const {sim,flight:a}=solo(airport,'departure')
      approve(sim,a,'pushback');wait(sim,a,()=>a.state==='READY_TO_TAXI',135)
      approve(sim,a,'taxi');wait(sim,a,()=>a.state==='TAXI_OUT'&&a.gs>.5)
      const prev=groundFields(a),original=a.clearanceLimitNodeId
      expect(sim.changeConfiguration().ok).toBe(true)
      expect(a.state).toBe('HOLD_POSITION')
      expect(groundFields(a)).toEqual(prev)
      checkIdle(sim,a,10)
      const preview=sim.previewRoute(a.id)!
      expect(preview.limit).not.toBe(original)
      approve(sim,a,'taxi');follow(sim,a,()=>a.state==='HOLD_SHORT',850)
      expect(a.nodeId).toBe(preview.limit)
    })
    it(airport+' stops after vacating, requires taxi, and parks nose-in at a real stand',()=>{
      const {sim,flight:a}=solo(airport,'arrival')
      approve(sim,a,'land')
      wait(sim,a,()=>a.state==='ROLLOUT',220)
      const arrival=follow(sim,a,()=>a.state==='HOLD_AFTER_VACATE',180)
      expect(arrival.kinds.has('RWY_EXIT')).toBe(true)
      checkIdle(sim,a,20)
      if(airport==='ALDER')expect(sim.changeConfiguration().ok).toBe(false)
      approve(sim,a,'handoff');wait(sim,a,()=>a.frequency==='GND',20)
      let plan=sim.previewRoute(a.id)!
      expect(plan).toBeTruthy()
      const destination=plan.destination
      approve(sim,a,'taxi',destination)
      if(airport==='ALDER'){
        wait(sim,a,()=>a.state==='TAXI_IN'&&a.gs>.1)
        expect(sim.changeConfiguration().ok).toBe(false)
        approve(sim,a,'hold')
        wait(sim,a,()=>a.state==='HOLD_POSITION')
        expect(sim.changeConfiguration().ok).toBe(false)
        checkIdle(sim,a)
        approve(sim,a,'taxi',destination)
      }
      follow(sim,a,()=>a.state==='HOLD_SHORT'||a.state==='PARKED_AT_STAND')
      if(airport==='ALDER'){
        expect(a.state).toBe('HOLD_SHORT');expect(a.crossRunway).toBe('28L')
        expect(a.nodeId).toBe('28L:F:CROSS')
        checkIdle(sim,a,15)
        expect(sim.command(a.id,'taxi',destination).ok).toBe(false)
        expect(sim.command(a.id,'cross','01R').ok).toBe(false)
        approve(sim,a,'cross','28L')
        const cross=follow(sim,a,()=>sim.state.stats.crossings===1,75)
        expect(cross.kinds.has('RWY_CROSSING')).toBe(true)
        checkIdle(sim,a)
        plan=sim.previewRoute(a.id)!
        expect(plan.destination).toBe(destination)
        expect(sim.changeConfiguration().ok).toBe(true)
        approve(sim,a,'taxi',destination)
        follow(sim,a,()=>a.state==='PARKED_AT_STAND')
      }
      expect(a.state).toBe('PARKED_AT_STAND')
      const stand=airports[airport].graph.nodes.find(n=>n.id===a.nodeId)!
      expect(stand.kind).toBe('STAND')
      expect(stand.id).toBe(destination)
      expect(Math.cos(a.heading-stand.heading!)).toBeCloseTo(1,4)
      checkIdle(sim,a,.5)
      expect(sim.state.stats.arrivals).toBe(1)
      sim.step(125)
      expect(sim.state.aircraft.some(b=>b.id===a.id&&b.stand===destination)).toBe(true)
      expect(a.rampStage).toBe('DEBOARDING')
    })
  }
  for(const [windDir,runway] of [[250,'26R'],[80,'08L']] as const){
    it('EGKK standby '+runway+' taxi authority never traverses the active strip',()=>{
      const sim=createSimulation({airport:'ALDER',mode:'sandbox',seed,maintenance:true,weather:{windSpeed:0,windDir}})
      sim.state.aircraft.splice(1);sim.state.options.traffic=0
      const a=sim.state.aircraft[0]
      const r=sim.state.runways.find(r=>r.active==='MIX')!
      expect(r.id).toBe(runway)
      approve(sim,a,'pushback');wait(sim,a,()=>a.state==='READY_TO_TAXI',135)
      const lateral=(p:Point)=>(p.x-r.start.x)*Math.cos(r.heading)-(p.y-r.start.y)*Math.sin(r.heading)
      const side=Math.sign(lateral(a))
      for(const h of r.holds){
        const plan=sim.previewRoute(a.id,h.id)
        if(!plan)continue // Aircraft-specific length restrictions can exclude intersections.
        for(const p of plan.points)expect(side*lateral(p)).toBeGreaterThan(89.95)
      }
      approve(sim,a,'taxi')
      follow(sim,a,()=>a.state==='HOLD_SHORT')
      expect(a.runway).toBe(runway)
      expect(side*lateral(a)).toBeGreaterThan(89.95)
    })
  }
  it('resolves Gatwick N/L opposing traffic and still permits the arriving flight to reach ST2',()=>{
    // TWR00000 originally left the departing TNG14 and arriving HRP2718
    // facing each other indefinitely on different but only 22 m apart roads.
    const sim=createSimulation({airport:'ALDER',mode:'shift',duration:30,difficulty:'ranked',seed:'TWR00000'})
    const [first,second,,inbound]=sim.state.aircraft
    sim.state.aircraft.splice(0,sim.state.aircraft.length,first,second,inbound)
    sim.state.options.traffic=0
    approve(sim,inbound,'land');approve(sim,first,'pushback');sim.step(1)
    approve(sim,second,'pushback')
    let minGap=Infinity
    for(let i=0;i<1120&&inbound.state!=='PARKED_AT_STAND';i++){
      for(const a of [first,second,inbound]){
        const destination=a===inbound?'ST2':''
        if(sim.actions(a.id).includes('correct')){approve(sim,a,'correct');continue}
        if(sim.actions(a.id).includes('handoff')){approve(sim,a,'handoff');continue}
        if(sim.actions(a.id).includes('taxi')&&sim.previewRoute(a.id,destination))
          approve(sim,a,'taxi',destination)
      }
      sim.step(1)
      if(inbound.z===0)minGap=Math.min(minGap,distance(first,inbound)-(first.span+inbound.span)/2)
    }
    expect(minGap).toBeGreaterThanOrEqual(2.99)
    expect(first.state).toBe('HOLD_SHORT')
    expect(second.state).toBe('HOLD_SHORT')
    expect(inbound.state).toBe('PARKED_AT_STAND')
    expect(inbound.nodeId).toBe('ST2')
  })
  it('keeps traffic clear on the opposing SFO taxi routes and reaches B01R on pavement',()=>{
    const sim=createSimulation({airport:'ALDER',mode:'sandbox',seed,weather:{windSpeed:0}})
    const group=sim.state.aircraft.filter(a=>a.kind==='departure').slice(0,3)
    sim.state.aircraft.splice(0,sim.state.aircraft.length,...group);sim.state.options.traffic=0
    for(const a of group)approve(sim,a,'pushback')
    wait(sim,group[0],()=>group.every(a=>a.state==='READY_TO_TAXI'),145)
    const [lead,skw,asa]=group
    approve(sim,lead,'taxi')
    if(sim.previewRoute(skw.id,'B01R'))approve(sim,skw,'taxi','B01R')
    // Pending readbacks already reserve opposite-direction corridor capacity.
    expect(sim.command(asa.id,'taxi').ok).toBe(false)
    const stopped=groundFields(asa)
    let minGap=Infinity
    for(let i=0;i<5900&&group.some(a=>a.state!=='HOLD_SHORT');i++){
      sim.step(.2)
      if(skw.state==='READY_TO_TAXI'&&!skw.pending&&i%25===0&&sim.previewRoute(skw.id,'B01R'))approve(sim,skw,'taxi','B01R')
      if(asa.state==='READY_TO_TAXI'&&!asa.pending&&i%25===0) {
        expect(groundFields(asa)).toEqual(stopped)
        if(sim.previewRoute(asa.id))approve(sim,asa,'taxi')
      }
      for(const a of group)for(const b of group)if(a!==b){
        minGap=Math.min(minGap,distance(a,b)-(a.span+b.span)/2)
      }
    }
    expect(minGap).toBeGreaterThanOrEqual(2.99)
    expect(group.every(a=>a.state==='HOLD_SHORT')).toBe(true)
    expect(new Set(group.map(a=>a.nodeId)).size).toBe(3)
    expect(skw.nodeId).toBe('01R:B01R')
    const node=airports.ALDER.graph.nodes.find(n=>n.id===skw.nodeId)!
    expect(distance(skw,node)).toBeLessThan(.03)
    expect(Math.cos(skw.heading-node.heading!)).toBeCloseTo(1,4)
  })
  it('holds a second F crossing until the first aircraft clears the downstream taxiway',()=>{
    const sim=createSimulation({airport:'ALDER',mode:'sandbox',seed,weather:{windSpeed:0}})
    const lead=sim.state.aircraft.find(a=>a.crossRunway==='28L')!
    const follower=sim.state.aircraft.find(a=>a.state==='FINAL')!
    sim.state.aircraft.splice(0,sim.state.aircraft.length,lead,follower);sim.state.options.traffic=0
    approve(sim,lead,'cross')
    approve(sim,follower,'land')
    wait(sim,follower,()=>follower.state==='HOLD_AFTER_VACATE',300)
    expect(lead.nodeId).toBe('28L:F:done')
    approve(sim,follower,'handoff');wait(sim,follower,()=>follower.frequency==='GND',20)
    approve(sim,follower,'taxi')
    wait(sim,follower,()=>follower.state==='HOLD_SHORT',300)
    expect(sim.command(follower.id,'cross').ok).toBe(false)
    checkIdle(sim,follower)
    approve(sim,lead,'taxi')
    wait(sim,lead,()=>distance(lead,airports.ALDER.graph.nodes.find(n=>n.id==='28L:F:done')!)>100,70)
    approve(sim,follower,'cross')
    wait(sim,follower,()=>sim.state.stats.crossings===2,70)
    expect(follower.nodeId).toBe('28L:F:done')
  })
  it('anchors both reported SFO positions to real taxiway nodes',()=>{
    const g=airports.ALDER.graph
    for(const id of ['01R:B01R','28L:F:CROSS']){
      const n=g.nodes.find(n=>n.id===id)!
      expect(n.kind).toBe('HOLD_SHORT')
      expect(g.edges.some(e=>e.kind==='TAXIWAY'&&e.target===id)).toBe(true)
      expect(g.edges.some(e=>e.source===id&&e.kind===(id.includes('CROSS')?'RWY_CROSSING':'RWY_ENTRY'))).toBe(true)
    }
    const sim=createSimulation({airport:'ALDER',seed})
    const a=sim.state.aircraft.find(a=>a.crossRunway==='28L')!
    const e=g.edges.find(e=>e.kind==='RWY_CROSSING'&&e.source===a.nodeId)!
    const b=g.nodes.find(n=>n.id===e.target)!
    expect(a.nodeId).toBe('28L:F:CROSS')
    expect(Math.cos(a.heading-Math.atan2(b.x-a.x,b.y-a.y))).toBeCloseTo(1,3)
    checkIdle(sim,a,20)
  })
})
