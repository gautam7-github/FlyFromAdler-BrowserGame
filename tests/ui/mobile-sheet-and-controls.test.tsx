import { describe, expect, it, vi } from 'vitest'
import { renderToStaticMarkup } from 'react-dom/server'

vi.hoisted(() => {
  if (typeof globalThis.Path2D === 'undefined') {
    vi.stubGlobal('Path2D', class { moveTo() {} lineTo() {} quadraticCurveTo() {} addPath() {} })
  }
})

import { createPreStagedTestSimulation, createSimulation, FT, NM } from '../../src/model'
import { resolveRunwayEnd } from '../../src/model/flight/runway-lookup'
import { buildAircraftContextMenu } from '../../src/view/ui/flightContextMenu'
import { ApproachSlotDeck } from '../../src/view/ui/FlightControlWidgets'
import { MobileContextSheet } from '../../src/view/ui/MobileContextSheet'
import { clearSavedShift, loadSavedShift, restore, save } from '../../src/controller/core'

describe('Mobile sheet, dynamic runway/GS readouts, context menu mag var, and save hash guard', () => {
  it('renders MobileContextSheet with active flight tab cleanly', () => {
    const html = renderToStaticMarkup(
      <MobileContextSheet
        mode="half"
        activeTab="flight"
        requestsCount={2}
        activeCount={4}
        onModeChange={vi.fn()}
        onTabChange={vi.fn()}
      >
        <div data-testid="sheet-body">Flight card</div>
      </MobileContextSheet>,
    )
    expect(html).toContain('data-sheet-mode="half"')
    expect(html).toContain('Flight card')
  })

  it('resolves reciprocal runway ends and displays dynamic 3.5 deg GS for CEDAR RWY 27', () => {
    const cedar = createSimulation({
      airport: 'CEDAR',
      seed: 'GS-CHECK-27',
      mode: 'sandbox',
      weather: { windDir: 270, windSpeed: 10 },
    })
    const r27 = resolveRunwayEnd(cedar.state, '27')
    const r09 = resolveRunwayEnd(cedar.state, '09')
    expect(r27?.id).toBe('27')
    expect(r09?.id).toBe('09')
    expect((r27 as typeof r27 & { ils?: { glide: number } })?.ils?.glide).toBe(3.5)
    expect((r09 as typeof r09 & { ils?: { glide: number } })?.ils?.glide).toBe(3)
    expect(r27!.headwind).toBeGreaterThan(0)
    expect(r09!.headwind).toBeLessThan(0)

    const sim = createPreStagedTestSimulation({
      airport: 'CEDAR',
      seed: 'GS-DECK-27',
      mode: 'sandbox',
      weather: { windDir: 270, windSpeed: 10 },
    })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.z > 0)!
    arr.runway = '27'
    arr.distance = 6 * NM
    arr.z = 2100 * FT
    const html = renderToStaticMarkup(
      <ApproachSlotDeck
        flight={arr}
        runway={r27}
        traffic={sim.state.aircraft}
        state={sim.state}
        isHeli={false}
        queueRanks={new Map()}
      />,
    )
    expect(html).toContain('3.5° GS')
    expect(html).not.toContain('3° GS')
  })

  it('subtracts magnetic variation in context menu turns and rejects stale saved layoutHash', () => {
    const sim = createPreStagedTestSimulation({
      airport: 'ADLER',
      seed: 'MAGVAR-01',
      mode: 'sandbox',
      weather: { windDir: 260, windSpeed: 8 },
    })
    const arr = sim.state.aircraft.find(a => a.kind === 'arrival' && a.z > 0)!
    arr.state = 'GO_AROUND'
    arr.pending = null
    arr.assignedHeading = 0
    arr.heading = (100 * Math.PI) / 180 // true 100, variation +10 => mag 090
    arr.distance = 8 * NM
    arr.z = 3000 * FT
    const issued: { action: string; arg?: string | number }[] = []
    const menu = buildAircraftContextMenu(
      sim.state,
      arr,
      sim.actions(arr.id),
      sim.runwayChoices(arr.id),
      [],
      {
        onIssue: (action, arg) => issued.push({ action, arg }),
        onCancel: vi.fn(),
        onFollowMe: vi.fn(),
        onLocate: vi.fn(),
        onInspect: vi.fn(),
        onOpenApproachTab: vi.fn(),
        onOpenStatusTab: vi.fn(),
        onOpenComposer: vi.fn(),
        onOpenLog: vi.fn(),
      },
    )
    const vec = menu.find(item => item.id === 'sub:vectors')
    expect(vec?.submenu?.length).toBeGreaterThan(0)
    const hdgSub = vec?.submenu?.find(c => c.submenu?.some(x => x.id === 'hdg:l30'))
    const leftTurn = hdgSub?.submenu?.find(c => c.id === 'hdg:l30')
    expect(leftTurn).toBeTruthy()
    leftTurn?.onSelect?.()
    expect(issued.find(i => i.action === 'heading')?.arg).toBe(60) // 090 mag - 30 = 060 mag (not 070 true!)

    // Test loadSavedShift rejects mismatched layoutHash/schemaVersion
    const saved = sim.exportSave!()
    const badRecord = {
      meta: { savedAt: Date.now(), reason: 'manual' as const, airport: 'ADLER', zulu: sim.state.zulu },
      payload: { ...saved, layoutHash: '00000000' },
    }
    const store = new Map<string, string>()
    const orig = globalThis.localStorage
    vi.stubGlobal('localStorage', {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    })
    try {
      save('savedShift', badRecord)
      expect(restore('savedShift', null)).not.toBeNull()
      expect(loadSavedShift()).toBeNull()
      clearSavedShift()
    } finally {
      vi.stubGlobal('localStorage', orig)
    }
  })
})
