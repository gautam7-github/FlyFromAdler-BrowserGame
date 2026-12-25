import { getSvgRaw, getSvgSpec, type SvgAssetKey } from '../assets/registry'
import type { Context } from './map'

/**
 * High-DPI offline-safe SVG sprite rasterizer & cache for Canvas 2D rendering.
 * - Zero per-frame XML/SVG parsing: each SVG decodes once into an Image, then bakes
 *   into offscreen canvases only when needed.
 * - Automatically notifies registered canvas hosts (`onSvgAtlasReady`) so static
 *   base layers refresh immediately once sprites finish decoding.
 * - Node / Vitest safe: returns `false` cleanly when `Image` is unavailable.
 */

type MipSource = HTMLCanvasElement | ImageBitmap

type Entry = {
  state: 'loading' | 'ready' | 'error'
  img?: HTMLImageElement
  mips: Map<number, MipSource>
  pendingBitmaps: Set<number>
}

const entries = new Map<string, Entry>()
const listeners = new Set<() => void>()
let notifyScheduled = false

function canUseImageBitmap(): boolean {
  return typeof createImageBitmap === 'function' && typeof window !== 'undefined'
}

function closeMipSource(src: MipSource): void {
  if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) {
    try {
      src.close()
    } catch {
      // Ignore already-closed bitmaps during teardown.
    }
  }
}

/** Dispose cached rasterized mips (safe in DOM-less environments). */
export function clearSvgAtlasMips(): void {
  for (const entry of entries.values()) {
    for (const mip of entry.mips.values()) closeMipSource(mip)
    entry.mips.clear()
    entry.pendingBitmaps.clear()
  }
}

function scheduleNotify() {
  if (notifyScheduled || listeners.size === 0) return
  notifyScheduled = true
  const fire = () => {
    notifyScheduled = false
    for (const cb of listeners) cb()
  }
  if (typeof requestAnimationFrame === 'function') requestAnimationFrame(fire)
  else setTimeout(fire, 0)
}

export function onSvgAtlasReady(cb: () => void): () => void {
  listeners.add(cb)
  return () => {
    listeners.delete(cb)
  }
}

export function hasSvgAtlas(): boolean {
  return typeof Image !== 'undefined' && typeof document !== 'undefined'
}

function svgToDataUri(raw: string): string {
  return 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(raw)
}

function ensureEntry(key: string): Entry | null {
  if (!hasSvgAtlas()) return null
  const existing = entries.get(key)
  if (existing) return existing
  const raw = getSvgRaw(key)
  if (!raw) return null

  const entry: Entry = { state: 'loading', mips: new Map(), pendingBitmaps: new Set() }
  entries.set(key, entry)

  const img = new Image()
  img.decoding = 'async'
  img.onload = () => {
    entry.state = 'ready'
    entry.img = img
    scheduleNotify()
  }
  img.onerror = () => {
    entry.state = 'error'
  }
  img.src = svgToDataUri(raw)
  return entry
}

function promoteToImageBitmap(entry: Entry, tier: number, canvas: HTMLCanvasElement): void {
  if (!canUseImageBitmap() || entry.pendingBitmaps.has(tier)) return
  entry.pendingBitmaps.add(tier)
  createImageBitmap(canvas)
    .then((bitmap) => {
      entry.pendingBitmaps.delete(tier)
      const prev = entry.mips.get(tier)
      if (prev && prev !== canvas) {
        closeMipSource(bitmap)
        return
      }
      if (prev === canvas) {
        entry.mips.set(tier, bitmap)
        scheduleNotify()
      } else {
        closeMipSource(bitmap)
      }
    })
    .catch(() => {
      entry.pendingBitmaps.delete(tier)
    })
}

function pickBitmap(entry: Entry, key: string, targetPx: number): CanvasImageSource | null {
  if (entry.state !== 'ready' || !entry.img) return null
  const spec = getSvgSpec(key)
  const w = spec ? spec.widthM : entry.img.naturalWidth || 64
  const h = spec ? spec.lengthM : entry.img.naturalHeight || 64
  const maxDim = Math.max(1e-3, Math.max(w, h))

  // Quantize max output pixel dimension into crisp power-of-two tiers [64, 128, 256, 512]
  const rawSize = Math.max(32, Math.min(512, targetPx))
  const tier = rawSize <= 64 ? 64 : rawSize <= 128 ? 128 : rawSize <= 256 ? 256 : 512
  const cached = entry.mips.get(tier)
  if (cached) return cached

  if (typeof document === 'undefined') return entry.img
  const canvas = document.createElement('canvas')
  const scale = tier / maxDim
  canvas.width = Math.max(1, Math.round(w * scale))
  canvas.height = Math.max(1, Math.round(h * scale))
  const ctx = canvas.getContext('2d')
  if (!ctx) return entry.img
  ctx.imageSmoothingEnabled = true
  ctx.imageSmoothingQuality = 'high'
  ctx.drawImage(entry.img, 0, 0, canvas.width, canvas.height)
  entry.mips.set(tier, canvas)
  promoteToImageBitmap(entry, tier, canvas)
  return canvas
}

/** Eagerly start decoding a list of SVG asset keys so aprons appear crisply on first view. */
export function warmSvgAssets(keys: readonly (SvgAssetKey | string)[]): void {
  if (!hasSvgAtlas()) return
  for (const key of keys) ensureEntry(key)
}

export interface DrawSvgOptions {
  /** Override manifest anchorX [0..1] */
  anchorX?: number
  /** Override manifest anchorY [0..1] */
  anchorY?: number
  /** Rotation in radians around (x, y) */
  rotation?: number
  /** Opacity multiplier [0..1] */
  alpha?: number
  /** Mirror horizontally around anchor */
  flipX?: boolean
  /** Mirror vertically around anchor */
  flipY?: boolean
  /** Current camera zoom (world-to-CSS px per metre) for HiDPI mip selection */
  zoom?: number
  /** Stretch mode: when true draws exactly widthM × lengthM without preserving aspect */
  stretch?: boolean
}

/**
 * Draw a standalone SVG asset in the current canvas transform frame (world metres).
 * Returns `true` when the crisp SVG sprite was painted, or `false` if still loading
 * or running in a DOM-less environment (caller may paint a lightweight fallback).
 */
export function drawSvgAsset(
  g: Context,
  key: SvgAssetKey | string,
  x: number,
  y: number,
  widthM?: number,
  lengthM?: number,
  opts?: DrawSvgOptions
): boolean {
  if (!Number.isFinite(x) || !Number.isFinite(y)) return false
  const entry = ensureEntry(key)
  if (!entry || entry.state !== 'ready') return false

  const spec = getSvgSpec(key)
  const w = widthM ?? spec?.widthM ?? 10
  const h = lengthM ?? spec?.lengthM ?? 10
  if (!Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return false

  const dpr = typeof window !== 'undefined' ? Math.min(2, window.devicePixelRatio || 1) : 1
  const zoom = opts?.zoom ?? 2
  const targetPx = Math.max(w, h) * Math.max(1, zoom) * dpr
  const source = pickBitmap(entry, key, targetPx)
  if (!source) return false

  const ax = opts?.anchorX ?? spec?.anchorX ?? 0.5
  const ay = opts?.anchorY ?? spec?.anchorY ?? 0.5
  const rot = opts?.rotation ?? 0
  const alpha = opts?.alpha
  const flipX = opts?.flipX ? -1 : 1
  const flipY = opts?.flipY ? -1 : 1

  g.save()
  g.translate(x, y)
  if (rot !== 0) g.rotate(rot)
  if (flipX !== 1 || flipY !== 1) g.scale(flipX, flipY)
  if (alpha !== undefined) g.globalAlpha *= Math.max(0, Math.min(1, alpha))
  g.drawImage(source, -w * ax, -h * ay, w, h)
  g.restore()
  return true
}
