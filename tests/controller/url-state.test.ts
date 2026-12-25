import { describe, expect, it, vi } from 'vitest'
import {
  buildUrlSearch,
  createUrlStateDebouncer,
  readUrlState,
  URL_QUERY_DEBOUNCE_MS,
  URL_STATE_DEFAULTS,
  writeUrlState,
  type UrlState,
} from '../../src/controller/urlState'

describe('urlState codec', () => {
  it('round-trips every allowlisted launch and game key', () => {
    const patch: UrlState = {
      mode: 'endless',
      dur: 60,
      diff: 'hardcore',
      wx: 'fog',
      seed: 'ALDER42',
      night: true,
      emg: true,
      maint: true,
      traffic: 1.5,
      view: 'radar',
      desk: 'GND',
      dock: 'timetable',
      mtab: 'radio',
      dtab: 'approach',
      sf: 'ARR',
      sq: 'BAW 42',
      ramp: true,
      tk: 'departure',
      tw: 'NOW',
      tm: 'RUNWAY',
      tz: true,
      tq: 'gate 4',
      tl: false,
      tsort: { field: 'delta', dir: 'desc' },
      tp: 3,
      ch: 'RAMP',
    }
    const search = buildUrlSearch('', patch)
    expect(readUrlState(search)).toEqual(patch)
  })

  it('rejects malformed values per field while preserving valid neighbors', () => {
    const parsed = readUrlState(
      '?mode=career&dur=45&diff=easy&wx=tornado&seed=bad!seed&night=maybe&emg=2&maint=yes&traffic=2.5' +
        '&view=orbit&desk=CTR&dock=notes&mtab=times&dtab=ops&sf=HOLD&sq=&ramp=nope' +
        '&tk=cargo&tw=99&tm=GATE&tz=x&tq=' +
        'a'.repeat(65) +
        '&tl=nah&tsort=delta:sideways&tp=0&ch=DEL&selected=FLIGHT_1',
    )
    expect(parsed).toEqual({})

    const mixed = readUrlState('?view=foo&dur=999&wx=fog&tp=2&traffic=0.75&selected=ABC123')
    expect(mixed).toEqual({ wx: 'fog', tp: 2, traffic: 0.75 })
    expect(Object.hasOwn(mixed, 'selected')).toBe(false)
  })

  it('rejects non-strict numeric strings and bad percent-encoding', () => {
    expect(readUrlState('?traffic=1e2&dur=30px&tp=2.5&seed=%E0%A4%A')).toEqual({})
  })

  it('preserves unrelated params such as bare ?performance and omits defaults', () => {
    const next = buildUrlSearch('?performance&custom=keep%20me&wx=fog', {
      mode: URL_STATE_DEFAULTS.mode,
      dur: URL_STATE_DEFAULTS.dur,
      wx: 'calm',
      dock: 'radio',
      tp: 1,
      sq: '   ',
      tq: '',
      tsort: { field: 'scheduledRaw', dir: 'asc' },
    })
    expect(next).toBe('?performance&custom=keep%20me&dock=radio')
    expect(readUrlState(next)).toEqual({ dock: 'radio' })
  })

  it('never writes ephemeral selected flight IDs even when passed dynamically', () => {
    const search = buildUrlSearch('?performance', {
      dock: 'timetable',
      ...({ selected: 'TNG42A' } as Record<string, unknown>),
    })
    expect(search).toBe('?performance&dock=timetable')
  })

  it('removes keys patched to null and supports writeUrlState with injected location/history', () => {
    const replaceState = vi.fn()
    const next = writeUrlState(
      { wx: null, ch: 'ALL' },
      {
        location: { search: '?performance&wx=fog&ch=RAMP', pathname: '/play', hash: '#map' },
        history: { replaceState },
      },
    )
    expect(next).toBe('?performance&ch=ALL')
    expect(replaceState).toHaveBeenCalledTimes(1)
    expect(replaceState).toHaveBeenCalledWith(null, '', '/play?performance&ch=ALL#map')
  })

  it('supports omitDefaults: false when explicit default serialization is requested', () => {
    const next = buildUrlSearch('', { mode: 'shift', tp: 1 }, { omitDefaults: false })
    expect(next).toBe('?mode=shift&tp=1')
  })

  it('debounces rapid text query updates with 200 ms default delay', () => {
    vi.useFakeTimers()
    try {
      expect(URL_QUERY_DEBOUNCE_MS).toBe(200)
      const calls: string[] = []
      const debouncer = createUrlStateDebouncer()
      debouncer.schedule(() => calls.push('B'))
      vi.advanceTimersByTime(100)
      debouncer.schedule(() => calls.push('BA'))
      vi.advanceTimersByTime(199)
      expect(calls).toEqual([])
      vi.advanceTimersByTime(1)
      expect(calls).toEqual(['BA'])

      debouncer.schedule(() => calls.push('CANCEL'))
      debouncer.cancel()
      vi.advanceTimersByTime(500)
      expect(calls).toEqual(['BA'])

      debouncer.schedule(() => calls.push('FLUSH'))
      debouncer.flush()
      expect(calls).toEqual(['BA', 'FLUSH'])
    } finally {
      vi.useRealTimers()
    }
  })
})
