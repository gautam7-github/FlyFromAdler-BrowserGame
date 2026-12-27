import type {
  LandsideBuilding,
  LandsideRailLine,
  LandsideRoadPath,
  LandsideZone,
  Point,
} from '../types'

export type ServiceRoadKind = 'SPINE' | 'HEAD_OF_STAND' | 'CONNECTOR' | 'TUNNEL'

export const GSE_ROAD_WIDTH = 13
export const GSE_ROAD_HALF_WIDTH = GSE_ROAD_WIDTH * 0.5
export const GSE_LANE_OFFSET = 2.2
export const GSE_CORNER_RADIUS = 14

export interface ServiceRoadSegment {
  id: string
  kind: ServiceRoadKind
  points: Point[]
}

export interface SupportBuilding extends Point {
  id: string
  label: string
  subtitle: string
  kind: 'APOC' | 'HANGAR' | 'CARGO'
  width: number
  depth: number
  accent: string
}

export interface HangarApronSpec {
  hangarId: string
  drivewayX: number
  roadY: number
  facadeY: number
  laneY: number
  /** +1 when hangar faces North (+y) toward road, -1 when facing South (-y) toward road. */
  faceDir: 1 | -1
  minX: number
  maxX: number
  minY: number
  maxY: number
  laneMinX: number
  laneMaxX: number
}

export interface LandsideCurbStop {
  id: string
  laneId: string
  x: number
  y: number
  zoneId: string
  terminalDoorX: number
  terminalDoorY: number
  sidewalkX: number
  sidewalkY: number
  turnSignal: -1 | 0 | 1
  accepts: ('CAR_SEDAN' | 'CAR_SUV' | 'TAXI_BLACK_CAB' | 'BUS_TFL' | 'COACH')[]
  label: string
}

export interface LandsideCrosswalkSpec {
  id: string
  zoneId: string
  x: number
  y: number
  halfSpan: number
  halfWidth: number
  walkNorthSouth: boolean
}

export interface LandsideParkingSpot extends Point {
  id: string
  zoneId: string
  heading: number
}

export interface LandsideLaneDef {
  id: string
  kind: LandsideRoadPath['kind']
  width: number
  loop: boolean
  allowHeavy: boolean
  points: Point[]
}

export interface LandsideRailStationStop {
  lineId: string
  stationId: string
  x: number
  y: number
  dwellMin: number
  dwellMax: number
}

export interface LandsideMapPack {
  roads: LandsideRoadPath[]
  lanes: LandsideLaneDef[]
  zones: LandsideZone[]
  buildings: LandsideBuilding[]
  railLines: LandsideRailLine[]
  railStops: LandsideRailStationStop[]
  curbStops: LandsideCurbStop[]
  crosswalks: LandsideCrosswalkSpec[]
  parkingSpots: LandsideParkingSpot[]
  pedestrianWalks: { id: string; zoneId: string; from: Point; to: Point }[]
}
