import { SVG_ASSETS, SVG_ASSET_MAP, type SvgAssetKey, type SvgAssetSpec } from './manifest'

/**
 * Eager offline-safe registry of runtime SVG gameplay assets under src/view/assets/svgs/.
 * Showcase-only catalog SVGs (aircraft/ac-*, airlines/badge-*, airlines/livery-*) stay in
 * `fleet-svgs` for features.html only; airlines/tail-* ships in `airline-tails` for both.
 */
const rawModules = import.meta.glob(
  [
    './svgs/**/*.svg',
    '!./svgs/aircraft/*.svg',
    '!./svgs/airlines/badge-*.svg',
    '!./svgs/airlines/livery-*.svg',
  ],
  {
    query: '?raw',
    import: 'default',
    eager: true,
  },
) as Record<string, string>

export function isShowcaseOnlyKey(key: string): boolean {
  return (
    key.startsWith('aircraft/') ||
    key.startsWith('airlines/badge-') ||
    key.startsWith('airlines/livery-')
  )
}

const BY_KEY = new Map<string, string>()

for (const [modulePath, raw] of Object.entries(rawModules)) {
  const match = /^\.\/svgs\/(.+)\.svg$/.exec(modulePath)
  if (match && typeof raw === 'string') {
    BY_KEY.set(match[1], raw)
  }
}

export function getSvgRaw(key: SvgAssetKey | string): string | undefined {
  return BY_KEY.get(key)
}

export function getSvgSpec(key: SvgAssetKey | string): SvgAssetSpec | undefined {
  return SVG_ASSET_MAP.get(key)
}

export function listSvgKeys(): string[] {
  return [...BY_KEY.keys()].sort()
}

export function listMissingManifestAssets(): string[] {
  return SVG_ASSETS.filter((spec) => !isShowcaseOnlyKey(spec.key) && !BY_KEY.has(spec.key)).map((spec) => spec.key)
}

export { SVG_ASSETS, SVG_ASSET_MAP }
export type { SvgAssetKey, SvgAssetSpec }
