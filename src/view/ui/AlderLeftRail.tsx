import React from 'react'
import { Icon, type IconName } from '../components/Chrome'
import { Tooltip } from './primitives'
import type { Preferences } from '../../controller/core'
import type { DockSize } from './tokens'

export interface AlderLeftRailProps {
  wx: boolean
  toggleWx: () => void
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  leftMenuOpen: boolean
  toggleLeftMenu: () => void
  stripsOpen: boolean
  toggleStrips: () => void
  dockSize: DockSize
  toggleDock: () => void
  radarOpen: boolean
  toggleRadar: () => void
  onOpenLegend: () => void
  panelsBadge?: number
}

export function PanelsGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M9 4v16M9 12h12" />
    </svg>
  )
}

function LegendGlyph({ size = 16 }: { size?: number }) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="none"
      stroke="currentColor"
      strokeWidth={1.75}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M4 6h3M10 6h10M4 12h3M10 12h10M4 18h3M10 18h10" />
    </svg>
  )
}

interface RailButtonProps {
  icon?: IconName
  customGlyph?: React.ReactNode
  label: string
  title: string
  description: string
  pressed?: boolean
  badge?: number
  onClick: () => void
}

function RailButton({ icon, customGlyph, label, title, description, pressed, badge, onClick }: RailButtonProps) {
  return (
    <button
      type="button"
      className="v3-rail-btn"
      aria-label={badge ? `${label} (${badge})` : label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      {customGlyph ?? (icon ? <Icon name={icon} size={16} /> : null)}
      {badge && badge > 0 ? <span className="v3-rail-badge" aria-hidden="true">{badge}</span> : null}
      <Tooltip title={title} description={description} />
    </button>
  )
}

/**
 * Left utility rail: icon-first with shared hover/focus tooltips.
 * Grouped by Tools, Layers, and Panels without uppercase eyebrows.
 */
export function AlderLeftRail(props: AlderLeftRailProps) {
  const {
    wx,
    toggleWx,
    prefs,
    setPrefs,
    leftMenuOpen,
    toggleLeftMenu,
    stripsOpen,
    toggleStrips,
    dockSize,
    toggleDock,
    radarOpen,
    toggleRadar,
    onOpenLegend,
  } = props

  return (
    <aside className="v3-rail" aria-label="Map tools, layers and panels">
      <div className="v3-rail-group" role="group" aria-label="Tools">
        <RailButton
          icon="weather"
          label="Toggle weather card"
          title="Weather and ATIS"
          description="Show or hide live weather, wind and ATIS."
          pressed={wx}
          onClick={toggleWx}
        />
        <RailButton
          customGlyph={<LegendGlyph size={16} />}
          label="Map symbols"
          title="Map symbols"
          description="Open key for routes, labels and markings."
          onClick={onOpenLegend}
        />
      </div>

      <div className="v3-rail-sep" role="separator" />

      <div className="v3-rail-group" role="group" aria-label="Layers">
        <RailButton
          icon="taxi"
          label="Toggle taxiway labels"
          title="Taxiway labels"
          description="Show or hide taxiway identifiers on the airfield."
          pressed={prefs.taxi}
          onClick={() => setPrefs({ ...prefs, taxi: !prefs.taxi })}
        />
        <RailButton
          icon="landside"
          label="Toggle landside traffic"
          title="Landside traffic"
          description="Show or hide roads, vehicles and pedestrians."
          pressed={prefs.landside !== false}
          onClick={() => setPrefs({ ...prefs, landside: prefs.landside === false })}
        />
      </div>

      <div className="v3-rail-spacer" />
      <div className="v3-rail-sep" role="separator" />

      <div className="v3-rail-group" role="group" aria-label="Panels">
        <RailButton
          customGlyph={<PanelsGlyph size={16} />}
          label="Toggle queue and panels"
          title="Queue and panels"
          description="Show or hide arrival queue and extra workspace panels."
          pressed={leftMenuOpen}
          badge={!leftMenuOpen ? props.panelsBadge : undefined}
          onClick={toggleLeftMenu}
        />
        <RailButton
          icon="radar"
          label="Toggle radar panel"
          title="Radar"
          description="Show or hide the radar scope and flight paths."
          pressed={radarOpen}
          onClick={toggleRadar}
        />
        <RailButton
          icon="strips"
          label="Toggle flight strips"
          title="Flight strips"
          description="Show or hide the flight strip rail."
          pressed={stripsOpen}
          onClick={toggleStrips}
        />
        <RailButton
          icon="clock"
          label="Toggle timetable"
          title="Timetable"
          description="Show or hide the movement board and timeline."
          pressed={dockSize !== 'hidden'}
          onClick={toggleDock}
        />
      </div>
    </aside>
  )
}
