// Run the real HUD and simulation together, without a browser compositor.
// Static rendering cannot verify hit targets, gestures or visual occlusion.
import {afterEach, expect, it, vi} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {createPreStagedTestSimulation as createSimulation} from '../../src/model'
import {Game} from '../../src/view/components/Game'
import {Launch} from '../../src/view/components/Chrome'
import {Debrief} from '../../src/view/components/Debrief'
import {defaults,prefDefaults} from '../../src/controller/core'

vi.mock('../../src/view/canvas/Scope',()=>({Scope:()=>null}))
const noop=()=>{}
afterEach(()=>vi.unstubAllGlobals())

for (const airport of ['ADLER'] as const) {
 it(airport+' keeps the live queue, cancel and shift report consistent',()=>{
  vi.stubGlobal('innerWidth',1440)
  const sim=createSimulation({...defaults,airport,seed:'GXREADY1'})
  const hud=()=>renderToStaticMarkup(<Game sim={sim} prefs={{...prefDefaults,layoutMode:'expert'}} modal={null} openModal={noop}
    open={noop} setPrefs={noop} notify={noop} end={noop}/>)
  const command='pushback'
  const flight=sim.state.aircraft.find(a=>sim.actions(a.id).includes(command))!
  const start=hud()
  // P0/E02/B01: READY_FOR_PUSHBACK departures stay visible in Strips even when parked=false.
  expect(start).toContain('data-flight="'+flight.id+'"')
  expect(start).toContain('aria-label="Radio transcript"')
  expect(start).toContain('v3-radio-docked')
  expect(start).toContain('aria-label="Radar"')
  expect(start).toContain('v3-radar-pane')
  expect(start).toContain('aria-label="Live timetable"')
  expect(start).toContain('k-toolbar')
  expect(start).not.toContain('aria-label="Radio aircraft"')
  expect(sim.command(flight.id,command).ok).toBe(true)
  const queued=hud()
  expect(queued).toContain('Queued')
  expect(queued).toContain('data-flight="'+flight.id+'"')
  expect(sim.state.time).toBe(0)
  expect(flight.gs).toBe(0)
  expect(sim.cancel(flight.id).ok).toBe(true)
  expect(sim.actions(flight.id)).toContain(command)
  expect(hud().includes('data-flight="'+flight.id+'"')).toBe(true)
  expect(hud()).not.toContain('Queued: Approve Pushback')
  expect(flight.gs).toBe(0)
  const report=renderToStaticMarkup(<Debrief sim={sim} done={noop} again={noop}/>)
  expect(report).toContain('GXREADY1')
  expect(report).toMatch(/Replay seed/i)
  expect(report).toMatch(/Telemetry JSON/i)
 })
 it(airport+' restores setup on a narrow screen without persisting a new session',()=>{
  vi.stubGlobal('innerWidth',390)
  const setItem=vi.fn()
  vi.stubGlobal('localStorage',{getItem:(k:string)=>k==='tower.1.last'?JSON.stringify({...defaults,airport,mode:'sandbox',seed:'GXREADY1'}):null,setItem})
  const start=vi.fn()
  const page=renderToStaticMarkup(<Launch prefs={prefDefaults} start={start} open={noop}/>)
  expect(page).toContain('Fly From ADLER')
  expect(page).toContain('Alder Island International Airport')
  expect(page).toContain('Traffic')
  expect(page).toContain('Turnaround')
  expect(page).toMatch(/Start sandbox/i)
  expect(setItem).not.toHaveBeenCalled()
  expect(start).not.toHaveBeenCalled()
 })
}

it.each(['practice','ranked','hardcore'] as const)('respects %s controls on a narrow HUD',difficulty=>{
 vi.stubGlobal('innerWidth',390)
 const sim=createSimulation({...defaults,airport:'ADLER',seed:'GXREADY1',difficulty})
 const html=renderToStaticMarkup(<Game sim={sim} prefs={{...prefDefaults,tutorial:false}}
  modal={null} openModal={noop} open={noop} setPrefs={noop} notify={noop} end={noop}/>)
 const pause=html.match(/<button[^>]*aria-label="(Resume|Pause|Start)"[^>]*>/)?.[0]
 expect(pause).toBeDefined()
 expect(pause).toMatch(/aria-label="Pause"/)
 expect(pause?.includes('disabled')).toBe(difficulty==='hardcore')
 for(const label of ['Menu','Zoom in','Zoom out','Toggle flight strips','Workspace tabs'])
  expect(html).toContain('aria-label="'+label+'"')
 expect(html).toContain('aria-label="Weather and runways"')
 expect(html).toContain('>ADLER</b>')
 expect(html).not.toContain('Quick guide')
 expect(sim.state.time).toBe(0)
})
