#!/usr/bin/env node
/**
 * Blast-radius / reverse-import impact query for any file or symbol.
 *
 * Usage:
 *   npm run impact -- src/model/types.ts
 *   npm run impact -- createAirportBrain
 *   npm run impact -- src/model/brain/tcas.ts:stepTcas
 *   Flags: --depth <N> (default 2), --json
 */

import fs from 'node:fs'
import { absFromArg, buildImportGraph, collectSymbols, rel } from './lib/code-index.mjs'

const args = process.argv.slice(2)
const jsonMode = args.includes('--json')
const depthIdx = args.indexOf('--depth')
const maxDepth = depthIdx >= 0 ? Math.max(1, Number(args[depthIdx + 1]) || 2) : 2
const query = args.find((a, i) => !a.startsWith('--') && (depthIdx < 0 || i !== depthIdx + 1))

if (!query) {
  console.error('Usage: npm run impact -- <file | symbol | file:symbol> [--depth N] [--json]')
  process.exit(2)
}

const graph = buildImportGraph({ includeScripts: true })

function bfsImporters(startFiles) {
  const seen = new Map()
  const queue = []
  for (const f of startFiles) {
    seen.set(f, 0)
    queue.push(f)
  }
  while (queue.length) {
    const cur = queue.shift()
    const d = seen.get(cur)
    if (d >= maxDepth) continue
    for (const next of graph.importersOf.get(cur) ?? []) {
      if (!seen.has(next)) {
        seen.set(next, d + 1)
        queue.push(next)
      }
    }
  }
  const direct = []
  const transitive = []
  for (const [f, d] of seen.entries()) {
    if (d === 1) direct.push(f)
    else if (d > 1) transitive.push(f)
  }
  return { direct: direct.sort(), transitive: transitive.sort() }
}

const colonIdx = query.indexOf(':')
const maybeFile = absFromArg(colonIdx >= 0 ? query.slice(0, colonIdx) : query)
const maybeSym = colonIdx >= 0 ? query.slice(colonIdx + 1).trim() : null

if (maybeFile && !maybeSym) {
  const isKnown = graph.knownFiles.has(maybeFile)
  if (!isKnown) {
    console.error(`File not indexed: ${rel(maybeFile)}`)
    process.exit(1)
  }
  const { direct, transitive } = bfsImporters([maybeFile])
  const directSrc = direct.filter(f => !rel(f).startsWith('tests/'))
  const directTests = direct.filter(f => rel(f).startsWith('tests/'))
  const transTests = transitive.filter(f => rel(f).startsWith('tests/'))
  const transSrc = transitive.filter(f => !rel(f).startsWith('tests/'))
  const deps = [...(graph.importsOf.get(maybeFile) ?? [])].sort()
  const exps = [...(graph.exportsOf.get(maybeFile) ?? [])].sort()

  if (jsonMode) {
    console.log(JSON.stringify({
      file: rel(maybeFile),
      exports: exps,
      imports: deps.map(rel),
      directSrc: directSrc.map(rel),
      directTests: directTests.map(rel),
      transitiveSrc: transSrc.map(rel),
      transitiveTests: transTests.map(rel)
    }, null, 2))
    process.exit(0)
  }

  console.log(`Impact: ${rel(maybeFile)} (depth=${maxDepth})`)
  console.log(`Exports (${exps.length}): ${exps.slice(0, 14).join(', ')}${exps.length > 14 ? `, +${exps.length - 14}` : ''}`)
  console.log(`Imports (${deps.length}): ${deps.slice(0, 10).map(rel).join(', ')}${deps.length > 10 ? `, +${deps.length - 10}` : ''}`)
  console.log(`Direct src importers (${directSrc.length}):`)
  for (const f of directSrc.slice(0, 20)) console.log(`  - ${rel(f)}`)
  if (directSrc.length > 20) console.log(`  ... +${directSrc.length - 20} more`)
  console.log(`Direct tests (${directTests.length}): ${directTests.slice(0, 12).map(rel).join(', ')}${directTests.length > 12 ? `, +${directTests.length - 12}` : ''}`)
  console.log(`Transitive (d=2..${maxDepth}): ${transSrc.length} src, ${transTests.length} tests`)
  process.exit(0)
}

// Symbol lookup mode
const targetSym = maybeSym || query
const defs = []
const searchFiles = maybeFile ? [maybeFile] : graph.files.filter(f => !rel(f).startsWith('tests/'))

for (const f of searchFiles) {
  if (!fs.existsSync(f)) continue
  const syms = collectSymbols(f, fs.readFileSync(f, 'utf8'))
  for (const s of syms) {
    if (s.name === targetSym) defs.push({ file: f, ...s })
  }
}

if (!defs.length) {
  console.error(`Symbol not found: ${query}`)
  process.exit(1)
}

const directRefs = new Set()
for (const def of defs) {
  for (const importer of graph.importersOf.get(def.file) ?? []) {
    const syms = graph.symbolImportsOf.get(importer)?.get(def.file)
    if (syms && (syms.has(targetSym) || syms.has('*'))) {
      directRefs.add(importer)
    }
  }
  // Also include consumers via re-export barrels (1 hop, e.g. src/model/index.ts)
  for (const importer of graph.importersOf.get(def.file) ?? []) {
    if (graph.reexportsOf.get(importer)?.has(def.file)) {
      for (const consumer of graph.importersOf.get(importer) ?? []) {
        const syms = graph.symbolImportsOf.get(consumer)?.get(importer)
        if (syms && (syms.has(targetSym) || syms.has('*'))) directRefs.add(consumer)
      }
    }
  }
}

const refList = [...directRefs].sort()
const srcRefs = refList.filter(f => !rel(f).startsWith('tests/'))
const testRefs = refList.filter(f => rel(f).startsWith('tests/'))

if (jsonMode) {
  console.log(JSON.stringify({
    symbol: targetSym,
    definitions: defs.map(d => ({ file: rel(d.file), line: `L${d.start}-L${d.end}`, sig: d.sig })),
    srcImporters: srcRefs.map(rel),
    testImporters: testRefs.map(rel)
  }, null, 2))
  process.exit(0)
}

console.log(`Symbol: ${targetSym}`)
console.log(`Definitions (${defs.length}):`)
for (const d of defs) console.log(`  - ${rel(d.file)}:L${d.start}-L${d.end}  ${d.sig}`)
console.log(`Direct src importers (${srcRefs.length}):`)
for (const f of srcRefs.slice(0, 20)) console.log(`  - ${rel(f)}`)
if (srcRefs.length > 20) console.log(`  ... +${srcRefs.length - 20} more`)
console.log(`Direct test importers (${testRefs.length}): ${testRefs.slice(0, 14).map(rel).join(', ')}${testRefs.length > 14 ? `, +${testRefs.length - 14}` : ''}`)
