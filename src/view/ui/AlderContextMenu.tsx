import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'

export interface ContextMenuItem {
  id: string
  label: string
  hint?: string
  detail?: string
  danger?: boolean
  emphasis?: boolean
  checked?: boolean
  disabled?: boolean
  disabledReason?: string
  dividerAbove?: boolean
  submenu?: ContextMenuItem[]
  onSelect?: () => void
}

export interface AlderContextMenuProps {
  x: number
  y: number
  label: string
  items: ContextMenuItem[]
  onClose: () => void
}

const VIEW_PAD = 8
const MENU_MIN_W = 204
const HOVER_INTENT_MS = 120

function clampPos(x: number, y: number, w: number, h: number): { left: number; top: number } {
  const vw = typeof window !== 'undefined' ? window.innerWidth : 1280
  const vh = typeof window !== 'undefined' ? window.innerHeight : 720
  return {
    left: Math.max(VIEW_PAD, Math.min(x, Math.max(VIEW_PAD, vw - w - VIEW_PAD))),
    top: Math.max(VIEW_PAD, Math.min(y, Math.max(VIEW_PAD, vh - h - VIEW_PAD))),
  }
}

function MenuLevel({
  items,
  label,
  x,
  y,
  parentRect,
  depth,
  onCloseAll,
  onCloseLevel,
}: {
  items: ContextMenuItem[]
  label: string
  x: number
  y: number
  parentRect?: { left: number; right: number; top: number }
  depth: number
  onCloseAll: () => void
  onCloseLevel?: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([])
  const hoverTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const [pos, setPos] = useState(() => clampPos(x, y, MENU_MIN_W, items.length * 32 + 12))
  const [openSubId, setOpenSubId] = useState<string | null>(null)
  const [subAnchor, setSubAnchor] = useState<{ left: number; right: number; top: number } | null>(null)

  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const rect = el.getBoundingClientRect()
    const vw = window.innerWidth
    let targetX = x
    if (parentRect && x + rect.width > vw - VIEW_PAD) {
      targetX = Math.max(VIEW_PAD, parentRect.left - rect.width + 2)
    }
    setPos(clampPos(targetX, y, rect.width || MENU_MIN_W, rect.height || items.length * 32 + 12))
  }, [x, y, items.length, parentRect])

  useEffect(() => {
    return () => {
      if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
    }
  }, [])

  useEffect(() => {
    if (depth === 0) {
      const firstIdx = items.findIndex(it => !it.disabled)
      if (firstIdx >= 0) itemRefs.current[firstIdx]?.focus()
    }
  }, [depth, items])

  const openSubmenuAt = (item: ContextMenuItem, el: HTMLElement | null) => {
    if (!item.submenu?.length || item.disabled || !el) return
    const r = el.getBoundingClientRect()
    setSubAnchor({ left: r.left, right: r.right, top: r.top })
    setOpenSubId(item.id)
  }

  const moveFocus = (fromIdx: number, delta: 1 | -1) => {
    for (let step = 1; step <= items.length; step++) {
      const next = (fromIdx + delta * step + items.length) % items.length
      if (!items[next].disabled) {
        itemRefs.current[next]?.focus()
        return
      }
    }
  }

  const openItem = openSubId ? items.find(i => i.id === openSubId) : undefined

  return (
    <div
      ref={ref}
      className="v3-ctx-menu"
      role="menu"
      aria-label={label}
      data-depth={depth}
      style={{ left: pos.left, top: pos.top }}
      onContextMenu={e => e.preventDefault()}
    >
      {items.map((item, idx) => {
        const hasSub = !!item.submenu?.length
        const isOpen = hasSub && openSubId === item.id
        return (
          <React.Fragment key={item.id}>
            {item.dividerAbove && <div className="v3-ctx-sep" role="separator" />}
            <button
              ref={el => {
                itemRefs.current[idx] = el
              }}
              type="button"
              role={item.checked !== undefined ? 'menuitemcheckbox' : 'menuitem'}
              aria-checked={item.checked}
              aria-haspopup={hasSub ? 'menu' : undefined}
              aria-expanded={hasSub ? isOpen : undefined}
              disabled={item.disabled}
              title={item.disabled ? item.disabledReason : item.detail}
              className={
                'v3-ctx-item' +
                (item.emphasis ? ' is-emphasis' : '') +
                (item.danger ? ' is-danger' : '') +
                (isOpen ? ' is-sub-open' : '')
              }
              onMouseEnter={e => {
                if (hoverTimerRef.current) clearTimeout(hoverTimerRef.current)
                const btn = e.currentTarget
                hoverTimerRef.current = setTimeout(() => {
                  if (hasSub) openSubmenuAt(item, btn)
                  else {
                    setOpenSubId(null)
                    setSubAnchor(null)
                  }
                }, HOVER_INTENT_MS)
              }}
              onClick={e => {
                if (item.disabled) return
                if (hasSub) {
                  openSubmenuAt(item, e.currentTarget)
                  return
                }
                item.onSelect?.()
                onCloseAll()
              }}
              onKeyDown={e => {
                if (e.key === 'ArrowDown') {
                  e.preventDefault()
                  moveFocus(idx, 1)
                } else if (e.key === 'ArrowUp') {
                  e.preventDefault()
                  moveFocus(idx, -1)
                } else if (e.key === 'ArrowRight' && hasSub) {
                  e.preventDefault()
                  openSubmenuAt(item, e.currentTarget)
                } else if (e.key === 'ArrowLeft' && onCloseLevel) {
                  e.preventDefault()
                  e.stopPropagation()
                  onCloseLevel()
                } else if (e.key === 'Escape') {
                  e.preventDefault()
                  e.stopPropagation()
                  if (onCloseLevel) onCloseLevel()
                  else onCloseAll()
                }
              }}
            >
              <span className="v3-ctx-label-wrap">
                <span className="v3-ctx-label">
                  {item.checked ? '✓ ' : ''}
                  {item.label}
                </span>
                {item.disabled && item.disabledReason ? (
                  <span className="v3-ctx-reason">{item.disabledReason}</span>
                ) : item.detail ? (
                  <span className="v3-ctx-detail">{item.detail}</span>
                ) : null}
              </span>
              {item.hint && <kbd className="v3-ctx-hint">{item.hint}</kbd>}
              {hasSub && (
                <span className="v3-ctx-arrow" aria-hidden="true">
                  ▸
                </span>
              )}
            </button>
          </React.Fragment>
        )
      })}

      {openItem?.submenu && subAnchor && (
        <MenuLevel
          items={openItem.submenu}
          label={openItem.label}
          x={subAnchor.right - 2}
          y={subAnchor.top - 4}
          parentRect={subAnchor}
          depth={depth + 1}
          onCloseAll={onCloseAll}
          onCloseLevel={() => {
            setOpenSubId(null)
            setSubAnchor(null)
            const idx = items.findIndex(i => i.id === openItem.id)
            if (idx >= 0) itemRefs.current[idx]?.focus()
          }}
        />
      )}
    </div>
  )
}

/**
 * Portal-mounted, viewport-clamped context menu with nested submenus,
 * keyboard navigation, hover intent, and 44px touch fallback.
 */
export function AlderContextMenu({ x, y, label, items, onClose }: AlderContextMenuProps) {
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (!(e.target as HTMLElement | null)?.closest?.('.v3-ctx-menu')) onClose()
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    const onResize = () => onClose()
    document.addEventListener('pointerdown', onDown, true)
    window.addEventListener('keydown', onKey)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('resize', onResize)
    }
  }, [onClose])

  if (!items.length || typeof document === 'undefined') return null
  return createPortal(
    <MenuLevel items={items} label={label} x={x} y={y} depth={0} onCloseAll={onClose} />,
    document.body,
  )
}
