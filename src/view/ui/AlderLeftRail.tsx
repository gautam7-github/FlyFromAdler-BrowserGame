import React from 'react'
import { Icon, type IconName } from '../components/Chrome'
import type { Preferences } from '../../controller/core'
import type { DockSize } from './tokens'

export interface AlderLeftRailProps {
  wx: boolean
  toggleWx: () => void
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  stripsOpen: boolean
  toggleStrips: () => void
  dockSize: DockSize
  toggleDock: () => void
  radarOpen: boolean
  toggleRadar: () => void
  onOpenLegend: () => void
}

interface RailButtonProps {
  icon: IconName
  label: string
  title: string
  description: string
  pressed?: boolean
  onClick: () => void
}

function RailButton({ icon, label, title, description, pressed, onClick }: RailButtonProps) {
  return (
    <button
      type="button"
      className="v3-rail-btn"
      aria-label={label}
      aria-pressed={pressed}
      onClick={onClick}
    >
      <Icon name={icon} size={16} />
      <span className="v3-tooltip" role="tooltip">
        <b>{title}</b>
        <span>{description}</span>
      </span>
    </button>
  )
}

/**
 * Left utility rail: icon-first with custom hover/focus tooltips.
 *   Tools  — Weather card & map legend
 *   Layers — Taxiway and landside display layers
 *   Panels — Workspace pane toggles (Strips / Timetable / Radar)
 */
export function AlderLeftRail(props: AlderLeftRailProps) {
  const {
    wx,
    toggleWx,
    prefs,
    setPrefs,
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
          icon="wind"
          label="Toggle weather card"
          title="Weather & ATIS"
          description="Show or hide the live weather, wind and ATIS card."
          pressed={wx}
          onClick={toggleWx}
        />
        <RailButton
          icon="shield"
          label="Map legend"
          title="Map symbols"
          description="Open the key for routes, labels and airfield markings."
          onClick={onOpenLegend}
        />
      </div>

      <div className="v3-rail-sep" role="separator" />

      <div className="v3-rail-group" role="group" aria-label="Layers">
        <RailButton
          icon="taxi"
          label="Toggle taxiway labels"
          title="Taxiway labels"
          description="Show or hide taxiway identifiers on the airfield surface."
          pressed={prefs.taxi}
          onClick={() => setPrefs({ ...prefs, taxi: !prefs.taxi })}
        />
        <RailButton
          icon="landside"
          label="Toggle landside traffic"
          title="Landside traffic"
          description="Toggle roads, vehicles and people around the terminal."
          pressed={prefs.landside !== false}
          onClick={() => setPrefs({ ...prefs, landside: prefs.landside === false })}
        />
      </div>

      <div className="v3-rail-spacer" />
      <div className="v3-rail-sep" role="separator" />

      <div className="v3-rail-group" role="group" aria-label="Panels">
        <RailButton
          icon="strips"
          label="Toggle flight strips"
          title="Flight strips"
          description="Show or hide the live flight strip rail on the right."
          pressed={stripsOpen}
          onClick={toggleStrips}
        />
        <RailButton
          icon="clock"
          label="Toggle timetable"
          title="Timetable board"
          description="Open the live movement board and inline Gantt timeline."
          pressed={dockSize !== 'hidden'}
          onClick={toggleDock}
        />
        <RailButton
          icon="radar"
          label="Toggle radar panel"
          title="Radar & flight path traces"
          description="Show or hide the 15 NM radar scope and recorded flight paths."
          pressed={radarOpen}
          onClick={toggleRadar}
        />
      </div>
    </aside>
  )
}
