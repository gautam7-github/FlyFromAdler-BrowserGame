import {enableBudget,showBudget} from './BudgetPanel'
import {useState} from 'react'
import type {Airport} from '../../model'
import {download} from '../../controller/core'
import {installLayout,modified,original,resetLayout} from '../../controller/airport/airport'
export function AirportMods({airport,onChange}:{airport:Airport;onChange?:()=>void}){
 const [note,setNote]=useState(''),[dragging,drag]=useState(false)
 async function apply(file?:File){
  if(!file)return
  try{
   if(!/\.json$/i.test(file.name)||file.size>1048576)throw Error('Choose a .json file up to 1 MiB.')
   installLayout(airport,await file.text());setNote('Layout active until reset or reload.');onChange?.()
  }catch(e){setNote(e instanceof Error?'Not loaded: '+e.message:'Not loaded. Check the JSON format.')}
 }
 return <div className={'mod-drop'+(dragging?' dragging':'')} onDragOver={e=>{e.preventDefault();drag(true)}} onDragLeave={()=>drag(false)} onDrop={e=>{e.preventDefault();drag(false);void apply(e.dataTransfer.files[0])}}>
 <label>Drop {airport} airport.json or <strong>browse</strong><input type="file" accept=".json,application/json" onChange={e=>{void apply(e.target.files?.[0]);e.target.value=''}}/></label>
 <button type="button" onClick={()=>download(airport+'.json',JSON.stringify(original(airport),null,2),'application/json')}>Template</button>
 {modified(airport)&&<button type="button" onClick={()=>{resetLayout(airport);setNote('Default restored.');onChange?.()}}>Reset layout</button>}
 <label style={{flexBasis:"100%"}}><input style={{position:"static",opacity:1,width:16}} type="checkbox" defaultChecked={showBudget} onChange={e=>enableBudget(e.target.checked)}/> Sandbox performance monitor · F8</label>
 {note&&<small role="status">{note}</small>}</div>
}
