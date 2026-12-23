#!/usr/bin/env node
/**
 * Deterministic generator for reusable offline SVG ground, waterbody, coastal,
 * and nature assets under `src/view/assets/svgs/landside/` + auto-syncs `manifest.ts`.
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const OUT_DIR = path.join(ROOT, 'src', 'view', 'assets', 'svgs', 'landside')
const MANIFEST_PATH = path.join(ROOT, 'src', 'view', 'assets', 'manifest.ts')

function hash01(seed) {
  let x = (seed * 374761393 + 668265263) | 0
  x = ((x ^ (x >> 13)) * 1274126177) | 0
  return ((x ^ (x >> 16)) >>> 0) / 4294967296
}

function treeSvg(w, h, dark, mid, hi, seed) {
  const cx = w / 2, cy = h / 2, r = Math.min(w, h) * 0.34
  let lobes = ''
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + hash01(seed + i * 7) * 0.5
    const ox = Math.cos(a) * r * 0.36
    const oy = Math.sin(a) * r * 0.36
    const lr = r * (0.56 + hash01(seed + i * 13) * 0.16)
    lobes += `<circle cx="${(cx + ox).toFixed(1)}" cy="${(cy + oy).toFixed(1)}" r="${lr.toFixed(1)}" fill="${dark}"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><circle cx="${(cx + 3).toFixed(1)}" cy="${(cy + 3.5).toFixed(1)}" r="${(r * 0.96).toFixed(1)}" fill="#0f172a" opacity="0.28"/>${lobes}<circle cx="${(cx - 1).toFixed(1)}" cy="${(cy - 1).toFixed(1)}" r="${(r * 0.72).toFixed(1)}" fill="${mid}"/><circle cx="${(cx - r * 0.28).toFixed(1)}" cy="${(cy - r * 0.28).toFixed(1)}" r="${(r * 0.38).toFixed(1)}" fill="${hi}"/></svg>\n`
}

function pondSvg(w, h, rx, ry, seed, reeds = true) {
  const cx = w / 2, cy = h / 2
  const blob = (sx, sy) => {
    const pts = []
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2
      const wob = 0.88 + hash01(seed + i * 19) * 0.22
      pts.push(`${(cx + Math.cos(a) * rx * sx * wob).toFixed(1)},${(cy + Math.sin(a) * ry * sy * wob).toFixed(1)}`)
    }
    return `M${pts.join('L')}Z`
  }
  let clump = ''
  if (reeds) {
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2
      if (hash01(seed + 40 + i) < 0.3) continue
      clump += `<circle cx="${(cx + Math.cos(a) * rx * 1.02).toFixed(1)}" cy="${(cy + Math.sin(a) * ry * 1.02).toFixed(1)}" r="${(Math.min(rx, ry) * 0.16).toFixed(1)}" fill="#4d6f3b"/>`
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path d="${blob(1.14, 1.16)}" fill="#6e7652"/><path d="${blob(1, 1)}" fill="#3e99aa"/><path d="${blob(0.68, 0.65)}" fill="#1d5b78"/><path d="M${(cx - rx * 0.35).toFixed(1)},${(cy - ry * 0.15).toFixed(1)} H${(cx + rx * 0.25).toFixed(1)}" stroke="#d9f4fb" stroke-width="1.6" stroke-linecap="round" opacity="0.45"/>${clump}</svg>\n`
}

function rockSvg(w, h, count, seed) {
  let body = ''
  for (let i = 0; i < count; i++) {
    const x = 10 + hash01(seed + i * 11) * (w - 20)
    const y = 10 + hash01(seed + i * 17) * (h - 20)
    const r = 4.5 + hash01(seed + i * 23) * 6.5
    body += `<circle cx="${(x + 1.5).toFixed(1)}" cy="${(y + 1.5).toFixed(1)}" r="${r.toFixed(1)}" fill="#3b444b"/>`
    body += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(r * 0.88).toFixed(1)}" fill="#7f8a92" stroke="#475058" stroke-width="0.8"/>`
    body += `<circle cx="${(x - r * 0.26).toFixed(1)}" cy="${(y - r * 0.26).toFixed(1)}" r="${(r * 0.35).toFixed(1)}" fill="#b3bcc4" opacity="0.65"/>`
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}">${body}</svg>\n`
}

function shipSvg(w, h, hull, deck, cabin) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w}" height="${h}"><path d="M16,${h / 2 - 4} L2,${h * 0.14} M16,${h / 2 + 4} L2,${h * 0.86}" stroke="#dff4fc" stroke-width="2" stroke-linecap="round" opacity="0.55"/><path d="M${w - 4},${h / 2} Q${w - 16},${h / 2 - 9} 20,${h / 2 - 8} L16,${h / 2 + 8} Q${w - 16},${h / 2 + 9} ${w - 4},${h / 2} Z" fill="${hull}" stroke="#1e293b" stroke-width="1"/><rect x="30" y="${h / 2 - 5}" width="${w - 48}" height="10" rx="1.5" fill="${deck}"/><rect x="20" y="${h / 2 - 6}" width="8" height="12" rx="1" fill="${cabin}"/></svg>\n`
}

const ASSETS = [
  // Trees & Groves
  ['nature-tree-coastal-pine', 48, 48, 12, 12, 'Coastal Pine Canopy', () => treeSvg(48, 48, '#234224', '#386335', '#5a8a4b', 11)],
  ['nature-tree-oak-canopy', 52, 52, 14, 14, 'Mature Oak Canopy', () => treeSvg(52, 52, '#2d4d25', '#477237', '#6f9d51', 22)],
  ['nature-tree-alder', 44, 44, 10, 10, 'Estuary Alder Tree', () => treeSvg(44, 44, '#2a4a2b', '#417042', '#64985a', 33)],
  ['nature-tree-willow', 50, 50, 13, 13, 'Waterside Willow', () => treeSvg(50, 50, '#3a572c', '#577c3d', '#82a95b', 44)],
  ['nature-tree-birch-gold', 44, 44, 10, 10, 'Silver Birch Autumn Canopy', () => treeSvg(44, 44, '#6d5824', '#9e7d31', '#c7a44a', 55)],
  ['nature-tree-cypress', 36, 36, 7, 7, 'Windbreak Cypress', () => treeSvg(36, 36, '#1f3923', '#315734', '#4e7c4d', 66)],
  ['nature-tree-scrub', 40, 40, 8, 8, 'Coastal Dune Scrub Bush', () => treeSvg(40, 40, '#445331', '#617444', '#869a60', 77)],
  ['nature-grove-3', 96, 64, 24, 16, 'Three-Tree Shelterbelt Cluster', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 96 64" width="96" height="64"><circle cx="28" cy="36" r="17" fill="#0f172a" opacity="0.24"/><circle cx="52" cy="28" r="20" fill="#0f172a" opacity="0.24"/><circle cx="72" cy="40" r="15" fill="#0f172a" opacity="0.24"/><circle cx="26" cy="33" r="16" fill="#2c4b26"/><circle cx="24" cy="31" r="11" fill="#467037"/><circle cx="21" cy="28" r="6" fill="#6f9c51"/><circle cx="50" cy="25" r="19" fill="#264523"/><circle cx="48" cy="23" r="14" fill="#3e6934"/><circle cx="44" cy="19" r="7" fill="#64924c"/><circle cx="70" cy="37" r="14" fill="#2f5228"/><circle cx="68" cy="35" r="10" fill="#4d783d"/><circle cx="65" cy="32" r="5" fill="#77a356"/></svg>\n`],
  ['nature-shelterbelt-row', 140, 44, 35, 11, 'Runway Windbreak Shelterbelt Row', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 44" width="140" height="44"><rect x="4" y="10" width="132" height="26" rx="13" fill="#0f172a" opacity="0.24"/><circle cx="20" cy="22" r="14" fill="#274623"/><circle cx="44" cy="20" r="15" fill="#2e5028"/><circle cx="70" cy="22" r="16" fill="#254221"/><circle cx="96" cy="20" r="15" fill="#2c4d26"/><circle cx="120" cy="22" r="14" fill="#294825"/><circle cx="20" cy="20" r="10" fill="#477237"/><circle cx="44" cy="18" r="11" fill="#4d7a3c"/><circle cx="70" cy="20" r="12" fill="#416b33"/><circle cx="96" cy="18" r="11" fill="#4a753a"/><circle cx="120" cy="20" r="10" fill="#446f35"/></svg>\n`],
  // Waterbodies & Coastal
  ['nature-pond-wetland', 120, 84, 60, 42, 'Stormwater Wetland Pond', () => pondSvg(120, 84, 46, 30, 101, true)],
  ['nature-pond-retention', 100, 68, 40, 27, 'Airfield Retention Basin', () => pondSvg(100, 68, 38, 24, 202, false)],
  ['nature-pond-marsh', 96, 72, 32, 24, 'Tidal Saltmarsh Pool', () => pondSvg(96, 72, 34, 22, 303, true)],
  ['nature-sandbar-islet', 140, 80, 120, 68, 'Offshore Wooded Sandbar Islet', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 140 80" width="140" height="80"><ellipse cx="70" cy="40" rx="66" ry="36" fill="#3f99aa" opacity="0.55"/><ellipse cx="70" cy="40" rx="56" ry="29" fill="none" stroke="#e4f8fc" stroke-width="2" stroke-dasharray="10 6" opacity="0.7"/><ellipse cx="70" cy="40" rx="50" ry="24" fill="#cbbd98"/><ellipse cx="70" cy="40" rx="38" ry="17" fill="#527841"/><circle cx="52" cy="36" r="9" fill="#2d4f27"/><circle cx="72" cy="41" r="11" fill="#365e2d"/><circle cx="88" cy="36" r="8" fill="#447037"/></svg>\n`],
  ['nature-shoal-reef', 120, 56, 80, 38, 'Estuary Shallow Shoal Reef', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 56" width="120" height="56"><ellipse cx="60" cy="28" rx="56" ry="24" fill="#2f859c" opacity="0.45"/><ellipse cx="60" cy="28" rx="38" ry="15" fill="#59b4c2" opacity="0.5"/><ellipse cx="56" cy="26" rx="18" ry="7" fill="#b9aa85" opacity="0.65"/></svg>\n`],
  ['nature-surf-foam', 120, 24, 36, 7, 'Coastal Breaking Surf Line', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24" width="120" height="24"><path d="M2,14 Q20,4 38,14 T74,14 T118,12" fill="none" stroke="#e5f8fc" stroke-width="4" stroke-linecap="round" opacity="0.75"/><path d="M10,19 Q34,11 58,19 T106,18" fill="none" stroke="#b5e7f2" stroke-width="2" stroke-linecap="round" opacity="0.5"/></svg>\n`],
  ['nature-wave-crest', 80, 20, 28, 7, 'Estuary Wave Crest Glint', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 20" width="80" height="20"><path d="M4,12 Q24,4 40,11 T76,10" fill="none" stroke="#c8edf7" stroke-width="2.2" stroke-linecap="round" opacity="0.65"/></svg>\n`],
  ['nature-reed-bed', 64, 32, 16, 8, 'Marsh Reed Bank', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 32" width="64" height="32"><ellipse cx="32" cy="18" rx="28" ry="10" fill="#466838" opacity="0.8"/><circle cx="16" cy="14" r="5" fill="#638748"/><circle cx="28" cy="12" r="6" fill="#52783c"/><circle cx="42" cy="15" r="5.5" fill="#6f944e"/><circle cx="52" cy="18" r="4" fill="#5c8243"/></svg>\n`],
  ['nature-channel-buoy-red', 32, 32, 4, 4, 'Port Channel Buoy (Red)', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><circle cx="16" cy="16" r="13" fill="none" stroke="#d8f4fa" stroke-width="1.4" opacity="0.6"/><circle cx="16" cy="16" r="7" fill="#dc2626" stroke="#1e293b" stroke-width="1.2"/><circle cx="16" cy="16" r="2.2" fill="#fee2e2"/></svg>\n`],
  ['nature-channel-buoy-green', 32, 32, 4, 4, 'Starboard Channel Buoy (Green)', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32"><circle cx="16" cy="16" r="13" fill="none" stroke="#d8f4fa" stroke-width="1.4" opacity="0.6"/><circle cx="16" cy="16" r="7" fill="#16a34a" stroke="#1e293b" stroke-width="1.2"/><circle cx="16" cy="16" r="2.2" fill="#dcfce7"/></svg>\n`],
  ['nature-cargo-vessel', 96, 36, 96, 36, 'Estuary Feeder Cargo Ship', () => shipSvg(96, 36, '#334155', '#b35542', '#f8fafc')],
  ['nature-estuary-ferry', 80, 32, 60, 24, 'Coastal Passenger Ferry', () => shipSvg(80, 32, '#1e3a5f', '#e2e8f0', '#0284c7')],
  ['nature-harbor-tug', 56, 26, 28, 13, 'Harbor Assist Tugboat', () => shipSvg(56, 26, '#7f1d1d', '#334155', '#facc15')],
  // Rocks, Seawall & Coastal Armor
  ['nature-riprap-cluster', 72, 48, 22, 15, 'Riprap Armor-Stone Cluster', () => rockSvg(72, 48, 12, 404)],
  ['nature-granite-boulders', 56, 40, 14, 10, 'Coastal Granite Boulders', () => rockSvg(56, 40, 6, 505)],
  ['nature-tetrapod-row', 100, 28, 28, 8, 'Breakwater Tetrapod Row', () => rockSvg(100, 28, 10, 606)],
  ['nature-seawall-segment', 120, 24, 40, 8, 'Concrete Seawall Deck Segment', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24" width="120" height="24"><rect x="0" y="0" width="120" height="24" fill="#7c848a"/><rect x="0" y="18" width="120" height="6" fill="#4f575d"/><path d="M30,0V24M60,0V24M90,0V24" stroke="#5b6369" stroke-width="1"/></svg>\n`],
  ['nature-breakwater-head', 64, 64, 24, 24, 'Breakwater Beacon Head', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><circle cx="32" cy="32" r="28" fill="#525a60"/><circle cx="32" cy="32" r="20" fill="#7e878e" stroke="#363d42" stroke-width="1.4"/><circle cx="32" cy="32" r="7" fill="#f8fafc" stroke="#1e293b" stroke-width="1"/><circle cx="32" cy="32" r="3" fill="#22c55e"/></svg>\n`],
  // Ground & Turf Detail
  ['nature-turf-clover', 80, 80, 32, 32, 'Organic Clover Turf Patch', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 80 80" width="80" height="80"><ellipse cx="40" cy="40" rx="34" ry="26" fill="#5f8944" opacity="0.55"/><ellipse cx="32" cy="36" rx="18" ry="14" fill="#466b32" opacity="0.45"/><ellipse cx="52" cy="46" rx="16" ry="12" fill="#82a357" opacity="0.4"/></svg>\n`],
  ['nature-meadow-wildflower', 64, 64, 18, 18, 'Coastal Meadow Wildflowers', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" width="64" height="64"><ellipse cx="32" cy="32" rx="28" ry="24" fill="#5c8244" opacity="0.45"/><circle cx="20" cy="24" r="2" fill="#fef08a"/><circle cx="34" cy="18" r="1.8" fill="#f8fafc"/><circle cx="44" cy="32" r="2.2" fill="#fde047"/><circle cx="24" cy="44" r="1.8" fill="#f8fafc"/><circle cx="38" cy="46" r="2" fill="#e9d5ff"/></svg>\n`],
  ['nature-coastal-dune', 100, 44, 30, 13, 'Wind-Sculpted Coastal Sand Dune', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 44" width="100" height="44"><ellipse cx="50" cy="22" rx="46" ry="18" fill="#c7b892"/><ellipse cx="46" cy="20" rx="34" ry="11" fill="#dfd2af" opacity="0.8"/><path d="M18,28 Q42,16 74,24" fill="none" stroke="#85925d" stroke-width="2" stroke-linecap="round" opacity="0.7"/></svg>\n`],
  ['nature-drainage-swale', 120, 20, 48, 8, 'Grass Drainage Swale Ditch', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 20" width="120" height="20"><rect x="0" y="2" width="120" height="16" rx="8" fill="#3a5932"/><rect x="4" y="6" width="112" height="8" rx="4" fill="#2a4a4e"/><path d="M12,10 H108" stroke="#7eb8c4" stroke-width="1" stroke-dasharray="10 12" opacity="0.5"/></svg>\n`],
  ['nature-gravel-shoulder', 120, 24, 42, 8, 'Crushed Limestone Service Shoulder', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 24" width="120" height="24"><rect x="0" y="0" width="120" height="24" fill="#b4b7ad"/><circle cx="14" cy="8" r="1.4" fill="#8b8e84"/><circle cx="38" cy="15" r="1.6" fill="#d5d7ce"/><circle cx="64" cy="7" r="1.5" fill="#8b8e84"/><circle cx="88" cy="16" r="1.4" fill="#d5d7ce"/><circle cx="106" cy="9" r="1.5" fill="#8b8e84"/></svg>\n`],
  ['nature-grass-tufts', 48, 32, 8, 5, 'Tall Fescue Grass Tuft Cluster', () => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 32" width="48" height="32"><circle cx="12" cy="18" r="6" fill="#3d612e"/><circle cx="24" cy="14" r="7" fill="#517a3b"/><circle cx="36" cy="19" r="6" fill="#466e34"/><circle cx="23" cy="12" r="3" fill="#77a152"/></svg>\n`],
]

fs.mkdirSync(OUT_DIR, { recursive: true })
const manifestSrc = fs.readFileSync(MANIFEST_PATH, 'utf8')
const existingKeys = new Set([...manifestSrc.matchAll(/key:\s*'([^']+)'/g)].map(m => m[1]))
const addedLines = []
let count = 0

for (const [slug, w, h, widthM, lengthM, label, build] of ASSETS) {
  const key = `landside/${slug}`
  fs.writeFileSync(path.join(OUT_DIR, `${slug}.svg`), build())
  count++
  if (!existingKeys.has(key)) {
    addedLines.push(`  { key: '${key}', category: 'landside', widthM: ${widthM}, lengthM: ${lengthM}, label: '${label}' },`)
    existingKeys.add(key)
  }
}

if (addedLines.length > 0) {
  const marker = 'export const SVG_ASSETS'
  const idx = manifestSrc.indexOf(marker)
  const endIdx = manifestSrc.indexOf('] as const', idx)
  const insertAt = endIdx === -1 ? manifestSrc.lastIndexOf(']') : endIdx
  if (insertAt === -1) throw new Error('Could not find end of SVG_ASSETS in manifest.ts')
  fs.writeFileSync(MANIFEST_PATH, manifestSrc.slice(0, insertAt) + addedLines.join('\n') + '\n' + manifestSrc.slice(insertAt))
}

console.log(`Generated ${count} nature/water/ground SVG assets; added ${addedLines.length} manifest entries.`)
