import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  if (typeof globalThis.Path2D === 'undefined') {
    vi.stubGlobal('Path2D', class {
      moveTo() {}
      lineTo() {}
      quadraticCurveTo() {}
      addPath() {}
    })
  }
})
import { createPreStagedTestSimulation } from '../../src/model'
import {
  computeExtendNm,
  computeMinApproachKt,
  getFuelTier,
  getVectorLockState,
} from '../../src/model/flight/envelope'
import { NM } from '../../src/model/flight/physics'
import { parseCommand } from '../../src/controller/core'
import { readUrlState } from '../../src/controller/urlState'
import { GlideSlopeIndicator } from '../../src/view/ui/FlightControlWidgets'
import { AlderActionConsole } from '../../src/view/ui/AlderActionConsole'
import { ownerOf } from '../../src/view/ui/AlderStripRail'

const noop = () => {}

describe('Flight Control Panel UX helpers & contracts', () => {
  it('enforces short-final GS lock, MSA floors, and fuel tier boundaries accurately', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UXHELP01', mode: 'sandbox' })
    const a = sim.state.aircraft.find(x => x.kind === 'arrival')!

    const far = { ...a, state: 'APPROACH' as const, z: 3000 / 3.28084, distance: 8 * NM, cleared: false }
    expect(getVectorLockState(far)).toMatchObject({ speedLocked: false, altLocked: false, altFloorFt: 1500 })

    const clearedInside6 = { ...far, state: 'FINAL' as const, distance: 5 * NM, cleared: true }
    expect(getVectorLockState(clearedInside6)).toMatchObject({ speedLocked: false, altLocked: true, altReason: 'GS locked (cleared)' })

    const inside4 = { ...far, state: 'FINAL' as const, distance: 3.2 * NM, cleared: true }
    expect(getVectorLockState(inside4)).toMatchObject({ speedLocked: true, altLocked: true })

    expect(computeMinApproachKt(far, { gust: 20, windSpeed: 10 })).toBeGreaterThan(0)
    expect(computeExtendNm(far)).toBeGreaterThan(4)

    expect(getFuelTier(1200)).toBe('normal')
    expect(getFuelTier(1199)).toBe('low')
    expect(getFuelTier(600)).toBe('low')
    expect(getFuelTier(599)).toBe('min')
    expect(getFuelTier(179)).toBe('mayday')
  })

  it('supports C2L CLI alias and maps legacy ?dtab=terminal URL to console', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UXCLI001', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(x => x.kind === 'arrival')!
    expect(parseCommand(`C2L ${arr.runway}`, sim.state.aircraft, arr)).toEqual({ id: arr.id, action: 'land' })
    expect(readUrlState('?dtab=terminal').dtab).toBe('console')
    expect(readUrlState('?dtab=console').dtab).toBe('console')
  })

  it('renders single Deselect Esc button, canonical mac-tab inner tabs, no duplicate Go around in Approach path, and Rule C5 traffic markers', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UXSSR001', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(x => x.kind === 'arrival')!
    const lead = { ...arr, id: 'lead-1', callsign: 'NLD99', state: 'FINAL' as const, z: 1200 / 3.28084, distance: 3.8 * NM }
    const subject = { ...arr, state: 'APPROACH' as const, z: 2400 / 3.28084, distance: 7.5 * NM, fuel: 550, cleared: false }

    const htmlApproach = renderToStaticMarkup(
      <AlderActionConsole
        s={{ ...sim.state, aircraft: [lead, subject] }}
        flight={subject}
        actions={['land', 'goaround', 'speed', 'altitude', 'heading', 'minimum', 'extend']}
        dock={['land', 'goaround', 'minimum', 'extend']}
        choices={['26R', '26L', '08L', '08R']}
        route={null}
        proposal={null}
        hoverRwy=""
        setHoverRwy={noop}
        intend={noop}
        direction={260}
        setDirection={noop}
        speedReq={180}
        setSpeedReq={noop}
        altReq={2400}
        setAltReq={noop}
        paused={false}
        onLocate={noop}
        onClose={noop}
        onRun={noop}
        onIssue={noop}
        onCancel={noop}
        onFollowMe={noop}
        standChoices={['A04', 'A05']}
        onAssignStand={noop}
        onSetExitMode={noop}
        detailTab="approach"
        setDetailTab={noop}
        onOpenComposer={noop}
        onOpenCli={noop}
      />,
    )

    expect(htmlApproach).toContain('Deselect')
    expect(htmlApproach).toContain('Esc')
    expect(htmlApproach).toContain('7.5 NM to 26R')
    expect(htmlApproach).toContain('9 min MIN')
    expect(htmlApproach).toContain('Auto vacate')
    expect(htmlApproach).toContain('Show opposite')
    // Phase-adaptive vertical Flight Progress Card renders inline GS chart when detailTab="approach".
    expect(htmlApproach).toContain('v3-fpc-gs-bar')
    expect(htmlApproach).toContain('3.0° GS profile')
    // Exactly one Go around & one Clear to land button (no duplicates).
    expect((htmlApproach.match(/>Clear to land</g) ?? []).length).toBe(1)
    expect((htmlApproach.match(/>Go around</g) ?? []).length).toBe(1)

    const gsHtml = renderToStaticMarkup(
      <GlideSlopeIndicator flight={subject} runway={sim.state.runways[0]} traffic={[lead, subject]} />,
    )
    expect(gsHtml).toContain('3.0° GS profile')
    expect(gsHtml).toContain('NLD99')
    expect(gsHtml).not.toContain('<circle')
  })

  it('shows Assign runway cue with zero active runway toggles when arrival is unassigned, plus Reverse button on taxi hold', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', mode: 'sandbox', seed: 'UX-UNASGN' })
    const arr = sim.state.aircraft.find(x => x.kind === 'arrival')!
    const unassigned = { ...arr, state: 'APPROACH' as const, runway: '', arrivalFix: 'NORMO', distance: 14 * NM, z: 4500 / 3.28084, cleared: false }
    const htmlUnassigned = renderToStaticMarkup(
      <AlderActionConsole
        s={sim.state}
        flight={unassigned}
        actions={['assign', 'goaround', 'speed', 'altitude']}
        dock={['goaround', 'speed', 'altitude']}
        choices={['26R', '26L', '08L', '08R']}
        route={null}
        proposal={null}
        hoverRwy=""
        setHoverRwy={noop}
        intend={noop}
        direction={140}
        setDirection={noop}
        speedReq={190}
        setSpeedReq={noop}
        altReq={4500}
        setAltReq={noop}
        paused={false}
        onLocate={noop}
        onClose={noop}
        onRun={noop}
        onIssue={noop}
        onCancel={noop}
        onFollowMe={noop}
        onOpenComposer={noop}
        onOpenCli={noop}
      />,
    )
    expect(htmlUnassigned).toContain('Assign runway')
    expect(htmlUnassigned).not.toContain('aria-label="Assign runway 26R" aria-pressed="true"')
    expect(htmlUnassigned).toContain('v3-fpc-rwy-meta')
    expect(htmlUnassigned).toContain('Assign RWY')
    expect(htmlUnassigned).toContain('v3-fpc-abort')
    // Stand summary appears once; AlderSelect opens when Edit toggles detailTab='console'.
    const htmlWithStand = renderToStaticMarkup(
      <AlderActionConsole
        s={sim.state}
        flight={{ ...unassigned, distance: 8 * NM, z: 3000 / 3.28084, stand: 'A04' }}
        actions={['assign', 'goaround', 'speed', 'altitude']}
        dock={['goaround', 'speed', 'altitude']}
        choices={['26R', '26L']}
        route={null}
        proposal={null}
        hoverRwy=""
        setHoverRwy={noop}
        intend={noop}
        direction={140}
        setDirection={noop}
        speedReq={190}
        setSpeedReq={noop}
        altReq={3000}
        setAltReq={noop}
        paused={false}
        onLocate={noop}
        onClose={noop}
        onRun={noop}
        onIssue={noop}
        onCancel={noop}
        onFollowMe={noop}
        standChoices={['A04', 'A05']}
        onAssignStand={noop}
        onSetExitMode={noop}
        detailTab="console"
        onOpenComposer={noop}
        onOpenCli={noop}
      />,
    )
    expect(htmlWithStand).not.toContain('class="v3-prep-val"')
    expect(htmlWithStand).toContain('aria-label="Reassign arrival stand"')
    expect(htmlWithStand).toContain('v3-fpc-vec-list')
    const gsUnassigned = renderToStaticMarkup(
      <GlideSlopeIndicator flight={unassigned} traffic={[unassigned]} />,
    )
    expect(gsUnassigned).toContain('Awaiting runway')

    const holdAc = { ...arr, state: 'HOLD_POSITION' as const, kind: 'departure' as const, z: 0, distance: 0, runway: '26L', followMe: undefined, recoveryTow: undefined }
    const htmlHold = renderToStaticMarkup(
      <AlderActionConsole
        s={sim.state}
        flight={holdAc}
        actions={['taxi', 'reverse']}
        dock={['taxi']}
        choices={['26R', '26L']}
        route={null}
        proposal={null}
        hoverRwy=""
        setHoverRwy={noop}
        intend={noop}
        direction={260}
        setDirection={noop}
        speedReq={0}
        setSpeedReq={noop}
        altReq={0}
        setAltReq={noop}
        paused={false}
        onLocate={noop}
        onClose={noop}
        onRun={noop}
        onIssue={noop}
        onCancel={noop}
        onFollowMe={noop}
        onOpenComposer={noop}
        onOpenCli={noop}
      />,
    )
    expect(htmlHold).toContain('Reverse with tug &amp; escort')

    const crossDeskHtml = renderToStaticMarkup(
      <AlderActionConsole
        s={sim.state}
        flight={{ ...arr, state: 'FINAL' as const, runway: '26R', frequency: 'TWR', z: 400, cleared: false }}
        actions={['land', 'goaround']}
        dock={['land', 'goaround']}
        choices={['26R']}
        route={null}
        proposal={null}
        hoverRwy=""
        setHoverRwy={noop}
        intend={noop}
        direction={260}
        setDirection={noop}
        speedReq={160}
        setSpeedReq={noop}
        altReq={1500}
        setAltReq={noop}
        paused={false}
        onLocate={noop}
        onClose={noop}
        onRun={noop}
        onIssue={noop}
        onCancel={noop}
        onFollowMe={noop}
        onOpenComposer={noop}
        onOpenCli={noop}
        desk="GND"
      />,
    )
    expect(crossDeskHtml).toContain('Tower clearance — focus is Ground')
    expect(ownerOf({ ...arr, state: 'HOLD_AFTER_VACATE', frequency: 'TWR', groundContactDue: true })).toBe('TWR')
    expect(ownerOf({ ...arr, state: 'HOLD_AFTER_VACATE', frequency: 'GND', groundContactDue: false })).toBe('GND')
  })
})
