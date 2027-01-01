import type { GseKind, TugClass } from '../types'

/**
 * Pure DOM-free declarative catalog for all 21 GSE vehicle roles and 14 ground
 * staff/passenger roles. Follows the repository North-up (0 rad CW from North)
 * frame and maps exclusively to bundled SVG keys inside `src/view/assets/svgs/`.
 */

export type GseVehicleRole =
  | 'TUG_NARROW'
  | 'TUG_HEAVY'
  | 'BAG_TRAIN'
  | 'ULD_TRAIN'
  | 'BELT_LOADER'
  | 'CARGO_LOADER'
  | 'FUEL_BOWSER'
  | 'FUEL_HYDRANT'
  | 'CATERING_STD'
  | 'CATERING_A380'
  | 'LAV_TRUCK'
  | 'WATER_TRUCK'
  | 'CLEANING_VAN'
  | 'APRON_BUS'
  | 'AIRSTAIRS'
  | 'GPU_CART'
  | 'ASU_TRUCK'
  | 'DEICE_RIG'
  | 'FOLLOW_ME'
  | 'CREW_VAN'
  | 'ARFF_TENDER'

export type GseDepotArchetype =
  | 'HEAD_OF_STAND'
  | 'CENTRAL_RAMP'
  | 'FUEL_FARM'
  | 'REMOTE_BUS'
  | 'ARFF'
  | 'OPS'

export type GseDockingMode = 'FWD' | 'REV' | 'NOSE_OUT'

/** Lower rank yields strictly higher right-of-way priority. */
export const AIRSIDE_PRIORITY = {
  ARFF: 0,
  AIRCRAFT: 1,
  APRON_BUS: 2,
  STANDARD_GSE: 3,
} as const

export interface GseRoleSpec {
  readonly role: GseVehicleRole
  readonly label: string
  readonly coreKind: GseKind
  readonly svgKey: string
  readonly dollySvgKey?: string
  readonly widthM: number
  readonly lengthM: number
  readonly wheelbaseM: number
  readonly maxSpeedPerimMps: number
  readonly maxSpeedApronMps: number
  readonly maxSpeedStandMps: number
  readonly maxAccel: number
  readonly maxBrake: number
  readonly priority: number
  readonly depotArchetype: GseDepotArchetype
  readonly dockingMode: GseDockingMode
  readonly dollyCount: number
  readonly dollyLengthM: number
  readonly dollyWidthM: number
  readonly drawbarLengthM: number
  /** Fuel consumed per servicing job as fraction of tank [0..1]. */
  readonly fuelPerJob: number
  readonly flowLpm?: number
  readonly tankL?: number
  readonly serviceSide?: 'PORT' | 'STARBOARD' | 'UNDERWING' | 'NOSE' | 'TAIL' | 'PAD'
  readonly towMode?: 'TOWBAR' | 'TLT'
  readonly beaconExempt?: boolean
  readonly heliCompatible: boolean
  readonly cargoCompatible: boolean
  readonly remoteOnly?: boolean
  readonly wideOnly?: boolean
  readonly superOnly?: boolean
  readonly roofBeaconColor: string
}

const KPH = 1 / 3.6

export const GSE_ROLE_SPECS: Readonly<Record<GseVehicleRole, GseRoleSpec>> = {
  TUG_NARROW: {
    role: 'TUG_NARROW',
    label: 'Pushback Tug (Code C)',
    coreKind: 'TUG',
    svgKey: 'vehicles/veh-tug-narrow',
    widthM: 3.2,
    lengthM: 7.2,
    wheelbaseM: 3.8,
    maxSpeedPerimMps: 25 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.3,
    maxBrake: 2.4,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'HEAD_OF_STAND',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'NOSE',
    towMode: 'TOWBAR',
    beaconExempt: true,
    heliCompatible: false,
    cargoCompatible: true,
    roofBeaconColor: '#f59e0b',
  },
  TUG_HEAVY: {
    role: 'TUG_HEAVY',
    label: 'Heavy Pushback Tug (Code E/F)',
    coreKind: 'TUG',
    svgKey: 'vehicles/veh-pushback-tug-wide',
    widthM: 4.2,
    lengthM: 9.4,
    wheelbaseM: 4.8,
    maxSpeedPerimMps: 22 * KPH,
    maxSpeedApronMps: 14 * KPH,
    maxSpeedStandMps: 4 * KPH,
    maxAccel: 1.0,
    maxBrake: 2.0,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'HEAD_OF_STAND',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'NOSE',
    towMode: 'TLT',
    beaconExempt: true,
    heliCompatible: false,
    cargoCompatible: true,
    wideOnly: true,
    roofBeaconColor: '#f59e0b',
  },
  BAG_TRAIN: {
    role: 'BAG_TRAIN',
    label: 'Baggage Tractor & Dollies',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-baggage-tractor',
    widthM: 1.8,
    lengthM: 3.2,
    wheelbaseM: 1.8,
    maxSpeedPerimMps: 25 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 6 * KPH,
    maxAccel: 1.5,
    maxBrake: 2.5,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'HEAD_OF_STAND',
    dockingMode: 'FWD',
    dollyCount: 2,
    dollyLengthM: 2.8,
    dollyWidthM: 1.7,
    drawbarLengthM: 3.4,
    fuelPerJob: 0,
    heliCompatible: false,
    cargoCompatible: false,
    roofBeaconColor: '#f59e0b',
  },
  ULD_TRAIN: {
    role: 'ULD_TRAIN',
    label: 'ULD Container Tractor & Dollies',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-baggage-tractor',
    dollySvgKey: 'ground-equipment/uld-container-ake',
    widthM: 2.0,
    lengthM: 3.5,
    wheelbaseM: 2.0,
    maxSpeedPerimMps: 22 * KPH,
    maxSpeedApronMps: 14 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.2,
    maxBrake: 2.2,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'FWD',
    dollyCount: 2,
    dollyLengthM: 3.4,
    dollyWidthM: 2.2,
    drawbarLengthM: 3.9,
    fuelPerJob: 0,
    heliCompatible: false,
    cargoCompatible: true,
    wideOnly: true,
    roofBeaconColor: '#f59e0b',
  },
  BELT_LOADER: {
    role: 'BELT_LOADER',
    label: 'Mobile Belt Loader',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-belt-loader',
    widthM: 2.1,
    lengthM: 7.8,
    wheelbaseM: 3.6,
    maxSpeedPerimMps: 25 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.4,
    maxBrake: 2.5,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'HEAD_OF_STAND',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    heliCompatible: false,
    cargoCompatible: false,
    roofBeaconColor: '#f59e0b',
  },
  CARGO_LOADER: {
    role: 'CARGO_LOADER',
    label: 'ULD High-Loader',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-cargo-loader',
    widthM: 3.4,
    lengthM: 10.2,
    wheelbaseM: 5.2,
    maxSpeedPerimMps: 18 * KPH,
    maxSpeedApronMps: 12 * KPH,
    maxSpeedStandMps: 4 * KPH,
    maxAccel: 0.9,
    maxBrake: 2.0,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    heliCompatible: false,
    cargoCompatible: true,
    wideOnly: true,
    roofBeaconColor: '#f59e0b',
  },
  FUEL_BOWSER: {
    role: 'FUEL_BOWSER',
    label: 'Heavy Fuel Bowser',
    coreKind: 'FUEL',
    svgKey: 'vehicles/veh-fuel-tanker',
    widthM: 2.8,
    lengthM: 12.0,
    wheelbaseM: 6.2,
    maxSpeedPerimMps: 30 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 0.8,
    maxBrake: 1.8,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'FUEL_FARM',
    dockingMode: 'NOSE_OUT',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0.24,
    flowLpm: 1200,
    tankL: 45000,
    serviceSide: 'UNDERWING',
    heliCompatible: true,
    cargoCompatible: true,
    roofBeaconColor: '#f59e0b',
  },
  FUEL_HYDRANT: {
    role: 'FUEL_HYDRANT',
    label: 'Hydrant Fuel Dispenser',
    coreKind: 'FUEL',
    svgKey: 'vehicles/veh-hydrant-dispenser',
    widthM: 2.4,
    lengthM: 6.8,
    wheelbaseM: 3.5,
    maxSpeedPerimMps: 30 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.3,
    maxBrake: 2.4,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'HEAD_OF_STAND',
    dockingMode: 'NOSE_OUT',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    flowLpm: 3200,
    serviceSide: 'UNDERWING',
    heliCompatible: false,
    cargoCompatible: true,
    roofBeaconColor: '#f59e0b',
  },
  CATERING_STD: {
    role: 'CATERING_STD',
    label: 'Catering High-Loader',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-catering-narrow',
    widthM: 2.6,
    lengthM: 9.5,
    wheelbaseM: 5.0,
    maxSpeedPerimMps: 30 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.0,
    maxBrake: 2.0,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'REV',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    heliCompatible: false,
    cargoCompatible: false,
    roofBeaconColor: '#f59e0b',
  },
  CATERING_A380: {
    role: 'CATERING_A380',
    label: 'Upper-Deck Catering Truck',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-catering-wide',
    widthM: 2.8,
    lengthM: 11.0,
    wheelbaseM: 5.8,
    maxSpeedPerimMps: 25 * KPH,
    maxSpeedApronMps: 14 * KPH,
    maxSpeedStandMps: 4 * KPH,
    maxAccel: 0.8,
    maxBrake: 1.8,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'REV',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'STARBOARD',
    heliCompatible: false,
    cargoCompatible: false,
    superOnly: true,
    roofBeaconColor: '#f59e0b',
  },
  LAV_TRUCK: {
    role: 'LAV_TRUCK',
    label: 'Lavatory Service Truck',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-lavatory-truck',
    widthM: 2.3,
    lengthM: 7.2,
    wheelbaseM: 3.8,
    maxSpeedPerimMps: 30 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.2,
    maxBrake: 2.2,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'REV',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'STARBOARD',
    heliCompatible: false,
    cargoCompatible: false,
    roofBeaconColor: '#f59e0b',
  },
  WATER_TRUCK: {
    role: 'WATER_TRUCK',
    label: 'Potable Water Truck',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-potable-truck',
    widthM: 2.3,
    lengthM: 7.2,
    wheelbaseM: 3.8,
    maxSpeedPerimMps: 30 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.2,
    maxBrake: 2.2,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'STARBOARD',
    heliCompatible: false,
    cargoCompatible: false,
    roofBeaconColor: '#f59e0b',
  },
  CLEANING_VAN: {
    role: 'CLEANING_VAN',
    label: 'Cabin Cleaning Van',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-cleaning-van',
    widthM: 2.1,
    lengthM: 5.8,
    wheelbaseM: 3.4,
    maxSpeedPerimMps: 35 * KPH,
    maxSpeedApronMps: 20 * KPH,
    maxSpeedStandMps: 8 * KPH,
    maxAccel: 1.8,
    maxBrake: 3.0,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'STARBOARD',
    heliCompatible: false,
    cargoCompatible: false,
    roofBeaconColor: '#f59e0b',
  },
  APRON_BUS: {
    role: 'APRON_BUS',
    label: 'Apron Passenger Bus',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-cobus-3000',
    widthM: 3.0,
    lengthM: 13.8,
    wheelbaseM: 7.1,
    maxSpeedPerimMps: 30 * KPH,
    maxSpeedApronMps: 20 * KPH,
    maxSpeedStandMps: 8 * KPH,
    maxAccel: 0.9,
    maxBrake: 2.0,
    priority: AIRSIDE_PRIORITY.APRON_BUS,
    depotArchetype: 'REMOTE_BUS',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'PORT',
    heliCompatible: false,
    cargoCompatible: false,
    remoteOnly: true,
    roofBeaconColor: '#f59e0b',
  },
  AIRSTAIRS: {
    role: 'AIRSTAIRS',
    label: 'Self-Propelled Airstairs',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-airstairs',
    widthM: 2.5,
    lengthM: 8.2,
    wheelbaseM: 4.2,
    maxSpeedPerimMps: 20 * KPH,
    maxSpeedApronMps: 12 * KPH,
    maxSpeedStandMps: 4 * KPH,
    maxAccel: 1.1,
    maxBrake: 2.2,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'REMOTE_BUS',
    dockingMode: 'REV',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'PORT',
    heliCompatible: false,
    cargoCompatible: false,
    remoteOnly: true,
    roofBeaconColor: '#f59e0b',
  },
  GPU_CART: {
    role: 'GPU_CART',
    label: 'Mobile Ground Power Unit',
    coreKind: 'BAGGAGE',
    svgKey: 'ground-equipment/gpu-trailer',
    widthM: 1.8,
    lengthM: 4.2,
    wheelbaseM: 2.4,
    maxSpeedPerimMps: 20 * KPH,
    maxSpeedApronMps: 12 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.4,
    maxBrake: 2.5,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'HEAD_OF_STAND',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'NOSE',
    heliCompatible: true,
    cargoCompatible: true,
    roofBeaconColor: '#f59e0b',
  },
  ASU_TRUCK: {
    role: 'ASU_TRUCK',
    label: 'Air Start Unit Truck',
    coreKind: 'BAGGAGE',
    svgKey: 'ground-equipment/air-start-unit',
    widthM: 2.3,
    lengthM: 6.5,
    wheelbaseM: 3.4,
    maxSpeedPerimMps: 25 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 5 * KPH,
    maxAccel: 1.2,
    maxBrake: 2.2,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    serviceSide: 'UNDERWING',
    heliCompatible: false,
    cargoCompatible: true,
    roofBeaconColor: '#f59e0b',
  },
  DEICE_RIG: {
    role: 'DEICE_RIG',
    label: 'De-Icing Rig',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-deicing-rig',
    widthM: 2.8,
    lengthM: 10.5,
    wheelbaseM: 5.4,
    maxSpeedPerimMps: 25 * KPH,
    maxSpeedApronMps: 15 * KPH,
    maxSpeedStandMps: 4 * KPH,
    maxAccel: 0.9,
    maxBrake: 1.9,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    heliCompatible: false,
    cargoCompatible: true,
    roofBeaconColor: '#f59e0b',
  },
  FOLLOW_ME: {
    role: 'FOLLOW_ME',
    label: 'Follow-Me / Airfield Ops SUV',
    coreKind: 'TUG',
    svgKey: 'vehicles/veh-follow-me',
    widthM: 2.0,
    lengthM: 4.8,
    wheelbaseM: 2.9,
    maxSpeedPerimMps: 60 * KPH,
    maxSpeedApronMps: 35 * KPH,
    maxSpeedStandMps: 15 * KPH,
    maxAccel: 2.4,
    maxBrake: 3.8,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'OPS',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    beaconExempt: true,
    heliCompatible: true,
    cargoCompatible: true,
    roofBeaconColor: '#facc15',
  },
  CREW_VAN: {
    role: 'CREW_VAN',
    label: 'Flight Crew Shuttle Van',
    coreKind: 'BAGGAGE',
    svgKey: 'vehicles/veh-crew-van',
    widthM: 2.0,
    lengthM: 5.6,
    wheelbaseM: 3.3,
    maxSpeedPerimMps: 40 * KPH,
    maxSpeedApronMps: 25 * KPH,
    maxSpeedStandMps: 10 * KPH,
    maxAccel: 1.9,
    maxBrake: 3.2,
    priority: AIRSIDE_PRIORITY.STANDARD_GSE,
    depotArchetype: 'CENTRAL_RAMP',
    dockingMode: 'FWD',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    heliCompatible: true,
    cargoCompatible: true,
    roofBeaconColor: '#f59e0b',
  },
  ARFF_TENDER: {
    role: 'ARFF_TENDER',
    label: 'ARFF Crash Fire Tender',
    coreKind: 'TUG',
    svgKey: 'vehicles/veh-hfrs-panther-8x8',
    widthM: 3.0,
    lengthM: 11.5,
    wheelbaseM: 5.8,
    maxSpeedPerimMps: 85 * KPH,
    maxSpeedApronMps: 60 * KPH,
    maxSpeedStandMps: 25 * KPH,
    maxAccel: 2.6,
    maxBrake: 3.8,
    priority: AIRSIDE_PRIORITY.ARFF,
    depotArchetype: 'ARFF',
    dockingMode: 'NOSE_OUT',
    dollyCount: 0,
    dollyLengthM: 0,
    dollyWidthM: 0,
    drawbarLengthM: 0,
    fuelPerJob: 0,
    beaconExempt: true,
    heliCompatible: true,
    cargoCompatible: true,
    roofBeaconColor: '#ef4444',
  },
}

export const GSE_ROLE_LIST: readonly GseVehicleRole[] = Object.keys(GSE_ROLE_SPECS) as GseVehicleRole[]

export function defaultRoleForCoreGse(kind: GseKind, tugClass?: TugClass): GseVehicleRole {
  if (kind === 'FUEL') return 'FUEL_BOWSER'
  if (kind === 'BAGGAGE') return 'BAG_TRAIN'
  return tugClass === 'WIDE' || tugClass === 'SUPER' ? 'TUG_HEAVY' : 'TUG_NARROW'
}

export function roleSvgKey(role: GseVehicleRole, tugClass?: TugClass): string {
  if (role === 'TUG_HEAVY' && tugClass === 'SUPER') return 'vehicles/veh-tug-a380'
  return GSE_ROLE_SPECS[role].svgKey
}

export type PersonRole =
  | 'PAX'
  | 'MARSHALLER'
  | 'WING_WALKER'
  | 'HEADSET_AGENT'
  | 'CHOCK_HANDLER'
  | 'BAGGAGE_LOADER'
  | 'REFUEL_OPERATOR'
  | 'CATERING_CREW'
  | 'CABIN_CLEANER'
  | 'BRIDGE_OPERATOR'
  | 'LINE_ENGINEER'
  | 'OPS_OFFICER'
  | 'ARFF_FIREFIGHTER'
  | 'FLIGHT_CREW'

export type PersonWandKind = 'NONE' | 'AMBER' | 'ORANGE'
export type PersonHeadgear = 'NONE' | 'HEADSET' | 'HARDHAT' | 'HELMET' | 'CAP'

export interface PersonRoleSpec {
  readonly id: number
  readonly role: PersonRole
  readonly label: string
  readonly torsoHex: string
  readonly accentHex: string
  readonly wands: PersonWandKind
  readonly headgear: PersonHeadgear
  /** Lower priority number stays visible longer when MAX_PEOPLE clamps. */
  readonly cullPriority: number
}

export const PAX_MUTED_PALETTE: readonly string[] = [
  '#374151',
  '#1E3A5F',
  '#64748B',
  '#4B5548',
  '#A89F91',
  '#8C4A3E',
] as const

export const PERSON_DIMENSIONS = {
  shoulderWidthM: 0.55,
  shoulderDepthM: 0.25,
  headDiameterM: 0.22,
  laneHalfSpreadM: 0.25,
  walkSpeedMinMps: 1.0,
  walkSpeedMaxMps: 1.35,
  swayFreqHz: 2.0,
} as const

export const PERSON_ROLE_SPECS: Readonly<Record<PersonRole, PersonRoleSpec>> = {
  PAX: { id: 0, role: 'PAX', label: 'Passenger', torsoHex: '#4B5548', accentHex: '#A89F91', wands: 'NONE', headgear: 'NONE', cullPriority: 3 },
  MARSHALLER: { id: 1, role: 'MARSHALLER', label: 'Arrival Marshaller', torsoHex: '#EAB308', accentHex: '#1F2937', wands: 'AMBER', headgear: 'HEADSET', cullPriority: 0 },
  WING_WALKER: { id: 2, role: 'WING_WALKER', label: 'Wing-Walker', torsoHex: '#EAB308', accentHex: '#1F2937', wands: 'ORANGE', headgear: 'HEADSET', cullPriority: 0 },
  HEADSET_AGENT: { id: 3, role: 'HEADSET_AGENT', label: 'Pushback Headset Agent', torsoHex: '#F97316', accentHex: '#1F2937', wands: 'NONE', headgear: 'HEADSET', cullPriority: 0 },
  CHOCK_HANDLER: { id: 4, role: 'CHOCK_HANDLER', label: 'Ramp Agent (Chocks & Cones)', torsoHex: '#EAB308', accentHex: '#1F2937', wands: 'NONE', headgear: 'HEADSET', cullPriority: 1 },
  BAGGAGE_LOADER: { id: 5, role: 'BAGGAGE_LOADER', label: 'Baggage Handler', torsoHex: '#EAB308', accentHex: '#1F2937', wands: 'NONE', headgear: 'HEADSET', cullPriority: 1 },
  REFUEL_OPERATOR: { id: 6, role: 'REFUEL_OPERATOR', label: 'Fueling Technician', torsoHex: '#F97316', accentHex: '#334155', wands: 'NONE', headgear: 'HEADSET', cullPriority: 1 },
  CATERING_CREW: { id: 7, role: 'CATERING_CREW', label: 'Catering Loader', torsoHex: '#1E3A5F', accentHex: '#EAB308', wands: 'NONE', headgear: 'NONE', cullPriority: 1 },
  CABIN_CLEANER: { id: 8, role: 'CABIN_CLEANER', label: 'Cabin Service Crew', torsoHex: '#475569', accentHex: '#EAB308', wands: 'NONE', headgear: 'NONE', cullPriority: 2 },
  BRIDGE_OPERATOR: { id: 9, role: 'BRIDGE_OPERATOR', label: 'Jetbridge Operator', torsoHex: '#1E3A5F', accentHex: '#EAB308', wands: 'NONE', headgear: 'NONE', cullPriority: 1 },
  LINE_ENGINEER: { id: 10, role: 'LINE_ENGINEER', label: 'Line Maintenance Engineer', torsoHex: '#F97316', accentHex: '#334155', wands: 'NONE', headgear: 'HARDHAT', cullPriority: 1 },
  OPS_OFFICER: { id: 11, role: 'OPS_OFFICER', label: 'Airfield Ops Officer', torsoHex: '#84CC16', accentHex: '#1F2937', wands: 'NONE', headgear: 'NONE', cullPriority: 0 },
  ARFF_FIREFIGHTER: { id: 12, role: 'ARFF_FIREFIGHTER', label: 'ARFF Firefighter', torsoHex: '#D6D3D1', accentHex: '#84CC16', wands: 'NONE', headgear: 'HELMET', cullPriority: 0 },
  FLIGHT_CREW: { id: 13, role: 'FLIGHT_CREW', label: 'Flight Crew', torsoHex: '#172554', accentHex: '#F8FAFC', wands: 'NONE', headgear: 'CAP', cullPriority: 2 },
}

export const PERSON_ROLE_BY_ID: readonly PersonRoleSpec[] = Object.values(PERSON_ROLE_SPECS).sort(
  (a, b) => a.id - b.id
)
