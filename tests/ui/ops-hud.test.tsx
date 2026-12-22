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
it.each(['ALDER'] as const)('starts %s with coexisting timetable, radio dock and Needs action strip rail, not a second command dock',airport=>{
 vi.stubGlobal('innerWidth',1366)
 const sim=createSimulation({airport,seed:'OPSHUD1'})
 const html=renderToStaticMarkup(<Game sim={sim} prefs={prefDefaults} setPrefs={noop} panel={null} open={noop} notify={noop} end={noop}/>)
 expect(html).toContain('aria-label="Radio transcript"')
 expect(html).toContain('aria-label="Live timetable"')
 expect(html).toContain('aria-label="Session menu"')
 expect(html).toContain('aria-label="Show ramp traffic"')
 expect(html).toContain('Needs action')
 expect(html).not.toContain('aria-label="Radio aircraft"')
 expect(html).not.toContain('class="metrics"')
 expect(html.toLowerCase()).not.toContain('trial')
 expect(html.toLowerCase()).not.toContain('no valid license')
 const parked=sim.state.aircraft.filter(a=>a.state==='PARKED_AT_STAND')
 expect(parked.length).toBeGreaterThan(0)
 for(const a of parked)expect(html).not.toContain('data-flight="'+a.id+'"')
})

it.each(['ALDER'] as const)('explains the opening at %s before any aircraft are admitted',airport=>{
 vi.stubGlobal('innerWidth',390)
 const sim=cold({airport,seed:'OPSHUD1',emptyStart:true})
 const render=()=>renderToStaticMarkup(<Game sim={sim} prefs={prefDefaults} setPrefs={noop} panel={null} open={noop} notify={noop} end={noop}/>)
 const initial=render()
 expect(initial).toContain('Airport clear')
 expect(initial).toContain('Start traffic')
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
 const sim=createSimulation({airport:'EGLL',seed:'OPSHUD1'})
 const flight=sim.state.aircraft.find(a=>a.kind==='arrival')!
 flight.radioStage='READBACK_CHECK'
 flight.radioUntil=16
 flight.pending='land'
 flight.readbackError='wrong runway'
 const html=renderToStaticMarkup(<Game sim={sim} prefs={prefDefaults} setPrefs={noop} panel={null} open={noop} notify={noop} end={noop}/>)
 expect(html).toContain(flight.callsign+' · Verify readback')
 expect(html).toContain('>16s</strong>')
})

it('uses runway digit words and phonetic target identifiers in optional synthesized voice',async()=>{
 const {phraseForSpeech}=await import('../../src/controller/audio/audio')
 expect(phraseForSpeech('EZY295, runway 9L, heading 35, taxi via A3.')).toBe('Echo Zulu Yankee two niner fife, runway zero niner left, heading zero tree fife, taxi via Alfa tree.')
})
