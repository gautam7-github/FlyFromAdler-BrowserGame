#!/usr/bin/env node
/**
 * Dead / unreferenced export finder across src/.
 * Flags exported symbols with zero local imports across src/, tests/, and scripts/.
 * Excludes app entry files and barrel index re-exports.
 *
 * Usage:
 *   npm run unused
 *   npm run unused -- --file src/model/brain/ --no-types
 *   Flags: --file <substr>, --no-types, --max <N> (default 40), --json, --help
 */

import fs from 'node:fs'
import { buildImportGraph, collectSymbols, rel } from './lib/code-index.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run unused [-- --file <substr>] [--no-types] [--max N] [--json]')
  process.exit(0)
}
const jsonMode = args.includes('--json')
const noTypes = args.includes('--no-types')
const fileIdx = args.indexOf('--file')
const fileFilter = fileIdx >= 0 ? args[fileIdx + 1] : null
const maxIdx = args.indexOf('--max')
const maxOut = maxIdx >= 0 ? Math.max(5, Number(args[maxIdx + 1]) || 40) : 40

const graph = buildImportGraph({ includeScripts: true })

const SKIP_FILES = new Set([
  'src/main.tsx',
  'src/offline.ts',
  'src/vite-env.d.ts',
  'src/controller/telemetry/metrics.worker.ts'
])

function isEntryOrBarrel(rp) {
  return SKIP_FILES.has(rp) || rp.startsWith('src/pages/') || rp.endsWith('/index.ts') || rp.endsWith('/index.tsx')
}

// Gather all symbol names imported from each file (including 1-hop through re-export barrels).
const usedFromFile = new Map()
for (const f of graph.files) usedFromFile.set(f, new Set())

for (const [importer, symMap] of graph.symbolImportsOf.entries()) {
  for (const [target, syms] of symMap.entries()) {
    const bucket = usedFromFile.get(target)
    if (!bucket) continue
    for (const s of syms) bucket.add(s)
  }
  // If importer imports named symbols from a barrel, mark those names used on re-exported targets too.
  void importer
}

// Also credit symbols imported from any barrel that does `export * from './target'`.
const barrelWildcards = new Map()
for (const [file, targets] of graph.reexportsOf.entries()) {
  for (const target of targets) {
    const syms = graph.symbolImportsOf.get(file)?.get(target)
    if (syms?.has('*')) {
      if (!barrelWildcards.has(target)) barrelWildcards.set(target, new Set())
      barrelWildcards.get(target).add(file)
    }
  }
}

for (const [target, barrels] of barrelWildcards.entries()) {
  const bucket = usedFromFile.get(target)
  for (const barrel of barrels) {
    for (const [, symMap] of graph.symbolImportsOf.entries()) {
      const fromBarrel = symMap.get(barrel)
      if (!fromBarrel) continue
      for (const s of fromBarrel) bucket.add(s)
    }
  }
}

// Fallback text reference check inside declaring file isn't external; check all importers of namespace '*'.
const unused = []
for (const file of graph.files) {
  const rp = rel(file)
  if (!rp.startsWith('src/') || isEntryOrBarrel(rp)) continue
  if (fileFilter && !rp.includes(fileFilter)) continue
  const used = usedFromFile.get(file) ?? new Set()
  if (used.has('*')) continue
  const exps = [...(graph.exportsOf.get(file) ?? [])].sort()
  const text = fs.readFileSync(file, 'utf8')
  const symMeta = new Map()
  for (const s of collectSymbols(file, text)) {
    if (!s.parent && s.exported) symMeta.set(s.name, s)
  }
  for (const name of exps) {
    if (name === 'default' || used.has(name)) continue
    const meta = symMeta.get(name)
    const kind = meta?.kind ?? 'unknown'
    if (noTypes && (kind === 'type' || kind === 'interface')) continue
    let line = meta?.start ?? 1
    if (!meta) {
      const re = new RegExp(`export\\s+(?:async\\s+)?(?:function|const|let|class|interface|type|enum)\\s+${name}\\b`)
      const match = text.match(re)
      line = match ? text.slice(0, match.index).split('\n').length : 1
    }
    unused.push({ file: rp, line, symbol: name, kind })
  }
}

if (jsonMode) {
  console.log(JSON.stringify(unused.slice(0, maxOut), null, 2))
  process.exit(0)
}

if (!unused.length) {
  console.log('PASS unused: 0 unreferenced src/ exports found.')
  process.exit(0)
}

console.log(`Unreferenced src/ exports (heuristic, 0 local imports): ${unused.length}${unused.length > maxOut ? ` (showing ${maxOut})` : ''}`)
for (const u of unused.slice(0, maxOut)) {
  console.log(`  ${u.file}:L${u.line}  ${u.symbol}`)
}
if (unused.length > maxOut) console.log(`  ... +${unused.length - maxOut} more (pass --max N or --file <substr>)`)
