#!/usr/bin/env node
/**
 * Zero-dependency headless Chrome screenshot & UI-annotation runner for Fly from ALDER.
 * Drives Chrome directly via Chrome DevTools Protocol (CDP) using built-in Node fetch + WebSocket.
 * Captures every major state, dialog, overlay, desk scope, view mode, Flight Control tab,
 * Timetable mode, Radio filter, pause state, and mobile tab — each with live bounding boxes,
 * overflow checks, and a filterable HTML contact sheet (`index.html` + `report.json`).
 *
 * Usage:
 *   npm run screenshots
 *   node scripts/qa/annotate-screenshots.mjs --url http://localhost:5173
 *   node scripts/qa/annotate-screenshots.mjs --no-annotations --out artifacts/qa-raw
 *   node scripts/qa/annotate-screenshots.mjs --only fc-
 */
import { spawn } from 'node:child_process'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const args = process.argv.slice(2)
const flagVal = (name, fallback) => {
  const i = args.indexOf(name)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}
const NO_ANNOT = args.includes('--no-annotations')
const TARGET_URL = flagVal('--url', '')
const PREVIEW_PORT = Number(flagVal('--port', '4173'))
const CDP_PORT = Number(flagVal('--cdp-port', '9229'))
const WAIT_MS = Number(flagVal('--wait-ms', '2200'))
const ONLY_FILTER = flagVal('--only', '').toLowerCase()
const STAMP = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)
const OUT_DIR = path.resolve(ROOT, flagVal('--out', path.join('artifacts', 'screenshots', STAMP)))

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

function buildAnnotateScript(sceneTitle, callouts, enabled) {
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
    if (!${JSON.stringify(enabled)}) return metrics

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
      const topPx = m.rect.y < 22 ? 2 : -18
      tag.textContent = m.id + ' · ' + m.label + ' (' + m.rect.w + '×' + m.rect.h + (warn ? ' · ' + m.overflow.join(', ') : '') + ')'
      tag.style.cssText =
        'position:absolute;left:-1px;top:' + topPx + 'px;padding:1px 6px;border-radius:3px;font-size:10px;font-weight:800;line-height:15px;' +
        'white-space:nowrap;color:#fff;background:' + color + ';box-shadow:0 1px 4px rgba(0,0,0,0.35);'
      box.appendChild(tag)
      root.appendChild(box)
    }

    const banner = document.createElement('div')
    banner.style.cssText =
      'position:fixed;top:0;right:0;max-width:48vw;padding:4px 10px;background:rgba(20,20,19,0.92);color:#faf9f6;' +
      'font-size:10.5px;font-weight:700;letter-spacing:0.03em;border-bottom-left-radius:5px;'
    const overflows = metrics.filter(m => m.overflow.length).length
    banner.textContent = 'QA · ' + ${JSON.stringify(sceneTitle)} + ' · ' + metrics.length + ' regions · ' + (overflows ? overflows + ' overflow' : '0 overflow')
    root.appendChild(banner)

    document.body.appendChild(root)
    return metrics
  })()`
}

async function clearAnnotations(cdp) {
  await cdp.eval(`document.getElementById('__alder_qa_overlay')?.remove()`)
}

async function dismissDialogs(cdp) {
  await cdp.eval(`(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
    document.querySelectorAll('dialog[open] button[aria-label*="Close" i], dialog[open] button[aria-label*="Cancel" i]').forEach(b => b.click())
    const open = document.querySelectorAll('dialog[open]')
    open.forEach(d => { try { d.close() } catch {} })
  })()`)
  await sleep(180)
}

async function clickByAria(cdp, pattern) {
  return cdp.eval(`(() => {
    const re = new RegExp(${JSON.stringify(pattern)}, 'i')
    const el = [...document.querySelectorAll('button, [role="tab"]')].find(b => re.test(b.getAttribute('aria-label') || ''))
    if (!el) return false
    el.click()
    return true
  })()`)
}

async function clickByText(cdp, selector, pattern) {
  return cdp.eval(`(() => {
    const re = new RegExp(${JSON.stringify(pattern)}, 'i')
    const el = [...document.querySelectorAll(${JSON.stringify(selector)})].find(b => re.test((b.textContent || '').trim()))
    if (!el) return false
    el.click()
    return true
  })()`)
}

async function selectByAria(cdp, aria, value) {
  const opened = await cdp.eval(`(() => {
    const triggers = [...document.querySelectorAll('button.v3-select-trigger')]
    const el = triggers.find(b => b.getAttribute('aria-label') === ${JSON.stringify(aria)})
    if (!el) return false
    el.click()
    return true
  })()`)
  if (!opened) return false
  await sleep(80)
  return cdp.eval(`(() => {
    const options = [...document.querySelectorAll('.v3-select-menu [role="option"]')]
    const el = options.find(o => o.getAttribute('data-value') === ${JSON.stringify(value)})
    if (!el) return false
    el.click()
    return true
  })()`)
}

async function clickMoreItem(cdp, pattern) {
  if (!(await clickByAria(cdp, '^More$'))) return false
  await sleep(80)
  return clickByText(cdp, '.v3-popover button', pattern)
}

async function capture(cdp, name, category, title, callouts, report) {
  if (ONLY_FILTER && !name.toLowerCase().includes(ONLY_FILTER) && !category.toLowerCase().includes(ONLY_FILTER)) {
    return
  }
  await sleep(220)
  const metrics = await cdp.eval(buildAnnotateScript(title, callouts, !NO_ANNOT))
  await sleep(110)
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
  const file = path.join(OUT_DIR, `${name}.png`)
  fs.writeFileSync(file, Buffer.from(shot.data, 'base64'))
  await clearAnnotations(cdp)
  report.shots.push({ file: `${name}.png`, category, title, metrics })
  const warns = metrics.filter(m => m.overflow.length).map(m => `${m.id}:${m.overflow.join('/')}`)
  console.log(`Captured ${name}.png [${category}] (${metrics.length} boxes${warns.length ? ', OVERFLOW: ' + warns.join(', ') : ''})`)
}

const DESKTOP_CALLOUTS = [
  { id: '1', label: 'Top Toolbar', selector: '.v3-toolbar-host' },
  { id: '2', label: 'Menu Bar Clock', selector: '.v3-menu-clock' },
  { id: '3', label: 'Left Rail', selector: '.v3-rail' },
  { id: '4', label: 'Airfield Canvas', selector: '.v3-field' },
  { id: '5', label: 'Flight Strips', selector: '.v3-strips' },
  { id: '6', label: 'Radar Scope', selector: '.v3-radar-pane' },
  { id: '7', label: 'Bottom Dock', selector: '.v3-dock-host' },
]

const FC_CALLOUTS = [
  ...DESKTOP_CALLOUTS,
  { id: '8', label: 'Controls', selector: '.v3-ws-left' },
  { id: '9', label: 'Telemetry', selector: '.v3-ws-right' },
]

const MODAL_CALLOUTS = [
  { id: 'M', label: 'Active Dialog / Popover', selector: 'dialog[open], .k-dialog, .v3-popover, [role="dialog"]' },
  { id: 'T', label: 'Top Toolbar', selector: '.v3-toolbar-host' },
]

function writeContactSheet(report) {
  const categories = ['All', ...new Set(report.shots.map(s => s.category))]
  const pills = categories
    .map((c, i) => `<button type="button" class="pill${i === 0 ? ' active' : ''}" data-cat="${c}">${c}</button>`)
    .join('')
  const totalOverflows = report.shots.reduce((n, s) => n + s.metrics.filter(m => m.overflow.length).length, 0)

  const cards = report.shots
    .map(s => {
      const items = s.metrics
        .map(m => {
          const badge = m.overflow.length ? `<span class="warn">${m.overflow.join(', ')}</span>` : '<span class="ok">OK</span>'
          return `<li><b>${m.id}</b> ${m.label} <code>${m.rect.w}×${m.rect.h}</code> ${badge}</li>`
        })
        .join('')
      return `<section class="card" data-cat="${s.category}"><h2><span>${s.title}</span><em>${s.category}</em></h2><a href="${s.file}"><img src="${s.file}" alt="${s.title}" /></a><ul>${items}</ul></section>`
    })
    .join('\n')

  const html = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<title>Fly from ALDER — Full State &amp; Settings QA Gallery</title>
<style>
  body { font-family: -apple-system, BlinkMacSystemFont, Arial, sans-serif; margin: 0; padding: 24px; background: #f4f3ef; color: #141413; }
  h1 { margin: 0 0 6px; font-size: 20px; }
  p.meta { margin: 0 0 12px; font-size: 12px; color: #5c5b57; }
  .filters { display: flex; flex-wrap: wrap; gap: 6px; margin-bottom: 18px; }
  .pill { border: 1px solid #d6d4cc; background: #faf9f6; color: #141413; padding: 5px 10px; border-radius: 4px; font-size: 11px; font-weight: 700; cursor: pointer; }
  .pill.active { background: #141413; color: #faf9f6; border-color: #141413; }
  .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(460px, 1fr)); gap: 16px; }
  .card { background: #faf9f6; border: 1px solid #d6d4cc; border-radius: 6px; overflow: hidden; }
  .card h2 { margin: 0; padding: 8px 12px; font-size: 12.5px; background: #eceae4; border-bottom: 1px solid #d6d4cc; display: flex; justify-content: space-between; gap: 8px; }
  .card h2 em { font-style: normal; font-size: 10px; text-transform: uppercase; letter-spacing: 0.05em; color: #5c5b57; }
  .card img { width: 100%; display: block; border-bottom: 1px solid #d6d4cc; }
  .card ul { margin: 0; padding: 10px 14px; list-style: none; display: grid; grid-template-columns: 1fr 1fr; gap: 4px 12px; font-size: 11px; }
  code { color: #5c5b57; }
  .ok { color: #16794b; font-weight: 700; }
  .warn { color: #dc2626; font-weight: 700; }
</style>
</head>
<body>
  <h1>Fly from ALDER — Full State &amp; Settings QA Gallery</h1>
  <p class="meta">Generated ${report.generatedAt} · URL: ${report.url} · ${report.shots.length} captures · ${totalOverflows} overflow warnings</p>
  <div class="filters">${pills}</div>
  <div class="grid">${cards}</div>
  <script>
    const pills = [...document.querySelectorAll('.pill')]
    const cards = [...document.querySelectorAll('.card')]
    pills.forEach(p => p.addEventListener('click', () => {
      const cat = p.dataset.cat
      pills.forEach(x => x.classList.toggle('active', x === p))
      cards.forEach(c => { c.style.display = (cat === 'All' || c.dataset.cat === cat) ? '' : 'none' })
    }))
  </script>
</body>
</html>`
  fs.writeFileSync(path.join(OUT_DIR, 'index.html'), html)
}

async function main() {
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
  const report = { generatedAt: new Date().toISOString(), url, annotations: !NO_ANNOT, shots: [] }

  try {
    await waitForHttp(`http://127.0.0.1:${CDP_PORT}/json/version`)
    const tabRes = await fetch(`http://127.0.0.1:${CDP_PORT}/json/new?${encodeURIComponent(url)}`, { method: 'PUT' })
    const tab = await tabRes.json()
    cdp = new CdpClient(tab.webSocketDebuggerUrl)

    await cdp.send('Page.enable')
    await cdp.send('Runtime.enable')
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 1440, height: 900, deviceScaleFactor: 1, mobile: false })
    await sleep(WAIT_MS)

    // ── Start Menu ──
    await capture(cdp, '01-start-menu', 'Launch', 'Start Menu (Cold Launch)', [
      { id: '1', label: 'Launch Shell', selector: '.ws-launch' },
      { id: '2', label: 'Start Action', selector: '.ws-launch button.primary, .ws-launch button[type="submit"], button.start-btn' },
    ], report)

    await clickByText(cdp, 'button', '^(start|launch|play|new shift|begin)')
    await sleep(1800)
    await capture(cdp, '02-workstation-cold-start', 'Launch', 'Workstation (Cold Start)', DESKTOP_CALLOUTS, report)

    // ── Desk Scopes ──
    for (const [slug, value] of [['twr', 'TWR'], ['gnd', 'GND'], ['all', 'BOTH']]) {
      await selectByAria(cdp, 'Role', value)
      await capture(cdp, `03-desk-${slug}`, 'Desk Scope', `Desk Scope · ${slug.toUpperCase()}`, DESKTOP_CALLOUTS, report)
    }

    // ── Display Views ──
    for (const [slug, label] of [['radar', '^Radar$'], ['wx', '^Wx$'], ['field', '^Field$']]) {
      await clickByText(cdp, '[aria-label="Display view"] button', label)
      await capture(cdp, `04-view-${slug}`, 'Display View', `Display View · ${slug.toUpperCase()}`, DESKTOP_CALLOUTS, report)
    }

    // ── Left Rail Overlays (toggle on, capture, toggle off) ──
    const railOverlays = [
      ['06-rail-weather-card', 'Toggle weather card', 'Left Rail · Weather Card ON'],
      ['07-rail-taxiway-labels', 'Toggle taxiway labels', 'Left Rail · Taxiway Labels Toggled'],
      ['08-rail-landside-traffic', 'Toggle landside traffic', 'Left Rail · Landside Traffic Toggled'],
    ]
    for (const [name, aria, title] of railOverlays) {
      if (await clickByAria(cdp, aria)) {
        await capture(cdp, name, 'Overlays', title, DESKTOP_CALLOUTS, report)
        await clickByAria(cdp, aria)
      }
    }

    // ── Dialogs, Settings & Popovers ──
    const dialogs = [
      ['09-dialog-legend', () => clickByAria(cdp, '^Map legend$'), 'Dialog · Map Legend'],
      ['10-dialog-runways', () => clickMoreItem(cdp, '^Runway status'), 'Dialog · Runways Inspector'],
      ['11-dialog-weather', () => clickByAria(cdp, '^Weather and runways$'), 'Dialog · Weather & Runways'],
      ['12-dialog-find', () => clickMoreItem(cdp, '^Find flight'), 'Dialog · Find Palette (Ctrl+K)'],
      ['13-dialog-settings', () => clickMoreItem(cdp, '^Settings$'), 'Dialog · Settings & Runway Controls'],
      ['14-popover-session-menu', () => clickByAria(cdp, '^More$'), 'Popover · More Menu'],
      ['15-dialog-shift-summary', () => cdp.eval(`(() => { const el = document.querySelector('.v3-brand'); if (!el) return false; el.click(); return true })()`), 'Dialog · Shift Summary'],
    ]
    for (const [name, openFn, title] of dialogs) {
      if (await openFn()) {
        await sleep(200)
        await capture(cdp, name, 'Dialogs & Settings', title, MODAL_CALLOUTS, report)
        await dismissDialogs(cdp)
      }
    }

    // ── Bring live traffic in for Flight Control tabs ──
    await selectByAria(cdp, 'Simulation speed', '10')
    await sleep(3400)
    await selectByAria(cdp, 'Simulation speed', '1')
    await cdp.eval(`document.querySelector('.v3-strip-trigger')?.click()`)
    await sleep(400)

    const fcTabs = [
      ['17-fc-approach-path', 'Approach Path', 'Flight Control · Approach Path (3.0°)'],
      ['18-fc-telemetry-vectors', 'Telemetry', 'Flight Control · Telemetry'],
      ['19-fc-command-terminal', 'Command Terminal', 'Flight Control · Command Terminal'],
    ]
    for (const [name, tabText, title] of fcTabs) {
      await clickByText(cdp, '.v3-ws-tab', tabText)
      await capture(cdp, name, 'Flight Control', title, FC_CALLOUTS, report)
    }

    if (await clickByText(cdp, '.v3-deck-head-btn', '^Details$')) {
      await sleep(200)
      await capture(cdp, '20-fc-details-modal', 'Flight Control', 'Flight Control · Details Modal', MODAL_CALLOUTS, report)
      await dismissDialogs(cdp)
    }
    if (await clickByText(cdp, '.v3-deck-head-btn', '^Composer$')) {
      await sleep(200)
      await capture(cdp, '21-fc-composer-modal', 'Flight Control', 'Flight Control · Composer Modal', MODAL_CALLOUTS, report)
      await dismissDialogs(cdp)
    }

    // ── Timetable & Inline Gantt ──
    await clickByText(cdp, '.v3-dock-tab', 'Timetable')
    await capture(cdp, '22-timetable-gantt-on', 'Timetable', 'Timetable · Inline Gantt ON (UTC)', DESKTOP_CALLOUTS, report)
    await clickByText(cdp, '.v3-dock button', 'Timeline')
    await clickByText(cdp, '.v3-dock button', 'UTC')
    await capture(cdp, '23-timetable-gantt-off', 'Timetable', 'Timetable · Gantt OFF (UTC+1)', DESKTOP_CALLOUTS, report)

    // ── Radio Dock Tab & Filter States ──
    await clickByText(cdp, '.v3-dock-tab', 'Radio')
    for (const [slug, value] of [['all', 'ALL'], ['ramp', 'RAMP'], ['twr', 'TWR']]) {
      await selectByAria(cdp, 'Radio filter', value)
      await capture(cdp, `24-radio-${slug}`, 'Radio', `Radio Dock Filter · ${slug.toUpperCase()}`, DESKTOP_CALLOUTS, report)
    }
    await clickByText(cdp, '.v3-dock-tab', 'Flight Control')

    // ── Paused State (Menu Bar Clock amber) ──
    await clickByAria(cdp, '^Pause$')
    await capture(cdp, '25-state-paused', 'States', 'Paused State (Amber Menu Bar Clock)', DESKTOP_CALLOUTS, report)
    await clickByAria(cdp, '^Resume$')

    // ── Mobile Portrait (390×844) All Tabs ──
    await cdp.send('Emulation.setDeviceMetricsOverride', { width: 390, height: 844, deviceScaleFactor: 2, mobile: true })
    await sleep(400)
    const mobCallouts = [
      { id: '1', label: 'Top Toolbar', selector: '.v3-toolbar-host' },
      { id: '2', label: 'Compact Speed Picker', selector: 'button.v3-select-trigger[aria-label="Simulation speed"]' },
      { id: '3', label: 'Menu Bar Clock', selector: '.v3-menu-clock' },
      { id: '4', label: 'Mobile Tab Bar', selector: '.v3-mobile-tabs, nav[aria-label*="workspace" i]' },
    ]
    for (const [idx, tab] of ['field', 'strips', 'times', 'radar'].entries()) {
      await clickByText(cdp, '.v3-mobile-tabs button, nav[aria-label*="workspace" i] button', `^${tab}$`)
      await capture(cdp, `26-mobile-${idx + 1}-${tab}`, 'Mobile', `Mobile 390×844 · ${tab.toUpperCase()} Tab`, mobCallouts, report)
    }

    fs.writeFileSync(path.join(OUT_DIR, 'report.json'), JSON.stringify(report, null, 2))
    writeContactSheet(report)
    console.log(`\nSaved ${report.shots.length} screenshots + report.json + index.html to:\n  ${OUT_DIR}`)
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
