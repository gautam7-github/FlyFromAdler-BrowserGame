import { describe, expect, it } from 'vitest'
import { createSimulation } from '../../src/model'
import {
  applyShiftThemePref,
  prefDefaults,
  resolveShiftThemeOverride,
} from '../../src/controller/core'
import { getSolarState } from '../../src/view/canvas/day-night'

describe('night shift theme propagation', () => {
  it('applies Night override for night shifts without altering non-night shifts', () => {
    expect(resolveShiftThemeOverride({ night: true })).toBe('Night')
    expect(resolveShiftThemeOverride({ night: false })).toBeNull()
    expect(resolveShiftThemeOverride(undefined)).toBeNull()

    const sim = createSimulation({ airport: 'ALDER', mode: 'endless', night: true, seed: 'NGTPROP1' })
    const override = resolveShiftThemeOverride(sim.state.options)
    expect(sim.state.zulu).toBe(6 * 3600)
    expect(override).toBe('Night')
    const solar = getSolarState(sim.state.zulu, override ?? prefDefaults.theme)
    expect(solar.phase).toBe('NIGHT')
    expect(solar.isNight).toBe(true)
    expect(solar.nightFactor).toBe(1)
  })

  it('preserves persisted theme on unrelated pref edits during a night shift and clears override on manual lighting change', () => {
    const persisted = { ...prefDefaults, theme: 'Auto', taxi: true }
    const effective = { ...persisted, theme: 'Night' }

    const toggleTaxi = applyShiftThemePref({ ...effective, taxi: false }, persisted, 'Night')
    expect(toggleTaxi.override).toBe('Night')
    expect(toggleTaxi.prefs.theme).toBe('Auto')
    expect(toggleTaxi.prefs.taxi).toBe(false)

    const pickDay = applyShiftThemePref({ ...effective, theme: 'Day' }, persisted, 'Night')
    expect(pickDay.override).toBeNull()
    expect(pickDay.prefs.theme).toBe('Day')

    const pickAuto = applyShiftThemePref({ ...effective, theme: 'Auto' }, persisted, 'Night')
    expect(pickAuto.override).toBeNull()
    expect(pickAuto.prefs.theme).toBe('Auto')

    const launchNight = applyShiftThemePref({ ...persisted, theme: 'Night' }, persisted, null)
    expect(launchNight.override).toBeNull()
    expect(launchNight.prefs.theme).toBe('Night')
  })
})
