import type {GraphEdge,GraphNode,Point,SurfaceGraph} from '../types'

// A route is only edge IDs and arc-length progress. Store caches outside SimState
// so snapshots are small and do not acquire DOM references or mutable geometry.
const geometry = new WeakMap<SurfaceGraph,SurfaceIndex>()
export function graphIndex(graph:SurfaceGraph){
 let c=geometry.get(graph)
 if(!c){c=new SurfaceIndex(graph);geometry.set(graph,c)}
 return c
}
export const spanLimit=(n:GraphNode)=>(({C:36,D:52,E:65,F:80} as Record<string,number>)[n.maxCode||'']||0)
export const taxiable=(edge:GraphEdge)=>edge.kind==='TAXILANE'||edge.kind==='TAXIWAY'
export function sampleEdge(graph:SurfaceGraph,edge:GraphEdge,s:number){
 return graphIndex(graph).sample(edge,s)
}

export class SurfaceIndex {
 readonly nodes=new Map<string,GraphNode>()
 readonly edges=new Map<string,GraphEdge>()
 readonly outgoing=new Map<string,GraphEdge[]>()
 readonly incoming=new Map<string,GraphEdge[]>()
 readonly stands:GraphNode[]=[]
 readonly servedStands:GraphNode[]=[]
 readonly opposite=new Map<string,Set<string>>()
 readonly releaseClearance=new Map<string,Map<string,number>>()
 readonly strips=new Map<string,{edge:GraphEdge,start:number,end:number}[]>()
 private readonly bezier=new Map<string,Float64Array>()
 private readonly routes=new Map<string,string[]|null>()
 constructor(readonly graph:SurfaceGraph){
  for(const n of graph.nodes){
   this.nodes.set(n.id,n);this.outgoing.set(n.id,[]);this.incoming.set(n.id,[])
   if(n.kind==='STAND')this.stands.push(n)
   if(n.kind==='STAND'||n.remoteOps)this.servedStands.push(n)
  }
  for(const edge of graph.edges){
   this.edges.set(edge.id,edge)
   this.outgoing.get(edge.source)!.push(edge);this.incoming.get(edge.target)!.push(edge)
   if(edge.control){
    const samples=new Float64Array(65)
    let p=this.nodes.get(edge.source)!
    for(let i=1;i<65;i++){
     const pt=this.param(edge,i/64)
     samples[i]=samples[i-1]+Math.hypot(p.x-pt.x,p.y-pt.y);p={...pt,id:'',kind:''}
    }
    this.bezier.set(edge.id,samples)
   }
   if(edge.kind==='RUNWAY'&&edge.runway){
    const tracks=this.strips.get(edge.runway)??[]
    tracks.push({edge,start:0,end:0});this.strips.set(edge.runway,tracks)
   }
  }
  // A nose-in turn can sweep back across more than one short straight
  // segment. Reserve its opposing swept path, not just the exact reverse
  // edge, or both pilots could stop face-to-face with no legal escape.
  const taxi=graph.edges.filter(taxiable)
  const ids=new Map(taxi.map(e=>[e.source+'>'+e.target,e.id]))
  const add=(id:string,other:string)=>{
   const set=this.opposite.get(id)??new Set<string>()
   set.add(other);this.opposite.set(id,set)
  }
  const lanes=taxi.filter(e=>e.kind==='TAXILANE')
  const samples=lanes.map(e=>{
   const count=Math.ceil(e.length/18)
   return {edge:e,pts:Array.from({length:count+1},(_,i)=>this.sample(e,e.length*i/count))}
  })
  for(const e of taxi){
   const opposite=ids.get(e.target+'>'+e.source)
   if(opposite)add(e.id,opposite)
  }
  // Distinct straight feeders can run within one wingspan in the same
  // apron. Treat a parallel, overlapping run like a single-width lane:
  // different edge IDs do not confer permission to pass nose-to-nose.
  const straight=taxi.filter(e=>!e.control).map(edge=>({
   edge,p:this.sample(edge,0),q:this.sample(edge,edge.length)
  }))
  for(const {edge:e,p} of straight){
   const dx=Math.sin(p.heading),dy=Math.cos(p.heading)
   for(const {edge:b,p:u,q:v} of straight){
    if(Math.cos(p.heading-u.heading)>-.995)continue
    if(Math.abs((u.x-p.x)*dy-(u.y-p.y)*dx)>=85)continue
    if((u.x-p.x)*dx+(u.y-p.y)*dy<.01||(v.x-p.x)*dx+(v.y-p.y)*dy>e.length+.01)continue
    add(e.id,b.id);add(b.id,e.id)
   }
  }
  // A small jet can pass a tug release point that a widebody cannot.
  // Compare the actual pair of airframes when granting either permission.
  for(const push of graph.edges)if(push.kind==='PUSHBACK_ARC'){
   const node=this.nodes.get(push.target)!,limits=new Map<string,number>()
   for(const {edge,p,q} of straight){
    const dx=q.x-p.x,dy=q.y-p.y
    const f=Math.max(0,Math.min(1,((node.x-p.x)*dx+(node.y-p.y)*dy)/(dx*dx+dy*dy)))
    const d=Math.hypot(node.x-p.x-dx*f,node.y-p.y-dy*f)
    if(d<85)limits.set(edge.id,d)
   }
   this.releaseClearance.set(node.id,limits)
  }
  for(const {edge:e,pts} of samples){
   if(!e.control)continue
   for(const {edge:b,pts:other} of samples){
    if(e===b)continue
    if(pts.some(p=>other.some(q=>
     (p.x-q.x)**2+(p.y-q.y)**2<85*85&&Math.cos(p.heading-q.heading)<-.25))){
     add(e.id,b.id);add(b.id,e.id)
    }
   }
  }
  for(const tracks of this.strips.values()){
   const sources=new Set(tracks.map(({edge})=>edge.target))
   const first=tracks.find(({edge})=>!sources.has(edge.source))!
   if(!first)throw Error('Runway must be a directed chain')
   const start=this.nodes.get(first.edge.source)!
   const dist=(n:string)=>Math.hypot(this.nodes.get(n)!.x-start.x,this.nodes.get(n)!.y-start.y)
   for(const seg of tracks){seg.start=dist(seg.edge.source);seg.end=dist(seg.edge.target)}
   tracks.sort((a,b)=>a.start-b.start)
  }
 }
 private param(e:GraphEdge,t:number){
  const a=this.nodes.get(e.source)!,b=this.nodes.get(e.target)!,c=e.control
  if(!c)return {x:t===1?b.x:a.x+(b.x-a.x)*t,y:t===1?b.y:a.y+(b.y-a.y)*t,heading:Math.atan2(b.x-a.x,b.y-a.y)}
  const k=1-t
  return {x:k*k*a.x+2*k*t*c.x+t*t*b.x,y:k*k*a.y+2*k*t*c.y+t*t*b.y,
   heading:Math.atan2(k*(c.x-a.x)+t*(b.x-c.x),k*(c.y-a.y)+t*(b.y-c.y))}
 }
 sample(e:GraphEdge,s:number){
  const k=Math.min(1,Math.max(0,s/e.length))
  const lut=this.bezier.get(e.id)
  if(!lut||k===0||k===1)return this.param(e,k)
  const q=k*lut[64]
  let lo=0,hi=64
  while(hi-lo>1){const mid=(lo+hi)>>1;if(lut[mid]<q)lo=mid;else hi=mid}
  return this.param(e,(lo+(q-lut[lo])/(lut[hi]-lut[lo]))/64)
 }
 // Constrained A* labels include VIA progress. Euclidean remaining length is
 // admissible even on curved edges and when waypoints add a detour: a shorter invalid alternative cannot
 // erase a valid path that has already passed the requested taxiway sequence.
 route(start:string,end:string,span:number,via:string[]=[],allowCross=true,blocked?:Set<string>):string[]|null{
  if(!this.nodes.has(start)||!this.nodes.has(end)||via.length>12)return null
  const key=JSON.stringify([start,end,span,via,allowCross,blocked?.size?[...blocked].sort():null])
  if(this.routes.has(key))return this.routes.get(key)!
  const dist=new Map<string,number>(),prev=new Map<string,{from:string;edge:string}>()
  const open=new Map<string,{node:string;via:number}>()
  const root=start+'@0';dist.set(root,0);open.set(root,{node:start,via:0})
  let result:string[]|null=null
  while(open.size){
   let k='',best=Infinity
   for(const [n,item] of open){
    const p=this.nodes.get(item.node)!,q=this.nodes.get(end)!
    const estimate=dist.get(n)!+Math.hypot(q.x-p.x,q.y-p.y)
    if(estimate<best){k=n;best=estimate}
   }
   best=dist.get(k)!
   const item=open.get(k)!;open.delete(k)
   if(item.node===end&&item.via===via.length){
    result=[]
    while(k!==root){const p=prev.get(k)!;result.unshift(p.edge);k=p.from}
    break
   }
   if(item.node!==start&&this.nodes.get(item.node)?.kind==='STAND')continue
   for(const e of this.outgoing.get(item.node)??[]){
    if(blocked?.has(e.id)||e.maxSpan+.0001<span||(!taxiable(e)&&!(allowCross&&e.kind==='RWY_CROSSING')))continue
    if(e.target!==end&&['STAND','REMOTE_BAY'].includes(this.nodes.get(e.target)!.kind))continue
    const next=item.via+(via[item.via]===e.name.toUpperCase()?1:0)
    const id=e.target+'@'+next,cost=best+e.length
    if(cost>=(dist.get(id)??Infinity))continue
    open.set(id,{node:e.target,via:next});dist.set(id,cost);prev.set(id,{from:k,edge:e.id})
   }
  }
  if(result){
   // Do not honour a VIA instruction by taking a loop through a junction twice.
   const visited=new Set<string>([start])
   for(const id of result){const n=this.edges.get(id)!.target;if(visited.has(n)){result=null;break}visited.add(n)}
  }
  if(this.routes.size>2048)this.routes.clear()
  this.routes.set(key,result)
  return result
 }
 points(path:string[],s=0,trimEnd=0):Point[]{
  const out:Point[]=[]
  for(const id of path){
   const edge=this.edges.get(id)!
   if(!out.length)out.push(this.sample(edge,s))
   const count=edge.control?14:1
   const end=id===path.at(-1)?Math.max(s,edge.length-trimEnd):edge.length
   for(let i=1;i<=count;i++)out.push(this.sample(edge,s+(end-s)*i/count))
   s=0
  }
  return out
 }
}
