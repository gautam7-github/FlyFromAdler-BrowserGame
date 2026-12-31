import { lightIntensity } from './lighting'
import { getSolarState, hexRgba, mixHex, type SolarState } from './day-night'
import { paintEstuaryWaterAndCoast, paintIslandNatureAndGround, paintRiprapRocks } from './island-nature'
import {crossingDrillGraph} from '../../model/ops/exercise'
import {paintStands,paintStandLabels} from './stands'
import {paintTerminals,paintTerminalLabels} from './terminals'
import {paintPavement,paintGuidance,paintTaxiLabels,paintRunwayLeads} from './taxiways'
import { getAirport, type AirportSurroundings } from '../../model/airports'
import { ADLER_ROOF_ACCENTS, ADLER_SURFACE_MATERIALS } from '../../model/airports/adler/visuals/surfaceMaterials'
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
export function radarPlotterPalette(contrast: boolean) {
 if (contrast) {
  return {
   backdrop: '#FFFFFF',
   land: '#EFEFEB',
   island: '#FFFFFF',
   islandEdge: '#1C2229',
   water: '#DCE7F0',
   waterEdge: '#3E5F78',
   road: '#94A3B8',
   grid: 'rgba(20, 20, 19, 0.14)',
   centerline: '#1C2229',
   tick: '#1C2229',
   label: '#000000',
   rwyActive: '#000000',
   rwyClosed: '#737373',
   arc: 'rgba(20, 20, 19, 0.22)',
   causeway: '#64748B',
  }
 }
 return {
  backdrop: '#EDF0F2',
  land: '#E2E3DC',
  island: '#EAECE6',
  islandEdge: '#9BA7AE',
  water: '#CFD9E0',
  waterEdge: '#9EB1BE',
  road: '#C5C9C1',
  grid: 'rgba(93, 114, 128, 0.16)',
  centerline: '#5D7280',
  tick: '#435563',
  label: '#334155',
  rwyActive: '#1E242B',
  rwyClosed: '#9CA3AF',
  arc: 'rgba(93, 114, 128, 0.22)',
  causeway: '#B3BAC0',
 }
}

function baseMap(g:Context,airportId:string,z:number,solar:SolarState,viewSpanNm:number,radarPlot?:ReturnType<typeof radarPlotterPalette>) {
 const layers = getSurroundingsLayers(airportId)
 const d = solar.daylight, df = solar.duskFactor, tac = solar.tacticalDark
 g.lineJoin='round';g.lineCap='round'
 if (layers) {
  // 1. Urban polygons harmonized with solar lighting (low saturation so airfield pops).
  g.fillStyle = radarPlot
   ? radarPlot.land
   : tac
    ? '#10161F'
    : mixHex(mixHex('#0f1720', '#6d7569', d), '#2e333c', df * 0.48)
  for (const poly of layers.urban) g.fill(poly)
  // 2. Reservoirs & River Thames
  const waterFill = radarPlot
   ? radarPlot.water
   : tac
    ? '#0D1B2A'
    : mixHex(mixHex('#0D1B2A', '#34698a', d), '#2a415b', df * 0.42)
  const waterStroke = radarPlot
   ? radarPlot.waterEdge
   : tac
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
   const roadFill = radarPlot
    ? radarPlot.road
    : tac
     ? '#1E293B'
     : mixHex(mixHex('#1E293B', '#4c5660', d), '#313946', df * 0.35)
   const roadDash = tac
    ? '#334155'
    : mixHex(mixHex('#334155', '#d5dde3', d), '#808896', df * 0.32)
   for (const road of layers.roads) {
    g.strokeStyle=roadFill;g.lineWidth=Math.max(road.dashedCenter?14:9,1.5/z);g.setLineDash([]);g.stroke(road.path)
    if (!radarPlot && road.dashedCenter) {
     g.strokeStyle=roadDash;g.lineWidth=0.7/z;g.setLineDash([8/z,6/z]);g.stroke(road.path);g.setLineDash([])
    }
   }
  }
 }
 // 4. Airfield turf — natural Airport CEO olive-sage ground on reclaimed island framing Tide Hall & East Logistics.
 if (airportId.toUpperCase() === 'ADLER') {
  const fx = -3520, fy = -1700, fw = 7160, fh = 4200, fr = 190
  if (radarPlot) {
   // High-key printed chart island plate: coastal shelf halo + flat stone fill + crisp coastline.
   g.fillStyle = radarPlot.water
   g.beginPath()
   g.roundRect(fx - 420, fy - 420, fw + 840, fh + 840, fr + 360)
   g.fill()
   g.fillStyle = radarPlot.causeway
   g.fillRect(-415, fy + fh - 12, 240, 18000)
   g.fillStyle = radarPlot.island
   g.strokeStyle = radarPlot.islandEdge
   g.lineWidth = Math.max(12, 1.1 / z)
   g.beginPath()
   g.roundRect(fx, fy, fw, fh, fr)
   g.fill()
   g.stroke()
   return
  }
  const turfBase = tac
   ? '#111c19'
   : mixHex(mixHex('#0c1713', ADLER_ROOF_ACCENTS.turfBaseDay, d), '#394233', df * 0.40)
  const turfVerge = tac
   ? '#0d1715'
   : mixHex(mixHex('#091311', ADLER_ROOF_ACCENTS.turfShadowDay, d), '#2d3528', df * 0.38)
  const turfGraded = tac
   ? '#15231f'
   : mixHex(mixHex('#0e1b18', ADLER_ROOF_ACCENTS.turfMutedDay, d), '#343d2f', df * 0.38)
  const fenceColor = tac
   ? '#25363a'
   : mixHex(mixHex('#1a282c', '#737f69', d), '#4f5547', df * 0.34)
  // Covers both 3800 m runways, midfield Piers A/B/C, Tide Hall (+1690..+2060), PUBLIC_CURB_DEP (+2120),
  // East Logistics (+2685..+3060), and CARGO_SE_APPROACH (+3400/+2180).
  // ── 360° Reclaimed Island Estuary Surroundings ───────────────────────────
  const seawallFill = tac
   ? '#2b343d'
   : mixHex(mixHex('#1c2329', '#7d8489', d), '#41474e', df * 0.38)
  const riprapColor = tac
   ? '#1b242c'
   : mixHex(mixHex('#12181e', '#525a60', d), '#2c3138', df * 0.38)
  const pierDeck = tac
   ? '#313c47'
   : mixHex(mixHex('#1f2830', '#8d9498', d), '#4c5259', df * 0.38)
  const foamColor = tac
   ? 'rgba(148, 210, 232, 0.16)'
   : d > 0.35
     ? 'rgba(226, 246, 250, 0.34)'
     : 'rgba(148, 198, 224, 0.16)'
  paintEstuaryWaterAndCoast(g, fx, fy, fw, fh, fr, z, solar)
  // Offshore rock breakwater barrier protecting the northern estuary edge.
  g.strokeStyle = riprapColor
  g.lineWidth = 42
  g.lineCap = 'round'
  g.beginPath()
  g.moveTo(fx - 260, fy - 340)
  g.lineTo(fx + fw + 260, fy - 340)
  g.stroke()
  // South coastal road & rail causeway bridge connecting Tide Hall directly south to mainland.
  const bridgeX = -415, bridgeW = 240
  g.fillStyle = seawallFill
  g.fillRect(bridgeX, fy + fh - 12, bridgeW, 18000)
  g.strokeStyle = riprapColor
  g.lineWidth = Math.max(10, 1.4 / z)
  g.strokeRect(bridgeX, fy + fh - 12, bridgeW, 18000)
  g.fillStyle = pierDeck
  for (let by = fy + fh + 240; by < 14000; by += 420) {
   g.fillRect(bridgeX - 24, by, bridgeW + 48, 28)
  }
  g.strokeStyle = tac ? 'rgba(203, 213, 225, 0.25)' : 'rgba(241, 245, 249, 0.55)'
  g.lineWidth = Math.max(3, 0.9 / z)
  g.setLineDash([45, 35])
  g.beginPath()
  g.moveTo(bridgeX + bridgeW * 0.5, fy + fh)
  g.lineTo(bridgeX + bridgeW * 0.5, 16000)
  g.stroke()
  g.setLineDash([])
  // Approach-light piers anchored directly onto ADLER runway ends (08L/08R west over water; east rails stay over turf).
  for (const ry of [-1300, 1200]) {
   const westPierStart = fx - 640
   const westPierEnd = -2800
   g.fillStyle = riprapColor
   for (let x = westPierStart + 50; x < fx - 20; x += 110) {
    g.fillRect(x, ry - 48, 18, 96)
   }
   g.fillStyle = pierDeck
   g.fillRect(westPierStart, ry - 20, fx + 36 - westPierStart, 40)
   g.fillStyle = hexRgba(pierDeck, 0.55)
   g.fillRect(fx, ry - 14, westPierEnd - fx, 28)
   // East flush concrete lighting rail extending 780 m beyond 26R/26L threshold inside east turf.
   g.fillStyle = hexRgba(pierDeck, 0.45)
   g.fillRect(1000, ry - 12, 780, 24)
  }
  // Offshore navigation channel buoys framing east/west water approaches.
  for (const [bx, by, col] of [
   [fx - 960, -1620, '#ef4444'],
   [fx - 960, 1520, '#22c55e'],
   [fx + fw + 620, -1620, '#22c55e'],
   [fx + fw + 620, 1520, '#ef4444'],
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
  paintRiprapRocks(g, fx, fy, fw, fh, solar)
  g.fillStyle = seawallFill
  g.beginPath()
  g.roundRect(fx - 38, fy - 38, fw + 76, fh + 76, fr + 28)
  g.fill()
  // ── Island Turf (Natural Olive-Sage Mottled Ground) ───────────────────────
  g.save()
  g.beginPath()
  g.roundRect(fx, fy, fw, fh, fr)
  g.fillStyle = turfBase
  g.fill()
  g.clip()
  // Subtle organic turf grain patches (zero mowing-stripe cartoon banding).
  paintIslandNatureAndGround(g, fx, fy, fw, fh, solar)
  // Runway-aligned graded RSA turf strips strictly flanking 08L/26R (y=-1300) and 08R/26L (y=+1200).
  g.fillStyle = turfGraded
  for (const ry of [-1300, 1200]) {
   g.fillRect(-3060, ry - 115, 4320, 230)
   g.strokeStyle = hexRgba(turfVerge, 0.55)
   g.lineWidth = Math.max(3, 1.0 / z)
   g.strokeRect(-3060, ry - 115, 4320, 230)
  }
  // Soft landscaped olive-shadow border framing the airfield perimeter fence.
  g.strokeStyle = turfVerge
  g.lineWidth = 42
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
 // Surroundings place names are high-zoom context only; never ghost labels at the default field view.
 if (viewSpanNm > 1.5) return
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

function runway(g:Context,r:Runway,z:number,solar:SolarState,radar:boolean,_us:boolean,prefs:Preferences,recipDisplaced=10,radarPlot?:ReturnType<typeof radarPlotterPalette>){
 const dark=r.active==='CLOSED',L=r.length,W=Math.max(r.width,(radar?3.2:5)/z)
 const d=solar.daylight,glow=solar.tacticalDark?0.35:solar.nightFactor,tac=solar.tacticalDark
 g.save();g.translate(r.start.x,-r.start.y);g.rotate(r.heading-Math.PI/2);g.lineCap='butt'
 if(!dark){
  const approachColor=radarPlot?radarPlot.centerline:radar?'#5489ac':tac?'#688596':mixHex('#6a879a','#e2eee0',d*0.65)
  g.setLineDash(radar?[Math.max(40,6/z),Math.max(30,4.5/z)]:[Math.max(28,5/z),Math.max(24,5/z)])
  line(g,-NM*15,0,0,0,approachColor,(radar?0.9:1)/z);g.setLineDash([])
  for(let i=1;i<=15;i++){
   const x=r.displaced-i*NM
   const major=radar?(i%2===0&&i<=14):(i%5===0)
   const span=(major?6.5:3)/z
   line(g,x,-span,x,span,radarPlot&&major?radarPlot.tick:approachColor,(major?1.1:0.75)/z)
  }
 }
 if(radar){
  if(dark){
   g.setLineDash([Math.max(32,5/z),Math.max(24,4/z)])
   line(g,0,0,L,0,radarPlot?radarPlot.rwyClosed:'#344857',W*0.8)
   g.setLineDash([])
  }else{
   line(g,0,0,L,0,radarPlot?radarPlot.rwyActive:'#9db8c8',W)
  }
  g.restore();return
 }
 const rwyMat=ADLER_SURFACE_MATERIALS.find(m=>m.id==='RUNWAY_ASPHALT')!
 const asphalt=dark
  ? (tac?'#273440':mixHex('#222d37','#3c464f',d))
  : (tac?'#202c35':mixHex(rwyMat.nightHex,rwyMat.dayHex,d))
 const shoulder=dark
  ? (tac?'#475a68':mixHex('#3f5160','#6d7982',d))
  : (tac?'#667683':mixHex('#455059','#68727c',d))
 // Painted stopway / blast-pad chevrons extending 150 m beyond both runway ends (unpaved RESA sits beyond).
 if(!dark){
  const padColor=tac?'#1d2730':mixHex('#1a222a','#343c44',d)
  for(const [bx,dir] of [[-150,1],[L,-1]] as const){
   g.fillStyle=padColor;g.fillRect(bx,-W/2,150,W)
   g.strokeStyle=shoulder;g.lineWidth=.9/z;g.strokeRect(bx,-W/2,150,W)
   for(let x=22;x<136;x+=36){
    const cx=dir===1?bx+x:bx+150-x
    line(g,cx-dir*16,-W*0.36,cx,0,'rgba(244,201,78,0.68)',1.25/z)
    line(g,cx-dir*16,W*0.36,cx,0,'rgba(244,201,78,0.68)',1.25/z)
   }
  }
 }
 g.fillStyle=asphalt;g.fillRect(0,-W/2,L,W)
 g.strokeStyle=shoulder;g.lineWidth=1/z;g.strokeRect(0,-W/2,L,W)
 if(dark){
  for(let i=50;i<L;i+=420){line(g,i,-W*.27,i+25,W*.27,'#78827a',1.2/z);line(g,i,W*.27,i+25,-W*.27,'#78827a',1.2/z)}
 }else{
  const lights=mixHex('#dbe4e8','#f5fbe2',glow)
  const stripeWhite=tac?'#E2E8F0':mixHex('#dde6ec','#f6f8fa',d)
  // Crisp continuous white runway edge stripes (Annex 14 0.9 m stripe inset from shoulder edge).
  const edgeInset=W*0.46
  line(g,r.displaced+4,-edgeInset,L-4,-edgeInset,stripeWhite,Math.max(1.1,1.2/z))
  line(g,r.displaced+4,edgeInset,L-4,edgeInset,stripeWhite,Math.max(1.1,1.2/z))
  g.setLineDash([Math.max(30,6/z),Math.max(18,4/z)]);line(g,r.displaced+135,0,L-135,0,stripeWhite,Math.max(1.0,1.1/z));g.setLineDash([])
  for(const start of [true,false]){
   g.save();if(!start){g.translate(L,0);g.rotate(Math.PI)}
   const t=start?r.displaced:recipDisplaced
   // Rubber touchdown skid smears in all four TDZ zones.
   g.fillStyle=tac?'rgba(6,10,14,0.36)':'rgba(10,14,18,0.32)'
   for(const [ox,len,hw] of [[155,340,W*0.18],[225,440,W*0.11],[310,360,W*0.06]] as const){
    g.fillRect(t+ox,-hw,len,hw*2)
   }
   // Threshold piano keys scaled by Annex 14 width (16 for 60 m, 12 for 45 m) with centerline gap.
   const halfKeys=r.width>=55?8:6
   const keyBand=W*0.86
   const keyPitch=keyBand/(halfKeys*2+1)
   for(let i=-halfKeys;i<=halfKeys;i++){
    if(i===0)continue
    g.fillStyle=stripeWhite
    g.fillRect(t+6,i*keyPitch-keyPitch*0.32,32,keyPitch*0.64)
   }
   // Painted white asphalt runway numeral designator (e.g. 08L / 26R).
   const desig=start?r.id:r.reciprocal
   g.save()
   g.translate(t+78,0)
   g.rotate(Math.PI/2)
   g.fillStyle=stripeWhite
   g.textAlign='center'
   g.textBaseline='middle'
   g.font='800 18px '+mono
   g.fillText(desig,0,0)
   g.restore()
   // Aiming point blocks (Annex 14 400 m for >=2400 m runways, 300 m otherwise).
   const aimDist=L>=2400?400:300
   for(const side of [-1,1]){
    g.fillStyle=stripeWhite
    g.fillRect(t+aimDist,side*W*0.20-side*4.5,48,side*9)
   }
   // Touchdown zone pairs (3-2-2-1-1 style spacing clear of aiming point).
   for(const [tx,bars] of [[150,3],[300,2],[550,2],[700,1],[850,1]] as const){
    if(t+tx>L-200)continue
    for(const side of [-1,1]){
     for(let bIdx=0;bIdx<bars;bIdx++){
      g.fillStyle=mixHex('#b9c4c2','#e4eaee',d)
      g.fillRect(t+tx,side*(W*0.18+bIdx*W*0.075),28,side*W*0.048)
     }
    }
   }
   for(let x=21;x<t-45;x+=64){line(g,x,-W*.2,x+18,0,'#b2bdb7',1/z);line(g,x,W*.2,x+18,0,'#b2bdb7',1/z)}
   line(g,t,-W/2,t,W/2,start?'#34D399':'#FB7185',2/z)
   g.restore()
  }
  const edge=lightIntensity(prefs.runwayLights),als=lightIntensity(prefs.approachLights),papi=lightIntensity(prefs.papiLights)
  const edgeScale=1+0.5*glow,alsScale=1.25+0.42*glow
  g.save();g.globalAlpha*=edge.alpha*(0.72+0.28*glow)
  for(let i=0;i<L;i+=57)for(const side of [-1,1]){
   if(glow>.42)dot(g,i,side*W*.57,edge.size*edgeScale*1.9/z,hexRgba('#f5fbe2',0.16*glow))
   dot(g,i,side*W*.57,edge.size*edgeScale/z,lights)
  }
  // True centerline LEDs along y = 0 (full length, clamped to L).
  if(z>.12||glow>.35){
   for(let x=r.displaced+60;x<L-60;x+=30){
    dot(g,x,0,edge.size*(0.72+0.42*glow)/z,'#f8fafc')
   }
   // Touchdown-zone paired light rows strictly in the first 900 m (clamped to L).
   const tdzEnd=Math.min(L-120,r.displaced+900)
   for(let x=r.displaced+90;x<tdzEnd;x+=60)for(const side of [-1,1]){
    dot(g,x,side*W*.21,edge.size*(0.76+0.4*glow)/z,'#fffbdf')
   }
  }
  g.restore();g.save();g.globalAlpha*=als.alpha*(0.75+0.25*glow)
  const alsColor=mixHex('#b7b097','#f8e5be',glow)
  // Calvert / ALSF approach lighting piers + crossbar array (2 Hz rabbit strobes painted dynamically in paintAlsStrobes).
  const pierW=14
  const westPierLen=24*37+18
  g.fillStyle='rgba(36, 48, 58, 0.72)'
  g.fillRect(r.displaced-westPierLen,-pierW*0.5,westPierLen,pierW)
  for(let i=1;i<=24;i++){
   const x=r.displaced-i*37
   if(i%5===0)g.fillRect(x-3,-58,6,116)
   line(g,x,-(i%5?8:55),x,i%5?8:55,alsColor,als.size*alsScale/z)
  }
  for(let i=1;i<=20;i++){
   const x=L+i*37
   line(g,x,-(i%5?8:42),x,i%5?8:42,alsColor,als.size*alsScale/z)
  }
  for(const side of [-1,1]){
   if(glow>.35)dot(g,r.displaced,side*W*.74,als.size*(2.4+glow*1.2)/z,hexRgba('#fff3c4',0.2*glow))
   dot(g,r.displaced,side*W*.74,als.size*(1.65+0.85*glow)/z,'#fff8db')
  }
  g.restore();g.save();g.globalAlpha*=papi.alpha
  // ICAO Annex 14 §5.3.5.24: 4-unit PAPI wing bar perpendicular to runway on the LEFT side of approach.
  for(let i=0;i<4;i++){
   const pCol=i<2?'#ff706b':'#fff8eb'
   const py=W*.96+i*9
   if(glow>.35)dot(g,r.displaced+300,-py,2.8*papi.size/z,hexRgba(pCol,0.22*glow))
   dot(g,r.displaced+300,-py,1.65*papi.size/z,pCol)
   const rx=L-recipDisplaced-300
   if(glow>.35)dot(g,rx,py,2.8*papi.size/z,hexRgba(pCol,0.22*glow))
   dot(g,rx,py,1.65*papi.size/z,pCol)
  }
  g.restore()
  // ICAO Annex 14 runway furniture: length-derived distance-remaining signs (km), ILS huts & 3-zone RVR sensors.
  if(z>.18){
   g.save()
   const maxKm=Math.floor((L-300)/1000)
   for(let km=1;km<=maxKm;km++){
    const mx=L-km*1000
    g.fillStyle='#0d1317';g.fillRect(mx-11,-W*.95-11,22,18)
    g.strokeStyle='#e2e8f0';g.lineWidth=Math.max(0.6,0.9/z);g.strokeRect(mx-11,-W*.95-11,22,18)
    text(g,String(km),mx,-W*.95-2,'#f8fafc',10,'center',700)
   }
   // Orange/white striped ILS localizer huts beyond both runway ends + dashed critical-area fence.
   for(const lx of [-180,L+180]){
    g.strokeStyle='rgba(251,146,60,0.5)';g.lineWidth=Math.max(0.7,1/z);g.setLineDash([5,4])
    g.strokeRect(lx-26,-42,52,84);g.setLineDash([])
    g.fillStyle='#f8fafc';g.fillRect(lx-14,-8,28,16)
    g.fillStyle='#ea580c';g.fillRect(lx-14,-8,7,16);g.fillRect(lx,-8,7,16)
   }
   // Glideslope shelters (offset north of TDZ) + 3-zone RVR transmissometers (TDZ/MID/END).
   for(const gx of [r.displaced+320,L-320]){
    g.fillStyle='#f8fafc';g.fillRect(gx-10,-W*.95-42,20,12)
    g.fillStyle='#ea580c';g.fillRect(gx-10,-W*.95-42,6,12);g.fillRect(gx+4,-W*.95-42,6,12)
   }
   for(const rx of [r.displaced+300,L*0.5,L-300]){
    dot(g,rx,-W*0.86,Math.max(2,2.8/z),'#e2e8f0')
    dot(g,rx,-W*0.86,Math.max(1.1,1.5/z),'#0284c7')
   }
   g.restore()
  }
 }
 g.restore()
}

function reciprocalDisplaced(airportId:string,recipId:string):number{
 for(const pair of getAirport(airportId).data.strips){
  for(const end of pair)if(end.id===recipId)return Math.max(10,end.displaced??10)
 }
 return 10
}

/** Dynamic 2 Hz sequenced approach ("rabbit") strobes drawn in overlay so `bg` stays strictly static. */
export function paintAlsStrobes(g:Context,s:SimState,c:Camera,prefs:Preferences,solar:SolarState,timeS:number){
 const glow=solar.tacticalDark?0.35:solar.nightFactor
 if(glow<=0.25)return
 const als=lightIntensity(prefs.approachLights)
 if(als.alpha<=0.01)return
 const idx=surface(s),z=c.scale,ox=c.cx-c.x*z,oy=c.cy+c.y*z
 g.save()
 g.translate(ox,oy);g.scale(z,z)
 g.globalAlpha*=als.alpha*(0.75+0.25*glow)
 for(const r of s.runways){
  if(r.active==='CLOSED')continue
  const rail=idx.strips.get(r.id)
  if(!rail?.length)continue
  const start=idx.nodes.get(rail[0].edge.source)!,end=idx.nodes.get(rail[rail.length-1].edge.target)!
  const L=rail[rail.length-1].end,heading=Math.atan2(end.x-start.x,end.y-start.y)
  g.save();g.translate(start.x,-start.y);g.rotate(heading-Math.PI/2)
  const p24=((timeS*2.0)%1)*24
  for(let i=3;i<=24;i++){
   if(Math.abs((25-i)-p24)<1.2){
    const x=r.displaced-i*37
    dot(g,x,0,als.size*3.2/z,hexRgba('#ffffff',0.35*glow))
    dot(g,x,0,als.size*1.8/z,'#ffffff')
   }
  }
  const p20=((timeS*2.0)%1)*20
  for(let i=3;i<=20;i++){
   if(Math.abs((21-i)-p20)<1.2){
    const x=L+i*37
    dot(g,x,0,als.size*3.2/z,hexRgba('#ffffff',0.35*glow))
    dot(g,x,0,als.size*1.8/z,'#ffffff')
   }
  }
  g.restore()
 }
 g.restore()
}

export function paintBaseLabels(g:Context,s:SimState,c:Camera,prefs:Preferences,solar?:SolarState){
 const idx=surface(s)
 const st=solar??getSolarState(s.zulu,prefs.theme)
 const viewSpanNm=c.w/(Math.max(c.scale,1e-4)*NM)
 paintIcaoHotSpots(g,s.airport,c,viewSpanNm)
 paintTaxiLabels(g,c,idx,prefs)
 paintTerminalLabels(g,c,idx,prefs,s.airport,st)
 paintStandLabels(g,c,s,idx,prefs,st)
}

export function paintBase(g:Context,s:SimState,c:Camera,prefs:Preferences,view:View,mini:boolean,preview:boolean,skipLabels=false){
 const us=getAirport(s.airport).meta.phraseology==='FAA',radar=mini||view!=='airport'||c.scale<0.032
 const radarPlot=radar?radarPlotterPalette(!!prefs.contrast):undefined
 const solar=getSolarState(s.zulu,prefs.theme)
 const z=c.scale,ox=c.cx-c.x*z,oy=c.cy+c.y*z,viewSpanNm=c.w/(Math.max(z,1e-4)*NM)
 g.fillStyle=radarPlot?radarPlot.backdrop:solar.backdrop;g.fillRect(0,0,c.w,c.h)
 if(!mini){
  g.save();g.translate(ox,oy);g.scale(z,z);baseMap(g,s.airport,z,solar,viewSpanNm,radarPlot);g.restore()
  if(!radar)paintSurroundingsLabels(g,s.airport,c,viewSpanNm,solar)
  const gr=z*(radar?5*NM:500)
  const gridCol=radarPlot?radarPlot.grid:solar.tacticalDark?'#293e502f':hexRgba(mixHex('#293e50','#e4efe0',solar.daylight),0.09)
  for(let i=(ox%gr+gr)%gr;i<c.w;i+=gr)line(g,i,0,i,c.h,gridCol,.65)
  for(let i=(oy%gr+gr)%gr;i<c.h;i+=gr)line(g,0,i,c.w,i,gridCol,.65)
 }
 if(radarPlot&&!mini&&c.w>=460){
  // Subtle single outer 15 NM chart reference arc on full-screen plotter only (no dead circle corners in 280px pane).
  const r15=15*NM*z
  if(r15>48&&r15<Math.hypot(c.w,c.h)*1.5){
   g.save();g.setLineDash([4,4]);ring(g,ox,oy,r15,radarPlot.arc,.75);g.setLineDash([]);g.restore()
  }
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
  runway(g,{...r,start,end,length,heading},z,solar,radar,us,prefs,reciprocalDisplaced(s.airport,r.reciprocal),radarPlot)
 }
 if(!radar)paintRunwayLeads(g,c,idx,prefs)
 g.restore()
 if(radarPlot&&!mini){
  // Screen-space milepost numerals (2 / 4 / 6 / 8 / 10 / 12 / 14 NM) + crisp runway end labels.
  const compact=c.w<420
  const miles=compact?[4,8,12]:[2,4,6,8,10,12,14]
  const seenLabels=new Set<string>()
  for(const r of s.runways){
   const startP=project(c,r.start),endP=project(c,r.end)
   if(r.active!=='CLOSED'){
    for(const m of miles){
     const mx=r.start.x-Math.sin(r.heading)*(m*NM-r.displaced)
     const my=r.start.y-Math.cos(r.heading)*(m*NM-r.displaced)
     const mp=project(c,{x:mx,y:my})
     if(mp.x<14||mp.x>c.w-14||mp.y<12||mp.y>c.h-12)continue
     text(g,String(m),mp.x,mp.y+12,radarPlot.label,compact?8.5:9.5,'center',600)
    }
   }
   const dirX=endP.x-startP.x,dirY=endP.y-startP.y,len=Math.max(1,Math.hypot(dirX,dirY))
   const ux=dirX/len,uy=dirY/len
   const endColor=r.active==='CLOSED'?radarPlot.rwyClosed:radarPlot.label
   if(!seenLabels.has(r.id)&&startP.x>12&&startP.x<c.w-12&&startP.y>10&&startP.y<c.h-10){
    seenLabels.add(r.id)
    text(g,r.id,startP.x-ux*16,startP.y-uy*16,endColor,compact?8.5:9.5,'center',700)
   }
   if(!seenLabels.has(r.reciprocal)&&endP.x>12&&endP.x<c.w-12&&endP.y>10&&endP.y<c.h-10){
    seenLabels.add(r.reciprocal)
    text(g,r.reciprocal,endP.x+ux*16,endP.y+uy*16,endColor,compact?8.5:9.5,'center',700)
   }
  }
  // Compact north arrow + drafting scale bar anchored bottom-right inside the plotter frame.
  const barNm=[1,2,5,10].find(n=>n*NM*z>=34&&n*NM*z<=Math.min(110,c.w*0.36))??5
  const bw=barNm*NM*z
  if(bw>=20&&c.w>=160){
   const bx=c.w-10-bw,by=c.h-12
   line(g,bx,by,bx+bw,by,radarPlot.tick,1.2)
   line(g,bx,by-4,bx,by,radarPlot.tick,1.2)
   line(g,bx+bw,by-4,bx+bw,by,radarPlot.tick,1.2)
   text(g,`${barNm} NM`,bx+bw/2,by-8,radarPlot.label,8.5,'center',600)
  }
  const nx=c.w-18,ny=24
  line(g,nx,ny+7,nx,ny-7,radarPlot.tick,1.2)
  line(g,nx-3.5,ny-2.5,nx,ny-7,radarPlot.tick,1.2)
  line(g,nx+3.5,ny-2.5,nx,ny-7,radarPlot.tick,1.2)
  text(g,'N',nx,ny-12,radarPlot.label,8.5,'center',700)
 }
 if(!radar){
  if(s.weather.lvp){g.fillStyle='#a9bdc219';g.fillRect(0,0,c.w,c.h)}
  if(!skipLabels)paintBaseLabels(g,s,c,prefs,solar)
 }
 if(preview&&!mini){
  const x=c.w-44,y=50
  ring(g,x,y,18,'#49617a');text(g,'N',x,y-27,'#c2d2dc',11)
  for(let i=0;i<4;i++){const a=i*TAU/4;line(g,x+14*Math.sin(a),y+14*Math.cos(a),x+22*Math.sin(a),y+22*Math.cos(a),'#5b7486')}
  line(g,x,y+7,x,y-8,'#c0d0de',1.5);line(g,x-4,y-2,x,y-8,'#c0d0de');line(g,x+4,y-2,x,y-8,'#c0d0de')
 }
}

