#!/usr/bin/env node
/**
 * Stylesheet selector, token, duplicate, and !important finder across src/view/styles/*.css.
 * Cuts token usage on large stylesheets such as alder-v3.css (6,000+ lines).
 *
 * Usage:
 *   npm run css -- .strip-card
 *   npm run css -- --dupes
 *   npm run css -- --important
 *   npm run css -- --tokens [query]
 *   Flags: --file <name>, --dupes, --important, --tokens, --max <N> (default 30), --json
 */

import fs from 'node:fs'
import path from 'node:path'
import { parseCssBlocks, rel, stylesDir, walk } from './lib/code-index.mjs'

const args = process.argv.slice(2)
const dupesMode = args.includes('--dupes')
const importantMode = args.includes('--important')
const tokensMode = args.includes('--tokens')
const jsonMode = args.includes('--json')
const fileIdx = args.indexOf('--file')
const fileFilter = fileIdx >= 0 ? args[fileIdx + 1] : null
const maxIdx = args.indexOf('--max')
const maxOut = maxIdx >= 0 ? Math.max(5, Number(args[maxIdx + 1]) || 30) : 30
const query = args.find((a, i) => !a.startsWith('--') && (fileIdx < 0 || i !== fileIdx + 1) && (maxIdx < 0 || i !== maxIdx + 1))

const cssFiles = walk(stylesDir, ['.css']).filter(f => !fileFilter || rel(f).includes(fileFilter))
const allBlocks = []
const allImportants = []
const tokenDefs = new Map()
const tokenUses = new Map()

for (const file of cssFiles) {
  const parsed = parseCssBlocks(file, fs.readFileSync(file, 'utf8'))
  allBlocks.push(...parsed.blocks)
  allImportants.push(...parsed.importants)
  for (const [k, v] of parsed.tokenDefs.entries()) {
    if (!tokenDefs.has(k)) tokenDefs.set(k, [])
    tokenDefs.get(k).push(...v)
  }
  for (const [k, v] of parsed.tokenUses.entries()) {
    tokenUses.set(k, (tokenUses.get(k) ?? 0) + v)
  }
}

if (dupesMode) {
  const byKey = new Map()
  for (const b of allBlocks) {
    const key = `${b.context}|${b.normSelector}`
    if (!byKey.has(key)) byKey.set(key, [])
    byKey.get(key).push(b)
  }
  const dupes = [...byKey.values()].filter(list => list.length > 1).sort((a, b) => b.length - a.length)
  if (jsonMode) {
    console.log(JSON.stringify(dupes.map(list => ({
      selector: list[0].normSelector,
      context: list[0].context,
      occurrences: list.map(x => `${x.file}:L${x.start}-L${x.end}`)
    })), null, 2))
    process.exit(0)
  }
  console.log(`Duplicate CSS selectors: ${dupes.length} group(s) across ${cssFiles.length} file(s)`)
  for (const list of dupes.slice(0, maxOut)) {
    const ctx = list[0].context ? ` @${list[0].context}` : ''
    console.log(`  [${list.length}x] ${list[0].normSelector}${ctx}`)
    console.log(`       ${list.map(x => `${path.basename(x.file)}:L${x.start}-L${x.end}`).join(', ')}`)
  }
  if (dupes.length > maxOut) console.log(`  ... +${dupes.length - maxOut} more (pass --max N)`)
  process.exit(0)
}

if (importantMode) {
  const filtered = query ? allImportants.filter(x => x.text.toLowerCase().includes(query.toLowerCase()) || x.file.includes(query)) : allImportants
  if (jsonMode) {
    console.log(JSON.stringify(filtered, null, 2))
    process.exit(0)
  }
  console.log(`!important occurrences: ${filtered.length}`)
  for (const hit of filtered.slice(0, maxOut)) {
    console.log(`  ${hit.file}:L${hit.line}  ${hit.text}`)
  }
  if (filtered.length > maxOut) console.log(`  ... +${filtered.length - maxOut} more (pass --max N)`)
  process.exit(0)
}

if (tokensMode) {
  const keys = [...new Set([...tokenDefs.keys(), ...tokenUses.keys()])]
    .filter(k => !query || k.toLowerCase().includes(query.toLowerCase()))
    .sort((a, b) => (tokenUses.get(b) ?? 0) - (tokenUses.get(a) ?? 0))
  if (jsonMode) {
    console.log(JSON.stringify(keys.slice(0, maxOut).map(k => ({
      token: k,
      uses: tokenUses.get(k) ?? 0,
      defs: tokenDefs.get(k) ?? []
    })), null, 2))
    process.exit(0)
  }
  console.log(`CSS custom properties: ${keys.length} match(es)`)
  for (const k of keys.slice(0, maxOut)) {
    const defs = tokenDefs.get(k) ?? []
    const defStr = defs.length ? defs.slice(0, 3).map(d => `${path.basename(d.file)}:L${d.line}`).join(', ') : 'undefined'
    console.log(`  ${k}  uses:${tokenUses.get(k) ?? 0}  defs:${defStr}${defs.length > 3 ? `, +${defs.length - 3}` : ''}`)
  }
  if (keys.length > maxOut) console.log(`  ... +${keys.length - maxOut} more (pass --max N)`)
  process.exit(0)
}

if (!query) {
  console.log(`Stylesheets (${cssFiles.length}): ${allBlocks.length} rules, ${allImportants.length} !important, ${tokenDefs.size} custom properties`)
  for (const f of cssFiles) {
    const lines = fs.readFileSync(f, 'utf8').split('\n').length
    const r = allBlocks.filter(b => b.file === rel(f)).length
    const imp = allImportants.filter(x => x.file === rel(f)).length
    console.log(`  ${rel(f)}  ${lines}L  rules:${r}  !important:${imp}`)
  }
  process.exit(0)
}

const ql = query.toLowerCase()
const hits = allBlocks.filter(b =>
  b.selector.toLowerCase().includes(ql) ||
  b.context.toLowerCase().includes(ql) ||
  b.body.toLowerCase().includes(ql)
)

if (jsonMode) {
  console.log(JSON.stringify(hits.slice(0, maxOut).map(({ body, ...rest }) => rest), null, 2))
  process.exit(0)
}

console.log(`CSS matches for "${query}": ${hits.length}`)
for (const h of hits.slice(0, maxOut)) {
  const ctx = h.context ? ` @${h.context}` : ''
  const imp = h.importants.length ? ` [!imp:${h.importants.length}]` : ''
  console.log(`  ${h.file}:L${h.start}-L${h.end}${imp}  ${h.selector}${ctx}`)
}
if (hits.length > maxOut) console.log(`  ... +${hits.length - maxOut} more (pass --max N)`)
