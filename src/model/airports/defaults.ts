import type { GseHangar } from '../types'
import type {
  AirportCameraPreset,
  AirportDataset,
  AirportModule,
  AirportModuleInput,
  AirportRouteCatalogue,
  CarrierSpec,
  ExclusionBox,
  RunwayRole,
} from './types'
import {
  createNearestSafeY,
  createServiceRoadRouter,
  defaultDistanceToServiceRoad,
  defaultHangarApron,
  defaultHangarBaySlot,
  defaultIsPointInHangarApron,
  defaultRouteGse,
} from './shared/airside-defaults'

export { defaultRouteGse } from './shared/airside-defaults'

export const EMPTY_ROUTE_CATALOGUE: AirportRouteCatalogue = {
  domesticPorts: [],
  intlClosePorts: [],
  intlFarPorts: [],
  cargoPorts: [],
}

export const DEFAULT_CARRIERS: CarrierSpec[] = [
  { icao: 'ALB', name: 'Albion Airways', terminal: 'T1', alliance: 'oneworld', shortHaul: ['A320', 'A321'], longHaul: ['B789', 'B77W'], weight: 8 },
  { icao: 'RHD', name: 'RheinAir', terminal: 'T1', alliance: 'Star Alliance', shortHaul: ['A320', 'A319'], longHaul: ['A359', 'B748'], weight: 6 },
  { icao: 'VLR', name: 'Valoire Air', terminal: 'T1', alliance: 'SkyTeam', shortHaul: ['A320', 'A321'], longHaul: ['B77W', 'A359'], weight: 5 },
  { icao: 'CRS', name: 'Crestline Air', terminal: 'T1', alliance: 'Star Alliance', shortHaul: ['B738'], longHaul: ['B789', 'B772'], weight: 5 },
  { icao: 'TRN', name: 'TransMeridian', terminal: 'T1', alliance: 'SkyTeam', shortHaul: ['B738'], longHaul: ['A339', 'A359'], weight: 5 },
  { icao: 'NLD', name: 'NorthSea Air', terminal: 'T1', alliance: 'SkyTeam', shortHaul: ['B738', 'E190'], longHaul: ['B789'], weight: 4 },
  { icao: 'CRN', name: 'Crown Gulf', terminal: 'T1', alliance: 'Independent', shortHaul: [], longHaul: ['B77W', 'A388'], weight: 3 },
]

/**
 * Automatically derives runway surface exclusion boxes from an airport's runway strips
 * so custom airports get active-runway protection in Rapier2D & BrainRealismEnforcer for free.
 */
export function buildDefaultExclusionZones(data: AirportDataset): ExclusionBox[] {
  const zones: ExclusionBox[] = []
  for (const pair of data.strips) {
    const r = pair[0]
    if (!r) continue
    const halfW = Math.max(25, r.width * 0.55)
    const minX = Math.min(r.start.x, r.end.x) - halfW
    const maxX = Math.max(r.start.x, r.end.x) + halfW
    const minY = Math.min(r.start.y, r.end.y) - halfW
    const maxY = Math.max(r.start.y, r.end.y) + halfW
    zones.push({
      id: `RUNWAY_${r.id}_${r.reciprocal}`,
      kind: 'RUNWAY_SURFACE',
      minX,
      maxX,
      minY,
      maxY,
    })
  }
  return zones
}

/**
 * Default runway role resolver supporting 1-runway, 2-runway (segregated or maintenance mixed),
 * and 3+ runway airports out of the box.
 */
export function defaultResolveRunwayRoles(
  stripCount: number,
  reversed: boolean,
  maintenance: boolean
): RunwayRole[] {
  if (stripCount <= 1) return ['MIX']
  if (stripCount === 2) {
    if (maintenance) return ['CLOSED', 'MIX']
    return reversed ? ['ARR', 'DEP'] : ['DEP', 'ARR']
  }
  return Array.from({ length: stripCount }, (_, i) => {
    if (maintenance && i === 0) return 'CLOSED'
    return i % 2 === (reversed ? 0 : 1) ? 'ARR' : 'DEP'
  })
}

export function createCarrierFlightPicker(carriers: CarrierSpec[]) {
  const active = carriers.length > 0 ? carriers : DEFAULT_CARRIERS
  return function pickFlight(rand: () => number, zuluSeconds: number, maintenance = false): [string, string] {
    const hour = Math.floor((((zuluSeconds % 86400) + 86400) % 86400) / 3600)
    const widebodyShare = maintenance ? 0 : hour >= 5 && hour < 9 ? 0.5 : hour >= 9 && hour < 14 ? 0.35 : 0.42
    const wantLongHaul = rand() < widebodyShare

    let pool = active.filter(c => (wantLongHaul ? c.longHaul.length > 0 : c.shortHaul.length > 0))
    if (pool.length === 0) pool = active.filter(c => c.shortHaul.length > 0 || c.longHaul.length > 0)
    if (pool.length === 0) pool = DEFAULT_CARRIERS
    const totalWeight = pool.reduce((sum, c) => sum + Math.max(1, c.weight), 0)
    let r = rand() * totalWeight
    let picked = pool[0]
    for (const c of pool) {
      r -= Math.max(1, c.weight)
      if (r <= 0) {
        picked = c
        break
      }
    }
    const types = wantLongHaul && picked.longHaul.length > 0
      ? picked.longHaul
      : picked.shortHaul.length > 0
        ? picked.shortHaul
        : picked.longHaul
    const type = types[Math.floor(rand() * types.length)] ?? 'A320'
    return [picked.icao, type]
  }
}

export function createStandAffinityRanker(carriers: CarrierSpec[]) {
  const byIcao = new Map(carriers.map(c => [c.icao.toUpperCase(), c.terminal.toUpperCase()]))
  return function standAffinityRank(standId: string, carrier: string, _isHeavy: boolean): number {
    const term = byIcao.get(carrier.toUpperCase())
    if (!term) return 1
    return standId.toUpperCase().startsWith(term) ? 0 : 2
  }
}

export function buildDefaultCameraPresets(data: AirportDataset): AirportCameraPreset[] {
  const presets: AirportCameraPreset[] = []
  const ends = data.strips.flat()
  const nodes = data.graph.nodes
  if (nodes.length > 0) {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity
    for (const n of nodes) {
      if (n.x < minX) minX = n.x
      if (n.x > maxX) maxX = n.x
      if (n.y < minY) minY = n.y
      if (n.y > maxY) maxY = n.y
    }
    const span = Math.max(600, maxX - minX, maxY - minY)
    presets.push({
      id: 'overview',
      label: 'Overview',
      center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
      scale: Math.max(0.08, Math.min(0.45, 760 / span)),
    })
  }
  for (const end of ends.slice(0, 4)) {
    presets.push({
      id: `rwy-${end.id}`,
      label: `${end.id} Threshold`,
      center: { x: end.threshold.x, y: end.threshold.y },
      scale: 0.3,
    })
  }
  const byTerminal = new Map<string, { sx: number; sy: number; n: number }>()
  for (const node of nodes) {
    if ((node.kind !== 'STAND' && node.kind !== 'REMOTE_BAY') || !node.terminal) continue
    const acc = byTerminal.get(node.terminal) ?? { sx: 0, sy: 0, n: 0 }
    acc.sx += node.x
    acc.sy += node.y
    acc.n += 1
    byTerminal.set(node.terminal, acc)
  }
  for (const [term, acc] of byTerminal) {
    presets.push({
      id: `term-${term}`,
      label: `Terminal ${term}`,
      center: { x: acc.sx / acc.n, y: acc.sy / acc.n },
      scale: 0.5,
    })
  }
  return presets
}

/**
 * Helper to define a complete `AirportModule` with minimal boilerplate.
 * Any omitted airside, visual, traffic, or runway-role section is filled with
 * safe, deterministic defaults derived from the airport's `data`.
 */
export function defineAirport(input: AirportModuleInput): AirportModule {
  const id = input.meta.id.toUpperCase()
  const firstRunway = input.data.strips[0]?.[0]
  const carriers = input.traffic?.carriers ?? DEFAULT_CARRIERS
  const defaultCarrier =
    input.traffic?.defaultNarrowbodyCarrier ??
    carriers.find(c => c.shortHaul.length > 0)?.icao ??
    'ALB'

  const runwayLabels = input.data.strips
    .map(pair => pair.map(r => r.id).join(' / '))
    .join(', ')

  const meta = {
    id,
    name: input.meta.name,
    shortName: input.meta.shortName ?? input.meta.name,
    country: input.meta.country ?? 'International',
    phraseology: input.meta.phraseology ?? 'ICAO',
    towerCallsign: input.meta.towerCallsign ?? `${input.meta.shortName ?? input.meta.name} Tower`,
    workspaceSubtitle: input.meta.workspaceSubtitle ?? `${id} TOWER — ATC OPERATIONS`,
    elevationFt: input.meta.elevationFt ?? input.data.elevationFt,
    description:
      input.meta.description ??
      `Modular tower operations at ${input.meta.name} (${id}) with live surface routing, gate management, and ground physics.`,
    highlights: input.meta.highlights ?? [runwayLabels || id, `${input.data.graph.nodes.filter(n => n.kind === 'STAND').length} Stands`, 'Autosave 5m'],
    defaultSeed: input.meta.defaultSeed ?? `${id.slice(0, 4)}0001`,
    primaryFlowHeadingDeg: input.meta.primaryFlowHeadingDeg ?? (firstRunway?.trueDeg ?? 270),
    localUtcOffsetH: input.meta.localUtcOffsetH,
    towerFreq: input.meta.towerFreq,
    voiceLocale: input.meta.voiceLocale,
  }

  const airsideCore = {
    hangars: input.airside?.hangars ?? [],
    facilities: input.airside?.facilities ?? [],
    supportBuildings: input.airside?.supportBuildings ?? [],
    serviceRoads: input.airside?.serviceRoads ?? [],
    exclusionZones: input.airside?.exclusionZones ?? buildDefaultExclusionZones(input.data),
  }
  const baySlot = input.airside?.getHangarBaySlot ?? defaultHangarBaySlot
  const router = createServiceRoadRouter(airsideCore)
  const safeY = createNearestSafeY(airsideCore)

  return {
    meta,
    data: input.data,
    resolveRunwayRoles:
      input.resolveRunwayRoles ??
      ((reversed, maintenance) => defaultResolveRunwayRoles(input.data.strips.length, reversed, maintenance)),
    airside: {
      ...airsideCore,
      gseFleetPerHangar: input.airside?.gseFleetPerHangar,
      getHangarApron: input.airside?.getHangarApron ?? ((h: GseHangar | string) => defaultHangarApron(airsideCore, h)),
      getHangarBaySlot: baySlot,
      distanceToServiceRoad:
        input.airside?.distanceToServiceRoad ?? ((p) => defaultDistanceToServiceRoad(p, airsideCore)),
      isPointInHangarApron:
        input.airside?.isPointInHangarApron ??
        ((p, margin = 2) => defaultIsPointInHangarApron(airsideCore, p, margin)),
      routeGseToStand:
        input.airside?.routeGseToStand ??
        ((start, _standId, target) => (airsideCore.serviceRoads.length ? router(start, target) : defaultRouteGse(start, target))),
      routeGseToHangar:
        input.airside?.routeGseToHangar ??
        ((start, _standId, hangar: GseHangar, slot?: { x: number; y: number }, kind: 'BAGGAGE' | 'FUEL' | 'TUG' = 'BAGGAGE', slotIdx = 1) => {
          const bay = slot ?? baySlot(hangar, kind, slotIdx)
          const target = { x: bay.x, y: bay.y }
          return airsideCore.serviceRoads.length ? router(start, target) : defaultRouteGse(start, target)
        }),
      nearestSafeY: input.airside?.nearestSafeY ?? safeY,
    },
    ...(input.landside ? { landside: input.landside } : {}),
    visuals: {
      pierStyles: input.visuals?.pierStyles ?? {},
      surroundings: input.visuals?.surroundings,
      cameraPresets: input.visuals?.cameraPresets ?? buildDefaultCameraPresets(input.data),
    },
    traffic: {
      carriers,
      pickFlight: input.traffic?.pickFlight ?? createCarrierFlightPicker(carriers),
      standAffinityRank: input.traffic?.standAffinityRank ?? createStandAffinityRanker(carriers),
      defaultNarrowbodyCarrier: defaultCarrier,
    },
    routeCatalogue: input.routeCatalogue ?? { ...EMPTY_ROUTE_CATALOGUE },
  }
}
