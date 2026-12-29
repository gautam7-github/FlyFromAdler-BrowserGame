#!/usr/bin/env node
/**
 * Diagram lint, incremental headless-Chrome renderer, and WebP sync.
 *
 * Enforces pure system/component architecture rules on docs/artifacts/visuals/html/*.html:
 *   - No visible titles/headings (<h1>/<h2>)
 *   - No code method calls, .ts/.tsx paths, JS operators, or camelCase/PascalCase code identifiers
 *   - Only renders stale/missing PNGs (or explicit slugs / --force) at exact viewBox dimensions
 *   - Re-encodes mapped diagrams (01, 02, 03, 04, 09) into public/diagrams/*.webp via cwebp
 *
 * Usage:
 *   npm run diagrams -- --check
 *   npm run diagrams
 *   npm run diagrams -- --force 04_engines_horology
 */

import { spawnSync } from 'node:child_process'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const repoRoot = path.resolve(__dirname, '../..')
const visualsDir = path.join(repoRoot, 'docs', 'artifacts', 'visuals')
const htmlDir = path.join(visualsDir, 'html')
const pngDir = path.join(visualsDir, 'png')
const webpDir = path.join(repoRoot, 'public', 'diagrams')
const webpSlugs = new Set([
  '01_game_architecture',
  '02_runtime_tick_loop',
  '03_architecture_exploded',
  '04_engines_horology',
  '09_land_to_takeoff_ops'
])

const args = process.argv.slice(2)
const checkOnly = args.includes('--check')
const force = args.includes('--force')
const filters = args.filter(a => !a.startsWith('--'))

const ALLOWED_IDENT = new Set([
  'AirportKernel',
  'DeIcing',
  'Pushback',
  'StandBy',
  'Safedock'
])

const ALLOWED_JS_STRINGS = new Set([
  'toFixed', 'labelX', 'labelY',
  'bR', 'gAir', 'gArriv', 'gDeice', 'gGse', 'gIgom', 'gLand', 'gTcas', 'gTrace',
  'textContent', 'createElementNS', 'getElementById', 'setAttribute', 'appendChild',
  'strokeDasharray', 'strokeWidth', 'fontSize', 'fontWeight', 'textAnchor'
])

function findChrome() {
  const candidates = [
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    'google-chrome',
    'chromium',
    'chromium-browser'
  ]
  for (const bin of candidates) {
    if (bin.startsWith('/') && fs.existsSync(bin)) return bin
    const probe = spawnSync('which', [bin], { encoding: 'utf8' })
    if (probe.status === 0 && probe.stdout.trim()) return probe.stdout.trim()
  }
  return null
}

function parseViewport(html) {
  const vb = html.match(/viewBox\s*=\s*["']\s*[\d.-]+\s+[\d.-]+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)\s*["']/)
  if (vb) return [Math.round(Number(vb[1])), Math.round(Number(vb[2]))]
  const w = html.match(/html,\s*body\s*\{[^}]*width:\s*(\d+)px/)
  const h = html.match(/html,\s*body\s*\{[^}]*height:\s*(\d+)px/)
  if (w && h) return [Number(w[1]), Number(h[1])]
  return [960, 560]
}

function lintDiagram(html, name) {
  const issues = []
  const noComments = html.replace(/<!--[\s\S]*?-->/g, '')
  const bodyOnly = noComments
    .replace(/<script\b[\s\S]*?<\/script>/g, '')
    .replace(/<style\b[\s\S]*?<\/style>/g, '')
    .replace(/<title\b[\s\S]*?<\/title>/g, '')

  if (/<h[12]\b/i.test(bodyOnly)) issues.push(`${name}: contains visible <h1>/<h2> heading`)

  const visibleText = bodyOnly.replace(/<[^>]+>/g, ' ').replace(/&amp;|&lt;|&gt;|&nbsp;/g, ' ')
  const codeRules = [
    { label: 'method call ()', re: /\b[a-zA-Z_]\w*\(\)/g },
    { label: 'source filename', re: /\b\w+\.(?:ts|tsx|mjs|js|css)\b/g },
    { label: 'JS operator', re: /===|!==|&&|\|\|/g },
    { label: 'tick modulo', re: /\bticks?\s*%/gi },
    { label: 'camel/Pascal code id', re: /\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[A-Z][a-z]+[A-Z][A-Za-z0-9]*|[a-z]+_[a-z]+)\b/g }
  ]
  for (const r of codeRules) {
    const matches = [...new Set([...visibleText.matchAll(r.re)].map(m => m[0]))]
      .filter(m => !ALLOWED_IDENT.has(m))
    if (matches.length) issues.push(`${name}: ${r.label} in SVG/HTML text: ${matches.slice(0, 6).join(', ')}`)
  }

  for (const sm of noComments.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
    const scriptBody = sm[1]
    for (const q of scriptBody.matchAll(/["']([^"'\n]{2,})["']/g)) {
      const lit = q[1]
      if (/^#[0-9a-fA-F]{3,8}$/.test(lit) || /^https?:\/\//.test(lit) || /^[MLZ\d\s.,-]+$/.test(lit)) continue
      const hits = [...new Set([...lit.matchAll(/\b(?:[a-z]+[A-Z][A-Za-z0-9]*|[A-Z][a-z]+[A-Z][A-Za-z0-9]*|[a-z]+_[a-z]+)\b|\b\w+\.tsx?\b|\b\w+\(\)/g)].map(m => m[0]))]
        .filter(m => !ALLOWED_IDENT.has(m) && !ALLOWED_JS_STRINGS.has(m))
      if (hits.length) issues.push(`${name}: code id in <script> literal: ${hits.slice(0, 6).join(', ')}`)
    }
  }

  return issues
}

if (!fs.existsSync(htmlDir)) {
  console.error('docs/artifacts/visuals/html/ directory not found.')
  process.exit(1)
}

const htmlFiles = fs.readdirSync(htmlDir)
  .filter(f => f.endsWith('.html'))
  .sort()
  .filter(f => !filters.length || filters.some(flt => f.includes(flt)))

const allIssues = []
const stalePng = []
const staleWebp = []

for (const file of htmlFiles) {
  const slug = path.basename(file, '.html')
  const htmlPath = path.join(htmlDir, file)
  const pngPath = path.join(pngDir, `${slug}.png`)
  const html = fs.readFileSync(htmlPath, 'utf8')
  allIssues.push(...lintDiagram(html, file))

  const htmlMtime = fs.statSync(htmlPath).mtimeMs
  const pngMissing = !fs.existsSync(pngPath)
  if (force || pngMissing || fs.statSync(pngPath).mtimeMs < htmlMtime) {
    stalePng.push({ slug, htmlPath, pngPath, size: parseViewport(html) })
  }

  if (webpSlugs.has(slug)) {
    const wp = path.join(webpDir, `${slug}.webp`)
    if (force || !fs.existsSync(wp) || (fs.existsSync(pngPath) && fs.statSync(wp).mtimeMs < fs.statSync(pngPath).mtimeMs)) {
      staleWebp.push({ slug, pngPath, wp })
    }
  }
}

if (allIssues.length) {
  console.log(`Diagram lint issues (${allIssues.length}):`)
  for (const iss of allIssues) console.log(`  - ${iss}`)
} else {
  console.log(`PASS diagram lint (${htmlFiles.length} HTML files clean)`)
}

if (checkOnly) {
  if (stalePng.length) console.log(`Stale PNGs (${stalePng.length}): ${stalePng.map(x => x.slug).join(', ')}`)
  if (staleWebp.length) console.log(`Stale WebPs (${staleWebp.length}): ${staleWebp.map(x => x.slug).join(', ')}`)
  if (!stalePng.length && !staleWebp.length) console.log('PASS diagram freshness (all PNGs & WebPs current)')
  process.exit(allIssues.length || stalePng.length || staleWebp.length ? 1 : 0)
}

let rendered = 0
if (stalePng.length) {
  const chrome = findChrome()
  if (!chrome) {
    console.error('Chrome binary not found; cannot render PNGs.')
    process.exit(1)
  }
  fs.mkdirSync(pngDir, { recursive: true })
  for (const item of stalePng) {
    const [w, h] = item.size
    const proc = spawnSync(chrome, [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--force-device-scale-factor=2',
      `--window-size=${w},${h}`,
      '--hide-scrollbars',
      `--screenshot=${item.pngPath}`,
      pathToFileURL(item.htmlPath).href
    ], { cwd: repoRoot, encoding: 'utf8' })
    if (proc.status !== 0) {
      console.error(`FAIL render ${item.slug}: ${(proc.stderr || '').trim().split('\n')[0]}`)
      process.exit(1)
    }
    rendered++
    console.log(`RENDER ${item.slug}.png (${w}x${h} @2x)`)
  }
}

let encoded = 0
for (const slug of webpSlugs) {
  if (filters.length && !filters.some(flt => slug.includes(flt))) continue
  const pngPath = path.join(pngDir, `${slug}.png`)
  const wp = path.join(webpDir, `${slug}.webp`)
  if (!fs.existsSync(pngPath)) continue
  const need = force || !fs.existsSync(wp) || fs.statSync(wp).mtimeMs < fs.statSync(pngPath).mtimeMs
  if (!need) continue
  fs.mkdirSync(webpDir, { recursive: true })
  const proc = spawnSync('cwebp', ['-q', '80', '-m', '6', pngPath, '-o', wp], { cwd: repoRoot, encoding: 'utf8' })
  if (proc.status !== 0) {
    console.error(`FAIL cwebp ${slug}: ${(proc.stderr || '').trim().split('\n')[0]}`)
    process.exit(1)
  }
  encoded++
  console.log(`WEBP ${slug}.webp`)
}

console.log(`DONE diagrams (rendered:${rendered}, webp:${encoded}, lintIssues:${allIssues.length})`)
process.exit(allIssues.length ? 1 : 0)
