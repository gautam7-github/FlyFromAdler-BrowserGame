#!/usr/bin/env node
/**
 * TWR CTRL — Zero-Dependency Static Guardrails & Realism Checker
 *
 * Enforces hard architectural invariants (exit 1 on failure) and tracks
 * known realism & structural tech debt (warnings).
 *
 * Usage:
 *   node scripts/guardrails.mjs [--json]
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const sourceDir = path.resolve(__dirname, '../..')
const srcDir = path.join(sourceDir, 'src')
const jsonMode = process.argv.includes('--json')

const errors = []
const warnings = []

function walk(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, exts))
    else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

function rel(filePath) {
  return path.relative(sourceDir, filePath)
}

function scanPattern(files, regex, onMatch) {
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n')
    lines.forEach((line, idx) => {
      const trimmed = line.trim()
      if (trimmed.startsWith('//') || trimmed.startsWith('*')) return
      if (regex.test(line)) onMatch(file, idx + 1, trimmed)
    })
  }
}

// ---------------------------------------------------------------------------
// HARD GATE 1: src/model/ must be 100% DOM-free
// ---------------------------------------------------------------------------
const simFiles = walk(path.join(srcDir, 'model'), ['.ts', '.tsx'])
scanPattern(
  simFiles,
  /\b(window\.(document|location|localStorage|sessionStorage|navigator|addEventListener|requestAnimationFrame|innerWidth|innerHeight|__ATC_SIM__)|document\.(getElementById|querySelector|createElement|body|documentElement)|localStorage|sessionStorage|navigator\.|requestAnimationFrame)\b|from\s+['"]react['"]/,
  (file, line, text) => {
    errors.push({
      rule: 'sim-dom-free',
      file: rel(file),
      line,
      message: `DOM/browser/React reference forbidden in src/model/: ${text.slice(0, 80)}`
    })
  }
)

// ---------------------------------------------------------------------------
// HARD GATE 2: src/model/ must be deterministic (no Math.random / Date.now)
// ---------------------------------------------------------------------------
scanPattern(
  simFiles,
  /\bMath\.random\s*\(|\bDate\.now\s*\(|\bnew\s+Date\s*\(/,
  (file, line, text) => {
    // Allow the single session-init fallback when caller omits a seed
    if (rel(file) === 'src/model/index.ts' && /o\.seed\s*=/.test(text)) return
    errors.push({
      rule: 'sim-deterministic',
      file: rel(file),
      line,
      message: `Non-deterministic call forbidden in src/model/: ${text.slice(0, 80)}`
    })
  }
)

// ---------------------------------------------------------------------------
// HARD GATE 3: src/view/canvas/ must not mutate simulation state
// ---------------------------------------------------------------------------
const renderFiles = walk(path.join(srcDir, 'view', 'canvas'), ['.ts', '.tsx'])
scanPattern(
  renderFiles,
  /\bsim\.(step|command|configureWeather|changeConfiguration|rewind|recover|setFollowMe|surfaceClear)\s*\(/,
  (file, line, text) => {
    errors.push({
      rule: 'render-read-only',
      file: rel(file),
      line,
      message: `Render layer must not mutate simulation state: ${text.slice(0, 80)}`
    })
  }
)

// ---------------------------------------------------------------------------
// HARD GATE 4: Do not grow the src/model/index.ts monolith (cap: 2000 lines)
// ---------------------------------------------------------------------------
const simIndexPath = path.join(srcDir, 'model', 'index.ts')
if (fs.existsSync(simIndexPath)) {
  const lineCount = fs.readFileSync(simIndexPath, 'utf8').split('\n').length
  const MAX_SIM_INDEX_LINES = 2000
  if (lineCount > MAX_SIM_INDEX_LINES) {
    errors.push({
      rule: 'sim-monolith-cap',
      file: rel(simIndexPath),
      line: lineCount,
      message: `src/model/index.ts has ${lineCount} lines (cap ${MAX_SIM_INDEX_LINES}). Extract new logic into focused modules.`
    })
  } else if (lineCount > 500) {
    warnings.push({
      rule: 'sim-monolith-debt',
      file: rel(simIndexPath),
      line: lineCount,
      message: `src/model/index.ts is ${lineCount} lines (target < 300 lines after Phase 0 decomposition).`
    })
  }
}

// ---------------------------------------------------------------------------
// HARD GATE 5: Airport JSON integrity & feature preservation
// ---------------------------------------------------------------------------
for (const code of ['egll']) {
  const file = path.join(srcDir, 'model', 'data', `${code}.json`)
  if (!fs.existsSync(file)) {
    errors.push({ rule: 'airport-json-exists', file: rel(file), line: 1, message: 'Missing airport JSON file.' })
    continue
  }
  try {
    const data = JSON.parse(fs.readFileSync(file, 'utf8'))
    const nodes = data.graph?.nodes ?? []
    const dualBridgeCount = nodes.filter(n => n.bridges === 2).length
    const remoteCount = nodes.filter(n => n.remoteOps === true).length
    if (dualBridgeCount === 0) {
      errors.push({
        rule: 'airport-feature-preservation',
        file: rel(file),
        line: 1,
        message: `${code.toUpperCase()} has 0 dual-bridge stands.`
      })
    }
    if (remoteCount === 0) {
      errors.push({
        rule: 'airport-feature-preservation',
        file: rel(file),
        line: 1,
        message: `${code.toUpperCase()} has 0 remoteOps bays.`
      })
    }
  } catch (err) {
    errors.push({ rule: 'airport-json-valid', file: rel(file), line: 1, message: `Invalid JSON: ${err.message}` })
  }
}

// ---------------------------------------------------------------------------
// WARNING TRACKERS: Architectural & Realism Debt
// ---------------------------------------------------------------------------
scanPattern(renderFiles, /from\s+['"]\.\.\/ui\//, (file, line, text) => {
  warnings.push({
    rule: 'render-ui-coupling',
    file: rel(file),
    line,
    message: `Render imports from ui/ (extract shared types/formatters to src/shared/): ${text}`
  })
})

const cssFiles = walk(path.join(srcDir, 'view', 'styles'), ['.css'])
let importantCount = 0
for (const file of cssFiles) {
  const matches = fs.readFileSync(file, 'utf8').match(/!important/g)
  if (matches) importantCount += matches.length
}
if (importantCount > 0) {
  warnings.push({
    rule: 'css-important-debt',
    file: 'src/view/styles/*.css',
    line: 1,
    message: `${importantCount} !important declarations across UI stylesheets (target: 0 via CSS @layer consolidation).`
  })
}

scanPattern(simFiles, /setupFinal\([^)]*12\s*\*\s*NM/, (file, line) => {
  warnings.push({
    rule: 'realism-goaround-teleport',
    file: rel(file),
    line,
    message: 'Go-around rejoin teleports aircraft onto 12 NM final instead of flying missed approach / radar vectors.'
  })
})

scanPattern(simFiles, /r\.id\s*===\s*['"]28L['"]/, (file, line) => {
  warnings.push({
    rule: 'realism-hardcoded-glideslope',
    file: rel(file),
    line,
    message: 'Hardcoded glideslope for runway 28L instead of reading r.ils.glide from airport JSON.'
  })
})

// ---------------------------------------------------------------------------
// HARD GATE 6: MECE 13-Domain Isolation & Zero-Mutation Orchestrators
// ---------------------------------------------------------------------------
const enginesDir = path.join(srcDir, 'model', 'engines')
const domainFolders = fs.existsSync(enginesDir)
  ? fs.readdirSync(enginesDir).filter(n => /^(0[1-9]|1[0-3])-/.test(n))
  : []
for (const folder of domainFolders) {
  const dFiles = walk(path.join(enginesDir, folder), ['.ts', '.tsx'])
  scanPattern(
    dFiles,
    /(from\s+|import\s*\(\s*|^\s*import\s+)['"](?:\.\.\/)+((0[1-9]|1[0-3])-[^'"/]+|orchestrators)/,
    (file, line, text) => {
      errors.push({
        rule: 'mece-no-cross-domain-import',
        file: rel(file),
        line,
        message: `Domain ${folder} must not import sibling domains or orchestrators: ${text.slice(0, 80)}`
      })
    }
  )
  scanPattern(dFiles, /flight-trace-engine/, (file, line, text) => {
    errors.push({
      rule: 'mece-trace-isolated',
      file: rel(file),
      line,
      message: `flight-trace-engine must stay outside EngineRegistry/domains: ${text.slice(0, 80)}`
    })
  })
}

const orchDir = path.join(enginesDir, 'orchestrators')
if (fs.existsSync(orchDir)) {
  const oFiles = walk(orchDir, ['.ts', '.tsx'])
  scanPattern(
    oFiles,
    /\bstate(?:\.[a-zA-Z0-9_]+|\[[^\]]+\])+\s*(=[^=]|(\+\+|--|\+=|-=)|\.(push|pop|shift|unshift|splice)\s*\()|\bdelete\s+state\b|\bObject\.assign\s*\(\s*state\b/,
    (file, line, text) => {
      errors.push({
        rule: 'mece-orchestrator-read-only',
        file: rel(file),
        line,
        message: `Orchestrators must never mutate SimState directly: ${text.slice(0, 80)}`
      })
    }
  )
}

for (const regFile of [
  path.join(srcDir, 'model', 'brain', 'engine-registry.ts'),
  path.join(enginesDir, 'mece-domains.ts'),
]) {
  if (!fs.existsSync(regFile)) continue
  scanPattern([regFile], /flight-trace-engine/, (file, line, text) => {
    errors.push({
      rule: 'mece-trace-isolated',
      file: rel(file),
      line,
      message: `flight-trace-engine must stay outside EngineRegistry: ${text.slice(0, 80)}`
    })
  })
}

// ---------------------------------------------------------------------------
// Report
// ---------------------------------------------------------------------------
const summary = {
  ok: errors.length === 0,
  errorCount: errors.length,
  warningCount: warnings.length,
  errors,
  warnings
}

if (jsonMode) {
  console.log(JSON.stringify(summary, null, 2))
} else {
  console.log(`TWR CTRL Guardrails: ${errors.length} error(s), ${warnings.length} tracked debt warning(s)`)
  if (errors.length > 0) {
    console.log('\nHARD FAILURES:')
    for (const e of errors) {
      console.log(`  [FAIL] ${e.rule} (${e.file}:${e.line}) — ${e.message}`)
    }
  }
  if (warnings.length > 0) {
    console.log('\nTRACKED REALISM & ARCHITECTURE DEBT:')
    for (const w of warnings) {
      console.log(`  [WARN] ${w.rule} (${w.file}:${w.line}) — ${w.message}`)
    }
  }
}

process.exit(errors.length > 0 ? 1 : 0)
