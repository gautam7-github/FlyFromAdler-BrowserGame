import type { Point } from '../../model/types'
import fleet from '../../model/data/aircraft.json'

type Runway = {
  id:string; reciprocal:string; start:Point; end:Point; threshold:Point
  length:number; width:number; trueDeg:number; displaced:number; tora:number; lda:number
  ils:{glide:number;category:string}; gate:Point
  holds:{id:string;point:Point;offset:number}[]
  exits:{id:string;point:Point;offset:number;rapid:boolean}[]
}
type Node = Point & {id:string;kind:string;heading?:number;bridges?:number;remoteOps?:boolean;powerOut?:boolean;terminal?:string;terminalKind?:'COMMERCIAL'|'CHARTER'|'CARGO';maxCode?:string;marsGroup?:string;marsConflictIds?:string[];runway?:string;hold?:string;stopTurn?:boolean;radius?:number;turnRadius?:number}
type Edge = {id:string;source:string;target:string;kind:string;name:string;length:number;maxSpan:number;speedKt:number;oneWay:boolean;control?:Point;runway?:string;radius?:number;turnRadius?:number}
export type AirportData = {id:string;arp:{lat:number;lon:number};elevationFt:number;variation:number;strips:Runway[][];graph:{nodes:Node[];edges:Edge[]}}
const classes: Record<string,number> = {C:36,D:52,E:65,F:80}
const holdSetback = (r: Runway) => {
  const cat = (r.ils?.category ?? 'I').toUpperCase()
  return cat === 'II' || cat === 'III' ? 107.5 : 90
}
const finite = Number.isFinite
const dist = (a:Point,b:Point) => Math.hypot(a.x-b.x,a.y-b.y)
const near = (a:number,b:number,tol=.05) => Math.abs(a-b) <= tol
const xy = (p:Point) => p && finite(p.x) && finite(p.y)
const legalNode = new Set(['STAND','TAXILANE','TAXI_JUNCTION','HOLD_SHORT','HOLD_AFTER_VACATE','RWY_THRESHOLD','RWY_ENTRY','RWY_EXIT','CROSSING_CLEAR','REMOTE_BAY'])
const legalEdge = new Set(['PUSHBACK_ARC','TAXILANE','TAXIWAY','RWY_ENTRY','RWY_CROSSING','RWY_EXIT','RUNWAY'])
const taxi = new Set(['TAXILANE','TAXIWAY','RWY_CROSSING'])
const direction = (a:Point,b:Point) => Math.atan2(b.x-a.x,b.y-a.y)
const headingDiff = (a:number,b:number) => Math.abs(Math.atan2(Math.sin(a-b),Math.cos(a-b)))
function axis(r:Runway,p:Point) {
  const dx=(r.end.x-r.start.x)/r.length, dy=(r.end.y-r.start.y)/r.length
  const x=p.x-r.start.x, y=p.y-r.start.y
  return {along:x*dx+y*dy, lateral:x*dy-y*dx}
}
// Solve the lateral coordinate polynomial on the actual line / quadratic.
// Testing just endpoint signs misses a curved shortcut crossing a strip twice.
function crosses(r:Runway,a:Point,b:Point,c?:Point){
  const p=axis(r,a),q=axis(r,b),m=axis(r,c??{x:(a.x+b.x)/2,y:(a.y+b.y)/2})
  const A=p.lateral-2*m.lateral+q.lateral,B=2*(m.lateral-p.lateral),C=p.lateral
  const D=B*B-4*A*C
  const roots=Math.abs(A)<1e-8?[-C/B]:D<0?[]:[(-B-Math.sqrt(D))/(2*A),(-B+Math.sqrt(D))/(2*A)]
  return roots.some(t=>{
    const station=(1-t)**2*p.along+2*t*(1-t)*m.along+t*t*q.along
    return t>1e-7&&t<1-1e-7&&station>=0&&station<=r.length
  })
}
// Schematic game values in metres, not operational clearance data. Limiting
// aircraft is the largest allowed by this corridor, not the current traffic.
export function minimumRadius(span:number, tug:boolean) {
  const i=span<=36?0:span<=52?1:span<=65?2:3
  return (tug?[8,10,12,14]:[16,22,28,34])[i]
}
export function quadraticRadius(a:Point,c:Point,b:Point) {
  // q'(t) = 2 (v + t w); curvature numerator is constant. Its largest
  // magnitude is attained where speed is smallest, including both endpoints.
  const vx=c.x-a.x,vy=c.y-a.y,wx=b.x-2*c.x+a.x,wy=b.y-2*c.y+a.y
  const dd=wx*wx+wy*wy
  const t=dd?Math.min(1,Math.max(0,-(vx*wx+vy*wy)/dd)):0
  const speed=Math.hypot(vx+t*wx,vy+t*wy)
  if(speed<1e-6)return 0
  const cross=Math.abs(vx*wy-vy*wx)
  return cross<1e-9?Infinity:2*speed**3/cross
}
function arcLength(a:Point,c:Point,b:Point) {
  // Composite Simpson integration, independent of the engine's sampling resolution.
  const speed=(t:number)=>2*Math.hypot((1-t)*(c.x-a.x)+t*(b.x-c.x),(1-t)*(c.y-a.y)+t*(b.y-c.y))
  let total=speed(0)+speed(1)
  for(let i=1;i<128;i++)total+=(i%2?4:2)*speed(i/128)
  return total/384
}
type Links = Map<string,Edge[]>
function reach(start:Iterable<string>, links:Links, backwards=false, allow:(e:Edge)=>boolean=()=>true) {
  const seen=new Set(start)
  for(const id of seen)for(const e of links.get(id)??[])if(allow(e))seen.add(backwards?e.source:e.target)
  return seen
}
export type FacilityCheckItem = { id: string; kind: string; x: number; y: number; width: number; depth: number }
export type ValidateAirportOptions = { facilities?: FacilityCheckItem[] }
export function validateAirport(data:AirportData, opts?:ValidateAirportOptions):string[] {
  const errors:string[]=[]
  const check=(pass:unknown,msg:string)=>{if(!pass)errors.push(data.id+': '+msg)}
  if(!data.graph || !Array.isArray(data.graph.nodes) || !Array.isArray(data.graph.edges))return [data.id+': missing surface graph']
  const {nodes,edges}=data.graph
  const byID=new Map(nodes.map(n=>[n.id,n]))
  const strips=data.strips.flat()
  const byRunway=new Map(strips.map(r=>[r.id,r]))
  const inbound:Links=new Map(),outbound:Links=new Map()
  const link=(links:Links,id:string,e:Edge)=>{if(!links.has(id))links.set(id,[]);links.get(id)!.push(e)}
  const checkedIDs=new Set<string>()
  const located=nodes.filter(n=>n.kind==='STAND'||n.kind==='REMOTE_BAY')
  const holds=nodes.filter(n=>n.kind==='HOLD_SHORT')
  const aprons=located.map(n=>n.id)
  check(located.length>0 && holds.length>0,'a surface requires stands and hold-short positions')
  check(new Set(nodes.map(n=>n.id)).size===nodes.length,'duplicate node identifiers')
  check(byRunway.size===strips.length&&byRunway.size>0,'missing or duplicate runway identifiers')
  check(finite(data.arp.lat)&&Math.abs(data.arp.lat)<=90&&finite(data.arp.lon)&&Math.abs(data.arp.lon)<=180,'invalid airport reference point')
  check(finite(data.variation)&&finite(data.elevationFt),'invalid variation or elevation')
  for(const n of nodes){
    check(n.id&&legalNode.has(n.kind)&&xy(n),'invalid node '+n.id)
    if(n.runway)check(byRunway.has(n.runway),'unknown runway on node '+n.id)
    if(n.bridges!==undefined)check(n.kind==='STAND'&&(n.bridges===1||n.bridges===2||(n.bridges===0&&n.terminalKind==='CARGO')),'invalid contact bridge capacity '+n.id)
    if(n.remoteOps!==undefined)check(n.kind==='REMOTE_BAY'&&typeof n.remoteOps==='boolean','invalid remote stand mode '+n.id)
    if(n.powerOut!==undefined)check(n.kind==='REMOTE_BAY'&&n.remoteOps===true&&typeof n.powerOut==='boolean','invalid remote power-out flag '+n.id)
    if(n.marsConflictIds?.length){
      for(const cid of n.marsConflictIds){
        const peer=byID.get(cid)
        check(!!peer,'unresolved MARS conflict id '+cid+' on '+n.id)
        check(!!peer?.marsConflictIds?.includes(n.id),'asymmetric MARS conflict '+n.id+' <-> '+cid)
      }
    }
  }
  for(const e of edges){
    const a=byID.get(e.source),b=byID.get(e.target)
    check(e.id&&!checkedIDs.has(e.id),'missing or duplicate edge id '+e.id)
    checkedIDs.add(e.id)
    if(!a||!b){check(false,'unresolved edge endpoints '+e.id);continue}
    check(legalEdge.has(e.kind)&&e.source!==e.target,'invalid edge '+e.id)
    check(e.oneWay===true,'missing direction on '+e.id)
    check(e.maxSpan>0&&finite(e.maxSpan)&&e.speedKt>0&&finite(e.speedKt),'invalid wingspan or speed limit '+e.id)
    if(e.runway)check(byRunway.has(e.runway),'unknown runway on edge '+e.id)
    if(e.kind==='RWY_EXIT'||e.kind==='RWY_CROSSING'){
      const r=byRunway.get(e.runway??'')
      check(r,'missing interface runway '+e.id)
      if(r){
        const h=direction(e.control??a,b)
        const boundary=110
        for(const [type,spec] of Object.entries(fleet)){
          if(Number(spec[1])>e.maxSpan)continue
          const half=Number(spec[2])/2
          const tail=axis(r,{x:b.x-half*Math.sin(h),y:b.y-half*Math.cos(h)})
          check(Math.abs(tail.lateral)>=boundary-.001,'tail clearance below '+boundary+' m for '+type+' on '+e.id)
        }
      }
    }
    if(e.kind==='RWY_CROSSING'){
      const r=byRunway.get(e.runway??'')
      const setback=r?holdSetback(r):90
      check(r&&a.kind==='HOLD_SHORT'&&a.runway===r.id&&b.kind==='CROSSING_CLEAR'&&crosses(r,a,b,e.control)&&
        Math.sign(axis(r,a).lateral)!==Math.sign(axis(r,b).lateral)&&Math.abs(axis(r,b).lateral)>=setback,'invalid crossing geometry '+e.id)
    }
    if(e.kind!=='RUNWAY')for(const [r] of data.strips){
      if(!r)continue
      const assigned=(id?:string)=>id===r.id||id===r.reciprocal
      if(assigned(e.runway)&&['RWY_ENTRY','RWY_EXIT','RWY_CROSSING'].includes(e.kind))continue
      check(!crosses(r,a,b,e.control),'unprotected crossing of '+r.id+' on '+e.id)
    }
    if(e.kind==='TAXIWAY')check(e.name?.trim()&&e.speedKt<=25,'unnamed or overspeed taxiway '+e.id)
    if(e.kind==='TAXILANE')check(e.speedKt<=12,'taxilane above 12 knots '+e.id)
    if(e.kind==='PUSHBACK_ARC')check((a.kind==='STAND'||a.kind==='REMOTE_BAY'&&a.remoteOps===true&&a.powerOut===false)&&e.control&&e.speedKt>=2.5&&e.speedKt<=3.5,'invalid pushback arc '+e.id)
    const tug=e.kind==='PUSHBACK_ARC'||(b.kind==='STAND'&&e.speedKt<=3)
    const limit=minimumRadius(e.maxSpan,tug)
    if(e.control){
      check(xy(e.control),'nonfinite Bezier control on '+e.id)
      const radius=quadraticRadius(a,e.control,b)
      check(radius+.08>=limit,'fillet radius '+radius.toFixed(2)+' m below '+limit+' m on '+e.id)
      if(e.kind==='TAXIWAY'&&headingDiff(direction(a,e.control),direction(e.control,b))>=Math.PI*.45)check(e.speedKt<=10,'sharp taxiway turn above 10 knots '+e.id)
    }
    for(const declared of [e.radius,e.turnRadius])if(declared!==undefined)check(declared>=limit,'declared turn radius below '+limit+' m on '+e.id)
    const actual=e.control?arcLength(a,e.control,b):dist(a,b)
    check(e.length>0&&near(e.length,actual,Math.max(.045,actual*.0005)),'edge length does not match geometry '+e.id)
    link(inbound,e.target,e);link(outbound,e.source,e)
  }
  const standsFromRunways=reach(edges.filter(e=>e.kind==='RWY_EXIT').map(e=>e.target),outbound,false,e=>taxi.has(e.kind))
  const liveHolds=holds.filter(n=>(outbound.get(n.id)??[]).some(e=>e.kind==='RWY_ENTRY')).map(n=>n.id)
  const holdsFromStands=reach(aprons,outbound,false,e=>e.kind==='PUSHBACK_ARC'||taxi.has(e.kind))
  const routeToStand=reach(aprons,inbound,true,e=>taxi.has(e.kind))
  const routeToHold=reach(liveHolds,inbound,true,e=>taxi.has(e.kind))
  // Connectivity is capacity- and direction-sensitive. Derive both reciprocal
  // flow plans dynamically from the airport's strips (zero hardcoded runway names).
  const flowA = data.strips.map(pair => pair[0]?.id).filter((id): id is string => !!id)
  const flowB = data.strips.map(pair => pair[1]?.id).filter((id): id is string => !!id)
  const plans =
    data.strips.length >= 2
      ? [
          { dep: flowA, arr: flowA },
          { dep: flowB, arr: flowB },
        ]
      : [{ dep: flowA, arr: flowA }]
  for (const { dep, arr } of plans) {
    for (const [grade, span] of Object.entries(classes)) {
      const allowed = (e: Edge) =>
        e.maxSpan >= span &&
        taxi.has(e.kind) &&
        (e.kind !== 'RWY_CROSSING' || [...dep, ...arr].includes(e.runway ?? ''))
      const starts = edges
        .filter(e => e.kind === 'RWY_EXIT' && arr.includes(e.runway ?? '') && e.maxSpan >= span)
        .map(e => e.target)
      const ends = edges
        .filter(e => e.kind === 'RWY_ENTRY' && dep.includes(e.runway ?? '') && e.maxSpan >= span)
        .map(e => e.source)
      const accessible = reach(starts, outbound, false, allowed)
      const toDeparture = reach(ends, inbound, true, allowed)
      const compatible = located.filter(n => classes[n.maxCode ?? ''] >= span)
      const toStand = reach(compatible.map(n => n.id), inbound, true, allowed)
      for (const id of starts) check(toStand.has(id), 'exit has no code ' + grade + ' route to any stand ' + id)
      for (const n of compatible) {
        check(accessible.has(n.id), 'no code ' + grade + ' arrival route from ' + arr.join('/') + ' to ' + n.id)
        check(
          outbound.get(n.id)?.some(e =>
            (e.kind === 'PUSHBACK_ARC' || (n.kind === 'REMOTE_BAY' && n.powerOut === true && taxi.has(e.kind))) &&
            e.maxSpan >= span &&
            toDeparture.has(e.target),
          ),
          'no code ' + grade + ' departure route to ' + dep.join('/') + ' from ' + n.id,
        )
      }
    }
  }
  const activeDirections = flowA
  const activeNodes=edges.filter(e=>e.kind==='RUNWAY'&&e.runway&&activeDirections.includes(e.runway)).flatMap(e=>[e.source,e.target])
  check(activeNodes.length>0,'missing active runway centreline')
  const toRunway=reach(activeNodes,inbound,true)
  const fromRunway=reach(activeNodes,outbound)
  for(const n of nodes){
    const incoming=inbound.get(n.id)??[],outgoing=outbound.get(n.id)??[]
    check(toRunway.has(n.id)&&fromRunway.has(n.id),'node disconnected from active runway network '+n.id)
    if(n.kind==='TAXI_JUNCTION'||n.kind==='TAXILANE'){
      // A tangent break is a zero-radius corner, not an implicit fillet.
      // Stop-turn junctions are allowed only as zero-speed transitions.
      for(const a of incoming)for(const b of outgoing){
        if(!taxi.has(a.kind)||!taxi.has(b.kind)||a.source===b.target)continue
        const from=a.control??byID.get(a.source)!,to=b.control??byID.get(b.target)!
        const bend=headingDiff(direction(from,n),direction(n,to))
        check(bend<.01||n.stopTurn===true,'unfilleted rolling junction '+n.id+' ('+a.id+' to '+b.id+')')
      }
    }
    if(n.kind==='STAND'){
      const pushes=outgoing.filter(e=>e.kind==='PUSHBACK_ARC')
      check(n.terminal?.trim()&&finite(n.heading)&&n.maxCode&&Object.hasOwn(classes,n.maxCode),'invalid stand metadata '+n.id)
      const wide=classes[n.maxCode!]>=65
      // Match the real graph length, not a nominal speed field. Heavy-capable
      // stands provide distinct routes for a 25 s tug and a 40 s tug.
      const usable=(p:Edge,seconds:number,span:number)=>{
        const knots=p.length/seconds*3600/1852
        return p.maxSpan>=span&&knots>=2.5&&knots<=3.5
      }
      check(pushes.length===(wide?2:1)&&pushes.some(e=>usable(e,25,Math.min(52,classes[n.maxCode!])))&&
        (!wide||pushes.some(e=>usable(e,40,classes[n.maxCode!]))),'stand lacks a dedicated pushback arc for the permitted size/timing '+n.id)
      for(const p of pushes){
        check(byID.get(p.target)?.kind==='TAXILANE'&&(outbound.get(p.target)??[]).some(e=>e.kind==='TAXILANE'&&e.target!==n.id),'pushback does not lead to a taxilane '+n.id)
        if(p.control)check(headingDiff(direction(p.control,n),n.heading!)<.01,'pushback is not nose-in aligned '+n.id)
        check(p.maxSpan<=classes[n.maxCode!]+.2,'pushback span exceeds stand capacity '+n.id)
        check(routeToHold.has(p.target),'no taxi route from stand to departure hold '+n.id)
      }
      check(standsFromRunways.has(n.id),'no inbound taxi route to stand '+n.id)
    }
    if(n.kind==='REMOTE_BAY'){
      check(incoming.some(e=>taxi.has(e.kind))&&outgoing.some(e=>taxi.has(e.kind)),'remote bay lacks an inbound or outbound taxi link '+n.id)
      check(standsFromRunways.has(n.id)&&routeToStand.has(n.id),'remote bay not linked from exits to stands '+n.id)
    }
    if(n.kind==='HOLD_SHORT'){
      const taxis=incoming.filter(e=>e.kind==='TAXIWAY')
      check(taxis.length>0,'hold missing incoming taxiway '+n.id)
      check(outgoing.filter(e=>e.kind==='TAXIWAY').every(e=>taxis.length===1&&e.target===taxis[0].source),'through taxi route at runway hold '+n.id)
      for(const e of taxis)check(headingDiff(direction(e.control??byID.get(e.source)!,n),n.heading!)<.01,'hold not aligned to taxiway '+n.id)
      check(outgoing.some(e=>e.kind==='RWY_ENTRY'||e.kind==='RWY_CROSSING'),'hold missing runway entry or crossing '+n.id)
      const r=byRunway.get(n.runway??'')
      check(r,'hold missing assigned runway '+n.id)
      if(r){
        const {along,lateral}=axis(r,n)
        const setback=holdSetback(r)
        check(Math.abs(lateral)>=setback-.05&&along>=-.05&&along<=r.length+.05,'hold inside or beyond assigned runway protection '+n.id)
      }
      if(outgoing.some(e=>e.kind==='RWY_ENTRY'))check(holdsFromStands.has(n.id),'runway hold is unreachable from all stands '+n.id)
    }
    if(n.kind==='HOLD_AFTER_VACATE'){
      check(incoming.length===1&&incoming[0].kind==='RWY_EXIT'&&incoming[0].runway===n.runway,'vacate node must be reached via runway exit only '+n.id)
      check(routeToStand.has(n.id),'vacated flight has no taxi route to a stand '+n.id)
    }
    for(const declared of [n.radius,n.turnRadius])if(declared!==undefined) {
      const maxSpan=Math.max(0,...incoming.flatMap(a=>outgoing.map(b=>Math.min(a.maxSpan,b.maxSpan))))
      check(declared>=minimumRadius(maxSpan,false),'junction fillet radius too small '+n.id)
    }
  }
  for(const e of edges)check(fromRunway.has(e.source)&&toRunway.has(e.target),'edge disconnected from active runway '+e.id)
  for(const strip of data.strips){
    check(strip.length===2,'each strip needs two reciprocal ends')
    for(const r of strip) {
      const other=strip.find(t=>t.id===r.reciprocal)
      check(other&&other.reciprocal===r.id&&near(dist(other.end,r.start),0)&&near(dist(other.start,r.end),0),'invalid reciprocal '+r.id)
      check(r.length>0&&r.width>0&&near(dist(r.start,r.end),r.length),'invalid physical dimensions '+r.id)
      check(near(dist(r.start,r.threshold),r.displaced)&&near(dist(r.threshold,r.end)+r.displaced,r.length),'invalid displaced threshold '+r.id)
      check(r.lda>0&&r.lda<=r.length-r.displaced+.1&&r.tora>0&&r.tora<=r.length,'declared distance outside physical bounds '+r.id)
      check([r.trueDeg,r.length,r.width,r.displaced,r.lda,r.tora].every(finite)&&r.trueDeg>=0&&r.trueDeg<=360,'invalid runway fields '+r.id)
      check(xy(r.gate)&&finite(r.ils?.glide)&&r.ils.glide>0&&r.ils.glide<6,'invalid ILS geometry '+r.id)
      const rails=edges.filter(e=>e.kind==='RUNWAY'&&e.runway===r.id)
      const endpoints=new Set(rails.flatMap(e=>[e.source,e.target]))
      check(rails.length>0&&near(rails.reduce((s,e)=>s+e.length,0),r.length,.15),'incomplete runway rail '+r.id)
      const starts=Array.from(endpoints).filter(id=>{const n=byID.get(id);return n&&dist(n,r.start)<.075})
      const ends=Array.from(endpoints).filter(id=>{const n=byID.get(id);return n&&dist(n,r.end)<.075})
      const travelled=reach(starts,outbound,false,e=>e.kind==='RUNWAY'&&e.runway===r.id)
      check(starts.length===1&&ends.length===1&&travelled.has(ends[0]),'runway rail missing a connected start-to-end path '+r.id)
      for(const id of endpoints){
        const node=byID.get(id)
        check(node&&Math.abs(axis(r,node).lateral)<.075,'runway rail outside centreline '+r.id+': '+id)
      }
      for(const h of r.holds){
        const n=byID.get(r.id+':'+h.id), at=axis(r,h.point)
        check(n&&n.kind==='HOLD_SHORT'&&dist(n,h.point)<.05&&n.runway===r.id,'runway hold not snapped to graph '+r.id+':'+h.id)
        check(near(at.along,h.offset)&&h.offset>=0&&h.offset<r.tora,'invalid hold offset '+r.id+':'+h.id)
        if(n)check((outbound.get(n.id)??[]).some(e=>e.kind==='RWY_ENTRY'&&endpoints.has(e.target)),'entry not connected to runway rail '+n.id)
      }
      for(const e of r.exits){
        check(e.offset>=0&&e.offset<=r.length-r.displaced,'exit offset outside strip '+r.id+'/'+e.id)
        check(edges.some(x=>x.kind==='RWY_EXIT'&&x.runway===r.id&&endpoints.has(x.source)&&x.target===r.id+':'+e.id+':clear'),'exit not connected to runway rail '+r.id+'/'+e.id)
      }
    }
  }
  if (opts?.facilities?.length) {
    for (const f of opts.facilities) {
      const halfW = f.width / 2
      const halfD = f.depth / 2
      for (const [r] of data.strips) {
        if (!r) continue
        const dx = (r.end.x - r.start.x) / r.length
        const dy = (r.end.y - r.start.y) / r.length
        const projAlong = Math.abs(dx) * halfW + Math.abs(dy) * halfD
        const projLat = Math.abs(dy) * halfW + Math.abs(dx) * halfD
        const c = axis(r, f)
        // Check closest corner distance against 150 m lateral RSA / ILS protection within +/-300 m longitudinal strip.
        const alongClear = c.along + projAlong >= -300 && c.along - projAlong <= r.length + 300
        const minLat = Math.max(0, Math.abs(c.lateral) - projLat)
        check(!alongClear || minLat >= 150, `facility ${f.id} infringes ${r.id} RSA/ILS (${minLat.toFixed(1)} m < 150 m)`)
      }
    }
  }
  return errors
}
