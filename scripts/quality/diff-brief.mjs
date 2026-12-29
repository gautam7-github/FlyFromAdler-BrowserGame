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
import { BARREL_FILES, getRulesForPath, getSkillsForPath, HEAVY_GAME_IMPORT_RE, INFO_PAGE_NAMES } from './lib/rules.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run diff:brief [-- --staged] [--base <ref>] [--json]')
  process.exit(0)
}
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

const infoPagePrefixRe = new RegExp(`^src/pages/(?:${INFO_PAGE_NAMES.join('|')}|shared)/`)

const makeEntry = (untracked = false) => ({
  added: 0,
  deleted: 0,
  untracked,
  ranges: [],
  addedImportant: 0,
  addedConsoleLog: 0,
  addedHeavyImport: 0,
  addedBorderLeft: 0,
  addedUppercase: 0
})

const files = new Map()
let curFile = null
for (const line of String(diffProc.stdout || '').split('\n')) {
  if (line.startsWith('+++ b/')) {
    curFile = line.slice(6).trim()
    if (!files.has(curFile)) files.set(curFile, makeEntry(false))
  } else if (curFile && line.startsWith('@@ ')) {
    const m = line.match(/\+(\d+)(?:,(\d+))?/)
    if (m) {
      const start = Number(m[1])
      const count = m[2] !== undefined ? Number(m[2]) : 1
      files.get(curFile).ranges.push([start, start + Math.max(0, count - 1)])
    }
  } else if (curFile && line.startsWith('+') && !line.startsWith('+++')) {
    const f = files.get(curFile)
    const content = line.slice(1)
    f.added++
    if (curFile.endsWith('.css') && content.includes('!important')) f.addedImportant++
    if (curFile.endsWith('.css') && /border-left\s*:\s*[2-9]\d*px\s+solid/i.test(content)) f.addedBorderLeft++
    if (curFile.endsWith('.css') && /text-transform\s*:\s*uppercase/i.test(content)) f.addedUppercase++
    if (curFile.startsWith('src/') && /console\.log\s*\(/.test(content) && !content.trim().startsWith('//')) f.addedConsoleLog++
    if (infoPagePrefixRe.test(curFile) && HEAVY_GAME_IMPORT_RE.test(content)) f.addedHeavyImport++
  } else if (curFile && line.startsWith('-') && !line.startsWith('---')) {
    files.get(curFile).deleted++
  }
}

if (!staged && !baseRef) {
  const untrackedProc = spawnSync('git', ['ls-files', '--others', '--exclude-standard'], { cwd: repoRoot, encoding: 'utf8' })
  for (const raw of String(untrackedProc.stdout || '').split('\n')) {
    const rp = raw.trim()
    if (!rp || files.has(rp)) continue
    const abs = absFromArg(rp)
    const info = makeEntry(true)
    if (abs && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      const text = fs.readFileSync(abs, 'utf8')
      const lines = text.split('\n')
      info.added = lines.length
      if (rp.endsWith('.css')) {
        info.addedImportant = (text.match(/!important/g) ?? []).length
        info.addedBorderLeft = (text.match(/border-left\s*:\s*[2-9]\d*px\s+solid/gi) ?? []).length
        info.addedUppercase = (text.match(/text-transform\s*:\s*uppercase/gi) ?? []).length
      }
      if (/\.([jt]sx?|mjs)$/.test(rp)) {
        if (rp.startsWith('src/')) {
          info.addedConsoleLog = lines.filter(l => /console\.log\s*\(/.test(l) && !l.trim().startsWith('//')).length
        }
        if (infoPagePrefixRe.test(rp)) {
          info.addedHeavyImport = lines.filter(l => HEAVY_GAME_IMPORT_RE.test(l) && !l.trim().startsWith('//')).length
        }
      }
    }
    files.set(rp, info)
  }
}

if (!files.size) {
  if (jsonMode) console.log(JSON.stringify({ files: [], impactedTests: [], skills: [], alerts: [] }))
  else console.log('No git diff changes found.')
  process.exit(0)
}

const skillsDir = path.join(repoRoot, '.agents', 'skills')
const availableSkills = fs.existsSync(skillsDir)
  ? fs.readdirSync(skillsDir).filter(d => fs.existsSync(path.join(skillsDir, d, 'SKILL.md'))).sort()
  : []

const graph = buildImportGraph({ includeScripts: false })
const summaries = []
const impactedTests = new Set()
const suggestedSkills = new Set()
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

  if (!info.untracked && abs && fs.existsSync(abs) && ['.ts', '.tsx', '.js', '.mjs'].includes(path.extname(abs))) {
    const syms = collectSymbols(abs, fs.readFileSync(abs, 'utf8'))
    for (const [r0, r1] of info.ranges) {
      const enclosing = syms.filter(s => s.start <= r1 && s.end >= r0).sort((a, b) => a.len - b.len)
      if (enclosing.length) {
        const best = enclosing[0]
        touchedSyms.add(best.parent ? `${best.parent}.${best.name}` : best.name)
      }
    }
  }

  for (const r of getRulesForPath(rp)) alerts.push(`Rule: ${r}`)
  for (const sk of getSkillsForPath(rp, availableSkills)) suggestedSkills.add(sk)
  if (BARREL_FILES.has(rp)) alerts.push(`Hotspot: barrel ${rp} changed (run npm run test:slice -- --barrel ${rp})`)
  if (rp === 'src/model/index.ts' && info.added > info.deleted) alerts.push(`AGENTS.md: src/model/index.ts grew (+${info.added - info.deleted}L)`)
  if (info.addedImportant > 0) alerts.push(`CSS: +${info.addedImportant} !important in ${rp}`)
  if (info.addedBorderLeft > 0) alerts.push(`CSS: +${info.addedBorderLeft} thick border-left in ${rp}`)
  if (info.addedUppercase > 0) alerts.push(`CSS: +${info.addedUppercase} text-transform: uppercase in ${rp}`)
  if (info.addedConsoleLog > 0) alerts.push(`Debug: +${info.addedConsoleLog} console.log in ${rp}`)
  if (info.addedHeavyImport > 0) alerts.push(`Isolation: +${info.addedHeavyImport} heavy game import(s) in ${rp}`)

  summaries.push({
    file: rp,
    added: info.added,
    deleted: info.deleted,
    ...(info.untracked ? { untracked: true } : {}),
    fanIn,
    symbols: [...touchedSyms].slice(0, 8)
  })
}

const uniqueAlerts = [...new Set(alerts)]
const testsArr = [...impactedTests].sort()
const skillsArr = [...suggestedSkills].sort().slice(0, 8)

if (jsonMode) {
  console.log(JSON.stringify({ files: summaries, impactedTests: testsArr, skills: skillsArr, alerts: uniqueAlerts }, null, 2))
  process.exit(0)
}

console.log(`Diff Brief: ${summaries.length} file(s), ${testsArr.length} direct test(s)`)
for (const s of summaries) {
  const symStr = s.symbols.length ? `  [${s.symbols.join(', ')}]` : ''
  const fanStr = s.fanIn ? ` fan-in:${s.fanIn}` : ''
  const tag = s.untracked ? ' [new]' : ''
  console.log(`  ${s.file}${tag} (+${s.added}/-${s.deleted}${fanStr})${symStr}`)
}
if (testsArr.length) {
  console.log(`Tests: ${testsArr.slice(0, 10).join(', ')}${testsArr.length > 10 ? `, +${testsArr.length - 10}` : ''}`)
}
if (skillsArr.length) {
  console.log(`Skills: ${skillsArr.join(', ')}`)
}
if (uniqueAlerts.length) {
  console.log(`Alerts:`)
  for (const a of uniqueAlerts) console.log(`  - ${a}`)
}
