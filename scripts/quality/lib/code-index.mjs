/**
 * Shared syntax-only AST & CSS indexing helpers for harness quality scripts.
 * Zero extra dependencies (uses repository TypeScript compiler parser only).
 */

import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
export const repoRoot = path.resolve(__dirname, '../../..')
export const srcDir = path.join(repoRoot, 'src')
export const testsDir = path.join(repoRoot, 'tests')
export const scriptsDir = path.join(repoRoot, 'scripts')
export const stylesDir = path.join(srcDir, 'view', 'styles')

export const CODE_EXTS = ['.ts', '.tsx', '.js', '.mjs', '.jsx']

export function walk(dir, exts = CODE_EXTS) {
  const out = []
  if (!fs.existsSync(dir)) return out
  for (const entry of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
    if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === '.git') continue
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walk(full, exts))
    else if (exts.some(ext => entry.name.endsWith(ext))) out.push(full)
  }
  return out
}

export function rel(filePath) {
  return path.relative(repoRoot, filePath).split(path.sep).join('/')
}

export function absFromArg(fileArg) {
  if (!fileArg) return null
  const clean = fileArg.replace(/^\.\//, '')
  const direct = path.isAbsolute(clean) ? clean : path.join(repoRoot, clean)
  if (fs.existsSync(direct)) return direct
  return null
}

export function compact(text, maxLen = 84) {
  const oneLine = text.replace(/\s+/g, ' ').trim()
  return oneLine.length > maxLen ? `${oneLine.slice(0, maxLen - 3)}...` : oneLine
}

export function parseSource(filePath, text) {
  const ext = path.extname(filePath)
  const kind =
    ext === '.tsx' ? ts.ScriptKind.TSX :
    ext === '.jsx' ? ts.ScriptKind.JSX :
    ext === '.mjs' || ext === '.js' ? ts.ScriptKind.JS :
    ts.ScriptKind.TS
  return ts.createSourceFile(filePath, text, ts.ScriptTarget.Latest, true, kind)
}

export function lineSpan(sf, node) {
  const start = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1
  const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1
  return { start, end, len: end - start + 1 }
}

export function isExported(node) {
  return Boolean(
    node.modifiers?.some(
      m => m.kind === ts.SyntaxKind.ExportKeyword || m.kind === ts.SyntaxKind.DefaultKeyword
    )
  )
}

export function resolveLocalImport(fromFile, spec, knownFiles) {
  if (!spec || !spec.startsWith('.')) return null
  const base = path.resolve(path.dirname(fromFile), spec)
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.js`,
    `${base}.mjs`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.tsx'),
    path.join(base, 'index.js')
  ]
  for (const cand of candidates) {
    if (knownFiles.has(cand)) return cand
  }
  return null
}

/**
 * Extract all top-level and nested symbols (with exact line spans) from a TS/TSX/JS file.
 */
export function collectSymbols(filePath, text) {
  const sf = parseSource(filePath, text)
  const symbols = []

  function add(name, kind, exported, node, parent = null, sig = '') {
    const s = lineSpan(sf, node)
    symbols.push({ name, kind, exported, start: s.start, end: s.end, len: s.len, parent, sig })
  }

  function visitNested(block, parent, depth) {
    if (!block || !ts.isBlock(block) || depth > 3) return
    for (const stmt of block.statements) {
      if (ts.isFunctionDeclaration(stmt) && stmt.name) {
        add(stmt.name.text, 'fn', false, stmt, parent, `fn ${stmt.name.text}(...)`)
        if (lineSpan(sf, stmt).len >= 20) visitNested(stmt.body, stmt.name.text, depth + 1)
      } else if (ts.isVariableStatement(stmt)) {
        for (const decl of stmt.declarationList.declarations) {
          if (!ts.isIdentifier(decl.name) || !decl.initializer) continue
          const init = decl.initializer
          if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) {
            add(decl.name.text, 'fn', false, stmt, parent, `${decl.name.text}(...)`)
            if (lineSpan(sf, stmt).len >= 20 && ts.isBlock(init.body)) {
              visitNested(init.body, decl.name.text, depth + 1)
            }
          }
        }
      } else if (ts.isReturnStatement(stmt) && stmt.expression && ts.isObjectLiteralExpression(stmt.expression)) {
        for (const prop of stmt.expression.properties) {
          if ((ts.isMethodDeclaration(prop) || ts.isPropertyAssignment(prop)) && prop.name && ts.isIdentifier(prop.name)) {
            const fnNode = ts.isMethodDeclaration(prop)
              ? prop
              : (ts.isArrowFunction(prop.initializer) || ts.isFunctionExpression(prop.initializer))
                ? prop.initializer
                : null
            if (fnNode) {
              add(prop.name.text, 'method', true, prop, parent, `${parent ? parent + '.' : ''}${prop.name.text}(...)`)
              if (lineSpan(sf, prop).len >= 30 && fnNode.body && ts.isBlock(fnNode.body)) {
                visitNested(fnNode.body, prop.name.text, depth + 1)
              }
            } else {
              add(prop.name.text, 'prop', true, prop, parent, `${parent ? parent + '.' : ''}${prop.name.text}`)
            }
          }
        }
      }
    }
  }

  for (const stmt of sf.statements) {
    const exp = isExported(stmt)
    if (ts.isFunctionDeclaration(stmt) && stmt.name) {
      add(stmt.name.text, 'fn', exp, stmt, null, `${exp ? 'export ' : ''}fn ${stmt.name.text}(...)`)
      visitNested(stmt.body, stmt.name.text, 1)
    } else if (ts.isClassDeclaration(stmt) && stmt.name) {
      add(stmt.name.text, 'class', exp, stmt, null, `${exp ? 'export ' : ''}class ${stmt.name.text}`)
      for (const m of stmt.members) {
        if (ts.isConstructorDeclaration(m)) {
          add('constructor', 'method', false, m, stmt.name.text, `${stmt.name.text}.constructor(...)`)
          visitNested(m.body, `${stmt.name.text}.constructor`, 2)
        } else if (
          (ts.isMethodDeclaration(m) || ts.isGetAccessorDeclaration(m) || ts.isSetAccessorDeclaration(m)) &&
          m.name &&
          ts.isIdentifier(m.name)
        ) {
          const fullName = `${stmt.name.text}.${m.name.text}`
          add(m.name.text, 'method', false, m, stmt.name.text, `${fullName}(...)`)
          if (m.body) visitNested(m.body, fullName, 2)
        }
      }
    } else if (ts.isInterfaceDeclaration(stmt)) {
      add(stmt.name.text, 'interface', exp, stmt, null, `${exp ? 'export ' : ''}interface ${stmt.name.text}`)
    } else if (ts.isTypeAliasDeclaration(stmt)) {
      add(stmt.name.text, 'type', exp, stmt, null, `${exp ? 'export ' : ''}type ${stmt.name.text}`)
    } else if (ts.isEnumDeclaration(stmt)) {
      add(stmt.name.text, 'enum', exp, stmt, null, `${exp ? 'export ' : ''}enum ${stmt.name.text}`)
    } else if (ts.isVariableStatement(stmt)) {
      for (const decl of stmt.declarationList.declarations) {
        if (!ts.isIdentifier(decl.name)) continue
        const init = decl.initializer
        if (init && (ts.isArrowFunction(init) || ts.isFunctionExpression(init))) {
          add(decl.name.text, 'fn', exp, stmt, null, `${exp ? 'export ' : ''}const ${decl.name.text}(...)`)
          if (ts.isBlock(init.body)) visitNested(init.body, decl.name.text, 1)
        } else {
          add(decl.name.text, 'const', exp, stmt, null, `${exp ? 'export ' : ''}const ${decl.name.text}`)
        }
      }
    }
  }

  return symbols
}

/**
 * Build full local import/export graph across src/ and tests/ (and optionally scripts/).
 */
export function buildImportGraph({ includeScripts = false } = {}) {
  const files = [
    ...walk(srcDir, ['.ts', '.tsx', '.js', '.mjs']),
    ...walk(testsDir, ['.ts', '.tsx', '.js', '.mjs']),
    ...(includeScripts ? walk(scriptsDir, ['.ts', '.tsx', '.js', '.mjs']) : [])
  ]
  const knownFiles = new Set(files)
  const importsOf = new Map()
  const importersOf = new Map()
  const symbolImportsOf = new Map()
  const reexportsOf = new Map()
  const exportsOf = new Map()

  for (const f of files) {
    importsOf.set(f, new Set())
    importersOf.set(f, new Set())
    symbolImportsOf.set(f, new Map())
    reexportsOf.set(f, new Set())
    exportsOf.set(f, new Set())
  }

  for (const file of files) {
    const text = fs.readFileSync(file, 'utf8')
    const sf = parseSource(file, text)

    for (const stmt of sf.statements) {
      if (ts.isImportDeclaration(stmt) && stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
        const resolved = resolveLocalImport(file, stmt.moduleSpecifier.text, knownFiles)
        if (!resolved) continue
        importsOf.get(file).add(resolved)
        importersOf.get(resolved).add(file)
        const symMap = symbolImportsOf.get(file)
        if (!symMap.has(resolved)) symMap.set(resolved, new Set())
        const syms = symMap.get(resolved)
        const clause = stmt.importClause
        if (clause?.name) syms.add('default')
        if (clause?.namedBindings) {
          if (ts.isNamespaceImport(clause.namedBindings)) syms.add('*')
          else if (ts.isNamedImports(clause.namedBindings)) {
            for (const el of clause.namedBindings.elements) {
              syms.add(el.propertyName ? el.propertyName.text : el.name.text)
            }
          }
        }
      } else if (ts.isExportDeclaration(stmt)) {
        if (stmt.moduleSpecifier && ts.isStringLiteral(stmt.moduleSpecifier)) {
          const resolved = resolveLocalImport(file, stmt.moduleSpecifier.text, knownFiles)
          if (!resolved) continue
          importsOf.get(file).add(resolved)
          importersOf.get(resolved).add(file)
          reexportsOf.get(file).add(resolved)
          if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
            const symMap = symbolImportsOf.get(file)
            if (!symMap.has(resolved)) symMap.set(resolved, new Set())
            for (const el of stmt.exportClause.elements) {
              const orig = el.propertyName ? el.propertyName.text : el.name.text
              symMap.get(resolved).add(orig)
              exportsOf.get(file).add(el.name.text)
            }
          } else {
            const symMap = symbolImportsOf.get(file)
            if (!symMap.has(resolved)) symMap.set(resolved, new Set())
            symMap.get(resolved).add('*')
          }
        } else if (stmt.exportClause && ts.isNamedExports(stmt.exportClause)) {
          for (const el of stmt.exportClause.elements) exportsOf.get(file).add(el.name.text)
        }
      } else if (isExported(stmt)) {
        if ((ts.isFunctionDeclaration(stmt) || ts.isClassDeclaration(stmt) || ts.isInterfaceDeclaration(stmt) || ts.isTypeAliasDeclaration(stmt) || ts.isEnumDeclaration(stmt)) && stmt.name) {
          exportsOf.get(file).add(stmt.name.text)
        } else if (ts.isVariableStatement(stmt)) {
          for (const decl of stmt.declarationList.declarations) {
            if (ts.isIdentifier(decl.name)) exportsOf.get(file).add(decl.name.text)
          }
        }
      }
    }
  }

  return { files, knownFiles, importsOf, importersOf, symbolImportsOf, reexportsOf, exportsOf }
}

/**
 * Strip CSS comments while preserving exact line numbers (newlines kept).
 */
export function stripCssComments(text) {
  let out = ''
  let i = 0
  while (i < text.length) {
    if (text[i] === '/' && text[i + 1] === '*') {
      i += 2
      while (i < text.length && !(text[i] === '*' && text[i + 1] === '/')) {
        if (text[i] === '\n') out += '\n'
        i++
      }
      i += 2
    } else {
      out += text[i++]
    }
  }
  return out
}

/**
 * Parse CSS rules with accurate start/end line numbers, @-rule context, and !important hits.
 */
export function parseCssBlocks(filePath, text) {
  const clean = stripCssComments(text)
  const rawLines = text.split('\n')
  const blocks = []
  const importants = []
  const tokenDefs = new Map()
  const tokenUses = new Map()

  for (let i = 0; i < rawLines.length; i++) {
    const ln = i + 1
    if (rawLines[i].includes('!important') && !rawLines[i].trim().startsWith('/*')) {
      importants.push({ file: rel(filePath), line: ln, text: compact(rawLines[i], 96) })
    }
  }

  const stack = []
  let buf = ''
  let bufStartLine = 1
  let line = 1

  for (let i = 0; i < clean.length; i++) {
    const ch = clean[i]
    if (ch === '\n') line++

    if (ch === '{') {
      const header = buf.replace(/\s+/g, ' ').trim()
      const startLine = bufStartLine
      const isAt = header.startsWith('@')
      stack.push({ header, startLine, isAt, bodyStart: i + 1 })
      buf = ''
      bufStartLine = line
    } else if (ch === '}') {
      const frame = stack.pop()
      const body = clean.slice(frame?.bodyStart ?? i, i)
      if (frame && !frame.isAt && frame.header) {
        const ctx = stack.filter(s => s.isAt).map(s => s.header).join(' > ')
        const normSelector = frame.header.replace(/\s*,\s*/g, ', ').replace(/\s+/g, ' ').trim()
        const bodyLines = body.split('\n')
        const bodyImportants = []
        bodyLines.forEach((bl, idx) => {
          if (bl.includes('!important')) bodyImportants.push(frame.startLine + idx)
        })
        blocks.push({
          file: rel(filePath),
          selector: frame.header,
          normSelector,
          context: ctx,
          start: frame.startLine,
          end: line,
          importants: bodyImportants,
          body
        })
      }
      buf = ''
      bufStartLine = line
    } else if (ch === ';') {
      if (stack.length > 0 && !stack[stack.length - 1].isAt) {
        // Keep parsing inside ruleset; check custom property defs & uses
        const decl = buf.trim()
        const defMatch = decl.match(/^(--[a-zA-Z0-9-]+)\s*:/)
        if (defMatch) {
          const tok = defMatch[1]
          if (!tokenDefs.has(tok)) tokenDefs.set(tok, [])
          tokenDefs.get(tok).push({ file: rel(filePath), line: bufStartLine, context: stack.map(s => s.header).join(' > ') })
        }
        for (const m of decl.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) {
          tokenUses.set(m[1], (tokenUses.get(m[1]) ?? 0) + 1)
        }
      }
      buf = ''
      bufStartLine = line
    } else {
      if (!/\s/.test(ch) && buf.trim().length === 0) bufStartLine = line
      buf += ch
    }
  }

  // Catch trailing custom property without semicolon before '}'
  for (const m of clean.matchAll(/var\(\s*(--[a-zA-Z0-9-]+)/g)) {
    if (!tokenUses.has(m[1])) tokenUses.set(m[1], 1)
  }

  return { blocks, importants, tokenDefs, tokenUses }
}
