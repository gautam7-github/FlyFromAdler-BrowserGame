import { lightIntensity } from './lighting'
import { getSolarState, mixHex, type SolarState } from './day-night'
import { ADLER_SURFACE_MATERIALS } from '../../model/airports/adler/visuals/surfaceMaterials'
import {catHoldSetback} from '../../model/surface/ramp'
// Physical art is derived from the directed rails but never grants authority.
import type {GraphEdge,Point,SimState} from '../../model/types'
import type {SurfaceIndex} from '../../model/surface/rails'
import type {Preferences} from '../../controller/core'
import {project,line,dot,text,ring,type Context,type Camera,type Rect} from './map'
import {drawClosureSymbol} from './map-symbols'
import {drawSvgAsset,warmSvgAssets} from './svg-atlas'

let taxiSignsWarmed=false
function ensureTaxiSignsWarmed(){
 if(taxiSignsWarmed)return
 taxiSignsWarmed=true
 warmSvgAssets([
  'runways-taxiways/sign-rwy-08l',
  'runways-taxiways/sign-rwy-08r',
  'runways-taxiways/sign-rwy-26l',
  'runways-taxiways/sign-rwy-26r',
 ])
}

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
 const d=st.daylight,tac=st.tacticalDark
 const wet=s.weather.surface!=='DRY'
 const twyMat=ADLER_SURFACE_MATERIALS.find(m=>m.id==='TAXI_TOP_COURSE')!
 const apronMat=ADLER_SURFACE_MATERIALS.find(m=>m.id==='APRON_CONCRETE')!
 const road=tac
  ? (wet?'#26323d':'#303e4b')
  : mixHex(twyMat.nightHex,wet?'#29313a':twyMat.dayHex,d)
 const concrete=tac
  ? (wet?'#2e3c48':'#394754')
  : mixHex(apronMat.nightHex,wet?'#313942':apronMat.dayHex,d)
 const shoulderOuter=tac?'#141e27':mixHex('#121a21','#222930',d)
 const shoulderMid=tac?'#22303c':mixHex('#1a232b','#374049',d)
 const shoulderInner=tac?'#1a2630':mixHex('#161e26','#283038',d)
 const edge=tac?'#d9b96a':mixHex('#a89a56','#f4c94e',d)
 const crownOuter=tac?(wet?'#242f36':'#2c363e'):mixHex('#1c242b',wet?'#222a32':'#29313a',d)
 const crownRamp=tac?'#323f4b':mixHex('#232c34',wet?'#2d353e':'#363f48',d)
 g.save();g.lineJoin=g.lineCap='round'
 // Slate-charcoal jointed concrete midfield apron districts for ADLER (encloses FUEL-FARM east to +2240; no redundant de-ice box over LR_E).
 if((s.airport??'').toUpperCase()==='ADLER'){
  const ax=-3020,ay=-860,aw=5280,ah=1620,ar=26
  g.fillStyle=tac?'#1d2730':mixHex(apronMat.nightHex,wet?'#303840':apronMat.dayHex,d)
  g.beginPath();g.roundRect(ax,ay,aw,ah,ar);g.fill()
  if(z>0.2){
   g.strokeStyle=tac?'rgba(120,148,172,0.10)':'rgba(215,224,232,0.08)'
   g.lineWidth=Math.max(0.5,0.7/Math.min(2,z))
   g.beginPath()
   for(let x=ax+80;x<ax+aw;x+=80){g.moveTo(x,ay);g.lineTo(x,ay+ah)}
   for(let y=ay+80;y<ay+ah;y+=80){g.moveTo(ax,y);g.lineTo(ax+aw,y)}
   g.stroke()
  }
  g.strokeStyle=edge;g.lineWidth=Math.max(1.2,1.6/z)
  g.beginPath();g.roundRect(ax+4,ay+4,aw-8,ah-8,ar-4);g.stroke()
  // West de-ice extension wing projecting west of main apron (lead-in, stop line, blast chevron, drains, booth & glycol totes)
  g.fillStyle=tac?'#1a242d':mixHex(apronMat.nightHex,wet?'#2e363e':'#363f48',d)
  g.fillRect(-3150,-710,134,200)
  g.strokeStyle=edge;g.lineWidth=Math.max(1.1,1.4/z)
  g.beginPath();g.moveTo(-3020,-710);g.lineTo(-3150,-710);g.lineTo(-3150,-510);g.lineTo(-3020,-510);g.stroke()
  if(z>.2){
   // Lead-in centerlines + hold/stop bars + glycol retention drain grates + blast chevrons
   for(const dy of [-650,-570]){
    line(g,-3024,dy,-3134,dy,'#f5cb58',Math.max(0.9,1.2/z))
    line(g,-3118,dy-18,-3118,dy+18,'#ef4444',Math.max(1,1.5/z))
    g.strokeStyle='#f5cb58';g.lineWidth=Math.max(0.8,1.1/z)
    g.beginPath();g.moveTo(-3142,dy-14);g.lineTo(-3132,dy);g.lineTo(-3142,dy+14);g.stroke()
   }
   drawSvgAsset(g,'stands/apron-drain-grate',-3086,-610,104,4,{zoom:z})
   drawSvgAsset(g,'buildings/deice-control-booth',-3132,-688,16,12,{zoom:z})
   drawSvgAsset(g,'ground-equipment/deice-fluid-tote',-3100,-692,8,8,{zoom:z})
   drawSvgAsset(g,'ground-equipment/deice-fluid-tote',-3088,-692,8,8,{zoom:z})
  }
  // Isolated security stand (ICAO §3.14 >= 100 m clear of buildings/fuel mains) & acoustic run-up blast pen
  g.fillStyle=tac?'#1a242d':mixHex(apronMat.nightHex,wet?'#2e363e':'#363f48',d)
  g.fillRect(2128,-560,84,84)
  g.strokeStyle='#ef4444';g.lineWidth=Math.max(0.9,1.2/z);g.setLineDash([5,4])
  g.strokeRect(2132,-556,76,76);g.setLineDash([])
  if(z>.22){
   text(g,'ISO',2170,-518,'#fca5a5',Math.max(8,10/Math.min(1.5,z)),'center',700)
  }
  // Acoustic U-shaped jet-blast run-up pen east of cargo ramp
  g.fillStyle=tac?'#1a242d':mixHex(apronMat.nightHex,wet?'#2e363e':'#363f48',d)
  g.fillRect(2128,-320,90,90)
  g.strokeStyle='#94a3b8';g.lineWidth=Math.max(1.8,2.6/z)
  g.beginPath();g.moveTo(2132,-234);g.lineTo(2214,-234);g.lineTo(2214,-316);g.lineTo(2132,-316);g.stroke()
  if(z>.22){
   line(g,2132,-275,2200,-275,'#f5cb58',Math.max(0.8,1.1/z))
   text(g,'RUN-UP',2172,-298,'#cbd5e1',Math.max(7.5,9/Math.min(1.5,z)),'center',700)
  }
 }
 function coat(w:number,color:string,other=color,broken=false){
  g.strokeStyle=color;g.lineWidth=Math.max(w,3/z);g.stroke(lane)
  if(broken){g.setLineDash([6,5]);g.lineCap='butt'}
  g.strokeStyle=other;g.lineWidth=Math.max(w-8,2.5/z);g.stroke(ramp)
  if(broken){g.setLineDash([]);g.lineCap='round'}
 }
 coat(44,shoulderOuter);coat(42,shoulderMid);coat(36,shoulderInner)
 coat(34,road,concrete)
 if(z>.38&&prefs.taxi){
  coat(32,edge,edge,false);coat(31.1,road,concrete)
  if(z>.9){coat(30.2,edge,edge,false);coat(29.3,road,concrete)}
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
 const w=10+name.length*7
 if(kind==='runway'){
  const key='runways-taxiways/sign-rwy-'+name.toLowerCase()
  if((name==='08L'||name==='08R'||name==='26L'||name==='26R')&&drawSvgAsset(g,key,x+w/2,y,w+4,18,{zoom:1.5})){
   return w
  }
 }
 const bg=kind==='runway'?'#b9293e':kind==='direction'?'#f3c959':'#101616'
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
 ensureTaxiSignsWarmed()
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
  if(z>.34){
   const pitch=Math.max(1.85,z*.88),width=pitch*.55
   g.fillStyle='#101617';g.fillRect(-half,-2.25*pitch,half*2,4.5*pitch)
   for(const i of [1.5,.5,-.5,-1.5]){
    if(i<0)g.setLineDash([pitch*2,pitch])
    line(g,-half,i*pitch,half,i*pitch,'#ffce52',width)
   }
   g.setLineDash([])
   // Red stop bar lights in LVP or whenever the guarded runway is occupied/LUAW/closed.
   const rwyBusy=s.runways.some(r=>(r.id===n.runway||r.reciprocal===n.runway)&&(r.status==='OCCUPIED'||r.status==='LUAW'||r.status==='CLOSED'))
   if(open&&!clear&&(s.weather.lvp||rwyBusy))for(let i=-4;i<=4;i++)dot(g,i*half/4,3*pitch,1.7,'#ff425c')
   if(clear)line(g,-half,3*pitch,half,3*pitch,active,2)
   if(open&&z>.42){
    g.fillStyle='#991b1b'
    g.fillRect(-half,3.8*pitch,half*2,pitch*1.15)
    g.strokeStyle='#f8fafc'
    g.lineWidth=Math.max(0.5,pitch*0.18)
    g.strokeRect(-half+0.4,3.8*pitch+0.2,half*2-0.8,pitch*1.15-0.4)
   }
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
