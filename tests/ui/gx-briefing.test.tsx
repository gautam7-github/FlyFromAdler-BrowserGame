import {renderToStaticMarkup} from 'react-dom/server'
import {afterEach,expect,it,vi} from 'vitest'
import {Launch} from '../../src/view/components/Chrome'
import {Debrief} from '../../src/view/components/Debrief'
import {defaults,prefDefaults} from '../../src/controller/core'
import {createSimulation} from '../../src/model'

vi.mock('../../src/view/canvas/Scope',()=>({Scope:()=>null}))
afterEach(()=>vi.unstubAllGlobals())
const noop=()=>{}
const setup=()=>renderToStaticMarkup(<Launch start={noop} open={noop} prefs={prefDefaults}/>)

it('offers the first landing hint, practice preset and single-step launch before any history exists',()=>{
 vi.stubGlobal('localStorage',{getItem:()=>null})
 const html=setup()
 expect(html).toContain('More options')
 expect(html).not.toContain('Select an arrival')
 expect(html).toContain('Start shift')
 expect(html).toContain('Airport packs')
 expect(html).not.toContain('>Customise</button>')
 expect(defaults.trafficDensity).toBe('light')
 expect(defaults.duration).toBe(15)
 expect(html).not.toContain('Replay previous shift')
})
it('offers direct replay for the previous session even after a player ended early',()=>{
 const row={options:{...defaults,airport:'ADLER',seed:'LASTPLAY'},score:217,grade:'B',safety:85,movements:4,time:600,id:'1',completed:false}
 vi.stubGlobal('localStorage',{getItem:(k:string)=>k==='tower.1.history'?JSON.stringify([row]):null})
 const html=setup()
 expect(html).toContain('Replay previous shift')
 expect(html).toContain('ADLER 217 pts')
})
it('prioritises the most costly incident with replay data and never calls an interrupted shift complete',()=>{
 const sim=createSimulation({...defaults,seed:'GXREPORT'})
 sim.state.ended=true
 sim.state.time=88
 sim.state.stats.incidents=[10,200,600].map((penalty,i)=>({callsign:'GXT'+i,text:'Event '+i,time:20+i,penalty,replay:i===2?[]:[{time:20+i,aircraft:[]}]}))
 const html=renderToStaticMarkup(<Debrief sim={sim} done={noop} again={noop}/>)
 expect(html).toContain('Review incident at 00:21: GXT1 Event 1')
 expect(html).toContain('Ended early')
 expect(html).not.toContain('Complete')
})
