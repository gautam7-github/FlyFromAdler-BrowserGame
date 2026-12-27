#!/usr/bin/env node
/**
 * Comprehensive zero-dependency headless Chrome QA screenshot & annotation runner
 * for Fly from ALDER. Drives Chrome directly via Chrome DevTools Protocol (CDP)
 * using built-in Node `fetch` + `WebSocket`.
 *
 * Captures every major UI state, menu, overlay, dialog, theme, camera preset,
 * live Flight Control action, radar trace, Timetable Gantt mode, Radio filter,
 * console/error audit, and responsive mobile tab into a filterable HTML gallery
 * (`index.html` + `report.json`).
 *
 * Usage:
 *   npm run screenshots
 *   node scripts/qa/annotate-screenshots.mjs --url http://localhost:5173
 *   node scripts/qa/annotate-screenshots.mjs --only action
 *   node scripts/qa/annotate-screenshots.mjs --no-annotations --out docs/artifacts/qa-raw
 *   node scripts/qa/annotate-screenshots.mjs --fast
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const args = process.argv.slice(2)

if (args.includes('--help') || args.includes('-h')) {
  console.log(`Fly from ALDER — Comprehensive Annotated Screenshot Runner

Options:
  --url <url>        Attach to an already running server (default: serve dist/ via vite preview)
  --port <num>       Port for vite preview (default: 4173)
  --cdp-port <num>   Chrome DevTools port (default: 9229)
  --out <dir>        Output directory (default: docs/artifacts/screenshots/<section>/<page>.png)
  --only <substr>    Capture only scenes matching name or category substring
  --wait-ms <num>    Initial boot wait ms (default: 2200)
  --no-annotations   Save clean raw screenshots without dashed callout boxes
  --skip-mobile      Skip mobile 390x844 captures
  --fast             Shorter simulation wait (fewer in-flight traces, quicker run)
  --help             Show this help
`)
  process.exit(0)
}

const flagVal = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const NO_ANNOT = args.includes('--no-annotations')
const SKIP_MOBILE = args.includes('--skip-mobile')
const FAST = args.includes('--fast')
const TARGET_URL = flagVal('--url', '')
const PREVIEW_PORT = Number(flagVal('--port', '4173'))
const CDP_PORT = Number(flagVal('--cdp-port', '9229'))
const WAIT_MS = Number(flagVal('--wait-ms', '2200'))
const ONLY_FILTER = flagVal('--only', '').toLowerCase()
const OUT_DIR = path.resolve(ROOT, flagVal('--out', path.join('docs', 'artifacts', 'screenshots')))

const sectionSlug = category =>
  String(category)
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '') || 'other'

function findChrome() {
  const candidates = [
    process.env.CHROME_BIN,
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
    '/Applications/Chromium.app/Contents/MacOS/Chromium',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
  ].filter(Boolean)
  for (const p of candidates) {
    if (fs.existsSync(p)) return p
  }
  throw new Error('Google Chrome / Chromium binary not found. Set CHROME_BIN=/path/to/chrome.')
}

const sleep = ms => new Promise(r => setTimeout(r, ms))

async function waitForHttp(url, timeoutMs = 15000) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      const res = await fetch(url)
      if (res.ok) return true
    } catch {
      /* retry */
    }
    await sleep(250)
  }
  throw new Error(`Timed out waiting for ${url}`)
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl)
    this.seq = 0
    this.pending = new Map()
    this.consoleErrors = []
    this.pageErrors = []
    this.ready = new Promise((resolve, reject) => {
      this.ws.addEventListener('open', resolve, { once: true })
      this.ws.addEventListener('error', reject, { once: true })
    })
    this.ws.addEventListener('message', ev => {
      const msg = JSON.parse(String(ev.data))
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id)
        this.pending.delete(msg.id)
        if (msg.error) reject(new Error(msg.error.message || JSON.stringify(msg.error)))
        else resolve(msg.result)
        return
      }
      if (msg.method === 'Runtime.consoleAPICalled' && msg.params?.type === 'error') {
        const text = (msg.params.args || []).map(a => a.value ?? a.description ?? '').join(' ').trim()
        if (text) this.consoleErrors.push(text.slice(0, 300))
      } else if (msg.method === 'Runtime.exceptionThrown') {
        const desc = msg.params?.exceptionDetails?.exception?.description || msg.params?.exceptionDetails?.text || 'Uncaught exception'
        this.pageErrors.push(String(desc).slice(0, 300))
      }
    })
  }

  async send(method, params = {}) {
    await this.ready
    const id = ++this.seq
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
    })
  }

  async eval(expression) {
    const res = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true,
    })
    if (res.exceptionDetails) {
      throw new Error(res.exceptionDetails.text || 'Runtime.evaluate exception')
    }
    return res.result?.value
  }

  close() {
    try {
      this.ws.close()
    } catch {
      /* ignore */
    }
  }
}

function buildAnnotateScript(sceneTitle, callouts, enabled, note) {
  return `(() => {
    const prev = document.getElementById('__alder_qa_overlay')
    if (prev) prev.remove()
    const metrics = []
    const specs = ${JSON.stringify(callouts)}
    for (const spec of specs) {
      const el = document.querySelector(spec.selector)
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (r.width < 4 || r.height < 4) continue
      const overflowY = el.scrollHeight > el.clientHeight + 2
      const overflowX = el.scrollWidth > el.clientWidth + 2
      const clipped = []
      if (overflowY) clipped.push('scrollY ' + Math.round(el.scrollHeight) + '>' + Math.round(el.clientHeight))
      if (overflowX) clipped.push('scrollX ' + Math.round(el.scrollWidth) + '>' + Math.round(el.clientWidth))
      metrics.push({
        id: spec.id,
        label: spec.label,
        selector: spec.selector,
        rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
        overflow: clipped,
      })
    }

    // Grab lightweight canvas & live simulation telemetry snapshot for annotation banner.
    const canvas = document.querySelector('.v3-field canvas')
    const simMeta = {
      canvas: canvas ? canvas.width + '×' + canvas.height : 'none',
      strips: document.querySelectorAll('.v3-strip-row').length,
      clock: document.querySelector('.v3-clock-zulu')?.textContent?.trim() || '',
      radioMsgs: document.querySelectorAll('.v3-radio-msg').length,
    }

    if (!${JSON.stringify(enabled)}) return { metrics, simMeta }

    const root = document.createElement('div')
    root.id = '__alder_qa_overlay'
    root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:999999;font-family:-apple-system,BlinkMacSystemFont,Arial,sans-serif;'

    for (const m of metrics) {
      const warn = m.overflow.length > 0
      const color = warn ? '#dc2626' : '#f04e45'
      const box = document.createElement('div')
      box.style.cssText =
        'position:fixed;left:' + m.rect.x + 'px;top:' + m.rect.y + 'px;width:' + m.rect.w + 'px;height:' + m.rect.h +
        'px;border:1.5px dashed ' + color + ';box-sizing:border-box;background:rgba(240,78,69,0.03);'

      const tag = document.createElement('div')
      const topPx = m.rect.y < 22 ? 2 : -17
      tag.textContent = m.id + ' · ' + m.label + ' (' + m.rect.w + '×' + m.rect.h + (warn ? ' · ' + m.overflow.join(', ') : '') + ')'
      tag.style.cssText =
        'position:absolute;left:-1px;top:' + topPx + 'px;padding:1px 6px;border-radius:3px;font-size:10px;font-weight:800;line-height:14px;' +
        'white-space:nowrap;color:#fff;background:' + color + ';box-shadow:0 1px 4px rgba(0,0,0,0.35);'
      box.appendChild(tag)
      root.appendChild(box)
    }

    const banner = document.createElement('div')
    banner.style.cssText =
      'position:fixed;top:0;right:0;max-width:58vw;padding:4px 10px;background:rgba(20,20,19,0.92);color:#faf9f6;' +
      'font-size:10px;font-weight:700;letter-spacing:0.03em;border-bottom-left-radius:5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'
    const overflows = metrics.filter(m => m.overflow.length).length
    const parts = [
      'QA',
      ${JSON.stringify(sceneTitle)},
      simMeta.clock ? simMeta.clock : null,
      metrics.length + ' boxes',
      overflows ? overflows + ' overflow' : '0 overflow',
      ${JSON.stringify(note || '')} || null,
    ].filter(Boolean)
    banner.textContent = parts.join(' · ')
    root.appendChild(banner)

    document.body.appendChild(root)
    return { metrics, simMeta }
  })()`
}

async function clearAnnotations(cdp) {
  await cdp.eval(`document.getElementById('__alder_qa_overlay')?.remove()`)
}

async function dismissDialogs(cdp) {
  await cdp.eval(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.querySelectorAll('dialog[open] button[aria-label*="Close" i], dialog[open] button[aria-label*="Cancel" i]').forEach(b => b.click())
    document.querySelectorAll('.v3-modal-close, .k-dialog button[aria-label="Close"]').forEach(b => b.click())
    document.querySelectorAll('dialog[open]').forEach(d => { try { d.close() } catch {} })
  })()`)
  await sleep(160)
}

async function waitFor(cdp, expr, timeoutMs = 15000, stepMs = 250) {
  const end = Date.now() + timeoutMs
  while (Date.now() < end) {
    try {
      const ok = await cdp.eval(expr)
      if (ok) return ok
    } catch {
      /* retry */
    }
    await sleep(stepMs)
  }
  return false
}

async function clickByAria(cdp, pattern) {
  return cdp.eval(`(() => {
    const re = new RegExp(${JSON.stringify(pattern)}, 'i')
    const el = [...document.querySelectorAll('button, [role="tab"]')].find(b => !b.disabled && re.test(b.getAttribute('aria-label') || ''))
    if (!el) return false
    el.click()
    return true
  })()`)
}

async function clickByText(cdp, selector, pattern) {
  return cdp.eval(`(() => {
    const re = new RegExp(${JSON.stringify(pattern)}, 'i')
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(b => !b.disabled && re.test((b.textContent || '').trim()))
    if (!el) return false
    el.click()
    return true
  })()`)
}

async function hoverByAria(cdp, pattern) {
  const pt = await cdp.eval(`(() => {
    const re = new RegExp(${JSON.stringify(pattern)}, 'i')
    const el = [...document.querySelectorAll('button')].find(b => re.test(b.getAttribute('aria-label') || ''))
    if (!el) return null
    el.focus()
    const r = el.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  })()`)
  if (!pt) return false
  await cdp.send('Input.dispatchMouseEvent', { type: 'mouseMoved', x: pt.x, y: pt.y })
  return true
}

async function selectByAria(cdp, aria, value, keepOpen = false) {
  const opened = await cdp.eval(`(() => {
    const el = [...document.querySelectorAll('button.v3-select-trigger')].find(b => b.getAttribute('aria-label') === ${JSON.stringify(aria)})
    if (!el) return false
    el.click()
    return true
  })()`)
  if (!opened) return false
  await sleep(90)
  if (keepOpen) return true
  return cdp.eval(`(() => {
    const el = [...document.querySelectorAll('.v3-select-menu [role="option"]')].find(o => !o.disabled && o.getAttribute('data-value') === ${JSON.stringify(String(value))})
    if (!el) return false
    el.click()
    return true
  })()`)
}

async function clickMoreItem(cdp, pattern) {
  if (!(await clickByAria(cdp, '^Menu$'))) return false
  await sleep(90)
  return clickByText(cdp, '.v3-popover button', pattern)
}

async function clickStripMenuItem(cdp, pattern) {
  if (!(await clickByAria(cdp, '^Flight strip actions$'))) return false
  await sleep(90)
  return clickByText(cdp, '.v3-popover button', pattern)
}

async function pressKey(cdp, key, code = key, modifiers = 0) {
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyDown', key, code, modifiers })
  await cdp.send('Input.dispatchKeyEvent', { type: 'keyUp', key, code, modifiers })
}

async function setInputValue(cdp, selector, value) {
  return cdp.eval(`(() => {
    const el = document.querySelector(${JSON.stringify(selector)})
    if (!el) return false
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')?.set
    el.focus()
    if (setter) setter.call(el, ${JSON.stringify(value)})
    else el.value = ${JSON.stringify(value)}
    el.dispatchEvent(new Event('input', { bubbles: true }))
    el.dispatchEvent(new Event('change', { bubbles: true }))
    return true
  })()`)
}

async function setThemeInSettings(cdp, themeName) {
  if (!(await clickMoreItem(cdp, '^Settings$'))) return false
  await sleep(160)
  const changed = await cdp.eval(`(() => {
    const re = new RegExp(${JSON.stringify(themeName)}, 'i')
    const btn = [...document.querySelectorAll('dialog button, [role="dialog"] button')].find(b => re.test((b.textContent || '').trim()))
    if (btn) { btn.click(); return 'button' }
    const sel = [...document.querySelectorAll('dialog select, [role="dialog"] select')].find(s => [...s.options].some(o => re.test(o.text) || re.test(o.value)))
    if (sel) {
      const opt = [...sel.options].find(o => re.test(o.text) || re.test(o.value))
      sel.value = opt.value
      sel.dispatchEvent(new Event('change', { bubbles: true }))
      return 'select'
    }
    return null
  })()`)
  await dismissDialogs(cdp)
  await sleep(260)
  return !!changed
}

function wanted(name, category) {
  if (!ONLY_FILTER) return true
  return name.toLowerCase().includes(ONLY_FILTER) || category.toLowerCase().includes(ONLY_FILTER)
}

async function capture(cdp, name, category, title, callouts, report, note = '') {
  if (!wanted(name, category)) return
  await sleep(220)
  const errBefore = cdp.consoleErrors.length + cdp.pageErrors.length
  const { metrics, simMeta } = await cdp.eval(buildAnnotateScript(title, callouts, !NO_ANNOT, note))
  await sleep(110)
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
  const relFile = `${sectionSlug(category)}/${name}.png`
  const file = path.join(OUT_DIR, relFile)
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'))
  await clearAnnotations(cdp)
  const newErrors = cdp.consoleErrors.length + cdp.pageErrors.length - errBefore
  report.shots.push({ file: relFile, category, title, note, simMeta, metrics, newErrors })
  const warns = metrics.filter(m => m.overflow.length).map(m => `${m.id}:${m.overflow.join('/')}`)
  console.log(
    `Captured ${relFile} [${category}] (${metrics.length} boxes${warns.length ? ', OVERFLOW: ' + warns.join(', ') : ''}${newErrors ? ', ERRORS: ' + newErrors : ''})`,
  )
}

const DESKTOP_CALLOUTS = [
  { id: '1', label: 'Toolbar', selector: '.v3-toolbar-host' },
  { id: '2', label: 'Sim Clock', selector: '.v3-menu-clock' },
  { id: '3', label: 'Left Rail', selector: '.v3-rail' },
  { id: '4', label: 'Field Canvas', selector: '.v3-field' },
  { id: '5', label: 'Strips', selector: '.v3-strips' },
  { id: '6', label: 'Radar Pane', selector: '.v3-radar-pane' },
  { id: '7', label: 'Bottom Dock', selector: '.v3-dock-host' },
]

const FC_CALLOUTS = [
  ...DESKTOP_CALLOUTS,
  { id: '8', label: 'FC Controls', selector: '.v3-ws-left' },
  { id: '9', label: 'FC Workspace', selector: '.v3-ws-right' },
]

const MODAL_CALLOUTS = [
  { id: 'M', label: 'Dialog / Popover', selector: 'dialog[open], .k-dialog, .v3-popover, [role="dialog"], [role="listbox"]' },
  { id: 'T', label: 'Toolbar', selector: '.v3-toolbar-host' },
]

function escHtml(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
}

function writeContactSheet(report) {
  const categories = ['All', ...new Set(report.shots.map(s => s.category))]
  const pills = categories
    .map((c, i) => `<button type="button" class="pill${i === 0 ? ' active' : ''}" data-cat="${escHtml(c)}">${escHtml(c)}</button>`)
    .join('')
  const totalOverflows = report.shots.reduce((n, s) => n + s.metrics.filter(m => m.overflow.length).length, 0)
  const totalErrors = report.consoleErrors.length + report.pageErrors.length

  const cards = report.shots
    .map((s, idx) => {
      const warnCount = s.metrics.filter(m => m.overflow.length).length
      const items = s.metrics
        .map(m => {
          const badge = m.overflow.length ? `<span class="warn">${escHtml(m.overflow.join(', '))}</span>` : '<span class="ok">OK</span>'
          return `<li><b>${escHtml(m.id)}</b> ${escHtml(m.label)} <code>${m.rect.w}×${m.rect.h}</code> ${badge}</li>`
        })
        .join('')
      const noteHtml = s.note ? `<p class="note">${escHtml(s.note)}</p>` : ''
      const metaLine = [s.simMeta?.clock, `strips:${s.simMeta?.strips ?? 0}`, `radio:${s.simMeta?.radioMsgs ?? 0}`, `canvas:${s.simMeta?.canvas ?? 'none'}`]
        .filter(Boolean)
        .join(' · ')
      return `<section class="card" data-idx="${idx}" data-cat="${escHtml(s.category)}" data-warn="${warnCount > 0 ? '1' : '0'}" data-search="${escHtml((s.title + ' ' + s.category + ' ' + s.file + ' ' + (s.note || '')).toLowerCase())}">
  <h2><span>${escHtml(s.title)}</span><em>${escHtml(s.category)}</em></h2>
  <button type="button" class="thumb" data-open="${idx}"><img src="${escHtml(s.file)}" alt="${escHtml(s.title)}" loading="lazy" /></button>
  ${noteHtml}
  <div class="submeta">${escHtml(metaLine)}</div>
  <ul>${items}</ul>
</section>`
    })
    .join('\n')

  const errorBlock = totalErrors
    ? `<section class="errbox"><h3>Console / Runtime Errors (${totalErrors})</h3><ul>${[
        ...report.pageErrors.map(e => `<li><b>PAGE</b> ${escHtml(e)}</li>`),
        ...report.consoleErrors.map(e => `<li><b>CONSOLE</b> ${escHtml(e)}</li>`),
      ].join('')}</ul></section>`
    : ''

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fly from ALDER — Comprehensive In-Action QA Gallery</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; margin: 0; padding: 24px; background: #f4f3ef; color: #141413; }
  h1 { margin: 0 0 6px; font-size: 20px; }
  .kpis { display: flex; flex-wrap: wrap; gap: 10px; margin: 10px 0 16px; }
  .kpi { background: #faf9f6; border: 1px solid #d6d4cc; border-radius: 5px; padding: 6px 12px; font-size: 11px; }
  .kpi strong { font-size: 14px; display: block; }
  .kpi.bad strong { color: #dc2626; }
  .kpi.good strong { color: #16794b; }
  .controls { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; margin-bottom: 16px; }
  .pill { border: 1px solid #d6d4cc; background: #faf9f6; color: #141413; padding: 5px 10px; border-radius: 4px; font-size: 11px; font-weight: 700; cursor: pointer; }
  .pill.active { background: #141413; color: #faf9f6; border-color: #141413; }
  #search { margin-left: auto; padding: 5px 9px; border: 1px solid #d6d4cc; border-radius: 4px; background: #faf9f6; font-size: 12px; min-width: 210px; }
  .errbox { background: #fdeceb; border: 1px solid #f04e45; border-radius: 6px; padding: 10px 14px; margin-bottom: 18px; font-size: 11.5px; }
  .errbox h3 { margin: 0 0 6px; color: #b91c1c; font-size: 12.5px; }
  .errbox ul { margin: 0; padding-left: 18px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); gap: 16px; }
  .card { background: #faf9f6; border: 1px solid #d6d4cc; border-radius: 6px; overflow: hidden; display: flex; flex-direction: column; }
  .card h2 { margin: 0; padding: 8px 12px; font-size: 12.5px; background: #eceae4; border-bottom: 1px solid #d6d4cc; display: flex; justify-content: space-between; gap: 8px; }
  .card h2 em { font-style: normal; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #5c5b57; }
  .thumb { border: 0; padding: 0; margin: 0; background: #000; cursor: zoom-in; display: block; width: 100%; }
  .thumb img { width: 100%; display: block; border-bottom: 1px solid #d6d4cc; }
  .note { margin: 0; padding: 6px 12px 0; font-size: 11px; color: #141413; }
  .submeta { padding: 4px 12px; font-size: 10px; font-family: ui-monospace, monospace; color: #5c5b57; border-bottom: 1px solid #eceae4; }
  .card ul { margin: 0; padding: 8px 12px 10px; list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 3px 10px; font-size: 10.5px; }
  code { color: #5c5b57; }
  .ok { color: #16794b; font-weight: 700; }
  .warn { color: #dc2626; font-weight: 700; }
  .lightbox { position: fixed; inset: 0; background: rgba(10,12,14,0.92); display: none; align-items: center; justify-content: center; flex-direction: column; padding: 20px; z-index: 100; }
  .lightbox.open { display: flex; }
  .lightbox img { max-width: 96vw; max-height: 86vh; border: 1px solid #555; border-radius: 4px; background: #111; }
  .lightbox p { color: #faf9f6; font-size: 13px; margin: 10px 0 0; }
  .lb-nav { position: fixed; top: 50%; transform: translateY(-50%); background: rgba(255,255,255,0.16); color: #fff; border: 0; width: 42px; height: 42px; border-radius: 999px; font-size: 20px; cursor: pointer; }
  #lbPrev { left: 16px; } #lbNext { right: 16px; } #lbClose { position: fixed; top: 14px; right: 16px; background: rgba(255,255,255,0.18); color: #fff; border: 0; padding: 6px 12px; border-radius: 4px; cursor: pointer; font-weight: 700; }
</style>
</head>
<body>
  <h1>Fly from ALDER — Comprehensive In-Action QA Gallery</h1>
  <div class="kpis">
    <div class="kpi"><strong>${report.shots.length}</strong>Captures</div>
    <div class="kpi ${totalOverflows ? 'bad' : 'good'}"><strong>${totalOverflows}</strong>Overflow warnings</div>
    <div class="kpi ${totalErrors ? 'bad' : 'good'}"><strong>${totalErrors}</strong>Runtime/console errors</div>
    <div class="kpi"><strong>${report.durationSec}s</strong>Elapsed</div>
    <div class="kpi"><strong>${escHtml(report.url)}</strong>Target URL</div>
  </div>
  ${errorBlock}
  <div class="controls">
    ${pills}
    <button type="button" class="pill" id="onlyWarn">Overflows only</button>
    <input id="search" type="search" placeholder="Search screenshots…" />
  </div>
  <div class="grid">${cards}</div>
  <div class="lightbox" id="lb">
    <button id="lbClose" type="button">Close (Esc)</button>
    <button id="lbPrev" class="lb-nav" type="button">‹</button>
    <img id="lbImg" src="" alt="" />
    <p id="lbCap"></p>
    <button id="lbNext" class="lb-nav" type="button">›</button>
  </div>
  <script>
    const data = ${JSON.stringify(report.shots.map(s => ({ file: s.file, title: s.title, category: s.category })))}
    let activeCat = 'All', warnOnly = false, query = '', curIdx = 0
    const pills = [...document.querySelectorAll('.pill[data-cat]')]
    const cards = [...document.querySelectorAll('.card')]
    const apply = () => cards.forEach(c => {
      const okCat = activeCat === 'All' || c.dataset.cat === activeCat
      const okWarn = !warnOnly || c.dataset.warn === '1'
      const okQ = !query || c.dataset.search.includes(query)
      c.style.display = (okCat && okWarn && okQ) ? '' : 'none'
    })
    pills.forEach(p => p.addEventListener('click', () => {
      activeCat = p.dataset.cat
      pills.forEach(x => x.classList.toggle('active', x === p))
      apply()
    }))
    document.getElementById('onlyWarn').addEventListener('click', e => {
      warnOnly = !warnOnly
      e.currentTarget.classList.toggle('active', warnOnly)
      apply()
    })
    document.getElementById('search').addEventListener('input', e => { query = e.target.value.trim().toLowerCase(); apply() })
    const lb = document.getElementById('lb'), lbImg = document.getElementById('lbImg'), lbCap = document.getElementById('lbCap')
    const showIdx = i => {
      curIdx = (i + data.length) % data.length
      lbImg.src = data[curIdx].file
      lbCap.textContent = (curIdx + 1) + '/' + data.length + ' · [' + data[curIdx].category + '] ' + data[curIdx].title
      lb.classList.add('open')
    }
    document.querySelectorAll('.thumb').forEach(b => b.addEventListener('click', () => showIdx(Number(b.dataset.open))))
    document.getElementById('lbClose').addEventListener('click', () => lb.classList.remove('open'))
    document.getElementById('lbPrev').addEventListener('click', () => showIdx(curIdx - 1))
    document.getElementById('lbNext').addEventListener('click', () => showIdx(curIdx + 1))
    document.addEventListener('keydown', e => {
      if (!lb.classList.contains('open')) return
      if (e.key === 'Escape') lb.classList.remove('open')
      if (e.key === 'ArrowLeft') showIdx(curIdx - 1)
      if (e.key === 'ArrowRight') showIdx(curIdx + 1)
    })
  </script>
</body>
</html>`
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), html)
}

async function main() {
  const startedAt = Date.now()
  fs.mkdirSync(OUT_DIR, { recursive: true })
  const chromeBin = findChrome()
  let previewProc = null
  let url = TARGET_URL

  if (!url) {
    url = `http://127.0.0.1:${PREVIEW_PORT}/`
    if (!fs.existsSync(path.join(ROOT, 'dist', 'index.html'))) {
      throw new Error('dist/index.html missing. Run `npm run build` first or pass `--url http://localhost:5173`.')
    }
    previewProc = spawn(
      process.execPath,
      [path.join(ROOT, 'node_modules', 'vite', 'bin', 'vite.js'), 'preview', '--host', '127.0.0.1', '--port', String(PREVIEW_PORT), '--strictPort'],
      { cwd: ROOT, stdio: 'ignore' },
    )
    await waitForHttp(url)
  }

  const userDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'alder-cdp-'))
  const chromeProc = spawn(
    chromeBin,
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--disable-dev-shm-usage',
      '--window-size=1440,900',
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${userDataDir}`,
      'about:blank',
    ],
    { stdio: 'ignore' },
  )

  let cdp = null
  const report = {
    generatedAt: new Date().toISOString(),
    url,
    annotations: !NO_ANNOT,
    durationSec: 0,
    consoleErrors: [],
    pageErrors: [],
    shots: [],
  }

  try {
    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`)
    const tabRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
    const tab = await tabRes.json()
    cdp = new CdpClient(tab.webSocketDebuggerUrl)

    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await sleep(WAIT_MS)

    // ── 1. Launch / Start Menu ──
    await capture(cdp, '01-start-menu-top', 'Launch', 'Start Menu (Top / Hero)', [
      { id: '1', label: 'Launch Shell', selector: '.ws-launch' },
      { id: '2', label: 'Start Button', selector: '.ws-launch button.primary, .ws-launch button[type="submit"], button.start-btn' },
    ], report, 'Cold-start default launch screen')

    await cdp.eval(`(() => { const el = document.querySelector('.ws-launch'); if (el) el.scrollTop = el.scrollHeight; else window.scrollTo(0, document.body.scrollHeight) })()`)
    await capture(cdp, '02-start-menu-options', 'Launch', 'Start Menu (Scrolled / Options)', [
      { id: '1', label: 'Launch Shell', selector: '.ws-launch' },
    ], report, 'Mode, difficulty, weather, seed & autosave options')

    await cdp.eval(`(() => { const el = document.querySelector('.ws-launch'); if (el) el.scrollTop = 0; window.scrollTo(0, 0) })()`)
    await clickByText(cdp, 'button', '^(start|launch|play|new shift|begin)')
    await waitFor(cdp, `!!document.querySelector('.v3-toolbar-host')`, 8000)
    await sleep(800)

    // ── 2. Cold Start & Layout Flexibility ──
    await capture(cdp, '03-cold-start-layout', 'Layout', 'Cold Start (Dock Hidden, Radar Active)', DESKTOP_CALLOUTS, report, 'Empty Flight Control pane stays hidden so map fills center')

    await clickByAria(cdp, '^Pause$')
    await capture(cdp, '04-paused-state', 'Layout', 'Paused State (Amber Menu Bar Clock)', DESKTOP_CALLOUTS, report)
    await clickByAria(cdp, '^Resume$')

    if (await clickByAria(cdp, '^Hide map rail$')) {
      await capture(cdp, '05-layout-rail-collapsed', 'Layout', 'Left Tool Rail Collapsed', DESKTOP_CALLOUTS, report)
      await clickByAria(cdp, '^Show map rail$')
    }

    if (await clickStripMenuItem(cdp, 'Hide flight strips')) {
      await capture(cdp, '06-layout-strips-folded', 'Layout', 'Strips Folded (Full-Height Radar)', DESKTOP_CALLOUTS, report)
      await clickByAria(cdp, '^Toggle flight strips$')
    }

    if (await clickByAria(cdp, '^Hide radar panel$')) {
      await capture(cdp, '07-layout-radar-hidden', 'Layout', 'Radar Hidden (Full-Height Strips)', DESKTOP_CALLOUTS, report)
      await clickByAria(cdp, '^Toggle radar panel$')
    }

    // ── 3. Toolbar Dropdowns & Menus ──
    if (await selectByAria(cdp, 'Role', 'TWR', true)) {
      await capture(cdp, '08-toolbar-role-menu', 'Toolbar', 'Role Dropdown Open', MODAL_CALLOUTS, report)
      await pressKey(cdp, 'Escape')
    }
    for (const [slug, value, desc] of [['twr', 'TWR', 'Tower scope filter'], ['gnd', 'GND', 'Ground scope filter'], ['all', 'BOTH', 'Combined scope']]) {
      await selectByAria(cdp, 'Role', value)
      await capture(cdp, `09-role-${slug}`, 'Toolbar', `Role · ${slug.toUpperCase()}`, DESKTOP_CALLOUTS, report, desc)
    }
    if (await selectByAria(cdp, 'Simulation speed', '1', true)) {
      await capture(cdp, '10-toolbar-speed-menu', 'Toolbar', 'Speed Multiplier Dropdown Open', MODAL_CALLOUTS, report)
      await pressKey(cdp, 'Escape')
    }
    if (await clickByAria(cdp, '^Menu$')) {
      await capture(cdp, '11-toolbar-more-menu', 'Toolbar', 'Menu Popover', MODAL_CALLOUTS, report, 'Session, camera views, display & help')
      await pressKey(cdp, 'Escape')
    }

    // ── 4. Display Views & Camera Presets ──
    for (const [slug, label, note] of [
      ['radar', '^Radar$', 'Dedicated 15 NM TRACON radar with range rings'],
      ['wx', '^Wx$', 'Precipitation & weather scope'],
      ['field', '^Field$', 'Island estuary surface field'],
    ]) {
      await clickByText(cdp, '[aria-label="Display view"] button', label)
      await capture(cdp, `12-view-${slug}`, 'Views', `Display View · ${slug.toUpperCase()}`, DESKTOP_CALLOUTS, report, note)
    }

    for (const [slug, item, note] of [
      ['4nm-final', '4 NM final', 'Approach final corridor close-up'],
      ['threshold', 'Active threshold', 'Runway end threshold, ALS & markings'],
      ['fit', 'Fit airport', 'Full ALDER estuary island overview'],
    ]) {
      if (await clickMoreItem(cdp, item)) {
        await sleep(360)
        await capture(cdp, `13-cam-${slug}`, 'Views', `Camera · ${item}`, DESKTOP_CALLOUTS, report, note)
      }
    }

    // Zoom in tight to verify high-zoom terminal/stand labels, jetbridges & zero overlaps
    for (let i = 0; i < 4; i++) {
      await clickByAria(cdp, '^Zoom in$')
      await sleep(120)
    }
    await sleep(300)
    await capture(cdp, '14-cam-zoomed-apron', 'Views', 'Zoomed Apron · Piers, Stands & Labels', DESKTOP_CALLOUTS, report, 'High-zoom label collision check (Pier A/B/C, East Cargo, R01)')
    await clickMoreItem(cdp, 'Fit airport')
    await sleep(300)

    // ── 5. Left Rail Overlays & Tooltips ──
    if (await clickByAria(cdp, '^Toggle weather card$')) {
      await capture(cdp, '15-overlay-weather-card', 'Overlays', 'Floating Weather & ATIS Card ON', [
        ...DESKTOP_CALLOUTS,
        { id: 'W', label: 'Weather Card', selector: '.v3-wx-card' },
      ], report)
      await clickByAria(cdp, '^Toggle weather card$')
    }
    if (await clickByAria(cdp, '^Toggle taxiway labels$')) {
      await capture(cdp, '16-overlay-taxi-labels-off', 'Overlays', 'Taxiway Labels Toggled OFF', DESKTOP_CALLOUTS, report)
      await clickByAria(cdp, '^Toggle taxiway labels$')
    }
    if (await clickByAria(cdp, '^Toggle landside traffic$')) {
      await capture(cdp, '17-overlay-landside-off', 'Overlays', 'Landside Traffic Toggled OFF', DESKTOP_CALLOUTS, report)
      await clickByAria(cdp, '^Toggle landside traffic$')
    }
    if (await hoverByAria(cdp, '^Toggle weather card$')) {
      await capture(cdp, '18-overlay-rail-tooltip', 'Overlays', 'Left Rail Custom Tooltip', [
        { id: '3', label: 'Left Rail', selector: '.v3-rail' },
        { id: 'T', label: 'Tooltip', selector: '.v3-tooltip' },
      ], report)
    }

    // ── 6. Dialogs, Inspectors & Settings ──
    const dialogs = [
      ['19-dialog-legend', () => clickByAria(cdp, '^Map legend$'), 'Dialog · Map Legend'],
      ['20-dialog-runways', () => clickMoreItem(cdp, '^Runway status'), 'Dialog · Runway Status & Closures'],
      ['21-dialog-weather', () => clickByAria(cdp, '^Weather and runways$'), 'Dialog · Weather, ATIS & Runways'],
      ['22-dialog-settings', () => clickMoreItem(cdp, '^Settings$'), 'Dialog · Settings'],
      ['24-dialog-shift-summary', () => cdp.eval(`(() => { const el = document.querySelector('.v3-brand'); if (!el) return false; el.click(); return true })()`), 'Dialog · Shift Summary'],
    ]
    for (const [name, openFn, title] of dialogs) {
      if (await openFn()) {
        await sleep(220)
        await capture(cdp, name, 'Dialogs', title, MODAL_CALLOUTS, report)
        await dismissDialogs(cdp)
      }
    }

    // Find palette with live query typed
    if (await clickMoreItem(cdp, '^Find flight')) {
      await sleep(160)
      await setInputValue(cdp, '.v3-find-input, dialog input[type="search"], [role="dialog"] input', 'A0')
      await capture(cdp, '25-dialog-find-search', 'Dialogs', 'Find Palette (Live Search "A0")', MODAL_CALLOUTS, report)
      await dismissDialogs(cdp)
    }

    // ── 7. Advance Simulation to Populate Live Traffic & Traces ──
    // Ensure simulation is running (not paused in practice mode!) and run at 10x until traffic arrives.
    await clickByAria(cdp, '^Resume$')
    await selectByAria(cdp, 'Simulation speed', '10')
    const waitMs = FAST ? 3000 : 8500
    await selectByAria(cdp, 'Filter flight strips', 'ALL')
    const gotTraffic = await waitFor(
      cdp,
      `document.querySelectorAll('.v3-strip-row').length >= ${FAST ? 1 : 2}`,
      waitMs,
      300,
    )
    if (!gotTraffic) {
      // One extra burst if cold-start wave is slightly delayed
      await sleep(3000)
    }
    // Let live flight trace accumulate multiple fixes from first contact
    await sleep(FAST ? 1500 : 3200)
    await selectByAria(cdp, 'Simulation speed', '1')

    // ── 8. Flight Strips In Action ──
    if (await selectByAria(cdp, 'Filter flight strips', 'ALL', true)) {
      await capture(cdp, '26-strips-filter-menu', 'Strips', 'Strip Filter Dropdown Open', MODAL_CALLOUTS, report)
      await pressKey(cdp, 'Escape')
    }
    await selectByAria(cdp, 'Filter flight strips', 'ALL')
    await capture(cdp, '27-strips-live-all', 'Strips', 'Live Strips (All Flights)', DESKTOP_CALLOUTS, report, 'Needs action & Monitoring sorted live')

    if (await clickByAria(cdp, '^Flight strip actions$')) {
      await capture(cdp, '28-strips-actions-menu', 'Strips', 'Strips ⋯ Actions Menu', MODAL_CALLOUTS, report)
      await pressKey(cdp, 'Escape')
    }
    if (await clickStripMenuItem(cdp, 'Show ramp traffic')) {
      await capture(cdp, '29-strips-ramp-visible', 'Strips', 'Strips · Ramp Traffic Shown', DESKTOP_CALLOUTS, report)
      await clickStripMenuItem(cdp, 'Hide ramp traffic')
    }
    if (await clickStripMenuItem(cdp, 'Search flight strips')) {
      await setInputValue(cdp, '.v3-strips-search', 'A')
      await capture(cdp, '30-strips-search', 'Strips', 'Strips · Live Search Filter', DESKTOP_CALLOUTS, report)
      await setInputValue(cdp, '.v3-strips-search', '')
      await clickStripMenuItem(cdp, 'Search flight strips')
    }
    if (await clickStripMenuItem(cdp, 'Add strip')) {
      await capture(cdp, '31-strips-add-picker', 'Strips', 'Strips · Custom Strip Picker', DESKTOP_CALLOUTS, report)
      await clickByText(cdp, '.v3-strips button', 'Close|Cancel|×')
    }

    // ── 9. Flight Control In Action (Select, Tabs, Live Commands, Modals) ──
    const selectedCallsign = await cdp.eval(`(() => {
      const btn = document.querySelector('.v3-strip-trigger')
      if (!btn) return null
      btn.click()
      return btn.querySelector('.v3-strip-cs')?.textContent?.trim() || 'selected'
    })()`)
    await sleep(450)
    console.log('Selected live flight:', selectedCallsign ?? 'none')

    const fcTabs = [
      ['32-fc-approach-path', 'Approach path', 'Flight control Approach path (3.0°)', 'Airline SVG logo, glideslope & live Radar trace'],
      ['33-fc-telemetry-vectors', 'Telemetry', 'Flight control Telemetry & vectors', 'Editable ALT/SPD/HDG hero cards'],
      ['34-fc-command-terminal', 'Console', 'Flight control Console', 'Per-flight radio transcript & CLI input'],
    ]
    for (const [name, tabText, title, note] of fcTabs) {
      await clickByText(cdp, '.mac-tab-btn', `^${tabText}$`)
      await capture(cdp, name, 'Action', title, FC_CALLOUTS, report, note)
    }

    // Issue a real clearance (primary action button OR Follow-Me OR quick preset) and capture live receipt!
    await clickByText(cdp, '.mac-tab-btn', '^Approach path$')
    const issued = await cdp.eval(`(() => {
      const prim = document.querySelector('.v3-ws-left button.v3-deck-cmd-btn.primary')
      if (prim && !prim.disabled) { prim.click(); return prim.textContent.trim() }
      const qk = [...document.querySelectorAll('.v3-fc-quick-btn')].find(b => !b.disabled)
      if (qk) { qk.click(); return qk.textContent.trim() }
      return null
    })()`)
    await sleep(350)
    await capture(
      cdp,
      '35-action-live-clearance',
      'Action',
      'Live Clearance Transmitted',
      FC_CALLOUTS,
      report,
      issued ? `Issued: "${issued}" — check receipt & map route` : 'No primary action eligible',
    )

    // Assign Follow-Me escort when available
    const followClicked = await clickByText(cdp, '.v3-ws-left button', 'Assign Follow-Me')
    if (followClicked) {
      await sleep(300)
      await capture(cdp, '36-action-follow-me', 'Action', 'Follow-Me Support Vehicle Assigned', FC_CALLOUTS, report)
    }

    // Live Flight details modal & Open composer modal
    if (await clickByText(cdp, '.v3-deck-head-btn', '^Flight details$')) {
      await sleep(220)
      await capture(cdp, '37-action-details-modal', 'Action', 'Flight details modal (logs & actions)', MODAL_CALLOUTS, report)
      await dismissDialogs(cdp)
    }
    if (await clickByText(cdp, '.v3-deck-head-btn', '^Open composer$')) {
      await sleep(220)
      await capture(cdp, '38-action-composer-modal', 'Action', 'Flight command composer', MODAL_CALLOUTS, report)
      await dismissDialogs(cdp)
    }

    // Open keyboard radio CLI (`/`) with live autocomplete hint
    await pressKey(cdp, '/', 'Slash')
    await sleep(200)
    if (await cdp.eval(`!!document.querySelector('.v3-composer input[aria-label="Radio command"]')`)) {
      await setInputValue(cdp, '.v3-composer input[aria-label="Radio command"]', 'SPD 18')
      await capture(cdp, '39-action-cli-command', 'Action', 'Radio Command CLI (/) Active', [
        ...DESKTOP_CALLOUTS,
        { id: 'C', label: 'CLI Composer', selector: '.v3-composer' },
      ], report)
      await pressKey(cdp, 'Escape')
      await clickByAria(cdp, '^Close command composer$')
    }

    // Rewind 30s action when available (sandbox/practice)
    const rewound = await clickByAria(cdp, '^Rewind 30 seconds$')
    if (rewound) {
      await sleep(300)
      await capture(cdp, '40-action-rewind', 'Action', 'Rewind 30s Executed', DESKTOP_CALLOUTS, report)
    }

    // ── 10. Timetable & Synchronized Inline Gantt ──
    await clickByText(cdp, '.mac-tab-btn', 'Timetable')
    await capture(cdp, '41-timetable-gantt-on', 'Timetable', 'Timetable inline Gantt ON (UTC)', DESKTOP_CALLOUTS, report)

    await clickByText(cdp, '.v3-dock button', 'Show UTC\\+1')
    await clickByText(cdp, '.v3-dock button', 'Hide timeline')
    await setInputValue(cdp, '.v3-dock input[aria-label="Filter timetable"]', 'A')
    await capture(cdp, '42-timetable-filtered-local', 'Timetable', 'Timetable filtered & timeline OFF (UTC+1)', DESKTOP_CALLOUTS, report)
    await setInputValue(cdp, '.v3-dock input[aria-label="Filter timetable"]', '')
    await clickByText(cdp, '.v3-dock button', 'Show timeline')
    await clickByText(cdp, '.v3-dock button', 'Show UTC$')
    if (await clickByText(cdp, '.v3-dock button.v3-show-more', '^Show more')) {
      await capture(cdp, '42b-timetable-show-more', 'Timetable', 'Timetable Show more expanded', DESKTOP_CALLOUTS, report)
    }

    // ── 11. Radio Console Dock Tab & ATIS ──
    await clickByText(cdp, '.mac-tab-btn', 'Radio')
    await capture(cdp, '43-radio-twr-live', 'Radio', 'Radio Dock · TWR Live Transcript', DESKTOP_CALLOUTS, report)

    if (await cdp.eval(`(() => { const b = document.querySelector('.v3-atis-chip'); if (b) { b.click(); return true } return false })()`)) {
      await capture(cdp, '44-radio-atis-expanded', 'Radio', 'Radio Dock · ATIS Expanded', DESKTOP_CALLOUTS, report)
      await cdp.eval(`document.querySelector('.v3-atis-chip')?.click()`)
    }
    for (const [slug, val] of [['all', 'ALL'], ['ramp', 'RAMP']]) {
      await selectByAria(cdp, 'Radio filter', val)
      await capture(cdp, `45-radio-${slug}`, 'Radio', `Radio Dock · ${slug.toUpperCase()} Filter`, DESKTOP_CALLOUTS, report)
    }
    if (await clickByAria(cdp, '^Mute radio$')) {
      await capture(cdp, '46-radio-muted', 'Radio', 'Radio Dock · Muted State', DESKTOP_CALLOUTS, report)
      await clickByAria(cdp, '^Unmute radio$')
    }

    // ── 12. Themes (Night / Dusk lighting on island estuary) ──
    await clickByText(cdp, '.mac-tab-btn', 'Flight control')
    for (const [slug, label] of [['night', '^Night$'], ['dusk', '^Dusk$'], ['obsidian', '^Obsidian$']]) {
      if (await setThemeInSettings(cdp, label)) {
        await capture(cdp, `47-theme-${slug}`, 'Themes', `Theme · ${slug.toUpperCase()} Lighting`, DESKTOP_CALLOUTS, report, 'Solar lighting across estuary, wetlands, terminals & runway lights')
      }
    }
    await setThemeInSettings(cdp, '^Day$|^Light$|^Obsidian$')

    // ── 13. Responsive Viewports (1280×720, 1920×1080) ──
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1280, height: 720, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    await capture(cdp, '48-responsive-1280x720', 'Responsive', 'Standard Laptop (1280×720)', DESKTOP_CALLOUTS, report)

    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1920, height: 1080, deviceScaleFactor: 1, mobile: false })
    await sleep(300)
    await capture(cdp, '49-responsive-1920x1080', 'Responsive', 'Wide Workstation (1920×1080)', DESKTOP_CALLOUTS, report)

    // ── 14. Mobile Portrait (390×844) All 5 Tabs & Launch Resume Check ──
    if (!SKIP_MOBILE) {
      await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
      await sleep(450)
      const mobCallouts = [
        { id: '1', label: 'Toolbar', selector: '.v3-toolbar-host' },
        { id: '2', label: 'Speed', selector: 'button.v3-select-trigger[aria-label="Simulation speed"]' },
        { id: '3', label: 'Clock', selector: '.v3-menu-clock' },
        { id: '4', label: 'Mobile Tabs', selector: '.v3-mobile-tabs' },
      ]
      for (const [idx, tab] of ['field', 'strips', 'timetable', 'radio', 'radar'].entries()) {
        await clickByText(cdp, '.v3-mobile-tabs button', `^${tab}`)
        await capture(cdp, `50-mobile-${idx + 1}-${tab}`, 'Mobile', `Mobile 390×844 ${tab.toUpperCase()}`, mobCallouts, report)
      }
      // Verify mobile Launch resume card stays visible inside .ws-launch-card (not hidden inside .ws-launch-hero)
      const resumeSeed = await cdp.eval(`(() => {
        try { return !!localStorage.getItem('tower.1.savedShift') } catch { return false }
      })()`)
      if (resumeSeed) {
        await cdp.send('Page.reload')
        await waitFor(cdp, `!!document.querySelector('.ws-launch-card')`, 8000)
        const resumeVisible = await cdp.eval(`(() => {
          const el = document.querySelector('.ws-launch-card .ws-resume-card')
          if (!el) return false
          const r = el.getBoundingClientRect()
          return r.width > 0 && r.height > 0 && getComputedStyle(el).display !== 'none'
        })()`)
        await capture(cdp, '51-mobile-launch-resume', 'Mobile', 'Mobile 390×844 Launch Resume', [
          { id: 'R', label: 'Resume Card', selector: '.ws-launch-card .ws-resume-card' },
        ], report, resumeVisible ? 'Resume card visible on mobile' : 'ERROR: Resume card hidden on mobile')
      }
    }

    report.consoleErrors = cdp.consoleErrors
    report.pageErrors = cdp.pageErrors
    report.durationSec = Number(((Date.now() - startedAt) / 1000).toFixed(1))

    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2))
    writeContactSheet(report)
    console.log(
      `\nSaved ${report.shots.length} screenshots (${report.consoleErrors.length + report.pageErrors.length} errors) in ${report.durationSec}s to:\n  ${OUT_DIR}`,
    )
  } finally {
    cdp?.close()
    chromeProc.kill('SIGTERM')
    previewProc?.kill('SIGTERM')
    try {
      fs.rmSync(userDataDir, { recursive: true, force: true })
    } catch {
      /* ignore */
    }
  }
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
