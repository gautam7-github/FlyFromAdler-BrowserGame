import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import {
  classifyControlPanelGroup,
  getAllPhysicalRunwayEnds,
  getControlPanelTabs,
  getRunwayGlideDeg,
  mapLegacyDetailTab,
} from '../../src/view/ui/controlPanelTabs'

describe('controlPanelTabs 2+2 phase-adaptive classifier and physical runway lookup', () => {
  it('maps every Phase accurately with GO_AROUND in arriving, crossing HOLD_SHORT and RTO in taxi', () => {
    expect(classifyControlPanelGroup({ state: 'APPROACH', crossRunway: '' })).toBe('arriving')
    expect(classifyControlPanelGroup({ state: 'FINAL', crossRunway: '' })).toBe('arriving')
    expect(classifyControlPanelGroup({ state: 'FLARE', crossRunway: '' })).toBe('arriving')
    expect(classifyControlPanelGroup({ state: 'ROLLOUT', crossRunway: '' })).toBe('arriving')
    expect(classifyControlPanelGroup({ state: 'GO_AROUND', crossRunway: '' })).toBe('arriving')

    expect(classifyControlPanelGroup({ state: 'PARKED_AT_STAND', crossRunway: '' })).toBe('gate')

    expect(classifyControlPanelGroup({ state: 'HOLD_SHORT', crossRunway: '26L' })).toBe('taxi')
    expect(classifyControlPanelGroup({ state: 'RTO', crossRunway: '' })).toBe('taxi')
    expect(classifyControlPanelGroup({ state: 'PUSHING_BACK', crossRunway: '' })).toBe('taxi')
    expect(classifyControlPanelGroup({ state: 'TAXI_OUT', crossRunway: '' })).toBe('taxi')
    expect(classifyControlPanelGroup({ state: 'TAXI_IN', crossRunway: '' })).toBe('taxi')
    expect(classifyControlPanelGroup({ state: 'HOLD_AFTER_VACATE', crossRunway: '' })).toBe('taxi')
    expect(classifyControlPanelGroup({ state: 'CROSSING_RWY', crossRunway: '26R' })).toBe('taxi')

    expect(classifyControlPanelGroup({ state: 'HOLD_SHORT', crossRunway: '' })).toBe('departing')
    expect(classifyControlPanelGroup({ state: 'LINE_UP', crossRunway: '' })).toBe('departing')
    expect(classifyControlPanelGroup({ state: 'TAKEOFF_ROLL', crossRunway: '' })).toBe('departing')
    expect(classifyControlPanelGroup({ state: 'CLIMB_OUT', crossRunway: '' })).toBe('departing')
  })

  it('keeps fixed Clear and Log & Airframe anchor tabs around phase-adaptive center tabs', () => {
    const arr = getControlPanelTabs({ state: 'APPROACH', crossRunway: '' })
    expect(arr.tabs.map(t => t.label)).toEqual(['Clear', 'Runway & Gate', 'Vectors & Spacing', 'Log & Airframe'])

    const gate = getControlPanelTabs({ state: 'PARKED_AT_STAND', crossRunway: '' })
    expect(gate.tabs.map(t => t.label)).toEqual(['Clear', 'Turnaround', 'Slot & Departure', 'Log & Airframe'])

    const taxi = getControlPanelTabs({ state: 'TAXI_OUT', crossRunway: '' })
    expect(taxi.tabs.map(t => t.label)).toEqual(['Clear', 'Surface Route', 'Runways & Exits', 'Log & Airframe'])

    const dep = getControlPanelTabs({ state: 'HOLD_SHORT', crossRunway: '' })
    expect(dep.tabs.map(t => t.label)).toEqual(['Clear', 'Departure RWY', 'Climb & Handoff', 'Log & Airframe'])

    expect(mapLegacyDetailTab('approach', { state: 'APPROACH', crossRunway: '' })).toBe('rwyGate')
    expect(mapLegacyDetailTab('vectors', { state: 'APPROACH', crossRunway: '' })).toBe('vectorsSpacing')
    expect(mapLegacyDetailTab('console', { state: 'APPROACH', crossRunway: '' })).toBe('logAirframe')
  })

  it('returns ALL physical runway ends including CLOSED strips grouped by pair, plus dynamic glideslope', () => {
    const alder = createSimulation({ airport: 'ADLER', seed: 'CPTAB-A1', mode: 'sandbox' })
    // Close one physical strip and verify both its ends are STILL returned for VHF rejection.
    alder.state.runways[0].active = 'CLOSED'
    const alderPairs = getAllPhysicalRunwayEnds(alder.state)
    expect(alderPairs).toHaveLength(2)
    const allIds = alderPairs.flatMap(p => p.ends.map(e => e.id))
    expect(allIds).toHaveLength(4)
    expect(allIds).toContain(alder.state.runways[0].id)
    expect(allIds).toContain(alder.state.runways[0].reciprocal)
    expect(alderPairs[0].ends.every(e => e.active === 'CLOSED')).toBe(true)

    const cedar = createSimulation({ airport: 'CEDAR', seed: 'CPTAB-C1', mode: 'sandbox' })
    const cedarPairs = getAllPhysicalRunwayEnds(cedar.state)
    expect(cedarPairs).toHaveLength(1)
    expect(cedarPairs[0].ends.map(e => e.id)).toEqual(['27', '09'])
    expect(getRunwayGlideDeg(cedar.state, '27')).toBe(3.5)
    expect(getRunwayGlideDeg(cedar.state, '09')).toBe(3)
  })
})
