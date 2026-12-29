import type { Difficulty, Mode, Preset } from '../model/types'

export type UrlView = 'airport' | 'radar' | 'weather'
export type UrlDeskScope = 'BOTH' | 'TWR' | 'GND'
export type UrlDockTab = 'control' | 'radio' | 'timetable' | 'match'
export type UrlMobileTab = 'field' | 'panels' | 'strips' | 'timetable' | 'radio' | 'radar'
export type UrlDetailTab = 'approach' | 'vectors' | 'console'
export type UrlStripFilter = 'ALL' | 'NEEDS' | 'ARR' | 'DEP' | 'GND'
export type UrlTimetableKind = 'ALL' | 'arrival' | 'departure'
export type UrlTimetableWindow = 'NOW' | '15' | '60' | 'ALL'
export type UrlTimetableMilestone = 'STAND' | 'RUNWAY'
export type UrlTimetableSortDir = 'asc' | 'desc'
export type UrlTimetableSortField =
  | 'flight'
  | 'airline'
  | 'movement'
  | 'type'
  | 'route'
  | 'stand'
  | 'runway'
  | 'scheduledRaw'
  | 'estimated'
  | 'actual'
  | 'delta'
  | 'status'
  | 'reason'
export interface UrlTimetableSort {
  field: UrlTimetableSortField
  dir: UrlTimetableSortDir
}
export type UrlRadioChannel = 'TWR' | 'ALL' | 'RAMP'

export interface UrlState {
  // Launch setup
  mode?: Mode
  dur?: 15 | 30 | 60
  diff?: Difficulty
  wx?: Preset
  seed?: string
  night?: boolean
  emg?: boolean
  maint?: boolean
  traffic?: number
  // Game workspace (ephemeral `selected` flight ID is intentionally excluded)
  view?: UrlView
  desk?: UrlDeskScope
  dock?: UrlDockTab
  mtab?: UrlMobileTab
  dtab?: UrlDetailTab
  sf?: UrlStripFilter
  sq?: string
  ramp?: boolean
  tk?: UrlTimetableKind
  tw?: UrlTimetableWindow
  tm?: UrlTimetableMilestone
  tz?: boolean
  tq?: string
  tl?: boolean
  tsort?: UrlTimetableSort
  tp?: number // 1-based page index (>= 1)
  ch?: UrlRadioChannel
}

export type UrlStateKey = keyof UrlState
export type UrlStatePatch = { [K in UrlStateKey]?: UrlState[K] | null }

export interface UrlLocationLike {
  search: string
  pathname?: string
  hash?: string
}

export interface UrlHistoryLike {
  replaceState: (data: unknown, unused: string, url?: string | URL | null) => void
}

export interface WriteUrlStateOptions {
  /** Override current query string instead of reading `window.location.search`. */
  search?: string
  /** Omit keys whose value matches `URL_STATE_DEFAULTS` (default: true). */
  omitDefaults?: boolean
  /** Optional location override (useful for tests/SSR). */
  location?: UrlLocationLike
  /** Optional history override (useful for tests/SSR). */
  history?: UrlHistoryLike
}

export interface UrlStateDebouncer {
  schedule: (fn: () => void) => void
  flush: () => void
  cancel: () => void
}

export const URL_QUERY_DEBOUNCE_MS = 200

export const URL_STATE_DEFAULTS: Readonly<Required<Omit<UrlState, 'seed' | 'sq' | 'tq'>> & { seed: string; sq: string; tq: string }> = {
  mode: 'shift',
  dur: 15,
  diff: 'practice',
  wx: 'calm',
  seed: '',
  night: false,
  emg: false,
  maint: false,
  traffic: 0.6,
  view: 'airport',
  desk: 'BOTH',
  dock: 'control',
  mtab: 'field',
  dtab: 'vectors',
  sf: 'NEEDS',
  sq: '',
  ramp: false,
  tk: 'ALL',
  tw: '60',
  tm: 'STAND',
  tz: false,
  tq: '',
  tl: true,
  tsort: { field: 'scheduledRaw', dir: 'asc' },
  tp: 1,
  ch: 'TWR',
}

const MODES: readonly Mode[] = ['shift', 'endless', 'sandbox']
const DURS: readonly (15 | 30 | 60)[] = [15, 30, 60]
const DIFFS: readonly Difficulty[] = ['practice', 'ranked', 'hardcore']
const PRESETS: readonly Preset[] = ['calm', 'crosswind', 'front', 'fog']
const VIEWS: readonly UrlView[] = ['airport', 'radar', 'weather']
const DESKS: readonly UrlDeskScope[] = ['BOTH', 'TWR', 'GND']
const DOCKS: readonly UrlDockTab[] = ['control', 'radio', 'timetable', 'match']
const MTABS: readonly UrlMobileTab[] = ['field', 'panels', 'strips', 'timetable', 'radio', 'radar']
const DTABS: readonly UrlDetailTab[] = ['approach', 'vectors', 'console']
const STRIP_FILTERS: readonly UrlStripFilter[] = ['ALL', 'NEEDS', 'ARR', 'DEP', 'GND']
const TT_KINDS: readonly UrlTimetableKind[] = ['ALL', 'arrival', 'departure']
const TT_WINDOWS: readonly UrlTimetableWindow[] = ['NOW', '15', '60', 'ALL']
const TT_MILESTONES: readonly UrlTimetableMilestone[] = ['STAND', 'RUNWAY']
const TT_SORT_FIELDS: readonly UrlTimetableSortField[] = [
  'flight',
  'airline',
  'movement',
  'type',
  'route',
  'stand',
  'runway',
  'scheduledRaw',
  'estimated',
  'actual',
  'delta',
  'status',
  'reason',
]
const RADIO_CHANNELS: readonly UrlRadioChannel[] = ['TWR', 'ALL', 'RAMP']

const SEED_PATTERN = /^[A-Za-z0-9_-]{1,32}$/
const DECIMAL_PATTERN = /^\d+(?:\.\d+)?$/
const INT_PATTERN = /^\d+$/
const MAX_QUERY_LEN = 64

export const URL_STATE_KEYS: readonly UrlStateKey[] = [
  'mode',
  'dur',
  'diff',
  'wx',
  'seed',
  'night',
  'emg',
  'maint',
  'traffic',
  'view',
  'desk',
  'dock',
  'mtab',
  'dtab',
  'sf',
  'sq',
  'ramp',
  'tk',
  'tw',
  'tm',
  'tz',
  'tq',
  'tl',
  'tsort',
  'tp',
  'ch',
]

function parseEnum<T extends string>(raw: string | undefined, allowed: readonly T[]): T | undefined {
  if (raw === undefined) return undefined
  return (allowed as readonly string[]).includes(raw) ? (raw as T) : undefined
}

function parseBool(raw: string | undefined): boolean | undefined {
  if (raw === '1' || raw === 'true') return true
  if (raw === '0' || raw === 'false') return false
  return undefined
}

function parseDur(raw: string | undefined): 15 | 30 | 60 | undefined {
  if (raw === undefined || !INT_PATTERN.test(raw)) return undefined
  const num = Number(raw)
  return (DURS as readonly number[]).includes(num) ? (num as 15 | 30 | 60) : undefined
}

function parseTraffic(raw: string | undefined): number | undefined {
  if (raw === undefined || !DECIMAL_PATTERN.test(raw)) return undefined
  const num = Number(raw)
  if (!Number.isFinite(num) || num < 0 || num > 2) return undefined
  return num
}

function parseSeed(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  return SEED_PATTERN.test(trimmed) ? trimmed : undefined
}

function parseQueryText(raw: string | undefined): string | undefined {
  if (raw === undefined) return undefined
  const trimmed = raw.trim()
  if (!trimmed || trimmed.length > MAX_QUERY_LEN) return undefined
  return trimmed
}

function parsePage(raw: string | undefined): number | undefined {
  if (raw === undefined || !INT_PATTERN.test(raw)) return undefined
  const num = Number(raw)
  if (!Number.isInteger(num) || num < 1 || num > 999) return undefined
  return num
}

function parseSort(raw: string | undefined): UrlTimetableSort | undefined {
  if (raw === undefined) return undefined
  const parts = raw.split(':')
  if (parts.length !== 2) return undefined
  const [field, dir] = parts
  if (!(TT_SORT_FIELDS as readonly string[]).includes(field)) return undefined
  if (dir !== 'asc' && dir !== 'desc') return undefined
  return { field: field as UrlTimetableSortField, dir }
}

interface RawEntry {
  key: string
  value: string
  bare: boolean
}

function parseRawEntries(search: string): RawEntry[] {
  const clean = search.startsWith('?') ? search.slice(1) : search
  if (!clean) return []
  const out: RawEntry[] = []
  for (const part of clean.split('&')) {
    if (!part) continue
    const eq = part.indexOf('=')
    try {
      if (eq < 0) {
        out.push({ key: decodeURIComponent(part.replaceAll('+', ' ')), value: '', bare: true })
      } else {
        out.push({
          key: decodeURIComponent(part.slice(0, eq).replaceAll('+', ' ')),
          value: decodeURIComponent(part.slice(eq + 1).replaceAll('+', ' ')),
          bare: false,
        })
      }
    } catch {
      // Skip malformed percent-encoding without throwing.
    }
  }
  return out
}

function serializeRawEntries(entries: RawEntry[]): string {
  if (!entries.length) return ''
  return (
    '?' +
    entries
      .map(e => (e.bare ? encodeURIComponent(e.key) : `${encodeURIComponent(e.key)}=${encodeURIComponent(e.value)}`))
      .join('&')
  )
}

function firstValueMap(search: string): Map<string, string> {
  const map = new Map<string, string>()
  for (const entry of parseRawEntries(search)) {
    if (!map.has(entry.key)) map.set(entry.key, entry.value)
  }
  return map
}

function encodeValue<K extends UrlStateKey>(key: K, value: UrlState[K] | null | undefined): string | undefined {
  if (value === undefined || value === null) return undefined
  switch (key) {
    case 'mode':
      return parseEnum(String(value), MODES)
    case 'dur':
      return parseDur(String(value))?.toString()
    case 'diff':
      return parseEnum(String(value), DIFFS)
    case 'wx':
      return parseEnum(String(value), PRESETS)
    case 'seed':
      return parseSeed(String(value))
    case 'night':
    case 'emg':
    case 'maint':
    case 'ramp':
    case 'tz':
    case 'tl':
      return typeof value === 'boolean' ? (value ? '1' : '0') : undefined
    case 'traffic': {
      if (typeof value !== 'number' || !Number.isFinite(value) || value < 0 || value > 2) return undefined
      return String(Math.round(value * 100) / 100)
    }
    case 'view':
      return parseEnum(String(value), VIEWS)
    case 'desk':
      return parseEnum(String(value), DESKS)
    case 'dock':
      return parseEnum(String(value), DOCKS)
    case 'mtab':
      return parseEnum(String(value), MTABS)
    case 'dtab':
      return parseEnum(String(value), DTABS)
    case 'sf':
      return parseEnum(String(value), STRIP_FILTERS)
    case 'sq':
    case 'tq':
      return parseQueryText(String(value))
    case 'tk':
      return parseEnum(String(value), TT_KINDS)
    case 'tw':
      return parseEnum(String(value), TT_WINDOWS)
    case 'tm':
      return parseEnum(String(value), TT_MILESTONES)
    case 'tsort': {
      if (typeof value !== 'object') return undefined
      const s = value as UrlTimetableSort
      if (!(TT_SORT_FIELDS as readonly string[]).includes(s.field)) return undefined
      if (s.dir !== 'asc' && s.dir !== 'desc') return undefined
      return `${s.field}:${s.dir}`
    }
    case 'tp':
      return typeof value === 'number' && Number.isInteger(value) && value >= 1 && value <= 999 ? String(value) : undefined
    case 'ch':
      return parseEnum(String(value), RADIO_CHANNELS)
  }
}

function isDefaultValue<K extends UrlStateKey>(key: K, value: UrlState[K] | null | undefined): boolean {
  if (value === undefined || value === null) return true
  if (key === 'seed' || key === 'sq' || key === 'tq') return typeof value === 'string' && value.trim() === ''
  if (key === 'tsort') {
    const s = value as UrlTimetableSort
    return s.field === URL_STATE_DEFAULTS.tsort.field && s.dir === URL_STATE_DEFAULTS.tsort.dir
  }
  return value === URL_STATE_DEFAULTS[key]
}

/** Parse only allowlisted query parameters; invalid values fall back to `undefined` per field. */
export function readUrlState(search: string): UrlState {
  const m = firstValueMap(search)
  const out: UrlState = {}

  const assign = <K extends UrlStateKey>(key: K, val: UrlState[K] | undefined) => {
    if (val !== undefined) out[key] = val
  }

  assign('mode', parseEnum(m.get('mode'), MODES))
  assign('dur', parseDur(m.get('dur')))
  assign('diff', parseEnum(m.get('diff'), DIFFS))
  assign('wx', parseEnum(m.get('wx'), PRESETS))
  assign('seed', parseSeed(m.get('seed')))
  assign('night', parseBool(m.get('night')))
  assign('emg', parseBool(m.get('emg')))
  assign('maint', parseBool(m.get('maint')))
  assign('traffic', parseTraffic(m.get('traffic')))

  assign('view', parseEnum(m.get('view'), VIEWS))
  assign('desk', parseEnum(m.get('desk'), DESKS))
  assign('dock', parseEnum(m.get('dock'), DOCKS))
  assign('mtab', parseEnum(m.get('mtab'), MTABS))
  const rawDtab = m.get('dtab')
  assign('dtab', rawDtab === 'terminal' ? 'console' : parseEnum(rawDtab, DTABS))
  assign('sf', parseEnum(m.get('sf'), STRIP_FILTERS))
  assign('sq', parseQueryText(m.get('sq')))
  assign('ramp', parseBool(m.get('ramp')))
  assign('tk', parseEnum(m.get('tk'), TT_KINDS))
  assign('tw', parseEnum(m.get('tw'), TT_WINDOWS))
  assign('tm', parseEnum(m.get('tm'), TT_MILESTONES))
  assign('tz', parseBool(m.get('tz')))
  assign('tq', parseQueryText(m.get('tq')))
  assign('tl', parseBool(m.get('tl')))
  assign('tsort', parseSort(m.get('tsort')))
  assign('tp', parsePage(m.get('tp')))
  assign('ch', parseEnum(m.get('ch'), RADIO_CHANNELS))

  return out
}

/**
 * Pure query-string patcher. Preserves unrelated parameters (such as `?performance`)
 * verbatim including bare flags without `=`.
 */
export function buildUrlSearch(
  currentSearch: string,
  patch: UrlStatePatch,
  opts: { omitDefaults?: boolean } = {},
): string {
  const omitDefaults = opts.omitDefaults ?? true
  const entries = parseRawEntries(currentSearch)
  const touchedKeys = new Set<string>()
  const nextValues = new Map<string, string>()

  for (const key of URL_STATE_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(patch, key)) continue
    touchedKeys.add(key)
    const raw = patch[key]
    if (raw === undefined || raw === null) continue
    if (omitDefaults && isDefaultValue(key, raw)) continue
    const encoded = encodeValue(key, raw)
    if (encoded !== undefined) nextValues.set(key, encoded)
  }

  const out: RawEntry[] = []
  const placed = new Set<string>()
  for (const entry of entries) {
    if (!touchedKeys.has(entry.key)) {
      out.push(entry)
      continue
    }
    if (placed.has(entry.key)) continue
    const val = nextValues.get(entry.key)
    if (val !== undefined) {
      out.push({ key: entry.key, value: val, bare: false })
      placed.add(entry.key)
    }
  }
  for (const key of URL_STATE_KEYS) {
    if (!touchedKeys.has(key) || placed.has(key)) continue
    const val = nextValues.get(key)
    if (val !== undefined) out.push({ key, value: val, bare: false })
  }
  return serializeRawEntries(out)
}

/**
 * Merge `patch` into the URL query string via `history.replaceState` when available.
 * Safe to call in non-DOM environments when `search` is supplied.
 */
export function writeUrlState(patch: UrlStatePatch, opts: WriteUrlStateOptions = {}): string {
  const loc = opts.location ?? (typeof window !== 'undefined' ? window.location : undefined)
  const hist = opts.history ?? (typeof window !== 'undefined' ? window.history : undefined)
  const currentSearch = opts.search ?? loc?.search ?? ''
  const nextSearch = buildUrlSearch(currentSearch, patch, { omitDefaults: opts.omitDefaults })
  if (hist && loc && nextSearch !== currentSearch) {
    const pathname = loc.pathname ?? ''
    const hash = loc.hash ?? ''
    hist.replaceState(null, '', `${pathname}${nextSearch}${hash}`)
  }
  return nextSearch
}

/** Trailing-edge debouncer for text query URL sync (default 200 ms). */
export function createUrlStateDebouncer(delayMs = URL_QUERY_DEBOUNCE_MS): UrlStateDebouncer {
  let timer: ReturnType<typeof setTimeout> | null = null
  let pending: (() => void) | null = null

  const cancel = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    pending = null
  }

  const flush = () => {
    if (timer !== null) {
      clearTimeout(timer)
      timer = null
    }
    const fn = pending
    pending = null
    if (fn) fn()
  }

  const schedule = (fn: () => void) => {
    if (timer !== null) clearTimeout(timer)
    pending = fn
    timer = setTimeout(flush, delayMs)
  }

  return { schedule, flush, cancel }
}
