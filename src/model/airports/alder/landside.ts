import type { LandsideMapPack } from '../../data/egll-landside-map'
import { ALDER_GRID, alderToWorld } from './layout'

const p = (gx: number, gy: number) => alderToWorld(gx, gy)

/**
 * Isolated surface landside & grade-separated shuttle map for Alder Estuary (ALDER).
 * Notice the underground shuttle corridor (zLayer = -1) links Tide Hall -> Pier A ->
 * Pier B -> Pier C with zero intersections or reservations against South strip 08R/26L.
 */
export const ALDER_UNDERGROUND_SHUTTLE = {
  id: 'ALDER_SHUTTLE',
  zLayer: -1 as const,
  name: 'Alder Estuary Underground Shuttle',
  stations: [
    { id: 'SH-HEAD', label: 'Tide Hall', ...p(3905, 925) },
    { id: 'SH-A', label: 'Pier A · Northlight', ...p(2265, 2820) },
    { id: 'SH-B', label: 'Pier B · Lantern', ...p(3495, 2830) },
    { id: 'SH-C', label: 'Pier C · Breakwater', ...p(4765, 2835) },
  ],
  corridors: [
    { id: 'SH-SPINE', zLayer: -1 as const, points: [p(3905, 925), p(3905, 2830), p(3495, 2830)] },
    { id: 'SH-WEST', zLayer: -1 as const, points: [p(3495, 2830), p(2265, 2820)] },
    { id: 'SH-EAST', zLayer: -1 as const, points: [p(3495, 2830), p(4765, 2835)] },
  ],
}

export const ALDER_ESTUARY_BAND = {
  minX: -4200,
  maxX: 4200,
  minY: ALDER_GRID.estuaryMinY - 2800,
  maxY: ALDER_GRID.estuaryMaxY - 2800,
}

export const ALDER_LANDSIDE_MAP: LandsideMapPack = {
  roads: [
    {
      id: 'PUBLIC_CURB_ARR',
      kind: 'CURB_LANE',
      width: 14,
      lanes: 2,
      oneWay: true,
      points: [p(2900, 1140), p(4900, 1140)],
    },
    {
      id: 'PUBLIC_CURB_DEP',
      kind: 'CURB_LANE',
      width: 14,
      lanes: 2,
      oneWay: true,
      points: [p(2900, 680), p(4900, 680)],
    },
    {
      id: 'CARGO_SE_APPROACH',
      kind: 'APPROACH',
      width: 14,
      lanes: 2,
      oneWay: false,
      points: [p(7600, 620), p(7360, 2380), p(7360, 3160)],
    },
  ],
  lanes: [
    {
      id: 'ALDER_ARR_LANE',
      kind: 'CURB_LANE',
      width: 4.5,
      loop: false,
      allowHeavy: false,
      points: [p(2900, 1140), p(4900, 1140)],
    },
  ],
  zones: [
    {
      id: 'TIDE_HALL_DROP',
      kind: 'DROP_OFF',
      ...p(3905, 1140),
      width: 240,
      depth: 16,
      heading: Math.PI / 2,
      label: 'ARRIVALS CURB',
    },
    // Static landside surface car parks south of Tide Hall (strictly outside 08R/26L RSA/OFZ).
    {
      id: 'CARPARK_T1_WEST',
      kind: 'CARPARK',
      ...p(3500, 520),
      width: 340,
      depth: 160,
      heading: 0,
      label: 'SHORT STAY WEST',
    },
    {
      id: 'CARPARK_T1_EAST',
      kind: 'CARPARK',
      ...p(4340, 520),
      width: 340,
      depth: 160,
      heading: 0,
      label: 'SHORT STAY EAST',
    },
  ],
  buildings: [
    {
      id: 'TIDE_HALL',
      label: 'TIDE HALL',
      subtitle: 'HEADHOUSE · TWO-LEVEL CURB',
      kind: 'TERMINAL_HEADHOUSE',
      ...p(3905, 925),
      width: 1210,
      depth: 370,
      levels: 2,
      accent: '#59a6d8',
    },
  ],
  railLines: [],
  railStops: [],
  curbStops: [
    {
      id: 'TIDE_STOP_W',
      laneId: 'ALDER_ARR_LANE',
      ...p(3620, 1140),
      zoneId: 'TIDE_HALL_DROP',
      terminalDoorX: p(3620, 1110).x,
      terminalDoorY: p(3620, 1110).y,
      sidewalkX: p(3620, 1126).x,
      sidewalkY: p(3620, 1126).y,
      turnSignal: -1,
      accepts: ['CAR_SEDAN', 'CAR_SUV', 'TAXI_BLACK_CAB', 'BUS_TFL'],
      label: 'Tide Hall West Drop',
    },
    {
      id: 'TIDE_STOP_C',
      laneId: 'ALDER_ARR_LANE',
      ...p(3905, 1140),
      zoneId: 'TIDE_HALL_DROP',
      terminalDoorX: p(3905, 1110).x,
      terminalDoorY: p(3905, 1110).y,
      sidewalkX: p(3905, 1126).x,
      sidewalkY: p(3905, 1126).y,
      turnSignal: 0,
      accepts: ['CAR_SEDAN', 'CAR_SUV', 'TAXI_BLACK_CAB', 'COACH'],
      label: 'Tide Hall Central Drop',
    },
    {
      id: 'TIDE_STOP_E',
      laneId: 'ALDER_ARR_LANE',
      ...p(4190, 1140),
      zoneId: 'TIDE_HALL_DROP',
      terminalDoorX: p(4190, 1110).x,
      terminalDoorY: p(4190, 1110).y,
      sidewalkX: p(4190, 1126).x,
      sidewalkY: p(4190, 1126).y,
      turnSignal: 1,
      accepts: ['CAR_SEDAN', 'CAR_SUV', 'TAXI_BLACK_CAB', 'BUS_TFL', 'COACH'],
      label: 'Tide Hall East Drop',
    },
  ],
  crosswalks: [
    { id: 'TIDE_XW_W', zoneId: 'TIDE_HALL_DROP', ...p(3620, 680), halfSpan: 10, halfWidth: 2.5, walkNorthSouth: true },
    { id: 'TIDE_XW_E', zoneId: 'TIDE_HALL_DROP', ...p(4190, 680), halfSpan: 10, halfWidth: 2.5, walkNorthSouth: true },
  ],
  parkingSpots: [],
  pedestrianWalks: [
    { id: 'TIDE_WALK_CURB_W', zoneId: 'TIDE_HALL_DROP', from: p(3500, 1124), to: p(3905, 1124) },
    { id: 'TIDE_WALK_CURB_E', zoneId: 'TIDE_HALL_DROP', from: p(3905, 1124), to: p(4310, 1124) },
    { id: 'TIDE_WALK_CP_W', zoneId: 'CARPARK_T1_WEST', from: p(3620, 600), to: p(3620, 740) },
    { id: 'TIDE_WALK_CP_E', zoneId: 'CARPARK_T1_EAST', from: p(4190, 600), to: p(4190, 740) },
  ],
}
