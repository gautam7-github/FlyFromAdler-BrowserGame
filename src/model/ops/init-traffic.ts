import rawConfig from '../data/init-traffic.json'

export interface InitTrafficConfig {
  enabled: boolean
  parkedAtGates: number
  readyForPushback: number
  initialArrivalsNm: number[]
  featuredParked: [string, string][]
}

export const initTrafficConfig: InitTrafficConfig = {
  enabled: Boolean(rawConfig.enabled),
  parkedAtGates: Math.max(0, Math.floor(Number(rawConfig.parkedAtGates) || 0)),
  readyForPushback: Math.max(0, Math.floor(Number(rawConfig.readyForPushback) || 0)),
  initialArrivalsNm: Array.isArray(rawConfig.initialArrivalsNm)
    ? rawConfig.initialArrivalsNm.filter((n): n is number => Number.isFinite(n) && n > 1)
    : [],
  featuredParked: Array.isArray(rawConfig.featuredParked)
    ? rawConfig.featuredParked
        .filter((pair): pair is [string, string] => Array.isArray(pair) && pair.length === 2)
        .map(([c, t]) => [String(c), String(t)])
    : [],
}
