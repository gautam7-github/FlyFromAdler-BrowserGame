import React,{useEffect,useRef,useState} from 'react'
import {createRoot} from 'react-dom/client'
import {createSimulation,initRapierPhysics,type Simulation,type Options} from './model'
import {Dialog,Settings,Launch,Controls,History,WeatherPanel,type Panel} from './view/components/Chrome'
import {save,restore,prefDefaults,loadSavedShift,clearSavedShift,type Preferences,type HistoryEntry,type SavedShiftRecord} from './controller/core'
import {Game} from './view/components/Game'
import {Debrief} from './view/components/Debrief'
import {unlock,silence} from './controller/audio/audio'
import '@progress/kendo-theme-fluent/dist/fluent-main.css'
import './view/styles/base.css'
import './view/styles/play.css'
import {BudgetPanel} from './view/components/BudgetPanel'
import {modified} from './controller/airport/airport'
import './view/styles/platform.css'
import './view/styles/gx-launch.css'
import './view/styles/gx-shell.css'
import './view/styles/gx-actions.css'
import './view/styles/ops-hud.css'
import './view/styles/workstation.css'
import './view/styles/aerolight-menus.css'
import './view/styles/timetable.css'
import './view/styles/alder-v3.css'

class Boundary extends React.Component<{children:React.ReactNode;recover:()=>void;reset:()=>void;canRestore:boolean},{error:boolean}>{
 state={error:false}
 componentDidCatch(){if(this.props.canRestore){this.props.recover();this.setState({error:false})}}
 static getDerivedStateFromError(){return {error:true}}
 render(){return this.state.error?<Dialog title="Session interrupted"><p>The display encountered an error.</p>{this.props.canRestore&&<button className="primary" onClick={()=>{this.props.recover();this.setState({error:false})}}>Restore snapshot</button>}<button className="secondary" onClick={()=>{this.props.reset();this.setState({error:false})}}>New session</button></Dialog>:this.props.children}
}
function App(){
 const [prefs,set]=useState<Preferences>(()=>({...prefDefaults,...restore('prefs',{})})),[panel,open]=useState<Panel>(null),[sim,load]=useState<Simulation|null>(null),[msg,message]=useState(''),[serial,next]=useState(0)
 const timer=useRef(0),recorded=useRef<Simulation|null>(null)
 function notify(s:string){clearTimeout(timer.current);message(s);timer.current=window.setTimeout(()=>message(''),3400)}
 function setPrefs(p:Preferences){if(!p.muted)unlock();if(p.muted||!p.voice)silence();set(p);save('prefs',p)}
 function start(o:Options){
  silence();if(!prefs.muted)unlock()
  if(prefs.theme!=='Auto')setPrefs({...prefs,theme:'Auto'})
  if(modified(o.airport)&&o.mode!=='sandbox'){notify('Use Sandbox for a custom layout, or reset it in Options.');return}
  const scene=createSimulation(o);save('last',o);recorded.current=null;load(scene);next(n=>n+1);open(null);message('')
 }
 function resumeSaved(record?:SavedShiftRecord|null){
  const target=record??loadSavedShift()
  if(!target){notify('No saved shift found.');return}
  silence();if(!prefs.muted)unlock()
  const scene=createSimulation(target.payload.options)
  if(!scene.loadSave?.(target.payload)){notify('Saved shift could not be restored.');return}
  recorded.current=null;load(scene);next(n=>n+1);open(null);notify('Resumed saved shift · '+target.meta.seed)
 }
 function end(){
  if(!sim)return
  const s=sim.state,st=s.stats
  if(recorded.current!==sim&&!s.recovered&&!modified(s.airport)){
   const row:HistoryEntry={id:Date.now().toString(),options:{...s.options,seed:s.seed},score:st.score,safety:st.safety,time:s.time,movements:st.movements,grade:st.grade,completed:s.ended&&s.duration>0&&s.time>=s.duration-.1}
   save('history',[row,...restore<HistoryEntry[]>('history',[])].slice(0,50));recorded.current=sim
  }
  silence();open('debrief')
 }
 const reset=()=>{load(null);open(null);message('');silence()}
 const restored=useRef<Simulation|null>(null)
 const restoreSnapshot=()=>{
  if(!sim||restored.current===sim)return reset()
  restored.current=sim
  try{if(sim.recover()){open(null);next(n=>n+1);notify('Recovered the latest snapshot. Score excluded from history.');return}}catch{/* Keep a clean restart available. */}
  reset();notify('Session could not be restored. Please start a new session.')
 }
 useEffect(()=>{if(panel==='error'&&sim&&restored.current!==sim)restoreSnapshot()},[panel,sim])
 const close=()=>open(null)
 useEffect(()=>{function key(e:KeyboardEvent){if(!sim&&!panel&&e.key==='?')open('controls')}window.addEventListener('keydown',key);return()=>window.removeEventListener('keydown',key)},[sim,panel])
 return <div className={'app '+(prefs.contrast?'contrast':'')}>
 <Boundary recover={restoreSnapshot} reset={reset} canRestore={!!sim&&restored.current!==sim&&panel!=='debrief'}>
 {sim?.state.options.mode==='sandbox'&&<BudgetPanel key={'budget'+serial}/> }
 {sim?<Game key={serial} {...{sim,prefs,setPrefs,panel,open,notify,end}}/>:<Launch {...{start,resumeSaved,prefs,open}}/>}
 {panel==='settings'&&<Dialog title="Settings" close={close}><Settings prefs={prefs} set={setPrefs} sim={sim} notify={notify}/>{msg&&<p role="status">{msg}</p>}</Dialog>}
 {panel==='history'&&<Dialog title="Session history" close={close}><History start={start}/></Dialog>}
 {panel==='controls'&&<Dialog title="Tower controls" close={close}><Controls/></Dialog>}
 {sim&&panel==='weather'&&<Dialog title="Weather & runway operations" close={close}><WeatherPanel {...{sim,notify,prefs,setPrefs}}/>{msg&&<p role="status">{msg}</p>}</Dialog>}
 {sim&&panel==='end'&&<Dialog title="End this session?" close={close}><p>Open your debrief and export the flight log. You can replay the same seed, but this session will close.</p><div className="cta-row"><button className="secondary" onClick={close}>Resume</button><button className="primary" onClick={end}>End & debrief</button></div></Dialog>}
 {sim&&panel==='error'&&<Dialog title="Simulation stopped">{restored.current!==sim&&<button className="primary" onClick={restoreSnapshot}>Restore snapshot</button>}<button className="secondary" onClick={end}>End & debrief</button></Dialog>}
 {sim&&panel==='debrief'&&<Dialog title="Session debrief" wide><Debrief sim={sim} done={reset} again={()=>start(sim.state.options)}/></Dialog>}
 {!panel&&msg&&<div className="toast" role="status">{msg}</div>}
 </Boundary></div>
}
initRapierPhysics().finally(() => {
 createRoot(document.getElementById('root')!).render(<App/>)
})
