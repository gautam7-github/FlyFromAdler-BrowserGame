import type { GraphEdge, GraphNode } from '../../types'

/** Deterministic FNV-1a 32-bit hash exported as 8-hex string for layout/save pinning. */
export function fnv1aHex(input: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i)
    h = Math.imul(h, 0x01000193)
  }
  return (h >>> 0).toString(16).padStart(8, '0')
}

/** Canonical airport layout hash projection shared by built-in and template airports. */
export function computeLayoutHash(schemaVersion: string, nodes: GraphNode[], edges: GraphEdge[]): string {
  return fnv1aHex(
    JSON.stringify({
      schema: schemaVersion,
      n: nodes.map(n => [n.id, n.x, n.y, n.kind]),
      e: edges.map(e => [e.id, e.source, e.target, e.length]),
    }),
  )
}
