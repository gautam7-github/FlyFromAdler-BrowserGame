import React, { useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { getAirlineLivery } from '../../model/data/airlines'
import { getAirlineTailDataUri } from '../../model/engines/flight-trace-engine'
import { getSvgRaw } from '../assets/registry'

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect

/**
 * Tracks the active tab button inside a `.mac-tab-track` container and returns
 * GPU-composited transform/width coordinates for a single sliding pill indicator.
 */
export function useSlidingTabIndicator(
  containerRef: React.RefObject<HTMLElement | null>,
  activeKey: string,
): { ready: boolean; style: React.CSSProperties } {
  const [rect, setRect] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  })

  useIsomorphicLayoutEffect(() => {
    const track = containerRef.current
    if (!track || typeof window === 'undefined') return
    const measure = () => {
      const active = track.querySelector<HTMLElement>('.mac-tab-btn.active, [aria-selected="true"], [aria-pressed="true"]')
      if (!active) {
        setRect(prev => (prev.ready ? { left: 0, width: 0, ready: false } : prev))
        return
      }
      const nextLeft = active.offsetLeft
      const nextWidth = active.offsetWidth
      if (nextWidth <= 0) return
      setRect(prev =>
        prev.ready && prev.left === nextLeft && prev.width === nextWidth
          ? prev
          : { left: nextLeft, width: nextWidth, ready: true },
      )
    }
    measure()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(measure)
    ro.observe(track)
    return () => ro.disconnect()
  }, [containerRef, activeKey])

  return {
    ready: rect.ready,
    style: {
      width: rect.ready ? rect.width : 0,
      transform: `translate3d(${rect.left}px, 0, 0)`,
    },
  }
}

export type CardDensity = 'compact' | 'standard'
export type CardTone = 'default' | 'ok' | 'warn' | 'danger'

export interface WorkstationCardProps {
  icon?: ReactNode
  title?: ReactNode
  titleHint?: string
  headerRight?: ReactNode
  status?: ReactNode
  meta?: ReactNode
  footer?: ReactNode
  density?: CardDensity
  tone?: CardTone
  className?: string
  children?: ReactNode
}

/**
 * Canonical 5-slot card primitive (docs/design-system/cards.md).
 * Enforces flush-left icon+title header, flexible body, bottom-pinned footer,
 * flat hairline border semantics, and equal height inside <CardGrid>.
 */
export function WorkstationCard({
  icon,
  title,
  titleHint,
  headerRight,
  status,
  meta,
  footer,
  density = 'compact',
  tone = 'default',
  className = '',
  children,
}: WorkstationCardProps) {
  return (
    <div
      className={`ws-card${className ? ' ' + className : ''}`}
      data-density={density}
      data-tone={tone}
    >
      {(icon || title || headerRight) && (
        <div className="ws-card-head">
          {(icon || title) && (
            <span className="ws-card-title" title={titleHint}>
              {icon}
              {title && <span>{title}</span>}
            </span>
          )}
          {headerRight && <div className="ws-card-head-right">{headerRight}</div>}
        </div>
      )}
      {status && <div className="ws-card-status">{status}</div>}
      <div className="ws-card-body">{children}</div>
      {meta && <div className="ws-card-meta">{meta}</div>}
      {footer && <div className="ws-card-footer">{footer}</div>}
    </div>
  )
}

/**
 * Equal-height responsive card grid container matching docs/design-system/cards.md.
 */
export function CardGrid({
  columns = 2,
  className = '',
  children,
}: {
  columns?: 1 | 2 | 'auto'
  className?: string
  children?: ReactNode
}) {
  return (
    <div
      className={`ws-card-grid cols-${columns}${className ? ' ' + className : ''}`}
    >
      {children}
    </div>
  )
}

export interface SortDescriptor {
  field: string
  dir?: 'asc' | 'desc'
}

export interface GridCellProps {
  dataItem: unknown
  field?: string
}

export interface GridPageChangeEvent {
  page: { skip: number; take: number }
}

export interface GridRowClickEvent {
  dataItem: unknown
}

export interface GridSortChangeEvent {
  sort: SortDescriptor[]
}

const tailUriCache = new Map<string, string | null>()

function resolveAirlineTailUri(callsignOrIcao: string): string | undefined {
  const key = callsignOrIcao.slice(0, 3).toUpperCase()
  if (tailUriCache.has(key)) return tailUriCache.get(key) ?? undefined
  const uri = getAirlineTailDataUri(getSvgRaw, callsignOrIcao)
  tailUriCache.set(key, uri ?? null)
  return uri
}

export function AirlineLogo({
  callsign,
  name,
  size = 20,
  className = '',
}: {
  callsign: string
  name?: string
  size?: number
  className?: string
}) {
  const uri = resolveAirlineTailUri(callsign)
  const label = name ?? getAirlineLivery(callsign).name
  if (uri) {
    return (
      <img
        src={uri}
        alt={label}
        title={label}
        width={size}
        height={size}
        className={`v3-airline-logo${className ? ' ' + className : ''}`}
        draggable={false}
      />
    )
  }
  const code = callsign.slice(0, 3).toUpperCase() || '—'
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 40 40"
      role="img"
      aria-label={label}
      className={`v3-airline-logo v3-airline-logo-fallback${className ? ' ' + className : ''}`}
    >
      <rect x="2" y="2" width="36" height="36" rx="4" fill="#ECEAE4" stroke="#D6D4CC" strokeWidth="1.5" />
      <polygon points="9,30 25,7 31,7 22,30" fill="#8A8881" opacity="0.85" />
      <text x="20" y="36" fontFamily="system-ui, sans-serif" fontSize="8" fontWeight="600" fill="#5C5B57" textAnchor="middle">
        {code}
      </text>
    </svg>
  )
}

export function Toolbar({
  className = '',
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div role="toolbar" className={`k-toolbar${className ? ' ' + className : ''}`} {...rest}>
      {children}
    </div>
  )
}

export function ToolbarItem({
  className = '',
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={`k-toolbar-item${className ? ' ' + className : ''}`} {...rest}>
      {children}
    </div>
  )
}

export function ToolbarSeparator() {
  return <span className="k-toolbar-separator" aria-hidden="true" />
}

export function ToolbarSpacer() {
  return <span className="k-toolbar-spacer" aria-hidden="true" />
}

export interface TabGroupItem<T extends string> {
  id: T
  label: ReactNode
  tabId?: string
  controls?: string
  disabled?: boolean
}

/**
 * Canonical macOS segmented tab group.
 * Use for every section switcher in the app (dock, dialogs, consoles).
 */
export function TabGroup<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className = '',
}: {
  label: string
  tabs: readonly TabGroupItem<T>[]
  value: T
  onChange: (value: T) => void
  className?: string
}) {
  const trackRef = useRef<HTMLDivElement>(null)
  const indicator = useSlidingTabIndicator(trackRef, value)
  return (
    <div
      ref={trackRef}
      className={`mac-tab-track${indicator.ready ? ' has-indicator' : ''}${className ? ' ' + className : ''}`}
      role="tablist"
      aria-label={label}
    >
      {indicator.ready && (
        <span className="mac-tab-indicator" aria-hidden="true" style={indicator.style} />
      )}
      {tabs.map(tab => (
        <button
          key={tab.id}
          type="button"
          role="tab"
          id={tab.tabId}
          aria-selected={value === tab.id}
          aria-controls={tab.controls}
          disabled={tab.disabled}
          className={'mac-tab-btn' + (value === tab.id ? ' active' : '')}
          onClick={() => onChange(tab.id)}
        >
          {tab.label}
        </button>
      ))}
    </div>
  )
}

export function Slider({
  min = 0,
  max = 100,
  step = 1,
  value,
  onChange,
  ariaLabel,
  className = '',
}: {
  min?: number
  max?: number
  step?: number
  value: number
  onChange?: (e: { value: number }) => void
  ariaLabel?: string
  className?: string
}) {
  return (
    <input
      type="range"
      className={`v3-native-slider${className ? ' ' + className : ''}`}
      min={min}
      max={max}
      step={step}
      value={value}
      aria-label={ariaLabel}
      onChange={e => onChange?.({ value: Number(e.target.value) })}
    />
  )
}

export function Toggle({
  label,
  checked,
  onChange,
  disabled = false,
  className = '',
}: {
  label: string
  checked: boolean
  onChange: (checked: boolean) => void
  disabled?: boolean
  className?: string
}) {
  return (
    <label className={`toggle v3-toggle${className ? ' ' + className : ''}`}>
      <span>{label}</span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={e => onChange(e.target.checked)}
      />
    </label>
  )
}

export function Tooltip({
  title,
  description,
  className = '',
}: {
  title: string
  description?: string
  className?: string
}) {
  return (
    <span className={`v3-tooltip${className ? ' ' + className : ''}`} role="tooltip">
      <b>{title}</b>
      {description && <span>{description}</span>}
    </span>
  )
}

export function Dialog({
  title,
  onClose,
  width = 520,
  wide = false,
  className = '',
  children,
}: {
  title?: string
  onClose?: () => void
  width?: number
  wide?: boolean
  className?: string
  children?: React.ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (typeof d.showModal === 'function' && !d.open) {
      d.showModal()
    }
    return () => {
      if (typeof d.close === 'function' && d.open) {
        d.close()
      }
    }
  }, [])

  const targetWidth = wide ? 750 : width

  return (
    <dialog
      ref={ref}
      className={`v3-modal-dialog${wide ? ' wide' : ''}${className ? ' ' + className : ''}`}
      aria-label={title}
      style={{ width: `min(${targetWidth}px, 94vw)` }}
      onCancel={e => {
        e.preventDefault()
        onClose?.()
      }}
      onPointerDown={e => {
        if (e.target === ref.current) onClose?.()
      }}
    >
      <section className="dialog-box">
        {(title || onClose) && (
          <header className="v3-modal-head">
            <h2>{title}</h2>
            {onClose && (
              <button type="button" className="v3-modal-close" aria-label="Close" onClick={onClose}>
                ×
              </button>
            )}
          </header>
        )}
        <div className="v3-modal-body">{children}</div>
      </section>
    </dialog>
  )
}

export interface GridColumnProps {
  field: string
  title?: string
  width?: string
  sortable?: boolean
  minResizableWidth?: number
  cells?: {
    data?: (props: GridCellProps) => React.ReactNode
    headerCell?: () => React.ReactNode
  }
}

export function GridColumn(_props: GridColumnProps): React.ReactElement | null {
  return null
}

export function Grid<T extends object>({
  data,
  dataItemKey,
  select = {},
  skip = 0,
  take = 12,
  total,
  pageable,
  sort = [],
  onSortChange,
  onPageChange,
  onRowClick,
  footer,
  style,
  children,
}: {
  data: T[]
  dataItemKey: string
  select?: Record<string, boolean>
  selectable?: { enabled?: boolean; mode?: 'single' | 'multiple' }
  skip?: number
  take?: number
  total?: number
  pageable?: boolean | { buttonCount?: number; pageSizes?: boolean }
  sortable?: boolean | { mode?: 'single' | 'multiple'; allowUnsort?: boolean }
  sort?: SortDescriptor[]
  onSortChange?: (e: GridSortChangeEvent) => void
  onPageChange?: (e: GridPageChangeEvent) => void
  onRowClick?: (e: GridRowClickEvent) => void
  footer?: React.ReactNode
  style?: React.CSSProperties
  children: React.ReactNode
}) {
  const cols: GridColumnProps[] = []
  React.Children.forEach(children, child => {
    if (React.isValidElement<GridColumnProps>(child)) {
      cols.push(child.props)
    }
  })

  const totalCount = total ?? data.length
  const pageCount = Math.max(1, Math.ceil(totalCount / Math.max(1, take)))
  const curPage = Math.min(pageCount - 1, Math.floor(skip / Math.max(1, take)))
  const activeSort = sort[0]

  const toggleSort = (field: string, sortable?: boolean) => {
    if (sortable === false || !onSortChange) return
    if (!activeSort || activeSort.field !== field) {
      onSortChange({ sort: [{ field, dir: 'asc' }] })
    } else if (activeSort.dir === 'asc') {
      onSortChange({ sort: [{ field, dir: 'desc' }] })
    } else {
      onSortChange({ sort: [] })
    }
  }

  return (
    <div className="k-grid v3-native-grid" style={style}>
      <div className="v3-native-grid-scroll">
        <table className="k-table">
          <thead>
            <tr>
              {cols.map((col, idx) => {
                if (col.cells?.headerCell) {
                  return <React.Fragment key={`${col.field}-${idx}`}>{col.cells.headerCell()}</React.Fragment>
                }
                const dir = activeSort?.field === col.field ? activeSort.dir : undefined
                return (
                  <th
                    key={`${col.field}-${idx}`}
                    className={`k-header${col.sortable === false ? '' : ' sortable'}`}
                    aria-sort={col.sortable === false ? undefined : dir === 'asc' ? 'ascending' : dir === 'desc' ? 'descending' : 'none'}
                    style={col.width ? { width: col.width, minWidth: col.width } : undefined}
                    onClick={() => toggleSort(col.field, col.sortable)}
                  >
                    {col.title ?? col.field}
                    {dir === 'asc' ? ' ↑' : dir === 'desc' ? ' ↓' : ''}
                  </th>
                )
              })}
              {onRowClick && <th className="k-header v3-row-cue-th" aria-hidden="true" style={{ width: 22 }} />}
            </tr>
          </thead>
          <tbody>
            {data.map(item => {
              const rec = item as Record<string, unknown>
              const id = String(rec[dataItemKey] ?? '')
              const isSel = !!select[id] || !!rec.selected
              return (
                <tr
                  key={id}
                  tabIndex={onRowClick ? 0 : undefined}
                  className={`k-table-row${onRowClick ? ' v3-row-clickable' : ''}${isSel ? ' k-selected v3-row-selected' : ''}`}
                  onClick={() => onRowClick?.({ dataItem: item })}
                  onKeyDown={e => {
                    if (!onRowClick) return
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault()
                      onRowClick({ dataItem: item })
                    }
                  }}
                >
                  {cols.map((col, idx) => {
                    if (col.cells?.data) {
                      return <React.Fragment key={`${col.field}-${idx}`}>{col.cells.data({ dataItem: item, field: col.field })}</React.Fragment>
                    }
                    return (
                      <td key={`${col.field}-${idx}`} style={col.width ? { width: col.width } : undefined}>
                        {String(rec[col.field] ?? '')}
                      </td>
                    )
                  })}
                  {onRowClick && (
                    <td className="v3-row-cue-cell" aria-hidden="true">
                      <span className="v3-row-cue">›</span>
                    </td>
                  )}
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {footer}
      {!footer && pageable && totalCount > take && (
        <div className="k-pager v3-native-pager">
          <button
            type="button"
            disabled={curPage <= 0}
            aria-label="Previous page"
            onClick={() => onPageChange?.({ page: { skip: Math.max(0, (curPage - 1) * take), take } })}
          >
            Previous
          </button>
          <span className="v3-num">
            {skip + 1}–{Math.min(totalCount, skip + data.length)} of {totalCount}
          </span>
          <button
            type="button"
            disabled={curPage >= pageCount - 1}
            aria-label="Next page"
            onClick={() => onPageChange?.({ page: { skip: (curPage + 1) * take, take } })}
          >
            Next
          </button>
        </div>
      )}
    </div>
  )
}
