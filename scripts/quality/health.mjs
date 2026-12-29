#!/usr/bin/env node
/**
 * Single-screen repo health & orientation snapshot.
 * Summarizes hotspots, monolith size, CSS debt, guardrails, tests, diagrams, and bundle headroom.
 *
 * Usage:
 *   npm run health
 *   Flags: --json
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { buildImportGraph, parseCssBlocks, rel, repoRoot, srcDir, stylesDir, testsDir, walk } from './lib/code-index.mjs'
import { DEFAULT_DIST_BUDGET_BYTES, MODEL_INDEX_MAX_LINES } from './lib/rules.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run health [-- --json]')
  process.exit(0)
}
const jsonMode = args.includes('--json')
const graph = buildImportGraph({ includeScripts: false })

const srcFiles = walk(srcDir, ['.ts', '.tsx'])
const testFiles = walk(testsDir, ['.test.ts', '.test.tsx'])
const cssFiles = walk(stylesDir, ['.css'])

const sizes = srcFiles.map(f => ({ file: rel(f), lines: fs.readFileSync(f, 'utf8').split('\n').length }))
  .sort((a, b) => b.lines - a.lines)
const totalSrcLines = sizes.reduce((s, x) => s + x.lines, 0)

const hotspots = srcFiles.map(f => ({ file: rel(f), fanIn: (graph.importersOf.get(f) ?? new Set()).size }))
  .sort((a, b) => b.fanIn - a.fanIn)
  .slice(0, 5)

let cssImportants = 0
const selectorMap = new Map()
for (const f of cssFiles) {
  const parsed = parseCssBlocks(f, fs.readFileSync(f, 'utf8'))
  cssImportants += parsed.importants.length
  for (const b of parsed.blocks) {
    const k = `${b.context}|${b.normSelector}`
    selectorMap.set(k, (selectorMap.get(k) ?? 0) + 1)
  }
}
const cssDupes = [...selectorMap.values()].filter(n => n > 1).length

const modelIndexPath = path.join(srcDir, 'model', 'index.ts')
const modelIndexLines = fs.existsSync(modelIndexPath) ? fs.readFileSync(modelIndexPath, 'utf8').split('\n').length : 0

const guardProc = spawnSync(process.execPath, ['scripts/quality/guardrails.mjs', '--json'], { cwd: repoRoot, encoding: 'utf8' })
let guard = { errorCount: -1, warningCount: -1 }
try { guard = JSON.parse(guardProc.stdout || '{}') } catch {}

const diagProc = spawnSync(process.execPath, ['scripts/qa/build-diagrams.mjs', '--check'], { cwd: repoRoot, encoding: 'utf8' })
const diagramsClean = diagProc.status === 0

function shortLabel(rp, allPaths) {
  const base = path.basename(rp)
  const dup = allPaths.filter(p => path.basename(p) === base).length > 1
  if (!dup) return base
  const parts = rp.split('/')
  return parts.length >= 2 ? `${parts[parts.length - 2]}/${base}` : rp
}

function walkAllFiles(dir) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkAllFiles(full))
    else if (entry.isFile()) out.push(full)
  }
  return out
}

let distGzipBytes = null
const distDir = path.join(repoRoot, 'dist')
if (fs.existsSync(distDir)) {
  let total = 0
  for (const f of walkAllFiles(distDir)) {
    total += zlib.gzipSync(fs.readFileSync(f)).length
  }
  distGzipBytes = total
}

const snapshot = {
  srcFiles: srcFiles.length,
  srcLines: totalSrcLines,
  testSuites: testFiles.length,
  modelIndexLines,
  modelIndexCap: MODEL_INDEX_MAX_LINES,
  guardrailsErrors: guard.errorCount,
  guardrailsWarnings: guard.warningCount,
  cssFiles: cssFiles.length,
  cssImportants,
  cssDupes,
  diagramsClean,
  distGzipBytes,
  distBudgetBytes: DEFAULT_DIST_BUDGET_BYTES,
  distHeadroomBytes: distGzipBytes !== null ? DEFAULT_DIST_BUDGET_BYTES - distGzipBytes : null,
  largest: sizes.slice(0, 5),
  hotspots
}

if (jsonMode) {
  console.log(JSON.stringify(snapshot, null, 2))
  process.exit(0)
}

const topSizeFiles = snapshot.largest.map(x => x.file)
const topFanFiles = snapshot.hotspots.map(x => x.file)
console.log(`HEALTH  src:${snapshot.srcFiles} files (${snapshot.srcLines}L) | tests:${snapshot.testSuites} | model/index:${snapshot.modelIndexLines}/${MODEL_INDEX_MAX_LINES}L`)
console.log(`GATES   guardrails:${snapshot.guardrailsErrors} err / ${snapshot.guardrailsWarnings} warn | css:${snapshot.cssImportants} !important / ${snapshot.cssDupes} dupes | diagrams:${diagramsClean ? 'clean' : 'STALE'}`)
if (distGzipBytes !== null) {
  const pct = ((distGzipBytes / DEFAULT_DIST_BUDGET_BYTES) * 100).toFixed(1)
  const leftKb = ((DEFAULT_DIST_BUDGET_BYTES - distGzipBytes) / 1024).toFixed(1)
  console.log(`BUNDLE  dist gzip:${distGzipBytes.toLocaleString()} / ${DEFAULT_DIST_BUDGET_BYTES.toLocaleString()} B (${pct}%, ${leftKb} KB left)`)
}
console.log(`TOP SIZE  ${snapshot.largest.map(x => `${shortLabel(x.file, topSizeFiles)}(${x.lines}L)`).join(', ')}`)
console.log(`TOP FAN   ${snapshot.hotspots.map(x => `${shortLabel(x.file, topFanFiles)}(${x.fanIn})`).join(', ')}`)
