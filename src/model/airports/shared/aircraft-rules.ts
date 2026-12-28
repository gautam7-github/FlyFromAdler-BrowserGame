/** Shared aircraft classification helpers (airport-agnostic). */

export const HELI_TYPES = new Set(['H135', 'AW139', 'S92'])
const SMALL_JET_TYPES = new Set(['C172', 'C510', 'C56X', 'AT76', 'DH8D', 'CRJ9', 'E75L', 'E190'])

export function isHeliType(type: string): boolean {
  return HELI_TYPES.has(type.toUpperCase())
}

export function preferredStandSizeFor(type: string, isHeavy: boolean): 'SMALL' | 'MEDIUM' | 'LARGE' | 'HELI' {
  const t = type.toUpperCase()
  if (isHeliType(t)) return 'HELI'
  if (isHeavy) return 'LARGE'
  if (SMALL_JET_TYPES.has(t)) return 'SMALL'
  return 'MEDIUM'
}
