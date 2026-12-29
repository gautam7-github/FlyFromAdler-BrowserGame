import type {
  AirportTemplateBundle,
  AirportTemplateFiles,
  AirportTemplateManifest,
  AirportTemplatePack,
} from './types'
import {
  AIRPORT_TEMPLATE_FILE_PATHS,
  AIRPORT_TEMPLATE_MANIFEST_FILE,
  type AirportTemplateFileRole,
} from './layout'

export const MAX_TEMPLATE_FILES = 16
export const MAX_TEMPLATE_FILE_BYTES = 1_048_576
export const MAX_TEMPLATE_TOTAL_BYTES = 2_097_152
export const MAX_TEMPLATE_NUMBER = 100_000
export const MAX_TEMPLATE_STRING_LENGTH = 500
export const MAX_TEMPLATE_DEPTH = 64

const FORBIDDEN_KEYS = new Set(['__proto__', 'prototype', 'constructor'])
const PATH_SEGMENT_RE = '[A-Za-z0-9][A-Za-z0-9._-]*'
const FILE_KEY_RE = new RegExp(`^${PATH_SEGMENT_RE}(?:/${PATH_SEGMENT_RE})*\\.json$`)
const CTL_OR_ANGLE_RE = /[\x00-\x1f<>]/

function checkPrimitive(value: unknown, file: string): void {
  if (value === null || typeof value === 'boolean' || typeof value === 'object') return
  if (typeof value === 'number') {
    if (!Number.isFinite(value) || Math.abs(value) > MAX_TEMPLATE_NUMBER) {
      throw new Error(`${file}: value outside supported range.`)
    }
    return
  }
  if (typeof value === 'string') {
    if (value.length > MAX_TEMPLATE_STRING_LENGTH || CTL_OR_ANGLE_RE.test(value)) {
      throw new Error(`${file}: invalid label.`)
    }
    return
  }
  throw new Error(`${file}: value is not JSON-compatible.`)
}

function walkCheck(value: unknown, file: string, depth = 0): void {
  if (depth > MAX_TEMPLATE_DEPTH) throw new Error(`${file}: nesting too deep.`)
  if (value === null || typeof value !== 'object') {
    checkPrimitive(value, file)
    return
  }
  if (Array.isArray(value)) {
    for (const item of value) walkCheck(item, file, depth + 1)
    return
  }
  for (const key of Object.keys(value as Record<string, unknown>)) {
    if (FORBIDDEN_KEYS.has(key)) throw new Error(`${file}: unexpected field.`)
    walkCheck((value as Record<string, unknown>)[key], file, depth + 1)
  }
}

function parseOne(file: string, raw: string | unknown): unknown {
  if (typeof raw === 'string') {
    if (raw.length > MAX_TEMPLATE_FILE_BYTES) throw new Error(`${file}: maximum file size is 1 MiB.`)
    try {
      const parsed = JSON.parse(raw, (k, v) => {
        if (FORBIDDEN_KEYS.has(k)) throw new Error(`${file}: unexpected field.`)
        checkPrimitive(v, file)
        return v
      })
      walkCheck(parsed, file)
      return parsed
    } catch (err) {
      if (err instanceof Error && err.message.startsWith(`${file}:`)) throw err
      throw new Error(`${file}: invalid JSON (${err instanceof Error ? err.message : String(err)}).`)
    }
  }
  let encoded: string
  try {
    encoded = JSON.stringify(raw)
  } catch {
    throw new Error(`${file}: value is not JSON-compatible.`)
  }
  if (encoded === undefined) throw new Error(`${file}: value is not JSON-compatible.`)
  if (encoded.length > MAX_TEMPLATE_FILE_BYTES) throw new Error(`${file}: maximum file size is 1 MiB.`)
  walkCheck(raw, file)
  try {
    return structuredClone(raw)
  } catch {
    throw new Error(`${file}: value is not JSON-compatible.`)
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function assertFileName(file: string, role: AirportTemplateFileRole): string {
  if (!FILE_KEY_RE.test(file) || file.includes('..') || file.includes('\\')) {
    throw new Error(`Invalid template file reference for ${role}: "${file}".`)
  }
  const canonical = AIRPORT_TEMPLATE_FILE_PATHS[role]
  if (file !== canonical) {
    throw new Error(
      `Invalid template file reference for ${role}: "${file}" (expected canonical path "${canonical}").`,
    )
  }
  return file
}

export function resolveTemplateFiles(files: AirportTemplateFiles): Record<string, unknown> {
  if (!isRecord(files)) throw new Error('Airport template must be a file map.')
  const names = Object.keys(files)
  if (names.length > MAX_TEMPLATE_FILES) throw new Error(`Airport template has too many files (max ${MAX_TEMPLATE_FILES}).`)
  let total = 0
  const parsed: Record<string, unknown> = {}
  for (const name of names) {
    if (!FILE_KEY_RE.test(name) || name.includes('..') || name.includes('\\')) {
      throw new Error(`Invalid template filename: "${name}".`)
    }
    const raw = files[name]
    const size = typeof raw === 'string' ? raw.length : (() => {
      try {
        return JSON.stringify(raw)?.length ?? 0
      } catch {
        return MAX_TEMPLATE_FILE_BYTES + 1
      }
    })()
    if (size > MAX_TEMPLATE_FILE_BYTES) throw new Error(`${name}: maximum file size is 1 MiB.`)
    total += size
    if (total > MAX_TEMPLATE_TOTAL_BYTES) throw new Error('Airport template exceeds 2 MiB total.')
    parsed[name] = parseOne(name, raw)
  }
  return parsed
}

function unwrapInput(input: AirportTemplateFiles | AirportTemplateBundle): AirportTemplateFiles {
  if (
    isRecord(input) &&
    !(AIRPORT_TEMPLATE_MANIFEST_FILE in input) &&
    'files' in input &&
    isRecord(input.files) &&
    Object.keys(input).length === 1
  ) {
    return input.files as AirportTemplateFiles
  }
  return input as AirportTemplateFiles
}

export function parseAirportTemplate(input: AirportTemplateFiles | AirportTemplateBundle): AirportTemplatePack {
  const files = resolveTemplateFiles(unwrapInput(input))
  if (!(AIRPORT_TEMPLATE_MANIFEST_FILE in files)) throw new Error('Missing airport.json template manifest.')
  const manifestRaw = files[AIRPORT_TEMPLATE_MANIFEST_FILE]
  if (!isRecord(manifestRaw)) throw new Error('airport.json must contain a manifest object.')
  if (manifestRaw.templateVersion !== 1) throw new Error('Unsupported airport templateVersion (expected 1).')
  const filesMap = manifestRaw.files
  if (!isRecord(filesMap)) throw new Error('airport.json is missing a files manifest.')
  for (const role of Object.keys(filesMap)) {
    if (!Object.prototype.hasOwnProperty.call(AIRPORT_TEMPLATE_FILE_PATHS, role)) {
      throw new Error(`Unknown template file role "${role}" in airport.json files.`)
    }
  }
  for (const role of ['runways', 'graph'] as const) {
    if (typeof filesMap[role] !== 'string') throw new Error(`airport.json files.${role} must name a JSON shard.`)
  }
  const manifest = manifestRaw as unknown as AirportTemplateManifest

  const read = (role: AirportTemplateFileRole): unknown => {
    const name = filesMap[role]
    if (typeof name !== 'string') return undefined
    const safe = assertFileName(name, role)
    if (!(safe in files)) throw new Error(`Missing template file: ${safe}`)
    return files[safe]
  }

  const requireRecord = (role: string, value: unknown): Record<string, unknown> => {
    if (!isRecord(value)) throw new Error(`${role} shard must contain a JSON object.`)
    return value
  }

  const runways = requireRecord('runways', read('runways'))
  const graph = requireRecord('graph', read('graph'))
  const airside = read('airside')
  const landside = read('landside')
  const visuals = read('visuals')
  const procedures = read('procedures')
  const traffic = read('traffic')
  const routes = read('routes')

  const optionalRecord = (role: string, value: unknown): Record<string, unknown> | undefined => {
    if (value === undefined) return undefined
    return requireRecord(role, value)
  }

  return {
    manifest,
    runways: runways as unknown as AirportTemplatePack['runways'],
    graph: graph as unknown as AirportTemplatePack['graph'],
    ...(airside !== undefined ? { airside: optionalRecord('airside', airside) as unknown as AirportTemplatePack['airside'] } : {}),
    ...(landside !== undefined ? { landside: optionalRecord('landside', landside) as unknown as AirportTemplatePack['landside'] } : {}),
    ...(visuals !== undefined ? { visuals: optionalRecord('visuals', visuals) as unknown as AirportTemplatePack['visuals'] } : {}),
    ...(procedures !== undefined ? { procedures: optionalRecord('procedures', procedures) as unknown as AirportTemplatePack['procedures'] } : {}),
    ...(traffic !== undefined ? { traffic: optionalRecord('traffic', traffic) as unknown as AirportTemplatePack['traffic'] } : {}),
    ...(routes !== undefined ? { routes: optionalRecord('routes', routes) as unknown as AirportTemplatePack['routes'] } : {}),
  }
}
