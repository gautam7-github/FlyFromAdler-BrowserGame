import React from 'react'
import { describe, expect, it } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createPreStagedTestSimulation } from '../../src/model'
import { enqueueArrival } from '../../src/model/ops/arrival-queue'
import { defaults } from '../../src/controller/core'
import {
  ABBREVIATION_TIPS,
  explainAlert,
  explainWeatherMode,
  queueStageTip,
  tcasTip,
  wakeTip,
} from '../../src/controller/aviationGlossary'
import { ArrivalQueuePanel } from '../../src/view/ui/ArrivalQueuePanel'

describe('contextual explanations for warnings, go-arounds, and abbreviations', () => {
  it('explains proximity, go-around, wind shear, wake, and separation alerts in plain language', () => {
    expect(explainAlert('PROXIMITY · NLD12 / ALB34')).toContain('1,000 ft vertically')
    expect(explainAlert('GO AROUND · ALB34')).toContain('Missed approach')
    expect(explainAlert('WIND SHEAR')).toContain('go around')
    expect(explainAlert('RUNWAY CHANGE ADVISED')).toContain('opposite runway')
    expect(explainAlert('LINE UP 60s · ALB34')).toContain('60 seconds')
    expect(explainAlert('Wake violation · ALB34')).toContain('wake turbulence')
    expect(explainAlert('Loss of separation · ALB34')).toContain('horizontal and vertical')
    expect(explainAlert('')).toBeNull()
  })

  it('provides plain-English tooltips for technical abbreviations, TCAS, wake, and queue stages', () => {
    expect(ABBREVIATION_TIPS.QNH).toContain('hPa')
    expect(explainWeatherMode(true, false)).toContain('Low Visibility Procedures')
    expect(explainWeatherMode(false, true)).toContain('Visual Meteorological')
    expect(explainWeatherMode(false, false)).toContain('Instrument Meteorological')
    expect(tcasTip(false)).toContain('Traffic Advisory')
    expect(tcasTip(true)).toContain('Resolution Advisory')
    expect(wakeTip('J')).toContain('Super')
    expect(queueStageTip('HOLD CLR')).toContain('Cleared to land')
  })

  it('attaches contextual title tooltips inside ArrivalQueuePanel', () => {
    const sim = createPreStagedTestSimulation({ ...defaults, airport: 'ALDER', seed: 'GLOSS001' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.type !== 'H135')!
    arr.runway = '26R'
    arr.state = 'APPROACH'
    enqueueArrival(sim.state, arr, '26R', 5)
    const html = renderToStaticMarkup(
      <ArrivalQueuePanel s={sim.state} selected="" onSelect={() => {}} />,
    )
    expect(html).toContain('title="First-in, first-out queue order')
    expect(html).toContain('title="Runway designator')
    expect(html).toContain('title="Nautical miles')
  })
})
