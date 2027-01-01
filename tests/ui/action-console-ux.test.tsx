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
import { ApproachSlotDeck, GlideSlopeIndicator, computeLocaliser } from '../../src/view/ui/FlightControlWidgets'
import { PilotBadge, generatePilotProfile } from '../../src/view/ui/pilot'
import { buildAircraftContextMenu, buildFieldContextMenu } from '../../src/view/ui/flightContextMenu'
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

    // Strict 2+2 tab layout defaults to Clear; PilotBadge, ApproachSlotDeck, dimensions stay inside tabs.
    expect(htmlApproach).toContain('Deselect')
    expect(htmlApproach).toContain('Esc')
    expect(htmlApproach).toContain('7.5 NM to 26R')
    expect(htmlApproach).toContain('9 min MIN')
    expect(htmlApproach).toContain('v3-pilot-avatar')
    expect(htmlApproach).toContain('v3-cp-tabs')
    expect(htmlApproach).toContain('v3-cp-bracket')
    expect(htmlApproach).toContain('>Clear</span>')
    expect(htmlApproach).toContain('>Runway &amp; Gate</span>')
    expect(htmlApproach).toContain('>Vectors &amp; Spacing</span>')
    expect(htmlApproach).toContain('>Log &amp; Airframe</span>')
    expect(htmlApproach).not.toContain('v3-asd-tabs')
    expect(htmlApproach).not.toContain('v3-fpc-dims')
    expect(htmlApproach).not.toContain('v3-pilot-badge')
    expect(htmlApproach).not.toContain('v3-fpc-gs-bar')
    // Exactly one Go around & one Clear to land button (no duplicates).
    expect((htmlApproach.match(/>Clear to land</g) ?? []).length).toBe(1)
    expect((htmlApproach.match(/>Go around</g) ?? []).length).toBe(1)

    // Aircraft context menu exposes nested submenus with safety confirm inside 1.5 NM.
    const menuItems = buildAircraftContextMenu(
      sim.state,
      { ...subject, distance: 1.0 * NM },
      ['land', 'speed', 'altitude', 'heading', 'minimum', 'extend', 'goaround', 'assign'],
      ['26R', '26L'],
      ['A04', 'A05'],
      {
        onIssue: noop,
        onCancel: noop,
        onAssignStand: noop,
        onSetExitMode: noop,
        onFollowMe: noop,
        onLocate: noop,
        onInspect: noop,
        onOpenApproachTab: noop,
        onOpenStatusTab: noop,
        onOpenComposer: noop,
        onOpenLog: noop,
        onConfirmGoAround: noop,
      },
    )
    expect(menuItems.some(i => i.label === 'Clearance' && !!i.submenu?.length)).toBe(true)
    expect(menuItems.some(i => i.label.startsWith('Runway') && !!i.submenu?.length)).toBe(true)
    expect(menuItems.some(i => i.label === 'Speed / Alt / Hdg' && !!i.submenu?.length)).toBe(true)
    expect(menuItems.some(i => i.label === 'Ground & Stand' && !!i.submenu?.length)).toBe(true)
    expect(menuItems.some(i => i.label === 'Inspect' && !!i.submenu?.length)).toBe(true)
    expect(menuItems.some(i => i.label === 'Go around (confirm)…' && i.danger)).toBe(true)

    const fieldMenu = buildFieldContextMenu(sim.state, {
      paused: false,
      hard: false,
      isGuided: true,
      onView: noop,
      onResetView: noop,
      onOpenRequests: noop,
      onOpenTimetable: noop,
      onOpenRadio: noop,
      onOpenMatch: noop,
      onOpenRunwaySettings: noop,
      onTogglePause: noop,
      onToggleLayout: noop,
    })
    expect(fieldMenu.some(i => i.label === 'View' && !!i.submenu?.length)).toBe(true)
    expect(fieldMenu.some(i => i.label === 'Runways' && !!i.submenu?.length)).toBe(true)
    expect(fieldMenu.some(i => i.label === 'Traffic' && !!i.submenu?.length)).toBe(true)

    const slotHtml = renderToStaticMarkup(
      <ApproachSlotDeck flight={subject} runway={sim.state.runways[0]} traffic={[lead, subject]} defaultTab="slot" />,
    )
    expect(slotHtml).toContain('TDZ 0s')
    expect(slotHtml).toContain('NLD99')
    expect(slotHtml).not.toContain('<circle')

    const sightlineHtml = renderToStaticMarkup(
      <ApproachSlotDeck flight={subject} runway={sim.state.runways[0]} traffic={[lead, subject]} defaultTab="sightline" />,
    )
    expect(sightlineHtml).toContain('PAPI')
    expect(sightlineHtml).toContain('LOC')
    expect(sightlineHtml).toContain('RWY')
    expect(sightlineHtml).toContain('SEP')
    expect(sightlineHtml).toContain('LIM')

    const locHtml = renderToStaticMarkup(
      <ApproachSlotDeck flight={subject} runway={sim.state.runways[0]} traffic={[lead, subject]} defaultTab="loc" />,
    )
    expect(locHtml).toContain('Full scale ±2.5°')

    // Localiser geometry: right of centerline prompts Fly left, centered reads Established.
    const rw = { threshold: { x: 0, y: 0 }, heading: 0, id: '36' } // north heading, inbound from south (-y)
    expect(computeLocaliser({ x: 0, y: -5 * NM, runway: '36' }, rw).established).toBe(true)
    const rightOfCl = computeLocaliser({ x: 250, y: -5 * NM, runway: '36' }, rw)
    expect(rightOfCl.xtrackM).toBeCloseTo(250, 3)
    expect(rightOfCl.label).toContain('Fly left')
    const leftOfCl = computeLocaliser({ x: -250, y: -5 * NM, runway: '36' }, rw)
    expect(leftOfCl.label).toContain('Fly right')
    expect(computeLocaliser({ x: 0, y: -20 * NM, runway: '36' }, rw).offScale).toBe(true)

    // Deterministic pilot identity & portrait module.
    const pA = generatePilotProfile('ac-1:NLD101', { livery: 'NLD' })
    const pB = generatePilotProfile('ac-1:NLD101', { livery: 'NLD' })
    expect(pA).toEqual(pB)
    expect(pA.name).toMatch(/^Capt\. /)
    const pHeli = generatePilotProfile('ac-2:HLI01', { isHeli: true })
    expect(pHeli.dress).toBe('heli-hivis')
    const badgeHtml = renderToStaticMarkup(<PilotBadge flight={subject} size={36} />)
    expect(badgeHtml).toContain('v3-pilot-avatar')
    expect(badgeHtml).toContain(generatePilotProfile(`${subject.id}:${subject.callsign}`, { livery: subject.livery }).name)

    const ladderHtml = renderToStaticMarkup(
      <ApproachSlotDeck flight={subject} runway={sim.state.runways[0]} traffic={[lead, subject]} defaultTab="ladder" />,
    )
    expect(ladderHtml).toContain('NLD99')
    expect(ladderHtml).toContain('NM min')
    expect(ladderHtml).toContain('TDZ · RWY')

    // Pre-intercept (> 12.5 NM) never shows fake negative glideslope deviation.
    const farHtml = renderToStaticMarkup(
      <ApproachSlotDeck
        flight={{ ...subject, distance: 20.4 * NM, z: 3800 * 0.3048 }}
        runway={sim.state.runways[0]}
        traffic={[subject]}
        defaultTab="sightline"
      />,
    )
    expect(farHtml).toContain('Pre-intercept')
    expect(farHtml).toContain('Unlit')
    expect(farHtml).not.toContain('ft low')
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
    expect(htmlUnassigned).toContain('v3-cp-rwys')
    expect(htmlUnassigned).toContain('v3-cp-rwy-btn')
    expect(htmlUnassigned).not.toMatch(/aria-label="Assign runway [0-9]+[LRC]?"[^>]*disabled=""/)
    expect(htmlUnassigned).toContain('>Vectors &amp; Spacing</span>')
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
    expect(htmlWithStand).toContain('>Runway &amp; Gate</span>')
    expect(htmlWithStand).toContain('>Vectors &amp; Spacing</span>')
    expect(htmlWithStand).not.toContain('v3-fpc-vec-list')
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
    // Clear tab shows Taxi primary CTA; Surface Route owns reverse tow & right-click submenu.
    expect(htmlHold).toContain('>Surface Route</span>')
    expect(htmlHold).toContain('>Taxi</span>')
    const holdMenu = buildAircraftContextMenu(sim.state, holdAc, ['taxi', 'reverse'], ['26R', '26L'], [], {
      onIssue: noop,
      onCancel: noop,
      onFollowMe: noop,
      onLocate: noop,
      onInspect: noop,
      onOpenApproachTab: noop,
      onOpenStatusTab: noop,
      onOpenComposer: noop,
      onOpenLog: noop,
    })
    const gndMenu = holdMenu.find(m => m.id === 'sub:ground')
    expect(gndMenu?.submenu?.some(i => i.label === 'Reverse with tug & escort')).toBe(true)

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

  it('renders live turnaroundJobs, A-CDM milestones (— when unset), VDGS, spill alert, loadsheet, and zero fake tiles when idle', () => {
    const sim = createPreStagedTestSimulation({ airport: 'ADLER', seed: 'UXGSE001', mode: 'sandbox' })
    const arr = sim.state.aircraft.find(x => x.kind === 'arrival')!
    const stand = 'A04'
    const baseState = {
      ...sim.state,
      gates: {
        gates: {
          ...(sim.state.gates?.gates ?? {}),
          [stand]: {
            standId: stand,
            terminal: 'Pier A',
            maxCode: 'C',
            remoteOps: false,
            installedBridges: 1 as const,
            status: 'TURNAROUND' as const,
            occupiedBy: arr.id,
            bridges: [],
            vdgsState: 'OK' as const,
            vdgsStage: 'STOP_OK' as const,
          },
        },
      },
      gse: {
        ...(sim.state.gse ?? { hangars: [], facilities: [], roads: [], vehicles: [] }),
        vehicles: [
          {
            id: 'FUEL-01',
            kind: 'FUEL' as const,
            role: 'FUEL_BOWSER' as const,
            hangarId: 'H1',
            state: 'FUELING' as const,
            x: 0,
            y: 0,
            heading: 0,
            speed: 0,
            fuelPct: 0.62,
            gantryQueued: true,
            fuelPausedReason: 'SPILL' as const,
            standId: stand,
            flightId: arr.id,
            targetX: 0,
            targetY: 0,
            waypoints: [],
            eta: 0,
            progress: 0.4,
            bagsMoved: 0,
            bagsTotal: 0,
            fuelDeliveredL: 2400,
            fuelTargetL: 6000,
          },
        ],
      },
    }

    const parked = {
      ...arr,
      state: 'PARKED_AT_STAND' as const,
      rampStage: 'GROUND_SERVICING' as const,
      stand,
      z: 0,
      gs: 0,
      fuelSpillActive: true,
      hotMinutes: 28,
      acdm: { mtttS: 2100, tobt: sim.state.time + 1200, tsat: sim.state.time + 1320 },
      igom: {
        phase: 'SERVICING' as const,
        tier: 'HUB_MEDIUM' as const,
        targetDurationS: 2100,
        chocksPlaced: true,
        conesPlaced: true,
        gpuConnected: true,
        pcaConnected: false,
        apuRunning: false,
        walkAroundDone: true,
        slidesDisarmed: true,
        slidesArmed: false,
        doorSynoptic: 'OPEN' as const,
        tailStandRequired: false,
        tailStandPlaced: false,
        holdInspected: true,
        aftFirstOffload: true,
        paxOnboardFuelSafe: false,
        aaaBagMatchDone: false,
        loadsheetSigned: false,
        zfwKg: 61200,
        towKg: 74500,
        macPct: 26.4,
        eraClear: true,
        bypassPinInserted: false,
        headsetConnected: false,
        saluteGiven: false,
        taxiLightFlashAck: false,
        deiceRequired: true,
      },
      turnaroundJobs: [
        {
          id: 'job-fuel',
          role: 'FUEL' as const,
          label: 'Jet-A1 fuel',
          side: 'UNDERWING' as const,
          dependsOn: [],
          state: 'PAUSED' as const,
          vehicleId: 'FUEL-01',
          progress: 0.4,
          durationS: 600,
          blocker: 'Spill containment',
        },
      ],
    }

    const htmlLive = renderToStaticMarkup(
      <AlderActionConsole
        s={baseState}
        flight={parked}
        actions={[]}
        dock={[]}
        choices={[]}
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
        initialTab="turnaround"
      />,
    )

    expect(htmlLive).toContain('Fuel spill — pumping paused, ARFF standby')
    expect(htmlLive).toContain('STOP_OK')
    expect(htmlLive).toContain('FUEL-01')
    expect(htmlLive).toContain('62%')
    expect(htmlLive).toContain('Gantry queued')
    expect(htmlLive).toContain('HOT 28m')
    expect(htmlLive).toContain('ZFW 61t')
    expect(htmlLive).toContain('TOW 75t')
    expect(htmlLive).toContain('MAC 26.4%')
    expect(htmlLive).toContain('Jet-A1 fuel')
    expect(htmlLive).toContain('Spill containment')
    expect(htmlLive).toContain('<span>ASRT</span><strong>—</strong>')
    expect(htmlLive).toContain('<span>ASAT</span><strong>—</strong>')
    expect(htmlLive).toContain('<span>AOBT</span><strong>—</strong>')

    const htmlIdle = renderToStaticMarkup(
      <AlderActionConsole
        s={{ ...sim.state, gse: { hangars: [], facilities: [], roads: [], vehicles: [] } }}
        flight={{ ...parked, turnaroundJobs: [], fuelSpillActive: false }}
        actions={[]}
        dock={[]}
        choices={[]}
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
        initialTab="turnaround"
      />,
    )
    expect(htmlIdle).toContain('No live turnaround jobs dispatched yet.')
    expect(htmlIdle).not.toContain('Catering')
  })
})
