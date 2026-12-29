#!/usr/bin/env node
/**
 * Compact verification gate wrapper.
 * Runs guardrails, typecheck, validate:airports, map check, and tests (or test:slice --quick),
 * printing 1 line per passing check and capped error diagnostics on failure.
 *
 * Usage:
 *   npm run gate
 *   npm run gate -- --quick         (runs test:slice --changed instead of full test suite)
 *   npm run gate -- --full          (adds audit:static and bundle checks)
 *   npm run gate -- --fail-fast     (stop on first failing step)
 *   npm run gate -- --skip-tests    (static checks only)
 *   npm run gate -- --skip-map      (skip repo-map staleness check)
 *   npm run gate -- --json
 *   npm run gate -- --help
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { repoRoot } from './lib/code-index.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run gate [-- --quick] [--full] [--fail-fast] [--skip-tests] [--skip-map] [--json]')
  process.exit(0)
}
const quick = args.includes('--quick')
const full = args.includes('--full')
const failFast = args.includes('--fail-fast')
const skipTests = args.includes('--skip-tests')
const skipMap = args.includes('--skip-map')
const jsonMode = args.includes('--json')
const maxErrLines = 25

const ansiRe = /\x1b\[[0-9;]*m/g

function stripAnsi(str) {
  return String(str || '').replace(ansiRe, '')
}

function summarizeFailure(output, stepName) {
  const lines = stripAnsi(output)
    .split('\n')
    .map(l => l.trimEnd())
    .filter(l => l.trim().length > 0)

  let picked = []
  if (stepName === 'test' || stepName === 'test:slice') {
    picked = lines.filter(l => /FAIL|Error:|AssertionError|Expected|Received|×|❯|at .*\.(ts|tsx):|Test Files|Tests\s+/.test(l))
  } else if (stepName === 'typecheck') {
    picked = lines.filter(l => /error TS\d+:|\(\d+,\d+\):/.test(l))
  }
  if (!picked.length) picked = lines
  return picked.slice(0, maxErrLines)
}

const steps = [
  { name: 'guardrails', cmd: process.execPath, argv: ['scripts/quality/guardrails.mjs'] },
  { name: 'typecheck', cmd: process.execPath, argv: [path.join('node_modules', 'typescript', 'bin', 'tsc'), '--noEmit'] },
  { name: 'validate:airports', cmd: process.execPath, argv: ['--import', 'tsx', 'scripts/airport/validate-airports.ts'] }
]

if (!skipMap) {
  steps.push({ name: 'map:check', cmd: process.execPath, argv: ['scripts/quality/build-repo-map.mjs', '--check'] })
}
if (full) {
  steps.push({ name: 'audit:static', cmd: process.execPath, argv: ['scripts/quality/audit-scan.mjs'] })
  if (fs.existsSync(path.join(repoRoot, 'dist'))) {
    steps.push({ name: 'bundle', cmd: process.execPath, argv: ['scripts/quality/bundle-check.mjs'] })
  }
}
if (!skipTests) {
  if (quick) {
    steps.push({ name: 'test:slice', cmd: process.execPath, argv: ['scripts/quality/test-slice.mjs', '--changed'] })
  } else {
    steps.push({ name: 'test', cmd: process.execPath, argv: [path.join('node_modules', 'vitest', 'vitest.mjs'), 'run', '--reporter=dot'] })
  }
}

const results = []
let failed = false

for (const step of steps) {
  const t0 = performance.now()
  const proc = spawnSync(step.cmd, step.argv, { cwd: repoRoot, encoding: 'utf8', maxBuffer: 20 * 1024 * 1024 })
  const ms = Math.round(performance.now() - t0)
  const ok = proc.status === 0
  const combined = `${proc.stdout || ''}\n${proc.stderr || ''}`

  let detail = ''
  if (ok) {
    const clean = stripAnsi(combined)
    if (step.name === 'guardrails') {
      const m = clean.match(/(\d+)\s+hard\s+error|\b(\d+)\s+warning/gi)
      if (m) detail = m.slice(0, 2).join(', ')
    } else if (step.name === 'test') {
      const m = clean.match(/Tests\s+[^\n]+/)
      if (m) detail = m[0].trim()
    } else if (step.name === 'test:slice') {
      const first = clean.trim().split('\n').filter(Boolean).pop()
      if (first) detail = first.trim().slice(0, 72)
    } else if (step.name === 'validate:airports' || step.name === 'audit:static' || step.name === 'bundle') {
      const lines = clean.trim().split('\n').filter(Boolean)
      const pick = step.name === 'bundle' ? lines[0] : lines[lines.length - 1]
      if (pick) detail = pick.trim().slice(0, 72)
    }
  } else {
    failed = true
  }

  const errLines = ok ? [] : summarizeFailure(combined, step.name)
  results.push({ name: step.name, ok, ms, detail, errors: errLines })

  if (!jsonMode) {
    const tag = ok ? 'PASS' : 'FAIL'
    const suffix = detail ? `  ${detail}` : ''
    console.log(`${tag} ${step.name.padEnd(18)} ${(ms / 1000).toFixed(2)}s${suffix}`)
    for (const line of errLines) console.log(`  ${line}`)
  }
  if (failed && failFast) break
}

if (jsonMode) {
  console.log(JSON.stringify({ ok: !failed, results }, null, 2))
} else {
  const totalMs = results.reduce((sum, r) => sum + r.ms, 0)
  const passCount = results.filter(r => r.ok).length
  console.log(`${failed ? 'GATE FAILED' : 'GATE OK'} (${passCount}/${results.length} passed, ${(totalMs / 1000).toFixed(2)}s)`)
}

process.exit(failed ? 1 : 0)
