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

const args = process.argv.slice(2)
const jsonMode = args.includes('--json')
const targets = args.filter(a => !a.startsWith('--'))

if (!targets.length) {
  console.error('Usage: npm run context -- <file...> [--json]')
  process.exit(2)
}

const graph = buildImportGraph({ includeScripts: false })
const skillsDir = path.join(repoRoot, '.agents', 'skills')
const allSkills = fs.existsSync(skillsDir)
  ? fs.readdirSync(skillsDir).filter(d => fs.existsSync(path.join(skillsDir, d, 'SKILL.md'))).sort()
  : []

const SKILL_HINTS = [
  { match: /brain\/(index|event-bus|realism-enforcer|plane-brain)\.ts/i, skills: ['engine-airport-brain'] },
  { match: /arrivals-engine|arrival-queue|flight\/arrival/i, skills: ['engine-arrivals'] },
  { match: /departures-engine|01-airspace\/flight-deck-flow-sub/i, skills: ['engine-departures'] },
  { match: /surface-engine|surface\/rails|taxi-turn-fillet|blocker-diagnostics|exit-availability/i, skills: ['engine-surface'] },
  { match: /gse-engine|gse-roles|gse-physics|vehicle-kinematics/i, skills: ['engine-gse'] },
  { match: /surface\/airside|engines\/surface\/index/i, skills: ['engine-airside'] },
  { match: /engines\/gate\/|03-gate-turnaround\//i, skills: ['engine-gate'] },
  { match: /airport-ops-engine|ops\/timetable|model\/realism\//i, skills: ['engine-airport-ops'] },
  { match: /landside-engine|people-flow/i, skills: ['engine-landside'] },
  { match: /weather-engine|winter-deicing-sub|weather-instrument/i, skills: ['engine-weather'] },
  { match: /comms-engine|vhf-radio|audio\/audio/i, skills: ['engine-comms'] },
  { match: /safety-engine|flight\/safety/i, skills: ['engine-safety'] },
  { match: /session-engine|secureSave/i, skills: ['engine-session'] },
  { match: /brain\/tcas/i, skills: ['engine-tcas'] },
  { match: /physics-world|flight\/physics/i, skills: ['engine-physics'] },
  { match: /flight-trace-engine/i, skills: ['engine-flight-trace'] },
  { match: /mece-domains|orchestrators\/|engine-registry|orchestrator-registry|engines\/(0[1-9]|1[0-3])-/i, skills: ['engine-mece-domains'] },
  { match: /taxi|rails|hold|fillet|surface-engine/i, skills: ['taxiway-direction-contract', 'taxiway-hold-geometry', 'taxiway-node-signs', 'taxiway-route-overlay', 'taxiway-runway-access', 'taxiway-stroke-layers', 'surface-graph-authoring', 'surface-clearance-regression'] },
  { match: /stand|gate|jetbridge|vdgs|igom|pushback|gse/i, skills: ['stand-apron-detail', 'stand-arrival-recycle', 'stand-compatibility', 'stand-local-frame', 'stand-pushback-envelope', 'stand-state-derive'] },
  { match: /alder|airport|chart|layout-types/i, skills: ['airport-chart-provenance', 'surface-schematic-disclosure'] },
  { match: /view\/canvas|Scope\.tsx|day-night|lod/i, skills: ['surface-canvas-hidpi', 'surface-lod-budget', 'surface-night-contrast', 'surface-mobile-hit-targets'] },
  { match: /view\/ui|view\/components|styles\//i, skills: ['improve-ui', 'ui-ux-pro-max', 'surface-mobile-hit-targets'] },
  { match: /model\/(brain|engines|flight|realism)/i, skills: ['realism-guardrails', 'plan-build-modes'] },
  { match: /service-worker|verify-build|offline/i, skills: ['surface-offline-doubleclick', 'surface-hosted-upgrade', 'surface-release-audit'] }
]

const pack = []
const suggestedSkills = new Set()
const rules = new Set()
const tests = new Set()

for (const raw of targets) {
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

  for (const hint of SKILL_HINTS) {
    if (hint.match.test(rp)) {
      for (const sk of hint.skills) {
        if (allSkills.includes(sk)) suggestedSkills.add(sk)
      }
    }
  }

  if (rp.startsWith('src/model/')) rules.add('src/model/ DOM-free & deterministic (no Math.random/Date.now/React)')
  if (rp.startsWith('src/view/canvas/')) rules.add('src/view/canvas/ read-only on SimState (no ui/ imports)')
  if (rp === 'src/model/index.ts') rules.add('Do not grow src/model/index.ts')
  if (rp.endsWith('.css')) rules.add('No new !important or duplicate CSS selectors')
  if (rp.includes('/airports/')) rules.add('Airport data declarative; verify with npm run validate:airports')

  pack.push({ file: rp, lines, fanIn: directImporters.length, directSrc: directSrc.slice(0, 8), exports: exps.slice(0, 12), symbols: syms.slice(0, 12) })
}

const out = {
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
console.log(`Next: npm run peek -- <file>:<symbol>  |  npm run test:slice -- ${targets[0]}`)
