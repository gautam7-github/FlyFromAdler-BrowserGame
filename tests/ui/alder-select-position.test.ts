import { describe, expect, it, vi } from 'vitest'

vi.hoisted(() => {
  if (typeof globalThis.Path2D === 'undefined') {
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} addPath() {} })
  }
})

import { computeSelectMenuPosition } from '../../src/view/ui/AlderSelect'

describe('AlderSelect portaled positioning', () => {
  it('opens upward above bottom-dock triggers when space below cannot fit a tall menu', () => {
    const trigger = { top: 720, bottom: 744, left: 320, right: 440, width: 120, height: 24 }
    const style = computeSelectMenuPosition(
      trigger,
      { scrollHeight: 620, offsetWidth: 160 },
      'right',
      1440,
      900,
    )
    expect(style.position).toBe('fixed')
    expect(style.top).toBe('auto')
    expect(style.bottom).toBe(184)
    expect(style.maxHeight).toBe(260)
    expect(style.overflowY).toBe('auto')
    expect(style.left).toBe(280)
    expect(style.zIndex).toBe(450)
  })

  it('opens downward below toolbar triggers when space below fits the menu and clamps to viewport edges', () => {
    const trigger = { top: 690, bottom: 714, left: 4, right: 112, width: 108, height: 24 }
    const style = computeSelectMenuPosition(
      trigger,
      { scrollHeight: 130, offsetWidth: 160 },
      'left',
      1280,
      900,
    )
    expect(style.top).toBe(718)
    expect(style.bottom).toBe('auto')
    expect(style.left).toBe(8)
    expect(style.maxHeight).toBe(174)
    expect(style.overflowY).toBe('auto')
  })

  it('clamps right-aligned menus inside narrow viewports and caps maxHeight to available space', () => {
    const trigger = { top: 180, bottom: 204, left: 310, right: 386, width: 76, height: 24 }
    const style = computeSelectMenuPosition(
      trigger,
      { scrollHeight: 500, offsetWidth: 260 },
      'right',
      390,
      400,
    )
    expect(style.top).toBe(208)
    expect(style.maxHeight).toBe(184)
    expect(style.left).toBe(122)
  })
})
