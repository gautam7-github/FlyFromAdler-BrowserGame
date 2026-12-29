#!/usr/bin/env node
/**
 * One-shot LLM task briefing packager.
 * Combines symbol location, blast radius, covering tests, matching .agents/skills/,
 * and triggered AGENTS.md rules into ~30 lines so an agent starts editing in 1 turn.
 *
 * Usage:
 *   npm run context -- src/model/brain/tcas.ts
 *   npm run context -- src/model/engines/surface-engine.ts src/view/canvas/taxiways.ts
 *   Flags: --json
 */

import fs from 'node:fs'
import path from 'node:path'
import { absFromArg, buildImportGraph, collectSymbols, rel, repoRoot } from './lib/code-index.mjs'
import { getRulesForPath, getSkillsForPath, matchTaskRoutes } from './lib/rules.mjs'

const args = process.argv.slice(2)
if (args.includes('--help') || args.includes('-h')) {
  console.log('Usage: npm run context -- <file|query...> [--json]')
  process.exit(0)
}
const jsonMode = args.includes('--json')
const rawTargets = args.filter(a => !a.startsWith('--'))

if (!rawTargets.length) {
  console.error('Usage: npm run context -- <file|query...> [--json]')
  process.exit(2)
}

const graph = buildImportGraph({ includeScripts: false })
const skillsDir = path.join(repoRoot, '.agents', 'skills')
const allSkills = fs.existsSync(skillsDir)
  ? fs.readdirSync(skillsDir).filter(d => fs.existsSync(path.join(skillsDir, d, 'SKILL.md'))).sort()
  : []

// Expand non-path queries via TASK_ROUTES or filename substring match.
const resolvedTargets = []
const matchedRouteNames = new Set()
const seenTarget = new Set()
for (const raw of rawTargets) {
  const direct = absFromArg(raw)
  if (direct && fs.existsSync(direct)) {
    const rp = rel(direct)
    if (!seenTarget.has(rp)) {
      seenTarget.add(rp)
      resolvedTargets.push(rp)
    }
    continue
  }
  const routeHits = matchTaskRoutes(raw)
  if (routeHits.length) {
    matchedRouteNames.add(routeHits[0].task)
    for (const f of routeHits[0].files.slice(0, 4)) {
      if (!seenTarget.has(f)) {
        seenTarget.add(f)
        resolvedTargets.push(f)
      }
    }
    continue
  }
  const lower = raw.toLowerCase()
  const fileHits = graph.files
    .map(rel)
    .filter(rp => rp.startsWith('src/') && rp.toLowerCase().includes(lower))
    .slice(0, 3)
  if (fileHits.length) {
    for (const f of fileHits) {
      if (!seenTarget.has(f)) {
        seenTarget.add(f)
        resolvedTargets.push(f)
      }
    }
  } else {
    resolvedTargets.push(raw)
  }
}

const pack = []
const suggestedSkills = new Set()
const rules = new Set()
const tests = new Set()

for (const raw of resolvedTargets) {
  const abs = absFromArg(raw)
  if (!abs || !fs.existsSync(abs)) {
    pack.push({ file: raw, missing: true })
    continue
  }
  const rp = rel(abs)
  const text = fs.readFileSync(abs, 'utf8')
  const lines = text.split('\n').length
  const isCode = /\.(ts|tsx|js|mjs)$/.test(rp)
  const exps = isCode ? [...(graph.exportsOf.get(abs) ?? [])].sort() : []
  const syms = isCode ? collectSymbols(abs, text).filter(s => !s.parent).map(s => `${s.name}@L${s.start}`) : []
  const directImporters = [...(graph.importersOf.get(abs) ?? [])].map(rel).sort()
  const directSrc = directImporters.filter(f => !f.startsWith('tests/'))
  for (const t of directImporters.filter(f => f.startsWith('tests/'))) tests.add(t)

  for (const sk of getSkillsForPath(rp, allSkills)) suggestedSkills.add(sk)
  for (const rule of getRulesForPath(rp)) rules.add(rule)

  pack.push({ file: rp, lines, fanIn: directImporters.length, directSrc: directSrc.slice(0, 8), exports: exps.slice(0, 12), symbols: syms.slice(0, 12) })
}

const out = {
  ...(matchedRouteNames.size ? { routes: [...matchedRouteNames] } : {}),
  files: pack,
  tests: [...tests].sort().slice(0, 12),
  skills: [...suggestedSkills].sort().slice(0, 8),
  rules: [...rules].sort()
}

if (jsonMode) {
  console.log(JSON.stringify(out, null, 2))
  process.exit(0)
}

console.log(`CONTEXT PACK (${pack.length} target${pack.length === 1 ? '' : 's'})`)
if (matchedRouteNames.size) console.log(`Route: ${[...matchedRouteNames].join(', ')}`)
for (const f of pack) {
  if (f.missing) {
    console.log(`- ${f.file}  [NOT FOUND]`)
    continue
  }
  console.log(`- ${f.file} (${f.lines}L, fan-in:${f.fanIn})`)
  if (f.exports.length) console.log(`  exports: ${f.exports.join(', ')}${f.exports.length === 12 ? ', ...' : ''}`)
  else if (f.symbols.length) console.log(`  symbols: ${f.symbols.join(', ')}`)
  if (f.directSrc.length) console.log(`  callers: ${f.directSrc.join(', ')}`)
}
if (out.tests.length) console.log(`Tests: ${out.tests.join(', ')}`)
if (out.skills.length) console.log(`Skills: ${out.skills.join(', ')}`)
if (out.rules.length) console.log(`Rules: ${out.rules.join(' | ')}`)
console.log(`Next: npm run peek -- <file>:<symbol>  |  npm run test:slice -- ${resolvedTargets[0]}`)
