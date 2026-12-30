import type { AirportDataset, AirportModule } from './types'

export const DEFAULT_AIRPORT_ID = 'ADLER'

/** Built-in airport packs that ship with the app and cannot be removed or overwritten via BYOA. */
export const BUILTIN_AIRPORT_IDS: ReadonlySet<string> = new Set(['ADLER', 'CEDAR'])

/** Returns true when an airport ID belongs to a built-in pack. */
export function isBuiltinAirport(id: string): boolean {
  return BUILTIN_AIRPORT_IDS.has(id.toUpperCase())
}

const REGISTRY = new Map<string, AirportModule>()

/** Registers an AirportModule so it becomes immediately playable in the simulator & UI. */
export function registerAirport(mod: AirportModule): AirportModule {
  const key = mod.meta.id.toUpperCase()
  REGISTRY.set(key, mod)
  return mod
}

/** Removes an airport from the registry (primarily useful for test isolation). */
export function unregisterAirport(id: string): boolean {
  return REGISTRY.delete(id.toUpperCase())
}

/** Checks whether an airport ICAO code is registered. */
export function hasAirport(id: string): boolean {
  return REGISTRY.has(id.toUpperCase())
}

/**
 * Resolves an AirportModule by ICAO code, falling back to `DEFAULT_AIRPORT_ID`
 * (or the first registered airport) if the requested code is not found.
 */
export function getAirport(id?: string): AirportModule {
  if (id) {
    const found = REGISTRY.get(id.toUpperCase())
    if (found) return found
  }
  const fallback = REGISTRY.get(DEFAULT_AIRPORT_ID) ?? REGISTRY.values().next().value
  if (!fallback) {
    throw new Error(`No airports registered in TWR CTRL AirportRegistry (requested "${id ?? ''}")`)
  }
  return fallback
}

/** Lists all registered AirportModules in registration order. */
export function listAirports(): AirportModule[] {
  return Array.from(REGISTRY.values())
}

/** Returns a `{ [icao]: displayName }` map for dropdowns and selectors. */
export function airportNamesMap(): Record<string, string> {
  const map: Record<string, string> = {}
  for (const [id, mod] of REGISTRY.entries()) {
    map[id] = mod.meta.name
  }
  return map
}

/**
 * Backward-compatible live proxy exposing `{ [icao]: AirportDataset }`
 * so legacy callers like `airports[code].graph` continue working seamlessly
 * for every registered airport.
 */
export const airportDatasets: Record<string, AirportDataset> = new Proxy(
  {} as Record<string, AirportDataset>,
  {
    get(_target, prop) {
      if (typeof prop !== 'string') return undefined
      return REGISTRY.get(prop.toUpperCase())?.data
    },
    has(_target, prop) {
      return typeof prop === 'string' && REGISTRY.has(prop.toUpperCase())
    },
    ownKeys() {
      return Array.from(REGISTRY.keys())
    },
    getOwnPropertyDescriptor(_target, prop) {
      if (typeof prop === 'string' && REGISTRY.has(prop.toUpperCase())) {
        return { enumerable: true, configurable: true, value: REGISTRY.get(prop.toUpperCase())!.data }
      }
      return undefined
    },
  }
)
