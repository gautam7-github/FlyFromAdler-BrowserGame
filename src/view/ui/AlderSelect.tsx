import React, { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react'
import { createPortal } from 'react-dom'
import { Icon } from '../components/Chrome'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

export interface AlderSelectOption<T extends string | number = string> {
  value: T
  label: string
  disabled?: boolean
}

export interface AlderSelectProps<T extends string | number = string> {
  value: T
  options: readonly AlderSelectOption<T>[]
  onChange: (value: T) => void
  ariaLabel: string
  title?: string
  size?: 'sm' | 'md' | 'lg'
  align?: 'left' | 'right'
  className?: string
}

const MENU_PAD = 8
const MENU_GAP = 4
const MENU_MAX_H = 260
const MENU_MIN_H = 88

export interface RectLike {
  top: number
  bottom: number
  left: number
  right: number
  width: number
  height: number
}

/**
 * Compute fixed viewport placement for a portaled dropdown so ancestor overflow
 * containers never clip it and tall menus flip upward or scroll internally.
 */
export function computeSelectMenuPosition(
  triggerRect: RectLike,
  menuSize: { scrollHeight: number; offsetWidth: number } | null,
  align: 'left' | 'right',
  viewportW: number,
  viewportH: number,
): React.CSSProperties {
  const spaceBelow = Math.max(0, viewportH - triggerRect.bottom - MENU_GAP - MENU_PAD)
  const spaceAbove = Math.max(0, triggerRect.top - MENU_GAP - MENU_PAD)
  const desiredH = menuSize ? Math.min(menuSize.scrollHeight, MENU_MAX_H) : MENU_MAX_H
  const openAbove = spaceBelow < desiredH && spaceAbove > spaceBelow
  const maxHeight = Math.max(MENU_MIN_H, Math.min(MENU_MAX_H, openAbove ? spaceAbove : spaceBelow))
  const minWidth = Math.max(triggerRect.width, 120)
  const maxWidth = Math.min(280, Math.max(120, viewportW - MENU_PAD * 2))
  const estWidth = Math.min(maxWidth, Math.max(minWidth, menuSize?.offsetWidth ?? minWidth))

  const rawLeft = align === 'right' ? triggerRect.right - estWidth : triggerRect.left
  const left = Math.round(Math.max(MENU_PAD, Math.min(viewportW - estWidth - MENU_PAD, rawLeft)))
  const base: React.CSSProperties = {
    position: 'fixed',
    left,
    right: 'auto',
    minWidth: Math.round(Math.min(minWidth, maxWidth)),
    maxWidth: Math.round(maxWidth),
    maxHeight: Math.round(maxHeight),
    overflowY: 'auto',
    overflowX: 'hidden',
    overscrollBehavior: 'contain',
    zIndex: 450,
  }
  if (openAbove) {
    return { ...base, top: 'auto', bottom: Math.round(viewportH - triggerRect.top + MENU_GAP) }
  }
  return { ...base, top: Math.round(triggerRect.bottom + MENU_GAP), bottom: 'auto' }
}

/**
 * Themed dropdown shared by the v4.1 workstation (toolbar, strips, radio, timetable).
 * Portals its listbox to document.body so scrolled or clipped panes cannot truncate options.
 */
export function AlderSelect<T extends string | number = string>({
  value,
  options,
  onChange,
  ariaLabel,
  title,
  size = 'md',
  align = 'left',
  className = '',
}: AlderSelectProps<T>) {
  const [open, setOpen] = useState(false)
  const [menuStyle, setMenuStyle] = useState<React.CSSProperties | undefined>(undefined)
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = options.find(option => option.value === value)

  const syncPosition = useCallback(() => {
    const trigger = triggerRef.current
    if (!trigger || typeof window === 'undefined') return
    const rect = trigger.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0 || rect.bottom < 0 || rect.top > window.innerHeight) {
      setOpen(false)
      return
    }
    const menu = menuRef.current
    const sizeInfo = menu ? { scrollHeight: menu.scrollHeight, offsetWidth: menu.offsetWidth } : null
    setMenuStyle(computeSelectMenuPosition(rect, sizeInfo, align, window.innerWidth, window.innerHeight))
  }, [align])

  useIsomorphicLayoutEffect(() => {
    if (!open) return
    syncPosition()
  }, [open, options.length, syncPosition])

  useEffect(() => {
    if (!open) return
    const onDown = (e: Event) => {
      const target = e.target as Node
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.stopPropagation()
        setOpen(false)
        triggerRef.current?.focus({ preventScroll: true })
      }
    }
    const onFocus = (e: FocusEvent) => {
      const target = e.target as Node
      if (!rootRef.current?.contains(target) && !menuRef.current?.contains(target)) setOpen(false)
    }
    const onScroll = (e: Event) => {
      const target = e.target as Node | null
      if (target && (target === menuRef.current || menuRef.current?.contains(target))) return
      syncPosition()
    }
    const onResize = () => syncPosition()
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('focusin', onFocus)
    window.addEventListener('scroll', onScroll, true)
    window.addEventListener('resize', onResize)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('focusin', onFocus)
      window.removeEventListener('scroll', onScroll, true)
      window.removeEventListener('resize', onResize)
    }
  }, [open, syncPosition])

  useEffect(() => {
    if (!open) return
    const menu = menuRef.current
    const selectedOption = menu?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]:not(:disabled)')
    const firstOption = menu?.querySelector<HTMLButtonElement>('[role="option"]:not(:disabled)')
    const target = selectedOption ?? firstOption
    if (menu && target) {
      target.focus({ preventScroll: true })
      const top = target.offsetTop
      const bottom = top + target.offsetHeight
      if (top < menu.scrollTop) menu.scrollTop = top
      else if (bottom > menu.scrollTop + menu.clientHeight) menu.scrollTop = bottom - menu.clientHeight
    }
  }, [open])

  const moveFocus = (direction: 1 | -1) => {
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? [])]
    if (!buttons.length) return
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = current < 0 ? (direction > 0 ? 0 : buttons.length - 1) : (current + direction + buttons.length) % buttons.length
    buttons[next]?.focus()
  }

  const menu = open ? (
    <div
      ref={menuRef}
      style={menuStyle}
      className={'v3-popover v3-select-menu portaled' + (align === 'right' ? ' align-right' : '')}
      role="listbox"
      aria-label={ariaLabel}
      onKeyDown={e => {
        if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
          e.preventDefault()
          moveFocus(e.key === 'ArrowDown' ? 1 : -1)
        } else if (e.key === 'Home') {
          e.preventDefault()
          menuRef.current?.querySelector<HTMLButtonElement>('[role="option"]:not(:disabled)')?.focus()
        } else if (e.key === 'End') {
          e.preventDefault()
          const buttons = menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)')
          buttons?.[buttons.length - 1]?.focus()
        }
      }}
    >
      {options.map(option => {
        const isSelected = option.value === value
        return (
          <button
            key={String(option.value)}
            type="button"
            role="option"
            aria-selected={isSelected}
            data-value={String(option.value)}
            disabled={option.disabled}
            className={'v3-select-option' + (isSelected ? ' selected' : '')}
            onClick={() => {
              setOpen(false)
              onChange(option.value)
              triggerRef.current?.focus({ preventScroll: true })
            }}
          >
            <span className="v3-select-option-label">{option.label}</span>
            {isSelected && <Icon name="check" size={13} />}
          </button>
        )
      })}
    </div>
  ) : null

  return (
    <div className={'v3-select-wrap' + (align === 'right' ? ' align-right' : '')} ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className={
          'v3-select-trigger' +
          (size === 'sm' ? ' v3-select-sm' : size === 'lg' ? ' v3-select-lg' : '') +
          (className ? ' ' + className : '')
        }
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        title={title}
        onClick={() => setOpen(v => !v)}
        onKeyDown={e => {
          if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
            e.preventDefault()
            setOpen(true)
          }
        }}
      >
        <span className="v3-select-value">{selected?.label ?? String(value)}</span>
        <Icon name="expand" size={12} />
      </button>
      {menu && typeof document !== 'undefined' ? createPortal(menu, document.body) : null}
    </div>
  )
}
