import React, { useEffect, useRef, useState } from 'react'
import { Icon } from '../components/Chrome'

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

/**
 * Themed dropdown shared by the v4.1 workstation (toolbar, strips, radio, timetable).
 * Replaces native <select> popups with the archival paper/ink/vermilion popover pattern.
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
  const rootRef = useRef<HTMLDivElement>(null)
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const selected = options.find(option => option.value === value)

  useEffect(() => {
    if (!open) return
    const onDown = (e: Event) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false)
        triggerRef.current?.focus()
      }
    }
    const onFocus = (e: FocusEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onDown, true)
    document.addEventListener('keydown', onKey)
    document.addEventListener('focusin', onFocus)
    return () => {
      document.removeEventListener('pointerdown', onDown, true)
      document.removeEventListener('keydown', onKey)
      document.removeEventListener('focusin', onFocus)
    }
  }, [open])

  useEffect(() => {
    if (!open) return
    const menu = menuRef.current
    const selectedOption = menu?.querySelector<HTMLButtonElement>('[role="option"][aria-selected="true"]:not(:disabled)')
    const firstOption = menu?.querySelector<HTMLButtonElement>('[role="option"]:not(:disabled)')
    ;(selectedOption ?? firstOption)?.focus()
  }, [open])

  const moveFocus = (direction: 1 | -1) => {
    const buttons = [...(menuRef.current?.querySelectorAll<HTMLButtonElement>('[role="option"]:not(:disabled)') ?? [])]
    if (!buttons.length) return
    const current = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = current < 0 ? (direction > 0 ? 0 : buttons.length - 1) : (current + direction + buttons.length) % buttons.length
    buttons[next]?.focus()
  }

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
      {open && (
        <div
          ref={menuRef}
          className={'v3-popover v3-select-menu' + (align === 'right' ? ' align-right' : '')}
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
                  triggerRef.current?.focus()
                }}
              >
                <span className="v3-select-option-label">{option.label}</span>
                {isSelected && <Icon name="check" size={13} />}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}
