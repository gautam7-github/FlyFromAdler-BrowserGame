// Match Event Report — deterministic congestion index & bottleneck attribution.
// Pure math: DOM-free, zero randomness, zero clock reads.
import type { BottleneckKind } from './types'

export interface CongestionInput {
  openRunways: number
  occupiedRunways: number
  arrivalsQueueDepth: number
  finalCount: number
  departuresWaiting: number
  holdShortCount: number
  taxiingCount: number
  occupiedStands: number
  totalStands: number
  movementsPerHour: number
  capacityAim: number
  avgDelayS: number
  lvp: boolean
  crosswindKt?: number
}

export interface CongestionFactor {
  kind: BottleneckKind
  score: number
  detail: string
}

export interface CongestionResult {
  /** Normalized 0–100 index. */
  congestionIndex: number
  bottleneck: BottleneckKind
  factors: CongestionFactor[]
  explanation: string
}

const clamp01 = (v: number) => (v <= 0 ? 0 : v >= 1 ? 1 : v)

/**
 * Compute normalized 0–100 congestion index and deterministic bottleneck attribution.
 * Empty calm fields always return `congestionIndex: 0` and `bottleneck: 'BALANCED'`.
 */
export function computeCongestion(input: CongestionInput): CongestionResult {
  const openRwys = Math.max(1, input.openRunways)
  const rwyOccRatio = clamp01(input.occupiedRunways / openRwys)
  const rwyScore = Math.round(
    clamp01(rwyOccRatio * 0.55 + (input.holdShortCount / Math.max(2, openRwys * 2)) * 0.45) * 100,
  )

  const arrLoad = input.arrivalsQueueDepth + input.finalCount * 0.8
  const arrScore = Math.round(clamp01(arrLoad / Math.max(4, openRwys * 4)) * 100)

  const taxiLoad = input.taxiingCount + input.holdShortCount * 1.2
  const taxiScore = Math.round(clamp01(taxiLoad / 12) * 100)

  const standRatio = input.totalStands > 0 ? clamp01(input.occupiedStands / input.totalStands) : 0
  const standScore = Math.round(standRatio * 100)

  const turnScore = Math.round(
    clamp01((input.avgDelayS / 420) * 0.65 + (input.departuresWaiting / 10) * 0.35) * 100,
  )

  const xw = input.crosswindKt ?? 0
  const wxScore = Math.round(clamp01((input.lvp ? 0.72 : 0) + (xw > 15 ? (xw - 15) / 25 : 0) * 0.35) * 100)

  const rateRatio = input.capacityAim > 0 ? clamp01(input.movementsPerHour / input.capacityAim) : 0

  const weighted =
    rwyScore * 0.28 +
    arrScore * 0.18 +
    taxiScore * 0.14 +
    standScore * 0.12 +
    turnScore * 0.12 +
    wxScore * 0.10 +
    Math.round(rateRatio * 100) * 0.06

  const congestionIndex = Math.max(0, Math.min(100, Math.round(weighted)))

  const factors: CongestionFactor[] = (
    [
      {
        kind: 'RUNWAY',
        score: rwyScore,
        detail: `${input.occupiedRunways}/${input.openRunways} runways active, ${input.holdShortCount} holding short`,
      },
      {
        kind: 'ARRIVAL_STACK',
        score: arrScore,
        detail: `${input.arrivalsQueueDepth} queued, ${input.finalCount} on final`,
      },
      {
        kind: 'TAXI',
        score: taxiScore,
        detail: `${input.taxiingCount} taxiing, ${input.holdShortCount} holding short`,
      },
      {
        kind: 'STANDS',
        score: standScore,
        detail: `${input.occupiedStands}/${input.totalStands} stands occupied`,
      },
      {
        kind: 'TURNAROUND',
        score: turnScore,
        detail: `${input.departuresWaiting} waiting departures, ${Math.round(input.avgDelayS)} s avg delay`,
      },
      {
        kind: 'WEATHER_LVP',
        score: wxScore,
        detail: input.lvp ? 'Low Visibility Procedures active' : `Crosswind ${Math.round(xw)} kt`,
      },
    ] as CongestionFactor[]
  ).sort((a, b) => b.score - a.score || (a.kind < b.kind ? -1 : 1))

  const top = factors[0]
  const bottleneck: BottleneckKind = !top || top.score < 30 ? 'BALANCED' : top.kind
  const explanation =
    bottleneck === 'BALANCED'
      ? 'Flow balanced across runways, stands, and taxiways.'
      : `${bottleneck.replaceAll('_', ' ')} pressure — ${top.detail}.`

  return { congestionIndex, bottleneck, factors, explanation }
}
