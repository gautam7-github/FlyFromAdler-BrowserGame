import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import { recordScore } from '../../src/model/report/score-ledger'
import { AdlerMatchPanel } from '../../src/view/ui/AdlerMatchPanel'

describe('AdlerMatchPanel live score & flow view', () => {
  it('renders quiet cold-start state with atomic status and zero data-flight attributes', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'MP0', traffic: 0, emptyStart: true })
    const html = renderToStaticMarkup(<AdlerMatchPanel s={sim.state} />)
    expect(html).toContain('role="status"')
    expect(html).toContain('aria-atomic="true"')
    expect(html).toContain('Congestion')
    expect(html).toContain('Quiet shift')
    expect(html).not.toContain('data-flight=')
    sim.dispose?.()
  })

  it('tolerates missing stats.report without crashing', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'MPMISS', traffic: 0, emptyStart: true })
    delete sim.state.stats.report
    const html = renderToStaticMarkup(<AdlerMatchPanel s={sim.state} />)
    expect(html).toContain('0/100')
    expect(html).not.toContain('data-flight=')
    sim.dispose?.()
  })

  it('renders recent score events from SimState report', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'MPLIVE', traffic: 1 })
    sim.state.stats.score = 125
    recordScore(sim.state.stats.report!, {
      at: 600,
      simTime: 10,
      callsign: 'ALB505',
      flightId: 'x1',
      reason: 'movement',
      label: 'Movement cleared',
      delta: 100,
    })
    recordScore(sim.state.stats.report!, {
      at: 700,
      simTime: 11.7,
      callsign: 'ALB505',
      flightId: 'x1',
      reason: 'crossing',
      label: 'Runway crossing',
      delta: 25,
    })
    const html = renderToStaticMarkup(<AdlerMatchPanel s={sim.state} />)
    expect(html).toContain('ALB505')
    expect(html).toContain('Movement cleared')
    expect(html).toContain('Runway crossing')
    expect(html).toContain('+125')
    expect(html).not.toContain('data-flight=')
    sim.dispose?.()
  })
})
