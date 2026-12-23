#!/usr/bin/env node
/**
 * Deterministic generator for reusable offline 24x24 UI SVG icons under
 * `src/view/assets/svgs/hud-icons/` + auto-syncs `src/view/assets/manifest.ts`.
 */
import fs from 'node:fs'
import path from 'node:path'

const ROOT = path.resolve(import.meta.dirname, '..', '..')
const OUT_DIR = path.join(ROOT, 'src', 'view', 'assets', 'svgs', 'hud-icons')
const MANIFEST_PATH = path.join(ROOT, 'src', 'view', 'assets', 'manifest.ts')

const wrap = body =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">${body}</svg>\n`

const ICONS = [
  ['ui-desk-tower', 'Desk Tower Icon', '<path d="M9 21V11l-2-4h10l-2 4v10"/><path d="M5 7h14"/><path d="M12 3v4"/><path d="M7 21h10"/>'],
  ['ui-desk-ground', 'Desk Ground Icon', '<rect x="3" y="13" width="18" height="6" rx="2"/><path d="M7 13l2-5h6l2 5"/><circle cx="7" cy="19" r="1.5"/><circle cx="17" cy="19" r="1.5"/>'],
  ['ui-desk-all', 'Desk All Sectors Icon', '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'],
  ['ui-view-field', 'View Field Surface Icon', '<path d="M3 17L7 7h10l4 10z"/><path d="M12 7v10" stroke-dasharray="2 2"/>'],
  ['ui-view-radar', 'View Radar Scope Icon', '<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="5"/><path d="M12 12l5-5"/><circle cx="12" cy="12" r="1"/>'],
  ['ui-view-weather', 'View Weather Scope Icon', '<path d="M6 15a4 4 0 0 1 1-7.8A5 5 0 0 1 17 8a3.5 3.5 0 0 1 .5 7z"/><path d="M9 19l-1 2M13 19l-1 2M17 19l-1 2"/>'],
  ['ui-runway', 'Runway Strip Icon', '<rect x="9" y="2" width="6" height="20" rx="1"/><path d="M12 5v2M12 11v2M12 17v2"/>'],
  ['ui-taxiway', 'Taxiway Route Icon', '<path d="M4 19h10a4 4 0 0 0 0-8H8a4 4 0 0 1 0-8h12"/><path d="M17 1l3 2-3 2"/>'],
  ['ui-stand-gate', 'Stand Gate Icon', '<path d="M4 20V6h9v14"/><path d="M13 11h7"/><path d="M18 9l2 2-2 2"/>'],
  ['ui-helipad', 'Helipad H Icon', '<circle cx="12" cy="12" r="9"/><path d="M9 7v10M15 7v10M9 12h6"/>'],
  ['ui-follow-me', 'Follow-Me Escort Icon', '<rect x="4" y="10" width="16" height="8" rx="2"/><path d="M7 10l2-4h6l2 4"/><path d="M10 6V4h4v2"/><circle cx="8" cy="18" r="1.5"/><circle cx="16" cy="18" r="1.5"/>'],
  ['ui-tug-pushback', 'Pushback Tug Icon', '<rect x="3" y="12" width="10" height="6" rx="1"/><path d="M13 15h8"/><path d="M18 12l3 3-3 3"/><circle cx="6" cy="18" r="1.2"/><circle cx="10" cy="18" r="1.2"/>'],
  ['ui-cleared-land', 'Cleared To Land Icon', '<path d="M3 19h18"/><path d="M4 9l10 5 5-1.5"/><path d="M10 12l2-5 2 1-1 5"/>'],
  ['ui-go-around', 'Go Around Icon', '<path d="M4 17l6-10 4 6 5-7"/><path d="M15 6h4v4"/>'],
  ['ui-takeoff', 'Cleared Takeoff Icon', '<path d="M3 20h18"/><path d="M4 15l14-6 2 2-14 6z"/><path d="M10 12l-1-5 2-1 3 4"/>'],
  ['ui-hold-short', 'Hold Short Bar Icon', '<path d="M3 10h18M3 14h18" stroke-dasharray="3 2"/><path d="M12 4v4M12 16v4"/>'],
  ['ui-altimeter', 'Altimeter QNH Icon', '<circle cx="12" cy="12" r="9"/><path d="M12 12l4-4"/><path d="M12 6v1M18 12h-1M6 12h1"/>'],
  ['ui-airspeed', 'Airspeed IAS Icon', '<path d="M4 16a8 8 0 1 1 16 0"/><path d="M12 14l4-5"/><circle cx="12" cy="14" r="1"/>'],
  ['ui-heading', 'Heading Compass Icon', '<circle cx="12" cy="12" r="9"/><polygon points="12,5 15,13 12,11 9,13"/>'],
  ['ui-wind', 'Wind Vector Icon', '<path d="M3 8h11a2.5 2.5 0 1 0-2.5-2.5"/><path d="M3 12h15a2.5 2.5 0 1 1-2.5 2.5"/><path d="M3 16h8"/>'],
  ['ui-fuel', 'Fuel Endurance Icon', '<path d="M5 20V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v15"/><path d="M4 20h12"/><path d="M15 9h2a2 2 0 0 1 2 2v5a1.5 1.5 0 0 0 3 0V8l-3-3"/>'],
  ['ui-radio-tx', 'Radio Transmit Icon', '<path d="M5 12a7 7 0 0 1 14 0"/><path d="M8.5 12a3.5 3.5 0 0 1 7 0"/><circle cx="12" cy="12" r="1.2"/><path d="M12 13v7"/>'],
  ['ui-mic', 'Voice Mic Icon', '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0 0 14 0"/><path d="M12 18v3M9 21h6"/>'],
  ['ui-mute', 'Audio Mute Icon', '<path d="M11 5L6 9H3v6h3l5 4z"/><path d="M16 9l5 6M21 9l-5 6"/>'],
  ['ui-play', 'Sim Play Icon', '<polygon points="6,4 20,12 6,20"/>'],
  ['ui-pause', 'Sim Pause Icon', '<rect x="6" y="4" width="4" height="16" rx="1"/><rect x="14" y="4" width="4" height="16" rx="1"/>'],
  ['ui-rewind', 'Rewind 30s Icon', '<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><path d="M3 3v5h5"/>'],
  ['ui-search', 'Global Find Icon', '<circle cx="11" cy="11" r="7"/><path d="M20 20l-4-4"/>'],
  ['ui-settings', 'Settings Gear Icon', '<circle cx="12" cy="12" r="3"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M4.9 4.9l2.2 2.2M16.9 16.9l2.2 2.2M19.1 4.9l-2.2 2.2M7.1 16.9l-2.2 2.2"/>'],
  ['ui-locate', 'Locate Target Icon', '<circle cx="12" cy="12" r="6"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/><circle cx="12" cy="12" r="1.5"/>'],
  ['ui-timetable', 'Timetable Board Icon', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 9h18M9 4v16"/>'],
  ['ui-gantt', 'Gantt Timeline Icon', '<path d="M4 6h8M8 12h11M5 18h9"/><path d="M12 3v18" stroke-dasharray="2 2"/>'],
  ['ui-alert', 'Safety Alert Icon', '<path d="M12 3L2 20h20z"/><path d="M12 9v5M12 17v.5"/>'],
  ['ui-checklist', 'Pilot Guidebook Checklist Icon', '<rect x="4" y="3" width="16" height="18" rx="2"/><path d="M8 9l1.5 1.5L12 8M8 14h8M8 17h5"/>'],
  ['ui-composer', 'Command Composer Icon', '<rect x="3" y="5" width="18" height="14" rx="2"/><path d="M7 9l3 3-3 3M12 15h5"/>'],
  ['ui-dock-collapse', 'Collapse Dock Icon', '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M3 14h18"/><path d="M10 17l2 2 2-2"/>'],
]

fs.mkdirSync(OUT_DIR, { recursive: true })
const manifestSrc = fs.readFileSync(MANIFEST_PATH, 'utf8')
const existingKeys = new Set([...manifestSrc.matchAll(/key:\s*'([^']+)'/g)].map(m => m[1]))
const addedLines = []

for (const [slug, label, body] of ICONS) {
  const key = `hud-icons/${slug}`
  fs.writeFileSync(path.join(OUT_DIR, `${slug}.svg`), wrap(body))
  if (!existingKeys.has(key)) {
    addedLines.push(`  { key: '${key}', category: 'hud-icons', widthM: 2.4, lengthM: 2.4, label: '${label}' },`)
    existingKeys.add(key)
  }
}

if (addedLines.length > 0) {
  const idx = manifestSrc.indexOf('export const SVG_ASSETS')
  const insertAt = manifestSrc.indexOf('] as const', idx)
  if (insertAt === -1) throw new Error('Could not find end of SVG_ASSETS in manifest.ts')
  fs.writeFileSync(MANIFEST_PATH, manifestSrc.slice(0, insertAt) + addedLines.join('\n') + '\n' + manifestSrc.slice(insertAt))
}

console.log(`Generated ${ICONS.length} UI icon SVGs; added ${addedLines.length} manifest entries.`)
