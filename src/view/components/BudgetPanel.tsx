import {useState,useEffect} from 'react'
import {reportBudget,resetBudget} from '../../controller/telemetry/frameBudget'
export let showBudget=false
export function toggleBudget(){window.dispatchEvent(new Event('twr:toggle-budget'))}
export function enableBudget(next:boolean){showBudget=next}
export function BudgetPanel(){
 const [visible,toggle]=useState(()=>showBudget||new URLSearchParams(location.search).has('performance'))
 const [sample,setSample]=useState(reportBudget)
 useEffect(()=>{
  const key=(e:KeyboardEvent)=>{if(e.key==='F8'&&!e.repeat){e.preventDefault();toggle(x=>!x)}}
  const change=()=>toggle(x=>!x);window.addEventListener('twr:toggle-budget',change);window.addEventListener('keydown',key)
  return ()=>{window.removeEventListener('keydown',key);window.removeEventListener('twr:toggle-budget',change)}
 },[])
 useEffect(()=>{
  if(!visible)return
  resetBudget()
  const task=setInterval(()=>setSample(reportBudget()),750)
  return ()=>clearInterval(task)
 },[visible])
 if(!visible)return null
 return <button className="budget-panel" title="Hide frame telemetry (F8)" onClick={()=>toggle(false)}>
 {sample.aircraft} aircraft · {sample.fps} fps · {sample.samples} frames<br/>
 p95 · interval {sample.intervalP95} ms · sim + draw {sample.cpuP95} ms
 {sample.heapMB!==null&&<><br/>JS heap {sample.heapMB} MiB</>}
 </button>
}
