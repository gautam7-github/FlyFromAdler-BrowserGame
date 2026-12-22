import WorkerClient from '../../controller/telemetry/metrics.worker?worker&inline'
import {summarize} from '../../controller/telemetry/metrics'
import {modified} from '../../controller/airport/airport'
import {useEffect,useState,useRef} from 'react'
import type {Simulation,Incident,SimState} from '../../model/types'
import {csv,download,time,ft} from '../../controller/core'
function Replay({event,state}:{event:Incident;state:SimState}){
 const [index,move]=useState(event.replay.length-1),frame=event.replay[index]
 if(!frame)return <p>No earlier radar samples.</p>
 const subject=frame.aircraft.find(a=>event.callsign.includes(a.callsign))??frame.aircraft[0]
 const x=subject?.x??0,y=subject?.y??0,R=12000
 const X=(v:number)=>330+(v-x)*660/R,Y=(v:number)=>115-(v-y)*660/R
 return <div className="replay"><svg viewBox="0 0 660 230" width="100%" aria-label={'Radar replay at '+time(frame.time)}>
 {[1,2,3].map(i=><circle key={i} cx="330" cy="115" r={i*101.86} fill="none" stroke="#354d60"/>)}
 {state.runways.map(r=><line key={r.id} x1={X(r.start.x)} y1={Y(r.start.y)} x2={X(r.end.x)} y2={Y(r.end.y)} stroke="#8ca6ba" strokeWidth="3"/>)}
 {frame.aircraft.map((a,i)=><g key={a.callsign} transform={'translate('+X(a.x)+' '+Y(a.y)+')'} fill={a===subject?'#fbb65c':'#c1dbec'}><path d="M0 -7 5 5 0 3 -5 5Z" transform={'rotate('+a.heading*180/Math.PI+')'}/><text x="8" y={i%2?15:-11} fontSize="12">{a.callsign} {ft(a.z)} FT</text></g>)}</svg>
 <label>Replay · {time(frame.time)}<input aria-label="Incident timeline" type="range" min={0} max={event.replay.length-1} value={index} onChange={e=>move(+e.target.value)}/></label></div>
}
function Bars({data,labels}:{data:number[];labels:string[]}){return <div className="bars">{data.map((v,i)=><div key={i} title={labels[i]+' · '+v}><span>{v}</span><i style={{height:Math.max(1,v*65/Math.max(1,...data))}}/><small>{labels[i]}</small></div>)}</div>}
export function Debrief({sim,done,again}:{sim:Simulation;done:()=>void;again:()=>void}){
 const s=sim.state,st=s.stats,[focus,set]=useState(-1)
 const [metrics,publish]=useState<ReturnType<typeof summarize>|null>(null)
 useEffect(()=>{
  const input={history:st.history,separations:st.separations,time:s.time}
  let worker:Worker|undefined,settled=false
  const done=(data:ReturnType<typeof summarize>)=>{if(!settled){settled=true;publish(data);worker?.terminate()}}
  const fallback=()=>{if(!settled)done(summarize(input))}
  const timeout=setTimeout(fallback,1800)
  try{
   worker=new WorkerClient()
   worker.onmessage=e=>done(e.data);worker.onerror=fallback;worker.postMessage(input)
  }catch{fallback()}
  return ()=>{settled=true;clearTimeout(timeout);worker?.terminate()}
 },[sim])
 const {bins,separations,rot}=metrics??{bins:[],separations:[],rot:[]}
 const root=s.airport+'-'+s.seed
 const replay=useRef<HTMLDivElement>(null)
 const review=(i:number)=>{set(i);requestAnimationFrame(()=>{replay.current?.scrollIntoView({block:'nearest'});replay.current?.querySelector('input')?.focus({preventScroll:true})})}
 const biggest=st.incidents.reduce((best,event,i)=>!event.replay.length?best:best<0||Math.abs(event.penalty)>Math.abs(st.incidents[best].penalty)?i:best,-1)
 const completed=s.ended&&s.duration>0&&s.time>=s.duration-.1
 return <><div className="report gx-report"><b aria-label={'Grade '+st.grade}>{st.grade}</b><div><h2>{st.score} points</h2><p>{s.airport} · {s.seed} · {time(s.time)} {completed?'· Shift complete':s.duration?'· Ended early':''}</p></div><div className="gx-retry"><button className="secondary" onClick={again}>Replay seed</button><button className="primary" onClick={done}>New session</button></div></div>
 {biggest>=0&&<button className="gx-review" onClick={()=>review(biggest)}>Review at {time(st.incidents[biggest].time)} · {st.incidents[biggest].callsign} · {st.incidents[biggest].text} →</button>}
 <div className="summary">{[['Safety',st.safety.toFixed(0)+'%'],['Movements',st.movements],['Arrivals',st.arrivals],['Departures',st.departures],['Avg delay',st.avgDelay.toFixed(0)+' s'],['Avg ROT',st.avgRot.toFixed(0)+' s'],['Go-arounds',st.goArounds],['Crossings',st.crossings]].map(([k,v])=><div key={k}><small>{k}</small><b>{v}</b></div>)}</div>
 {(s.recovered||modified(s.airport))&&<p>Unranked · {s.recovered?'Recovered snapshot':'Custom layout'} · Not saved in history.</p>}
 {!metrics?<p role="status">Pulling together your shift debrief…</p>:<div className="graphs"><div><h3>Movements by time</h3><Bars data={bins} labels={bins.map((_,i)=>time(s.time*i/6))}/></div><div><h3>Separation samples · NM</h3><Bars data={separations} labels={['<3','3–4','4–5','5+']}/></div></div>}
 {s.arrivalFeed&&<p className="gx-arrival-debrief"><b>{s.arrivalFeed.admitted}</b> arrivals handed over from Approach. Every departure came from an aircraft you landed and turned around.</p>}
 <h3>Runway occupancy by wake category</h3>
 <div className="rot-values">{rot.map(({wake,seconds},i)=><span key={wake}>{['Light','Medium','Heavy','Super'][i]} · {seconds===null?'—':seconds+' s'}</span>)}</div>
 <h3>Incidents · {st.incidents.length}</h3>{st.incidents.length===0?<p>Clean shift — no safety incidents logged.</p>:<div className="events">{st.incidents.map((e,i)=><button className="event" key={i} aria-pressed={focus===i} onClick={()=>review(i)}><span>{time((s.zulu-s.time+e.time+86400)%86400,true)}Z · {e.callsign} · {e.text}</span><b>−{Math.abs(e.penalty)} · Replay</b></button>)}</div>}
 {focus>=0&&<div ref={replay}><Replay key={focus} state={s} event={st.incidents[focus]}/></div>}
 <div className="cta-row"><button className="secondary" onClick={()=>download(root+'.json',JSON.stringify(sim.exportTelemetry()),'application/json')}>Telemetry JSON</button><button className="secondary" disabled={!st.history.length} onClick={()=>download(root+'.csv',csv(st.history.map(m=>({...m}))),'text/csv')}>Movements CSV</button></div></>
}
