import type { PierStyle } from '../../types'

export interface AlderSurfaceMaterial {
  id: 'RUNWAY_ASPHALT' | 'TAXI_TOP_COURSE' | 'APRON_CONCRETE' | 'SERVICE_ROAD'
  label: string
  dayHex: string
  nightHex: string
  wetRoughnessDelta: number
}

/** Four authored material families tuned to crisp slate-charcoal orthographic contrast. */
export const ADLER_SURFACE_MATERIALS: readonly AlderSurfaceMaterial[] = [
  { id: 'RUNWAY_ASPHALT', label: 'Aged runway asphalt', dayHex: '#2c333b', nightHex: '#181e24', wetRoughnessDelta: -0.22 },
  { id: 'TAXI_TOP_COURSE', label: 'Taxi top course', dayHex: '#333c46', nightHex: '#1c242c', wetRoughnessDelta: -0.18 },
  { id: 'APRON_CONCRETE', label: 'Jointed apron concrete', dayHex: '#3b444d', nightHex: '#222a32', wetRoughnessDelta: -0.12 },
  { id: 'SERVICE_ROAD', label: 'Service road asphalt', dayHex: '#2a333d', nightHex: '#17202a', wetRoughnessDelta: -0.2 },
] as const

export const ADLER_ROOF_ACCENTS = {
  parapetDay: '#c9cfd6',
  parapetNight: '#36414c',
  membraneLightDay: '#d4d9de',
  membraneLightNight: '#2c3640',
  terracottaDay: '#9e6b4f',
  terracottaNight: '#432d23',
  timberDay: '#8e7356',
  timberNight: '#3a2f24',
  solarFrameDay: '#26384d',
  solarCellDay: '#1b3554',
  solarNight: '#122030',
  hvacDay: '#9ea8b2',
  hvacNight: '#37424d',
  walkwayDay: '#b4bcc4',
  walkwayNight: '#2c3640',
  turfBaseDay: '#627942',
  turfMutedDay: '#566d3b',
  turfWarmDay: '#76894b',
  turfShadowDay: '#495d32',
} as const

export const ADLER_PIER_STYLES: Record<string, PierStyle> = {
  'Pier A · Northlight': {
    label: 'PIER A · NORTHLIGHT',
    subtitle: 'REGIONAL RIBBED CONCOURSE',
    accent: '#59a6d8',
    roofDay: '#7f93a3',
    roofNight: '#2c3944',
    hullDay: '#465766',
    hullNight: '#1c2630',
    glassDay: '#9ec6db',
    glassNight: '#e2be7d',
    bayPitch: 36,
  },
  'Pier B · Lantern': {
    label: 'PIER B · LANTERN',
    subtitle: 'TRANSFER SATELLITE · SHUTTLE CORE',
    accent: '#55b8a4',
    roofDay: '#758b94',
    roofNight: '#26373c',
    hullDay: '#3e525a',
    hullNight: '#19262a',
    glassDay: '#92c4be',
    glassNight: '#e6c585',
    bayPitch: 40,
  },
  'Pier C · Breakwater': {
    label: 'PIER C · BREAKWATER',
    subtitle: 'LONG-HAUL STEPPED ZINC',
    accent: '#c49d68',
    roofDay: '#6d7782',
    roofNight: '#242b33',
    hullDay: '#3a424c',
    hullNight: '#171c22',
    glassDay: '#9db4c7',
    glassNight: '#e7c384',
    bayPitch: 46,
  },
  'East Cargo': {
    label: 'EAST CARGO',
    subtitle: 'SAWTOOTH FREIGHT SHEDS',
    accent: '#d9913b',
    roofDay: '#5e666e',
    roofNight: '#222830',
    hullDay: '#394048',
    hullNight: '#171c22',
    glassDay: '#8ea0ad',
    glassNight: '#f0b86b',
    bayPitch: 42,
  },
}
