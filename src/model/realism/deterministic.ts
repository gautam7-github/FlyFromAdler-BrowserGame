/**
 * Deterministic hashing & PRNG utilities for DOM-free airport operations simulation.
 */

export function fnv1a32(input: string): number {
  let hash = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i)
    hash = Math.imul(hash, 0x01000193)
  }
  return hash >>> 0
}

export function deterministicUnit(seed: string): number {
  return fnv1a32(seed) / 0x100000000
}

export function deterministicOctalSquawk(seed: string): string {
  let h = fnv1a32(seed)
  let out = ''
  for (let i = 0; i < 4; i++) {
    out += String(h & 7)
    h >>>= 3
  }
  return out
}
