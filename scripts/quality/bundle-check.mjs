#!/usr/bin/env node
/**
 * Compact dist/ gzip bundle budget & chunk-leak inspector.
 * Reports exact gzip headroom, per-group byte share, heaviest files,
 * and checks info pages for heavy game-chunk leaks.
 *
 * Usage:
 *   npm run bundle
 *   Flags: --top <N> (default 10), --budget <bytes> (default 2500000),
 *          --warn-pct <pct> (default 95), --strict, --json, --help
 */

import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { rel, repoRoot } from './lib/code-index.mjs'
import { DEFAULT_DIST_BUDGET_BYTES, HEAVY_GAME_CHUNK_RE, INFO_PAGE_NAMES } from './lib/rules.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log([
    'Usage: npm run bundle [-- --top N] [--budget bytes] [--warn-pct pct] [--strict] [--json]',
    'Inspects dist/ raw and gzip sizes, per-folder breakdown, heaviest assets, and info-page chunk leaks.'
  ].join('\n'))
  process.exit(0)
}

const jsonMode = args.includes('--json')
const strict = args.includes('--strict')
const topIdx = args.indexOf('--top')
const topN = topIdx >= 0 ? Math.max(1, Number(args[topIdx + 1]) || 10) : 10
const budgetIdx = args.indexOf('--budget')
const budgetBytes = budgetIdx >= 0 ? Math.max(1, Number(args[budgetIdx + 1]) || DEFAULT_DIST_BUDGET_BYTES) : DEFAULT_DIST_BUDGET_BYTES
const warnIdx = args.indexOf('--warn-pct')
const warnPct = warnIdx >= 0 ? Math.max(1, Number(args[warnIdx + 1]) || 95) : 95

const distDir = path.join(repoRoot, 'dist')
if (!fs.existsSync(distDir)) {
  const payload = { ok: false, missing: true, distDir: rel(distDir), error: 'dist/ not found. Run npm run build first.' }
  if (jsonMode) console.log(JSON.stringify(payload, null, 2))
  else console.error(payload.error)
  process.exit(strict ? 1 : 0)
}

function walkAllFiles(dir) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkAllFiles(full))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

const distFiles = walkAllFiles(distDir)
const items = []
const groups = new Map()
let totalRaw = 0
let totalGzip = 0

for (const file of distFiles) {
  const buf = fs.readFileSync(file)
  const rawBytes = buf.length
  const gzipBytes = zlib.gzipSync(buf).length
  const subPath = path.relative(distDir, file).split(path.sep).join('/')
  const group = subPath.includes('/') ? subPath.split('/')[0] : 'root'
  totalRaw += rawBytes
  totalGzip += gzipBytes
  items.push({ file: subPath, group, rawBytes, gzipBytes })
  const prev = groups.get(group) ?? { files: 0, rawBytes: 0, gzipBytes: 0 }
  prev.files++
  prev.rawBytes += rawBytes
  prev.gzipBytes += gzipBytes
  groups.set(group, prev)
}

items.sort((a, b) => b.gzipBytes - a.gzipBytes || a.file.localeCompare(b.file))

const leaks = []
for (const page of INFO_PAGE_NAMES) {
  const htmlPath = path.join(distDir, `${page}.html`)
  if (!fs.existsSync(htmlPath)) continue
  const html = fs.readFileSync(htmlPath, 'utf8')
  const match = html.match(HEAVY_GAME_CHUNK_RE)
  if (match) leaks.push({ page: `${page}.html`, chunk: match[0] })
}

const headroomBytes = budgetBytes - totalGzip
const pctUsed = Number(((totalGzip / budgetBytes) * 100).toFixed(1))
const overBudget = totalGzip > budgetBytes
const nearBudget = pctUsed >= warnPct
const ok = !overBudget && leaks.length === 0 && (!strict || !nearBudget)

const groupRows = [...groups.entries()]
  .map(([group, stats]) => ({ group, ...stats }))
  .sort((a, b) => b.gzipBytes - a.gzipBytes)

const report = {
  ok,
  budgetBytes,
  totalRawBytes: totalRaw,
  totalGzipBytes: totalGzip,
  headroomBytes,
  pctUsed,
  warnPct,
  nearBudget,
  overBudget,
  fileCount: items.length,
  leaks,
  groups: groupRows,
  top: items.slice(0, topN)
}

if (jsonMode) {
  console.log(JSON.stringify(report, null, 2))
  process.exit(ok ? 0 : 1)
}

const fmtKB = b => `${(b / 1024).toFixed(1)} KB`
const status = overBudget ? 'OVER' : leaks.length ? 'LEAK' : nearBudget ? 'WARN' : 'PASS'
console.log(
  `${status} bundle: ${totalGzip.toLocaleString()} / ${budgetBytes.toLocaleString()} B gzip (${pctUsed}%, ${headroomBytes >= 0 ? `${fmtKB(headroomBytes)} left` : `${fmtKB(-headroomBytes)} OVER`}) | ${items.length} files (${fmtKB(totalRaw)} raw)`
)
console.log(
  `Groups: ${groupRows.map(g => `${g.group}:${fmtKB(g.gzipBytes)}(${g.files})`).join(', ')}`
)
if (leaks.length) {
  console.log('Info-page chunk leaks:')
  for (const l of leaks) console.log(`  [FAIL] ${l.page} references ${l.chunk}`)
}
console.log(`Top ${Math.min(topN, items.length)} gzip:`)
for (const item of items.slice(0, topN)) {
  console.log(`  ${fmtKB(item.gzipBytes).padStart(9)}  ${item.file} (${fmtKB(item.rawBytes)} raw)`)
}
if (nearBudget && !overBudget) {
  console.log(`WARN: bundle usage ${pctUsed}% >= ${warnPct}% threshold`)
}

process.exit(ok ? 0 : 1)
