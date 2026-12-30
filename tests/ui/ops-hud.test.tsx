import {afterEach,expect,it,vi} from 'vitest'
import {renderToStaticMarkup} from 'react-dom/server'
import {createPreStagedTestSimulation as createSimulation,createSimulation as cold} from '../../src/model'
import {Game,primaryActions} from '../../src/view/components/Game'
import {prefDefaults} from '../../src/controller/core'

vi.mock('../../src/view/canvas/Scope',()=>({Scope:()=>null}))
afterEach(()=>vi.unstubAllGlobals())
const noop=()=>{}

it('prioritizes readback and safety actions and defers advanced commands',()=>{
 expect(primaryActions(['heading','assign','correct','sayagain','goaround','extend'])).toEqual(['correct','sayagain','goaround'])
 expect(primaryActions(['assign'])).toEqual([])
})
it.each(['ADLER'] as const)('starts %s with coexisting timetable, docked radio, radar scope and Needs action strip rail, not a second command dock',airport=>{
 vi.stubGlobal('innerWidth',1366)
 const sim=createSimulation({airport,seed:'OPSHUD1'})
 const html=renderToStaticMarkup(<Game sim={sim} prefs={{...prefDefaults,layoutMode:'expert'}} setPrefs={noop} modal={null} openModal={noop} open={noop} notify={noop} end={noop}/>)
 expect(html).toContain('aria-label="Radio transcript"')
 expect(html).toContain('aria-label="Radio"')
 expect(html).toContain('v3-radio-docked')
 expect(html).toContain('aria-label="Radar"')
 expect(html).toContain('v3-radar-pane')
 expect(html).toContain('aria-label="Live timetable"')
 expect(html).toContain('aria-label="Menu"')
 expect(html).toContain('aria-label="Flight strip actions"')
 expect(html).not.toContain('aria-label="Show ramp traffic"')
 expect(html).toContain('Needs action')
 expect(html).not.toContain('aria-label="Radio aircraft"')
 expect(html).not.toContain('class="metrics"')
 expect(html.toLowerCase()).not.toContain('trial')
 expect(html.toLowerCase()).not.toContain('no valid license')
 const parked=sim.state.aircraft.filter(a=>a.state==='PARKED_AT_STAND')
 expect(parked.length).toBeGreaterThan(0)
 // P0/E02/B01: READY_FOR_PUSHBACK flights remain visible; servicing/idle parked flights stay hidden when parked=false.
 for(const a of parked){
  const isReady=a.rampStage==='READY_FOR_PUSHBACK'||sim.actions(a.id).includes('pushback')
  if(isReady)expect(html).toContain('data-flight="'+a.id+'"')
  else expect(html).not.toContain('data-flight="'+a.id+'"')
 }
})

it('collapses shared bottom dock to a slim 36px bar on desktop while Flight Control moves into right Strips rail',()=>{
 vi.stubGlobal('innerWidth',1366)
 const sim=createSimulation({airport:'ADLER',seed:'OPSHUD1'})
 const html=renderToStaticMarkup(<Game sim={sim} prefs={{...prefDefaults,layoutMode:'expert'}} setPrefs={noop} modal={null} openModal={noop} open={noop} notify={noop} end={noop}/>)
 expect(html).toContain('is-bar-only')
 expect(html).toContain('dock-hidden')
 expect(html).not.toContain('>Flight control</button>')
 expect(html).not.toContain('aria-label="Flight control standby"')
 expect(html).not.toContain('Awaiting selection')
 expect(html).not.toContain('Select an aircraft on the field or a flight strip')
 expect(html).toContain('aria-label="Display view"')
 expect(html).toContain('aria-label="Radar"')
 expect(html).toContain('v3-radar-pane')
 expect(html).not.toContain('aria-label="Deselect"')
 expect(html).not.toContain('aria-label="Request altitude (ft)"')
 expect(html).not.toContain('Radar View')
 expect(html).not.toContain('RADAR VIEW')
 expect(html).not.toContain('Radar inset')
 expect(html).not.toContain('Toggle radar inset')
 expect(html).not.toContain('v3-inset-card')
 expect(html).not.toContain('radio-hidden')
})

it.each(['ADLER'] as const)('explains the opening at %s before any aircraft are admitted',airport=>{
 vi.stubGlobal('innerWidth',390)
 const sim=cold({airport,seed:'OPSHUD1',emptyStart:true})
 const render=()=>renderToStaticMarkup(<Game sim={sim} prefs={prefDefaults} setPrefs={noop} modal={null} openModal={noop} open={noop} notify={noop} end={noop}/>)
 const initial=render()
 expect(initial).toContain('Airport clear')
 expect(initial).not.toContain('Start traffic')
 expect(initial).toContain('Next inbound in 8 s')
 expect(initial).not.toContain('Show ramp traffic')
 for(let i=0;i<90;i++)sim.step(.1)
 const after=render()
 expect(sim.state.aircraft.length).toBe(1)
 expect(after).not.toContain('class="v3-cold-card"')
 expect(after).toContain('Guide 1/4:')
})

it('surfaces a time-sensitive readback even with no flight selected',()=>{
 vi.stubGlobal('innerWidth',1366)
 const sim=createSimulation({airport:'ADLER',seed:'OPSHUD1'})
 const flight=sim.state.aircraft.find(a=>a.kind==='arrival')!
 flight.radioStage='READBACK_CHECK'
 flight.radioUntil=16
 flight.pending='land'
 flight.readbackError='wrong runway'
 const html=renderToStaticMarkup(<Game sim={sim} prefs={{...prefDefaults,layoutMode:'expert'}} setPrefs={noop} modal={null} openModal={noop} open={noop} notify={noop} end={noop}/>)
 expect(html).toContain(flight.callsign)
 expect(html).toContain('Verify readback')
 expect(html).toContain('>16s</strong>')
})

it('uses runway digit words and phonetic target identifiers in optional synthesized voice',async()=>{
 const {phraseForSpeech}=await import('../../src/controller/audio/audio')
 expect(phraseForSpeech('TNG295, runway 9L, heading 35, taxi via A3.')).toBe('Tango November Golf two niner fife, runway zero niner left, heading zero tree fife, taxi via Alfa tree.')
})
