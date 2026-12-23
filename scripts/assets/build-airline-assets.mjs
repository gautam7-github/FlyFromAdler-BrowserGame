#!/usr/bin/env node
/**
 * Deterministic generator for reusable offline SVG airline assets under
 * `src/view/assets/svgs/airlines/` + auto-syncs `src/view/assets/manifest.ts`.
 *
 * Generates (preserving any existing handcrafted `tail-*.svg` files):
 *   - `tail-<code>.svg`   (40x40 tailfin emblem)
 *   - `livery-<code>.svg` (96x32 side-profile fuselage livery card)
 *   - `top-<code>.svg`    (64x64 top-down twin-jet livery silhouette)
 *   - `badge-<code>.svg`  (48x24 compact FIDS / strip ICAO pill)
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const AIRLINES_DIR = path.join(ROOT, 'src', 'view', 'assets', 'svgs', 'airlines')
const MANIFEST_PATH = path.join(ROOT, 'src', 'view', 'assets', 'manifest.ts')

const EXTRA_CARRIERS = [
  { icao: 'RYR', name: 'Ryanair', fuselage: '#f8fafc', belly: '#073590', wing: '#cbd5e1', tail: '#073590', tailAccent: '#f1c933', engine: '#073590', engineLip: '#f1c933', wingtip: '#073590', cheatline: '#f1c933' },
  { icao: 'EZY', name: 'easyJet', fuselage: '#f8fafc', belly: '#ff6600', wing: '#cbd5e1', tail: '#ff6600', tailAccent: '#ffffff', engine: '#ff6600', engineLip: '#ffffff', wingtip: '#ff6600', aftWrap: '#ff6600' },
  { icao: 'WZZ', name: 'Wizz Air', fuselage: '#f8fafc', belly: '#c6007e', wing: '#cbd5e1', tail: '#06038d', tailAccent: '#c6007e', engine: '#c6007e', engineLip: '#f8fafc', wingtip: '#c6007e', cheatline: '#c6007e' },
  { icao: 'BEL', name: 'Brussels Airlines', fuselage: '#f8fafc', belly: '#0b2265', wing: '#cbd5e1', tail: '#0b2265', tailAccent: '#dc2626', engine: '#0b2265', engineLip: '#f8fafc', wingtip: '#dc2626', cheatline: '#dc2626' },
  { icao: 'NOZ', name: 'Norwegian', fuselage: '#f8fafc', belly: '#d81939', wing: '#cbd5e1', tail: '#d81939', tailAccent: '#ffffff', engine: '#d81939', engineLip: '#cbd5e1', wingtip: '#d81939', cheatline: '#003a70' },
  { icao: 'NJE', name: 'NetJets Europe', fuselage: '#f8fafc', belly: '#1e293b', wing: '#cbd5e1', tail: '#1e293b', tailAccent: '#94a3b8', engine: '#334155', engineLip: '#cbd5e1', wingtip: '#1e293b', cheatline: '#64748b' },
  { icao: 'FDX', name: 'FedEx Express', fuselage: '#f8fafc', belly: '#4d148c', wing: '#cbd5e1', tail: '#4d148c', tailAccent: '#ff6600', engine: '#4d148c', engineLip: '#ff6600', wingtip: '#ff6600', cheatline: '#ff6600' },
  { icao: 'UPS', name: 'UPS Airlines', fuselage: '#f8fafc', belly: '#351c15', wing: '#cbd5e1', tail: '#351c15', tailAccent: '#ffb500', engine: '#351c15', engineLip: '#ffb500', wingtip: '#ffb500', cheatline: '#ffb500' },
  { icao: 'CLX', name: 'Cargolux', fuselage: '#f8fafc', belly: '#0033a0', wing: '#cbd5e1', tail: '#da291c', tailAccent: '#ffffff', engine: '#0033a0', engineLip: '#e2e8f0', wingtip: '#da291c', cheatline: '#da291c' },
  { icao: 'DHL', name: 'DHL Air', fuselage: '#ffcc00', belly: '#d40511', wing: '#d1d5db', tail: '#ffcc00', tailAccent: '#d40511', engine: '#ffcc00', engineLip: '#d40511', wingtip: '#d40511', cheatline: '#d40511' },
  { icao: 'EXS', name: 'Jet2', fuselage: '#d1d5db', belly: '#dc2626', wing: '#cbd5e1', tail: '#dc2626', tailAccent: '#f8fafc', engine: '#dc2626', engineLip: '#f8fafc', wingtip: '#dc2626', cheatline: '#dc2626' },
  { icao: 'VEX', name: 'Aer Lingus UK', fuselage: '#f8fafc', belly: '#006259', wing: '#d0dae3', tail: '#006259', tailAccent: '#e2e8f0', engine: '#006259', engineLip: '#e2e8f0', wingtip: '#006259', aftWrap: '#006259' },
]

function hexLum(hex) {
  const h = (hex || '#0f172a').replace('#', '')
  if (h.length !== 6) return 0
  const r = parseInt(h.slice(0, 2), 16) / 255
  const g = parseInt(h.slice(2, 4), 16) / 255
  const b = parseInt(h.slice(4, 6), 16) / 255
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

function esc(s) {
  return String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '')
}

async function main() {
  const { AIRLINE_LIVERIES } = await import('../../src/model/data/airlines.ts')
  const map = new Map()
  for (const [k, v] of Object.entries(AIRLINE_LIVERIES)) {
    map.set(k.toUpperCase(), v)
  }
  for (const extra of EXTRA_CARRIERS) {
    if (!map.has(extra.icao)) map.set(extra.icao, extra)
  }

  fs.mkdirSync(AIRLINES_DIR, { recursive: true })
  const newManifestLines = []
  const manifestSrc = fs.readFileSync(MANIFEST_PATH, 'utf8')
  const existingKeys = new Set([...manifestSrc.matchAll(/key:\s*'([^']+)'/g)].map(m => m[1]))

  const sorted = [...map.values()].sort((a, b) => a.icao.localeCompare(b.icao))
  let created = 0

  for (const c of sorted) {
    const code = c.icao.toLowerCase()
    const ink = hexLum(c.tail) > 0.58 ? '#0f172a' : '#ffffff'
    const safeName = esc(c.name)

    const tailKey = `airlines/tail-${code}`
    const tailFile = path.join(AIRLINES_DIR, `tail-${code}.svg`)
    if (!fs.existsSync(tailFile)) {
      const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 40 40" width="40" height="40"><rect x="2" y="2" width="36" height="36" rx="8" fill="${c.tail}" stroke="#0f172a" stroke-width="1.4"/><polygon points="8,34 26,6 34,6 24,34" fill="${c.tailAccent}" opacity="0.9"/><rect x="3" y="25" width="34" height="12" rx="3" fill="${c.tail}" opacity="0.72"/><text x="20" y="34" font-family="Arial,sans-serif" font-size="8.5" font-weight="800" fill="${ink}" text-anchor="middle">${c.icao}</text></svg>\n`
      fs.writeFileSync(tailFile, svg)
      created++
    }
    if (!existingKeys.has(tailKey)) {
      newManifestLines.push(`  { key: '${tailKey}', category: 'airlines', widthM: 4, lengthM: 4, label: 'Airline Tailfin (${safeName})' },`)
      existingKeys.add(tailKey)
    }

    const livKey = `airlines/livery-${code}`
    const livFile = path.join(AIRLINES_DIR, `livery-${code}.svg`)
    const aftFill = c.aftWrap || c.tail
    const cheat = c.cheatline || c.tailAccent
    const livSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 32" width="96" height="32"><rect x="1" y="1" width="94" height="30" rx="4" fill="#f4f3ef" stroke="#d6d4cc" stroke-width="1"/><path d="M12,21 L76,21 L88,18 C89,16 86,14 81,14 L26,14 L15,5 L10,5 L14,15 L10,16 Z" fill="${c.fuselage}" stroke="#141413" stroke-width="0.9"/><path d="M12,21 L76,21 L85,19 L85,17 L14,17 Z" fill="${c.belly}" opacity="0.92"/><polygon points="15,5 10,5 14,15 24,15" fill="${c.tail}"/><polygon points="16,6 12,6 15,14 20,14" fill="${c.tailAccent}" opacity="0.88"/><rect x="20" y="15.4" width="60" height="1.5" fill="${cheat}"/><path d="M17,14 L29,14 L24,21 L14,21 Z" fill="${aftFill}" opacity="0.28"/><rect x="44" y="19" width="11" height="4" rx="1.6" fill="${c.engine}" stroke="#141413" stroke-width="0.7"/><circle cx="55" cy="21" r="1.2" fill="${c.engineLip || c.tailAccent}"/><path d="M77,15 L82,15 L83.5,16.5 L77,16.5 Z" fill="#1e293b"/><text x="90" y="10" font-family="Arial,sans-serif" font-size="6.5" font-weight="800" fill="#141413" text-anchor="end">${c.icao}</text></svg>\n`
    fs.writeFileSync(livFile, livSvg)
    created++
    if (!existingKeys.has(livKey)) {
      newManifestLines.push(`  { key: '${livKey}', category: 'airlines', widthM: 9.6, lengthM: 3.2, label: 'Airline Side Livery (${safeName})' },`)
      existingKeys.add(livKey)
    }

    const topKey = `airlines/top-${code}`
    const topFile = path.join(AIRLINES_DIR, `top-${code}.svg`)
    const wt = c.wingtip || c.tail
    const topSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><path d="M32,8 L36,27 L58,39 L58,43 L35,35 L34,49 L43,55 L43,58 L32,54 L21,58 L21,55 L30,49 L29,35 L6,43 L6,39 L28,27 Z" fill="${c.wing}" stroke="#141413" stroke-width="1"/><path d="M55,37.5 L59,39.5 L59,43.5 L55,42 Z M9,37.5 L5,39.5 L5,43.5 L9,42 Z" fill="${wt}"/><rect x="20" y="25" width="4.5" height="9" rx="2" fill="${c.engine}" stroke="#141413" stroke-width="0.7"/><rect x="39.5" y="25" width="4.5" height="9" rx="2" fill="${c.engine}" stroke="#141413" stroke-width="0.7"/><path d="M32,6 C35.2,11 35.8,20 35.5,35 L34,53 C33.6,56 30.4,56 30,53 L28.5,35 C28.2,20 28.8,11 32,6 Z" fill="${c.fuselage}" stroke="#141413" stroke-width="1"/><path d="M32,37 L34.2,52 C33.8,55 30.2,55 29.8,52 Z" fill="${c.tail}" opacity="0.9"/><rect x="31" y="13" width="2" height="24" fill="${c.crownStripe || c.tail}" opacity="0.55"/><path d="M29.4,11.5 Q32,9.8 34.6,11.5 L34.2,13.2 Q32,12 29.8,13.2 Z" fill="#1e293b"/></svg>\n`
    fs.writeFileSync(topFile, topSvg)
    created++
    if (!existingKeys.has(topKey)) {
      newManifestLines.push(`  { key: '${topKey}', category: 'airlines', widthM: 6.4, lengthM: 6.4, label: 'Airline Top-Down Livery (${safeName})' },`)
      existingKeys.add(topKey)
    }

    const badgeKey = `airlines/badge-${code}`
    const badgeFile = path.join(AIRLINES_DIR, `badge-${code}.svg`)
    const badgeSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 24" width="48" height="24"><rect x="1" y="1" width="46" height="22" rx="4" fill="#faf9f6" stroke="#141413" stroke-width="1"/><rect x="2" y="2" width="11" height="20" rx="2.5" fill="${c.tail}"/><polygon points="3,20 10,4 12,4 7,20" fill="${c.tailAccent}" opacity="0.9"/><text x="30" y="15.5" font-family="Arial,sans-serif" font-size="9.5" font-weight="800" fill="#141413" text-anchor="middle">${c.icao}</text></svg>\n`
    fs.writeFileSync(badgeFile, badgeSvg)
    created++
    if (!existingKeys.has(badgeKey)) {
      newManifestLines.push(`  { key: '${badgeKey}', category: 'airlines', widthM: 4.8, lengthM: 2.4, label: 'Airline ICAO Badge (${safeName})' },`)
      existingKeys.add(badgeKey)
    }
  }

  if (newManifestLines.length > 0) {
    const marker = '  { key: \'landside/tree-oak-sm\''
    const idx = manifestSrc.indexOf(marker)
    if (idx === -1) throw new Error('Could not locate insertion point in manifest.ts')
    const updated = manifestSrc.slice(0, idx) + newManifestLines.join('\n') + '\n' + manifestSrc.slice(idx)
    fs.writeFileSync(MANIFEST_PATH, updated)
  }

  console.log(`Generated/updated ${created} airline SVG files across ${sorted.length} carriers; added ${newManifestLines.length} manifest entries.`)
}

main().catch(err => {
  console.error(err)
  process.exit(1)
})
