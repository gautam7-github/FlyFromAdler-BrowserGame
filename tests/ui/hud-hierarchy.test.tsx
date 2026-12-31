import { afterEach, describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'
import { createPreStagedTestSimulation } from '../../src/model'
import { buildUrgentProjection, pruneUrgentAckMap } from '../../src/controller/urgentProjection'
import { prefDefaults } from '../../src/controller/core'
import { Game } from '../../src/view/components/Game'
import { UrgentAlertLane } from '../../src/view/ui/UrgentAlertLane'
import { AlderStripRail } from '../../src/view/ui/AlderStripRail'
import { resolveStripNextAction } from '../../src/controller/nextAction'

vi.mock('../../src/view/canvas/Scope', () => ({ Scope: () => null }))
afterEach(() => vi.unstubAllGlobals())
const noop = () => {}

describe('4-tier HUD hierarchy & control panel integration', () => {
  it('persists recent safety incidents, ARFF/OPS crossings, and closed incident runways in Tier 0', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'HUDT01' })
    sim.state.time = 100
    sim.state.alert = 'Proximity warning'
    sim.state.alertUntil = 110
    sim.state.stats.incidents.push({
      time: 95,
      callsign: 'RYR442',
      text: 'Runway incursion on 26R',
      penalty: -25,
      replay: [],
      eventId: 'ev-inc-1',
    })
    sim.state.airside = {
      vehicles: [
        { id: 'v1', name: 'ARFF 1', kind: 'ARFF', stage: 'REQUEST', runway: '26R', x: 0, y: 0, path: [], target: 0 },
        { id: 'v2', name: 'OPS 2', kind: 'OPS', stage: 'REQUEST', runway: '26L', x: 0, y: 0, path: [], target: 0 },
      ],
      roads: [],
      stations: [],
      nextInspection: Infinity,
      serial: 2,
      responded: [],
      incident: { flightId: 'f1', runway: '26R', phase: 'ATTENDING', deadline: 200 },
    }

    const proj = buildUrgentProjection(sim.state)
    const kinds = proj.items.map(i => i.kind)
    expect(kinds).toContain('INCIDENT')
    expect(kinds).toContain('CROSSING')
    expect(kinds).toContain('RWY_CLOSED')
    expect(kinds).toContain('ALERT')

    const arff = proj.items.find(i => i.id === 'xing:v1')
    const ops = proj.items.find(i => i.id === 'xing:v2')
    expect(arff?.severity).toBe('critical')
    expect(ops?.severity).toBe('warning')

    const html = renderToStaticMarkup(
      <UrgentAlertLane
        projection={proj}
        onLocate={noop}
        onSelect={noop}
        onAcknowledge={noop}
        onSurfaceClear={noop}
      />,
    )
    expect(html).toContain('ACTIVE ' + proj.activeCount)
    expect(html).toContain('Clear crossing')

    // Rewind earlier than incident removes it and prunes stale ack
    sim.state.time = 90
    const rewound = buildUrgentProjection(sim.state)
    expect(rewound.items.some(i => i.kind === 'INCIDENT')).toBe(false)
    expect(pruneUrgentAckMap({ 'inc:ev-inc-1': 'INCIDENT:critical:ev-inc-1:Runway incursion on 26R' }, rewound.items)).toEqual({})
  })

  it('mounts dedicated bottom Flight control panel in Expert mode without inline jumping strip cards', () => {
    vi.stubGlobal('innerWidth', 1366)
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'HUDEXP1' })
    const html = renderToStaticMarkup(
      <Game
        sim={sim}
        prefs={{ ...prefDefaults, layoutMode: 'expert' }}
        setPrefs={noop}
        modal={null}
        openModal={noop}
        open={noop}
        notify={noop}
        end={noop}
      />,
    )
    expect(html).toContain('v3-control-deck')
    expect(html).toContain('control-deck-open')
    expect(html).toContain('v3-kpi-strip')
    expect(html).toContain('v3-field-top-stack')
    expect(html).toContain('Select a flight or strip to open its 4-tab controls.')
    expect(html).toContain('mv/h')
    expect(html).toContain('aria-label="Hide flight strips"')
    expect(html).toContain('v3-field-top-right')
    expect(html).toContain('v3-tt-drawer')
    expect(html).toContain('v3-timetable-panel')
    expect(html).not.toContain('section class="v3-dock" aria-label="Live timetable"')
  })

  it('renders sibling quick-action buttons outside strip trigger buttons (no nested buttons)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'HUDSTR1' })
    const ready = new Set(sim.state.aircraft.filter(a => sim.actions(a.id).length > 0).map(a => a.id))
    const html = renderToStaticMarkup(
      <AlderStripRail
        s={sim.state}
        selected=""
        desk="BOTH"
        ready={ready}
        parked={false}
        toggleRamp={noop}
        pin={false}
        togglePin={noop}
        choose={noop}
        onLocate={noop}
        onNext={noop}
        onCollapse={noop}
        hasDedicatedControlPanel
        getQuickAction={a => resolveStripNextAction(sim.state, a, sim.actions(a.id), a.stand)}
        onQuickAction={noop}
      />,
    )
    expect(html).toContain('v3-strip-row-head')
    // Ensure trigger button closes before quick button opens
    expect(html).not.toMatch(/<button[^>]*class="v3-strip-trigger"[^>]*>(?:(?!<\/button>).)*<button/)
  })

  it('enqueues VHF pilot rejection when assigning a CLOSED or tailwind runway (H3)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'HUDVHF1' })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.state === 'APPROACH')!
    const closedRwy = sim.state.runways[1]
    closedRwy.active = 'CLOSED'
    arr.pending = null
    arr.radioStage = null
    const res = sim.command(arr.id, 'assign', closedRwy.id)
    expect(res.ok).toBe(false)
    expect(res.message.toLowerCase()).toContain('runway closed')
    expect(sim.state.radio.some(r => r.from === arr.callsign && /runway closed/i.test(r.text))).toBe(true)
  })

  it('routes TAKEOFF_ROLL abort action with needsConfirm without mislabeling as goaround (H1)', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'HUDRTO1' })
    const dep = sim.state.aircraft.find(a => a.kind === 'departure')!
    dep.state = 'TAKEOFF_ROLL'
    dep.pending = null
    const spec = resolveStripNextAction(sim.state, dep, ['abort'])
    expect(spec?.action).toBe('abort')
    expect(spec?.needsConfirm).toBe(true)
  })
})
