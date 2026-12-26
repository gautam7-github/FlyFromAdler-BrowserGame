export type EnginePillar =
  | 'I_MOVEMENT'
  | 'II_PAYLOAD'
  | 'III_ASSETS_ENV'
  | 'IV_CRISIS_CMD'

export type SubEngineRateHz = 60 | 4 | 1 | 'EVENT'

export interface SubEngineDescriptor {
  readonly id: string
  readonly rate: SubEngineRateHz
  readonly tick?: (tickNumber: number, dtS: number) => void
}

export interface DomainEngineDescriptor {
  readonly id: string
  readonly folder: string
  readonly pillar: EnginePillar
  readonly stateSlice: string
  readonly causalOrder: number
  readonly subEngines: readonly SubEngineDescriptor[]
}

export interface MeceEngineRegistry {
  readonly domains: readonly DomainEngineDescriptor[]
  step(tickNumber: number, dtS: number): void
  stats(): {
    domainCount: number
    subEngineCount: number
    byRate: Record<SubEngineRateHz, number>
  }
}

export function createMeceEngineRegistry(
  domains: readonly DomainEngineDescriptor[]
): MeceEngineRegistry {
  const ordered = [...domains].sort((a, b) => a.causalOrder - b.causalOrder)

  return {
    domains: ordered,
    step(tickNumber: number, dtS: number) {
      for (let i = 0; i < ordered.length; i++) {
        const subs = ordered[i].subEngines
        for (let j = 0; j < subs.length; j++) {
          const sub = subs[j]
          if (!sub.tick || sub.rate === 'EVENT') continue
          if (sub.rate === 60) {
            sub.tick(tickNumber, dtS)
          } else if (sub.rate === 4 && tickNumber % 15 === 0) {
            sub.tick(tickNumber, dtS * 15)
          } else if (sub.rate === 1 && tickNumber % 60 === 0) {
            sub.tick(tickNumber, dtS * 60)
          }
        }
      }
    },
    stats() {
      const byRate: Record<SubEngineRateHz, number> = { 60: 0, 4: 0, 1: 0, EVENT: 0 }
      let subEngineCount = 0
      for (const d of ordered) {
        for (const s of d.subEngines) {
          subEngineCount++
          byRate[s.rate]++
        }
      }
      return { domainCount: ordered.length, subEngineCount, byRate }
    },
  }
}
