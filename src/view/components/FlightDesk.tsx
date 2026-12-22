import React,{useEffect,useRef,useState} from 'react'
import type {SimState,Aircraft,Point} from '../../model/types'
import {ALDER_CAMERA_PRESETS} from '../../model/airports/alder/fixtures'
import {getAirlineLivery} from '../../model/data/airlines'
import type {View} from '../canvas/map'
import {Brand,Icon,IButton,type IconName,type Panel} from './Chrome'
import {time,wind,getPhase,runwayName,ft,kt,nm,phaseProgress,type Preferences} from '../../controller/core'

type Entry={name:string;go:()=>void;key?:string;checked?:boolean;disabled?:boolean;danger?:boolean;note?:string;group?:string}
function Flyout({label,entries,icon,extra}:{label:string;entries:Entry[];icon?:boolean;extra?:React.ReactNode}){
 const [active,set]=useState(false),box=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null)
 useEffect(()=>{
  if(!active)return
  const close=(e:Event)=>{if(!box.current?.contains(e.target as Node))set(false)}
  document.addEventListener('pointerdown',close,true)
  document.addEventListener('focusin',close,true)
  return ()=>{document.removeEventListener('pointerdown',close,true);document.removeEventListener('focusin',close,true)}
 },[active])
 function key(e:React.KeyboardEvent){
  if(e.key==='Escape'&&active){e.preventDefault();e.stopPropagation();set(false);trigger.current?.focus();return}
  if(!['ArrowDown','ArrowUp','Home','End'].includes(e.key))return
  e.preventDefault();set(true)
  const k=e.key
  requestAnimationFrame(()=>{
   const buttons=Array.from(box.current?.querySelectorAll<HTMLButtonElement>('.gx-menu-list button:enabled')??[])
   const i=buttons.findIndex(b=>b===document.activeElement)
   buttons[k==='Home'?0:k==='End'?buttons.length-1:k==='ArrowUp'?(i<=0?buttons.length-1:i-1):(i+1)%buttons.length]?.focus()
  })
 }
 return <div className="gx-fly" ref={box} onKeyDown={key}>
  <button ref={trigger} aria-expanded={active} className="gx-fly-btn" onClick={()=>set(!active)}>{icon&&<Icon name="strips" size={15}/>}{label}<i className="gx-chevron"/></button>
  {active&&<div className="gx-menu-list" aria-label={label}>{extra}{entries.map((item,index)=><React.Fragment key={item.name}>
   {item.group&&(index===0||entries[index-1].group!==item.group)&&<h3>{item.group}</h3>}
   <button className={item.danger?'gx-danger':''} aria-pressed={item.checked} disabled={item.disabled} onClick={()=>{set(false);trigger.current?.focus();item.go()}}>
    <i>{item.checked!==undefined&&<span>{item.checked&&<Icon name="check" size={12}/>}</span>}</i>{item.name}{item.key&&<kbd>{item.key}</kbd>}{item.note&&<small>{item.note}</small>}
   </button></React.Fragment>)}</div>}

 </div>
}

type NavProps={
 s:SimState;view:View;show:(n:number,v:View,focus?:string)=>void;open:(p:Panel)=>void
 prefs:Preferences;setPrefs:(p:Preferences)=>void;paused:boolean;togglePause:()=>void;speed:number;speedTo:(n:number)=>void;rewind:()=>void
 full:()=>void;next:()=>void;selected:string;fold:boolean;toggleBoard:()=>void;parked:boolean;toggleRamp:()=>void
 radio:boolean;radioOpen:(v:boolean)=>void;radioFocus:()=>void;wx:boolean;toggleWeather:()=>void;mini:boolean;toggleMini:()=>void;showBudget?:()=>void;surfaceClear?:(id:string)=>void;compose:()=>void
}
function OpsCommandMenu({
 s,view,show,open,prefs,setPrefs,speed,speedTo,rewind,full,next,selected,fold,toggleBoard,parked,toggleRamp,radio,radioOpen,radioFocus,wx,toggleWeather,mini,toggleMini,showBudget,airside,compose
}:Pick<NavProps,'s'|'view'|'show'|'open'|'prefs'|'setPrefs'|'speed'|'speedTo'|'rewind'|'full'|'next'|'selected'|'fold'|'toggleBoard'|'parked'|'toggleRamp'|'radio'|'radioOpen'|'radioFocus'|'wx'|'toggleWeather'|'mini'|'toggleMini'|'showBudget'|'compose'>&{airside:Entry[]}){
 const [active,set]=useState(false),box=useRef<HTMLDivElement>(null),trigger=useRef<HTMLButtonElement>(null)
 const st=s.stats,canGoBack=s.options.mode==='sandbox'||s.options.difficulty==='practice'
 useEffect(()=>{
  if(!active)return
  const close=(e:Event)=>{if(!box.current?.contains(e.target as Node))set(false)}
  document.addEventListener('pointerdown',close,true)
  document.addEventListener('focusin',close,true)
  return ()=>{document.removeEventListener('pointerdown',close,true);document.removeEventListener('focusin',close,true)}
 },[active])
 function onKey(e:React.KeyboardEvent){
  if(e.key==='Escape'&&active){e.preventDefault();e.stopPropagation();set(false);trigger.current?.focus()}
 }
 const run=(fn:()=>void,keepOpen=false)=>{if(!keepOpen){set(false);trigger.current?.focus()}fn()}
 const modes:{id:View;title:string;sub:string;icon:IconName;key?:string;go:()=>void}[]=[
  {id:'airport',title:'Surface',sub:s.airport,icon:'airport',go:()=>show(0,'airport')},
  {id:'radar',title:'TRACON',sub:'15 NM',icon:'radar',key:'1',go:()=>show(1,'radar')},
  {id:'weather',title:'Weather',sub:'PRECIP',icon:'weather',go:()=>show(1,'weather')},
 ]
 const toggles:{name:string;on:boolean;go:()=>void;key?:string}[]=[
  {name:'Radar inset',on:mini&&view==='airport',go:toggleMini},
  {name:'Weather panel',on:wx,go:toggleWeather},
  {name:'Taxiway labels',on:prefs.taxi,go:()=>setPrefs({...prefs,taxi:!prefs.taxi})},
  {name:'Flight strips',on:!fold,go:toggleBoard},
  {name:'Parked traffic',on:parked,go:toggleRamp},
  {name:'Radio log',on:radio,go:()=>radioOpen(!radio),key:'R'},
  {name:'Audio & voice',on:!prefs.muted,go:()=>setPrefs({...prefs,muted:!prefs.muted})},
 ]
 const tools:{name:string;icon:IconName;go:()=>void;key?:string;disabled?:boolean}[]=[
  {name:'Next clearance',icon:'play',go:next,key:'Tab'},
  {name:'Locate flight',icon:'focus',go:()=>show(0,'airport',selected),disabled:!selected},
  {name:'Composer',icon:'strips',go:compose},
  {name:'Command CLI',icon:'radio',go:radioFocus,key:'/'},
  {name:'Weather & RWY',icon:'weather',go:()=>open('weather')},
  {name:'Fullscreen',icon:'screen',go:full},
  ...(showBudget?[{name:'Telemetry',icon:'radar' as IconName,go:showBudget,key:'F8'}]:[]),
 ]
 return <div className="gx-fly ops-cmd-wrap" ref={box} onKeyDown={onKey}>
  <button ref={trigger} type="button" aria-expanded={active} className="gx-fly-btn ops-menu-trigger" onClick={()=>set(!active)}>
   <Icon name="strips" size={14}/><span>Menu</span><i className="gx-chevron"/>
  </button>
  {active&&<div className="ops-cmd-deck" role="region" aria-label="Operations command menu">
   <div className="ops-cmd-head">
    <div className="ops-cmd-id">
     <span className="ops-station-pill">{s.airport} · {s.config||'OPS'}</span>
     <code className="ops-seed-chip">SEED {s.seed}</code>
    </div>
    <div className="ops-speed-seg" role="group" aria-label="Simulation speed">
     {[1,2,4,8,10].map(n=><button key={n} type="button" aria-pressed={speed===n} disabled={n>1&&s.slowUntil>s.time} onClick={()=>speedTo(n)}>{n}×</button>)}
    </div>
   </div>

   <div className="ops-cmd-kpis">
    <div><b>{st.movements}</b><span>MOV</span></div>
    <div><b>{st.rate.toFixed(0)}<small>/hr</small></b><span>RATE</span></div>
    <div><b>{st.avgRot.toFixed(0)}<small>s</small></b><span>AVG ROT</span></div>
    <div><b>{st.goArounds}</b><span>GO-ARND</span></div>
   </div>

   {airside.length>0&&<div className="ops-cmd-airside">
    {airside.map(item=><button key={item.name} type="button" onClick={()=>run(item.go)}><Icon name="taxi" size={13}/><span>{item.name}</span></button>)}
   </div>}

   <div className="ops-cmd-section">
    <h4>Display Mode</h4>
    <div className="ops-mode-grid">
     {modes.map(m=><button key={m.id} type="button" className={'ops-mode-card'+(view===m.id?' active':'')} aria-pressed={view===m.id} onClick={()=>run(m.go)}>
      <Icon name={m.icon} size={17}/>
      <div><strong>{m.title}</strong><span>{m.sub}</span></div>
      {m.key&&<kbd>{m.key}</kbd>}
     </button>)}
    </div>
   </div>

   <div className="ops-cmd-grid">
    <div className="ops-cmd-col">
     <h4>HUD Layers</h4>
     {toggles.map(t=><button key={t.name} type="button" role="switch" aria-checked={t.on} className="ops-switch-row" onClick={()=>run(t.go,true)}>
      <span>{t.name}</span>
      {t.key&&<kbd>{t.key}</kbd>}
      <i className="ops-switch-track" aria-hidden="true"><b/></i>
     </button>)}
    </div>
    <div className="ops-cmd-col">
     <h4>Tower Tools</h4>
     {tools.map(t=><button key={t.name} type="button" className="ops-tool-row" disabled={t.disabled} onClick={()=>run(t.go)}>
      <Icon name={t.icon} size={14}/><span>{t.name}</span>{t.key&&<kbd>{t.key}</kbd>}
     </button>)}
    </div>
   </div>

   <div className="ops-cmd-foot">
    <button type="button" onClick={()=>run(()=>open('settings'))}><Icon name="settings" size={14}/>Settings</button>
    <button type="button" onClick={()=>run(()=>open('controls'))}><Icon name="keyboard" size={14}/>Controls<kbd>?</kbd></button>
    {canGoBack&&<button type="button" disabled={!s.canRewind} onClick={()=>run(rewind)}><Icon name="replay" size={14}/>-30s</button>}
    <button type="button" className="ops-cmd-end" onClick={()=>run(()=>open('end'))}><Icon name="stop" size={13}/>End shift</button>
   </div>
  </div>}
 </div>
}

export function Deck(props:NavProps){
 const {s,open,paused,togglePause,surfaceClear}=props
 const st=s.stats,hard=s.options.difficulty==='hardcore'
 const rw=s.runways.filter(r=>r.active!=='CLOSED').map(r=>r.id).join(' / ')
 const airside:Entry[]=surfaceClear?(s.airside?.vehicles??[]).filter(v=>v.stage==='REQUEST').map(v=>({name:'Clear '+v.name+' to cross '+v.runway,go:()=>surfaceClear(v.id)})):[]
 return <header className="top game-top ops-top">
   <Brand/><b className="station">{s.airport}</b>
   <button className="ops-weather" aria-label="Weather and altimeter" onClick={()=>open('weather')}><span className="ops-wind">{wind(s.weather)}</span><b>{'Q'+Math.round(s.weather.pressure)}</b></button>
   <div className="grow"/>
   <button title={hard?'Hardcore · pause disabled':'Space · pause or resume'} aria-label={paused?'Resume':'Pause'} disabled={hard} className={'clock'+(paused?' gx-paused':'')} onClick={togglePause}><Icon name={paused?'play':'pause'} size={11}/><b>{s.duration?time(Math.ceil(s.duration-s.time)):time(s.time)}</b></button>
   <div className="grow"/>
   {airside.length>0&&<Flyout label={'Airside · '+airside.length} entries={airside}/>}
   <button className="ops-runway" title={'Active runways: '+rw} onClick={()=>open('weather')}><span>RWY</span> <b>{rw||'Closed'}</b></button>
   <div className="metric ops-safety" title={'Safety '+st.safety.toFixed(0)+'%'}><Icon name="check" size={12}/><b>{st.safety.toFixed(0)}%</b></div>
   <div className="metric ops-score" aria-label={'Score '+st.score}><b>{st.score}</b><span>pts</span></div>
   <nav aria-label="Session menu"><OpsCommandMenu {...props} airside={airside}/></nav>
  </header>
}
export function CameraBar({show,zoom,focusArea}:{show:NavProps['show'];zoom:(n:number)=>void;focusArea?:(center:Point,scale:number)=>void}){
 const labels=['Center airport','Full CTR','4 NM final','Active threshold']
 const go=(n:number)=>show(n,n===1?'radar':'airport')
 const entries:Entry[]=[
  ...labels.map((name,n)=>({name,go:()=>go(n),key:n?String(n):'',group:'Views'})),
  ...(focusArea?ALDER_CAMERA_PRESETS.map(p=>({name:p.label,go:()=>focusArea(p.center,p.scale),group:'Alder Aprons'})):[]),
 ]
 return <div className="switcher">
  <Flyout label="View presets" entries={entries}/>
  {labels.map((label,n)=><button className="gx-preset" key={n} aria-label={label} title={label} onClick={()=>go(n)}>{n||<Icon name="focus" size={16}/>}</button>)}
  <IButton icon="minus" label="Zoom out" onClick={()=>zoom(1/1.5)}/><IButton icon="plus" label="Zoom in" onClick={()=>zoom(1.5)}/>
 </div>
}

type StripProps={
 s:SimState;display:Aircraft[][];selected:string;choose:(id:string)=>void;onLocate?:(id:string)=>void;fold:boolean;pin:boolean;togglePin:()=>void
 toggleBoard:()=>void;parked:boolean;toggleRamp:()=>void;count:number;board:React.RefObject<HTMLElement|null>;next:()=>void;ready:Set<string>;feed?:{nextAt:number|null;pending:number;admitted:number};onAddStrip?:()=>void;addingStrip?:boolean;picker?:React.ReactNode;desk?:'BOTH'|'TWR'|'GND'
}
export function FlightBoard({s,display,selected,choose,onLocate,fold,pin,togglePin,toggleBoard,parked,toggleRamp,count,board,next,ready,feed,onAddStrip,addingStrip,picker,desk='BOTH'}:StripProps){
 const [filter,filterBy]=useState<'ALL'|'ARR'|'DEP'|'GND'|'QUEUE'>('ALL')
 const [closed,collapse]=useState<number[]>([])
 const [query,setQuery]=useState(''),[searching,setSearching]=useState(false)
 const groups=['Departures','Taxi','Takeoff','Landing']
 // Display Landing at top like the Heathrow tower EFPS bay order while preserving group indices
 const bayOrder=[3,0,1,2]
 const allFlights=display.flat()
 const q=query.trim().toUpperCase()
 const matchesTab=(a:Aircraft)=>
  filter==='ALL'
   ? true
   : filter==='ARR'
     ? a.kind==='arrival'
     : filter==='DEP'
       ? a.kind==='departure'
       : filter==='GND'
         ? a.z<5
         : ready.has(a.id)
 const visible=display.map(items=>items.filter(a=>matchesTab(a)&&(!q||a.callsign.includes(q)||a.type.includes(q))))
 const selectedGroup=visible.findIndex(items=>items.some(a=>a.id===selected))
 const totalCount=allFlights.length
 const arrCount=allFlights.filter(a=>a.kind==='arrival').length
 const depCount=allFlights.filter(a=>a.kind==='departure').length
 const gndCount=allFlights.filter(a=>a.z<5).length
 const archivedCount=s.aircraft.filter(a=>a.state==='HANDED_OFF').length
 const visibleQueueCount=allFlights.filter(a=>ready.has(a.id)).length
 const tabs:[('ALL'|'ARR'|'DEP'|'GND'|'QUEUE'),string,number][]=[
  ['ALL','ALL',totalCount],
  ['ARR','ARR',arrCount],
  ['DEP','DEP',depCount],
  ['GND','GND',gndCount],
  ['QUEUE','QUEUE',visibleQueueCount],
 ]
 useEffect(()=>{
  if(!selected||fold||selectedGroup<0)return
  collapse(prev=>prev.includes(selectedGroup)?prev.filter(i=>i!==selectedGroup):prev)
  const raf=requestAnimationFrame(()=>board.current?.querySelector('.chosen')?.scrollIntoView({block:'nearest'}))
  return ()=>cancelAnimationFrame(raf)
 },[selected,fold,selectedGroup])
 return <section ref={board} className={'board panel efps-board ws-strips-dock '+(fold?'fold':'')} aria-label="Flight strips">
  <header className="efps-head ws-strips-head">
   <button type="button" className="gx-board-title efps-title" aria-expanded={!fold} onClick={toggleBoard}>
    <span>Flight Strips</span><b className="efps-total">({totalCount})</b>
   </button>
   {desk!=='BOTH'&&<span className="ws-desk-note" title="Desk focus filter — pending clearances remain preserved">{desk}</span>}
   <div className="grow"/>
   {count>0&&<button type="button" className="ramp-count efps-ramp-pill" aria-label={(parked?'Hide':'Show')+' ramp traffic'} aria-pressed={parked} onClick={toggleRamp}>Ramp {count}</button>}
   <button type="button" className={'tool ws-mini-icon'+(searching?' active':'')} title="Search callsign" aria-label="Search flight strips" onClick={()=>{setSearching(v=>!v);if(searching)setQuery('')}}>
    <Icon name="focus" size={14}/>
   </button>
   {onAddStrip&&<button type="button" className={'tool ws-mini-icon ws-add-strip'+(addingStrip?' active':'')} aria-expanded={addingStrip} aria-label="Add strip" title="Add operational strip to workspace" onClick={onAddStrip}><Icon name="plus" size={14}/></button>}
   <IButton icon="pin" label={pin?'Unpin strips':'Pin strips'} active={pin} onClick={togglePin}/>
  </header>
  {addingStrip&&picker}
  {!fold&&<>
   {searching&&<div className="ws-strip-search">
    <input type="search" value={query} placeholder="Filter callsign or type…" aria-label="Filter strips" onChange={e=>setQuery(e.target.value)}/>
   </div>}
   <div className="efps-filters ws-strip-tabs" role="tablist" aria-label="Filter flight strips">
    {tabs.map(([key,label,n])=><button key={key} type="button" role="tab" aria-selected={filter===key} aria-pressed={filter===key} onClick={()=>filterBy(key)}>
     <span>{label} ({n})</span>
    </button>)}
   </div>
   {feed&&(feed.nextAt!==null||feed.pending>0)&&<div className="cold-feed efps-feed">
    <span className="efps-radar-dot" aria-hidden="true"/><Icon name="radar" size={13}/>
    <span>{feed.pending?'Approach holding inbound':'Next inbound'}</span>
    {!feed.pending&&feed.nextAt!==null&&<b>{time(Math.max(0,Math.ceil(feed.nextAt-s.time)))}</b>}
   </div>}
   <div className="bays efps-bays">{bayOrder.map(i=>{
    const items=visible[i]
    const open=!closed.includes(i)&&items.length>0
    return <div key={i} className={'bay efps-bay efps-bay-'+i+(items.length===0?' empty':'')}>
     <h3>
      <button type="button" aria-expanded={open} disabled={!items.length} onClick={()=>collapse(closed.includes(i)?closed.filter(j=>j!==i):[...closed,i])}>
       <i className={'gx-chevron'+(open?' open':'')}/>
       <span className="efps-bay-name">{groups[i]}</span>
       <b className="efps-bay-count">({items.length})</b>
      </button>
     </h3>
     {open&&<div className="strip-list efps-list">{items.map(a=>{
      const chosen=a.id===selected,needs=ready.has(a.id)
      const ownerDesk=(a.frequency==='GND'||['PARKED_AT_STAND','PUSHING_BACK','READY_TO_TAXI','TAXI_IN','TAXI_OUT','HOLD_AFTER_VACATE'].includes(a.state))&&!a.towerContactDue?'GND':'TWR'
      const otherDesk=desk!=='BOTH'&&ownerDesk!==desk
      const isHoldCross=a.state==='HOLD_SHORT'&&!!a.crossRunway
      const rwyTag=isHoldCross?'X '+a.crossRunway:runwayName(a)
      const phaseText=getPhase(a)
      const isClearedLand=a.cleared&&a.kind==='arrival'&&a.z>0
      const isClearedTo=a.state==='TAKEOFF_ROLL'||a.state==='CLIMB_OUT'
      const distLabel=a.z>0&&a.distance>0?nm(a.distance)+' NM':a.stand?a.stand:'GND'
      const altLabel=a.z>0?Math.round(a.z*3.28084).toLocaleString()+' FT':'0 FT'
      const spdLabel=kt(a.gs)+' KT'
      const livery=getAirlineLivery(a.callsign)
      return <button key={a.id} type="button" data-flight={a.id} title="Click to select · Double-click to jump to aircraft" aria-pressed={chosen} className={'strip efps-card ws-strip-card '+(a.kind==='arrival'?'arr ':'dep ')+(needs?'needs ':'')+(chosen?'chosen ':'')+(otherDesk?'ws-strip-other-desk':'')} onClick={()=>choose(a.id)} onDoubleClick={()=>{choose(a.id);onLocate?.(a.id)}}>
       <div className="ws-strip-top">
        <div className="ws-strip-id">
         <span title={livery.name} style={{width:8,height:8,borderRadius:2,background:livery.tail,border:'1px solid '+livery.tailAccent,flexShrink:0}} aria-hidden="true"/>
         <b className="efps-callsign">{a.callsign}</b>
         <code className="efps-type">{a.type}</code>
        </div>
        {rwyTag&&<span className="ws-rwy-tag">{isHoldCross?rwyTag:'RWY '+rwyTag}</span>}
       </div>
       <div className="ws-strip-telem">
        <span>{distLabel}</span>
        <span>{altLabel}</span>
        <span>{spdLabel}</span>
       </div>
       <div className="ws-strip-status">
        <i className={'ws-status-dot '+(needs?'amber':isClearedLand||isClearedTo?'emerald':'slate')} aria-hidden="true"/>
        <small className={'efps-phase '+(a.radioStage?'radio-progress ':'')+(a.priority?'priority':'')}>{phaseText}{a.priority?' · PRI':''}</small>
       </div>
       {(isClearedLand||isClearedTo)&&<div className="ws-clearance-badge">
        <Icon name="check" size={11}/><span>{isClearedLand?'CLEARED TO LAND':'CLEARED TAKEOFF'}</span>
       </div>}
       <PhaseLine a={a} now={s.time}/>
      </button>
     })}</div>}
    </div>
   })}
   <div className="bay efps-bay empty ws-archived-bay">
    <h3>
     <button type="button" disabled>
      <i className="gx-chevron"/>
      <span className="efps-bay-name">Archived / Completed</span>
      <b className="efps-bay-count">({archivedCount})</b>
     </button>
    </h3>
   </div>
   </div>
   <button type="button" className={'gx-next efps-next'+(ready.size>0?' has-ready':'')} onClick={next} disabled={!ready.size}>
    <span>{ready.size} awaiting clearance</span>
    <b>Next <kbd>Tab</kbd></b>
   </button>
  </>}
 </section>
}
function PhaseLine({a,now}:{a:Aircraft;now:number}){
 const ratio=phaseProgress(a,now)
 return ratio===null?null:<i aria-hidden="true" className="phase-line" style={{transform:'scaleX('+ratio+')'}}/>
}
