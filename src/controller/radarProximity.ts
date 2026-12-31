import type { SimState } from '../model/types'
import { isHeliType } from '../model/airports/shared/aircraft-rules'
import { FT, NM } from '../model/flight/physics'
import { resolveRunwayEnd } from '../model/flight/runway-lookup'
import { independentFinals, towerAirborne } from '../model/flight/safety'

export interface RadarProximityPair {
  aId: string
  bId: string
  sepM: number
  neededNm: number
  breach: boolean
}

export interface RadarProximityResult {
  pairs: RadarProximityPair[]
  closeIds: Set<string>
  breachIds: Set<string>
}

/**
 * Pure read-only radar proximity & separation-breach projection matching
 * `safety-engine.ts` (towerAirborne gate, 1000 ft vertical separation,
 * independentFinals parallel VMC exemption, rotorcraft exemption).
 */
export function computeRadarProximity(s: SimState): RadarProximityResult {
  const pairs: RadarProximityPair[] = []
  const closeIds = new Set<string>()
  const breachIds = new Set<string>()
  const airborne = s.aircraft.filter(a => a.state !== 'HANDED_OFF' && towerAirborne(a))

  for (let i = 0; i < airborne.length; i++) {
    const a = airborne[i]
    for (let j = i + 1; j < airborne.length; j++) {
      const b = airborne[j]
      if (Math.abs(a.z - b.z) >= 1000 * FT) continue
      const sepM = Math.hypot(b.x - a.x, b.y - a.y)
      const heliPair = isHeliType(a.type) || isHeliType(b.type)
      if (heliPair) {
        if (sepM >= 1.5 * NM) continue
        const breach = sepM < 0.25 * NM
        pairs.push({ aId: a.id, bId: b.id, sepM, neededNm: 0.25, breach })
        closeIds.add(a.id)
        closeIds.add(b.id)
        if (breach) {
          breachIds.add(a.id)
          breachIds.add(b.id)
        }
        continue
      }
      const ra = a.runway ? resolveRunwayEnd(s, a.runway) : undefined
      const rb = b.runway ? resolveRunwayEnd(s, b.runway) : undefined
      const bothArr = a.kind === 'arrival' && b.kind === 'arrival'
      let neededNm = 3
      if (bothArr && ra && rb && independentFinals(a, b, ra, rb)) {
        const pairedVisual = a.visualTraffic === b.id || b.visualTraffic === a.id
        neededNm = s.weather.lvp ? 6 : pairedVisual ? 1.1 : 1.5
      }
      const breach = sepM < neededNm * NM
      if (!breach && sepM >= 5 * NM) continue
      if (bothArr && ra && rb && independentFinals(a, b, ra, rb) && !s.weather.lvp && !breach) {
        continue
      }
      pairs.push({ aId: a.id, bId: b.id, sepM, neededNm, breach })
      closeIds.add(a.id)
      closeIds.add(b.id)
      if (breach) {
        breachIds.add(a.id)
        breachIds.add(b.id)
      }
    }
  }
  return { pairs, closeIds, breachIds }
}
