/**
 * Lightweight standalone catalog of all 30 top-down aircraft SVGs and all 65 fictional
 * airline livery sets (badge logo, tailfin, side livery). Routed into the shared `fleet-svgs`
 * chunk so `features.html` reuses the exact game assets without duplicating files or pulling
 * heavy engine/canvas chunks.
 */

const acRaw = import.meta.glob('./svgs/aircraft/*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const liveryRaw = import.meta.glob('./svgs/airlines/livery-*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const badgeRaw = import.meta.glob('./svgs/airlines/badge-*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const tailRaw = import.meta.glob('./svgs/airlines/tail-*.svg', {
  query: '?raw',
  import: 'default',
  eager: true,
}) as Record<string, string>

const AIRCRAFT_DIMS: Record<string, readonly [number, number]> = {
  A319: [34.1, 33.8], A320: [35.8, 37.6], A20N: [35.8, 37.6], A321: [35.8, 44.5], A21N: [35.8, 44.5],
  A333: [60.3, 63.7], A339: [64, 63.7], A346: [63.5, 75.4], A359: [64.8, 66.8], A35K: [64.8, 73.8],
  A388: [79.8, 72.7], B738: [35.8, 39.5], B38M: [35.9, 39.5], B739: [35.8, 42.1], B744: [64.4, 70.7],
  B748: [68.4, 76.3], B752: [38.1, 47.3], B763: [47.6, 54.9], B772: [60.9, 63.7], B77W: [64.8, 73.9],
  B788: [60.1, 56.7], B789: [60.1, 62.8], B78X: [60.1, 68.3], E190: [28.7, 36.2], E75L: [28.7, 31.7],
  CRJ9: [24.9, 36.4], DH8D: [28.4, 32.8], AT76: [27.1, 27.2], C56X: [17.2, 16], C510: [13.2, 12.4],
}

const AIRLINE_NAMES: Record<string, string> = {
  ALB: 'Albion Airways', ALP: 'AlpineAir', ALX: 'Albion Shuttle', AMB: 'AmberCargo', ATN: 'Tagus Air',
  ATS: 'Atlas Airway', AZR: 'AzureHop', AZT: 'Azteca Air', BRX: 'Brabant Air', BSP: 'Bosphorus Air',
  CHX: 'Alder Executive', CLI: 'Clover UK', CLV: 'Clover Air', CRG: 'Cairn Air', CRN: 'Crown Gulf',
  CRS: 'Crestline Air', DKN: 'Deccan Airways', DNB: 'Danube Air', DZN: 'Dune Air', FJD: 'FjordJet',
  FMS: 'Formosa Air', FRT: 'FreightLine', GLC: 'Glacier Air', HGH: 'Highland Africa Air', HLI: 'Estuary Heli',
  HNV: 'HanRiver Air', HRB: 'Harbour Air', HRP: 'HarpJet', KWT: 'Bay Reef Air', LBR: 'Liberty Air',
  LVT: 'Levant Air', MDN: 'MedStar Air', MGT: 'MagentaJet', MPL: 'MapleJet', MRD: 'EastHorizon Air',
  MUS: 'Muscatine Air', NLA: 'NileWing', NLD: 'NorthSea Air', NPN: 'Pacific Crest Air', NRD: 'NordicLink',
  ORH: 'Orient Sky', PCL: 'ParcelJet', PRL: 'Pearl Gulf', RFF: 'Reef Air', RHD: 'RheinAir',
  RPD: 'RapidPost Air', SCR: 'Scarlet Air', SFA: 'Sands Air', SLG: 'SunHop', SLN: 'Sunda Air',
  SLS: 'Solis Air', SLV: 'SilverWing Jets', SML: 'Saimaa Air', SNS: 'Sunrise Air', SRL: 'Pearl South Air',
  STR: 'Straits Air', SVN: 'Savanna Air', SXR: 'Southern Cross Air', SYM: 'Siam Wing', TNG: 'Tangerine Air',
  TRN: 'TransMeridian', TZM: 'Tasman Wing', VLC: 'SunBreak Air', VLR: 'Valoire Air', VST: 'Vistula Air',
}

export function svgDataUri(raw: string): string {
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`
}

export interface AircraftShowcaseItem {
  readonly code: string
  readonly spanM: number
  readonly lengthM: number
  readonly src: string
}

export interface AirlineShowcaseItem {
  readonly icao: string
  readonly name: string
  readonly liverySrc: string
  readonly badgeSrc: string
  readonly tailSrc: string
}

function codeClass(spanM: number): string {
  if (spanM >= 65) return 'Code F'
  if (spanM >= 52) return 'Code E'
  if (spanM >= 36) return 'Code D'
  if (spanM >= 24) return 'Code C'
  return 'Code B'
}

export { codeClass }

export const AIRCRAFT_SHOWCASE: readonly AircraftShowcaseItem[] = Object.entries(acRaw)
  .map(([path, raw]) => {
    const m = /ac-([a-z0-9]+)\.svg$/i.exec(path)
    const code = (m?.[1] ?? '').toUpperCase()
    const [spanM, lengthM] = AIRCRAFT_DIMS[code] ?? [0, 0]
    return { code, spanM, lengthM, src: svgDataUri(raw) }
  })
  .filter(x => x.code)
  .sort((a, b) => b.spanM - a.spanM || a.code.localeCompare(b.code))

const byIcao = (map: Record<string, string>, prefix: string): Map<string, string> => {
  const out = new Map<string, string>()
  const re = new RegExp(`${prefix}-([a-z0-9]+)\\.svg$`, 'i')
  for (const [path, raw] of Object.entries(map)) {
    const m = re.exec(path)
    if (m) out.set(m[1].toUpperCase(), svgDataUri(raw))
  }
  return out
}

const liveryMap = byIcao(liveryRaw, 'livery')
const badgeMap = byIcao(badgeRaw, 'badge')
const tailMap = byIcao(tailRaw, 'tail')

export const AIRLINE_SHOWCASE: readonly AirlineShowcaseItem[] = [...liveryMap.keys()]
  .sort()
  .map(icao => ({
    icao,
    name: AIRLINE_NAMES[icao] ?? icao,
    liverySrc: liveryMap.get(icao) ?? '',
    badgeSrc: badgeMap.get(icao) ?? '',
    tailSrc: tailMap.get(icao) ?? '',
  }))
