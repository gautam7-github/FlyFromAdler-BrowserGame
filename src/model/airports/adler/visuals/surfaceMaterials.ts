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
