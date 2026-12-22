import type {GraphEdge,GraphNode,SurfaceGraph} from '../types'

const cache=new WeakMap<SurfaceGraph,SurfaceGraph>()
/** A one-way fictional practice spur, not part of the validated stock airport.
 * Its south hold is pre-staged only at shift start; all physical movement
 * still uses the same crossing and taxi authority machinery. */
export function crossingDrillGraph(graph:SurfaceGraph,on:boolean):SurfaceGraph{
 if(!on)return graph
 const prev=cache.get(graph);if(prev)return prev
 const pivot=graph.nodes.find(n=>n.id==='27L:S3:in'),north=graph.nodes.find(n=>n.id==='27L:S3')
 if(!pivot||!north)return graph
 const h=269.6*Math.PI/180
 const xy=(u:number,v:number)=>({x:pivot.x+Math.sin(h)*u+Math.cos(h)*v,y:pivot.y+Math.cos(h)*u-Math.sin(h)*v})
 const source:GraphNode={id:'27L:DRILL:CROSS',kind:'HOLD_SHORT',...xy(111,-134),runway:'27L',hold:'DRILL',label:'DRILL',stopTurn:true,heading:h+Math.PI/2}
 const target:GraphNode={id:'27L:DRILL:CLEAR',kind:'CROSSING_CLEAR',...xy(111,148),runway:'27L',stopTurn:true}
 function segment(id:string,a:GraphNode,b:GraphNode,kind:string,speedKt:number,runway?:string):GraphEdge{
  return {id,source:a.id,target:b.id,kind,name:'DRILL',length:Math.hypot(b.x-a.x,b.y-a.y),maxSpan:38,speedKt,oneWay:true,runway}
 }
 const result={nodes:[...graph.nodes,source,target],edges:[...graph.edges,
  segment('27L:DRILL:cross',source,target,'RWY_CROSSING',12,'27L'),
  segment('27L:DRILL:link',target,north,'TAXIWAY',8)]}
 cache.set(graph,result);return result
}
