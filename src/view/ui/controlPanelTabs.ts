import type { Aircraft, Runway, SimState } from '../../model/types'
import { getAirport } from '../../model/airports'
import { resolveRunwayEnd } from '../../model/flight/runway-lookup'

export type CpTabGroup = 'arriving' | 'gate' | 'taxi' | 'departing'

export type CpTabId =
  | 'clear'
  | 'rwyGate'
  | 'vectorsSpacing'
  | 'turnaround'
  | 'slotDeparture'
  | 'surfaceRoute'
  | 'runwaysExits'
  | 'departureRwy'
  | 'climbHandoff'
  | 'logAirframe'

export type CpTabIconName = 'clearShield' | 'runway' | 'vectors' | 'standGate' | 'sidRoute' | 'taxi' | 'handoff' | 'log'

export interface CpTabSpec {
  id: CpTabId
  label: string
  tier: 0 | 1 | 2 | 3
  icon: CpTabIconName
}

export interface PhysicalRunwayPair {
  pairKey: string
  ends: Runway[]
}

const GROUP_META: Record<CpTabGroup, { label: string; middle: [CpTabSpec, CpTabSpec] }> = {
  arriving: {
    label: 'Arriving',
    middle: [
      { id: 'rwyGate', label: 'Runway & Gate', tier: 1, icon: 'runway' },
      { id: 'vectorsSpacing', label: 'Vectors & Spacing', tier: 2, icon: 'vectors' },
    ],
  },
  gate: {
    label: 'At Gate',
    middle: [
      { id: 'turnaround', label: 'Turnaround', tier: 1, icon: 'standGate' },
      { id: 'slotDeparture', label: 'Slot & Departure', tier: 2, icon: 'sidRoute' },
    ],
  },
  taxi: {
    label: 'Taxiing',
    middle: [
      { id: 'surfaceRoute', label: 'Surface Route', tier: 1, icon: 'taxi' },
      { id: 'runwaysExits', label: 'Runways & Exits', tier: 2, icon: 'runway' },
    ],
  },
  departing: {
    label: 'Departing',
    middle: [
      { id: 'departureRwy', label: 'Departure RWY', tier: 1, icon: 'runway' },
      { id: 'climbHandoff', label: 'Climb & Handoff', tier: 2, icon: 'handoff' },
    ],
  },
}

const FIXED_LEFT_TAB: CpTabSpec = { id: 'clear', label: 'Clear', tier: 0, icon: 'clearShield' }
const FIXED_RIGHT_TAB: CpTabSpec = { id: 'logAirframe', label: 'Log & Airframe', tier: 3, icon: 'log' }

/**
 * Classifies an aircraft into one of the four operational control-panel phase groups.
 * - `GO_AROUND` stays in `arriving` so vectoring & runway reassignment remain open.
 * - `HOLD_SHORT` with `crossRunway` belongs in `taxi` (runway crossing), never `departing`.
 * - `RTO` returns to `taxi` for vacate/tow/stand recovery.
 */
export function classifyControlPanelGroup(a: Pick<Aircraft, 'state' | 'crossRunway'>): CpTabGroup {
  switch (a.state) {
    case 'APPROACH':
    case 'FINAL':
    case 'FLARE':
    case 'ROLLOUT':
    case 'GO_AROUND':
    case 'SPAWNED':
      return 'arriving'
    case 'PARKED_AT_STAND':
      return 'gate'
    case 'HOLD_SHORT':
      return a.crossRunway ? 'taxi' : 'departing'
    case 'PUSHING_BACK':
    case 'READY_TO_TAXI':
    case 'TAXI_OUT':
    case 'TAXI_IN':
    case 'HOLD_POSITION':
    case 'HOLD_AFTER_VACATE':
    case 'VACATING':
    case 'CROSSING_RWY':
    case 'RTO':
      return 'taxi'
    case 'LINE_UP':
    case 'TAKEOFF_ROLL':
    case 'CLIMB_OUT':
    case 'HANDED_OFF':
      return 'departing'
  }
}

export function getControlPanelTabs(a: Pick<Aircraft, 'state' | 'crossRunway'>): {
  group: CpTabGroup
  groupLabel: string
  tabs: [CpTabSpec, CpTabSpec, CpTabSpec, CpTabSpec]
} {
  const group = classifyControlPanelGroup(a)
  const meta = GROUP_META[group]
  return {
    group,
    groupLabel: meta.label,
    tabs: [FIXED_LEFT_TAB, meta.middle[0], meta.middle[1], FIXED_RIGHT_TAB],
  }
}

/**
 * Lists ALL physical runway ends grouped by tarmac pair (including CLOSED, tailwind,
 * short, and late re-course ends) using `resolveRunwayEnd()` — never `sim.runwayChoices()`,
 * which strips CLOSED ends and prevents realistic VHF pilot rejection.
 */
export function getAllPhysicalRunwayEnds(s: SimState): PhysicalRunwayPair[] {
  const pairs: PhysicalRunwayPair[] = []
  const seen = new Set<string>()

  const pushStrip = (firstId: string, secondId: string) => {
    const a = resolveRunwayEnd(s, firstId)
    const b = secondId && secondId !== firstId ? resolveRunwayEnd(s, secondId) : undefined
    const ids = [firstId, secondId].filter(Boolean).sort()
    const pairKey = ids.join('/')
    if (seen.has(pairKey)) return
    seen.add(pairKey)
    const ends: Runway[] = []
    if (a) ends.push(a)
    if (b && b.id !== a?.id) ends.push(b)
    if (ends.length) pairs.push({ pairKey, ends })
  }

  for (const r of s.runways) {
    pushStrip(r.id, r.reciprocal)
  }

  // Fallback check against airport strips if a strip is absent from s.runways
  const strips = getAirport(s.airport).data.strips ?? []
  for (const strip of strips) {
    if (strip[0]) {
      pushStrip(strip[0].id, strip[1]?.id ?? strip[0].reciprocal)
    }
  }

  return pairs
}

export function getRunwayGlideDeg(s: SimState, runwayId: string): number {
  const rw = runwayId ? resolveRunwayEnd(s, runwayId) : undefined
  const runtimeGlide = (rw as (Runway & { ils?: { glide?: number } }) | undefined)?.ils?.glide
  if (typeof runtimeGlide === 'number' && Number.isFinite(runtimeGlide)) return runtimeGlide
  for (const strip of getAirport(s.airport).data.strips ?? []) {
    for (const end of strip) {
      if (end.id === runwayId && typeof end.ils?.glide === 'number') return end.ils.glide
    }
  }
  return 3
}

export function mapLegacyDetailTab(
  detailTab: 'approach' | 'vectors' | 'console' | undefined,
  a: Pick<Aircraft, 'state' | 'crossRunway'>,
): CpTabId {
  const { tabs } = getControlPanelTabs(a)
  if (!detailTab) return 'clear'
  if (detailTab === 'approach') return tabs[1].id
  if (detailTab === 'vectors') return tabs[2].id
  return 'logAirframe'
}
