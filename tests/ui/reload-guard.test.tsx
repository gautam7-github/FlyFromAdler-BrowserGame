import React from 'react'
import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.hoisted(() => {
  if (typeof globalThis.Path2D === 'undefined') {
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} addPath() {} })
  }
})

import { createSimulation } from '../../src/model'
import { defaults, prefDefaults } from '../../src/controller/core'
import {
  Game,
  isShiftDirty,
  shouldInterceptReloadKey,
  shouldInterceptSaveKey,
} from '../../src/view/components/Game'

const noop = () => {}

describe('reload protection and save-before-reload dialog', () => {
  it('tracks dirty shift state accurately across saves and shift end', () => {
    const sim = createSimulation({ ...defaults, airport: 'ALDER', seed: 'RELOAD01' })
    const s = sim.state

    const initial = { time: s.time, movements: s.stats.movements, radioLen: s.radio.length }
    expect(isShiftDirty(s, initial)).toBe(false)
    expect(isShiftDirty(s, null)).toBe(false)

    s.time = 12
    expect(isShiftDirty(s, initial)).toBe(true)

    const snap = { time: s.time, movements: s.stats.movements, radioLen: s.radio.length }
    expect(isShiftDirty(s, snap)).toBe(false)

    s.time = 15
    expect(isShiftDirty(s, snap)).toBe(true)

    s.time = snap.time
    s.stats.movements += 1
    expect(isShiftDirty(s, snap)).toBe(true)

    s.stats.movements = snap.movements
    s.radio = [...s.radio, ...s.radio.slice(0, 1)]
    expect(isShiftDirty(s, snap)).toBe(true)

    s.ended = true
    expect(isShiftDirty(s, snap)).toBe(false)
    expect(isShiftDirty(s, null)).toBe(false)
  })

  it('matches plain reload and save shortcuts without breaking hard reloads', () => {
    expect(shouldInterceptReloadKey({ key: 'r', metaKey: true })).toBe(true)
    expect(shouldInterceptReloadKey({ key: 'R', ctrlKey: true })).toBe(true)
    expect(shouldInterceptReloadKey({ key: 'F5', code: 'F5' })).toBe(true)

    expect(shouldInterceptReloadKey({ key: 'r', metaKey: true, shiftKey: true })).toBe(false)
    expect(shouldInterceptReloadKey({ key: 'r', ctrlKey: true, shiftKey: true })).toBe(false)
    expect(shouldInterceptReloadKey({ key: 'r', ctrlKey: true, metaKey: true })).toBe(false)
    expect(shouldInterceptReloadKey({ key: 'r', metaKey: true, repeat: true })).toBe(false)
    expect(shouldInterceptReloadKey({ key: 'r' })).toBe(false)

    expect(shouldInterceptSaveKey({ key: 's', metaKey: true })).toBe(true)
    expect(shouldInterceptSaveKey({ key: 'S', ctrlKey: true })).toBe(true)
    expect(shouldInterceptSaveKey({ key: 's', metaKey: true, shiftKey: true })).toBe(false)
    expect(shouldInterceptSaveKey({ key: 's', metaKey: true, repeat: true })).toBe(false)
    expect(shouldInterceptSaveKey({ key: 's' })).toBe(false)
  })

  it('renders clear save-first warning and actions in the reload modal', () => {
    const sim = createSimulation({ ...defaults, airport: 'ALDER', seed: 'RELOAD02' })
    const html = renderToStaticMarkup(
      <Game
        sim={sim}
        prefs={{ ...prefDefaults, tutorial: false }}
        modal={{ kind: 'reload' }}
        openModal={noop}
        open={noop}
        setPrefs={noop}
        notify={noop}
        end={noop}
      />,
    )

    expect(html).toContain('Save before reloading?')
    expect(html).toContain('Reloading returns to the start screen and loses progress since your last save.')
    expect(html).toContain('No save yet for this shift.')
    expect(html).toContain('Save and reload')
    expect(html).toContain('Save shift')
    expect(html).toContain('Keep playing')
    expect(html).toContain('Reload without saving')
  })
})
