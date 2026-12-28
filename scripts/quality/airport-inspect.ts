#!/usr/bin/env node
/**
 * Compact declarative airport inspector for registered airport modules.
 * Replaces reading large map files or raw airport data blobs.
 *
 * Usage:
 *   npm run airport -- ADLER
 *   npm run airport -- ADLER --runways
 *   npm run airport -- ADLER --stands
 *   npm run airport -- ADLER --node A04
 *   Flags: --runways, --stands, --holds, --node <id>, --json
 */

import { getAirport, hasAirport, listAirports } from '../../src/model/airports'

const args = process.argv.slice(2)
const jsonMode = args.includes('--json')
const showRunways = args.includes('--runways')
const showStands = args.includes('--stands')
const showHolds = args.includes('--holds')
const nodeIdx = args.indexOf('--node')
const nodeQuery = nodeIdx >= 0 ? args[nodeIdx + 1] : null
const idArg = args.find((a, i) => !a.startsWith('--') && (nodeIdx < 0 || i !== nodeIdx + 1))

if (idArg && !hasAirport(idArg)) {
  const registered = listAirports().map(a => a.meta.id).join(', ')
  console.error(`Airport "${idArg}" not registered (available: ${registered}).`)
  process.exit(1)
}

const mod = getAirport(idArg)
const data = mod.data
const ends = data.strips.flat()
const nodes = data.graph.nodes
const edges = data.graph.edges
const stands = nodes.filter(n => n.kind === 'STAND' || n.kind === 'REMOTE_BAY' || n.helipad)
const holds = nodes.filter(n => n.kind === 'HOLD' || n.hold)

if (nodeQuery) {
  const target = nodes.find(n => n.id.toLowerCase() === nodeQuery.toLowerCase())
  if (!target) {
    console.error(`Node "${nodeQuery}" not found in ${data.id}.`)
    process.exit(1)
  }
  const outEdges = edges.filter(e => e.source === target.id)
  const inEdges = edges.filter(e => e.target === target.id)
  if (jsonMode) {
    console.log(JSON.stringify({ airport: data.id, node: target, outEdges, inEdges }, null, 2))
    process.exit(0)
  }
  console.log(`${data.id} NODE ${target.id} (${target.kind})  x:${target.x.toFixed(1)} y:${target.y.toFixed(1)}`)
  const meta = [
    target.terminal ? `term:${target.terminal}` : '',
    target.maxCode ? `code:${target.maxCode}` : '',
    target.bridges !== undefined ? `bridges:${target.bridges}` : '',
    target.remoteOps ? 'remote' : '',
    target.powerOut ? 'powerOut' : '',
    target.marsConflictIds?.length ? `mars:[${target.marsConflictIds.join(',')}]` : '',
    target.runway ? `rwy:${target.runway}` : ''
  ].filter(Boolean)
  if (meta.length) console.log(`  meta: ${meta.join('  ')}`)
  console.log(`  out (${outEdges.length}): ${outEdges.map(e => `${e.name}->${e.target}(${e.length.toFixed(0)}m${e.oneWay ? ',1w' : ''})`).join(', ')}`)
  console.log(`  in  (${inEdges.length}): ${inEdges.map(e => `${e.source}->${e.name}(${e.length.toFixed(0)}m${e.oneWay ? ',1w' : ''})`).join(', ')}`)
  process.exit(0)
}

if (showRunways) {
  if (jsonMode) {
    console.log(JSON.stringify(ends, null, 2))
    process.exit(0)
  }
  console.log(`${data.id} RUNWAYS (${ends.length} ends):`)
  for (const r of ends) {
    const glide = r.ils?.glide ?? '-'
    const cat = r.ils?.category ?? r.ils?.cat ?? '-'
    console.log(`  ${r.id.padEnd(4)} opp:${r.reciprocal.padEnd(4)} ${String(r.trueDeg).padStart(3)}°  len:${r.length}m  tora:${r.tora}m  lda:${r.lda}m  ils:${cat}/${glide}°  holds:${r.holds.length}  exits:${r.exits.length}`)
  }
  process.exit(0)
}

if (showStands) {
  const byTerm = new Map<string, number>()
  const byCode = new Map<string, number>()
  let dualBridge = 0
  let remote = 0
  let heli = 0
  let mars = 0
  for (const s of stands) {
    const t = s.terminal || 'UNASSIGNED'
    byTerm.set(t, (byTerm.get(t) ?? 0) + 1)
    const c = s.maxCode || '?'
    byCode.set(c, (byCode.get(c) ?? 0) + 1)
    if (s.bridges === 2) dualBridge++
    if (s.remoteOps) remote++
    if (s.helipad) heli++
    if (s.marsConflictIds?.length) mars++
  }
  if (jsonMode) {
    console.log(JSON.stringify({ total: stands.length, dualBridge, remote, heli, mars, byTerm: Object.fromEntries(byTerm), byCode: Object.fromEntries(byCode), ids: stands.map(s => s.id) }, null, 2))
    process.exit(0)
  }
  console.log(`${data.id} STANDS (${stands.length} total)  dualBridge:${dualBridge}  remote:${remote}  heli:${heli}  mars:${mars}`)
  console.log(`  terminals: ${[...byTerm.entries()].map(([k, v]) => `${k}:${v}`).join(', ')}`)
  console.log(`  maxCode:   ${[...byCode.entries()].sort().map(([k, v]) => `${k}:${v}`).join(', ')}`)
  console.log(`  sample:    ${stands.slice(0, 18).map(s => s.id).join(', ')}${stands.length > 18 ? `, +${stands.length - 18}` : ''}`)
  process.exit(0)
}

if (showHolds) {
  if (jsonMode) {
    console.log(JSON.stringify(holds, null, 2))
    process.exit(0)
  }
  console.log(`${data.id} HOLDS (${holds.length}): ${holds.slice(0, 24).map(h => `${h.id}${h.runway ? `(${h.runway})` : ''}`).join(', ')}${holds.length > 24 ? `, +${holds.length - 24}` : ''}`)
  process.exit(0)
}

const summary = {
  registered: listAirports().map(a => a.meta.id),
  id: data.id,
  name: data.name,
  elevationFt: data.elevationFt,
  variation: data.variation,
  runwayEnds: ends.length,
  nodes: nodes.length,
  edges: edges.length,
  oneWayEdges: edges.filter(e => e.oneWay).length,
  stands: stands.length,
  dualBridge: stands.filter(s => s.bridges === 2).length,
  remoteBays: stands.filter(s => s.remoteOps).length,
  helipads: stands.filter(s => s.helipad).length,
  holds: holds.length,
  sids: Object.keys(data.sids ?? {}).length
}

if (jsonMode) {
  console.log(JSON.stringify(summary, null, 2))
} else {
  console.log(`AIRPORT ${summary.id} (${summary.name})  [registered: ${summary.registered.join(', ')}]`)
  console.log(`  elev:${summary.elevationFt}ft  var:${summary.variation}°  rwyEnds:${summary.runwayEnds}  sids:${summary.sids}`)
  console.log(`  graph: ${summary.nodes} nodes, ${summary.edges} edges (${summary.oneWayEdges} one-way)`)
  console.log(`  stands: ${summary.stands} (dualBridge:${summary.dualBridge}, remote:${summary.remoteBays}, heli:${summary.helipads})  holds:${summary.holds}`)
  console.log(`  flags: --runways | --stands | --holds | --node <id>`)
}
