#!/usr/bin/env node
/**
 * Live AST symbol finder across src/ and tests/ (no comment/string grep noise).
 * Use when you know a symbol name or fragment but not which file owns it.
 *
 * Usage:
 *   npm run find -- createAirport
 *   npm run find -- stand --kind type --exported
 *   Flags: --kind <fn|method|class|interface|type|enum|const>, --exported, --tests, --max <N> (default 30), --json
 */

import fs from 'node:fs'
import { collectSymbols, rel, srcDir, testsDir, walk } from './lib/code-index.mjs'

const args = process.argv.slice(2)
const exportedOnly = args.includes('--exported')
const includeTests = args.includes('--tests')
const jsonMode = args.includes('--json')
const kindIdx = args.indexOf('--kind')
const kindFilter = kindIdx >= 0 ? args[kindIdx + 1]?.toLowerCase() : null
const maxIdx = args.indexOf('--max')
const maxOut = maxIdx >= 0 ? Math.max(5, Number(args[maxIdx + 1]) || 30) : 30

const skipIdx = new Set()
if (kindIdx >= 0) { skipIdx.add(kindIdx); skipIdx.add(kindIdx + 1) }
if (maxIdx >= 0) { skipIdx.add(maxIdx); skipIdx.add(maxIdx + 1) }
const query = args.find((a, i) => !a.startsWith('--') && !skipIdx.has(i))

if (!query) {
  console.error('Usage: npm run find -- <query> [--kind fn|method|type|interface|class|const] [--exported] [--tests] [--max N] [--json]')
  process.exit(2)
}

const ql = query.toLowerCase()
const files = [
  ...walk(srcDir, ['.ts', '.tsx', '.js', '.mjs']),
  ...(includeTests ? walk(testsDir, ['.ts', '.tsx']) : [])
]

const hits = []
for (const file of files) {
  const rp = rel(file)
  const syms = collectSymbols(file, fs.readFileSync(file, 'utf8'))
  for (const s of syms) {
    if (exportedOnly && !s.exported) continue
    if (kindFilter && s.kind !== kindFilter) continue
    const qualified = s.parent ? `${s.parent}.${s.name}` : s.name
    if (!qualified.toLowerCase().includes(ql)) continue
    const exact = s.name.toLowerCase() === ql ? 0 : s.name.toLowerCase().startsWith(ql) ? 1 : 2
    hits.push({ rank: exact, file: rp, line: `L${s.start}-L${s.end}`, len: s.len, kind: s.kind, exported: s.exported, name: qualified, sig: s.sig })
  }
}

hits.sort((a, b) => a.rank - b.rank || Number(b.exported) - Number(a.exported) || a.file.localeCompare(b.file))

if (jsonMode) {
  console.log(JSON.stringify(hits.slice(0, maxOut), null, 2))
  process.exit(0)
}

if (!hits.length) {
  console.log(`No AST symbols matching "${query}".`)
  process.exit(0)
}

console.log(`AST symbols matching "${query}": ${hits.length}${hits.length > maxOut ? ` (showing ${maxOut})` : ''}`)
for (const h of hits.slice(0, maxOut)) {
  const exp = h.exported ? 'exp ' : ''
  console.log(`  ${h.file}:${h.line}  [${exp}${h.kind}]  ${h.name} (${h.len}L)`)
}
if (hits.length > maxOut) console.log(`  ... +${hits.length - maxOut} more (pass --max N)`)
