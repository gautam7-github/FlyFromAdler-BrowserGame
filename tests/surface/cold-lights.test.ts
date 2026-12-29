import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { expect,it } from 'vitest'
import { lightCircuits,lightIntensity } from '../../src/view/canvas/lighting'
import { createSimulation } from '../../src/model'
import { AlderRunwayPanel } from '../../src/view/ui/AlderRunwayPanel'
import { prefDefaults } from '../../src/controller/core'

it('has five monotonically brighter settings with safe defaults and boundaries',()=>{
 const levels=[1,2,3,4,5].map(lightIntensity)
 expect(levels.map(l=>l.alpha)).toEqual([...new Set(levels.map(l=>l.alpha))].sort())
 expect(lightIntensity(undefined)).toEqual(levels[2])
 expect(lightIntensity(-4)).toEqual(levels[0])
 expect(lightIntensity(7)).toEqual(levels[4])
})
it('renders independent labelled light circuits and keeps safety stop-bars out of the switches',()=>{
 const html=renderToStaticMarkup(React.createElement(AlderRunwayPanel,
  {sim:createSimulation(),prefs:{...prefDefaults,approachLights:5,taxiLights:1},setPrefs:()=>{}}))
 for(const [,label] of lightCircuits)expect(html).toContain('aria-label="'+label+'"')
 expect(html).toContain('safety stop-bars stay active')
 expect(html).toContain('aria-label="All airfield light circuits"')
 expect((html.match(/aria-label="Approach and threshold identifiers"[\s\S]*?<\/div>/)?.[0]??'').match(/aria-pressed="true"/g)).toHaveLength(1)
})
