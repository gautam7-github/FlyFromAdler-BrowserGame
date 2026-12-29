#!/usr/bin/env node
/**
 * Impact-scoped Vitest runner.
 * Maps changed or specified files through the reverse-import graph and runs only matching test suites
 * with concise dot reporter output.
 *
 * Usage:
 *   npm run test:slice -- --changed
 *   npm run test:slice -- src/model/brain/tcas.ts
 *   Flags: --changed, --dry, --all, --depth <N> (default 3), --max <N> (default 25), --json
 */

import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { absFromArg, buildImportGraph, rel, repoRoot } from './lib/code-index.mjs'
import { BARREL_FILES } from './lib/rules.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run test:slice -- [--changed | <file...>] [--dry] [--barrel] [--all] [--depth N] [--max N] [--json]')
  process.exit(0)
}
const changedMode = args.includes('--changed')
const dryMode = args.includes('--dry')
const allMode = args.includes('--all')
const includeBarrel = args.includes('--barrel')
const jsonMode = args.includes('--json')
const barrelFiles = BARREL_FILES
const depthIdx = args.indexOf('--depth')
const maxDepth = depthIdx >= 0 ? Math.max(1, Number(args[depthIdx + 1]) || 3) : 3
const maxIdx = args.indexOf('--max')
const maxTests = maxIdx >= 0 ? Math.max(1, Number(args[maxIdx + 1]) || 25) : 25

const explicitArgs = args.filter((a, i) => !a.startsWith('--') && (depthIdx < 0 || i !== depthIdx + 1) && (maxIdx < 0 || i !== maxIdx + 1))

function changedFilesFromGit() {
  const diff = spawnSync('git', ['diff', '--name-only', 'HEAD'], { cwd: repoRoot, encoding: 'utf8' })
  const untracked = spawnSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: repoRoot, encoding: 'utf8' })
  const names = new Set()
  for (const out of [diff.stdout, untracked.stdout]) {
    for (const line of String(out || '').split('\n')) {
      const t = line.trim()
      if (t) names.add(t)
    }
  }
  return [...names].sort()
}

const seedPaths = changedMode || explicitArgs.length === 0 ? changedFilesFromGit() : explicitArgs
const graph = buildImportGraph({ includeScripts: false })

const startFiles = []
const directTests = new Set()
for (const p of seedPaths) {
  const abs = absFromArg(p)
  if (!abs) continue
  const rp = rel(abs)
  if (rp.startsWith('tests/') && /\.(test|spec)\.(ts|tsx)$/.test(rp)) {
    directTests.add(abs)
  } else if (graph.knownFiles.has(abs)) {
    startFiles.push(abs)
  }
}

const matchedTests = new Set(directTests)
const seen = new Map(startFiles.map(f => [f, 0]))
const queue = [...startFiles]

const seedSet = new Set(startFiles.map(rel))
while (queue.length) {
  const cur = queue.shift()
  const d = seen.get(cur)
  if (d >= maxDepth) continue
  for (const imp of graph.importersOf.get(cur) ?? []) {
    const rp = rel(imp)
    if (rp.startsWith('tests/') && /\.(test|spec)\.(ts|tsx)$/.test(rp)) {
      matchedTests.add(imp)
    } else if (!seen.has(imp) && !rp.startsWith('tests/')) {
      if (!includeBarrel && barrelFiles.has(rp) && !seedSet.has(rp)) continue
      seen.set(imp, d + 1)
      queue.push(imp)
    }
  }
}

const testList = [...matchedTests].map(rel).sort()

if (!testList.length) {
  if (jsonMode) console.log(JSON.stringify({ seeds: seedPaths, tests: [], ran: false }))
  else console.log(`No impacted tests for ${seedPaths.length} file(s).`)
  process.exit(0)
}

const truncated = !allMode && testList.length > maxTests
const selected = truncated ? testList.slice(0, maxTests) : testList

if (dryMode || jsonMode && dryMode) {
  if (jsonMode) console.log(JSON.stringify({ seeds: seedPaths, tests: selected, totalMatched: testList.length, truncated, ran: false }, null, 2))
  else {
    console.log(`Impacted tests (${selected.length}/${testList.length}${truncated ? ', capped — pass --all' : ''}):`)
    for (const t of selected) console.log(`  - ${t}`)
  }
  process.exit(0)
}

const proc = spawnSync(
  process.execPath,
  [path.join('node_modules', 'vitest', 'vitest.mjs'), 'run', '--reporter=dot', ...selected],
  { cwd: repoRoot, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 }
)
const ansiRe = /\x1b\[[0-9;]*m/g
const clean = `${proc.stdout || ''}\n${proc.stderr || ''}`.replace(ansiRe, '')
const summaryMatch = clean.match(/Test Files\s+[^\n]+/)
const testsMatch = clean.match(/Tests\s+[^\n]+/)

if (jsonMode) {
  console.log(JSON.stringify({
    ok: proc.status === 0,
    seeds: seedPaths,
    tests: selected,
    totalMatched: testList.length,
    truncated,
    summary: testsMatch?.[0]?.trim() || ''
  }, null, 2))
} else if (proc.status === 0) {
  const capNote = truncated ? ` [capped ${selected.length}/${testList.length}, pass --all]` : ''
  console.log(`PASS test:slice (${selected.length} suites)${capNote}  ${testsMatch?.[0]?.trim() || summaryMatch?.[0]?.trim() || ''}`)
} else {
  console.log(`FAIL test:slice (${selected.length} suites)`)
  const errLines = clean.split('\n').filter(l => /FAIL|Error:|AssertionError|Expected|Received|×|❯|Test Files|Tests\s+/.test(l))
  for (const l of errLines.slice(0, 30)) console.log(`  ${l.trimEnd()}`)
}

process.exit(proc.status ?? 1)
