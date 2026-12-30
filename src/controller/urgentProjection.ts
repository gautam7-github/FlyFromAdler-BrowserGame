import { formatTcasBadge } from '../model/brain/tcas'
import { getFuelTier } from '../model/flight/envelope'
import type { Aircraft, SimState } from '../model/types'

export type UrgentKind = 'EMERGENCY' | 'TCAS' | 'READBACK' | 'FUEL' | 'ALERT'
export type UrgentSeverity = 'critical' | 'warning'

export interface UrgentItem {
  id: string
  flightId?: string
  callsign?: string
  kind: UrgentKind
  severity: UrgentSeverity
  title: string
  detail: string
  escalationKey: string
  acked: boolean
}

export interface UrgentProjection {
  items: UrgentItem[]
  activeCount: number
  newCount: number
  urgentFlightIds: Set<string>
}

export type UrgentAckMap = Record<string, string>

function fuelMinutes(a: Aircraft): number {
  return Math.max(0, Math.floor(a.fuel / 60))
}

function severityRank(item: UrgentItem): number {
  if (item.severity === 'critical') return 0
  return 1
}

/**
 * Pure, deterministic urgent-alert projection.
 * Mounted outside strip/search filters so emergencies, TCAS TA/RA, READBACK_CHECK,
 * fuel alerts, and active runway alerts never disappear behind UI filters.
 * Acknowledge is strictly UI-only and never mutates SimState or score.
 */
export function buildUrgentProjection(s: SimState, ackMap: UrgentAckMap = {}): UrgentProjection {
  const raw: Omit<UrgentItem, 'acked'>[] = []
  const urgentFlightIds = new Set<string>()

  for (const a of s.aircraft) {
    if (a.state === 'HANDED_OFF') continue

    if (a.emergency) {
      const id = `emerg:${a.id}`
      urgentFlightIds.add(a.id)
      raw.push({
        id,
        flightId: a.id,
        callsign: a.callsign,
        kind: 'EMERGENCY',
        severity: 'critical',
        title: `${a.callsign} Emergency`,
        detail: a.emergency,
        escalationKey: `EMERGENCY:critical:${a.emergency}:${a.state}`,
      })
    }

    if (a.tcas && (a.tcas.phase === 'TA' || a.tcas.phase === 'RA_PENDING' || a.tcas.phase === 'RA_ACTIVE')) {
      const isRa = a.tcas.phase === 'RA_PENDING' || a.tcas.phase === 'RA_ACTIVE'
      const badge = formatTcasBadge(a.tcas) || a.tcas.phase
      const id = `tcas:${a.id}`
      urgentFlightIds.add(a.id)
      raw.push({
        id,
        flightId: a.id,
        callsign: a.callsign,
        kind: 'TCAS',
        severity: isRa ? 'critical' : 'warning',
        title: `${a.callsign} TCAS ${badge}`,
        detail: a.tcas.intruderCallsign ? `vs ${a.tcas.intruderCallsign}` : 'Traffic conflict',
        escalationKey: `TCAS:${isRa ? 'critical' : 'warning'}:${a.tcas.phase}:${a.tcas.advisory}`,
      })
    }

    if (a.radioStage === 'READBACK_CHECK') {
      const id = `rb:${a.id}`
      urgentFlightIds.add(a.id)
      raw.push({
        id,
        flightId: a.id,
        callsign: a.callsign,
        kind: 'READBACK',
        severity: 'critical',
        title: `${a.callsign} Verify readback`,
        detail: a.readbackError ? `Heard: ${a.readbackError}` : 'Readback check required',
        escalationKey: `READBACK:critical:${Math.floor(a.radioSince)}:${a.readbackError ?? 'check'}`,
      })
    }

    const fuelTier = a.z > 0 && a.kind === 'arrival' ? getFuelTier(a.fuel) : 'normal'
    if (fuelTier === 'min' || fuelTier === 'mayday') {
      const mins = fuelMinutes(a)
      const mayday = fuelTier === 'mayday'
      const id = `fuel:${a.id}`
      urgentFlightIds.add(a.id)
      raw.push({
        id,
        flightId: a.id,
        callsign: a.callsign,
        kind: 'FUEL',
        severity: mayday ? 'critical' : 'warning',
        title: `${a.callsign} ${mayday ? 'Fuel mayday' : 'Minimum fuel'}`,
        detail: `${mins} min remaining`,
        escalationKey: `FUEL:${mayday ? 'critical' : 'warning'}:${mayday ? 'mayday' : 'min'}`,
      })
    }
  }

  if (s.alert && s.alertUntil > s.time) {
    const id = 'sim-alert:active'
    raw.push({
      id,
      kind: 'ALERT',
      severity: 'critical',
      title: 'Tower alert',
      detail: s.alert,
      escalationKey: `ALERT:critical:${s.alert}`,
    })
  }

  const items: UrgentItem[] = raw
    .map(item => ({
      ...item,
      acked: ackMap[item.id] === item.escalationKey,
    }))
    .sort((a, b) => Number(a.acked) - Number(b.acked) || severityRank(a) - severityRank(b) || a.id.localeCompare(b.id))

  return {
    items,
    activeCount: items.length,
    newCount: items.filter(i => !i.acked).length,
    urgentFlightIds,
  }
}

export function acknowledgeUrgent(ackMap: UrgentAckMap, item: UrgentItem): UrgentAckMap {
  if (ackMap[item.id] === item.escalationKey) return ackMap
  return { ...ackMap, [item.id]: item.escalationKey }
}

/**
 * Drops stale acknowledgements when alerts resolve or revert on rewind.
 */
export function pruneUrgentAckMap(ackMap: UrgentAckMap, items: readonly UrgentItem[]): UrgentAckMap {
  const activeKeys = new Map(items.map(i => [i.id, i.escalationKey]))
  let changed = false
  const next: UrgentAckMap = {}
  for (const [id, key] of Object.entries(ackMap)) {
    if (activeKeys.get(id) === key) next[id] = key
    else changed = true
  }
  return changed ? next : ackMap
}
