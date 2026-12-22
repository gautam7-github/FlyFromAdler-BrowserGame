import React from 'react'
import { Button, ButtonGroup } from '@progress/kendo-react-buttons'
import type { Aircraft, SimState } from '../../model/types'
import { Icon } from '../components/Chrome'
import type { Preferences } from '../../controller/core'
import type { DockSize } from './tokens'
import { AlderTimetableGrid } from './AlderTimetableGrid'
import { AlderRadioConsole } from './AlderRadioConsole'

export type DockMode = 'split' | 'timetable' | 'radio'

export interface AlderBottomDockProps {
  s: SimState
  dockSize: DockSize
  setDockSize: (sz: DockSize) => void
  dockMode: DockMode
  setDockMode: (mode: DockMode) => void
  selected: string
  flight?: Aircraft
  channel: 'TWR' | 'ALL' | 'RAMP'
  setChannel: (ch: 'TWR' | 'ALL' | 'RAMP') => void
  transmitting?: Aircraft
  waitingCount: number
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  onSelectFlight: (id: string) => void
  onLocateFlight: (id: string) => void
  onCancelMovement?: (movementId: string) => void
  onNotify: (msg: string) => void
  onOpenCli: () => void
  onResetLayout: () => void
}

export function AlderBottomDock(props: AlderBottomDockProps) {
  const {
    s,
    dockSize,
    setDockSize,
    dockMode,
    setDockMode,
    selected,
    flight,
    channel,
    setChannel,
    transmitting,
    waitingCount,
    prefs,
    setPrefs,
    onSelectFlight,
    onLocateFlight,
    onCancelMovement,
    onNotify,
    onOpenCli,
    onResetLayout,
  } = props

  const showTimes = dockMode === 'split' || dockMode === 'timetable'
  const showRadio = dockMode === 'split' || dockMode === 'radio'

  return (
    <section className="v3-dock" aria-label="Timetable and radio dock">
      <div className="v3-dock-bar">
        <ButtonGroup className="v3-seg" aria-label="Bottom dock content">
          <Button type="button" togglable selected={dockMode === 'split'} onClick={() => setDockMode('split')}>
            Both
          </Button>
          <Button type="button" togglable selected={dockMode === 'timetable'} onClick={() => setDockMode('timetable')}>
            Timetable ({s.timetable?.length ?? 0})
          </Button>
          <Button type="button" togglable selected={dockMode === 'radio'} onClick={() => setDockMode('radio')}>
            Radio
          </Button>
        </ButtonGroup>

        <div className="v3-toolbar-grow" />

        <div className="v3-hide-narrow" style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
          <ButtonGroup className="v3-seg" aria-label="Dock height">
            {([['sm', 'S'], ['md', 'M'], ['lg', 'L']] as const).map(([sz, label]) => (
              <Button key={sz} type="button" togglable selected={dockSize === sz} onClick={() => setDockSize(sz)}>
                {label}
              </Button>
            ))}
          </ButtonGroup>
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            style={{ width: 26, height: 26 }}
            title="Reset layout"
            aria-label="Reset layout"
            onClick={onResetLayout}
          >
            <Icon name="expand" size={12} />
          </button>
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            style={{ width: 26, height: 26 }}
            title="Collapse bottom dock"
            aria-label="Collapse radio"
            onClick={() => setDockSize('hidden')}
          >
            <Icon name="close" size={12} />
          </button>
        </div>
      </div>

      <div className={'v3-dock-body' + (showTimes && showRadio ? '' : ' only-one')}>
        {showTimes && (
          <AlderTimetableGrid
            s={s}
            selectedFlightId={selected}
            onSelectFlight={onSelectFlight}
            onLocateFlight={onLocateFlight}
            onCancelMovement={onCancelMovement}
          />
        )}
        {showRadio && (
          <AlderRadioConsole
            s={s}
            selected={selected}
            flight={flight}
            channel={channel}
            setChannel={setChannel}
            transmitting={transmitting}
            waitingCount={waitingCount}
            prefs={prefs}
            setPrefs={setPrefs}
            onSelectFlight={onSelectFlight}
            onNotify={onNotify}
            onOpenCli={onOpenCli}
          />
        )}
      </div>
    </section>
  )
}
