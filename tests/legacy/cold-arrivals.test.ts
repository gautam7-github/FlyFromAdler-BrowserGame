import {expect,it} from 'vitest'
import {createSimulation,createPreStagedTestSimulation,FT,KT,airports,glide,locate,thresholdHeight} from '../../src/model'
import {arrivalBrake,touchdownSpan} from '../../src/model/flight/arrival'

function onFinal(height:number){
 const sim=createPreStagedTestSimulation({airport:'ADLER',seed:'WETLGATE',mode:'sandbox',weather:{windSpeed:0}})
 const a=sim.state.aircraft.find(a=>a.state==='FINAL')!,r=sim.state.runways.find(r=>r.id===a.runway)!
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a);sim.state.options.traffic=0
 const z=height*FT,distance=(z-thresholdHeight(r))/glide(r),travel=r.displaced-distance
 Object.assign(a,{...locate(r,travel),distance,travel,z,cleared:true,authority:'LAND'})
 return {sim,a,r}
}

it('goes around at the stabilized gate rather than waiting for the threshold',()=>{
 const {sim,a}=onFinal(950)
 a.ias=220*KT
 sim.step(.25)
 expect(a.state).toBe('GO_AROUND')
 expect(sim.state.stats.incidents[0]?.text).toContain('Unstable approach')
})

it('shows all three runway sensors, enters LVP from a low roll-out reading, and issues a wind-shear alert',()=>{
 const sim=createSimulation({airport:'ADLER',mode:'sandbox',seed:'RVRTOWER',traffic:0})
 const atis=sim.state.weather.atis
 sim.configureWeather({rvr:[620,540,330],shear:45})
 expect(sim.state.weather.rvr).toEqual([620,540,330])
 expect(sim.state.weather.lvp).toBe(true)
 expect(sim.state.weather.atis).not.toBe(atis)
 expect(sim.state.alert).toBe('WIND SHEAR')
 expect(sim.state.radio.some(row=>row.from==='LLWAS')).toBe(true)
 sim.step(1)
 expect(sim.state.weather.rvr).toEqual([620,540,330])
 sim.configureWeather({rvr:[],shear:0})
 expect(sim.state.weather.lvp).toBe(false)
})

it('sends a pilot go-around above decision height when active shear is detected',()=>{
 const {sim,a}=onFinal(950)
 sim.configureWeather({shear:30})
 sim.step(.25)
 expect(a.state).toBe('GO_AROUND')
 expect(sim.state.radio.some(m=>m.from===a.callsign&&m.text.includes('wind shear'))).toBe(true)
})

it('models deterministic touchdown dispersion and overrides idle reverse when braking is needed',()=>{
 const {sim,a,r}=onFinal(300)
 const w=sim.state.weather
 expect(touchdownSpan(a,r,w)).toBe(touchdownSpan(a,r,w))
 expect(touchdownSpan({...a,registration:'G-FTWA'},r,w)).not.toBe(touchdownSpan({...a,registration:'G-FTWB'},r,w))
 expect(arrivalBrake(w,true,false)).toBeLessThan(arrivalBrake(w,false,false))
 expect(arrivalBrake(w,true,true)).toBe(arrivalBrake(w,false,true))
 expect(arrivalBrake({...w,surface:'CONTAMINATED'},true,false)).toBeLessThan(arrivalBrake(w,true,false))
})

it('sends the trailing aircraft around when final compresses behind a super',()=>{
 const {sim,a,r}=onFinal(850),lead=structuredClone(a)
 const travel=r.displaced+60
 Object.assign(lead,{id:'LEADFIX',callsign:'LEADFIX',type:'A388',wake:'J',travel,distance:-60,z:thresholdHeight(r),...locate(r,travel)})
 sim.state.aircraft.unshift(lead)
 sim.step(.25)
 expect(a.state).toBe('GO_AROUND')
 expect(sim.state.stats.incidents.some(i=>i.text.includes('Compressed final behind LEADFIX'))).toBe(true)
})

it('detects a parked aircraft trespassing on the active runway from actual geometry',()=>{
 const {sim,a,r}=onFinal(170),blocker=structuredClone(a)
 Object.assign(blocker,{id:'BLOCKER',callsign:'BLOCKER',kind:'departure',state:'PARKED_AT_STAND',authority:null,z:0,gs:0,...locate(r,r.length*.55)})
 sim.state.aircraft.push(blocker)
 sim.step(.25)
 expect(a.state).toBe('GO_AROUND')
 expect(sim.state.stats.incidents.some(i=>i.text.includes('Runway incursion'))).toBe(true)
})

it('denies a connected crossing when the same runway is ILS-protected',()=>{
 const sim=createPreStagedTestSimulation({airport:'ADLER',mode:'sandbox',seed:'ILSAREA1',weather:{windSpeed:0}})
 const a=sim.state.aircraft.find(a=>a.crossRunway)!,lead=sim.state.aircraft.find(a=>a.state==='FINAL')!
 const r=sim.state.runways.find(r=>r.id===a.crossRunway)!
 Object.assign(lead,{runway:r.id,distance:4*1852,z:1300*FT,...locate(r,r.displaced-4*1852)})
 sim.state.aircraft.splice(0,sim.state.aircraft.length,a,lead);sim.state.options.traffic=0
 sim.configureWeather({ceiling:720,visibility:2900})
 expect(sim.state.weather.lvp).toBe(false)
 expect(sim.command(a.id,'cross')).toEqual(expect.objectContaining({ok:false,message:expect.stringMatching(/ILS critical/i)}))
 expect(a.pending).toBeNull()
})

it('refuses an unknown named exit without disturbing landing rollout authority',()=>{
 const {sim,a,r}=onFinal(400)
 for(let n=0;n<100&&!['ROLLOUT','GO_AROUND'].includes(a.state);n++)sim.step(1)
 expect(a.state).toBe('ROLLOUT')
 expect(r.exits.some(e=>e.id==='NOT-AN-EXIT')).toBe(false)
 expect(sim.command(a.id,'expedite','NOT-AN-EXIT')).toEqual({ok:true,message:'Await pilot response.'})
 sim.step(15)
 expect(sim.state.radio.some(m=>m.from===a.callsign&&/unable.*selected exit/i.test(m.text))).toBe(true)
 expect(a.authority).toBe('LAND')
 expect(a.expedited).toBe(false)
})

it('publishes a fresh ATIS at the hour even with unchanged conditions',()=>{
 const sim=createSimulation({airport:'ADLER',mode:'sandbox',traffic:0,seed:'HOURLY00',weather:{windSpeed:0,gust:0}})
 const atis=sim.state.weather.atis
 sim.step(3599)
 expect(sim.state.weather.atis).toBe(atis)
 sim.step(1)
 expect(sim.state.weather.atis).not.toBe(atis)
})

it('rechecks a chosen exit if its after-vacate point becomes occupied during rollout',()=>{
 const {sim,a}=onFinal(350)
 for(let n=0;n<900&&!(a.state==='ROLLOUT'&&a.exit);n++)sim.step(.25)
 expect(a.state).toBe('ROLLOUT')
 const first=a.exit,limit=a.clearanceLimitNodeId
 const stop=airports.ADLER.graph.nodes.find(n=>n.id===limit)!
 expect(stop.kind).toBe('HOLD_AFTER_VACATE')
 const block=structuredClone(a)
 Object.assign(block,{callsign:'EXITBLOCK',state:'HOLD_AFTER_VACATE',authority:null,gs:0,ias:0,parkingBrake:true,...stop,id:'EXITBLOCK',nodeId:stop.id,edgeId:''})
 sim.state.aircraft.push(block)
 sim.step(.5)
 expect(sim.state.radio.some(m=>m.from===a.callsign&&m.text.includes('Unable '+first+', exit now blocked'))).toBe(true)
 expect(a.clearanceLimitNodeId).not.toBe(limit)
})
