import { DEG, perf, weatherDefaults } from '../flight/physics'
import { averageWind, type WindObservation } from '../flight/weather-instrument'
import { frontTargetDir, WEATHER_DRIFT_BOUNDS } from '../engines/weather-engine'
import type { TimetableMovement } from '../ops/timetable'
import type { Options, Point, Runway, SimState, Stats, Surface, Wake, Weather } from '../types'
import { isHeliType } from './shared/aircraft-rules'
import type { AirportModule, CarrierSpec, RunwayEndSpec } from './types'

export interface RunwayStripProfile {
  key: string
  endA: string
  endB: string
  lengthM: number
  widthM: number
  toraM: number
  ldaM: number
  ilsCategory: string
  glideDeg: number | null
  closed: boolean
  activeEnd?: string
  activeRole?: Runway['active']
  headwindKt?: number
  crosswindKt?: number
}

export interface ParkingBreakdown {
  activeTotal: number
  contactGates: number
  cargoStands: number
  remoteStands?: number
  charterHeliBays: number
  marsStands?: number
  byTerminal: { label: string; count: number }[]
}

export interface CarrierShareRow {
  icao: string
  name: string
  share: number
  count?: number
  terminal: string
}

export interface AircraftTypeShareRow {
  type: string
  wake: Wake
  isHeli: boolean
  share: number
  count?: number
}

export interface TrafficProfile {
  source: 'timetable' | 'weights'
  basisLabel: string
  totalMovements: number
  widebodyShare: number
  carriers: CarrierShareRow[]
  types: AircraftTypeShareRow[]
}

export interface WeatherPresetRow {
  id: 'calm' | 'crosswind' | 'front-start' | 'front-shift' | 'fog'
  label: string
  windDir: number
  windSpeedKt: number
  gustKt: number
  visibilityM: number
  ceilingFt: number
  temperatureC: number
  pressureHpa: number
  surface: Surface
  lvp: boolean
}

export interface WindBandRow {
  label: string
  count: number
  share: number
}

export interface LiveWeatherSnapshot {
  windDir: number
  windSpeedKt: number
  gustKt: number
  visibilityM: number
  ceilingFt: number
  temperatureC: number
  pressureHpa: number
  surface: Surface
  lvp: boolean
  metar: string
  avgSpeedKt: number | null
  avgDirectionDeg: number | null
  sampleWindowSec: number
}

export interface WeatherProfile {
  presets: WeatherPresetRow[]
  windBands: WindBandRow[]
  driftBounds: {
    windMinKt: number
    windMaxKt: number
    qnhMinHpa: number
    qnhMaxHpa: number
    ceilingMinFt: number
    ceilingMaxFt: number
    visMinM: number
    visMaxM: number
  }
  live: LiveWeatherSnapshot | null
  note: string
}

export interface SchematicStrip {
  key: string
  endA: string
  endB: string
  x1: number
  y1: number
  x2: number
  y2: number
  widthM: number
  closed: boolean
}

export interface SchematicEdge {
  id: string
  kind: string
  points: Point[]
}

export interface SchematicFootprint {
  id: string
  kind: 'TERMINAL' | 'PIER' | 'CARGO' | 'FACILITY'
  x: number
  y: number
  width: number
  height: number
}

export interface SchematicGeometry {
  bounds: { minX: number; maxX: number; minY: number; maxY: number }
  strips: SchematicStrip[]
  edges: SchematicEdge[]
  footprints: SchematicFootprint[]
  tower: Point | null
  scaleBarM: number
}

export interface AirportSummaryCounts {
  runwayStrips: number
  runwayEnds: number
  activeStands: number
  totalStandSlots: number
  marsParents: number
}

/** Single canonical source of runway & stand counts shared by Airport Profile and Airport packs. */
export function getAirportSummaryCounts(mod: AirportModule): AirportSummaryCounts {
  const standNodes = mod.data.graph.nodes.filter(
    n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY',
  )
  let activeStands = 0
  let marsParents = 0
  for (const n of standNodes) {
    if (n.marsGroup && n.maxCode === 'C') continue
    if (n.marsGroup && n.maxCode === 'E') marsParents += 1
    activeStands += 1
  }
  return {
    runwayStrips: mod.data.strips.length,
    runwayEnds: mod.data.strips.reduce((sum, pair) => sum + pair.length, 0),
    activeStands,
    totalStandSlots: standNodes.length,
    marsParents,
  }
}

export interface AirportProfile {
  id: string
  name: string
  shortName: string
  elevationFt: number
  variationDeg: number
  arp: { lat: number; lon: number }
  counts: {
    runwayStrips: number
    runwayEnds: number
    taxiways: number
    exits: number
    activeStands: number
    totalStandSlots: number
    marsParents: number
  }
  parking: ParkingBreakdown
  runways: RunwayStripProfile[]
  traffic: TrafficProfile
  weather: WeatherProfile
  schematic: SchematicGeometry
}

export type AirportProfileSimInput = Pick<
  SimState,
  'airport' | 'runways' | 'weather' | 'windObservations' | 'timetable' | 'options' | 'stats' | 'seed' | 'zulu' | 'time'
> & {
  stats?: Stats
  windObservations?: WindObservation[]
  timetable?: TimetableMovement[]
  options?: Options
}

function cleanLabel(raw: string): string {
  return raw.replace(/\s*[·|/]\s*/g, ' ').replace(/\s+/g, ' ').trim()
}

function sampleQuadEdge(a: Point, b: Point, control?: Point): Point[] {
  if (!control) return [{ x: a.x, y: a.y }, { x: b.x, y: b.y }]
  const pts: Point[] = []
  const steps = 4
  for (let i = 0; i <= steps; i++) {
    const t = i / steps
    const inv = 1 - t
    pts.push({
      x: inv * inv * a.x + 2 * inv * t * control.x + t * t * b.x,
      y: inv * inv * a.y + 2 * inv * t * control.y + t * t * b.y,
    })
  }
  return pts
}

function stripKey(a: string, b: string): string {
  return a < b ? `${a}-${b}` : `${b}-${a}`
}

function buildRunways(mod: AirportModule, state?: AirportProfileSimInput): RunwayStripProfile[] {
  const liveById = new Map<string, Runway>()
  for (const r of state?.runways ?? []) {
    liveById.set(r.id, r)
    liveById.set(r.reciprocal, r)
  }

  return mod.data.strips.map(pair => {
    const a: RunwayEndSpec | undefined = pair[0]
    const b: RunwayEndSpec | undefined = pair[1]
    const endA = a?.id ?? ''
    const endB = b?.id ?? a?.reciprocal ?? ''
    const live = liveById.get(endA) ?? liveById.get(endB)
    const activeRole = live?.active
    const closed = activeRole === 'CLOSED'
    const ilsCat = String(a?.ils?.category ?? a?.ils?.cat ?? '').trim()
    return {
      key: stripKey(endA, endB),
      endA,
      endB,
      lengthM: Math.round(a?.length ?? 0),
      widthM: Math.round(a?.width ?? 0),
      toraM: Math.round(a?.tora ?? a?.length ?? 0),
      ldaM: Math.round(a?.lda ?? a?.length ?? 0),
      ilsCategory: ilsCat ? `CAT ${ilsCat}` : '—',
      glideDeg: typeof a?.ils?.glide === 'number' ? a.ils.glide : null,
      closed,
      ...(live
        ? {
            activeEnd: live.id,
            activeRole,
            headwindKt: Math.round(live.headwind),
            crosswindKt: Math.round(Math.abs(live.crosswind)),
          }
        : {}),
    }
  })
}

function buildParking(mod: AirportModule): ParkingBreakdown {
  const standNodes = mod.data.graph.nodes.filter(
    n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY',
  )
  let contactGates = 0
  let cargoStands = 0
  let remoteStands = 0
  let charterHeliBays = 0
  let marsStands = 0
  const byTerm = new Map<string, number>()

  for (const n of standNodes) {
    // Exclude MARS Code C child bays from primary gate counts while counting MARS parents once.
    if (n.marsGroup && n.maxCode === 'C') continue
    if (n.marsGroup && n.maxCode === 'E') marsStands += 1
    if (n.terminalKind === 'CARGO') {
      cargoStands += 1
    } else if (n.terminalKind === 'CHARTER' || n.helipad) {
      charterHeliBays += 1
    } else if (n.remoteOps) {
      remoteStands += 1
    } else {
      contactGates += 1
    }
    const label = cleanLabel(n.terminal ? String(n.terminal) : n.terminalKind === 'CARGO' ? 'Cargo' : 'Remote')
    byTerm.set(label, (byTerm.get(label) ?? 0) + 1)
  }

  const byTerminal = Array.from(byTerm.entries())
    .map(([label, count]) => ({ label, count }))
    .sort((x, y) => y.count - x.count || x.label.localeCompare(y.label))

  return {
    activeTotal: contactGates + cargoStands + remoteStands + charterHeliBays,
    contactGates,
    cargoStands,
    ...(remoteStands > 0 ? { remoteStands } : {}),
    charterHeliBays,
    ...(marsStands > 0 ? { marsStands } : {}),
    byTerminal,
  }
}

function sortCarrierRows(rows: CarrierShareRow[]): CarrierShareRow[] {
  return rows.sort((a, b) => b.share - a.share || a.icao.localeCompare(b.icao))
}

function sortTypeRows(rows: AircraftTypeShareRow[]): AircraftTypeShareRow[] {
  return rows.sort((a, b) => b.share - a.share || a.type.localeCompare(b.type))
}

function buildTraffic(mod: AirportModule, state?: AirportProfileSimInput): TrafficProfile {
  const carriers = mod.traffic.carriers
  const byIcao = new Map<string, CarrierSpec>(carriers.map(c => [c.icao.toUpperCase(), c]))
  const tt = state?.timetable ?? []

  if (tt.length > 0) {
    const cCount = new Map<string, number>()
    const tCount = new Map<string, number>()
    let heavyCount = 0
    for (const m of tt) {
      const c = m.carrier.toUpperCase()
      const t = m.type.toUpperCase()
      const wake: Wake = perf[t]?.wake ?? 'M'
      if (wake === 'H' || wake === 'J') heavyCount += 1
      cCount.set(c, (cCount.get(c) ?? 0) + 1)
      tCount.set(t, (tCount.get(t) ?? 0) + 1)
    }
    const total = tt.length
    const carrierRows: CarrierShareRow[] = Array.from(cCount.entries()).map(([icao, count]) => {
      const spec = byIcao.get(icao)
      return {
        icao,
        name: spec?.name ?? icao,
        share: count / total,
        count,
        terminal: spec?.terminal ?? '—',
      }
    })
    const typeRows: AircraftTypeShareRow[] = Array.from(tCount.entries()).map(([type, count]) => {
      const wake: Wake = perf[type]?.wake ?? 'M'
      return {
        type,
        wake,
        isHeli: isHeliType(type),
        share: count / total,
        count,
      }
    })
    return {
      source: 'timetable',
      basisLabel: 'Based on current shift timetable',
      totalMovements: total,
      widebodyShare: heavyCount / total,
      carriers: sortCarrierRows(carrierRows),
      types: sortTypeRows(typeRows),
    }
  }

  // Exact closed-form two-stage analytical probability matching createCarrierFlightPicker (defaults.ts:80-108)
  const maintenance = !!state?.options?.maintenance
  const zulu = state?.zulu ?? 6 * 3600
  const hour = Math.floor((((zulu % 86400) + 86400) % 86400) / 3600)
  const widebodyShare = maintenance ? 0 : hour >= 5 && hour < 9 ? 0.5 : hour >= 9 && hour < 14 ? 0.35 : 0.42
  const cProb = new Map<string, number>()
  const tProb = new Map<string, number>()

  const addPool = (wantLong: boolean, stageProb: number) => {
    if (stageProb <= 0) return
    let pool = carriers.filter(c => (wantLong ? c.longHaul.length > 0 : c.shortHaul.length > 0))
    if (pool.length === 0) pool = carriers.filter(c => c.shortHaul.length > 0 || c.longHaul.length > 0)
    if (pool.length === 0) return
    const totalWeight = pool.reduce((sum, c) => sum + Math.max(1, c.weight), 0)
    for (const c of pool) {
      const pc = stageProb * (Math.max(1, c.weight) / totalWeight)
      cProb.set(c.icao, (cProb.get(c.icao) ?? 0) + pc)
      const list = wantLong && c.longHaul.length > 0
        ? c.longHaul
        : c.shortHaul.length > 0
          ? c.shortHaul
          : c.longHaul
      if (list.length === 0) continue
      const pt = pc / list.length
      for (const rawType of list) {
        const type = rawType.toUpperCase()
        tProb.set(type, (tProb.get(type) ?? 0) + pt)
      }
    }
  }

  addPool(true, widebodyShare)
  addPool(false, 1 - widebodyShare)

  const carrierRows: CarrierShareRow[] = Array.from(cProb.entries()).map(([icao, share]) => {
    const spec = byIcao.get(icao)
    return {
      icao,
      name: spec?.name ?? icao,
      share,
      terminal: spec?.terminal ?? '—',
    }
  })

  const typeRows: AircraftTypeShareRow[] = Array.from(tProb.entries()).map(([type, share]) => ({
    type,
    wake: perf[type]?.wake ?? 'M',
    isHeli: isHeliType(type),
    share,
  }))

  return {
    source: 'weights',
    basisLabel: maintenance
      ? 'Based on single-runway schedule weights'
      : `Based on ${String(hour).padStart(2, '0')}:00Z schedule weights`,
    totalMovements: 0,
    widebodyShare,
    carriers: sortCarrierRows(carrierRows),
    types: sortTypeRows(typeRows),
  }
}

function presetRow(
  id: WeatherPresetRow['id'],
  label: string,
  w: Pick<Weather, 'windDir' | 'windSpeed' | 'gust' | 'visibility' | 'ceiling' | 'temperature' | 'pressure' | 'surface' | 'lvp'>,
): WeatherPresetRow {
  return {
    id,
    label,
    windDir: Math.round(w.windDir),
    windSpeedKt: Math.round(w.windSpeed),
    gustKt: Math.round(w.gust),
    visibilityM: Math.round(w.visibility),
    ceilingFt: Math.round(w.ceiling),
    temperatureC: Math.round(w.temperature),
    pressureHpa: Math.round(w.pressure),
    surface: w.surface,
    lvp: w.lvp,
  }
}

function buildWeather(mod: AirportModule, state?: AirportProfileSimInput): WeatherProfile {
  const baseOpts = (preset: Options['preset']): Options => ({
    airport: mod.meta.id,
    mode: 'shift',
    difficulty: 'practice',
    duration: 15,
    seed: mod.meta.defaultSeed,
    preset,
    traffic: 1,
  })
  const calm = weatherDefaults(baseOpts('calm'))
  const cross = weatherDefaults(baseOpts('crosswind'))
  const fog = weatherDefaults(baseOpts('fog'))
  const reverse = Math.cos((calm.windDir - mod.meta.primaryFlowHeadingDeg) * DEG) < 0
  const frontDir = frontTargetDir(mod.meta.phraseology === 'UK_CAP413', reverse)

  const presets: WeatherPresetRow[] = [
    presetRow('calm', 'Clear', calm),
    presetRow('crosswind', 'Windy', cross),
    presetRow('front-start', 'Front start', calm),
    presetRow('front-shift', 'Front shift', {
      ...calm,
      windDir: frontDir,
      windSpeed: 19,
      gust: 0,
      visibility: 4800,
      ceiling: 1700,
      surface: 'WET',
      lvp: false,
    }),
    presetRow('fog', 'Fog', fog),
  ]

  const bandCounts = [0, 0, 0]
  for (const p of presets) {
    if (p.windSpeedKt <= 10) bandCounts[0] += 1
    else if (p.windSpeedKt <= 20) bandCounts[1] += 1
    else bandCounts[2] += 1
  }
  const totalP = Math.max(1, presets.length)
  const windBands: WindBandRow[] = [
    { label: '0–10 kt', count: bandCounts[0], share: bandCounts[0] / totalP },
    { label: '11–20 kt', count: bandCounts[1], share: bandCounts[1] / totalP },
    { label: '21+ kt', count: bandCounts[2], share: bandCounts[2] / totalP },
  ]

  let live: LiveWeatherSnapshot | null = null
  if (state) {
    const avg = state.windObservations?.length ? averageWind(state.windObservations, state.time) : null
    const w = state.weather
    live = {
      windDir: Math.round(w.windDir),
      windSpeedKt: Math.round(w.windSpeed),
      gustKt: Math.round(w.gust),
      visibilityM: Math.round(w.visibility),
      ceilingFt: Math.round(w.ceiling),
      temperatureC: Math.round(w.temperature),
      pressureHpa: Math.round(w.pressure),
      surface: w.surface,
      lvp: w.lvp,
      metar: w.metar,
      avgSpeedKt: avg ? Math.round(avg.speed) : null,
      avgDirectionDeg: avg && avg.direction !== null ? Math.round(avg.direction) : null,
      sampleWindowSec: avg?.seconds ?? 0,
    }
  }

  return {
    presets,
    windBands,
    driftBounds: { ...WEATHER_DRIFT_BOUNDS },
    live,
    note: 'Seasonal climate and rainfall are not modeled. Drift bounds apply to endless and 30 min+ shifts.',
  }
}

function buildSchematic(mod: AirportModule, runways: RunwayStripProfile[]): SchematicGeometry {
  const closedByKey = new Map(runways.map(r => [r.key, r.closed]))
  const nodesById = new Map(mod.data.graph.nodes.map(n => [n.id, n]))

  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  const include = (x: number, y: number) => {
    if (!Number.isFinite(x) || !Number.isFinite(y)) return
    if (x < minX) minX = x
    if (x > maxX) maxX = x
    if (y < minY) minY = y
    if (y > maxY) maxY = y
  }

  const strips: SchematicStrip[] = mod.data.strips.map(pair => {
    const a = pair[0]
    const b = pair[1]
    const endA = a?.id ?? ''
    const endB = b?.id ?? a?.reciprocal ?? ''
    const x1 = a?.start.x ?? 0
    const y1 = a?.start.y ?? 0
    const x2 = a?.end.x ?? x1
    const y2 = a?.end.y ?? y1
    include(x1, y1)
    include(x2, y2)
    const key = stripKey(endA, endB)
    return {
      key,
      endA,
      endB,
      x1,
      y1,
      x2,
      y2,
      widthM: a?.width ?? 45,
      closed: !!closedByKey.get(key),
    }
  })

  const edges: SchematicEdge[] = []
  for (const e of mod.data.graph.edges) {
    if (e.kind !== 'TAXIWAY' && e.kind !== 'TAXILANE' && e.kind !== 'RWY_EXIT') continue
    const src = nodesById.get(e.source)
    const dst = nodesById.get(e.target)
    if (!src || !dst) continue
    const points = sampleQuadEdge(src, dst, e.control)
    for (const pt of points) include(pt.x, pt.y)
    edges.push({ id: e.id, kind: e.kind, points })
  }

  const footprints: SchematicFootprint[] = []
  for (const b of mod.landside?.map.buildings ?? []) {
    if (b.kind !== 'TERMINAL_HEADHOUSE') continue
    footprints.push({ id: b.id, kind: 'TERMINAL', x: b.x, y: b.y, width: b.width, height: b.depth })
    include(b.x - b.width / 2, b.y - b.depth / 2)
    include(b.x + b.width / 2, b.y + b.depth / 2)
  }
  for (const sb of mod.airside.supportBuildings) {
    if (sb.kind === 'CARGO') {
      footprints.push({ id: sb.id, kind: 'CARGO', x: sb.x, y: sb.y, width: sb.width, height: sb.depth })
      include(sb.x - sb.width / 2, sb.y - sb.depth / 2)
      include(sb.x + sb.width / 2, sb.y + sb.depth / 2)
    }
  }
  // Group active stands by terminal prefix to outline concourse/pier aprons without hardcoding coords
  const pierBounds = new Map<string, { minX: number; maxX: number; minY: number; maxY: number }>()
  for (const n of mod.data.graph.nodes) {
    if (n.kind !== 'STAND' && n.kind !== 'REMOTE_BAY') continue
    const key = cleanLabel(n.terminal ?? (n.terminalKind === 'CARGO' ? 'Cargo' : 'Remote'))
    const cur = pierBounds.get(key) ?? { minX: n.x, maxX: n.x, minY: n.y, maxY: n.y }
    cur.minX = Math.min(cur.minX, n.x)
    cur.maxX = Math.max(cur.maxX, n.x)
    cur.minY = Math.min(cur.minY, n.y)
    cur.maxY = Math.max(cur.maxY, n.y)
    pierBounds.set(key, cur)
    include(n.x, n.y)
  }
  for (const [key, box] of pierBounds.entries()) {
    const pad = 42
    footprints.push({
      id: `pier-${key}`,
      kind: 'PIER',
      x: (box.minX + box.maxX) / 2,
      y: (box.minY + box.maxY) / 2,
      width: Math.max(84, box.maxX - box.minX + pad * 2),
      height: Math.max(84, box.maxY - box.minY + pad * 2),
    })
  }

  let tower: Point | null = null
  for (const f of mod.airside.facilities) {
    if (f.kind === 'TOWER') {
      tower = { x: f.x, y: f.y }
      include(f.x, f.y)
    } else {
      footprints.push({ id: f.id, kind: 'FACILITY', x: f.x, y: f.y, width: f.width, height: f.depth })
      include(f.x - f.width / 2, f.y - f.depth / 2)
      include(f.x + f.width / 2, f.y + f.depth / 2)
    }
  }

  if (!Number.isFinite(minX)) {
    minX = -500
    maxX = 500
    minY = -500
    maxY = 500
  }
  const spanX = Math.max(1, maxX - minX)
  const spanY = Math.max(1, maxY - minY)
  const padX = Math.max(120, spanX * 0.14)
  const padY = Math.max(120, spanY * 0.16)

  return {
    bounds: { minX: minX - padX, maxX: maxX + padX, minY: minY - padY, maxY: maxY + padY },
    strips,
    edges,
    footprints,
    tower,
    scaleBarM: 1000,
  }
}

export function buildAirportProfile(
  mod: AirportModule,
  state?: AirportProfileSimInput,
): AirportProfile {
  const taxiwayNames = new Set<string>()
  const exitNames = new Set<string>()
  for (const e of mod.data.graph.edges) {
    if (!e.name) continue
    if (e.kind === 'TAXIWAY') taxiwayNames.add(e.name)
    if (e.kind === 'RWY_EXIT') exitNames.add(e.name)
  }

  const runways = buildRunways(mod, state)
  const parking = buildParking(mod)
  const summaryCounts = getAirportSummaryCounts(mod)
  const traffic = buildTraffic(mod, state)
  const weather = buildWeather(mod, state)
  const schematic = buildSchematic(mod, runways)

  return {
    id: mod.meta.id,
    name: mod.meta.name,
    shortName: mod.meta.shortName,
    elevationFt: Math.round(mod.meta.elevationFt),
    variationDeg: mod.data.variation,
    arp: { lat: mod.data.arp.lat, lon: mod.data.arp.lon },
    counts: {
      runwayStrips: summaryCounts.runwayStrips,
      runwayEnds: summaryCounts.runwayEnds,
      taxiways: taxiwayNames.size,
      exits: exitNames.size,
      activeStands: summaryCounts.activeStands,
      totalStandSlots: summaryCounts.totalStandSlots,
      marsParents: summaryCounts.marsParents,
    },
    parking,
    runways,
    traffic,
    weather,
    schematic,
  }
}
