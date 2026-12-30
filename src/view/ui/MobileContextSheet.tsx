import React from 'react'
import { Icon } from '../components/Chrome'
import { PanelsGlyph } from './AlderLeftRail'
import type { MobileWorkspaceTab } from './tokens'

export type MobileSheetMode = 'peek' | 'half' | 'full'
export type MobileSheetTab = MobileWorkspaceTab | 'requests'

export interface MobileContextSheetProps {
  mode: MobileSheetMode
  activeTab: MobileSheetTab
  requestsCount: number
  activeCount: number
  onModeChange: (next: MobileSheetMode) => void
  onTabChange: (tab: MobileSheetTab) => void
  children?: React.ReactNode
}

/**
 * WS18 mobile Context Sheet (<= 899px).
 * Shrinks .v3-field height via CSS var + safeInsets instead of hiding the airport behind full-screen swaps.
 */
export function MobileContextSheet({
  mode,
  activeTab,
  requestsCount,
  activeCount,
  onModeChange,
  onTabChange,
  children,
}: MobileContextSheetProps) {
  const nextMode: MobileSheetMode = mode === 'peek' ? 'half' : mode === 'half' ? 'full' : 'peek'
  const modeLabel = mode === 'peek' ? 'Half' : mode === 'half' ? 'Expand' : 'Collapse'

  return (
    <section
      className={`v3-mobile-sheet mode-${mode}`}
      aria-label="Mobile workspace sheet"
      data-sheet-mode={mode}
    >
      <div className="v3-mobile-sheet-bar">
        <nav className="v3-mobile-sheet-tabs" role="tablist" aria-label="Workspace tabs">
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'field'}
            onClick={() => {
              onTabChange('field')
              onModeChange('peek')
            }}
          >
            <Icon name="airport" size={16} />
            <span>Field</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'requests'}
            onClick={() => {
              onTabChange('requests')
              if (mode === 'peek') onModeChange('half')
            }}
          >
            <Icon name="strips" size={16} />
            <span>Requests{requestsCount > 0 ? ` (${requestsCount})` : ''}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'panels'}
            onClick={() => {
              onTabChange('panels')
              if (mode === 'peek') onModeChange('half')
            }}
          >
            <PanelsGlyph size={16} />
            <span>Panels</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'timetable'}
            onClick={() => {
              onTabChange('timetable')
              if (mode === 'peek') onModeChange('half')
            }}
          >
            <Icon name="clock" size={16} />
            <span>Timetable</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'radio'}
            onClick={() => {
              onTabChange('radio')
              if (mode === 'peek') onModeChange('half')
            }}
          >
            <Icon name="radio" size={16} />
            <span>Radio</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={activeTab === 'radar'}
            onClick={() => {
              onTabChange('radar')
              if (mode === 'peek') onModeChange('half')
            }}
          >
            <Icon name="radar" size={16} />
            <span>Radar{activeCount > 0 && activeTab !== 'radar' ? ` · ${activeCount}` : ''}</span>
          </button>
        </nav>
        <button
          type="button"
          className="v3-mobile-sheet-toggle"
          aria-label={`${modeLabel} workspace sheet`}
          onClick={() => onModeChange(nextMode)}
        >
          {modeLabel}
        </button>
      </div>
      {mode !== 'peek' && children && <div className="v3-mobile-sheet-body">{children}</div>}
    </section>
  )
}
