#!/usr/bin/env node
/**
 * Targeted symbol, line-range, or CSS selector slice reader.
 * Cuts token usage on large files (surface-engine.ts, alder-v3.css, Game.tsx).
 *
 * Usage:
 *   npm run peek -- src/model/engines/surface-engine.ts:plan
 *   npm run peek -- src/model/engines/surface-engine.ts:L120-L185
 *   npm run peek -- src/view/styles/alder-v3.css:.strip-card
 *   npm run peek -- src/model/engines/surface-engine.ts --list
 *   Flags: --max <lines> (default 140), --all, --list
 */

import fs from 'node:fs'
import path from 'node:path'
import { absFromArg, collectSymbols, parseCssBlocks, rel } from './lib/code-index.mjs'

const args = process.argv.slice(2)
const listMode = args.includes('--list')
const allMode = args.includes('--all')
const maxIdx = args.indexOf('--max')
const maxLines = maxIdx >= 0 ? Math.max(10, Number(args[maxIdx + 1]) || 140) : 140
const target = args.find((a, i) => !a.startsWith('--') && (maxIdx < 0 || i !== maxIdx + 1))

if (!target) {
  console.error('Usage: npm run peek -- <file>:<symbol|L10-L40|selector> [--list] [--max N] [--all]')
  process.exit(2)
}

const colonIdx = target.indexOf(':')
const fileArg = colonIdx >= 0 ? target.slice(0, colonIdx) : target
const spec = colonIdx >= 0 ? target.slice(colonIdx + 1).trim() : ''
const fullPath = absFromArg(fileArg)

if (!fullPath || !fs.statSync(fullPath).isFile()) {
  console.error(`File not found: ${fileArg}`)
  process.exit(1)
}

const text = fs.readFileSync(fullPath, 'utf8')
const lines = text.split('\n')
const isCss = path.extname(fullPath) === '.css'

function printSlice(start, end, header) {
  const s = Math.max(1, start)
  const e = Math.min(lines.length, end)
  const capEnd = allMode ? e : Math.min(e, s + maxLines - 1)
  console.log(`=== ${rel(fullPath)}:L${s}-L${e}${header ? ` (${header})` : ''} ===`)
  for (let ln = s; ln <= capEnd; ln++) {
    console.log(`${String(ln).padStart(4)}| ${lines[ln - 1]}`)
  }
  if (capEnd < e) {
    console.log(`... (${e - capEnd} more lines; pass --all or peek ${rel(fullPath)}:L${capEnd + 1}-L${e})`)
  }
}

if (isCss) {
  const { blocks } = parseCssBlocks(fullPath, text)
  if (listMode || !spec) {
    console.log(`${rel(fullPath)}: ${blocks.length} CSS rules (${lines.length}L)`)
    const shown = spec ? blocks.filter(b => b.selector.includes(spec)) : blocks.slice(0, 40)
    for (const b of shown) {
      const ctx = b.context ? ` @${b.context}` : ''
      console.log(`  L${b.start}-L${b.end}  ${b.selector}${ctx}`)
    }
    if (!spec && blocks.length > 40) console.log(`  ... +${blocks.length - 40} more (pass a filter or use npm run css)`)
    process.exit(0)
  }
  const rangeMatch = spec.match(/^L?(\d+)(?:-L?(\d+))?$/)
  if (rangeMatch) {
    const s = Number(rangeMatch[1])
    const e = rangeMatch[2] ? Number(rangeMatch[2]) : Math.min(lines.length, s + 40)
    printSlice(s, e, 'range')
    process.exit(0)
  }
  const exact = blocks.filter(b => b.normSelector === spec || b.selector.split(',').map(x => x.trim()).includes(spec))
  const hits = exact.length ? exact : blocks.filter(b => b.selector.toLowerCase().includes(spec.toLowerCase()))
  if (!hits.length) {
    console.error(`No CSS block matching "${spec}" in ${rel(fullPath)}`)
    process.exit(1)
  }
  for (const h of hits.slice(0, 5)) {
    printSlice(h.start, h.end, h.context || h.normSelector)
  }
  if (hits.length > 5) console.log(`... +${hits.length - 5} more matches`)
  process.exit(0)
}

if (listMode || !spec) {
  const syms = collectSymbols(fullPath, text)
  console.log(`${rel(fullPath)}: ${syms.length} symbols (${lines.length}L)`)
  for (const sym of syms) {
    if (spec && !`${sym.parent ? sym.parent + '.' : ''}${sym.name}`.toLowerCase().includes(spec.toLowerCase())) continue
    console.log(`  L${sym.start}-L${sym.end} (${sym.len}L)  ${sym.sig}`)
  }
  process.exit(0)
}

const rangeMatch = spec.match(/^L?(\d+)(?:-L?(\d+))?$/)
if (rangeMatch) {
  const s = Number(rangeMatch[1])
  const e = rangeMatch[2] ? Number(rangeMatch[2]) : Math.min(lines.length, s + 40)
  printSlice(s, e, 'range')
  process.exit(0)
}

const syms = collectSymbols(fullPath, text)
const lower = spec.toLowerCase()
const qualifiedMatch = syms.filter(s => s.parent && `${s.parent}.${s.name}`.toLowerCase() === lower)
const exactMatch = qualifiedMatch.length ? qualifiedMatch : syms.filter(s => s.name === spec)
const ciMatch = exactMatch.length ? exactMatch : syms.filter(s => s.name.toLowerCase() === lower)
const partialMatch = ciMatch.length ? ciMatch : syms.filter(s => `${s.parent ? s.parent + '.' : ''}${s.name}`.toLowerCase().includes(lower))

if (!partialMatch.length) {
  console.error(`No symbol matching "${spec}" in ${rel(fullPath)} (try --list)`)
  process.exit(1)
}

const shown = partialMatch.slice(0, 3)
for (const m of shown) {
  printSlice(m.start, m.end, m.sig)
}
if (partialMatch.length > 3) {
  console.log(`Other matches: ${partialMatch.slice(3, 12).map(m => `${m.parent ? m.parent + '.' : ''}${m.name}@L${m.start}`).join(', ')}`)
}
