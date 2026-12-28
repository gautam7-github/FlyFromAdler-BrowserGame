#!/usr/bin/env node
/**
 * TWR CTRL — Detailed On-Demand Repo Map Generator (Zero Extra Dependencies)
 *
 * Uses the already-installed TypeScript parser (syntax-only, no type-checker)
 * to generate a sharded, highly detailed repository map:
 *   - docs/REPO_MAP.md         (compact master index, hotspots, file manifest)
 *   - docs/repo-map/*.md       (detailed per-layer symbol, type, dep, CSS & test maps)
 *
 * On-demand CLI:
 *   npm run map                    Rebuild all map files
 *   npm run map -- --check         Exit 1 if generated map differs from disk
 *   npm run map -- --file <path>   Print live detailed breakdown of one file
 *   npm run map -- --find <query>  Search symbols, blocks, CSS & tests in shards
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const startMs = performance.now()
const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')
const srcDir = path.join(repoRoot, 'src')
const scriptsDir = path.join(repoRoot, 'scripts')
const testsDir = path.join(repoRoot, 'tests')
const masterFile = path.join(repoRoot, 'docs', 'REPO_MAP.md')
const shardsDir = path.join(repoRoot, 'docs', 'repo-map')

const args = process.argv.slice(2)
const checkMode = args.includes('--check')
const fileFlagIdx = args.indexOf('--file')
const fileTargetArg = fileFlagIdx >= 0 ? args[fileFlagIdx + 1] : null
const findFlagIdx = args.indexOf('--find')
const findQueryArg = findFlagIdx >= 0 ? args[findFlagIdx + 1] : null

function walk(dir, exts) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, exts))
    else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

function rel(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join('/')
}

function countLines(text) {
  if (!text) return 0
  let count = 1
  for (let i = 0; i < text.length; i++) {
    if (text.charCodeAt(i) === 10) count++
  }
  return count
}

function compact(text, maxLen = 78) {
  const oneLine = text.replace(/\s+/g, ' ').trim()
  return oneLine.length > maxLen ? `${oneLine.slice(0, maxLen - 3)}...` : oneLine
}

function isExported(node) {
  return Boolean(
    node.modifiers?.some(
      m => m.kind === ts.SyntaxKind.ExportKeyword || m.kind === ts.SyntaxKind.DefaultKeyword
    )
  )
}

function span(sf, node) {
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
  const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1
  return { start, end, len: end - start + 1 }
}

function fmtLine(s) {
  return s.start === s.end ? `L${s.start}` : `L${s.start}-L${s.end}`
}

function parseSource(filePath, text) {
  const ext = path.extname(filePath)
  const kind =
    ext === '.tsx' ? ts.ScriptKind.TSX :
    ext === '.jsx' ? ts.ScriptKind.JSX :
    ext === '.mjs' || ext === '.js' ? ts.ScriptKind.JS :
    ts.ScriptKind.TS
  return ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, kind)
}

function resolveLocalImport(fromFile, spec, knownFiles) {
  if (!spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(fromFile), spec)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx')
  ]
  for (const cand of candidates) {
    if (knownFiles.has(cand)) return cand
  }
  return null
}

function formatParams(sf, params) {
  if (!params || params.length === 0) return ''
  const parts = params.map(p => {
    const name = p.name.getText(sf)
    const opt = p.questionToken ? '?' : ''
    const type = p.type ? `: ${compact(p.type.getText(sf), 22)}` : ''
    return `${name}${opt}${type}`
  })
  return compact(parts.join(', '), 64)
}

function formatReturnType(sf, node) {
  return node.type ? `: ${compact(node.type.getText(sf), 28)}` : ''
}

function formatObjectKeys(objLit, maxKeys = 14) {
  const keys = []
  for (const prop of objLit.properties) {
    if (ts.isSpreadAssignment(prop)) {
      keys.push('...')
      continue
    }
    if (prop.name && (ts.isIdentifier(prop.name) || ts.isStringLiteralLike(prop.name) || ts.isNumericLiteral(prop.name))) {
      keys.push(prop.name.text)
    }
  }
  if (keys.length === 0) return ''
  const shown = keys.slice(0, maxKeys).join(', ')
  return keys.length > maxKeys ? `{ ${shown}, +${keys.length - maxKeys} }` : `{ ${shown} }`
}

function formatMembers(sf, members, maxItems = 16) {
  const names = []
  for (const m of members) {
    if (m.name && (ts.isIdentifier(m.name) || ts.isStringLiteralLike(m.name))) {
      const opt = m.questionToken ? '?' : ''
      names.push(`${m.name.text}${opt}`)
    } else if (ts.isIndexSignatureDeclaration(m)) {
      names.push('[index]')
    }
  }
  if (names.length === 0) return ''
  const shown = names.slice(0, maxItems).join(', ')
  return names.length > maxItems ? `{ ${shown}, +${names.length - maxItems} }` : `{ ${shown} }`
}

function extractTsBannerComments(text) {
  const lines = text.split('\n')
  const hits = []
  for (let i = 0; i < lines.length; i++) {
    const t = lines[i].trim()
    if (!/^(?:\/\/|\/\*)\s*[─=-]{3,}\s*/.test(t)) continue
    const label = t
      .replace(/^(?:\/\/|\/\*)\s*[─=-]+\s*/, '')
      .replace(/\s*[─=-]+\s*\*\/$/, '')
      .replace(/\s*[─=-]+$/, '')
      .trim()
    if (label.length >= 3) hits.push({ line: i + 1, label: compact(label, 68) })
  }
  return hits
}

function summarizeSwitch(sf, node) {
  const expr = compact(node.expression.getText(sf), 26)
  const cases = []
  for (const clause of node.caseBlock.clauses) {
    if (ts.isDefaultClause(clause)) cases.push('default')
    else cases.push(compact(clause.expression.getText(sf), 18))
  }
  const shown = cases.slice(0, 12).join(', ')
  const tail = cases.length > 12 ? `, +${cases.length - 12}` : ''
  return `switch(${expr}) [${shown}${tail}]`
}

function collectNested(sf, block, depth, out) {
  if (!block || !ts.isBlock(block) || depth > 3) return
  const indent = '  '.repeat(depth)

  for (const stmt of block.statements) {
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const s = span(sf, stmt)
      if (s.len >= 3) {
        out.push(`${indent}- \`fn ${stmt.name.text}(${formatParams(sf, stmt.parameters)})${formatReturnType(sf, stmt)}\` \`${fmtLine(s)}\``)
        if (s.len >= 60) collectNested(sf, stmt.body, depth + 1, out)
      }
    } else if (ts.isVariableStatement(stmt)) {
      const s = span(sf, stmt)
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name) || !decl.initializer) continue
        const init = decl.initializer
        if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
          if (s.len >= 4) {
            out.push(`${indent}- \`${decl.name.text}(${formatParams(sf, init.parameters)})${formatReturnType(sf, init)}\` \`${fmtLine(s)}\``)
            if (s.len >= 60) collectNested(sf, init.body, depth + 1, out)
          }
        } else if (ts.isCallExpression(init) && ts.isIdentifier(init.expression)) {
          const callee = init.expression.text
          if ((callee === 'useCallback' || callee === 'useMemo') && s.len >= 5) {
            const deps = init.arguments[1] ? compact(init.arguments[1].getText(sf), 34) : ''
            const depStr = deps ? ` ${deps}` : ''
            out.push(`${indent}- \`${decl.name.text} = ${callee}(${depStr.trim()})\` \`${fmtLine(s)}\``)
          }
        }
      }
    } else if (ts.isExpressionStatement(stmt) && ts.isCallExpression(stmt.expression)) {
      const call = stmt.expression
      if (ts.isIdentifier(call.expression) && call.expression.text === 'useEffect') {
        const s = span(sf, stmt)
        if (s.len >= 6) {
          const deps = call.arguments[1] ? compact(call.arguments[1].getText(sf), 40) : ''
          out.push(`${indent}- \`useEffect(${deps})\` \`${fmtLine(s)}\``)
        }
      }
    } else if (ts.isSwitchStatement(stmt)) {
      const s = span(sf, stmt)
      if (s.len >= 20 || stmt.caseBlock.clauses.length >= 5) {
        out.push(`${indent}- \`${summarizeSwitch(sf, stmt)}\` \`${fmtLine(s)}\``)
      }
    } else if (ts.isReturnStatement(stmt) && stmt.expression && ts.isObjectLiteralExpression(stmt.expression)) {
      for (const prop of stmt.expression.properties) {
        if ((ts.isMethodDeclaration(prop) || ts.isPropertyAssignment(prop)) && prop.name && ts.isIdentifier(prop.name)) {
          const fnNode = ts.isMethodDeclaration(prop)
            ? prop
            : (ts.isArrowFunction(prop.initializer) || ts.isFunctionExpression(prop.initializer))
              ? prop.initializer
              : null
          const ps = span(sf, prop)
          if (fnNode && ps.len >= 3) {
            out.push(`${indent}- \`return.${prop.name.text}(${formatParams(sf, fnNode.parameters)})${formatReturnType(sf, fnNode)}\` \`${fmtLine(ps)}\``)
            if (ps.len >= 80 && fnNode.body) collectNested(sf, fnNode.body, depth + 1, out)
          }
        }
      }
    }
  }
}

function extractTsFile(filePath, text, knownFiles) {
  const sf = parseSource(filePath, text)
  const entries = []
  const imports = new Set()
  const reexports = new Set()

  for (const stmt of sf.statements) {
    if (ts.isImportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const resolved = resolveLocalImport(filePath, stmt.moduleSpecifier.text, knownFiles)
      if (resolved) imports.add(resolved)
      continue
    }
    if (ts.isExportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
      const resolved = resolveLocalImport(filePath, stmt.moduleSpecifier.text, knownFiles)
      if (resolved) {
        imports.add(resolved)
        reexports.add(resolved)
      }
      const clause = stmt.exportClause
      if (clause && ts.isNamedExports(clause)) {
        const names = clause.elements.map(e => e.name.text).slice(0, 10).join(', ')
        const more = clause.elements.length > 10 ? `, +${clause.elements.length - 10}` : ''
        entries.push(`  - \`re-export { ${names}${more} } from "${stmt.moduleSpecifier.text}"\` \`${fmtLine(span(sf, stmt))}\``)
      } else {
        entries.push(`  - \`re-export * from "${stmt.moduleSpecifier.text}"\` \`${fmtLine(span(sf, stmt))}\``)
      }
      continue
    }

    const exp = isExported(stmt) ? 'export ' : ''

    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      const s = span(sf, stmt)
      if (exp || s.len >= 3) {
        entries.push(`  - \`${exp}fn ${stmt.name.text}(${formatParams(sf, stmt.parameters)})${formatReturnType(sf, stmt)}\` \`${fmtLine(s)}\``)
        if (s.len >= 80) collectNested(sf, stmt.body, 2, entries)
      }
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      const s = span(sf, stmt)
      entries.push(`  - \`${exp}class ${stmt.name.text}\` \`${fmtLine(s)}\``)
      for (const member of stmt.members) {
        if (ts.isConstructorDeclaration(member)) {
          entries.push(`    - \`constructor(${formatParams(sf, member.parameters)})\` \`${fmtLine(span(sf, member))}\``)
        } else if (
          (ts.isMethodDeclaration(member) || ts.isGetAccessorDeclaration(member) || ts.isSetAccessorDeclaration(member)) &&
          member.name &&
          ts.isIdentifier(member.name)
        ) {
          const kind = ts.isGetAccessorDeclaration(member) ? 'get ' : ts.isSetAccessorDeclaration(member) ? 'set ' : ''
          const ms = span(sf, member)
          entries.push(`    - \`${kind}${stmt.name.text}.${member.name.text}(${formatParams(sf, member.parameters)})${formatReturnType(sf, member)}\` \`${fmtLine(ms)}\``)
          if (ms.len >= 80 && member.body) collectNested(sf, member.body, 3, entries)
        }
      }
    } else if (ts.isInterfaceDeclaration(stmt)) {
      const s = span(sf, stmt)
      if (exp || s.len >= 4) {
        const body = formatMembers(sf, stmt.members)
        const suffix = body ? ` ${body}` : ''
        entries.push(`  - \`${exp}interface ${stmt.name.text}${suffix}\` \`${fmtLine(s)}\``)
      }
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      const s = span(sf, stmt)
      if (exp || s.len >= 3) {
        const preview = compact(stmt.type.getText(sf), 72)
        entries.push(`  - \`${exp}type ${stmt.name.text} = ${preview}\` \`${fmtLine(s)}\``)
      }
    } else if (ts.isEnumDeclaration(stmt)) {
      const s = span(sf, stmt)
      const members = stmt.members.map(m => m.name.getText(sf))
      const shown = members.slice(0, 14).join(', ')
      const tail = members.length > 14 ? `, +${members.length - 14}` : ''
      entries.push(`  - \`${exp}enum ${stmt.name.text} { ${shown}${tail} }\` \`${fmtLine(s)}\``)
    } else if (ts.isVariableStatement(stmt)) {
      const s = span(sf, stmt)
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue
        const init = decl.initializer
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          if (exp || s.len >= 4) {
            entries.push(`  - \`${exp}const ${decl.name.text}(${formatParams(sf, init.parameters)})${formatReturnType(sf, init)}\` \`${fmtLine(s)}\``)
            if (s.len >= 80) collectNested(sf, init.body, 2, entries)
          }
        } else if (exp || s.len >= 8) {
          let detail = ''
          if (init && ts.isObjectLiteralExpression(init) && init.properties.length >= 4) {
            detail = ` ${formatObjectKeys(init)}`
          } else if (init && ts.isArrayLiteralExpression(init)) {
            detail = ` [${init.elements.length}]`
          } else if (init && ts.isCallExpression(init) && ts.isIdentifier(init.expression)) {
            detail = ` = ${init.expression.text}(...)`
          }
          entries.push(`  - \`${exp}const ${decl.name.text}${detail}\` \`${fmtLine(s)}\``)
        }
      }
    }
  }

  const banners = extractTsBannerComments(text)
  const flags = [...new Set([...text.matchAll(/--[a-z][a-z0-9-]*/g)].map(m => m[0]))]
    .filter(f => !['--no-verify', '--v3-', '--al-'].some(skip => f === skip))
    .slice(0, 12)

  return {
    lines: countLines(text),
    entries,
    banners,
    imports: [...imports].sort(),
    reexports: [...reexports].sort(),
    symbolCount: entries.length,
    flags
  }
}

function extractCssDetail(text) {
  const lines = text.split('\n')
  const sections = []
  const atRules = []
  const tokens = []
  let depth = 0
  let blockStart = 0
  let blockHeader = ''

  for (let i = 0; i < lines.length; i++) {
    const raw = lines[i]
    const trimmed = raw.trim()
    const ln = i + 1

    if (depth === 0 && trimmed.startsWith('/*')) {
      if (!/^\/\*\s*[=\-─*]{3,}$/.test(trimmed)) {
        const label = trimmed
          .replace(/^\/\*\s*/, '')
          .replace(/\s*\*\/\s*$/, '')
          .replace(/^[=\-─]+\s*/, '')
          .replace(/\s*[=\-─]+$/, '')
          .trim()
        if (label.length >= 3) sections.push(`- \`${compact(label, 68)}\` \`L${ln}\``)
      }
    }

    if (depth === 0 && /^@(media|keyframes|layer|supports|container)\b/.test(trimmed)) {
      blockHeader = compact(trimmed.replace(/\{.*$/, ''), 64)
      blockStart = ln
    }

    if (/^--[a-zA-Z0-9-]+\s*:/.test(trimmed)) {
      const m = trimmed.match(/^(--[a-zA-Z0-9-]+)\s*:/)
      if (m) tokens.push(m[1])
    }

    const opens = (raw.match(/\{/g) ?? []).length
    const closes = (raw.match(/\}/g) ?? []).length
    const prevDepth = depth
    depth = Math.max(0, depth + opens - closes)

    if (prevDepth > 0 && depth === 0 && blockHeader) {
      atRules.push(`- \`${blockHeader}\` \`L${blockStart}-L${ln}\``)
      blockHeader = ''
    }
  }

  return { lines: lines.length, sections, atRules, tokenCount: new Set(tokens).size }
}

function summarizeJsonShape(val, depth = 0) {
  if (val === null) return 'null'
  if (Array.isArray(val)) {
    if (val.length === 0) return '[]'
    if (depth >= 2) return `[${val.length}]`
    const first = val[0]
    if (first && typeof first === 'object' && !Array.isArray(first)) {
      const keys = Object.keys(first).slice(0, 6).join(',')
      return `[${val.length} of {${keys}${Object.keys(first).length > 6 ? ',+' : ''}}]`
    }
    return `[${val.length}]`
  }
  if (typeof val === 'object') {
    const entries = Object.entries(val)
    if (depth >= 2) return `{${entries.length} keys}`
    const shown = entries.slice(0, 14).map(([k, v]) => `${k}: ${summarizeJsonShape(v, depth + 1)}`)
    const tail = entries.length > 14 ? `, +${entries.length - 14} more` : ''
    return `{ ${shown.join(', ')}${tail} }`
  }
  return typeof val
}

function extractTestOutline(filePath, text) {
  const sf = parseSource(filePath, text)
  const items = []
  function visit(node, depth) {
    if (ts.isExpressionStatement(node) && ts.isCallExpression(node.expression)) {
      const call = node.expression
      const fnName = ts.isIdentifier(call.expression)
        ? call.expression.text
        : ts.isPropertyAccessExpression(call.expression) && ts.isIdentifier(call.expression.expression)
          ? `${call.expression.expression.text}.${call.expression.name.text}`
          : ''
      if (/^(describe|it|test)(\.(only|skip|todo|each))?$/.test(fnName)) {
        const title = call.arguments[0] && ts.isStringLiteralLike(call.arguments[0])
          ? compact(call.arguments[0].text, 88)
          : '(dynamic)'
        const s = span(sf, call)
        const indent = '  '.repeat(depth + 1)
        items.push(`${indent}- \`${fnName}\` "${title}" \`${fmtLine(s)}\``)
        if (fnName.startsWith('describe')) {
          for (const arg of call.arguments) {
            if ((ts.isArrowFunction(arg) || ts.isFunctionExpression(arg)) && ts.isBlock(arg.body)) {
              for (const child of arg.body.statements) visit(child, depth + 1)
            }
          }
        }
      }
    }
  }
  for (const stmt of sf.statements) visit(stmt, 0)
  return items
}

function shardForSrc(relPath) {
  if (relPath.startsWith('src/controller/') || relPath === 'src/main.tsx' || relPath === 'src/offline.ts') {
    return 'controller'
  }
  if (
    relPath === 'src/model/index.ts' ||
    relPath === 'src/model/types.ts' ||
    relPath.startsWith('src/model/airports/') ||
    relPath.startsWith('src/model/brain/')
  ) {
    return 'model-core'
  }
  if (relPath.startsWith('src/model/engines/')) return 'model-engines'
  if (relPath.startsWith('src/model/realism/')) return 'model-realism'
  if (relPath.startsWith('src/model/')) return 'model-domain'
  if (relPath.startsWith('src/view/canvas/') || relPath.startsWith('src/view/assets/')) return 'view-canvas'
  if (relPath.startsWith('src/view/components/') || relPath.startsWith('src/view/ui/') || relPath.startsWith('src/pages/')) return 'view-ui'
  return 'controller'
}

const SHARD_TITLES = {
  controller: 'Controller & App Entry (`src/controller/`, `src/main.tsx`, `src/offline.ts`)',
  'model-core': 'Model Core (`src/model/index.ts`, `types.ts`, `airports/`, `brain/`)',
  'model-engines': 'Model Engines (`src/model/engines/`)',
  'model-domain': 'Model Domain (`src/model/flight/`, `ops/`, `surface/`, `data/*.ts`)',
  'model-realism': 'Model Realism Modules (`src/model/realism/`)',
  'view-canvas': 'View Canvas & Assets (`src/view/canvas/`, `src/view/assets/`)',
  'view-ui': 'View Components, UI & Pages (`src/view/components/`, `src/view/ui/`, `src/pages/`)',
  styles: 'Stylesheets (`src/view/styles/`)',
  'data-scripts': 'JSON Data & Tooling Scripts (`src/**/*.json`, `scripts/`)',
  tests: 'Test Suites (`tests/`)'
}

const TASK_ROUTES = [
  ['Boot / sim kernel / orchestration', ['src/main.tsx', 'src/model/index.ts', 'src/model/brain/index.ts'], ['tests/engines/engines.test.ts']],
  ['MECE registry & saga orchestrators', ['src/model/engines/mece-domains.ts', 'src/model/brain/engine-registry.ts', 'src/model/brain/orchestrator-registry.ts', 'src/model/engines/orchestrators/index.ts'], ['tests/engines/mece-architecture.test.ts']],
  ['Commands / veto / shift loop', ['src/model/engines/session-engine.ts', 'src/controller/core.ts'], ['tests/legacy/sim.test.ts']],
  ['Taxi / rails / holds / fillets', ['src/model/engines/surface-engine.ts', 'src/model/surface/rails.ts', 'src/model/surface/taxi-turn-fillet.ts', 'src/model/surface/blocker-diagnostics.ts'], ['tests/legacy/cold-surface-control.test.ts', 'tests/realism/taxi-turn-fillet.test.ts']],
  ['Pushback / tug / GSE / people pools', ['src/model/engines/gse-engine.ts', 'src/model/surface/gse-roles.ts', 'src/model/surface/gse-physics.ts', 'src/model/surface/people-flow.ts', 'src/model/surface/vehicle-kinematics.ts'], ['tests/engines/gse-engine.test.ts', 'tests/realism/people-and-ground-ops.test.ts', 'tests/realism/ground-loop.test.ts']],
  ['Arrivals / queue / go-around', ['src/model/engines/arrivals-engine.ts', 'src/model/ops/arrival-queue.ts', 'src/model/flight/arrival.ts', 'src/model/realism/cap413-arrivals.ts'], ['tests/legacy/cold-arrivals.test.ts', 'tests/realism/arrival-queue.test.ts']],
  ['Departures / flight deck / de-icing', ['src/model/engines/departures-engine.ts', 'src/model/engines/airspace/index.ts', 'src/model/engines/01-airspace/flight-deck-flow-sub.ts', 'src/model/engines/08-airfield-integrity/winter-deicing-sub.ts'], ['tests/ops/airborne-vectors.test.ts']],
  ['Stands / gates / jetbridges / IGOM', ['src/model/engines/gate/index.ts', 'src/model/engines/gate/jetbridge-sub-engine.ts', 'src/model/engines/03-gate-turnaround/turnaround-igom-sub.ts', 'src/model/engines/03-gate-turnaround/vdgs-marshalling-sub.ts'], ['tests/engines/gate-engine.test.ts']],
  ['Landside roads / shuttles / parking', ['src/model/engines/landside-engine.ts', 'src/view/canvas/landside.ts', 'src/model/airports/adler/compat/landside.ts', 'src/model/airports/layout-types.ts'], ['tests/engines/landside-engine.test.ts']],
  ['Weather / wind / night shift', ['src/model/engines/weather-engine.ts', 'src/model/flight/weather-instrument.ts', 'src/view/canvas/day-night.ts'], ['tests/surface/cold-wind.test.ts', 'tests/ui/night-propagation.test.ts']],
  ['VHF radio / audio / comms', ['src/model/engines/comms-engine.ts', 'src/controller/audio/vhf-radio.ts', 'src/controller/audio/audio.ts'], ['tests/engines/vhf-radio.test.ts']],
  ['Safety / wake / incidents / TCAS', ['src/model/engines/safety-engine.ts', 'src/model/brain/tcas.ts', 'src/model/flight/safety.ts'], ['tests/legacy/ops-safety.test.ts', 'tests/realism/tcas.test.ts', 'tests/realism/physical-realism-guardrails.test.ts']],
  ['Timetable / schedules / init traffic', ['src/model/ops/timetable.ts', 'src/model/ops/init-traffic.ts'], ['tests/ops/timetable.test.ts', 'tests/engines/init-traffic.test.ts']],
  ['Airports (template packs / ADLER custom pack)', ['src/model/airports/registry.ts', 'src/model/airports/template/index.ts', 'src/model/airports/adler/pack/pack.ts', 'src/model/airports/layout-types.ts', 'src/controller/airport/template.ts', 'src/controller/airport/validate.ts'], ['tests/airports/adler-estuary.test.ts', 'tests/airports/airport-template.test.ts']],
  ['Rapier physics / plane brain', ['src/model/brain/physics-world.ts', 'src/model/brain/plane-brain.ts'], ['tests/engines/rapier-physics.test.ts', 'tests/realism/plane-brain.test.ts']],
  ['Canvas scope / stands / models', ['src/view/canvas/Scope.tsx', 'src/view/canvas/map.ts', 'src/view/canvas/stands.ts', 'src/view/canvas/taxiways.ts', 'src/view/canvas/terminals.ts', 'src/view/canvas/aircraft-models.ts', 'src/view/canvas/vehicle-models.ts'], ['tests/view/adler-visual-invariants.test.ts']],
  ['HUD / strips / toolbar / console', ['src/view/components/Game.tsx', 'src/view/components/Chrome.tsx', 'src/view/ui/AlderActionConsole.tsx', 'src/view/ui/AlderStripRail.tsx', 'src/view/ui/AlderToolbar.tsx'], ['tests/ui/ui-compliance.test.tsx', 'tests/ui/action-console-ux.test.tsx']],
  ['Info & guide pages (one folder per page)', ['src/pages/architecture/index.tsx', 'src/pages/features/index.tsx', 'src/pages/how-to-play/index.tsx', 'src/pages/privacy/index.tsx', 'src/pages/shared/InfoDocLayout.tsx', 'src/controller/siteInfo.ts', 'src/view/styles/info-pages.css'], ['tests/ui/info-pages.test.tsx']],
  ['Styles / layout / tokens', ['src/view/styles/alder-v3.css', 'src/view/styles/workstation.css', 'src/view/styles/airport-profile.css', 'src/view/ui/tokens.ts'], ['tests/ui/ui-compliance.test.tsx']],
  ['Save / URL state / preferences', ['src/controller/core.ts', 'src/controller/urlState.ts'], ['tests/engines/save-restore.test.ts', 'tests/controller/url-state.test.ts']]
]

function validateTaskRoutes() {
  const missing = []
  for (const [task, primary, tests] of TASK_ROUTES) {
    for (const p of [...primary, ...tests]) {
      if (!fs.existsSync(path.join(repoRoot, p))) missing.push(`${task}: ${p}`)
    }
  }
  if (missing.length > 0) {
    console.error(`TASK_ROUTES references missing file(s):\n  - ${missing.join('\n  - ')}`)
    process.exit(1)
  }
}

function buildAll() {
  const srcCodeFiles = walk(srcDir, ['.ts', '.tsx'])
  const jsonFiles = walk(srcDir, ['.json'])
  const cssFiles = walk(path.join(srcDir, 'view', 'styles'), ['.css'])
  const scriptFiles = walk(scriptsDir, ['.mjs', '.js', '.ts'])
  const testFiles = walk(testsDir, ['.ts', '.tsx'])
  const knownFiles = new Set([...srcCodeFiles, ...jsonFiles])

  const srcInfo = new Map()
  const testInfo = new Map()
  const usedBySrc = new Map()
  const usedByTest = new Map()

  let totalSrcLines = 0
  let totalSymbols = 0

  for (const file of srcCodeFiles) {
    const text = fs.readFileSync(file, 'utf8')
    const info = extractTsFile(file, text, knownFiles)
    srcInfo.set(file, info)
    totalSrcLines += info.lines
    totalSymbols += info.symbolCount
    for (const target of info.imports) {
      if (!usedBySrc.has(target)) usedBySrc.set(target, [])
      usedBySrc.get(target).push(file)
    }
  }

  for (const file of testFiles) {
    const text = fs.readFileSync(file, 'utf8')
    const info = extractTsFile(file, text, knownFiles)
    const outline = extractTestOutline(file, text)
    testInfo.set(file, { ...info, outline })
    for (const target of info.imports) {
      if (!usedByTest.has(target)) usedByTest.set(target, [])
      usedByTest.get(target).push(file)
    }
  }

  for (const list of usedBySrc.values()) list.sort()
  for (const list of usedByTest.values()) list.sort()

  const filesByShard = new Map()
  for (const key of Object.keys(SHARD_TITLES)) filesByShard.set(key, [])
  for (const file of srcCodeFiles) filesByShard.get(shardForSrc(rel(file))).push(file)

  const formatFileSection = file => {
    const r = rel(file)
    const info = srcInfo.get(file)
    const uSrc = usedBySrc.get(file) ?? []
    const uTest = usedByTest.get(file) ?? []
    const lines = []
    lines.push(`### \`${r}\` (${info.lines}L)`)
    if (info.imports.length > 0) {
      lines.push(`- Imports (${info.imports.length}): ${info.imports.map(f => `\`${rel(f)}\``).join(', ')}`)
    }
    if (uSrc.length > 0) {
      const shown = uSrc.slice(0, 18).map(f => `\`${rel(f)}\``).join(', ')
      const tail = uSrc.length > 18 ? `, +${uSrc.length - 18} more` : ''
      lines.push(`- Used by src (${uSrc.length}): ${shown}${tail}`)
    }
    if (uTest.length > 0) {
      const shown = uTest.slice(0, 12).map(f => `\`${rel(f)}\``).join(', ')
      const tail = uTest.length > 12 ? `, +${uTest.length - 12} more` : ''
      lines.push(`- Tests (${uTest.length}): ${shown}${tail}`)
    }
    if (info.banners.length > 0) {
      lines.push(`- Sections: ${info.banners.map(b => `\`${b.label}\` L${b.line}`).join(', ')}`)
    }
    if (info.entries.length > 0) {
      lines.push('- Symbols:')
      lines.push(...info.entries)
    }
    lines.push('')
    return lines
  }

  const outputs = new Map()

  for (const key of ['controller', 'model-core', 'model-engines', 'model-domain', 'model-realism', 'view-canvas', 'view-ui']) {
    const out = [
      `# ${SHARD_TITLES[key]}`,
      '',
      'Auto-generated by `npm run map`. Read only the target `:start-end` line range in source.',
      ''
    ]
    for (const file of filesByShard.get(key)) out.push(...formatFileSection(file))
    outputs.set(`docs/repo-map/${key}.md`, out.join('\n'))
  }

  // styles shard
  const styleOut = [`# ${SHARD_TITLES.styles}`, '', 'Auto-generated by `npm run map`.', '']
  for (const file of cssFiles) {
    const text = fs.readFileSync(file, 'utf8')
    const detail = extractCssDetail(text)
    styleOut.push(`### \`${rel(file)}\` (${detail.lines}L, ${detail.tokenCount} CSS vars)`)
    if (detail.sections.length > 0) {
      styleOut.push('- Comment sections:')
      styleOut.push(...detail.sections.map(s => `  ${s}`))
    }
    if (detail.atRules.length > 0) {
      styleOut.push('- `@media` / `@keyframes` / `@layer` blocks:')
      styleOut.push(...detail.atRules.map(s => `  ${s}`))
    }
    styleOut.push('')
  }
  outputs.set('docs/repo-map/styles.md', styleOut.join('\n'))

  // data-scripts shard
  const dsOut = [`# ${SHARD_TITLES['data-scripts']}`, '', 'Auto-generated by `npm run map`.', '']
  dsOut.push('## JSON Data Files', '')
  for (const file of jsonFiles) {
    const stat = fs.statSync(file)
    const kb = (stat.size / 1024).toFixed(1)
    const usedSrc = (usedBySrc.get(file) ?? []).map(f => `\`${rel(f)}\``)
    const usedTest = (usedByTest.get(file) ?? []).map(f => `\`${rel(f)}\``)
    dsOut.push(`### \`${rel(file)}\` (${kb} KB)`)
    if (usedSrc.length > 0) dsOut.push(`- Used by src (${usedSrc.length}): ${usedSrc.join(', ')}`)
    if (usedTest.length > 0) dsOut.push(`- Tests (${usedTest.length}): ${usedTest.join(', ')}`)
    if (stat.size <= 3 * 1024 * 1024) {
      try {
        const parsed = JSON.parse(fs.readFileSync(file, 'utf8'))
        dsOut.push(`- Shape: \`${compact(summarizeJsonShape(parsed, 0), 260)}\``)
      } catch {
        dsOut.push('- Shape: `(unparsed)`')
      }
    }
    dsOut.push('')
  }
  dsOut.push('## Scripts (`scripts/`)', '')
  for (const file of scriptFiles) {
    const text = fs.readFileSync(file, 'utf8')
    const info = extractTsFile(file, text, knownFiles)
    dsOut.push(`### \`${rel(file)}\` (${info.lines}L)`)
    if (info.flags.length > 0) dsOut.push(`- Flags seen: ${info.flags.map(f => `\`${f}\``).join(', ')}`)
    if (info.imports.length > 0) dsOut.push(`- Imports: ${info.imports.map(f => `\`${rel(f)}\``).join(', ')}`)
    if (info.entries.length > 0) {
      dsOut.push('- Symbols:')
      dsOut.push(...info.entries)
    }
    dsOut.push('')
  }
  outputs.set('docs/repo-map/data-scripts.md', dsOut.join('\n'))

  // tests shard
  const testOut = [`# ${SHARD_TITLES.tests}`, '', 'Auto-generated by `npm run map`.', '']
  for (const file of testFiles) {
    const info = testInfo.get(file)
    testOut.push(`### \`${rel(file)}\` (${info.lines}L)`)
    if (info.imports.length > 0) testOut.push(`- Covers: ${info.imports.map(f => `\`${rel(f)}\``).join(', ')}`)
    if (info.outline.length > 0) {
      testOut.push('- Cases:')
      testOut.push(...info.outline)
    }
    testOut.push('')
  }
  outputs.set('docs/repo-map/tests.md', testOut.join('\n'))

  // Master index
  const topFanIn = [...srcCodeFiles]
    .map(f => [f, (usedBySrc.get(f) ?? []).length, (usedByTest.get(f) ?? []).length])
    .sort((a, b) => (b[1] + b[2]) - (a[1] + a[2]) || a[0].localeCompare(b[0]))
    .slice(0, 18)

  const largest = [...srcCodeFiles]
    .map(f => [f, srcInfo.get(f).lines, srcInfo.get(f).symbolCount])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 15)

  const mostComplex = [...srcCodeFiles]
    .map(f => [f, srcInfo.get(f).symbolCount, srcInfo.get(f).lines])
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 12)

  validateTaskRoutes()

  const adlerCssPath = path.join(srcDir, 'view', 'styles', 'alder-v3.css')
  const adlerCssLines = fs.existsSync(adlerCssPath) ? countLines(fs.readFileSync(adlerCssPath, 'utf8')) : 0

  const masterOut = [
    '# Fly from ADLER Repo Map (Master Index)',
    '',
    'Auto-generated on demand by `npm run map` (`scripts/quality/build-repo-map.mjs`). Do not edit manually.',
    'Workflow: read this index once -> pick row in Task Router -> run `npm run map -- --file <path>` or read shard -> open only target `:start-end` lines.',
    '',
    '## Start Here (Architecture & Gotchas)',
    '- Runtime flow: `src/main.tsx` -> `src/view/components/Game.tsx` -> `createSimulation()` (`src/model/index.ts`) -> `createAirportBrain()` (`src/model/brain/index.ts`) -> 5 live Tier-2 engines (`Airspace`, `Gate`, `Surface`, `Environment`, `ControlAndSafety`) + `flight-deck-flow`, `IGOM`, `winter-deicing`, `TCAS II v7.1`, `arrival-queue`, `meceRegistry` (13 descriptors / 53 slots), & 6 Saga Orchestrators -> read-only render in `src/view/canvas/Scope.tsx`.',
    '- Default airport gotcha: `DEFAULT_AIRPORT_ID = \'ADLER\'` in `src/model/airports/registry.ts` (`ADLER` is built from its JSON template pack in `src/model/airports/adler/pack/` with canonical `airfield/`, `operations/`, `landside/`, `visuals/` subfolders, compat shims in `adler/compat/`, static visuals in `adler/visuals/`) and is the sole airport registered at startup; `npm run validate:airports` validates built-ins and `-- --pack <dir>` validates external packs).',
    '- Scaffolding vs live: `src/model/engines/01-*`..`13-*` declare 13 MECE domain descriptors / 53 rate slots (without `tick` callbacks yet), while real gameplay runs in the live engines + directly wired helpers (`flight-deck-flow-sub`, `turnaround-igom-sub`, `vdgs-marshalling-sub`, `winter-deicing-sub`).',
    '- Airport data: template packs live in `src/model/airports/adler/pack/` (canonical manifest `airport.json` + required `airfield/runways.json` + `airfield/graph.json`; optional `airfield/airside.json`, `operations/{procedures,traffic,routes}.json`, `landside/landside.json`, `visuals/visuals.json`; layout contract in `src/model/airports/template/layout.ts`, loader in `src/model/airports/template/`, shared helpers in `src/model/airports/shared/`); authoring steps are in `docs/AIRPORT_EDITING.md` + `docs/airport-editing/` shards; verify with `npm run validate:airports`.',
    '- Hard guardrails: `src/model/` is DOM-free and deterministic (no `Math.random`/`Date.now`); `src/view/canvas/` is read-only on `SimState`; keep `src/model/index.ts` thin.',
    `- Token trap: \`src/view/styles/alder-v3.css\` is \`${adlerCssLines}L\` — check \`docs/repo-map/styles.md\` instead of reading the whole sheet.`,
    '- Each HTML entry lives in its own folder at `src/pages/<page>/index.html` (Vite `root: src`, flattened to `dist/` root by `vite.config.ts`) and bundles `src/main.tsx` or co-located `src/pages/<page>/index.tsx`; info pages read `src/controller/siteInfo.ts` and never import Rapier2D or the game canvas. Design system catalog lives in `docs/DESIGN_SYSTEM.md` + `docs/design-system/` shards + `src/view/styles/design-system.css`.',
    '- Gate before done: `npm run guardrails && npm run typecheck && npm run validate:airports && npm test`.',
    '',
    '## Task-to-File Router',
    '| Task | Start here | Tests |',
    '| :--- | :--- | :--- |',
    ...TASK_ROUTES.map(
      ([task, primary, tests]) =>
        `| ${task} | ${primary.map(p => `\`${p}\``).join(', ')} | ${tests.map(t => `\`${t}\``).join(', ')} |`
    ),
    '',
    '## On-Demand Commands',
    '- Rebuild full map: `npm run map`',
    '- Check if stale: `npm run map -- --check`',
    '- Inspect one file live: `npm run map -- --file src/model/engines/surface-engine.ts`',
    '- Search all shards: `npm run map -- --find <term>`',
    '',
    `Totals: ${srcCodeFiles.length} TS/TSX (${totalSrcLines}L, ${totalSymbols} mapped entries), ${cssFiles.length} CSS, ${jsonFiles.length} JSON, ${scriptFiles.length} scripts, ${testFiles.length} tests.`,
    '',
    '## Detailed Shards',
    '| Shard | Lines | Size | Covers |',
    '| :--- | ---: | ---: | :--- |'
  ]

  for (const key of Object.keys(SHARD_TITLES)) {
    const content = outputs.get(`docs/repo-map/${key}.md`)
    const kb = (Buffer.byteLength(content, 'utf8') / 1024).toFixed(1)
    masterOut.push(`| \`docs/repo-map/${key}.md\` | ${countLines(content)} | ${kb} KB | ${SHARD_TITLES[key]} |`)
  }

  masterOut.push(
    '',
    '## Hotspots',
    `- Top fan-in (src+tests): ${topFanIn.map(([f, s, t]) => `\`${rel(f)}\`(${s}s/${t}t)`).join(', ')}`,
    `- Largest files: ${largest.map(([f, l, sym]) => `\`${rel(f)}\`(${l}L/${sym}sym)`).join(', ')}`,
    `- Densest symbol files: ${mostComplex.map(([f, sym, l]) => `\`${rel(f)}\`(${sym}sym/${l}L)`).join(', ')}`,
    '',
    '## Source File Manifest',
    'Format: `path` (LOC, in:src/tests, out:imports, syms:N) -> `shard`',
    ''
  )

  for (const file of srcCodeFiles) {
    const r = rel(file)
    const info = srcInfo.get(file)
    const shard = shardForSrc(r)
    const inS = (usedBySrc.get(file) ?? []).length
    const inT = (usedByTest.get(file) ?? []).length
    masterOut.push(`- \`${r}\` (${info.lines}L, in:${inS}s/${inT}t, out:${info.imports.length}, syms:${info.symbolCount}) -> \`${shard}.md\``)
  }
  masterOut.push('')
  outputs.set('docs/REPO_MAP.md', masterOut.join('\n'))

  return { outputs, srcInfo, usedBySrc, usedByTest, formatFileSection, knownFiles }
}

if (fileTargetArg) {
  const abs = path.resolve(repoRoot, fileTargetArg)
  if (!fs.existsSync(abs)) {
    console.error(`File not found: ${fileTargetArg}`)
    process.exit(1)
  }
  if (abs.endsWith('.css')) {
    const detail = extractCssDetail(fs.readFileSync(abs, 'utf8'))
    console.log(`### \`${rel(abs)}\` (${detail.lines}L, ${detail.tokenCount} CSS vars)`)
    for (const s of detail.sections) console.log(s)
    for (const s of detail.atRules) console.log(s)
    process.exit(0)
  }
  const { formatFileSection, srcInfo } = buildAll()
  if (srcInfo.has(abs)) {
    console.log(formatFileSection(abs).join('\n'))
  } else {
    const text = fs.readFileSync(abs, 'utf8')
    const info = extractTsFile(abs, text, new Set())
    console.log(`### \`${rel(abs)}\` (${info.lines}L)`)
    console.log(...info.entries.map(e => `${e}\n`))
  }
  process.exit(0)
}

if (findQueryArg) {
  const q = findQueryArg.toLowerCase()
  const files = fs.existsSync(shardsDir)
    ? walk(shardsDir, ['.md'])
    : []
  if (files.length === 0) {
    console.error('No repo-map shards found. Run `npm run map` first.')
    process.exit(1)
  }
  let hits = 0
  const maxHits = 80
  for (const file of files) {
    const lines = fs.readFileSync(file, 'utf8').split('\n')
    let section = ''
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i]
      if (line.startsWith('### ')) section = line.slice(4)
      if (line.toLowerCase().includes(q)) {
        const ctx = line.startsWith('### ') ? '' : ` [${section}]`
        console.log(`${rel(file)}:${i + 1}${ctx}: ${line.trim()}`)
        hits++
        if (hits >= maxHits) {
          console.log(`... (capped at ${maxHits} hits; narrow your query)`)
          process.exit(0)
        }
      }
    }
  }
  console.log(`Found ${hits} match(es) for "${findQueryArg}".`)
  process.exit(0)
}

const { outputs } = buildAll()

if (checkMode) {
  const stale = []
  for (const [relOut, expected] of outputs.entries()) {
    const full = path.join(repoRoot, relOut)
    if (!fs.existsSync(full) || fs.readFileSync(full, 'utf8') !== expected) {
      stale.push(relOut)
    }
  }
  if (fs.existsSync(shardsDir)) {
    for (const existing of walk(shardsDir, ['.md'])) {
      if (!outputs.has(rel(existing))) stale.push(`${rel(existing)} (extra)`)
    }
  }
  if (stale.length > 0) {
    console.error(`Repo map is stale (${stale.length} file(s)):\n  - ${stale.join('\n  - ')}\nRun: npm run map`)
    process.exit(1)
  }
  console.log(`Repo map is up to date (${outputs.size} files) in ${Math.round(performance.now() - startMs)}ms.`)
  process.exit(0)
}

fs.mkdirSync(shardsDir, { recursive: true })
for (const existing of walk(shardsDir, ['.md'])) {
  if (!outputs.has(rel(existing))) fs.unlinkSync(existing)
}
let totalBytes = 0
for (const [relOut, content] of outputs.entries()) {
  const full = path.join(repoRoot, relOut)
  fs.mkdirSync(path.dirname(full), { recursive: true })
  fs.writeFileSync(full, content, 'utf8')
  totalBytes += Buffer.byteLength(content, 'utf8')
}

console.log(
  `Wrote ${outputs.size} map files (${(totalBytes / 1024).toFixed(1)} KB total) in ${Math.round(performance.now() - startMs)}ms`
)
