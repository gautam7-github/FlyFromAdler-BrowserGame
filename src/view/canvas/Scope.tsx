import {getAirport} from '../../model/airports'
import type {ArrivalFixSpec} from '../../model/airports/adler/compat/procedures'
import {paintAirside,paintAirsideBase} from './airside'
import {paintAircraftModel} from './aircraft-models'
import {getSolarState} from './day-night'
import {paintLandsideBase,paintLandsideTraffic} from './landside'
import {paintHolds,paintGuidance,paintSelectedRouteLabels} from './taxiways'
import {drawAircraftCategoryIcon,drawAlertTriangle,drawClosureSymbol,drawRunwayModeSymbol} from './map-symbols'
import {createPeoplePool,rebuildPeoplePool} from '../../model/surface/people-flow'
import {paintPeopleLayer} from './people'
import {paintStandState} from './stands'
import {onSvgAtlasReady} from './svg-atlas'
import {recordRender} from '../../controller/telemetry/frameBudget'
import {nearest,ease,decision,hazards} from './instruments'
import type {Action} from '../../model/types'
import type {FlightTrace} from '../../model/engines/flight-trace-engine'
import {formatTcasBadge} from '../../model/brain/tcas'
import {getArrivalQueueEntry} from '../../model/ops/arrival-queue'
import {useEffect,useRef} from 'react'
import type { Simulation,Aircraft,Point,RoutePreview } from '../../model/types'
import { nm,deg,time,type Preferences } from '../../controller/core'
import {surface,paintAlsStrobes,paintBase,paintBaseLabels,radarPlotterPalette,world,project,jet,line,ring,dot,text,TAU,NM,type Camera,type Rect,type View,type Context} from './map'
import {computeRadarProximity} from '../../controller/radarProximity'

type SafeInsets={top?:number;right?:number;bottom?:number;left?:number}
type Props={sim:Simulation;course?:Point[];proposal?:Point[];route?:RoutePreview|null;traces?:readonly FlightTrace[];onTaxi?:(arg?:string)=>void;onDestination?:(destination:string,kind:'runway'|'taxi')=>void;intent?:string;previewAction?:Action;onAssign?:(runway:string)=>void;onFlightContextMenu?:(id:string,x:number,y:number)=>void;onFieldContextMenu?:(x:number,y:number)=>void;prefs:Preferences;selected:string;hoveredId?:string;onHoverFlight?:(id:string)=>void;view:View;onSelect:(v:string)=>void;mini?:boolean;preview?:boolean;safeInsets?:SafeInsets;camera?:{preset:number;change:number;focus?:string;zoom?:number;center?:Point;scale?:number};onRadar?:(id?:string)=>void}
type Hit=Rect&{id:string}
const clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n))
const contains=(r:Rect,p:Point)=>p.x>=r.x&&p.x<=r.x+r.w&&p.y>=r.y&&p.y<=r.y+r.h
const overlap=(a:Rect,b:Rect)=>a.x<b.x+b.w+5&&a.x+a.w+5>b.x&&a.y<b.y+b.h+4&&a.y+a.h+4>b.y
const anchors=[[1,-1],[-1,1],[1,1],[-1,-1],[0,-2],[0,2],[1,-2],[-1,2],[-1,-2],[1,2],[0,3],[0,-3]]
const styles=['#87ffcf1b','#30c79426','#009f6640','#37d36b42','#bbb43442']
const paperPrecipStyles=['rgba(71,85,105,0.08)','rgba(71,85,105,0.12)','rgba(14,116,144,0.14)','rgba(14,116,144,0.20)','rgba(82,82,91,0.24)']
function precip(g:Context,c:Camera,speed:number,dir:number,t:number,paper=false){
 const palette=paper?paperPrecipStyles:styles
 for(let i=0;i<6;i++){
  const angle=dir*Math.PI/180,tm=(t*speed*.55)%44000
  const p=project(c,{x:-14500+i*2350-Math.sin(angle)*tm,y:12650-i*3700-Math.cos(angle)*tm})
  g.save();g.translate(p.x,p.y);g.scale(c.scale,c.scale);g.rotate(i*.7)
  for(let j=0;j<5;j++){g.beginPath();g.fillStyle=palette[j];for(let k=0;k<=48;k++){
   const a=k*TAU/48,r=(4900-830*j)*(1+Math.sin(a*4+i)*.08+Math.cos(a*7+3*i)*.16)
   g.lineTo(Math.cos(a)*r,Math.sin(a)*r*.73)
  }g.fill()}g.restore()
 }
}
function tag(g:Context,x:number,y:number,t:string,color:string,size=11,fill='#142330f5'){
 const w=t.length*size*.61+12
 g.fillStyle=fill;g.strokeStyle=color+'af';g.lineWidth=1;g.beginPath();g.roundRect(x-w/2,y-10,w,20,3);g.fill();g.stroke()
 text(g,t,x,y+.5,color,size,'center',600)
 return {x:x-w/2,y:y-10,w,h:20}
}
// Unlike static map text, status chips are live controls' visual peers.
// Use screen pixels, keep leaders short, and never hide an occupied status behind a free one.
function runwayChip(g:Context,c:Camera,anchor:Point,side:number,numeral:string,mode:'ARR'|'DEP'|'MIX'|'CLOSED',color:string,fill:string,avoid:Rect[],insets?:SafeInsets){
 const size=11.5,iconW=14,w=iconW+numeral.length*size*.64+14
 const sL=Math.max(4,(insets?.left??0)+4),sR=Math.max(4,(insets?.right??0)+4),sT=Math.max(5,(insets?.top??0)+5),sB=Math.max(25,(insets?.bottom??0)+25)
 const maxX=Math.max(sL,c.w-sR-w),maxY=Math.max(sT,c.h-sB)
 let best:Rect|undefined,score=Infinity
 for(const dy of [side*32,side*56,-side*32,-side*56,side*80,-side*80])
  for(const dx of [side*10,side*w*.6,-side*w*.6]){
   const box={x:clamp(anchor.x+dx-w/2,sL,maxX),y:clamp(anchor.y+dy-10,sT,maxY),w,h:20}
   let cost=Math.hypot(box.x+w/2-anchor.x,box.y+10-anchor.y)+(dy*side<0?13:0)
   if(contains(box,anchor))cost+=200
   for(const r of avoid)if(overlap(box,r))cost+=300
   if(cost<score){score=cost;best=box}
  }
 if(!best)return
 line(g,anchor.x,anchor.y,clamp(anchor.x,best.x+4,best.x+w-4),clamp(anchor.y,best.y,best.y+20),color+'c4',1.2)
 g.fillStyle=fill;g.strokeStyle=color+'cf';g.lineWidth=1.1;g.beginPath();g.roundRect(best.x,best.y,w,20,4);g.fill();g.stroke()
 drawRunwayModeSymbol(g,best.x+10,best.y+10,5.2,mode,color)
 text(g,numeral,best.x+iconW+6,best.y+10.5,color,size,'left',700)
 avoid.push(best)
}
function trackLine(g:Context,c:Camera,points:Point[],color:string,opacity:number,solid=false){
 if(points.length<2)return
 g.save();g.strokeStyle=color;g.globalAlpha=opacity;g.lineWidth=solid?1.6:2.25;g.setLineDash(solid?[]:[7,5]);g.beginPath()
 const start=project(c,points[0]);g.moveTo(start.x,start.y)
 for(let i=1;i<points.length;i++){const p=project(c,points[i]);g.lineTo(p.x,p.y)}
 g.stroke();g.restore()
}
function rampEquipment(_g:Context,_c:Camera,_a:Aircraft,_x:number,_y:number,_size:number,_now:number){
 // Pushback tug choreography is owned exclusively by stands.ts (paintTug)
 // and dorsal beacons are rendered by aircraft-models.ts.
}
export function Scope(props:Props){
 const el=useRef<HTMLCanvasElement>(null),latest=useRef(props)
 latest.current=props
 useEffect(()=>{
  const root=el.current!,g=root.getContext('2d')!,bg=document.createElement('canvas'),b=bg.getContext('2d')!
  const c:Camera={x:0,y:0,scale:.1,cx:0,cy:0,w:0,h:0}
  let taxiHit:Rect[]=[],taxiFlight=""
  let hit:Hit[]=[],hover='',lastReportedHover='',dirty=true,layout='',frame=0,preset=0,focus='',density=1
  const setHover=(next:string)=>{
   if(hover===next)return
   hover=next
   if(lastReportedHover!==next){
    lastReportedHover=next
    latest.current.onHoverFlight?.(next)
   }
  }
  const offSvgReady=onSvgAtlasReady(()=>{dirty=true})
  let ruler:{a:Point;b:Point}|undefined,drag:Point|undefined
  let min=.01,max=.5,panX=0,panY=0,lastMove=0
  let transition:{from:Camera;to:Camera;at:number}|undefined
  let destination='',runway=false,altRoute:Point[]=[],lastSelected=''
  let danger:Point[]=[],checked=-1,spacingAt=-1
  const spacing:{a:Aircraft;b:Aircraft}[]=[]
  function stopCamera(){transition=undefined;panX=panY=0}
  function glide(from:Camera,at:number){
   if(!latest.current.preview&&!latest.current.mini&&from.w===c.w&&from.h===c.h){
    transition={from,to:{...c},at};panX=panY=0
   }
  }
  function target(p:Point){
   destination='';altRoute=[]
   const {sim,selected,mini,preview}=latest.current
   if(!selected||mini||preview||c.scale<.06)return
   const a=sim.state.aircraft.find(a=>a.id===selected)
   if(!a||a.pending)return
   const actions=sim.actions(a.id),taxi=actions.includes('taxi')
   const q=world(c,p),idx=surface(sim.state)
   let best=13/c.scale
   if(taxi)for(const n of idx.graph.nodes){
    if(a.kind==='arrival'?n.kind!=='STAND'&&n.kind!=='REMOTE_BAY':n.kind!=='HOLD_SHORT')continue
    const d=Math.hypot(n.x-q.x,n.y-q.y)
    if(d>=best)continue
    const route=sim.previewRoute(a.id,n.id)
    if(route){destination=n.id;altRoute=route.points;best=d;runway=false}
   }
   if(destination)return
   for(const r of sim.state.runways){
    if(r.active==='CLOSED')continue
    const dx=q.x-r.start.x,dy=q.y-r.start.y
    const t=dx*Math.sin(r.heading)+dy*Math.cos(r.heading)
    if(t<0||t>r.length||Math.abs(dx*Math.cos(r.heading)-dy*Math.sin(r.heading))>Math.max(r.width/2,6/c.scale))continue
    const id=t<r.length/2?r.id:r.reciprocal
    runway=!(taxi&&a.kind==='departure')
    if(runway&&!actions.includes('assign'))continue
    const result=runway?sim.previewAssignment(a.id,id):sim.previewRoute(a.id,id)
    if(result?.points.length){destination=id;altRoute=result.points;return}
   }
  }
  const gestures=new Map<number,Point>()
  let pinchLength=0
  let tap:{point:Point;id:number;selected:string}|undefined
  let manual=false,resize=true,lastCamera:number|undefined
  const position=(e:MouseEvent)=>{const rect=root.getBoundingClientRect();return {x:e.clientX-rect.left,y:e.clientY-rect.top}}
  const zoom=(p:Point,factor:number)=>{
   manual=true;stopCamera();const cameraPoint=world(c,p);c.scale=clamp(c.scale*factor,min,max);const q=world(c,p)
   c.x=clamp(c.x+cameraPoint.x-q.x,-NM*15,NM*15);c.y=clamp(c.y+cameraPoint.y-q.y,-NM*15,NM*15);dirty=true
  }
  function wheel(e:WheelEvent){if(latest.current.mini)return;e.preventDefault();zoom(position(e),Math.exp(-e.deltaY*.0016))}
  function down(e:PointerEvent){
   if(latest.current.mini){latest.current.onRadar?.(nearest(hit,position(e))?.id);return}
   stopCamera()
   const p=position(e);gestures.set(e.pointerId,p);root.setPointerCapture(e.pointerId)
   if(gestures.size>1){tap=undefined;drag=undefined;ruler=undefined;leave();return}
   if(e.shiftKey){ruler={a:p,b:p};return}
   // A finger landing on an actionable runway may be starting a pinch.
   // Dispatch only a committed tap, never pointercancel, drag, or second touch.
   if(e.pointerType==='touch'){tap={point:p,id:e.pointerId,selected:latest.current.selected};return}
   activate(e,p)
  }
  function activate(e:PointerEvent,p:Point){
   // Selecting a plane takes precedence over an overlapping clearance target.
   const pick=nearest(hit,p)
   if(e.button===0&&pick&&!latest.current.preview){latest.current.onSelect(pick.id);return}
   if(e.button===0&&taxiFlight===latest.current.selected&&latest.current.route&&taxiHit.some(r=>contains(r,p))){
    latest.current.onTaxi?.();return
   }
   if(e.button===0&&!latest.current.preview){
    target(p)
    if(destination){
     const v=latest.current
     if(v.onDestination)v.onDestination(destination,runway?'runway':'taxi')
     else if(runway)v.onAssign?.(destination)
     else v.onTaxi?.(destination)
     destination='';altRoute=[];return
    }
   }
   if(e.button===0&&!latest.current.preview&&e.pointerType!=='touch')latest.current.onSelect('')
   if(e.pointerType!=='touch'){drag=p;lastMove=performance.now()}
  }
  function move(e:PointerEvent){
   const p=position(e)
   if(gestures.has(e.pointerId))gestures.set(e.pointerId,p)
   if(gestures.size===2){const [u,v]=[...gestures.values()],len=Math.hypot(u.x-v.x,u.y-v.y);if(pinchLength>0)zoom({x:(u.x+v.x)/2,y:(u.y+v.y)/2},len/pinchLength);pinchLength=len;return}
   if(tap&&tap.id===e.pointerId){
    if(Math.hypot(tap.point.x-p.x,tap.point.y-p.y)<=8)return
    drag=tap.point;tap=undefined;lastMove=performance.now()
   }
   if(drag){manual=true;const t=performance.now(),dt=Math.max(8,t-lastMove);lastMove=t
    panX=(drag.x-p.x)/dt;panY=(p.y-drag.y)/dt;c.x=clamp(c.x+(drag.x-p.x)/c.scale,-NM*15,NM*15);c.y=clamp(c.y+(p.y-drag.y)/c.scale,-NM*15,NM*15);drag=p;dirty=true}
   if(ruler)ruler.b=p
   if(e.pointerType!=='touch')setHover(nearest(hit,p)?.id??'')
   if(!hover&&!drag&&!ruler)target(p);else {destination='';altRoute=[]}
   root.style.cursor=drag?'grabbing':ruler?'crosshair':(destination||hover&&!latest.current.preview||latest.current.mini||taxiHit.some(r=>contains(r,p)))?'pointer':'grab'
  }
  function up(e:PointerEvent){
   if(tap&&tap.id===e.pointerId&&e.type==='pointerup'&&tap.selected===latest.current.selected){
    const p=position(e)
    if(Math.hypot(tap.point.x-p.x,tap.point.y-p.y)<=8)activate(e,tap.point)
   }
   if(e.pointerType==='touch')leave()
   tap=undefined
   if(performance.now()-lastMove>65)panX=panY=0
   gestures.delete(e.pointerId);pinchLength=0;drag=undefined;ruler=undefined
  }
  function leave(){setHover('');destination='';altRoute=[]}
  root.addEventListener('pointerleave',leave)
  function context(e:MouseEvent){
   e.preventDefault()
   if(latest.current.mini||latest.current.preview)return
   const pick=nearest(hit,position(e))
   if(pick&&latest.current.onFlightContextMenu){latest.current.onFlightContextMenu(pick.id,e.clientX,e.clientY);return}
   if(latest.current.onFieldContextMenu)latest.current.onFieldContextMenu(e.clientX,e.clientY)
  }
  function dblclick(e:MouseEvent){
   if(latest.current.mini||latest.current.preview)return
   const pick=nearest(hit,position(e))
   if(!pick)return
   const a=latest.current.sim.state.aircraft.find(v=>v.id===pick.id)
   if(!a)return
   latest.current.onSelect(a.id)
   const prior={...c}
   c.x=a.x;c.y=a.y
   c.scale=a.z>0?clamp(Math.max(c.scale,Math.min(c.w,c.h)/(NM*3.5)),min,max):clamp(Math.max(c.scale,.55),min,max)
   manual=true;glide(prior,performance.now());dirty=true
  }
  root.addEventListener('wheel',wheel,{passive:false});root.addEventListener('pointerdown',down);root.addEventListener('pointermove',move)
  root.addEventListener('pointerup',up);root.addEventListener('pointercancel',up);root.addEventListener('contextmenu',context);root.addEventListener('dblclick',dblclick)
  const observer=new ResizeObserver(()=>{resize=true;dirty=true});observer.observe(root)
  const peoplePool=createPeoplePool()
  const positions=new Map<string,Rect>(),goals=new Map<string,Rect>()
  let lastSolve=-Infinity
  let frameAt=0,paintedGraph:unknown
  let bgCam:Camera|null=null,bgLayout='',bgSig=''
  function draw(now:number){
   frame=requestAnimationFrame(draw)
   const {sim,prefs,view,selected,camera,preview=false,mini=false}=latest.current,s=sim.state
   if((preview||mini)&&now-frameAt<60&&!dirty)return
   const renderStart=performance.now()
   const dt=Math.min(40,now-frameAt);frameAt=now
   if(lastSelected!==selected||destination&&s.aircraft.some(a=>a.id===selected&&a.pending)){destination='';altRoute=[];lastSelected=selected;checked=-1}
   if(!drag&&Math.abs(panX)+Math.abs(panY)>.015){
    const damping=Math.exp(-dt/95)
    c.x=clamp(c.x+panX*dt/c.scale,-NM*15,NM*15);c.y=clamp(c.y+panY*dt/c.scale,-NM*15,NM*15)
    panX*=damping;panY*=damping;dirty=true
   }
   const idx=surface(s)
   if(paintedGraph!==idx.graph){
    paintedGraph=idx.graph;layout='';bgCam=null;destination='';altRoute=[];spacingAt=checked=-1
   }
   const key=[s.airport,s.config,view,mini,preview].join(':')
   const cameraChanged=camera?.change!==lastCamera
   if(key===layout&&cameraChanged&&camera?.zoom){
    const a=s.aircraft.find(v=>v.id===selected)
    // Button presses zoom towards the selected flight; wheel/pinch stay cursor anchored.
    if(a){c.x=a.x;c.y=a.y}
    zoom({x:c.cx,y:c.cy},camera.zoom);lastCamera=camera.change
   }
   if(key!==layout||resize||lastCamera!==camera?.change){
    const prior={...c},preserve=manual&&key===layout&&lastCamera===camera?.change
    layout=key;lastCamera=camera?.change;resize=false;dirty=true
    const rawDpr=window.devicePixelRatio||1
    c.w=root.clientWidth;c.h=root.clientHeight;c.cx=c.w/2;c.cy=c.h*(preview?.515:mini?.5:.512);c.x=0;c.y=0
    density=c.w*c.h>1_000_000?Math.min(2,rawDpr):Math.min(2.5,rawDpr)
    if(!c.w||!c.h){layout='';return}
    bg.width=root.width=Math.round(c.w*density);bg.height=root.height=Math.round(c.h*density)
    bgCam=null
    g.setTransform(density,0,0,density,0,0);b.setTransform(density,0,0,density,0,0)
    min=Math.min(c.w,c.h)/(NM*32);max=view==='airport'?8:Math.max(c.w,c.h)/(NM*.5)
    const r=s.runways.find(r=>r.active==='ARR'||r.active==='MIX')??s.runways[0]
    preset=camera?.preset??0
    if(mini||view!=='airport'||preset===1){
     const compactPlot=!mini&&view!=='airport'&&c.w<460
     if(mini){
      c.scale=Math.min(c.w/(NM*19),c.h/(NM*5))
      c.x=-Math.sin(r.heading)*NM*6.5;c.y=-Math.cos(r.heading)*NM*6.5
     }else if(compactPlot){
      // Runway-aligned corridor crop inside 280px desk pane (avoids wasted circular corners).
      c.scale=Math.min(c.w/(NM*16.5),c.h/(NM*11.5))
      c.x=-Math.sin(r.heading)*NM*3.8;c.y=-Math.cos(r.heading)*NM*3.8
     }else{
      c.scale=Math.min(c.w/(NM*24),c.h/(NM*15.5))
      c.x=-Math.sin(r.heading)*NM*2.4;c.y=-Math.cos(r.heading)*NM*2.4
     }
    }else if(camera?.center&&camera.scale&&!mini){
     c.x=camera.center.x;c.y=camera.center.y;c.scale=clamp(camera.scale,min,max)
    }else if(preset===3){c.scale=Math.min(c.w,c.h)/(NM*1.12);c.x=r.threshold.x;c.y=r.threshold.y}
    else if(preset===2){c.x=-Math.sin(r.heading)*NM*1.62;c.y=-Math.cos(r.heading)*NM*1.62;c.scale=Math.min(c.w/(NM*6.7),c.h/(NM*3))}
    else if((s.airport??'').toUpperCase()==='ADLER')c.scale=Math.min(c.w/(preview?6800:7400),c.h/(preview?3900:4200))
    else{
     let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity
     for(const rw of s.runways){
      minX=Math.min(minX,rw.start.x,rw.end.x);maxX=Math.max(maxX,rw.start.x,rw.end.x)
      minY=Math.min(minY,rw.start.y,rw.end.y);maxY=Math.max(maxY,rw.start.y,rw.end.y)
     }
     for(const n of idx.graph.nodes){
      if(n.kind==='STAND'||n.kind==='REMOTE_BAY'||n.kind==='HOLD_SHORT'){
       minX=Math.min(minX,n.x);maxX=Math.max(maxX,n.x)
       minY=Math.min(minY,n.y);maxY=Math.max(maxY,n.y)
      }
     }
     if(Number.isFinite(minX)&&Number.isFinite(minY)){
      const spanX=Math.max(1200,(maxX-minX)*1.24+360)
      const spanY=Math.max(700,(maxY-minY)*1.75+420)
      c.x=(minX+maxX)/2;c.y=(minY+maxY)/2
      c.scale=clamp(Math.min(c.w/spanX,c.h/spanY),min,max)
     }else{
      c.scale=Math.min(c.w/(preview?6800:7400),c.h/(preview?3900:4200))
     }
    }
    if(camera?.focus&&!mini){
     const a=s.aircraft.find(a=>a.id===camera.focus)
     if(a){
      c.x=a.x;c.y=a.y
      c.scale=a.z>0?clamp(Math.max(.14,Math.min(c.w,c.h)/(NM*3.5)),min,max):clamp(Math.max(.55,Math.min(c.w,c.h)/1200),min,max)
     }
    }
    if(preserve){
     stopCamera();c.x=prior.x;c.y=prior.y;c.scale=clamp(prior.scale,min,max)
    }else{
     manual=false;stopCamera();glide(prior,now)
    }
    positions.clear();goals.clear();focus=selected
   }
   if(focus!==selected&&!mini&&!preview){
    // Never hijack the user's camera when selecting another flight;
    // explicit camera jumps happen only via the crosshair Focus button (camera.focus).
    focus=selected
   }
   if(transition){
    const {from,to,at}=transition,t=ease((now-at)/250)
    c.x=from.x+(to.x-from.x)*t;c.y=from.y+(to.y-from.y)*t;c.scale=from.scale+(to.scale-from.scale)*t
    dirty=true;if(t===1)transition=undefined
   }
   const solar=getSolarState(s.zulu,prefs.theme)
   const showLandside=prefs.landside!==false
   const radar=mini||view!=='airport'||c.scale<0.032
   const rwyKey=s.runways.map(r=>r.active).join(',')
   const signature=[prefs.theme,solar.cacheBucket,showLandside,prefs.taxi,prefs.contrast,prefs.roofView??'exterior',prefs.approachLights,prefs.runwayLights,prefs.papiLights,prefs.taxiLights,s.weather.surface,s.weather.lvp,rwyKey].join(':')
   if(bg.dataset.theme!==signature){bg.dataset.theme=signature;dirty=true}
   const interacting=!!drag||gestures.size>=2||!!transition||Math.abs(panX)+Math.abs(panY)>0.015
   const bgRadar=!bgCam||mini||view!=='airport'||bgCam.scale<0.032
   const canBlit=dirty&&interacting&&!!bgCam&&bgLayout===layout&&bgSig===signature&&bgCam.w===c.w&&bgCam.h===c.h&&bgRadar===radar
   if(canBlit&&bgCam){
    g.fillStyle=radar?radarPlotterPalette(!!prefs.contrast).backdrop:solar.backdrop;g.fillRect(0,0,c.w,c.h)
    const sRatio=c.scale/bgCam.scale
    const dx=c.cx-c.x*c.scale-(bgCam.cx-bgCam.x*bgCam.scale)*sRatio
    const dy=c.cy+c.y*c.scale-(bgCam.cy+bgCam.y*bgCam.scale)*sRatio
    g.drawImage(bg,dx,dy,bgCam.w*sRatio,bgCam.h*sRatio)
   }else{
    if(dirty){
     paintBase(b,s,c,prefs,view,mini,preview,true)
     if(!radar){
      if(showLandside){
       b.save();b.translate(c.cx-c.x*c.scale,c.cy+c.y*c.scale);b.scale(c.scale,c.scale)
       paintLandsideBase(b,s,c,solar)
       b.restore()
      }
      paintAirsideBase(b,c,s,solar)
      // Re-stroke taxiway centerlines above service-road crossings so aircraft right-of-way stays continuous.
      b.save();b.translate(c.cx-c.x*c.scale,c.cy+c.y*c.scale);b.scale(c.scale,c.scale)
      paintGuidance(b,c,s,idx,prefs,solar)
      b.restore()
      paintBaseLabels(b,s,c,prefs,solar)
     }
     bgCam={...c};bgLayout=layout;bgSig=signature;dirty=false
    }
    g.drawImage(bg,0,0,c.w,c.h)
   }
   if(!radar)paintAlsStrobes(g,s,c,prefs,solar,s.time)
   if(!mini&&!radar&&solar.ambientTint){g.fillStyle=solar.ambientTint;g.fillRect(0,0,c.w,c.h)}
   if(!mini&&view==='weather'&&s.weather.lvp){
    g.fillStyle=prefs.contrast?'rgba(20,20,19,0.09)':'rgba(93,114,128,0.14)';g.fillRect(0,0,c.w,c.h)
    tag(g,Math.max(46,c.w-46),48,'LVP FOG',prefs.contrast?'#000000':'#334155',10,'#FAF9F6f2')
   }
   if(!mini&&(view==='weather'||view==='radar')&&['WET','CONTAMINATED'].includes(s.weather.surface))precip(g,c,s.weather.windSpeed,s.weather.windDir,s.time,radar)
   const avoid:Rect[]=[],targets:Hit[]=[]
   const active=radar?(prefs.contrast?'#0E4D40':'#16794B'):prefs.contrast?'#62dcff':'#34D399'
   const amber=radar?(prefs.contrast?'#6B3F00':'#B45309'):prefs.contrast?'#ffdd67':'#F5C451'
   const arrInk=radar?(prefs.contrast?'#003E8A':'#1D5B8A'):active
   const depInk=radar?(prefs.contrast?'#000000':'#141413'):amber
   const emgInk=radar?(prefs.contrast?'#8A1127':'#F04E45'):'#ff8c99'
   if(!radar){
    if(showLandside)paintLandsideTraffic(g,c,s,solar)
    paintAirside(g,c,s,solar.isNight,solar)
    paintStandState(g,c,s,idx,prefs,selected,solar)
    if(c.scale>=0.45){
     rebuildPeoplePool(peoplePool,s,idx.nodes)
     paintPeopleLayer(g,c,peoplePool,solar)
    }
   }
   const insets=latest.current.safeInsets
   if(!mini)for(const r of s.runways){
    const q=project(c,r.threshold),start=project(c,r.start),end=project(c,r.end)
    const closed=r.active==='CLOSED'
    if(!radar){
     if(closed){
      const mid=project(c,{x:(r.start.x+r.end.x)*0.5,y:(r.start.y+r.end.y)*0.5})
      if(mid.x>=0&&mid.x<c.w&&mid.y>=0&&mid.y<c.h)drawClosureSymbol(g,mid.x,mid.y,11,solar.isNight)
     }
     if(start.x>=0&&start.x<c.w&&start.y>=0&&start.y<c.h){
      const blocked=closed||r.wake>0||r.status!=='FREE'
      const chipCol=closed?'#fca5a5':blocked?amber:prefs.contrast?active:'#87f1c6'
      const chipBg=closed?'#3d1016f2':blocked?'#382a13f5':'#0e3c35f5'
      runwayChip(g,c,start,1,r.id,r.active,chipCol,chipBg,avoid,insets)
     }
     if(end.x>=0&&end.x<c.w&&end.y>=0&&end.y<c.h){
      const sL=Math.max(25,(insets?.left??0)+25),sR=Math.max(25,(insets?.right??0)+25)
      const sT=Math.max(15,(insets?.top??0)+15),sB=Math.max(15,(insets?.bottom??0)+15)
      const x=clamp(end.x,sL,Math.max(sL,c.w-sR)),y=clamp(end.y+32,sT,Math.max(sT,c.h-sB))
      const label=closed?`${r.reciprocal} CLSD`:r.reciprocal
      if(!avoid.some(q=>overlap(q,{x:x-24,y:y-10,w:48,h:20})))avoid.push(tag(g,x,y,label,closed?'#fca5a5':'#cbdae6',11))
     }
     if(!closed&&(solar.isNight||s.weather.lvp)&&(r.active==='ARR'||r.active==='MIX')){const d=850*(1-(now%500)/500);dot(g,q.x-d*Math.sin(r.heading)*c.scale,q.y+d*Math.cos(r.heading)*c.scale,2.2,'#f6f8ff')}
    }
    if(!closed&&r.wake>0){
     const emphasized=latest.current.previewAction==='takeoff'&&s.aircraft.some(a=>a.id===selected&&a.runway===r.id)
     if(emphasized)ring(g,q.x,q.y,28+3*Math.sin(now/140),amber,2)
     g.setLineDash([4,3]);ring(g,q.x,q.y,radar?18:24,radar?amber:'#dca740');g.setLineDash([]);g.beginPath();g.arc(q.x,q.y,radar?14:20,-Math.PI/2,TAU*r.wake/180-Math.PI/2);g.strokeStyle=radar?amber:'#ffc045';g.lineWidth=radar?2.4:3;g.stroke()}
   }
   if(!mini&&!preview){
    const selectedFlight=s.aircraft.find(a=>a.id===selected)
    const course=latest.current.course,proposal=altRoute.length?altRoute:latest.current.proposal
    const confirmed=selectedFlight?.pending?selectedFlight.radioStage==='CREW_PREP':!!(selectedFlight?.authority||selectedFlight?.fms||selectedFlight?.cleared)
    if(course?.length)trackLine(g,c,course,selectedFlight?.z?arrInk:confirmed?active:amber,confirmed?.78:.44,!!confirmed)
    if(proposal?.length){
     const airborne=!!selectedFlight?.z
     trackLine(g,c,proposal,airborne?arrInk:amber,airborne?.38:.58)
     const end=project(c,proposal[proposal.length-1])
     if(destination)avoid.push(tag(g,clamp(end.x,90,c.w-90),clamp(end.y+32,20,c.h-25),destination,airborne?arrInk:amber,11,radar?'#FAF9F6f2':'#142330f5'))
    }
    if(now-checked>=160||checked<0){
     checked=now;danger=hazards(sim,selected,proposal?.length?proposal:latest.current.route?.points)
    }
    for(const spot of danger){
     const p=project(c,spot),d=8+Math.sin(now/200)*1.5
     const col=radar?emgInk:prefs.contrast?'#FFAC92':'#FB7185'
     ring(g,p.x,p.y,d,col,1.5);line(g,p.x-4,p.y-4,p.x+4,p.y+4,col,2);line(g,p.x-4,p.y+4,p.x+4,p.y-4,col,2)
    }
    if(now-spacingAt>450||spacingAt<0){
     spacingAt=now;spacing.length=0
     const list=s.aircraft.filter(a=>a.z>0&&!a.fms&&!!a.runway&&(a.state==='FINAL'||a.state==='APPROACH')).sort((a,b)=>a.distance-b.distance)
     const leads=new Map<string,Aircraft>()
     for(const b of list){const a=leads.get(b.runway);if(a)spacing.push({a,b});leads.set(b.runway,b)}
    }
    if(radar){
     const fixes=(getAirport(s.airport).data.star as {arrivalFixes?:readonly ArrivalFixSpec[]}|undefined)?.arrivalFixes
     if(fixes?.length){
      g.save()
      for(const fx of fixes){
       const p=project(c,fx)
       if(p.x<-40||p.x>c.w+40||p.y<-30||p.y>c.h+30)continue
       g.beginPath();g.moveTo(p.x,p.y-4.2);g.lineTo(p.x+4.2,p.y);g.lineTo(p.x,p.y+4.2);g.lineTo(p.x-4.2,p.y);g.closePath()
       g.fillStyle='#FAF9F6';g.fill();g.strokeStyle=arrInk;g.lineWidth=1.15;g.stroke()
       text(g,fx.id,p.x,p.y+11,'#334155',8.5,'center',600)
      }
      g.restore()
     }
     // Separation-aware 3 NM proximity rings matching safety-engine rules (vertical/parallel VMC/heli exemptions).
     const prox=computeRadarProximity(s)
     g.save()
     for(const pair of prox.pairs){
      const a=s.aircraft.find(q=>q.id===pair.aId),b=s.aircraft.find(q=>q.id===pair.bId)
      if(!a||!b)continue
      const p=project(c,a),q=project(c,b)
      const pCol=pair.breach?emgInk:amber
      g.setLineDash([3,3]);line(g,p.x,p.y,q.x,q.y,pCol,pair.breach?1.4:1.0);g.setLineDash([])
      if(Math.hypot(q.x-p.x,q.y-p.y)>24){
       const mx=(p.x+q.x)/2,my=(p.y+q.y)/2
       tag(g,mx,my-10,`${nm(pair.sepM)} NM`,pCol,9.5,pair.breach?'#FDECEBf2':'#FEF3C7f2')
      }
     }
     const rSep=1.5*NM*c.scale
     for(const id of prox.closeIds){
      const a=s.aircraft.find(q=>q.id===id)
      if(!a)continue
      const p=project(c,a)
      const isBreach=prox.breachIds.has(id)||!!a.emergency||a.tcas?.phase==='RA_ACTIVE'
      g.setLineDash([3,3]);ring(g,p.x,p.y,rSep,isBreach?emgInk:amber,isBreach?1.25:1.0);g.setLineDash([])
     }
     g.restore()
    }
    if(radar)for(const {a,b} of spacing){
     const p=project(c,a),q=project(c,b),d=Math.hypot(q.x-p.x,q.y-p.y)
     if(d<58)continue
     const x=(p.x+q.x)/2,y=(p.y+q.y)/2
     if(x<24||x>c.w-24||y<12||y>c.h-12)continue
     const sepVal=Math.hypot(b.x-a.x,b.y-a.y)
     if(sepVal<5*NM)continue
     tag(g,x,y-11,nm(sepVal)+' NM','#334155',9.5,'#FAF9F6e6')
     avoid.push({x:x-26,y:y-18,w:52,h:14})
    }
   }
   if(!radar)paintHolds(g,c,s,idx,now,latest.current.route?.limit,altRoute.at(-1),avoid,active,amber)
   const traces=latest.current.traces
   if(radar&&traces?.length){
    // Age-fading ink-burn trails: step width and opacity across 4 bands (oldest -> newest).
    const bands:readonly [number,number][]=[[0.75,0.16],[1.1,0.34],[1.55,0.56],[2.1,0.88]]
    g.save();g.lineJoin='round';g.lineCap='round'
    for(const tr of traces){
     const n=tr.samples.length
     if(n<2)continue
     const a=s.aircraft.find(q=>q.id===tr.id)
     if(!a||a.state==='HANDED_OFF')continue
     const isSel=tr.id===selected
     const baseHex=a.emergency?emgInk:isSel?(a.cleared?active:depInk):a.kind==='arrival'?arrInk:'#5C5B57'
     const segs=n-1
     for(let bi=0;bi<4;bi++){
      const s0=Math.floor((segs*bi)/4)
      const s1=Math.min(segs,Math.ceil((segs*(bi+1))/4))
      if(s1<=s0)continue
      g.beginPath()
      for(let i=s0;i<=s1;i++){
       const p=project(c,tr.samples[i])
       if(i===s0)g.moveTo(p.x,p.y);else g.lineTo(p.x,p.y)
      }
      const [wBase,aBase]=bands[bi]
      if(isSel&&bi>=2){
       g.globalAlpha=1
       g.strokeStyle='rgba(250,249,246,0.85)';g.lineWidth=wBase+1.6;g.stroke()
      }
      g.globalAlpha=isSel?Math.min(1,aBase*1.25):aBase
      g.strokeStyle=baseHex;g.lineWidth=isSel?wBase+0.35:wBase;g.stroke()
     }
     g.globalAlpha=1
     if(isSel){
      for(const sample of tr.samples){
       if(!sample.isPhaseChange)continue
       const p=project(c,sample)
       dot(g,p.x,p.y,2.4,'#FAF9F6');ring(g,p.x,p.y,2.2,baseHex,1.1)
      }
      const first=project(c,tr.samples[0])
      ring(g,first.x,first.y,4.0,baseHex,1.15)
      dot(g,first.x,first.y,1.4,baseHex)
     }
    }
    g.restore()
   }
   taxiHit=[];taxiFlight=''
   const route=latest.current.route
   if(route?.points.length&&!mini&&!preview&&!destination&&!latest.current.proposal?.length){
    const pts=route.points.map(p=>project(c,p))
    const dest=pts[pts.length-1],color=radar?amber:'#F5C451'
    g.save();g.beginPath();g.moveTo(pts[0].x,pts[0].y)
    for(const p of pts)g.lineTo(p.x,p.y)
    g.lineWidth=5;g.strokeStyle=radar?'rgba(250,249,246,0.92)':'#091c18c0';g.stroke()
    g.lineWidth=2.5;g.setLineDash([7,5]);g.strokeStyle=color;g.stroke();g.restore()
    const requested=idx.nodes.get(route.nodeId)
    if(requested&&route.limit!==route.nodeId){
     // The stand remains clickable. Never imply authority to cross the runway:
     // only draw the dashed route to the current hold-short limit.
     const p=project(c,requested)
     ring(g,p.x,p.y,8,color,1.5)
     const label=tag(g,p.x,p.y+25,route.destination,color,11)
     taxiFlight=selected;taxiHit.push({x:p.x-11,y:p.y-11,w:22,h:22},label)
    }
    if(dest.x>0&&dest.x<c.w&&dest.y>0&&dest.y<c.h){
     const name=route.limit===route.nodeId?route.destination:'HOLD '+(idx.nodes.get(route.limit)?.hold??route.limit)
     ring(g,dest.x,dest.y,10,color,2);dot(g,dest.x,dest.y,2.5,color)
     const x=clamp(dest.x,65,c.w-65),y=dest.y<55?dest.y+29:dest.y-29
     const label=tag(g,x,y,'Taxi '+name,color,12)
     taxiFlight=selected;taxiHit.push({x:dest.x-13,y:dest.y-13,w:26,h:26},label)
    }
    const routeDest=route.nodeId?idx.nodes.get(route.nodeId):undefined
    const routeLabelDest=routeDest&&(routeDest.kind==='STAND'||routeDest.kind==='REMOTE_BAY')?undefined:route.nodeId
    paintSelectedRouteLabels(g,c,idx,route.via,routeLabelDest,avoid)
    avoid.push(...taxiHit)
   }
   const selFlight=s.aircraft.find(a=>a.id===selected)
   if(!radar&&selFlight&&!route?.points.length&&selFlight.nodeId&&!selFlight.stand){
    paintSelectedRouteLabels(g,c,idx,[],selFlight.nodeId,avoid)
   }
   const solve=now-lastSolve>=1000/15||!!transition||!!drag
   if(solve)lastSolve=now
   const externalHover=latest.current.hoveredId??''
   const activeHover=hover||externalHover
   const priority=(v:Aircraft)=>v.id===selected?5:v.id===activeHover?4:v.emergency?3:decision(v)?2:v.pending?1:0
   const sorted=s.aircraft.slice().sort((a,b)=>priority(b)-priority(a))
   for(const a of sorted){
    if(a.state==='HANDED_OFF'||mini&&a.z<1)continue
    let {x,y}=project(c,a)
    const off=x<3||x>c.w-3||y<3||y>c.h-3
    const picked=selected===a.id||activeHover===a.id&&!preview
    if(off){
     if(mini||a.kind!=='arrival'||a.distance<=0||(!picked&&a.distance>NM*8))continue
     const dx=x-c.cx,dy=y-c.cy
     let k=Math.min(((dx>0?c.w-c.cx:c.cx)-23)/Math.abs(dx),((dy>0?c.h-c.cy:c.cy)-28)/Math.abs(dy))
     x=c.cx+dx*k;y=c.cy+dy*k
    }
    const parked=a.state==='PARKED_AT_STAND'&&!a.pending
    const color=a.emergency?emgInk:radar?(a.cleared&&a.kind==='arrival'?active:picked?depInk:a.kind==='arrival'?arrInk:decision(a)?amber:depInk):(picked?'#d9f99d':a.kind==='arrival'?active:amber)
    if(a.z>0&&!off){
     for(const [i,h] of a.history.slice(-4).entries()){const p=project(c,h);dot(g,p.x,p.y,mini?1:1.8,color+['29','47','68','99'][i])}
     if(!mini&&prefs.vector){const d=a.gs*prefs.vector*c.scale;line(g,x,y,x+d*Math.sin(a.track),y-d*Math.cos(a.track),color+(radar?'a8':'8c'),radar?.95:1)}
    }
    const size=mini?8:off?16:radar?13:clamp(a.length*c.scale,parked?10:preview?17:15,a.z>0?44:Math.max(44,a.length*c.scale))
    if(picked){
     const br=mini?5:Math.max(14,size*.56)+Math.sin(now/300)*.6,arm=Math.max(5,br*.42),rc=radar?(a.emergency?emgInk:active):(prefs.contrast?active:'#bef264')
     for(const sx of [-1,1])for(const sy of [-1,1]){
      line(g,x+sx*br,y+sy*br,x+sx*(br-arm),y+sy*br,rc,1.6)
      line(g,x+sx*br,y+sy*br,x+sx*br,y+sy*(br-arm),rc,1.6)
     }
    }
    const quiet=parked&&a.rampStage!=='READY_FOR_PUSHBACK'&&!picked
    const radius=Math.max(18,size*.5)
    targets.push({id:a.id,x:x-radius,y:y-radius,w:radius*2,h:radius*2})
    const blipMode=radar||off||mini||Math.min(c.w,c.h)/c.scale>NM*8
    if(blipMode){
     if(radar||mini||off)jet(g,x,y,a.heading,size,quiet?(radar?'rgba(92,91,87,0.45)':amber+'52'):color,true)
     else drawAircraftCategoryIcon(g,x,y,a.heading,size,a.wake,a.type,quiet?amber+'70':color,solar.isNight)
    }else{
     paintAircraftModel(g,x,y,a,c.scale,s.time,color,picked,quiet,solar.isNight,solar)
    }
    if(!mini){
     const waitSince=a.state==='PARKED_AT_STAND'?a.rampSince:a.since
     const waitingOver60s=decision(a)&&s.time-(waitSince||0)>60
     const conflictImminent=!!a.tcas&&(a.tcas.phase==='TA'||a.tcas.phase==='RA_PENDING'||a.tcas.phase==='RA_ACTIVE')
     const alertActive=s.alertUntil>s.time&&!!s.alert&&s.alert.includes(a.callsign)
     const apronBeaconHazard=a.beacon&&(a.state==='PARKED_AT_STAND'||a.state==='PUSHING_BACK')
     // Subtle pulsing amber halo only for flights waiting >60s for a clearance (deterministic on s.time)
     if(waitingOver60s){
      const pulse=0.5+0.5*Math.sin(s.time*Math.PI*1.2)
      ring(g,x,y,radius+3+pulse*3,`rgba(245,158,11,${(0.20+pulse*0.26).toFixed(2)})`,1.4)
     }
     // Thin red ring strictly on apron beacon hazard, TCAS warning, or active alert (never every airborne/taxiing flight)
     if(apronBeaconHazard||conflictImminent||alertActive){
      ring(g,x,y,radius+2,'rgba(239,68,68,0.85)',1.2)
     }
    }
    if(a.emergency&&!mini){
     drawAlertTriangle(g,x+radius+2,y-radius+2,7.5,solar.isNight)
    }
    if(!mini&&a.tcas&&(a.tcas.phase==='TA'||a.tcas.phase==='RA_PENDING'||a.tcas.phase==='RA_ACTIVE')){
     const isRa=a.tcas.phase==='RA_ACTIVE'||a.tcas.phase==='RA_PENDING'
     const tc=radar?(isRa?emgInk:amber):(isRa?'#f04e45':'#f59e0b')
     if(isRa){
      // Red diamond ring + TCAS RA glyph (dual-coded shape + color + text)
      const dr=radius+6
      g.save();g.translate(x,y);g.beginPath();g.moveTo(0,-dr);g.lineTo(dr,0);g.lineTo(0,dr);g.lineTo(-dr,0);g.closePath()
      g.strokeStyle=tc;g.lineWidth=1.8;g.stroke();g.restore()
     }else{
      // Amber circle ring for TCAS TA
      ring(g,x,y,radius+5,tc,1.5)
     }
     const tLabel=formatTcasBadge(a.tcas)
     if(tLabel)text(g,tLabel,x,y-radius-8,tc,9,'center')
     const peer=a.tcas.intruderId?s.aircraft.find(p=>p.id===a.tcas!.intruderId):undefined
     if(peer&&a.id<peer.id&&peer.z>0){
      const pp=project(c,peer)
      g.save();g.setLineDash([4,3]);line(g,x,y,pp.x,pp.y,tc+'bb',1.3);g.restore()
     }
    }
    if(radar&&!mini&&a.kind==='arrival'&&a.runway){
     const qe=getArrivalQueueEntry(s,a.id)
     if(qe)text(g,`#${qe.rank}`,x-radius-3,y+radius+2,'#141413',8.5,'right',700)
    }
    if(mini)continue
    if(!radar&&!off){
     rampEquipment(g,c,a,x,y,size,s.time)
    }
    if(quiet)continue
    if(!picked&&a.state==='SPAWNED')continue
    const isSelected=selected===a.id&&!preview
    const isHovered=activeHover===a.id&&!preview&&!isSelected
    const needs=decision(a)

    // Icon-first map rule: keep callsigns, destinations & timing details in flight strips
    // and timetable instead of covering the airport map. Show only compact callsign badges
    // for selected/hovered aircraft or emergency safety alerts; unselected targets show
    // a small shape-coded pending indicator without text clutter.
    if(!isSelected&&!isHovered&&!a.emergency){
     if(needs&&!off){
      // Hollow-center amber/active diamond dot signals awaiting clearance by shape + colour
      const ax=x+radius*0.72,ay=y-radius*0.72
      g.save();g.translate(ax,ay);g.beginPath();g.moveTo(0,-4.2);g.lineTo(4.2,0);g.lineTo(0,4.2);g.lineTo(-4.2,0);g.closePath()
      g.fillStyle=color;g.fill();g.strokeStyle=radar?'#FAF9F6':'#071119e8';g.lineWidth=1.1;g.stroke();g.restore()
     }
     continue
    }
    const top=a.callsign
    const w=Math.max(54,Math.ceil(top.length*(isSelected?7.4:6.4))+(isSelected?22:16))
    const h=isSelected?22:18

    const goal=goals.get(a.id)
    let best=goal??{x:x+18,y:y-h-10,w,h},minScore=0
    const vec=off&&x>c.cx?-1:1
    if(solve||!goal||goal.w!==w||goal.h!==h||Math.hypot(goal.x-x,goal.y-y)>w+140||avoid.some(t=>overlap(t,best))){
     minScore=Infinity
     const anchorDist=isSelected?Math.max(36,radius+18):isHovered?Math.max(28,radius+12):Math.max(18,radius+7)
     for(const [i,[dx,dy]] of anchors.entries()){
      const a1=dx*vec,X=clamp(x+(a1===0?-w/2:a1>0?radius+5:-w-radius-5),4,c.w-w-4),Y=clamp(y+dy*anchorDist-h/2,6,c.h-h-6)
      const box={x:X,y:Y,w,h}
      let score=Number(contains(box,{x,y}))*200+i;for(const rect of avoid)if(overlap(box,rect))score+=100
      if(score<minScore){minScore=score;best=box}
      if(score<100)break
     }
     if(minScore>=100&&!picked&&!a.emergency&&sorted.length>8){goals.delete(a.id);continue}
     goals.set(a.id,best)
    }
    const old=positions.get(a.id)
    if(old&&Math.hypot(old.x-best.x,old.y-best.y)<64){
     const k=1-Math.exp(-dt/50)
     const spring={x:old.x+(best.x-old.x)*k,y:old.y+(best.y-old.y)*k,w,h}
     if(!avoid.some(rect=>overlap(spring,rect)))best=spring
    }
    positions.set(a.id,best);avoid.push(best);targets.push({id:a.id,...best})
    const X=best.x,Y=best.y
    const ink=radar?(a.emergency?'#8A1127':'#141413'):(a.emergency?'#ff9fa8':isSelected?'#fbffff':needs?color:'#d4e3ee')
    const leader={x:clamp(x,X+2,X+w-2),y:clamp(y,Y+2,Y+h-2)}
    const dist=Math.max(1,Math.hypot(leader.x-x,leader.y-y))
    const offset=Math.min(.9,Math.max(6,size*.48)/dist)
    line(g,x+(leader.x-x)*offset,y+(leader.y-y)*offset,leader.x,leader.y,radar?(isSelected?'#141413':isHovered?'#5C5B57':'#8A8881'):(isSelected?active:isHovered?'#9ec4d8cc':'#6b869b66'),isSelected?1.3:0.85)

    if(isSelected){
     g.fillStyle=radar?'#FAF9F6f7':'#0d2926f7';g.beginPath();g.roundRect(X,Y,w,h,4);g.fill()
     g.strokeStyle=a.emergency?emgInk:radar?'#141413':active;g.lineWidth=1.4;g.stroke()
     const tx=X+12
     text(g,top,tx,Y+h/2+0.5,ink,11,'left',700)
     const notch=a.kind==='arrival'?1:-1
     line(g,X+3,Y+h/2-notch*2,X+6.5,Y+h/2+notch*2,color,1.4)
     line(g,X+6.5,Y+h/2+notch*2,X+10,Y+h/2-notch*2,color,1.4)
    }else if(isHovered){
     g.fillStyle=radar?'#FAF9F6f2':'#132230f2';g.beginPath();g.roundRect(X,Y,w,h,4);g.fill()
     g.strokeStyle=a.emergency?emgInk:radar?'#8A8881':'#7aa4be';g.lineWidth=1.1;g.stroke()
     text(g,top,X+8,Y+h/2+0.5,ink,10.5,'left',700)
    }else{
     // Emergency callsign chip stays visible at all zooms alongside warning triangle
     g.fillStyle=radar?'#FDECEBf5':'#3b0e13f5';g.beginPath();g.roundRect(X,Y,w,h,4);g.fill()
     g.strokeStyle=radar?'#F04E45':'#fca5a5';g.lineWidth=1.1;g.stroke()
     dot(g,X+6,Y+h/2,2.2,emgInk)
     text(g,top,X+11,Y+h/2+0.5,radar?'#8A1127':'#ffe4e6',9.8,'left',700)
    }
   }
   hit=targets
   if(positions.size>90){positions.clear();goals.clear()}
   if(ruler){
    const {a,b}=ruler,d=Math.hypot(b.x-a.x,b.y-a.y)/c.scale/NM
    const bearing=(Math.atan2(b.x-a.x,a.y-b.y)*360/TAU-s.variation+360)%360
    const rCol=radar?'#141413':'#b8f8ff'
    line(g,a.x,a.y,b.x,b.y,rCol,1.4);ring(g,a.x,a.y,5,rCol);ring(g,b.x,b.y,5,rCol)
    tag(g,clamp((a.x+b.x)/2,99,c.w-99),(a.y+b.y)/2-19,d.toFixed(2)+' NM '+deg(bearing)+' '+time(d/140*3600),rCol,11,radar?'#FAF9F6f2':'#142330f5')
   }
   if(preview){
    const units=[1000,500,200,100,50,25,10].find(m=>m*c.scale<Math.min(140,c.w*.3))??10
    const x=c.w-32-units*c.scale,y=c.h-31
    line(g,x,y,x+units*c.scale,y,'#859db0',1.2)
    for(let i=0;i<3;i++)line(g,x+units*c.scale*i/2,y-4,x+units*c.scale*i/2,y+2,'#859db0',1)
    text(g,units+' M',x+units*c.scale/2,y-13,'#b8cede',11)
   }
   if(!mini&&!preview)recordRender(performance.now()-renderStart,s.aircraft.length)
  }
  frame=requestAnimationFrame(draw)
  return ()=>{offSvgReady();cancelAnimationFrame(frame);observer.disconnect();root.removeEventListener('pointerleave',leave);root.removeEventListener('pointerdown',down);root.removeEventListener('pointermove',move);root.removeEventListener('pointerup',up);root.removeEventListener('pointercancel',up);root.removeEventListener('wheel',wheel);root.removeEventListener('contextmenu',context);root.removeEventListener('dblclick',dblclick)}
 },[])
 return <canvas ref={el} className={props.mini?'mini-scope':'scope'} aria-label={(props.mini?'Arrival radar':props.view+' view')+', '+props.sim.state.airport}/>
}

