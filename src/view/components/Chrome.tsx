import { lightCircuits,lightLevel } from '../canvas/lighting'
import { averageWind } from '../../model/flight/weather-instrument'
import {AirportMods} from './AirportMods'
import React, { useEffect,useRef,useState,type ReactNode } from 'react'
import type { SimState,Options,Weather,Simulation } from '../../model/types'
import { createSimulation, getAirport, listAirports } from '../../model'
import { airports,modes,difficulties,presets,seed,defaults,prefDefaults,restore,commands,wind,time,deg,pad,ft,loadSavedShift,clearSavedShift,type Preferences,type HistoryEntry,type SavedShiftRecord } from '../../controller/core'
import { Scope } from '../canvas/Scope'
const icons = {
 tower:'M12 2v4M5 6h14l2 3-3 5H6L3 9zM4 9h16M9 9l1 5M15 9l-1 5M9 14 8 22h8l-1-8M5 22h14',
 settings:'M4 6h8m4 0h4M4 12h3m4 0h9M4 18h10m4 0h2M16 6a2 2 0 1 1-4 0 2 2 0 1 1 4 0M11 12a2 2 0 1 1-4 0 2 2 0 1 1 4 0M18 18a2 2 0 1 1-4 0 2 2 0 1 1 4 0',
 keyboard:'M2 5h20v14H2zM5 9h.1M9 9h.1M13 9h.1M17 9h.1M5 12h.1M9 12h.1M13 12h.1M17 12h.1M8 15h8',
 history:'M3 4v6h6M4 9a9 9 0 1 1 1 9M12 7v5l4 2',
 replay:'M3 4v6h6M4 9a9 9 0 1 1 1 9',
 close:'M5 5l14 14M5 19 19 5',plus:'M4 12h16M12 4v16',minus:'M4 12h16',
 pause:'M7 5v14M16 5v14',play:'M6 4v16l14-8z',stop:'M5 5h14v14H5z',
 sound:'M3 9v6h5l5 4V5L8 9zM16 9q3 3 0 6M19 5q6 7 0 14',
 muted:'M3 9v6h5l5 4V5L8 9zM16 9l6 6M16 15l6-6',
 screen:'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
 radar:'M12 12 20 4M21 12a9 9 0 1 1-6-8.5M17 12a5 5 0 1 1-5-5M13 12a1 1 0 1 1-2 0 1 1 0 1 1 2 0',
 airport:'M3 14 10 9V4q2-4 4 0v5l7 5v2l-7-2v5l3 2v1l-5-1-5 1v-1l3-2v-5l-7 2z',
 weather:'M5 18a4 4 0 0 1 0-8 6 6 0 0 1 12-.5A4.5 4.5 0 0 1 18 18z',
 strips:'M3 4h18v16H3zM3 9h18M3 14h18M10 9v11',
 radio:'M3 11v2M7 7v10M12 3v18M17 7v10M21 11v2',
 pin:'M8 4h8l-1 6 4 5H5l4-5zM12 15v6',check:'M4 12l5 5L20 6',expand:'M6 9l6 6 6-6',
 shuffle:'M3 6h3q4 0 6 6t6 6h3M3 18h3q2 0 4-3M14 9q2-3 4-3h3M18 3l3 3-3 3M18 15l3 3-3 3',
 taxi:'M5 3v18M19 3v18M12 3v3m0 4v4m0 4v3',
 focus:'M3 12h4M17 12h4M12 3v4M12 17v4M19 12a7 7 0 1 1-14 0 7 7 0 1 1 14 0',
 sun:'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4',
 wind:'M3 8h11a2.5 2.5 0 1 0-2.5-2.5M3 12h15a2.5 2.5 0 1 1-2.5 2.5M3 16h8a2 2 0 1 1-2 2',
 storm:'M6 15a4 4 0 0 1 0-8 5.5 5.5 0 0 1 10.7-1A3.8 3.8 0 0 1 18 13M13 11l-3 5h3l-2 5',
 fog:'M4 10h16M3 14h14M6 18h13M7 6h10',
 clock:'M12 3a9 9 0 1 0 0 18 9 9 0 0 0 0-18M12 7v5l3.5 2',
 infinity:'M8 12c-1.5-2.5-4.5-2.5-4.5 0s3 2.5 4.5 0c1.5-2.5 4.5-2.5 4.5 0s-3 2.5-4.5 0m4.5 0c1.5-2.5 4.5-2.5 4.5 0s-3 2.5-4.5 0',
 shield:'M12 3l7 3v5c0 4.5-3 8.2-7 10-4-1.8-7-5.5-7-10V6z',
 moon:'M19 14.5A7.5 7.5 0 0 1 9.5 5a7.5 7.5 0 1 0 9.5 9.5z',
 alert:'M12 3L2 20h20zM12 10v4M12 17h.01',
 wrench:'M14.7 6.3a4 4 0 0 0-5.4 5.4L4 17l3 3 5.3-5.3a4 4 0 0 0 5.4-5.4l-2.3 2.3-3-3z',
 landside:'M7 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4M17 17a2 2 0 1 0 0-4 2 2 0 0 0 0 4M3 15v-3l2.2-5h13.6L21 12v3h-2M9 15h6M5 15H3M5.5 11.5h13',
}
export type IconName=keyof typeof icons
export function Icon({name,size=18}:{name:IconName;size?:number}){return <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth={name==='pause'?4:1.75} strokeLinejoin="round" strokeLinecap="round" aria-hidden="true"><path d={icons[name]}/></svg>}
export function Brand(){return <div className="brand"><span><Icon name="tower" size={24}/></span><span className="mark">Fly</span> from ALDER</div>}
export function IButton({icon,label,onClick,active=false,show=false,disabled=false}:{icon:IconName;label:string;onClick:()=>void;active?:boolean;show?:boolean;disabled?:boolean}){return <button type="button" title={label} aria-label={label} className={'tool '+(active?'active':'')} onClick={onClick} disabled={disabled}><Icon name={icon}/>{show&&<span>{label}</span>}</button>}
export function Dialog({children,title,close,wide=false}:{children:ReactNode;title:string;close?:()=>void;wide?:boolean}){
 const ref=useRef<HTMLDialogElement>(null)
 useEffect(()=>{const d=ref.current!;d.showModal();return()=>d.close()},[])
 return <dialog ref={ref} className={wide?'wide':''} onCancel={e=>{e.preventDefault();close?.()}} onPointerDown={e=>{if(e.target===ref.current)close?.()}}><section className="dialog-box"><header><h2>{title}</h2>{close&&<IButton icon="close" label="Close" onClick={close}/>}</header><div className="dialog-body">{children}</div></section></dialog>
}
export function Segment<T extends string|number>({value,choices,onChange,label}:{value:T;choices:[T,string][];onChange:(v:T)=>void;label:string}){return <div className="segment" role="group" aria-label={label}>{choices.map(([k,t])=><button key={k} aria-pressed={value===k} onClick={()=>onChange(k)}>{t}</button>)}</div>}
function RadioGroup<T extends string>({values,value,set,label}:{values:Record<T,string>;value:T;set:(t:T)=>void;label:string}){
 return <div className="field"><span>{label}</span><Segment label={label} choices={Object.entries(values) as [T,string][]} value={value} onChange={set}/></div>
}
export function Toggle({label,checked,set}:{label:string;checked:boolean;set:(v:boolean)=>void}){return <label className="toggle"><span>{label}</span><input type="checkbox" checked={checked} onChange={e=>set(e.target.checked)}/></label>}
export function Controls(){
 return <><p>Click any flight strip or amber aircraft to select it, then issue a clearance. Give the crew a moment to read it back before they move, and keep the runway clear as arrivals come down final.</p>
 <div className="shortcuts">{Object.values(commands).map(([key,label])=><div key={label}><kbd>{key}</kbd>{label}</div>)}</div>
 <h3>Runways &amp; radio</h3>
 <p>Hover a runway to preview the route in amber, then click to assign it. Changing a landing runway cancels the previous landing clearance. Cyan shows the active track. On the ground, assigning a runway never releases the brakes on its own — taxiing departures switch smoothly at the next forward junction after readback.</p>
 <p>Watch the TX and readback bar while crews prep. <b>TWR</b> is the shared tower frequency, <b>RAMP</b> tunes into the selected aircraft's ground crew headset, and <b>ALL</b> combines both.</p>
 <h3>Ground movement</h3>
 <p>Approve pushback with <b>P</b>. Once the tug clears and engines are running, click the dashed destination or press <b>T</b> to taxi. Use <b>H</b> to hold position, <b>L</b> to line up and wait, and <b>K</b> to clear for takeoff. You can cancel a queued or transmitting call with <b>×</b> before the crew starts responding.</p>
 <p>Once an arrival vacates the runway, hand it over with <b>Contact Ground</b> before taxiing to a stand. Passing 1,000 ft on climb-out, send departures over with <b>Contact Departure</b>. Runway crossings always hold short at the bar — clear the crossing with <b>X</b>, then issue onward taxi on the far side.</p>
 <h3>Scope shortcuts</h3><div className="shortcuts">{[['Tab','Next aircraft waiting'],['Space','Pause / resume'],['1','15 NM radar'],['2','4 NM final'],['3','Active threshold'],['V','Velocity vector'],['Shift + drag','Measure distance'],['Wheel','Zoom'],['Drag','Pan'],['Esc','Deselect'],['R','Radar panel'],['/','Command bar'],['?','Controls']].map(([key,label])=><div key={key}><kbd>{key}</kbd>{label}</div>)}</div>
 <h3>Radio command bar</h3><p>Type a callsign and clearance — or skip the callsign to talk to the selected aircraft. Press <b>Tab</b> to autocomplete callsigns, verbs, and taxiways. If a pilot mishears a readback, jump in with <b>Correct readback</b> or <b>Say again</b> before the timer runs out.</p>
 <dl className="examples">{[['BAW42A RWY 27R','Assign a runway'],['BAW42A PUSH','Approve pushback'],['BAW42A TAXI N1 VIA A','Taxi via named taxiways'],['VIR12 TAXI T5A-1','Taxi to a stand'],['BAW42A HOLD','Hold position'],['QTR8 CROSS 27L','Cross runway 27L'],['BAW42A C27L','Clear to land on 27L'],['VIR12 LUAW','Line up and wait'],['VIR12 CTO 27R','Clear for takeoff on 27R'],['QTR8 X27L','Cross runway 27L'],['DLH11 GA','Go around'],['DLH11 HDG 270','Assign a heading'],['BAW42A SPD 160','Hold 160 kt to 4 DME'],['BAW42A J N2','Change holding point to N2']].map(([x,y])=><div key={x}><dt>{x}</dt><dd>{y}</dd></div>)}</dl></>
}
export function Settings({prefs,set,sim,notify}:{prefs:Preferences;set:(v:Preferences)=>void;sim?:Simulation|null;notify?:(msg:string)=>void}){
 const update=(x:Partial<Preferences>)=>set({...prefs,...x})
 const [,redraw]=useState(0)
 const s=sim?.state
 return <>
 {sim&&s&&<>
  <h3>Airfield &amp; traffic controls</h3>
  <Toggle
   label="Receive arriving aircraft"
   checked={!s.arrivalsPaused}
   set={enabled=>{
    const res=sim.setArrivalsEnabled?.(enabled)
    redraw(n=>n+1)
    if(res&&notify)notify(res.message)
   }}
  />
  {s.runways.map((r,i)=>{
   const westId=r.id.startsWith('27')?r.id:r.reciprocal
   const eastId=r.id.startsWith('09')?r.id:r.reciprocal
   const stripName=i===0?'Northern runway':'Southern runway'
   return <React.Fragment key={westId}>
    <div className="field">
     <span>{stripName} · Direction</span>
     <Segment<string>
      label={stripName+' direction'}
      choices={[[westId,westId+' (West)'],[eastId,eastId+' (East)']]}
      value={r.id}
      onChange={targetId=>{
       const res=sim.setRunwayDirection?.(r.id,targetId)
       redraw(n=>n+1)
       if(res&&notify)notify(res.message)
      }}
     />
    </div>
    <div className="field">
     <span>Runway {r.id} · Mode</span>
     <Segment<'CLOSED'|'ARR'|'DEP'|'MIX'>
      label={'Runway '+r.id+' mode'}
      choices={[['CLOSED','Off'],['ARR','Arr only'],['DEP','Dep only'],['MIX','Mixed']]}
      value={r.active}
      onChange={mode=>{
       const res=sim.setRunwayMode?.(r.id,mode)
       redraw(n=>n+1)
       if(res&&notify)notify(res.message)
      }}
     />
    </div>
   </React.Fragment>
  })}
  <p className="note">Each runway’s direction (27R/09L, 27L/09R) and mode (Off, Arr only, Dep only, Mixed) can be controlled independently.</p>
  <h3>Display &amp; audio</h3>
 </>}
 <RadioGroup values={{Auto:'Auto',Day:'Day',Obsidian:'Obsidian',Dusk:'Dusk',Night:'Night'}} value={prefs.theme} set={theme=>update({theme})} label="Lighting"/>
 <Toggle label="Show taxiway labels" checked={prefs.taxi} set={taxi=>update({taxi})}/>
 <Toggle label="Landside life (roads, cars, people)" checked={prefs.landside!==false} set={landside=>update({landside})}/>
 <Toggle label="High contrast · colour-blind friendly" checked={prefs.contrast} set={contrast=>update({contrast})}/>
 <Toggle label="Radio & warning audio" checked={!prefs.muted} set={x=>update({muted:!x})}/>
 {'speechSynthesis' in window&&<Toggle label="Voice synthesis for tower & pilot calls" checked={prefs.voice} set={voice=>update({voice,muted:voice?false:prefs.muted})}/>}
 <Toggle label="Show quick guide on next shift" checked={prefs.tutorial} set={tutorial=>update({tutorial})}/>
 <div className="field"><span>Projected track</span><Segment<number> value={prefs.vector} choices={[[0,'Off'],[30,'30 sec'],[60,'60 sec']]} onChange={vector=>update({vector})} label="Projected track"/></div>
 <p className="note">Built for simulation and fun — airport layout, weather, and ATC procedures are modelled for gameplay, not real-world navigation.</p></>
}
export function History({start}:{start:(o:Options)=>void}){
 const h=restore<HistoryEntry[]>('history',[])
 return h.length?<><p>Personal best: <b>{Math.max(0,...h.filter(r=>r.completed).map(r=>r.score))}</b> · saved locally in this browser</p>{h.map(r=><button className="record" key={r.id} onClick={()=>start(r.options)}><span><strong>{r.options.airport} · {modes[r.options.mode]}</strong><small>{r.options.seed} · {time(r.time)} · {r.movements} movements</small></span><span>{r.score} pts · {r.completed?r.grade:'Ended early'}<small>Replay seed</small></span></button>)}</>:<p>Finish a shift to log your score here and replay the same traffic anytime.</p>
}
export function Sliders({weather,set,traffic,onTraffic}:{weather:Weather;set:(v:Partial<Weather>)=>void;traffic?:number;onTraffic?:(v:number)=>void}){
 function slider(label:string,v:number,min:number,max:number,step:number,suffix:string,update:(v:number)=>void){return <label className="slider"><span>{label}</span><input type="range" min={min} max={max} step={step} value={v} onChange={e=>update(+e.target.value)}/><b>{Math.round(v)}{suffix}</b></label>}
 return <div className="sliders">{onTraffic&&slider('Traffic',(traffic??1)*100,0,200,10,'%',v=>onTraffic(v/100))}
 {slider('Direction',weather.windDir,0,359,1,'°',windDir=>set({windDir}))}
 {slider('Wind',weather.windSpeed,0,40,1,' kt',windSpeed=>set({windSpeed,gust:windSpeed}))}
 {slider('Visibility',weather.visibility,100,16000,100,' m',visibility=>set({visibility}))}
 {slider('Ceiling',weather.ceiling,100,8000,100,' ft',ceiling=>set({ceiling}))}
 {slider('Temperature',weather.temperature,-5,40,1,'°C',temperature=>set({temperature}))}<label className="field surface"><span>Runway surface</span><span className="select-wrap"><select value={weather.surface} onChange={e=>set({surface:e.target.value as Weather['surface']})}><option value="DRY">Dry</option><option value="DAMP">Damp</option><option value="WET">Wet</option><option value="CONTAMINATED">Standing water</option></select><Icon name="expand"/></span></label></div>
}
export const atisWord=(code:string)=>'Alpha Bravo Charlie Delta Echo Foxtrot Golf Hotel India Juliett Kilo Lima Mike November Oscar Papa Quebec Romeo Sierra Tango Uniform Victor Whiskey X-ray Yankee Zulu'.split(' ')[code.charCodeAt(0)-65]?.toUpperCase()??code
export function WindRose({dir}:{dir:number}){return <svg className="windrose" width={42} height={42} viewBox="0 0 42 42" fill="none" aria-hidden="true"><circle cx="21" cy="21" r="18" stroke="currentColor"/>{Array.from({length:16},(_,i)=><path key={i} d={'M21 3v'+(i%4?2:4)} transform={'rotate('+i*22.5+' 21 21)'} stroke="currentColor"/>)}<path d="M21 8 26 26 21 23 16 26Z" fill="var(--accent)" transform={'rotate('+dir+' 21 21)'}/></svg>}
export function WeatherPanel({sim,notify,prefs,setPrefs}:{sim:Simulation;notify:(s:string)=>void;prefs:Preferences;setPrefs:(p:Preferences)=>void}){
 const s=sim.state,w=s.weather,us=false
 const average=averageWind(s.windObservations,s.time)
 const [,redraw]=useState(0)
 function apply(patch:Partial<Weather>){const r=sim.configureWeather(patch);redraw(n=>n+1);if(!r.ok)notify(r.message)}
 useEffect(()=>{const timer=window.setInterval(()=>redraw(n=>n+1),500);return()=>clearInterval(timer)},[sim])
 const avg=average?(average.direction===null?'Calm':pad(Math.round(average.direction)%360||360,3)+'° / '+Math.round(average.speed)+' kt'):'Awaiting samples'
 return <><div className="wx-head"><WindRose dir={w.windDir}/><div><strong>{wind(w)}</strong> · {w.temperature.toFixed(0)}°C · {w.surface}<small>{w.lvp?'Low visibility procedures':w.vmc?'Visual conditions':'Instrument conditions'} · {Math.round(w.visibility)} m visibility · {Math.round(w.ceiling)} ft ceiling</small></div></div>
 <p className="raw">{w.metar}</p><h3>ATIS · {atisWord(w.atis)}</h3><p>{s.config} · {us?'Altimeter '+(w.pressure*.029529983).toFixed(2)+' inHg':'QNH '+Math.round(w.pressure)+' hPa'}</p>
 <div className="rwy-card"><b>Virtual anemometer</b><span>Current {Math.round(w.windSpeed)} kt</span><span>Gust {w.gust>w.windSpeed?Math.round(w.gust)+' kt':'none reported'}</span><span>2-minute avg {avg}{average&&average.seconds<120?' ('+average.seconds+' s sampled)':''}</span></div>
 {s.runways.filter(r=>r.active!=='CLOSED').map(r=><div key={r.id} className="rwy-card"><b>{r.id} · {r.active}</b><span>{r.headwind>=0?'Head':'Tail'} {Math.round(Math.abs(r.headwind))} KT</span><span>Cross {Math.round(Math.abs(r.crosswind))} KT</span><span>{r.status}</span></div>)}
 {w.lvp?<p>RVR · Touchdown / midpoint / rollout<br/><b>{w.rvr.map(v=>us?ft(v):Math.round(v)).join(' / ')} {us?'ft':'m'}</b></p>:<p className="note">RVR stations report when low visibility procedures are active.</p>}
 <h3>Airfield lights</h3><p className="note">Adjust the simulated fixtures in the airport view. Safety stop-bars are not affected.</p>
 {lightCircuits.map(([key,label])=><div className="field" key={key}><span>{label}</span><Segment<number> label={label} choices={[[1,'1'],[2,'2'],[3,'3'],[4,'4'],[5,'5']]} value={lightLevel(prefs[key])} onChange={step=>setPrefs({...prefs,[key]:step})}/></div>)}
 {s.options.mode==='sandbox'&&<><h3>Sandbox conditions</h3><Sliders weather={w} set={apply}/></>}
 <button className="secondary block" onClick={()=>{const result=sim.changeConfiguration();redraw(n=>n+1);notify(result.message)}}>Change runway configuration</button><p className="note">Clear the runway and land or divert traffic inside 6 NM first.</p></>
}
type Page='settings'|'controls'|'history'|'weather'|'end'|'debrief'|'error'|null
export type Panel=Page
function formatSavedAgo(ts:number){
 const mins=Math.max(0,Math.floor((Date.now()-ts)/60000))
 if(mins<1)return 'Just now'
 if(mins<60)return mins+'m ago'
 const hrs=Math.floor(mins/60)
 if(hrs<24)return hrs+'h ago'
 return Math.floor(hrs/24)+'d ago'
}
export function Launch({start,resumeSaved,prefs,open}:{start:(o:Options)=>void;resumeSaved?:(record:SavedShiftRecord)=>void;prefs:Preferences;open:(p:Page)=>void}){
 const availableAirports=listAirports()
 const [o,set]=useState<Options>(()=>({...defaults,...restore<Partial<Options>>('last',{}),seed:seed()}))
 const airportMod=getAirport(o.airport)
 const update=(patch:Partial<Options>)=>set({...o,...patch})
 const sim=React.useMemo(()=>createSimulation({...o,airport:airportMod.meta.id,seed:o.seed.padEnd(8,'0')}),[o,airportMod.meta.id])
 const s=sim.state,sandbox=o.mode==='sandbox'
 const [extra,expand]=useState(false)
 const [savedShift,setSavedShift]=useState<SavedShiftRecord|null>(()=>loadSavedShift())
 const history=React.useMemo(()=>restore<HistoryEntry[]>('history',[]),[])
 const last=history[0]
 const [zoom,resetZoom]=useState(0)
 const seedOK=/^[A-Z0-9]{8}$/.test(o.seed)
 const hint=!seedOK?'Enter an 8-character seed to begin.':sandbox?'Live weather sliders, pause, and 30s rewind unlocked.':o.difficulty==='practice'?'Pause anytime with Space · 30s rewind enabled · Autosaves every 5 min.':o.difficulty==='ranked'?'No rewinds in Ranked · Autosaves every 5 min.':'Hardcore: no pause or rewind · Live weather hazards active.'

 const presetChips:[Options['preset'],IconName,string,string][]=[
  ['calm','sun','CAVOK','Clear skies · 11 kt westerly · VMC'],
  ['crosswind','wind','Wind','20G29 kt gusty crosswind · active shear'],
  ['front','storm','Front','Passing weather front · shifting wind & rain'],
  ['fog','fog','LVP','450 m RVR fog · CAT III low visibility'],
 ]
 const modeItems:[Options['mode'],IconName,string,string][]=[
  ['shift','clock','Shift','Timed ATC shift with debrief & grade'],
  ['endless','infinity','Endless','Continuous operations with no time limit'],
  ['sandbox','settings','Sandbox','Live weather sliders, pause & 30s rewind'],
 ]
 const diffItems:[Options['difficulty'],IconName,string,string][]=[
  ['practice','shield','Practice','Pause anytime · 30s rewind · Autosave 5m'],
  ['ranked','radar','Ranked','No rewinds · Official shift score · Autosave 5m'],
  ['hardcore','alert','Hardcore','No pause or rewind · Live weather hazards'],
 ]

 return <div className="launch gx-launch ws-launch">
  <div className="ws-launch-bg">
   <Scope sim={sim} view="airport" selected="" onSelect={()=>{}} prefs={o.night?{...prefs,theme:'Night'}:prefs} camera={{preset:0,change:zoom}} preview/>
   <div className="ws-launch-vignette" aria-hidden="true"/>
  </div>

  <header className="top ws-launch-top">
   <div className="ws-brand-lockup" title={`${airportMod.meta.name} · ${airportMod.meta.towerCallsign}`}>
    <div className="ws-brand-line">
     <img className="ws-brand-logo" src="./aeroheathrow-logo.svg" alt="Fly from ALDER"/>
     <span className="ws-brand-sep">//</span>
     <span className="ws-brand-icao">{airportMod.meta.id}</span>
    </div>
   </div>
   <div className="ws-launch-live-pill" data-tip={`${airportMod.meta.name} live ATIS · ${s.weather.lvp?'CAT III LVP':s.weather.vmc?'VMC':'IMC'} · ${s.weather.surface}`}>
    <span className="ws-live-dot" aria-hidden="true"/>
    <span>{time(s.zulu,true)}Z</span>
    <span>·</span>
    <span>{wind(s.weather)}</span>
    <span>·</span>
    <span>RWY {s.config}</span>
   </div>
   <div className="grow"/>
   <IButton icon="history" label="History" onClick={()=>open('history')}/>
   <IButton icon="keyboard" label="Controls" onClick={()=>open('controls')}/>
   <IButton icon="settings" label="Settings" onClick={()=>open('settings')}/>
  </header>

  <main className="ws-launch-main">
   <section className="ws-launch-hero" aria-label="Airport briefing">
    <div className="ws-hero-badge">
     <b>{airportMod.meta.id}</b>
     <span>{airportMod.meta.elevationFt} FT</span>
    </div>
    <h1>{airportMod.meta.name}</h1>

    {savedShift&&resumeSaved&&(
     <div className="ws-resume-card">
      <div className="ws-resume-head">
       <span className="ws-resume-tag">{savedShift.reason==='auto'?'AUTOSAVE':'SAVED'}</span>
       <small>{formatSavedAgo(savedShift.savedAt)} · {time(savedShift.meta.zulu%86400,true)}Z</small>
       <div className="ws-resume-stats">
        <span data-tip="Active aircraft"><Icon name="airport" size={12}/><b>{savedShift.meta.aircraftCount}</b></span>
        <span data-tip="Completed movements"><Icon name="check" size={12}/><b>{savedShift.meta.movements}</b></span>
        <span data-tip="Safety rating"><Icon name="shield" size={12}/><b>{savedShift.meta.safety.toFixed(0)}%</b></span>
        <span data-tip="Shift score"><b>{savedShift.meta.score}</b></span>
       </div>
       <button type="button" className="ws-resume-discard" title="Discard saved shift" aria-label="Discard saved shift" onClick={()=>{clearSavedShift();setSavedShift(null)}}>
        <Icon name="close" size={13}/>
       </button>
      </div>
      <button type="button" className="ws-resume-btn" onClick={()=>resumeSaved(savedShift)}>
       <Icon name="play" size={15}/>Continue Saved Shift <span>{savedShift.meta.seed}</span>
      </button>
     </div>
    )}

    <div className="ws-hero-wx-card">
     <WindRose dir={s.weather.windDir}/>
     <div data-tip={`${s.weather.lvp?'CAT III LVP':s.weather.vmc?'VMC':'IMC'} · Surface ${s.weather.surface} · ${s.weather.temperature.toFixed(0)}°C`}>
      <b>{wind(s.weather)}</b>
      <small>{s.weather.lvp?'LVP':s.weather.vmc?'VMC':'IMC'} · {s.weather.surface} · {s.weather.temperature.toFixed(0)}°C</small>
     </div>
     <div className="ws-hero-rwy-col" data-tip="Active runway configuration">
      <b>RWY {s.config}</b>
      <small>{s.runways.filter(r=>r.active!=='CLOSED').map(r=>r.id+' '+r.active).join(' · ')}</small>
     </div>
     <button type="button" className="ws-hero-reset" onClick={()=>resetZoom(n=>n+1)} data-tip="Reset airfield camera" aria-label="Reset map view">
      <Icon name="focus" size={15}/>
     </button>
    </div>
   </section>

   <section className="ws-launch-card" aria-label="Session setup">
    <div className="ws-card-title-row">
     <h2>New Shift</h2>
     <div className="ws-card-tools">
      <button type="button" className="ws-quick-reset" title="Reset to 15m practice CAVOK" onClick={()=>{set({...defaults,duration:15,seed:seed()});expand(false)}}>
       <Icon name="replay" size={13}/>Easy setup
      </button>
     </div>
    </div>

    <div className="ws-launch-body">
     {availableAirports.length>1&&(
      <div className="field">
       <span>Airport</span>
       <Segment label="Airport" choices={availableAirports.map(a=>[a.meta.id,a.meta.id])} value={airportMod.meta.id} onChange={airport=>update({airport})}/>
      </div>
     )}

     <div className="field">
      <span>Mode</span>
      <div className="ws-icon-seg" role="group" aria-label="Mode">
       {modeItems.map(([id,icon,label,tip])=>(
        <button key={id} type="button" aria-pressed={o.mode===id} title={tip} onClick={()=>update({mode:id,turnaroundRate:1,difficulty:id==='sandbox'?'practice':o.difficulty,weather:undefined,traffic:1})}>
         <Icon name={icon} size={14}/><span>{label}</span>
        </button>
       ))}
      </div>
     </div>

     {o.mode==='shift'&&(
      <div className="field">
       <span>Duration</span>
       <Segment<15|30|60> value={o.duration} choices={[[15,'15m'],[30,'30m'],[60,'60m']]} onChange={duration=>update({duration})} label="Duration"/>
      </div>
     )}

     {!sandbox&&(
      <div className="field">
       <span>Difficulty</span>
       <div className="ws-icon-seg" role="group" aria-label="Difficulty">
        {diffItems.map(([id,icon,label,tip])=>(
         <button key={id} type="button" aria-pressed={o.difficulty===id} title={tip} onClick={()=>update({difficulty:id})}>
          <Icon name={icon} size={14}/><span>{label}</span>
         </button>
        ))}
       </div>
      </div>
     )}

     <div className="field">
      <span>Weather</span>
      <div className="ws-wx-grid" role="group" aria-label="Weather preset">
       {presetChips.map(([id,icon,label,tip])=>(
        <button key={id} type="button" aria-pressed={o.preset===id} title={tip} onClick={()=>update({preset:id,weather:undefined})}>
         <Icon name={icon} size={16}/>
         <strong>{label}</strong>
        </button>
       ))}
      </div>
     </div>

     {sandbox&&(
      <div className="field">
       <span>Turnaround</span>
       <Segment<1|2> label="Turnaround speed" choices={[[1,'1× Real'],[2,'2× Fast']]} value={o.turnaroundRate??1} onChange={turnaroundRate=>update({turnaroundRate})}/>
      </div>
     )}

     {sandbox&&<Sliders weather={s.weather} set={patch=>update({weather:{...o.weather,...patch}})} traffic={o.traffic} onTraffic={traffic=>update({traffic})}/>}

     {!sandbox&&(
      <div className="ws-chip-toggles">
       <button type="button" className="ws-chip-btn" aria-pressed={o.traffic===1.25} title="Peak arrival bank (1.25× traffic density)" onClick={()=>update({traffic:o.traffic===1.25?1:1.25})}>
        <Icon name="radar" size={14}/><span>Peak Bank</span>
       </button>
       <button type="button" className="ws-chip-btn" aria-pressed={!!o.night} title="Reduced night visibility & braking rules (game clock starts at 06:00Z)" onClick={()=>update({night:!o.night})}>
        <Icon name="moon" size={14}/><span>Night</span>
       </button>
       <button type="button" className="ws-chip-btn" aria-pressed={!!o.emergencies} title="Enable random in-flight & runway emergencies" onClick={()=>update({emergencies:!o.emergencies})}>
        <Icon name="alert" size={14}/><span>Emergencies</span>
       </button>
       <button type="button" className="ws-chip-btn" aria-pressed={!!o.maintenance} title="Single-runway maintenance (Mixed Mode)" onClick={()=>update({maintenance:!o.maintenance})}>
        <Icon name="wrench" size={14}/><span>1-RWY Maint</span>
       </button>
      </div>
     )}

     <div className="seed ws-seed-row">
      <label title="8-character deterministic traffic & weather seed">
       <span>Seed</span>
       <input aria-label="Session seed" aria-invalid={!seedOK} spellCheck={false} autoComplete="off" maxLength={8} value={o.seed} onChange={e=>update({seed:e.target.value.toUpperCase().replace(/[^0-9A-Z]/g,'')})}/>
      </label>
      <IButton label="Random seed" icon="shuffle" onClick={()=>update({seed:seed()})}/>
      <button type="button" className="more" aria-expanded={extra} title="Custom layouts & extra toggles" onClick={()=>expand(!extra)}>
       <Icon name={extra?'minus':'plus'} size={14}/>
      </button>
     </div>

     {extra&&<div className="gx-optional">
      {sandbox&&<>
       <Toggle label="Night operations" checked={!!o.night} set={night=>update({night})}/>
       <Toggle label="Emergency events" checked={!!o.emergencies} set={emergencies=>update({emergencies})}/>
       <Toggle label="Single-runway maintenance" checked={!!o.maintenance} set={maintenance=>update({maintenance})}/>
      </>}
      <AirportMods key={o.airport} airport={o.airport} onChange={()=>update({})}/>
     </div>}

     {last&&!savedShift&&(
      <button type="button" className="gx-last" title="Replay previous session with same seed & weather" onClick={()=>start(last.options)}>
       <Icon name="replay" size={14}/>Replay last session <span>{last.options.airport} · {last.score} pts</span>
      </button>
     )}
     {!last&&!savedShift&&(
      <p className="ws-micro-tip" title="Select an arrival when Approach hands it over — departures build up as landed aircraft turn around.">
       <Icon name="radar" size={12}/><span>Select an arrival on final to begin.</span>
      </p>
     )}
    </div>

    <footer className="ws-launch-footer">
     <button type="button" className="primary block start" disabled={!seedOK} title={hint} onClick={()=>start(o)}>
      <Icon name="play" size={16}/>Start {modes[o.mode].toLowerCase()} <span>{o.mode==='shift'?o.duration+'m':airportMod.meta.id}</span>
     </button>
     {!seedOK&&<p className="setup-note" role="status">{hint}</p>}
    </footer>
   </section>
  </main>
 </div>
}
