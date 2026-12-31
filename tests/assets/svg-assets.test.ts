import fs from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { SVG_ASSETS, SVG_ASSET_MAP, isShowcaseOnlyKey, listMissingManifestAssets, listSvgKeys } from '../../src/view/assets/registry'
import { createPreStagedTestSimulation as createSimulation } from '../../src/model'
import { getAirport } from '../../src/model/airports'
import { graphIndex } from '../../src/model/surface/rails'
import type { SurfaceGraph } from '../../src/model/types'

const SVG_ROOT = path.resolve('src/view/assets/svgs')

function walkSvgs(dir: string): string[] {
  const out: string[] = []
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name)
    if (entry.isDirectory()) out.push(...walkSvgs(full))
    else if (entry.name.endsWith('.svg')) out.push(full)
  }
  return out.sort()
}

describe('SVG gameplay asset library', () => {
  it('contains an extensive collection matching manifest 1:1 with zero orphans or missing entries', () => {
    const diskKeys = walkSvgs(SVG_ROOT).map((f) => path.relative(SVG_ROOT, f).replace(/\\/g, '/').replace(/\.svg$/, '')).sort()
    const manifestKeys = SVG_ASSETS.map((a) => a.key).sort()
    const runtimeManifestKeys = manifestKeys.filter((k) => !isShowcaseOnlyKey(k))
    const registryKeys = listSvgKeys()

    expect(diskKeys.length).toBeGreaterThanOrEqual(300)
    expect(diskKeys.length).toBeLessThanOrEqual(700)
    expect(diskKeys).toEqual(manifestKeys)
    expect(registryKeys).toEqual(runtimeManifestKeys)
    expect(listMissingManifestAssets()).toEqual([])
  })

  it('keeps every SVG safe, offline-ready, well-formed, and dimensioned cleanly', () => {
    for (const spec of SVG_ASSETS) {
      const full = path.join(SVG_ROOT, spec.key + '.svg')
      const xml = fs.readFileSync(full, 'utf8')
      expect(xml, spec.key).toMatch(/^<svg\b[^>]*xmlns="http:\/\/www\.w3\.org\/2000\/svg"/)
      expect(xml, spec.key).toMatch(/viewBox="0 0 \d+(\.\d+)? \d+(\.\d+)?"/)
      expect(xml, spec.key).toMatch(/<\/svg>\s*$/)
      expect(xml, spec.key).not.toMatch(/<script\b/i)
      expect(xml, spec.key).not.toMatch(/\son[a-z]+\s*=/i)
      expect(xml.replaceAll('http://www.w3.org/2000/svg', ''), spec.key).not.toMatch(/https?:\/\//i)
      expect(spec.widthM, spec.key).toBeGreaterThan(0)
      expect(spec.lengthM, spec.key).toBeGreaterThan(0)
    }
  })

  it('references only registered SVG keys from stands.ts and covers all 11 active categories', () => {
    const standsSrc = fs.readFileSync(path.resolve('src/view/canvas/stands.ts'), 'utf8')
    const refs = [...standsSrc.matchAll(/'([a-z-]+\/[a-z0-9-]+)'/g)].map((m) => m[1])
    expect(refs.length).toBeGreaterThanOrEqual(40)
    for (const key of refs) {
      expect(SVG_ASSET_MAP.has(key), `Missing SVG key referenced in stands.ts: ${key}`).toBe(true)
    }

    const categories = new Set(SVG_ASSETS.map((a) => a.category))
    expect([...categories].sort()).toEqual([
      'aircraft',
      'airlines',
      'buildings',
      'ground-equipment',
      'jetbridges',
      'landside',
      'lighting',
      'markers',
      'runways-taxiways',
      'stands',
      'vehicles',
    ])
  })

  it('preserves non-overlapping stand pitch geometry across all ADLER stands', () => {
    const sim = createSimulation({ airport: 'ADLER', seed: 'SVGSTANDS' })
    const idx = graphIndex(getAirport(sim.state.airport).data.graph as SurfaceGraph)
    expect(idx.stands.length).toBe(100)

    // Verify every non-MARS-conflicting same-pier neighbor pair stays cleanly separated (>= 47m pitch)
    for (const s of idx.stands) {
      const h = s.heading ?? 0
      const ch = Math.cos(h)
      const sh = Math.sin(h)
      for (const other of idx.stands) {
        if (other.id === s.id || s.marsConflictIds?.includes(other.id)) continue
        const dx = other.x - s.x
        const dyCanvas = -(other.y - s.y)
        const lx = dx * ch + dyCanvas * sh
        const ly = -dx * sh + dyCanvas * ch
        if (Math.abs(ly) > 25 || Math.cos((other.heading ?? 0) - h) < 0.7) continue
        expect(Math.abs(lx), `${s.id} vs ${other.id}`).toBeGreaterThanOrEqual(47)
      }
    }
  })
})
