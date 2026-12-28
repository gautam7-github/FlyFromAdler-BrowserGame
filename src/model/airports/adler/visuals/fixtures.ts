import type { Point } from '../../../types'
import { adlerToWorld } from './layout'

export interface AlderCameraPreset {
  id: string
  label: string
  center: Point
  scale: number
}

/** Portable camera presets covering overview, approaches, piers, remote, cargo, headhouse & estuary (M08). */
export const ADLER_CAMERA_PRESETS: readonly AlderCameraPreset[] = [
  { id: 'overview', label: 'Overview', center: adlerToWorld(4100, 2850), scale: 0.14 },
  { id: 'approach08L', label: '08L Approach', center: adlerToWorld(1400, 4100), scale: 0.3 },
  { id: 'approach26R', label: '26R Approach', center: adlerToWorld(5200, 4100), scale: 0.3 },
  { id: 'pierA', label: 'Pier A Northlight', center: adlerToWorld(2265, 2820), scale: 0.55 },
  { id: 'pierB', label: 'Pier B Lantern', center: adlerToWorld(3495, 2830), scale: 0.55 },
  { id: 'pierC', label: 'Pier C Breakwater', center: adlerToWorld(4765, 2835), scale: 0.55 },
  { id: 'westRemote', label: 'Charter & Heli Terminal', center: adlerToWorld(1520, 2800), scale: 0.5 },
  { id: 'depotW', label: 'GSE Garage W', center: adlerToWorld(1880, 2260), scale: 0.9 },
  { id: 'depotE', label: 'GSE Garage E & RFFS', center: adlerToWorld(6090, 3410), scale: 0.85 },
  { id: 'fuelFarm', label: 'Jet-A1 Fuel Farm', center: adlerToWorld(6360, 2320), scale: 0.9 },
  { id: 'eastCargo', label: 'East Cargo', center: adlerToWorld(5920, 2765), scale: 0.45 },
  { id: 'tideHall', label: 'Tide Hall', center: adlerToWorld(3905, 925), scale: 0.36 },
  { id: 'estuary', label: 'Estuary North', center: adlerToWorld(3800, 4750), scale: 0.18 },
] as const
