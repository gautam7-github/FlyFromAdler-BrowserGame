/**
 * Fictional aircraft display names and 4-character codes (Option A: display-layer spoof).
 *
 * Internal simulation keys in `aircraft.json`, airport packs, saves, and SVG filenames remain
 * unchanged while all player-facing UI, docs, and asset labels use these distinct fictional names.
 * Pure, DOM-free, deterministic module with zero dependencies.
 */

export interface AircraftDisplayInfo {
  readonly internalKey: string
  readonly code: string
  readonly maker: string
  readonly model: string
  readonly fullName: string
  readonly category:
    | 'Narrowbody'
    | 'Widebody'
    | 'Super'
    | 'Regional'
    | 'Turboprop'
    | 'Bizjet'
    | 'GA'
    | 'Helicopter'
}

function makeInfo(
  internalKey: string,
  code: string,
  maker: string,
  model: string,
  category: AircraftDisplayInfo['category'],
): AircraftDisplayInfo {
  return {
    internalKey,
    code,
    maker,
    model,
    fullName: `${maker} ${model}`,
    category,
  }
}

export const AIRCRAFT_NAMES: Readonly<Record<string, AircraftDisplayInfo>> = {
  // Aervus narrowbody / widebody / super
  A319: makeInfo('A319', 'AV19', 'Aervus', 'V-19', 'Narrowbody'),
  A320: makeInfo('A320', 'AV20', 'Aervus', 'V-20', 'Narrowbody'),
  A20N: makeInfo('A20N', 'AV2N', 'Aervus', 'V-20N', 'Narrowbody'),
  A321: makeInfo('A321', 'AV21', 'Aervus', 'V-21', 'Narrowbody'),
  A21N: makeInfo('A21N', 'AV1N', 'Aervus', 'V-21N', 'Narrowbody'),
  A333: makeInfo('A333', 'AV33', 'Aervus', 'V-33', 'Widebody'),
  A339: makeInfo('A339', 'AV39', 'Aervus', 'V-39', 'Widebody'),
  A346: makeInfo('A346', 'AV46', 'Aervus', 'V-46', 'Widebody'),
  A359: makeInfo('A359', 'AV59', 'Aervus', 'V-59', 'Widebody'),
  A35K: makeInfo('A35K', 'AV5K', 'Aervus', 'V-59K', 'Widebody'),
  A388: makeInfo('A388', 'AV88', 'Aervus', 'V-88 Super', 'Super'),

  // Boreng narrowbody / widebody
  B738: makeInfo('B738', 'BR38', 'Boreng', 'R-38', 'Narrowbody'),
  B38M: makeInfo('B38M', 'BR8M', 'Boreng', 'R-38M', 'Narrowbody'),
  B739: makeInfo('B739', 'BR39', 'Boreng', 'R-39', 'Narrowbody'),
  B744: makeInfo('B744', 'BR44', 'Boreng', 'R-44', 'Widebody'),
  B748: makeInfo('B748', 'BR48', 'Boreng', 'R-48', 'Widebody'),
  B752: makeInfo('B752', 'BR52', 'Boreng', 'R-52', 'Narrowbody'),
  B763: makeInfo('B763', 'BR63', 'Boreng', 'R-63', 'Widebody'),
  B772: makeInfo('B772', 'BR72', 'Boreng', 'R-72', 'Widebody'),
  B77W: makeInfo('B77W', 'BR7W', 'Boreng', 'R-72W', 'Widebody'),
  B788: makeInfo('B788', 'BR88', 'Boreng', 'R-88', 'Widebody'),
  B789: makeInfo('B789', 'BR89', 'Boreng', 'R-89', 'Widebody'),
  B78X: makeInfo('B78X', 'BR8X', 'Boreng', 'R-89X', 'Widebody'),

  // Regional jets & turboprops
  E190: makeInfo('E190', 'EY90', 'Embrayr', 'Y-90', 'Regional'),
  E75L: makeInfo('E75L', 'EY75', 'Embrayr', 'Y-75', 'Regional'),
  CRJ9: makeInfo('CRJ9', 'BD90', 'Bomberdo', 'CJ-90', 'Regional'),
  DH8D: makeInfo('DH8D', 'HV80', 'De Havlin', 'D-80', 'Turboprop'),
  AT76: makeInfo('AT76', 'TR74', 'Aterra', 'TR-74', 'Turboprop'),

  // Business jets & general aviation
  C56X: makeInfo('C56X', 'CS56', 'Cesno', 'S-56', 'Bizjet'),
  C510: makeInfo('C510', 'CS15', 'Cesno', 'S-15', 'Bizjet'),
  C172: makeInfo('C172', 'CS71', 'Cesno', 'S-71', 'GA'),

  // Helicopters
  H135: makeInfo('H135', 'AV3H', 'Aervus', 'Heli-35', 'Helicopter'),
  AW139: makeInfo('AW139', 'AG39', 'Aguston', 'A-39', 'Helicopter'),
  S92: makeInfo('S92', 'SK94', 'Sykor', 'S-94', 'Helicopter'),
}

/** Look up fictional display metadata for an internal aircraft type key. */
export function getAircraftDisplay(type: string): AircraftDisplayInfo | null {
  if (!type) return null
  return AIRCRAFT_NAMES[type.toUpperCase()] ?? null
}

/** Return the 4-character fictional display code (falls back safely for custom pack types). */
export function formatAircraftCode(type: string): string {
  const info = getAircraftDisplay(type)
  return info ? info.code : type.toUpperCase()
}

/** Return the full fictional manufacturer and model name (falls back safely for custom pack types). */
export function formatAircraftFullName(type: string): string {
  const info = getAircraftDisplay(type)
  return info ? info.fullName : type.toUpperCase()
}

/** Match a user search query against fictional display code, manufacturer, model, or full name. */
export function matchesAircraftQuery(type: string, query: string): boolean {
  const q = query.trim().toUpperCase()
  if (!q) return true
  const info = getAircraftDisplay(type)
  if (!info) return type.toUpperCase().includes(q)
  return (
    info.code.toUpperCase().includes(q) ||
    info.maker.toUpperCase().includes(q) ||
    info.model.toUpperCase().includes(q) ||
    info.fullName.toUpperCase().includes(q)
  )
}
