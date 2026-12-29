#!/usr/bin/env node
/**
 * Static production-reliability audit scanner.
 * Replaces repeat full-repo manual QA sweeps with fast AST + pattern checks:
 *   1. localStorage / sessionStorage outside try/catch blocks
 *   2. useEffect adding listeners/observers/intervals/timeouts without returning cleanup
 *   3. VITE_-prefixed env vars matching secret/token/redis/password names
 *   4. console.log() inside src/model/ or src/view/canvas/
 *   5. Service worker navigation strategy check (index.html must not serve cache-first)
 *   6. api/ non-atomic Redis / Upstash patterns (when api/ directory exists)
 *
 * Usage:
 *   npm run audit:static
 *   Flags: --json, --strict (exit 1 on warnings too), --max <N> (default 25 per rule)
 */

import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { lineSpan, parseSource, rel, repoRoot, srcDir, walk } from './lib/code-index.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run audit:static [-- --strict] [--max N] [--json]')
  process.exit(0)
}
const jsonMode = args.includes('--json')
const strict = args.includes('--strict')
const maxIdx = args.indexOf('--max')
const maxPerRule = maxIdx >= 0 ? Math.max(5, Number(args[maxIdx + 1]) || 25) : 25

const findings = []

function add(severity, rule, file, line, msg) {
  findings.push({ severity, rule, file: rel(file), line, msg })
}

function insideTry(node) {
  let cur = node.parent
  while (cur) {
    if (ts.isTryStatement(cur)) return true
    cur = cur.parent
  }
  return false
}

const codeFiles = walk(srcDir, ['.ts', '.tsx'])

for (const file of codeFiles) {
  const rp = rel(file)
  const text = fs.readFileSync(file, 'utf8')
  const sf = parseSource(file, text)

  function visit(node) {
    // 1. Storage access outside try/catch
    if (ts.isIdentifier(node) && (node.text === 'localStorage' || node.text === 'sessionStorage')) {
      const parent = node.parent
      const isMemberBase = ts.isPropertyAccessExpression(parent) && parent.expression === node
      const isDirectCall = ts.isPropertyAccessExpression(parent) && parent.name && /getItem|setItem|removeItem|clear/.test(parent.name.text)
      if ((isMemberBase || isDirectCall) && !insideTry(node)) {
        const ln = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
        add('P1', 'storage-no-try', file, ln, `${node.text} used outside try/catch`)
      }
    }

    // 2. VITE_ secret prefix leak
    if (ts.isPropertyAccessExpression(node) && ts.isIdentifier(node.name)) {
      if (/^VITE_.*(SECRET|TOKEN|PASSWORD|PASS|REDIS|UPSTASH|PRIVATE|API_KEY)/i.test(node.name.text)) {
        const ln = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
        add('P0', 'vite-secret-leak', file, ln, `Client-exposed secret env var ${node.name.text}`)
      }
    }

    // 3. console.log in hot simulation / canvas layers
    if (
      (rp.startsWith('src/model/') || rp.startsWith('src/view/canvas/')) &&
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      ts.isIdentifier(node.expression.expression) &&
      node.expression.expression.text === 'console' &&
      node.expression.name.text === 'log'
    ) {
      const ln = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
      add('P2', 'hot-console-log', file, ln, 'console.log in sim/canvas path')
    }

    // 4. useEffect cleanup heuristic
    if (
      ts.isCallExpression(node) &&
      ts.isIdentifier(node.expression) &&
      node.expression.text === 'useEffect' &&
      node.arguments[0] &&
      (ts.isArrowFunction(node.arguments[0]) || ts.isFunctionExpression(node.arguments[0]))
    ) {
      const cb = node.arguments[0]
      const bodyText = cb.body.getText(sf)
      const attaches = /\b(addEventListener|setInterval|setTimeout|requestAnimationFrame|new\s+ResizeObserver|new\s+MutationObserver|new\s+IntersectionObserver)\b/.test(bodyText)
      const hasReturnCleanup = /return\s*\(\s*\)\s*=>|return\s+function|return\s+\w+/.test(bodyText)
      const isOneShotRafOrTimeout = /\bsetTimeout\b/.test(bodyText) && !/\baddEventListener|setInterval|ResizeObserver|MutationObserver|IntersectionObserver\b/.test(bodyText)
      if (attaches && !hasReturnCleanup) {
        const s = lineSpan(sf, node)
        add(isOneShotRafOrTimeout ? 'P2' : 'P1', 'effect-no-cleanup', file, s.start, 'useEffect attaches listener/timer/observer without cleanup return')
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(sf)
}

// 5. Service worker navigation freshness check
const swPath = path.join(repoRoot, 'scripts', 'build', 'service-worker.js')
if (fs.existsSync(swPath)) {
  const sw = fs.readFileSync(swPath, 'utf8')
  const navIdx = sw.indexOf('request.mode === "navigate"')
  if (navIdx >= 0) {
    const elseIdx = sw.indexOf('} else', navIdx)
    const snippet = sw.slice(navIdx, elseIdx > navIdx ? elseIdx : navIdx + 1400)
    const isNetworkFirst =
      snippet.includes('fetch(request).catch') ||
      (snippet.includes('fetch(request).then(') && snippet.includes('.catch('))
    if (!isNetworkFirst) {
      add('P0', 'sw-stale-index', swPath, 1, 'Service worker navigation handler is not network-first')
    }
  } else {
    add('P1', 'sw-no-nav-rule', swPath, 1, 'Service worker missing explicit navigate handler')
  }
}

// 6. Optional api/ Redis atomicity & VITE_ check
const apiDir = path.join(repoRoot, 'api')
if (fs.existsSync(apiDir)) {
  for (const file of walk(apiDir, ['.ts', '.js', '.mjs'])) {
    const lines = fs.readFileSync(file, 'utf8').split('\n')
    lines.forEach((line, idx) => {
      if (/VITE_.*(SECRET|TOKEN|REDIS|UPSTASH|KEY)/i.test(line)) {
        add('P0', 'api-vite-secret', file, idx + 1, 'VITE_-prefixed secret referenced in api/')
      }
      if (/redis/i.test(line) && /\.(get|scard|hlen)\(/.test(line) && !/eval|pipeline|multi/i.test(lines.slice(idx, idx + 6).join(' '))) {
        add('P1', 'redis-check-then-write', file, idx + 1, 'Possible non-atomic Redis read outside Lua/pipeline')
      }
    })
  }
}

const byRule = new Map()
for (const f of findings) {
  if (!byRule.has(f.rule)) byRule.set(f.rule, [])
  byRule.get(f.rule).push(f)
}

const p0Count = findings.filter(f => f.severity === 'P0').length
const p1Count = findings.filter(f => f.severity === 'P1').length
const p2Count = findings.filter(f => f.severity === 'P2').length

if (jsonMode) {
  console.log(JSON.stringify({ summary: { P0: p0Count, P1: p1Count, P2: p2Count }, findings }, null, 2))
} else if (!findings.length) {
  console.log('PASS audit:static (0 P0, 0 P1, 0 P2)')
} else {
  console.log(`audit:static: ${p0Count} P0, ${p1Count} P1, ${p2Count} P2`)
  for (const [rule, list] of [...byRule.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    console.log(`[${rule}] (${list.length})`)
    for (const item of list.slice(0, maxPerRule)) {
      console.log(`  ${item.severity} ${item.file}:L${item.line}  ${item.msg}`)
    }
    if (list.length > maxPerRule) console.log(`  ... +${list.length - maxPerRule} more`)
  }
}

process.exit(p0Count > 0 || (strict && findings.length > 0) ? 1 : 0)
