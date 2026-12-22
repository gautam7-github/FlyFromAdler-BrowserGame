import React from 'react'
import { Icon } from '../components/Chrome'
import type { Preferences } from '../../controller/core'
import type { DockSize } from './tokens'

export interface AlderLeftRailProps {
  mini: boolean
  toggleMini: () => void
  wx: boolean
  toggleWx: () => void
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  stripsOpen: boolean
  toggleStrips: () => void
  dockSize: DockSize
  toggleDock: () => void
  radioOpen: boolean
  toggleRadio: () => void
  onOpenLegend: () => void
}

/**
 * Compact vertical utility rail containing strictly TWO functional groups:
 *   Top    — Map overlays & legend (affects canvas display only)
 *   Bottom — Workspace pane toggles (Strips / Timetable / Radio)
 * Primary view switching, camera navigation, and Settings live in their sole homes.
 */
export function AlderLeftRail(props: AlderLeftRailProps) {
  const {
    mini,
    toggleMini,
    wx,
    toggleWx,
    prefs,
    setPrefs,
    stripsOpen,
    toggleStrips,
    dockSize,
    toggleDock,
    radioOpen,
    toggleRadio,
    onOpenLegend,
  } = props

  return (
    <aside className="v3-rail" aria-label="Map overlays and panels">
      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Toggle radar inset"
        aria-pressed={mini}
        title="Radar inset"
        onClick={toggleMini}
      >
        <Icon name="radar" size={17} />
      </button>
      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Toggle weather card"
        aria-pressed={wx}
        title="Weather & ATIS card"
        onClick={toggleWx}
      >
        <Icon name="wind" size={17} />
      </button>
      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Toggle taxiway labels"
        aria-pressed={prefs.taxi}
        title="Taxiway labels"
        onClick={() => setPrefs({ ...prefs, taxi: !prefs.taxi })}
      >
        <Icon name="taxi" size={17} />
      </button>
      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Toggle landside traffic"
        aria-pressed={prefs.landside !== false}
        title="Landside vehicles & people"
        onClick={() => setPrefs({ ...prefs, landside: prefs.landside === false })}
      >
        <Icon name="landside" size={17} />
      </button>
      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Map legend"
        title="Map symbols & route key"
        onClick={onOpenLegend}
      >
        <Icon name="shield" size={17} />
      </button>

      <div className="v3-rail-spacer" />
      <div className="v3-rail-sep" role="separator" />

      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Toggle flight strips"
        aria-pressed={stripsOpen}
        title="Flight strips"
        onClick={toggleStrips}
      >
        <Icon name="strips" size={17} />
      </button>
      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Toggle timetable"
        aria-pressed={dockSize !== 'hidden'}
        title="Timetable board"
        onClick={toggleDock}
      >
        <Icon name="clock" size={17} />
      </button>
      <button
        type="button"
        className="v3-rail-btn"
        aria-label="Toggle radio panel"
        aria-pressed={radioOpen}
        title="Radio transcript (R)"
        onClick={toggleRadio}
      >
        <Icon name="radio" size={17} />
      </button>
    </aside>
  )
}
