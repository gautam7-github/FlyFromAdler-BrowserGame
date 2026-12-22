import { lightIntensity } from './lighting'
import { getSolarState, hexRgba, mixHex, type SolarState } from './day-night'
import {crossingDrillGraph} from '../../model/ops/exercise'
import {paintStands,paintStandLabels} from './stands'
import {paintTerminals,paintTerminalLabels} from './terminals'
import {paintPavement,paintGuidance,paintTaxiLabels,paintRunwayLeads} from './taxiways'
import { getAirport, type AirportSurroundings } from '../../model/airports'
import { graphIndex } from '../../model/surface/rails'
import type { Runway, SimState, Point, SurfaceGraph } from '../../model/types'
import type { Preferences } from '../../controller/core'

export type View = 'airport'|'radar'|'weather'
export type Camera = { x:number; y:number; scale:number; cx:number; cy:number; w:number; h:number }
export type Rect = {x:number;y:number;w:number;h:number}
export const TAU=Math.PI*2
export const NM=1852
export const mono="ui-monospace,'SFMono-Regular',Consolas,'Liberation Mono',monospace"
export function project(c:Camera,p:Point){return {x:c.cx+(p.x-c.x)*c.scale,y:c.cy-(p.y-c.y)*c.scale}}
export function world(c:Camera,p:Point){return {x:c.x+(p.x-c.cx)/c.scale,y:c.y-(p.y-c.cy)/c.scale}}
export type Context=CanvasRenderingContext2D
export function line(g:Context,x:number,y:number,X:number,Y:number,color:string,width=1){g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.moveTo(x,y);g.lineTo(X,Y);g.stroke()}
export function ring(g:Context,x:number,y:number,r:number,color:string,width=1){g.strokeStyle=color;g.lineWidth=width;g.beginPath();g.arc(x,y,r,0,TAU);g.stroke()}
export function dot(g:Context,x:number,y:number,r:number,color:string){g.fillStyle=color;g.beginPath();g.arc(x,y,r,0,TAU);g.fill()}
export function text(g:Context,t:string,x:number,y:number,color:string,size=12,align:CanvasTextAlign='center',weight=500){g.fillStyle=color;g.textBaseline='middle';g.font=weight+' '+size+'px '+mono;g.textAlign=align;g.fillText(t,x,y)}
const silhouette=new Path2D('M0 -15 Q2 -14 2 -10 L2 -5 L6 -2 L6 -4 L8 -4 L8 -1 L14 3 L14 5 L2 2 L1.4 9 L5 12 L5 13.5 L0 12 L-5 13.5 L-5 12 L-1.4 9 L-2 2 L-14 5 L-14 3 L-8 -1 L-8 -4 L-6 -4 L-6 -2 L-2 -5 L-2 -10 Q-2 -14 0 -15Z')
const chevron=new Path2D('M0 -9 L7 7 L0 3 L-7 7Z')
export function jet(g:Context,x:number,y:number,angle:number,size:number,color:string,icon=false){
 g.save();g.translate(x,y);g.rotate(angle);const s=size/(icon?18:29);g.scale(s,s);g.fillStyle=color;g.fill(icon?chevron:silhouette);g.restore()
}
type SurroundingsWithHotSpots = AirportSurroundings & {
 hotSpots?: { id: string; x: number; y: number; radiusM: number }[]
}
type BakedLayer = {
 urban: Path2D[]
 water: Path2D[]
 rivers: { path: Path2D; widthM: number }[]
 roads: { path: Path2D; dashedCenter: boolean }[]
}
const cachedLayersByAirport = new Map<string, BakedLayer>()
function resolveSurroundings(airportId: string): SurroundingsWithHotSpots | undefined {
 const mod = getAirport(airportId)
 if (mod.visuals.surroundings) return mod.visuals.surroundings as SurroundingsWithHotSpots
 return undefined
}
function buildPath(pts: number[][], closed: boolean): Path2D {
 const d = pts.map(([x, y], i) => (i === 0 ? 'M' : 'L') + x + ' ' + (-y)).join(' ') + (closed ? 'Z' : '')
 return new Path2D(d)
}
function getSurroundingsLayers(airportId: string): BakedLayer | null {
 const key = airportId.toUpperCase()
 const hit = cachedLayersByAirport.get(key)
 if (hit) return hit
 if (typeof Path2D === 'undefined') return null
 const src = resolveSurroundings(key)
 if (!src) return null
 const baked: BakedLayer = {
  urban: src.urban.map(z => buildPath(z.points, true)),
  water: src.water.map(w => buildPath(w.points, true)),
  rivers: src.rivers.map(r => ({ path: buildPath(r.points, false), widthM: r.widthM })),
  roads: src.roads.map(m => ({ path: buildPath(m.points, false), dashedCenter: m.dashedCenter }))
 }
 cachedLayersByAirport.set(key, baked)
 return baked
}
// Baked airport ENU vector surroundings + SimAirport-style mowed airfield turf.
function baseMap(g:Context,airportId:string,z:number,solar:SolarState,viewSpanNm:number) {
 const layers = getSurroundingsLayers(airportId)
 const d = solar.daylight, df = solar.duskFactor, tac = solar.tacticalDark
 g.lineJoin='round';g.lineCap='round'
 if (layers) {
  // 1. Urban polygons harmonized with solar lighting (low saturation so airfield pops).
  g.fillStyle = tac
   ? '#10161F'
   : mixHex(mixHex('#0f1720', '#6d7569', d), '#2e333c', df * 0.48)
  for (const poly of layers.urban) g.fill(poly)
  // 2. Reservoirs & River Thames
  const waterFill = tac
   ? '#0D1B2A'
   : mixHex(mixHex('#0D1B2A', '#34698a', d), '#2a415b', df * 0.42)
  const waterStroke = tac
   ? '#1B3A57'
   : mixHex(mixHex('#1B3A57', '#264d68', d), '#566175', df * 0.35)
  g.fillStyle=waterFill;g.strokeStyle=waterStroke;g.lineWidth=1/z
  for (const water of layers.water) { g.fill(water); g.stroke(water) }
  for (const river of layers.rivers) {
   g.strokeStyle=waterFill;g.lineWidth=Math.max(river.widthM,2.5/z);g.stroke(river.path)
   g.strokeStyle=waterStroke;g.lineWidth=1/z;g.stroke(river.path)
  }
  // 3. Motorways (M25 / M4 / M4 Spur / A30 / A4): visible when zoom span < 12 NM
  if (viewSpanNm < 12) {
   const roadFill = tac
    ? '#1E293B'
    : mixHex(mixHex('#1E293B', '#4c5660', d), '#313946', df * 0.35)
   const roadDash = tac
    ? '#334155'
    : mixHex(mixHex('#334155', '#d5dde3', d), '#808896', df * 0.32)
   for (const road of layers.roads) {
    g.strokeStyle=roadFill;g.lineWidth=Math.max(road.dashedCenter?14:9,1.5/z);g.setLineDash([]);g.stroke(road.path)
    if (road.dashedCenter) {
     g.strokeStyle=roadDash;g.lineWidth=0.7/z;g.setLineDash([8/z,6/z]);g.stroke(road.path);g.setLineDash([])
    }
   }
  }
 }
 // 4. Airfield turf & alternating mowed grass stripes (drawn strictly behind runways/taxiways/stands).
 if (airportId.toUpperCase() === 'ALDER') {
  const turfBase = tac
   ? '#101b19'
   : mixHex(mixHex('#0b1614', '#4d7340', d), '#354032', df * 0.42)
  const turfStripe = tac
   ? '#13201d'
   : mixHex(mixHex('#0e1c19', '#598249', d), '#3e4838', df * 0.42)
  const turfVerge = tac
   ? '#0d1715'
   : mixHex(mixHex('#091311', '#3f6134', d), '#2c362a', df * 0.40)
  const turfGraded = tac
   ? '#14221f'
   : mixHex(mixHex('#0e1b18', '#567c46', d), '#3b4637', df * 0.40)
  const ditchColor = tac
   ? '#0b1518'
   : mixHex(mixHex('#071012', '#2d4d4b', d), '#1e2b31', df * 0.35)
  const fenceColor = tac
   ? '#25363a'
   : mixHex(mixHex('#192a2e', '#6f8760', d), '#4d5446', df * 0.35)
  // Frames Alder Estuary midfield, Tide Hall, Charter & Heli, East Cargo, and both parallel strips.
  const fx = -3400, fy = -1680, fw = 6800, fh = 3360, fr = 190
  // ── 360° Reclaimed Island Estuary Surroundings ───────────────────────────
  const oceanDeep = tac
   ? '#081520'
   : mixHex(mixHex('#06121d', '#1d5370', d), '#162b40', df * 0.45)
  const oceanMid = tac
   ? '#0b2030'
   : mixHex(mixHex('#091b2b', '#266d8c', d), '#1d374e', df * 0.45)
  const oceanShallow = tac
   ? '#113044'
   : mixHex(mixHex('#0e2738', '#3c94a8', d), '#284a5e', df * 0.42)
  const foamColor = tac
   ? 'rgba(148, 210, 232, 0.16)'
   : d > 0.35
     ? 'rgba(226, 246, 250, 0.34)'
     : 'rgba(148, 198, 224, 0.16)'
  const seawallFill = tac
   ? '#2b343d'
   : mixHex(mixHex('#1c2329', '#7d8489', d), '#41474e', df * 0.38)
  const riprapColor = tac
   ? '#1b242c'
   : mixHex(mixHex('#12181e', '#525a60', d), '#2c3138', df * 0.38)
  const pierDeck = tac
   ? '#313c47'
   : mixHex(mixHex('#1f2830', '#8d9498', d), '#4c5259', df * 0.38)
  // Full 360° ocean expanse surrounding the island in every direction.
  g.fillStyle = oceanDeep
  g.fillRect(-32000, -32000, 64000, 64000)
  // Subtle bathymetric swell/wave contour bands across open estuary.
  g.save()
  g.strokeStyle = tac
   ? 'rgba(120, 178, 210, 0.08)'
   : d > 0.35
     ? 'rgba(198, 234, 244, 0.16)'
     : 'rgba(108, 160, 194, 0.08)'
  g.lineWidth = Math.max(8, 1.0 / z)
  for (let wy = -12000; wy <= 12000; wy += 520) {
   g.beginPath()
   for (let wx = -14000; wx <= 14000; wx += 900) {
    const wave = Math.sin((wx + wy * 0.7) * 0.0009) * 65
    if (wx === -14000) g.moveTo(wx, wy + wave)
    else g.lineTo(wx, wy + wave)
   }
   g.stroke()
  }
  g.restore()
  // Graded shallow-water shelf halos hugging the island perimeter.
  for (const [pad, col] of [
   [620, oceanMid],
   [280, oceanShallow],
  ] as const) {
   g.fillStyle = col
   g.beginPath()
   g.roundRect(fx - pad, fy - pad, fw + pad * 2, fh + pad * 2, fr + pad * 0.65)
   g.fill()
  }
  // White coastal surf / breaker line along the outer seawall.
  g.strokeStyle = foamColor
  g.lineWidth = Math.max(26, 2.2 / z)
  g.setLineDash([120, 80])
  g.beginPath()
  g.roundRect(fx - 132, fy - 132, fw + 264, fh + 264, fr + 90)
  g.stroke()
  g.setLineDash([])
  // Offshore rock breakwater barrier protecting the northern estuary edge.
  g.strokeStyle = riprapColor
  g.lineWidth = 42
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(fx - 260, fy - 340)
  g.lineTo(fx + fw + 260, fy - 340)
  g.stroke()
  // South coastal road & rail causeway bridge connecting island south to mainland.
  const bridgeX = -180, bridgeW = 240
  g.fillStyle = seawallFill
  g.fillRect(bridgeX, fy + fh - 12, bridgeW, 18000)
  g.strokeStyle = riprapColor
  g.lineWidth = Math.max(10, 1.4 / z)
  g.strokeRect(bridgeX, fy + fh - 12, bridgeW, 18000)
  // Bridge pier caps & center road divider along the causeway.
  g.fillStyle = pierDeck
  for (let by = fy + fh + 240; by < 14000; by += 420) {
   g.fillRect(bridgeX - 24, by, bridgeW + 48, 28)
  }
  g.strokeStyle = tac ? 'rgba(203, 213, 225, 0.25)' : 'rgba(241, 245, 249, 0.55)'
  g.lineWidth = Math.max(3, 0.9 / z)
  g.setLineDash([45, 35])
  g.beginPath()
  g.moveTo(bridgeX + bridgeW * 0.35, fy + fh)
  g.lineTo(bridgeX + bridgeW * 0.35, 16000)
  g.stroke()
  g.setLineDash([])
  // Approach-light piers jutting over open water at both ends of North (08L/26R) and South (08R/26L) strips.
  for (const ry of [-1300, 1200]) {
   // West pier (08L/08R) & East pier (26R/26L)
   for (const [px, pw] of [
    [fx - 760, 790],
    [fx + fw - 30, 790],
   ] as const) {
    g.fillStyle = riprapColor
    for (let x = px + 60; x < px + pw - 20; x += 120) {
     g.fillRect(x, ry - 48, 18, 96)
    }
    g.fillStyle = pierDeck
    g.fillRect(px, ry - 20, pw, 40)
   }
  }
  // Offshore navigation channel buoys framing east/west water approaches.
  for (const [bx, by, col] of [
   [fx - 1050, -1620, '#ef4444'],
   [fx - 1050, 1520, '#22c55e'],
   [fx + fw + 1050, -1620, '#22c55e'],
   [fx + fw + 1050, 1520, '#ef4444'],
  ] as const) {
   g.fillStyle = col
   g.beginPath()
   g.arc(bx, by, Math.max(18, 3.2 / z), 0, TAU)
   g.fill()
   ring(g, bx, by, Math.max(34, 6 / z), foamColor, Math.max(4, 1 / z))
  }
  // Riprap armor-stone & concrete seawall apron framing the reclaimed island.
  g.fillStyle = riprapColor
  g.beginPath()
  g.roundRect(fx - 90, fy - 90, fw + 180, fh + 180, fr + 64)
  g.fill()
  g.fillStyle = seawallFill
  g.beginPath()
  g.roundRect(fx - 38, fy - 38, fw + 76, fh + 76, fr + 28)
  g.fill()
  // ── Island Turf & Alternating Mowed Grass Stripes ─────────────────────────
  g.save()
  g.beginPath()
  g.roundRect(fx, fy, fw, fh, fr)
  g.fillStyle = turfBase
  g.fill()
  g.clip()
  // Alternating E-W mowing bands aligned with Runways 08L/26R and 08R/26L.
  const stripeH = 44
  g.fillStyle = turfStripe
  for (let y = fy; y < fy + fh; y += stripeH * 2) {
   g.fillRect(fx, y, fw, stripeH)
  }
  // Subtle graded grass clear-zone strips flanking both runways.
  g.fillStyle = turfGraded
  g.fillRect(-1980, -736, 3960, 152)
  g.fillRect(-1980, 584, 3960, 152)
  // Infield grass verges and drainage swales between runways and taxiways.
  g.fillStyle = turfVerge
  g.fillRect(-1860, -616, 3720, 108)
  g.fillRect(-1860, 508, 3720, 108)
  g.fillRect(-1750, 712, 3500, 74)
  g.strokeStyle = ditchColor
  g.lineWidth = Math.max(4, 1.1 / z)
  for (const dy of [-562, 562, 749]) {
   g.beginPath()
   g.moveTo(-1780, dy)
   g.lineTo(1780, dy)
   g.stroke()
  }
  // Soft landscaped dark-green border framing the airfield perimeter fence.
  g.strokeStyle = turfVerge
  g.lineWidth = 48
  g.beginPath()
  g.roundRect(fx, fy, fw, fh, fr)
  g.stroke()
  g.restore()
  // Crisp outer perimeter fence line.
  g.strokeStyle = fenceColor
  g.lineWidth = Math.max(2, 1.4 / z)
  g.beginPath()
  g.roundRect(fx, fy, fw, fh, fr)
  g.stroke()
 }
}
function paintSurroundingsLabels(g:Context,airportId:string,c:Camera,viewSpanNm:number,solar?:SolarState) {
 if (viewSpanNm <= 1.5) return
 const src = resolveSurroundings(airportId)
 if (!src?.labels?.length) return
 const d = solar && !solar.tacticalDark ? solar.daylight : 0
 const airportInk = mixHex('#94a3b8', '#eef4ea', d * 0.8)
 const townInk = mixHex('#475569', '#dbe5d6', d * 0.78)
 g.save()
 for (const lbl of src.labels) {
  const pt=project(c,{x:lbl.x,y:lbl.y})
  if (pt.x<-50||pt.x>c.w+50||pt.y<-20||pt.y>c.h+20) continue
  if (lbl.kind === 'airport') {
   g.globalAlpha=0.78
   g.strokeStyle=mixHex('#64748b', '#cbd8c8', d * 0.65);g.lineWidth=1.1
   g.beginPath();g.moveTo(pt.x,pt.y-5);g.lineTo(pt.x+5,pt.y);g.lineTo(pt.x,pt.y+5);g.lineTo(pt.x-5,pt.y);g.closePath();g.stroke()
   text(g,lbl.text,pt.x,pt.y-12,airportInk,9,'center',600)
  } else {
   g.globalAlpha=viewSpanNm<=4?0.48:0.58
   text(g,lbl.text,pt.x,pt.y,townInk,9,'center',600)
  }
 }
 g.restore()
}
function paintIcaoHotSpots(g:Context,airportId:string,c:Camera,viewSpanNm:number) {
 // Micro zoom tier (< 1.5 NM span): render ICAO Hot Spots amber caution overlays
 if (viewSpanNm > 1.5) return
 const src = resolveSurroundings(airportId)
 if (!src?.hotSpots?.length) return
 g.save()
 for (const hs of src.hotSpots) {
  const pt=project(c,{x:hs.x,y:hs.y})
  const r=hs.radiusM*c.scale
  if (pt.x+r<0||pt.x-r>c.w||pt.y+r<0||pt.y-r>c.h) continue
  g.fillStyle='rgba(245, 196, 81, 0.09)'
  g.beginPath();g.arc(pt.x,pt.y,r,0,TAU);g.fill()
  g.setLineDash([5,4]);ring(g,pt.x,pt.y,r,'rgba(245, 196, 81, 0.58)',1.1);g.setLineDash([])
  text(g,hs.id,pt.x,pt.y-r-8,'#f5c451',9.5,'center',700)
 }
 g.restore()
}
export const surface=(s:SimState)=>graphIndex(crossingDrillGraph(getAirport(s.airport).data.graph as SurfaceGraph,!!s.options.conditionalDrill))

function runway(g:Context,r:Runway,z:number,solar:SolarState,radar:boolean,us:boolean,prefs:Preferences){
 const dark=r.active==='CLOSED',L=r.length,W=Math.max(r.width,(radar?1.5:5)/z)
 const d=solar.daylight,glow=solar.tacticalDark?0.35:solar.nightFactor,tac=solar.tacticalDark
 g.save();g.translate(r.start.x,-r.start.y);g.rotate(r.heading-Math.PI/2);g.lineCap='butt'
 if(!dark){
  const approachColor=radar?'#5489ac':tac?'#688596':mixHex('#6a879a','#e2eee0',d*0.65)
  g.setLineDash([Math.max(28,5/z),Math.max(24,5/z)])
  line(g,-NM*15,0,0,0,approachColor,1/z);g.setLineDash([])
  for(let i=1;i<=15;i++){const x=r.displaced-i*NM;const span=(i%5?4:8)/z;line(g,x,-span,x,span,approachColor,1/z)}
 }
 if(radar){line(g,0,0,L,0,dark?'#344857':'#9db8c8',W);g.restore();return}
 const asphalt=dark
  ? (tac?'#273440':mixHex('#222d37','#3c464f',d))
  : (tac?'#202c35':mixHex('#1a232b','#2a3138',d))
 const shoulder=dark
  ? (tac?'#475a68':mixHex('#3f5160','#6d7982',d))
  : (tac?'#a4b6c2':mixHex('#8fa2b0','#bcc8ce',d))
 g.fillStyle=asphalt;g.fillRect(0,-W/2,L,W)
 g.strokeStyle=shoulder;g.lineWidth=.9/z;g.strokeRect(0,-W/2,L,W)
 if(dark){
  for(let i=50;i<L;i+=420){line(g,i,-W*.27,i+25,W*.27,'#667166',1/z);line(g,i,W*.27,i+25,-W*.27,'#667166',1/z)}
 }else{
  const lights=mixHex('#dbe4e8','#f5fbe2',glow)
  const stripeWhite=tac?'#E2E8F0':mixHex('#dde6ec','#f4f7f9',d)
  g.setLineDash([Math.max(30,6/z),Math.max(18,4/z)]);line(g,r.displaced+100,0,L-72,0,stripeWhite,1/z);g.setLineDash([])
  for(const start of [true,false]){
   g.save();if(!start){g.translate(L,0);g.rotate(Math.PI)}
   const t=start?r.displaced:10
   for(let i=-4;i<4;i++){g.fillStyle=stripeWhite;g.fillRect(t+6,(i+.1)*W/9,38,W*.073)}
   for(let k=0;k<3;k++)for(const side of [-1,1]){g.fillStyle=mixHex('#b9c4c2','#d5dcdf',d);g.fillRect(t+185+162*k,side*W*.31,49,side*W*.098)}
   for(let x=21;x<t-45;x+=64){line(g,x,-W*.2,x+18,0,'#b2bdb7',1/z);line(g,x,W*.2,x+18,0,'#b2bdb7',1/z)}
   line(g,t,-W/2,t,W/2,start?'#34D399':'#FB7185',2/z)
   if(z>.18){g.save();g.translate(t+82,0);g.rotate(Math.PI/2);text(g,start?r.id:r.reciprocal,0,0,'#f4f5ef',Math.min(24,W*.48),'center',700);g.restore()}
   g.restore()
  }
  const edge=lightIntensity(prefs.runwayLights),als=lightIntensity(prefs.approachLights),papi=lightIntensity(prefs.papiLights)
  const edgeScale=1+0.5*glow,alsScale=1.25+0.42*glow
  g.save();g.globalAlpha*=edge.alpha*(0.72+0.28*glow)
  for(let i=0;i<L;i+=57)for(const side of [-1,1]){
   if(glow>.42)dot(g,i,side*W*.57,edge.size*edgeScale*1.9/z,hexRgba('#f5fbe2',0.16*glow))
   dot(g,i,side*W*.57,edge.size*edgeScale/z,lights)
  }
  if(z>.13)for(let i=90;i<Math.min(L*.45,900);i+=45)for(const side of [-1,1]){
   dot(g,r.displaced+i,side*W*.21,edge.size*(0.8+0.45*glow)/z,'#fffbdf')
  }
  g.restore();g.save();g.globalAlpha*=als.alpha*(0.75+0.25*glow)
  const alsColor=mixHex('#b7b097','#f8e5be',glow)
  if(!us||r.id.startsWith('28')||r.id.startsWith('10'))for(let i=1;i<19;i++){
   const x=r.displaced-i*37;line(g,x,-(i%5?8:55),x,i%5?8:55,alsColor,als.size*alsScale/z)
  }
  for(const side of [-1,1]){
   if(glow>.35)dot(g,r.displaced,side*W*.74,als.size*(2.4+glow*1.2)/z,hexRgba('#fff3c4',0.2*glow))
   dot(g,r.displaced,side*W*.74,als.size*(1.65+0.85*glow)/z,'#fff8db')
  }
  g.restore();g.save();g.globalAlpha*=papi.alpha
  for(let i=0;i<4;i++){
   const pCol=i<2?'#ff706b':'#fff8eb'
   if(glow>.35)dot(g,r.displaced+300+i*12,W*.96,2.8*papi.size/z,hexRgba(pCol,0.22*glow))
   dot(g,r.displaced+300+i*12,W*.96,1.65*papi.size/z,pCol)
  }
  g.restore()
 }
 g.restore()
}

export function paintBase(g:Context,s:SimState,c:Camera,prefs:Preferences,view:View,mini:boolean,preview:boolean){
 const us=getAirport(s.airport).meta.phraseology==='FAA',radar=mini||view!=='airport'||c.scale<.06
 const solar=getSolarState(s.zulu,prefs.theme)
 const z=c.scale,ox=c.cx-c.x*z,oy=c.cy+c.y*z,viewSpanNm=c.w/(Math.max(z,1e-4)*NM)
 g.fillStyle=solar.backdrop;g.fillRect(0,0,c.w,c.h)
 if(!mini){
  g.save();g.translate(ox,oy);g.scale(z,z);if(radar)g.globalAlpha=.68;baseMap(g,s.airport,z,solar,viewSpanNm);g.restore()
  paintSurroundingsLabels(g,s.airport,c,viewSpanNm,solar)
  const gr=z*(radar?5*NM:500)
  const gridCol=solar.tacticalDark?'#293e502f':hexRgba(mixHex('#293e50','#e4efe0',solar.daylight),0.13)
  for(let i=(ox%gr+gr)%gr;i<c.w;i+=gr)line(g,i,0,i,c.h,gridCol,.7)
  for(let i=(oy%gr+gr)%gr;i<c.h;i+=gr)line(g,0,i,c.w,i,gridCol,.7)
 }
 const ringColor=radar?'#344d60':solar.tacticalDark?'#3e5568':hexRgba(mixHex('#3e5568','#dbe8d5',solar.daylight),0.45)
 const tickColor=solar.tacticalDark?'#486478':hexRgba(mixHex('#486478','#dce8d6',solar.daylight),0.55)
 const ringLabelColor=solar.tacticalDark?'#8aa4b8':mixHex('#8aa4b8','#e8f1e4',solar.daylight*0.85)
 for(const n of radar?[3,6,9,12,15]:[.5,1,1.5,2,3,4]){
  const radius=n*NM*z
  if(radius<8||radius>Math.hypot(c.w,c.h)*1.5)continue
  g.setLineDash(radar?[]:[5,5]);ring(g,ox,oy,radius,ringColor,.9);g.setLineDash([])
  if(!mini&&radius>32){text(g,n+' NM',ox+radius*.69,oy+radius*.724,ringLabelColor,11);if(n===1||n===15)for(let i=0;i<120;i++){const t=i*TAU/120,l=i%5===0?8:3;line(g,ox+Math.cos(t)*radius,oy+Math.sin(t)*radius,ox+Math.cos(t)*(radius-l),oy+Math.sin(t)*(radius-l),tickColor,.85)}}
 }
 g.save();g.translate(ox,oy);g.scale(z,z)
 const idx=surface(s)
 if(!radar){
  paintPavement(g,c,s,idx,prefs,solar)
  paintStands(g,c,s,idx,prefs,solar)
  paintTerminals(g,c,s,idx,prefs,solar)
  paintGuidance(g,c,s,idx,prefs,solar)
 }
 for(const r of s.runways){
  const rail=idx.strips.get(r.id)
  if(!rail?.length)continue
  const start=idx.nodes.get(rail[0].edge.source)!,end=idx.nodes.get(rail[rail.length-1].edge.target)!
  // Collinear RUNWAY chains use a single unbroken stroke and marking pattern.
  const length=rail[rail.length-1].end,heading=Math.atan2(end.x-start.x,end.y-start.y)
  runway(g,{...r,start,end,length,heading},z,solar,radar,us,prefs)
 }
 if(!radar)paintRunwayLeads(g,c,idx,prefs)
 g.restore()
 if(!radar){
  if(s.weather.lvp){g.fillStyle='#a9bdc219';g.fillRect(0,0,c.w,c.h)}
  paintIcaoHotSpots(g,s.airport,c,viewSpanNm)
  paintTaxiLabels(g,c,idx,prefs)
  paintTerminalLabels(g,c,idx,prefs,s.airport,solar)
  paintStandLabels(g,c,s,idx,prefs,solar)
 }
 if(preview&&!mini){
  const x=c.w-44,y=50
  ring(g,x,y,18,'#49617a');text(g,'N',x,y-27,'#c2d2dc',11)
  for(let i=0;i<4;i++){const a=i*TAU/4;line(g,x+14*Math.sin(a),y+14*Math.cos(a),x+22*Math.sin(a),y+22*Math.cos(a),'#5b7486')}
  line(g,x,y+7,x,y-8,'#c0d0de',1.5);line(g,x-4,y-2,x,y-8,'#c0d0de');line(g,x+4,y-2,x,y-8,'#c0d0de')
 }
}

