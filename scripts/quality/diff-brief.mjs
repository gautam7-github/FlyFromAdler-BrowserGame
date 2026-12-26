#!/usr/bin/env node
/**
 * Compact git-diff briefing for agents and reviewers.
 * Maps changed hunks to enclosing AST symbols, fan-in risk, impacted tests,
 * CSS !important additions, and triggered AGENTS.md guardrails.
 *
 * Usage:
 *   npm run diff:brief
 *   npm run diff:brief -- --staged
 *   npm run diff:brief -- --base HEAD~1
 *   Flags: --staged, --base <ref>, --json
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { absFromArg, buildImportGraph, collectSymbols, rel, repoRoot } from './lib/code-index.mjs'

const args = process.argv.slice(2)
const staged = args.includes('--staged')
const jsonMode = args.includes('--json')
const baseIdx = args.indexOf('--base')
const baseRef = baseIdx >= 0 ? args[baseIdx + 1] : null

const diffArgs = ['diff', '--unified=0', '--no-color']
if (staged) diffArgs.push('--cached')
else if (baseRef) diffArgs.push(baseRef)
else diffArgs.push('HEAD')

const diffProc = spawnSync('git', diffArgs, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
if (diffProc.status !== 0 && diffProc.stderr) {
  console.error(diffProc.stderr.trim())
  process.exit(diffProc.status || 1)
}

const files = new Map()
let curFile = null
for (const line of String(diffProc.stdout || '').split('\n')) {
  if (line.startsWith('+++ b/')) {
    curFile = line.slice(6).trim()
    if (!files.has(curFile)) files.set(curFile, { added: 0, deleted: 0, ranges: [], addedImportant: 0, addedConsoleLog: 0 })
  } else if (curFile && line.startsWith('@@ ')) {
    const m = line.match(/\+(\d+)(?:,(\d+))?/)
    if (m) {
      const start = Number(m[1])
      const count = m[2] !== undefined ? Number(m[2]) : 1
      files.get(curFile).ranges.push([start, start + Math.max(0, count - 1)])
    }
  } else if (curFile && line.startsWith('+') && !line.startsWith('+++')) {
    const f = files.get(curFile)
    f.added++
    if (curFile.endsWith('.css') && line.includes('!important')) f.addedImportant++
    if (/console\.log\s*\(/.test(line)) f.addedConsoleLog++
  } else if (curFile && line.startsWith('-') && !line.startsWith('---')) {
    files.get(curFile).deleted++
  }
}

if (!files.size) {
  if (jsonMode) console.log(JSON.stringify({ files: [], impactedTests: [], alerts: [] }))
  else console.log('No git diff changes found.')
  process.exit(0)
}

const graph = buildImportGraph({ includeScripts: false })
const summaries = []
const impactedTests = new Set()
const alerts = []

for (const [rp, info] of [...files.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
  const abs = absFromArg(rp)
  const touchedSyms = new Set()
  let fanIn = 0

  if (abs && graph.knownFiles.has(abs)) {
    fanIn = (graph.importersOf.get(abs) ?? new Set()).size
    for (const imp of graph.importersOf.get(abs) ?? []) {
      const irp = rel(imp)
      if (irp.startsWith('tests/')) impactedTests.add(irp)
    }
    if (rp.startsWith('tests/')) impactedTests.add(rp)
  }

  if (abs && fs.existsSync(abs) && ['.ts', '.tsx', '.js', '.mjs'].includes(path.extname(abs))) {
    const syms = collectSymbols(abs, fs.readFileSync(abs, 'utf8'))
    for (const [r0, r1] of info.ranges) {
      const enclosing = syms.filter(s => s.start <= r1 && s.end >= r0).sort((a, b) => a.len - b.len)
      if (enclosing.length) {
        const best = enclosing[0]
        touchedSyms.add(best.parent ? `${best.parent}.${best.name}` : best.name)
      }
    }
  }

  if (rp === 'src/model/index.ts' && info.added > info.deleted) alerts.push('AGENTS.md: src/model/index.ts grew (+' + (info.added - info.deleted) + 'L)')
  if (rp.startsWith('src/model/')) alerts.push('Rule: src/model/ must stay DOM-free & deterministic')
  if (rp.startsWith('src/view/canvas/')) alerts.push('Rule: src/view/canvas/ must stay read-only on SimState')
  if (rp === 'src/model/data/egll.json') alerts.push('Rule: regenerate egll.json via npm run build:egll && validate:airports')
  if (info.addedImportant > 0) alerts.push(`CSS: +${info.addedImportant} !important in ${rp}`)
  if (info.addedConsoleLog > 0) alerts.push(`Debug: +${info.addedConsoleLog} console.log in ${rp}`)

  summaries.push({
    file: rp,
    added: info.added,
    deleted: info.deleted,
    fanIn,
    symbols: [...touchedSyms].slice(0, 8)
  })
}

const uniqueAlerts = [...new Set(alerts)]
const testsArr = [...impactedTests].sort()

if (jsonMode) {
  console.log(JSON.stringify({ files: summaries, impactedTests: testsArr, alerts: uniqueAlerts }, null, 2))
  process.exit(0)
}

console.log(`Diff Brief: ${summaries.length} file(s), ${testsArr.length} direct test(s)`)
for (const s of summaries) {
  const symStr = s.symbols.length ? `  [${s.symbols.join(', ')}]` : ''
  const fanStr = s.fanIn ? ` fan-in:${s.fanIn}` : ''
  console.log(`  ${s.file} (+${s.added}/-${s.deleted}${fanStr})${symStr}`)
}
if (testsArr.length) {
  console.log(`Tests: ${testsArr.slice(0, 10).join(', ')}${testsArr.length > 10 ? `, +${testsArr.length - 10}` : ''}`)
}
if (uniqueAlerts.length) {
  console.log(`Alerts:`)
  for (const a of uniqueAlerts) console.log(`  - ${a}`)
}
