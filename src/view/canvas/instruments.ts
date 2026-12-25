import type {Aircraft,Point,Simulation} from '../../model/types'
export type PickBox = {id:string;x:number;y:number;w:number;h:number;label?:boolean}
export function nearest(hits:PickBox[],p:Point){
 let best:PickBox|undefined,dist=Infinity
 for(const h of hits){
  if(p.x<h.x||p.y<h.y||p.x>h.x+h.w||p.y>h.y+h.h)continue
  const d=(h.x+h.w/2-p.x)**2+(h.y+h.h/2-p.y)**2
  if(d<dist){best=h;dist=d}
 }
 return best
}
// Invert x of cubic-bezier(.22,1,.36,1) before evaluating y.
export function ease(x:number){
 if(x<=0||x>=1)return Math.min(1,Math.max(0,x))
 let l=0,h=1
 for(let i=0;i<14;i++){
  const t=(l+h)*.5,u=1-t
  if(3*t*u*(.22*u+.36*t)+t*t*t<x)l=t;else h=t
 }
 return 1-(1-(l+h)/2)**3
}
export function crossing(a:Point,b:Point,c:Point,d:Point){
 const x=b.x-a.x,y=b.y-a.y,u=d.x-c.x,v=d.y-c.y,p=c.x-a.x,q=c.y-a.y
 const det=x*v-y*u
 if(Math.abs(det)<1e-8)return
 const s=(p*v-q*u)/det,t=(p*y-q*x)/det
 if(s<0||s>1||t<0||t>1)return
 return {x:a.x+s*x,y:a.y+s*y}
}
export function pathLength(points:Point[]){
 let length=0
 for(let i=1;i<points.length;i++)length+=Math.hypot(points[i].x-points[i-1].x,points[i].y-points[i-1].y)
 return length
}
export function decision(a:Aircraft){
 return !a.pending&&(a.rampStage==='READY_FOR_PUSHBACK'||a.state==='READY_TO_TAXI'||a.state==='HOLD_SHORT'||a.state==='HOLD_POSITION'||a.state==='HOLD_AFTER_VACATE'||(a.state==='APPROACH'&&!a.runway)||a.state==='FINAL'&&!a.cleared)
}
export function hazards(sim:Simulation,selected:string,proposal?:Point[]){
 const points:Point[]=[],paths:Point[][]=[]
 const mark=(p:Point)=>{if(!points.some(q=>Math.hypot(p.x-q.x,p.y-q.y)<20))points.push(p)}
 for(const a of sim.state.aircraft){
  if(a.z>0){
   if(a.state!=='APPROACH'&&a.state!=='FINAL')continue
   const end={x:a.x+a.gs*45*Math.sin(a.track),y:a.y+a.gs*45*Math.cos(a.track)}
   for(const r of sim.state.runways)if(r.status==='OCCUPIED'||r.status==='LUAW'){
    const p=crossing(a,end,r.start,r.end)
    if(p)mark(p)
    else {
     const dx=r.threshold.x-a.x,dy=r.threshold.y-a.y
     const along=dx*Math.sin(a.track)+dy*Math.cos(a.track)
     if(along>0&&along<=a.gs*45&&Math.abs(dx*Math.cos(a.track)-dy*Math.sin(a.track))<r.width/2)mark(r.threshold)
    }
   }
  }else if(a.id===selected&&proposal?.length)paths.push(proposal)
  else if(a.authority==='TAXI_ROUTE'||a.pending==='taxi')paths.push(sim.flightPath(a.id))
 }
 for(let i=0;i<paths.length;i++)for(let j=0;j<i;j++){
  const a=paths[i],b=paths[j]
  outer:for(let u=1;u<a.length;u++)for(let v=1;v<b.length;v++){
   const p=crossing(a[u-1],a[u],b[v-1],b[v])
   if(p){mark(p);break outer}
  }
 }
 return points
}
