import type { GraphEdge, GraphNode } from '../../types'
import type {
  AirportAirsidePack,
  AirportDataset,
  AirportModule,
  AirportTrafficPack,
  RunwayRole,
} from '../types'
import {
  DEFAULT_CARRIERS,
  createCarrierFlightPicker,
  createStandAffinityRanker,
  defineAirport,
} from '../defaults'
import { createHangarBaySlot } from '../shared/airside-defaults'
import { preferredStandSizeFor } from '../shared/aircraft-rules'
import { computeLayoutHash } from './hash'
import { validateAirportTemplate } from './validate'
import type { AirportTemplatePack, StandAffinityConfig } from './types'

export type DeclarativeStandAffinityRanker = (
  standId: string,
  carrier: string,
  isHeavy: boolean,
  aircraftType?: string,
) => number

/** Builds a stand-affinity ranker from declarative template rules. */
export function createDeclarativeStandAffinityRanker(
  config: StandAffinityConfig,
  carriers: { icao: string; terminal: string }[],
): DeclarativeStandAffinityRanker {
  const terminalByCarrier = new Map(carriers.map(c => [c.icao.toUpperCase(), c.terminal.toUpperCase()]))
  const rules = config.rules.map(rule => ({
    carriers: new Set((rule.carriers ?? []).map(c => c.toUpperCase())),
    preferences: new Set((rule.preferences ?? []).map(p => p.toUpperCase())),
    heavy: rule.heavy === true,
    prefixRanks: rule.prefixRanks.map(pr => ({ prefix: pr.prefix.toUpperCase(), rank: pr.rank })),
    fallback: rule.fallback,
  }))
  const defaultPrefixRanks = config.defaultPrefixRanks.map(pr => ({ prefix: pr.prefix.toUpperCase(), rank: pr.rank }))

  return function standAffinityRank(standId: string, carrier: string, isHeavy: boolean, aircraftType = ''): number {
    const id = standId.toUpperCase()
    const code = carrier.toUpperCase()
    const pref = preferredStandSizeFor(aircraftType, isHeavy)
    for (const rule of rules) {
      const matches =
        rule.carriers.has(code) ||
        rule.preferences.has(pref) ||
        (rule.heavy && isHeavy)
      if (!matches) continue
      for (const pr of rule.prefixRanks) {
        if (id.startsWith(pr.prefix)) return pr.rank
      }
      return rule.fallback
    }
    const terminal = terminalByCarrier.get(code)
    if (terminal && id.startsWith(terminal)) return config.carrierTerminalRank ?? 0
    for (const pr of defaultPrefixRanks) {
      if (id.startsWith(pr.prefix)) return pr.rank
    }
    return config.defaultFallback
  }
}

function buildRunwayRoleResolver(roles: { normal: RunwayRole[]; reversed: RunwayRole[]; maintenance: RunwayRole[] }) {
  return function resolveRunwayRoles(reversed: boolean, maintenance: boolean): RunwayRole[] {
    const list = maintenance ? roles.maintenance : reversed ? roles.reversed : roles.normal
    return list.slice()
  }
}

/**
 * Builds a fresh, fully self-contained `AirportModule` from a parsed template pack.
 * All shards are deep-cloned so callers cannot mutate shared pack data across builds.
 * This checks template schema and edge geometry; runtime callers should validate the
 * built module through `validateAirportTemplateSource()` / `installAirportTemplate()`
 * in the controller for operational geometry, connectivity and cold-start checks.
 */
export function buildAirportFromTemplate(pack: AirportTemplatePack): AirportModule {
  const errors = validateAirportTemplate(pack)
  if (errors.length) throw new Error(errors.join('\n'))

  const manifest = structuredClone(pack.manifest)
  const meta = manifest.meta
  const id = meta.id.toUpperCase()
  const schemaVersion = manifest.dataset.schemaVersion ?? 'template-v1'
  const strips = structuredClone(pack.runways.strips)
  const graph = {
    nodes: structuredClone(pack.graph.nodes) as GraphNode[],
    edges: structuredClone(pack.graph.edges) as GraphEdge[],
  }
  const layoutHash = computeLayoutHash(schemaVersion, graph.nodes, graph.edges)

  const procedures = pack.procedures ? structuredClone(pack.procedures) : undefined
  const data: AirportDataset = {
    id,
    name: meta.name,
    elevationFt: meta.elevationFt,
    variation: manifest.dataset.variation,
    arp: { ...manifest.dataset.arp },
    schemaVersion,
    layoutHash,
    strips,
    graph,
    ...(procedures?.sids ? { sids: procedures.sids } : {}),
    ...(procedures?.arrivalFixes ? { star: { arrivalFixes: procedures.arrivalFixes } } : {}),
  }

  const airsideIn = pack.airside ? structuredClone(pack.airside) : undefined
  const airside: Partial<AirportAirsidePack> = {}
  if (airsideIn) {
    if (airsideIn.hangars) airside.hangars = airsideIn.hangars
    if (airsideIn.facilities) airside.facilities = airsideIn.facilities
    if (airsideIn.supportBuildings) airside.supportBuildings = airsideIn.supportBuildings
    if (airsideIn.serviceRoads) airside.serviceRoads = airsideIn.serviceRoads
    if (airsideIn.exclusionZones) airside.exclusionZones = airsideIn.exclusionZones
    if (airsideIn.gseFleetPerHangar) airside.gseFleetPerHangar = airsideIn.gseFleetPerHangar
    if (airsideIn.baySlot) airside.getHangarBaySlot = createHangarBaySlot(airsideIn.baySlot)
  }

  const trafficIn = pack.traffic ? structuredClone(pack.traffic) : undefined
  let traffic: Partial<AirportTrafficPack> | undefined
  if (trafficIn) {
    const carriers = trafficIn.carriers ?? structuredClone(DEFAULT_CARRIERS)
    traffic = {
      carriers,
      pickFlight: createCarrierFlightPicker(carriers),
      standAffinityRank: trafficIn.standAffinity
        ? createDeclarativeStandAffinityRanker(trafficIn.standAffinity, carriers)
        : createStandAffinityRanker(carriers),
      ...(trafficIn.defaultNarrowbodyCarrier ? { defaultNarrowbodyCarrier: trafficIn.defaultNarrowbodyCarrier } : {}),
    }
  }

  const landside = pack.landside ? { map: structuredClone(pack.landside.map) } : undefined
  const visualsIn = pack.visuals ? structuredClone(pack.visuals) : undefined
  const visuals = visualsIn
    ? {
        pierStyles: visualsIn.pierStyles ?? {},
        ...(visualsIn.surroundings ? { surroundings: visualsIn.surroundings } : {}),
      }
    : undefined

  const routes = pack.routes ? structuredClone(pack.routes.routeCatalogue) : undefined

  return defineAirport({
    meta,
    data,
    ...(procedures?.runwayRoles ? { resolveRunwayRoles: buildRunwayRoleResolver(procedures.runwayRoles) } : {}),
    ...(airsideIn ? { airside } : {}),
    ...(landside ? { landside } : {}),
    ...(visuals ? { visuals } : {}),
    ...(traffic ? { traffic } : {}),
    ...(routes ? { routeCatalogue: routes } : {}),
  })
}
