import type { AirportModule } from '../../model/airports/types'
import {
  buildAirportFromTemplate,
  parseAirportTemplate,
  validateAirportTemplate,
  type AirportTemplateBundle,
  type AirportTemplateFiles,
} from '../../model/airports/template'
import { getAirport, hasAirport, isBuiltinAirport, registerAirport, unregisterAirport } from '../../model/airports/registry'
import { createSimulation } from '../../model'
import {
  EMPTY_ROUTE_CATALOGUE_DATA,
  validateRouteCatalogue,
} from '../../model/ops/turnaround-policy'
import { validateAirport, type AirportData } from './validate'

export type AirportTemplateSource = AirportTemplateFiles | AirportTemplateBundle

export interface AirportTemplateValidationResult {
  module?: AirportModule
  errors: string[]
}

export interface InstallAirportTemplateOptions {
  /** Explicitly allow replacing an existing ICAO registration. */
  replace?: boolean
  /** Deterministic seed used for the cold-start smoke check. */
  seed?: string
}

/**
 * Parses, validates, builds and geometrically validates an airport template pack
 * without mutating the airport registry. Safe for authoring tools and CLI checks.
 */
export function validateAirportTemplateSource(source: AirportTemplateSource): AirportTemplateValidationResult {
  let pack
  try {
    pack = parseAirportTemplate(source)
  } catch (err) {
    return { errors: [err instanceof Error ? err.message : String(err)] }
  }
  const schemaErrors = validateAirportTemplate(pack)
  if (schemaErrors.length) return { errors: schemaErrors }

  let module: AirportModule
  try {
    module = buildAirportFromTemplate(pack)
  } catch (err) {
    return { errors: [err instanceof Error ? err.message : String(err)] }
  }

  const errors = validateAirport(module.data as unknown as AirportData, {
    facilities: module.airside.facilities,
  })
  const catalogue = module.routeCatalogue ?? EMPTY_ROUTE_CATALOGUE_DATA
  errors.push(...validateRouteCatalogue(catalogue).map(problem => `${module.meta.id}: ${problem}`))
  if (errors.length) return { errors }
  return { module, errors: [] }
}

export interface AirportTemplateFileEntry {
  path: string
  text: string
}

/**
 * Normalizes browser file-picker or drag-and-drop entries into a template file map.
 * Strips a shared top-level folder prefix (e.g. `EXMP/airfield/runways.json` -> `airfield/runways.json`)
 * and keeps only `.json` files.
 */
export function collectTemplateFilesFromEntries(
  entries: readonly AirportTemplateFileEntry[],
): AirportTemplateFiles {
  const jsonEntries = entries
    .map(entry => ({
      path: entry.path.replaceAll('\\', '/').replace(/^\.\//, '').replace(/^\/+/, ''),
      text: entry.text,
    }))
    .filter(entry => entry.path.toLowerCase().endsWith('.json'))
  if (!jsonEntries.length) return {}

  const topLevels = new Set(
    jsonEntries.map(entry => {
      const slash = entry.path.indexOf('/')
      return slash > 0 ? entry.path.slice(0, slash) : ''
    }),
  )
  const sharedRoot =
    topLevels.size === 1 && !topLevels.has('') && !jsonEntries.some(e => e.path === 'airport.json')
      ? `${Array.from(topLevels)[0]}/`
      : ''

  const files: AirportTemplateFiles = {}
  for (const entry of jsonEntries) {
    const key = sharedRoot && entry.path.startsWith(sharedRoot)
      ? entry.path.slice(sharedRoot.length)
      : entry.path
    files[key] = entry.text
  }
  return files
}

/**
 * Validates and atomically installs a template-built airport into the runtime registry.
 * Rejects duplicate ICAO codes unless `replace: true`; any failed cold-start smoke test
 * restores the previous registration (or removes the new one).
 */
export function installAirportTemplate(
  source: AirportTemplateSource,
  options: InstallAirportTemplateOptions = {},
): AirportModule {
  const result = validateAirportTemplateSource(source)
  if (!result.module) throw new Error(result.errors.join('\n') || 'Invalid airport template.')
  const mod = result.module
  const id = mod.meta.id
  if (isBuiltinAirport(id)) {
    throw new Error(`Cannot overwrite built-in ${id} airport. Use a distinct 3–8 character code.`)
  }
  if (hasAirport(id) && !options.replace) {
    throw new Error(`Airport ${id} is already installed. Pass { replace: true } to replace it.`)
  }
  const previous = hasAirport(id) ? getAirport(id) : undefined
  registerAirport(mod)
  try {
    for (const preset of ['calm', 'front'] as const) {
      const sim = createSimulation({ airport: id, preset, seed: options.seed ?? 'TEMPLATE1' }, { benchmark: true })
      try {
        if (sim.state.aircraft.length !== 0) throw new Error('Airport did not start empty.')
        for (let elapsed = 0; elapsed < 15 && !sim.state.changeRequired && !sim.state.aircraft.length; elapsed += 3) {
          sim.step(3)
        }
        if (
          (!sim.state.changeRequired && !sim.state.aircraft.length) ||
          !sim.state.aircraft.every(
            a => a.z > 0 && a.kind === 'arrival' && [a.x, a.y, a.z, a.heading].every(Number.isFinite),
          )
        ) {
          throw new Error('Invalid arrival positions.')
        }
      } finally {
        sim.dispose?.()
      }
    }
  } catch (err) {
    if (previous) registerAirport(previous)
    else unregisterAirport(id)
    throw new Error(
      `Airport template incompatible with ${id} procedures: ${err instanceof Error ? err.message : String(err)}`,
    )
  }
  return mod
}
