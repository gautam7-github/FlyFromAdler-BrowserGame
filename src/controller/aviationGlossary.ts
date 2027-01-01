import type { Wake } from '../model/types'

export const ABBREVIATION_TIPS = {
  QNH: 'Altimeter pressure setting (hPa) referenced to mean sea level.',
  LVP: 'Low Visibility Procedures: fog or low ceiling requires wider runway spacing.',
  VMC: 'Visual Meteorological Conditions: clear enough for visual approaches.',
  IMC: 'Instrument Meteorological Conditions: pilots fly by instruments and ILS.',
  ATIS: 'Automatic Terminal Information Service: recorded airfield weather and runway broadcast.',
  HW: 'Headwind component along the runway (knots).',
  XW: 'Crosswind component across the runway (knots).',
  KT: 'Knots (nautical miles per hour).',
  NM: 'Nautical miles (1.852 km).',
  FT: 'Feet above airfield elevation.',
  FIFO: 'First-in, first-out queue order before final; established final locks by distance.',
  RWY: 'Runway designator (magnetic heading rounded to nearest 10 degrees).',
  TWR: 'Tower control: manages active runways, landings, line-ups, and takeoffs.',
  GND: 'Ground control: manages pushback, taxiways, and apron stands.',
  RTO: 'Rejected takeoff: aircraft aborts roll before V1 and brakes on the runway.',
  TA: 'TCAS Traffic Advisory: nearby traffic detected; keep watching and maintain separation.',
  RA: 'TCAS Resolution Advisory: pilots follow automated climb/descend guidance to avoid conflict.',
  ILS: 'Instrument Landing System: horizontal localizer and published vertical glideslope (typically 3.0°).',
  GS: 'Glideslope: published vertical descent path (typically 3.0°, steeper where required) to the runway threshold.',
  SID: 'Standard Instrument Departure: published climb route after takeoff.',
} as const

export function wakeTip(wake: Wake | string): string {
  switch (wake) {
    case 'J':
      return 'Wake category Super (J): widest spacing required behind this aircraft (e.g., AV88).'
    case 'H':
      return 'Wake category Heavy (H): widebody requiring extra wake turbulence spacing.'
    case 'M':
      return 'Wake category Medium (M): standard narrowbody or regional aircraft.'
    case 'L':
      return 'Wake category Light (L): small prop or light jet; extra spacing behind Heavy/Super.'
    default:
      return 'Wake turbulence category.'
  }
}

export function tcasTip(isRa: boolean): string {
  return isRa ? ABBREVIATION_TIPS.RA : ABBREVIATION_TIPS.TA
}

export function queueStageTip(stageText: string): string {
  switch (stageText) {
    case 'HOLD CLR':
      return 'Cleared to land once released from holding with safe spacing behind the leader.'
    case 'HOLD':
      return 'Holding in an orbit until safe spacing opens behind the preceding arrival.'
    case 'CLR':
      return 'Cleared to land on the assigned runway.'
    case 'FINAL':
      return 'Established on final approach inside 8.5 NM (ordered by distance to threshold).'
    case 'INT':
      return 'Intercepting the ILS localizer and glideslope.'
    case 'QUEUE':
      return 'Assigned a runway and waiting in sequence.'
    default:
      return 'Arrival sequence status.'
  }
}

export function explainAlert(alert: string): string | null {
  if (!alert) return null
  if (alert.startsWith('PROXIMITY')) {
    return 'Two airborne flights are closing inside 1,000 ft vertically. Vector, change altitude, or slow the trailing flight.'
  }
  if (alert.startsWith('GO AROUND')) {
    return 'Missed approach triggered to protect the runway. Keep the climb clear until it rejoins the pattern.'
  }
  if (alert.startsWith('WIND SHEAR')) {
    return 'Sudden wind change on approach. Arrivals below 1,000 ft may go around automatically.'
  }
  if (alert.startsWith('RUNWAY CHANGE ADVISED')) {
    return 'Wind shifted enough to favor the opposite runway direction. Review Weather and runways.'
  }
  if (alert.startsWith('LINE UP 60s')) {
    return 'Aircraft has been waiting lined up on the runway for over 60 seconds. Clear for takeoff or check traffic.'
  }
  if (alert.toLowerCase().includes('wake')) {
    return 'Trailing aircraft is too close behind wake turbulence from a heavier leader.'
  }
  if (alert.toLowerCase().includes('separation')) {
    return 'Minimum horizontal and vertical separation lost. Adjust heading, altitude, or speed immediately.'
  }
  return null
}

export function explainWeatherMode(lvp: boolean, vmc: boolean): string {
  return lvp ? ABBREVIATION_TIPS.LVP : vmc ? ABBREVIATION_TIPS.VMC : ABBREVIATION_TIPS.IMC
}
