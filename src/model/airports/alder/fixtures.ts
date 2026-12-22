import type { Point } from '../../types'
import { alderToWorld } from './layout'

export interface AlderCameraPreset {
  id: string
  label: string
  center: Point
  scale: number
}

/** Portable camera presets covering overview, approaches, piers, remote, cargo, headhouse & estuary (M08). */
export const ALDER_CAMERA_PRESETS: readonly AlderCameraPreset[] = [
  { id: 'overview', label: 'Overview', center: alderToWorld(4100, 2850), scale: 0.14 },
  { id: 'approach08L', label: '08L Approach', center: alderToWorld(1400, 4100), scale: 0.3 },
  { id: 'approach26R', label: '26R Approach', center: alderToWorld(5200, 4100), scale: 0.3 },
  { id: 'pierA', label: 'Pier A · Northlight', center: alderToWorld(2265, 2820), scale: 0.55 },
  { id: 'pierB', label: 'Pier B · Lantern', center: alderToWorld(3495, 2830), scale: 0.55 },
  { id: 'pierC', label: 'Pier C · Breakwater', center: alderToWorld(4765, 2835), scale: 0.55 },
  { id: 'westRemote', label: 'Charter & Heli Terminal', center: alderToWorld(1520, 2800), scale: 0.5 },
  { id: 'depotW', label: 'GSE Garage W', center: alderToWorld(1880, 2260), scale: 0.9 },
  { id: 'depotE', label: 'GSE Garage E & RFFS', center: alderToWorld(6090, 3410), scale: 0.85 },
  { id: 'fuelFarm', label: 'Jet-A1 Fuel Farm', center: alderToWorld(6360, 2320), scale: 0.9 },
  { id: 'eastCargo', label: 'East Cargo', center: alderToWorld(5920, 2765), scale: 0.45 },
  { id: 'tideHall', label: 'Tide Hall', center: alderToWorld(3905, 925), scale: 0.36 },
  { id: 'estuary', label: 'Estuary North', center: alderToWorld(3800, 4750), scale: 0.18 },
] as const
