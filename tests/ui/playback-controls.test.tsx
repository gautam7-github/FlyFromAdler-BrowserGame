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
import { Game, shouldTogglePauseOnSpace } from '../../src/view/components/Game'
import { AlderToolbar } from '../../src/view/ui/AlderToolbar'

const noop = () => {}

describe('playback controls and sticky simulation speed', () => {
  it('toggles play/pause on Space anywhere except interactive controls, text-entry fields, and modals', () => {
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'BODY' } }, false)).toBe(true)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'TR' } }, false)).toBe(true)
    // P0/E17: Space yields to native and ARIA interactive controls.
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'BUTTON' } }, false)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'INPUT', type: 'checkbox' } }, false)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'INPUT', type: 'range' } }, false)).toBe(false)

    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'INPUT', type: 'text' } }, false)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'INPUT', type: 'search' } }, false)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'TEXTAREA' } }, false)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'SELECT' } }, false)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'DIV', isContentEditable: true } }, false)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', target: { tagName: 'BUTTON' } }, true)).toBe(false)
    expect(shouldTogglePauseOnSpace({ key: ' ', code: 'Space', repeat: true, target: { tagName: 'BODY' } }, false)).toBe(false)
  })

  it('renders explicit Play and Pause buttons and never shows slowed-to-1x lock copy during alerts', () => {
    const sim = createSimulation({ ...defaults, airport: 'ADLER', seed: 'PLAYCTRL', difficulty: 'ranked' })
    sim.state.slowUntil = sim.state.time + 10

    const html = renderToStaticMarkup(
      <AlderToolbar
        s={sim.state}
        desk="BOTH"
        setDesk={noop}
        view="airport"
        showView={noop}
        paused={false}
        onPlay={noop}
        onPause={noop}
        togglePause={noop}
        speed={4}
        setSpeed={noop}
        canRewind={false}
        onRewind={noop}
        onOpen={noop}
        onFind={noop}
        onSave={noop}
        lastSavedAt={null}
        onAirportInfo={noop}
        onRunwayInfo={noop}
        onLegend={noop}
        onResetLayout={noop}
        prefs={prefDefaults}
        setPrefs={noop}
        airsideCount={0}
        onFull={noop}
      />,
    )

    expect(html).toContain('aria-label="Playback"')
    expect(html).toContain('aria-label="Play"')
    expect(html).toContain('aria-label="Pause"')
    expect(html).not.toContain('Slowed to 1× during active alert')
    expect(html).toContain('4×')

    const gameHtml = renderToStaticMarkup(
      <Game
        sim={sim}
        prefs={{ ...prefDefaults, tutorial: false }}
        modal={null}
        openModal={noop}
        open={noop}
        setPrefs={noop}
        notify={noop}
        end={noop}
      />,
    )
    expect(gameHtml).toContain('aria-label="Playback"')
  })
})
