/**
 * Dedicated deterministic flight path tracing & storage engine.
 * Captures every aircraft's full trajectory from FIRST CONTACT onward,
 * always preserving index 0 (first contact), phase transitions, and the live point.
 * 100% DOM-free and deterministic (no Math.random, Date.now, or browser globals).
 */
import type { Aircraft, Phase } from '../types'

export interface TraceSample {
  x: number
  y: number
  z: number
  t: number
  gs: number
  ias: number
  distance: number
  phase: Phase
  isPhaseChange?: boolean
}

export interface FlightTrace {
  id: string
  callsign: string
  firstContactAt: number
  firstContactDistance: number
  lastUpdatedAt: number
  samples: TraceSample[]
}

export interface FlightTraceSnapshot {
  lastTime: number
  traces: FlightTrace[]
}

export interface FlightTraceEngine {
  /** Records current positions for all active aircraft; resets on rewind/new shift. */
  sync(aircraft: readonly Aircraft[], simTime: number): void
  /** Returns the full recorded trace for an aircraft ID, if present. */
  get(aircraftId: string): FlightTrace | undefined
  /** Returns all recorded flight traces (read-only view). */
  all(): FlightTrace[]
  /** Clears all stored traces (e.g. new shift). */
  clear(): void
  /** Serializes trace storage for save/replay. */
  snapshot(): FlightTraceSnapshot
  /** Restores previously serialized traces. */
  hydrate(snap: FlightTraceSnapshot): void
}

const MAX_SAMPLES_PER_FLIGHT = 240
const MIN_MOVE_M = 40
const MIN_ALT_M = 12
const MIN_INTERVAL_S = 1.0

function compactSamples(samples: TraceSample[], maxLen: number): TraceSample[] {
  if (samples.length <= maxLen) return samples
  // Preserve index 0 (FIRST CONTACT), last point, and phase-change markers.
  const first = samples[0]
  const last = samples[samples.length - 1]
  const middle = samples.slice(1, -1)
  const kept: TraceSample[] = []
  for (let i = 0; i < middle.length; i++) {
    if (middle[i].isPhaseChange || i % 2 === 0) kept.push(middle[i])
  }
  const result = [first, ...kept, last]
  if (result.length <= maxLen) return result
  // Hard fallback stride if a single flight accumulates extreme phase toggles.
  const out: TraceSample[] = [first]
  const stride = (result.length - 2) / (maxLen - 2)
  for (let k = 0; k < maxLen - 2; k++) {
    out.push(result[1 + Math.floor(k * stride)])
  }
  out.push(last)
  return out
}

export function createFlightTraceEngine(maxSamples = MAX_SAMPLES_PER_FLIGHT): FlightTraceEngine {
  const byId = new Map<string, FlightTrace>()
  let lastTime = -1

  function sampleOf(a: Aircraft, simTime: number, isPhaseChange: boolean): TraceSample {
    return {
      x: a.x,
      y: a.y,
      z: a.z,
      t: simTime,
      gs: a.gs,
      ias: a.ias,
      distance: a.distance,
      phase: a.state,
      ...(isPhaseChange ? { isPhaseChange: true } : {}),
    }
  }

  function sync(aircraft: readonly Aircraft[], simTime: number) {
    // Rewind or fresh shift detected: discard future-stale traces cleanly.
    if (simTime < lastTime - 0.5) {
      byId.clear()
    }
    lastTime = simTime

    for (let i = 0; i < aircraft.length; i++) {
      const a = aircraft[i]
      if (!a || !a.id) continue
      const existing = byId.get(a.id)

      if (!existing) {
        const samples: TraceSample[] = []
        // Seed earlier recorded engine history points if already airborne before first sync.
        if (a.history && a.history.length > 0) {
          for (let h = 0; h < a.history.length; h++) {
            const pt = a.history[h]
            if (Math.hypot(pt.x - a.x, pt.y - a.y) < 1) continue
            samples.push({
              x: pt.x,
              y: pt.y,
              z: a.z,
              t: a.spawned ?? simTime,
              gs: a.gs,
              ias: a.ias,
              distance: a.distance,
              phase: a.state,
            })
          }
        }
        samples.push(sampleOf(a, simTime, true))
        byId.set(a.id, {
          id: a.id,
          callsign: a.callsign,
          firstContactAt: a.spawned ?? simTime,
          firstContactDistance: a.distance,
          lastUpdatedAt: simTime,
          samples: compactSamples(samples, maxSamples),
        })
        continue
      }

      if (existing.callsign !== a.callsign) existing.callsign = a.callsign
      const prev = existing.samples[existing.samples.length - 1]
      const phaseChanged = prev.phase !== a.state
      const moved = Math.hypot(a.x - prev.x, a.y - prev.y)
      const altChanged = Math.abs(a.z - prev.z)
      const dt = simTime - prev.t

      if (!phaseChanged && dt < MIN_INTERVAL_S) continue
      if (!phaseChanged && moved < MIN_MOVE_M && altChanged < MIN_ALT_M) continue

      existing.samples.push(sampleOf(a, simTime, phaseChanged))
      existing.lastUpdatedAt = simTime
      if (existing.samples.length > maxSamples) {
        existing.samples = compactSamples(existing.samples, maxSamples)
      }
    }
  }

  return {
    sync,
    get: (aircraftId: string) => byId.get(aircraftId),
    all: () => [...byId.values()],
    clear: () => {
      byId.clear()
      lastTime = -1
    },
    snapshot: () => ({
      lastTime,
      traces: [...byId.values()].map(tr => ({ ...tr, samples: tr.samples.slice() })),
    }),
    hydrate: (snap: FlightTraceSnapshot) => {
      byId.clear()
      lastTime = snap.lastTime ?? -1
      for (const tr of snap.traces ?? []) {
        byId.set(tr.id, { ...tr, samples: compactSamples(tr.samples.slice(), maxSamples) })
      }
    },
  }
}

export function getAirlineTailDataUri(
  getRaw: (key: string) => string | undefined,
  icaoOrCallsign: string,
): string | undefined {
  const code = icaoOrCallsign.slice(0, 3).toLowerCase()
  const raw = getRaw(`airlines/tail-${code}`)
  if (!raw) return undefined
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(raw)}`
}
