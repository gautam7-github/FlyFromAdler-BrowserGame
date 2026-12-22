import React, { useEffect } from 'react'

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

export function Button({
  selected,
  togglable: _togglable,
  className = '',
  type = 'button',
  children,
  ...rest
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  selected?: boolean
  togglable?: boolean
}) {
  return (
    <button
      type={type}
      aria-pressed={selected !== undefined ? selected : rest['aria-pressed']}
      className={`k-button${selected ? ' k-selected' : ''}${className ? ' ' + className : ''}`}
      {...rest}
    >
      {children}
    </button>
  )
}

export function ButtonGroup({
  className = '',
  children,
  ...rest
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div role="group" className={`k-button-group${className ? ' ' + className : ''}`} {...rest}>
      {children}
    </div>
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

export function Dialog({
  title,
  onClose,
  width = 520,
  children,
}: {
  title?: string
  onClose?: () => void
  width?: number
  children?: React.ReactNode
}) {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose?.()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div
      className="v3-modal-backdrop"
      role="presentation"
      onMouseDown={e => {
        if (e.target === e.currentTarget) onClose?.()
      }}
    >
      <div
        className="v3-modal-dialog"
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ width: `min(${width}px, 94vw)` }}
      >
        <header className="v3-modal-head">
          <h2>{title}</h2>
          {onClose && (
            <button type="button" className="v3-modal-close" aria-label="Close" onClick={onClose}>
              ×
            </button>
          )}
        </header>
        <div className="v3-modal-body">{children}</div>
      </div>
    </div>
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
                    style={col.width ? { width: col.width, minWidth: col.width } : undefined}
                    onClick={() => toggleSort(col.field, col.sortable)}
                  >
                    {col.title ?? col.field}
                    {dir === 'asc' ? ' ▲' : dir === 'desc' ? ' ▼' : ''}
                  </th>
                )
              })}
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
                  className={`k-table-row${isSel ? ' k-selected v3-row-selected' : ''}`}
                  onClick={() => onRowClick?.({ dataItem: item })}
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
                </tr>
              )
            })}
          </tbody>
        </table>
      </div>
      {pageable && totalCount > take && (
        <div className="k-pager v3-native-pager">
          <button
            type="button"
            disabled={curPage <= 0}
            aria-label="Previous page"
            onClick={() => onPageChange?.({ page: { skip: Math.max(0, (curPage - 1) * take), take } })}
          >
            ‹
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
            ›
          </button>
        </div>
      )}
    </div>
  )
}
