import { lightIntensity } from './lighting'
import { getSolarState, mixHex, type SolarState } from './day-night'
import {catHoldSetback} from '../../model/surface/ramp'
// Physical art is derived from the directed rails but never grants authority.
import type {GraphEdge,Point,SimState} from '../../model/types'
import type {SurfaceIndex} from '../../model/surface/rails'
import type {Preferences} from '../../controller/core'
import {project,line,dot,text,ring,type Context,type Camera,type Rect} from './map'
import {drawClosureSymbol} from './map-symbols'

export function physicalLanes(idx:SurfaceIndex){
 const seen=new Set<string>()
 return idx.graph.edges.filter(e=>{
  if(e.kind==='RUNWAY')return false
  const key=JSON.stringify([[e.source,e.target].sort(),e.control?.x,e.control?.y])
  if(seen.has(key))return false
  seen.add(key);return true
 })
}
const visible=(p:Point,c:Camera,m=32)=>p.x>=-m&&p.x<=c.w+m&&p.y>=-m&&p.y<=c.h+m
const apron=(e:GraphEdge)=>e.kind==='TAXILANE'||e.kind==='PUSHBACK_ARC'
function layout(idx:SurfaceIndex){
 const lane=new Path2D(),ramp=new Path2D(),guidance=new Path2D(),access=new Path2D(),enhanced=new Path2D()
 const links=physicalLanes(idx)
 const fixtures:{x:number;y:number;heading:number;half:number;index:number;concrete:boolean}[]=[]
 for(const e of links){
  const a=idx.nodes.get(e.source)!,b=idx.nodes.get(e.target)!,concrete=apron(e)
  const path=new Path2D()
  path.moveTo(a.x,-a.y)
  if(e.control)path.quadraticCurveTo(e.control.x,-e.control.y,b.x,-b.y)
  else path.lineTo(b.x,-b.y)
  const surface=concrete?ramp:lane
  surface.addPath(path)
  if(a.kind==='STAND'||b.kind==='STAND')continue
  if(e.kind.startsWith('RWY_'))access.addPath(path)
  guidance.addPath(path)
  if(e.kind==='TAXIWAY'&&(a.kind==='HOLD_SHORT'||b.kind==='HOLD_SHORT')){
   for(const k of [-1.35,1.35]){
    const length=Math.min(52,e.length)
    for(let d=0;d<=length;d++){
     const p=idx.sample(e,a.kind==='HOLD_SHORT'?d:e.length-d)
     const x=p.x+k*Math.cos(p.heading),y=-p.y+k*Math.sin(p.heading)
     if(!d)enhanced.moveTo(x,y);else enhanced.lineTo(x,y)
    }
   }
  }
  const count=Math.ceil(e.length/(e.control?11:17))
  for(let i=0;i<count;i++){
   const d=(i+.5)*e.length/count
   const half=Math.min(d,e.length-d)>19?(concrete?12:16):0
   fixtures.push({...idx.sample(e,d),half,index:i,concrete})
  }
 }
 return {lane,ramp,guidance,access,enhanced,fixtures,links}
}
const networks=new WeakMap<SurfaceIndex,ReturnType<typeof layout>>()
function network(idx:SurfaceIndex){
 let result=networks.get(idx)
 if(!result){result=layout(idx);networks.set(idx,result)}
 return result
}

// Nested world-width strokes across the entire network. Later interiors open
// junction mouths instead of capping an edge stripe across the next leg.
export function paintPavement(g:Context,c:Camera,s:SimState,idx:SurfaceIndex,prefs:Preferences,solar?:SolarState){
 const {lane,ramp,fixtures}=network(idx),z=c.scale
 const st=solar??getSolarState(s.zulu,prefs.theme)
 const d=st.daylight,df=st.duskFactor,tac=st.tacticalDark
 const wet=s.weather.surface!=='DRY'
 const road=tac
  ? (wet?'#2e3d4b':'#405263')
  : mixHex(mixHex('#222f3c',wet?'#2c3640':'#36404a',d),'#373a42',df*0.28)
 const concrete=tac
  ? (wet?'#364755':'#4b5d6a')
  : mixHex(mixHex('#2e3c48',wet?'#525e66':'#69757d',d),'#515158',df*0.22)
 const shoulderOuter=tac?'#14212c':mixHex('#121d26','#252f36',d)
 const shoulderMid=tac?'#243340':mixHex('#1a2833','#47545e',d)
 const shoulderInner=tac?'#1c2935':mixHex('#18242e','#2d3740',d)
 const edge=tac?'#d9b96a':mixHex('#b3a464','#ecc95a',d)
 const crownOuter=tac?(wet?'#273234':'#303a3e'):mixHex('#1f2a2e',wet?'#232c33':'#2c343b',d)
 const crownRamp=tac?'#3b4547':mixHex('#273135',wet?'#434e56':'#57636b',d)
 g.save();g.lineJoin=g.lineCap='round'
 // Continuous light-grey jointed concrete midfield apron slab for ALDER (under taxiways/stands).
 if((s.airport??'').toUpperCase()==='ALDER'){
  const ax=-2980,ay=-880,aw=5260,ah=1640
  g.fillStyle=tac?'#222d37':mixHex(mixHex('#2d3740',wet?'#6c767e':'#8a939a',d),'#5b5c62',df*0.25)
  g.beginPath();g.roundRect(ax,ay,aw,ah,26);g.fill()
  if(z>0.22){
   g.strokeStyle=tac?'rgba(20,30,38,0.28)':'rgba(40,48,54,0.16)'
   g.lineWidth=Math.max(0.5,0.65/Math.min(2,z))
   g.beginPath()
   for(let x=ax+80;x<ax+aw;x+=80){g.moveTo(x,ay);g.lineTo(x,ay+ah)}
   for(let y=ay+80;y<ay+ah;y+=80){g.moveTo(ax,y);g.lineTo(ax+aw,y)}
   g.stroke()
  }
  g.strokeStyle=edge;g.lineWidth=Math.max(1.2,1.6/z)
  g.beginPath();g.roundRect(ax+4,ay+4,aw-8,ah-8,22);g.stroke()
 }
 function coat(w:number,color:string,other=color,broken=false){
  g.strokeStyle=color;g.lineWidth=Math.max(w,3/z);g.stroke(lane)
  if(broken){g.setLineDash([6,5]);g.lineCap='butt'}
  g.strokeStyle=other;g.lineWidth=Math.max(w-8,2.5/z);g.stroke(ramp)
  if(broken){g.setLineDash([]);g.lineCap='round'}
 }
 coat(44,shoulderOuter);coat(42,shoulderMid);coat(36,shoulderInner)
 coat(34,road,concrete)
 if(z>.55&&prefs.taxi){
  coat(32,edge,edge,true);coat(31.35,road,concrete)
  if(z>1.3){coat(30.6,edge,edge,true);coat(30,road,concrete)}
 }
 if(z>.7){
  coat(12,crownOuter,crownRamp)
  coat(8,road,concrete)
  for(const f of fixtures){
   if(!f.half||!visible(project(c,f),c,25*z))continue
   g.save();g.translate(f.x,-f.y);g.rotate(f.heading)
   if(f.concrete){
    g.fillStyle=f.index%2?'#e5f3ff07':'#0713150b';g.fillRect(-11,0,22,7)
    for(const y of [0,7])line(g,-11,y,11,y,'#12181d60',.22)
    line(g,-6,0,-6,7,'#151c204d',.18)
   }else{
    if(f.index%7===1){
     g.fillStyle='#14202555';g.fillRect(-10,-3.5,5,7)
     line(g,-10,-3.5,-5,-3.5,'#92a19c55',.2)
    }
    if(z>1.2){
     const k=f.index%2?1:-1
     g.fillStyle='#152124';g.fillRect(k*17-.55,-1.2,1.1,2.4)
     for(let i=-1;i<=1;i+=.4)line(g,k*17-.4,i,k*17+.4,i,'#839290',.15)
     for(let i=0;i<22;i++){
      const x=12*Math.sin(91*i+f.x),y=6*Math.cos(47*i+f.y)
      line(g,x,y,x+.22,y+.51,i%2?'#d4e0db1f':'#08191f2a',.2)
     }
    }
   }
   g.restore()
  }
 }
 g.restore()
}
export function paintGuidance(g:Context,c:Camera,s:SimState,idx:SurfaceIndex,prefs:Preferences,solar?:SolarState){
 if(!prefs.taxi)return
 const {guidance,enhanced,fixtures}=network(idx),z=c.scale
 const st=solar??getSolarState(s.zulu,prefs.theme)
 const glow=st.tacticalDark?(s.weather.lvp?0.9:0):(Math.max(st.nightFactor,s.weather.lvp?0.9:0))
 const lit=glow>0.25
 const paint=prefs.contrast?'#ffe27c':z<.3?(st.tacticalDark?'#e0c67b75':mixHex('#e0c67b','#f5cb58',st.daylight)):st.daylight>.55&&!st.tacticalDark?'#f7cf54':'#f5cb58'
 g.save();g.lineCap=g.lineJoin='round'
 if(z>(st.daylight>.5&&!st.tacticalDark?.24:.38)){g.strokeStyle='#111b1e';g.lineWidth=Math.max(1.14,1.75/z);g.stroke(guidance)}
 g.strokeStyle=paint;g.lineWidth=Math.max(.48,.82/z);g.stroke(guidance)
 if(z>.78){
  g.lineCap='butt';g.lineWidth=.48;g.setLineDash([3,2]);g.stroke(enhanced);g.setLineDash([])
  for(const n of idx.graph.nodes)if(n.kind==='HOLD_AFTER_VACATE'){
   const e=idx.incoming.get(n.id)?.find(e=>e.kind==='RWY_EXIT')
   if(!e)continue
   g.save();g.translate(n.x,-n.y);g.rotate(idx.sample(e,e.length).heading)
   g.setLineDash([2,1.5]);line(g,-14,0,14,0,paint,.5);g.restore()
  }
 }
 const intensity=lightIntensity(prefs.taxiLights)
 const haloHex=Math.round(Math.min(0.22,0.22*glow)*255).toString(16).padStart(2,'0')
 if(z>(lit?.18:.85))for(const f of fixtures){
  if(!visible(project(c,f),c,22*z))continue
  g.save();g.translate(f.x,-f.y);g.rotate(f.heading)
  const lamp=(x:number,col:string)=>{
   const r=Math.max(.32,(lit?0.66+0.38*glow:.66)/z)*intensity.size
   if(lit){
    if(s.weather.surface!=='DRY')line(g,x*.93,-1,x*.93,3,col+haloHex,r*2)
    dot(g,x,0,r*(1.8+0.9*glow),col+haloHex)
   }else dot(g,x,0,r*1.6,'#162326')
   dot(g,x,0,r,col)
  }
  g.globalAlpha*=intensity.alpha*(lit?Math.min(1,0.58+0.42*glow):1)
  if(!f.concrete)lamp(0,lit?mixHex('#70c59f','#66ffbb',glow):'#70c59f')
  if(f.half&&z>.34)for(const side of [-1,1])lamp(side*f.half,lit?mixHex('#65aade','#55b8ff',glow):'#65aade')
  g.restore()
 }
 g.restore()
}

// Preserve the short painted leads on the runway itself without ever tracing
// a longitudinal RUNWAY edge. Equipment and decorative lights stay underneath.
export function paintRunwayLeads(g:Context,c:Camera,idx:SurfaceIndex,prefs:Preferences){
 if(!prefs.taxi||c.scale<.52)return
 g.save()
 g.lineWidth=Math.max(.48,.82/c.scale)
 g.strokeStyle=prefs.contrast?'#ffe27c':'#f5cb58'
 g.stroke(network(idx).access)
 g.restore()
}

function panel(g:Context,x:number,y:number,name:string,kind:'location'|'direction'|'runway'){
 const w=10+name.length*7,bg=kind==='runway'?'#b9293e':kind==='direction'?'#f3c959':'#101616'
 const fg=kind==='runway'?'#fff8f2':kind==='direction'?'#111713':'#f4cd5c'
 g.fillStyle='#080e11cc';g.fillRect(x-2,y-10,w+4,22)
 g.fillStyle=bg;g.fillRect(x,y-8,w,16);g.strokeStyle=fg;g.lineWidth=.85
 g.strokeRect(x+1,y-7,w-2,14);text(g,name,x+w/2,y+.5,fg,11,'center',700)
 return w
}
export function paintTaxiLabels(g:Context,c:Camera,idx:SurfaceIndex,prefs:Preferences){
 if(!prefs.taxi||c.scale<.42)return
 const used=idx.graph.nodes.filter(n=>['HOLD_SHORT','STAND','REMOTE_BAY'].includes(n.kind)).map(n=>({...project(c,n),name:''}))
 g.save()
 for(const e of network(idx).links){
  if(!['TAXIWAY','RWY_EXIT'].includes(e.kind)||e.length*c.scale<48)continue
  // Only advertise links that can be traversed out of the junction.
  const next=idx.outgoing.get(e.target)?.find(q=>q.kind==='TAXIWAY'&&q.target!==e.source&&q.name!==e.name)
  let direction=''
  if(next&&c.scale>.68&&c.w>=460){
   const turn=idx.sample(next,0).heading-idx.sample(e,e.length).heading
   direction=(Math.cos(turn)>.87?'↑':Math.sin(turn)>0?'→':'←')+next.name
  }
  const offset=Math.min(58,e.length*.4)
  const w=10+7*e.name.length+(direction?12+7*direction.length:0)
  for(let d=direction?e.length-offset:e.length-Math.min(e.length*.5,110/c.scale);d>0;d-=220/c.scale){
   const q=idx.sample(e,d),p=project(c,q)
   const dist=Math.max(22*c.scale,14)+Math.abs(Math.cos(q.heading))*w/2
   const x=p.x+dist*Math.cos(q.heading),y=p.y+dist*Math.sin(q.heading)
   if(x<w/2+5||x>c.w-w/2-5||y<14||y>c.h-14)continue
   if(used.some(t=>Math.hypot(x-t.x,y-t.y)<(t.name===e.name?165:!t.name?60:w/2+30)))continue
   used.push({x,y,name:e.name})
   const width=panel(g,x-w/2,y,e.name,'location')
   if(direction&&d===e.length-offset){panel(g,x-w/2+width+2,y,direction,'direction');break}
  }
 }
 g.restore()
}
export function paintSelectedRouteLabels(g:Context,c:Camera,idx:SurfaceIndex,viaNames:string[],destNodeId?:string,avoid:Rect[]=[]){
 if(!viaNames.length&&!destNodeId)return
 const want=new Set(viaNames.map(v=>v.toUpperCase()))
 const drawn=new Set<string>()
 g.save()
 for(const e of network(idx).links){
  if(!['TAXIWAY','TAXILANE','RWY_EXIT'].includes(e.kind))continue
  const name=e.name.toUpperCase()
  if(!want.has(name)||drawn.has(name))continue
  const p=project(c,idx.sample(e,e.length*0.5))
  if(!visible(p,c,40))continue
  const w=10+e.name.length*7
  const x=p.x-w/2,y=p.y-18
  if(avoid.some(t=>x<t.x+t.w&&x+w>t.x&&y<t.y+t.h&&y+18>t.y))continue
  panel(g,x,y+8,e.name,'location')
  avoid.push({x,y,w,h:18})
  drawn.add(name)
 }
 if(destNodeId){
  const n=idx.nodes.get(destNodeId)
  if(n&&(n.kind==='STAND'||n.kind==='REMOTE_BAY')){
   const p=project(c,n)
   if(visible(p,c,40)){
    const w=10+n.id.length*7
    panel(g,p.x-w/2,p.y+22,n.id,'direction')
    avoid.push({x:p.x-w/2,y:p.y+12,w,h:18})
   }
  }
 }
 g.restore()
}
export function paintHolds(g:Context,c:Camera,s:SimState,idx:SurfaceIndex,now:number,limit:string|undefined,alt:Point|undefined,avoid:Rect[],active:string,amber:string){
 const z=c.scale
 for(const n of idx.graph.nodes){
  if(n.kind!=='HOLD_SHORT')continue
  const half=Math.max(4,14.7*z)
  const edge=idx.outgoing.get(n.id)?.find(e=>e.kind==='RWY_ENTRY'||e.kind==='RWY_CROSSING')
  if(!edge)continue
  const incoming=idx.incoming.get(n.id)?.find(e=>e.kind==='TAXIWAY')
  const cat=s.weather.lvp&&incoming?idx.sample(incoming,incoming.length-catHoldSetback(incoming)):undefined
  const p=project(c,cat??n)
  if(!visible(p,c,half+54))continue
  const h=cat?.heading??(incoming?idx.sample(incoming,incoming.length).heading:n.heading??0)
  const open=s.runways.some(r=>(r.id===n.runway||r.reciprocal===n.runway&&s.aircraft.some(a=>a.runway===n.runway))&&r.active!=='CLOSED')
  const clear=s.aircraft.some(a=>a.edgeId===edge.id&&a.authority)
  const selected=limit===n.id||alt&&(Math.hypot(alt.x-(cat?.x??n.x),alt.y-(cat?.y??n.y))<1)
  if(!open&&!selected&&z<.65)continue
  g.save();g.translate(p.x,p.y);g.rotate(h)
  if(!open&&!selected)g.globalAlpha=.5
  if(!clear&&selected)ring(g,0,0,half+6+Math.sin(now/170)*1.5,amber,1.6)
  if(open&&!clear&&z>.08){
   const side=now%1000<500?1:-1
   for(const k of [-1,1]){
    const x=k*(half+Math.max(3,3.5*z))
    dot(g,x,0,3,'#12181c');dot(g,x,0,2,k===side?amber:amber+'77')
    if(z>1){dot(g,x,5,3,'#12181c');dot(g,x,5,2,k===side?amber+'77':amber)}
   }
  }
  if(!open&&z>.18){
   drawClosureSymbol(g,0,0,Math.max(5,Math.min(9,half*.5)),true)
  }
  if(z>.52){
   const pitch=Math.max(1.85,z*.88),width=pitch*.55
   g.fillStyle='#101617';g.fillRect(-half,-2.25*pitch,half*2,4.5*pitch)
   for(const i of [1.5,.5,-.5,-1.5]){
    if(i<0)g.setLineDash([pitch*2,pitch])
    line(g,-half,i*pitch,half,i*pitch,'#ffce52',width)
   }
   g.setLineDash([])
   if(open&&!clear&&s.weather.lvp)for(let i=-4;i<=4;i++)dot(g,i*half/4,3*pitch,1.7,'#ff425c')
   if(clear)line(g,-half,3*pitch,half,3*pitch,active,2)
  }else line(g,-half,0,half,0,clear?active:s.weather.lvp?'#FB7185':amber,1.8)
  g.restore()
  if(z>.3&&n.runway&&(open||selected)){
   const name=cat?'CAT II/III':n.hold??n.id,w=22+7*(name.length+n.runway.length)
   for(const side of [-1,1]){
    const d=side*(half+14+Math.abs(Math.cos(h))*w/2)
    const x=p.x+d*Math.cos(h)-w/2,y=p.y+d*Math.sin(h)-8
    if(x<3||x+w>c.w-3||y<3||y>c.h-23||avoid.some(t=>x<t.x+t.w&&x+w>t.x&&y<t.y+t.h&&y+20>t.y))continue
    const loc=panel(g,x,y+8,name,'location')
    panel(g,x+loc+2,y+8,n.runway,'runway')
    avoid.push({x,y,w,h:20});break
   }
  }
 }
}
