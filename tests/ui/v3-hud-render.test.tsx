vi.mock("../../src/view/canvas/Scope",()=>({Scope:()=>null}))
import React from 'react'
import {renderToStaticMarkup} from 'react-dom/server'
import {it,expect,vi} from 'vitest'
import {Game} from '../../src/view/components/Game'
import {prefDefaults} from '../../src/controller/core'
import {createPreStagedTestSimulation as createSimulation, createSimulation as createColdSimulation} from '../../src/model'

it.each(['ALDER'] as const)('mounts the live %s v3.0 workstation with Toolbar, Strips, Timetable, Radio and weather summary',airport=>{
 vi.stubGlobal('innerWidth',1280)
 try{
  const sim=createSimulation({airport,seed:'HUDCHECK'})
  const noop=()=>{}
  const html=renderToStaticMarkup(<Game sim={sim} prefs={prefDefaults} setPrefs={noop} modal={null} openModal={noop} open={noop} notify={noop} end={noop}/>)
  for(const text of ['Needs action','Live timetable','Radio transcript','v3-radio-docked','aria-label="Radar"','Menu','Weather and runways','Skip to field','data-flight=','k-toolbar'])expect(html).toContain(text)
 }finally{vi.unstubAllGlobals()}
})

it('renders the KendoReact Free Grid timetable on cold start with zero live aircraft and zero license banner',()=>{
 vi.stubGlobal('innerWidth',1280)
 try{
  const sim=createColdSimulation({airport:'ALDER',mode:'endless',difficulty:'practice',duration:60,seed:'V3COLD01',preset:'calm',traffic:1})
  const noop=()=>{}
  const html=renderToStaticMarkup(<Game sim={sim} prefs={prefDefaults} setPrefs={noop} modal={null} openModal={noop} open={noop} notify={noop} end={noop}/>)
  expect(sim.state.aircraft.length).toBe(0)
  expect(html).toContain('Airport clear')
  expect(html).toContain('k-grid')
  expect(html).toContain('k-toolbar')
  expect(html.toLowerCase()).not.toContain('no valid license')
  expect(html.toLowerCase()).not.toContain('trial license')
 }finally{vi.unstubAllGlobals()}
})
