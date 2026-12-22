import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect,it,vi } from 'vitest'
import { lightCircuits,lightIntensity } from '../../src/view/canvas/lighting'
import { createSimulation } from '../../src/model'
import { WeatherPanel } from '../../src/view/components/Chrome'
import { prefDefaults } from '../../src/controller/core'

vi.mock('../../src/view/canvas/Scope',()=>({Scope:()=>null}))

it('has five monotonically brighter settings with safe defaults and boundaries',()=>{
 const levels=[1,2,3,4,5].map(lightIntensity)
 expect(levels.map(l=>l.alpha)).toEqual([...new Set(levels.map(l=>l.alpha))].sort())
 expect(lightIntensity(undefined)).toEqual(levels[2])
 expect(lightIntensity(-4)).toEqual(levels[0])
 expect(lightIntensity(7)).toEqual(levels[4])
})
it('renders independent labelled light circuits and keeps safety stop-bars out of the switches',()=>{
 const html=renderToStaticMarkup(React.createElement(WeatherPanel,
  {sim:createSimulation(),prefs:{...prefDefaults,approachLights:5,taxiLights:1},setPrefs:()=>{},notify:()=>{}}))
 for(const [,label] of lightCircuits)expect(html).toContain('aria-label="'+label+'"')
 expect(html.match(/aria-pressed="true"/g)).toHaveLength(4)
 expect(html).toContain('Safety stop-bars are not affected.')
})
