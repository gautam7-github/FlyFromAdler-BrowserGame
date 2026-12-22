import React, { useEffect, useRef, useState } from 'react'
import { Button, ButtonGroup } from '@progress/kendo-react-buttons'
import { Slider } from '@progress/kendo-react-inputs'
import { getAirport } from '../../model/airports'
import type { Aircraft, SimState } from '../../model/types'
import { Icon, atisWord } from '../components/Chrome'
import { getPhase, time, type Preferences } from '../../controller/core'
import { getMasterVolume, setMasterVolume } from '../../controller/audio/audio'

export interface AlderRadioConsoleProps {
  s: SimState
  selected: string
  flight?: Aircraft
  channel: 'TWR' | 'ALL' | 'RAMP'
  setChannel: (ch: 'TWR' | 'ALL' | 'RAMP') => void
  transmitting?: Aircraft
  waitingCount: number
  prefs: Preferences
  setPrefs: (p: Preferences) => void
  onSelectFlight: (id: string) => void
  onNotify: (msg: string) => void
  onOpenCli: () => void
  onCollapse?: () => void
}

export function AlderRadioConsole(props: AlderRadioConsoleProps) {
  const {
    s,
    selected,
    flight,
    channel,
    setChannel,
    transmitting,
    waitingCount,
    prefs,
    setPrefs,
    onSelectFlight,
    onNotify,
    onOpenCli,
    onCollapse,
  } = props

  const logRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef(true)
  const [unseenCount, setUnseenCount] = useState(0)
  const prevLenRef = useRef(0)
  const [vol, setVol] = useState(() => Math.round(getMasterVolume() * 100))

  const rows = s.radio
    .filter(m => (m.channel === 'INTPH' ? channel !== 'TWR' && !!selected && m.aircraftId === selected : channel !== 'RAMP'))
    .slice(-80)

  const towerRecent = s.radio.findLast(m => m.channel === 'TWR')

  useEffect(() => {
    const el = logRef.current
    if (!el) return
    if (stickyRef.current) {
      el.scrollTop = el.scrollHeight
      setUnseenCount(0)
    } else if (rows.length > prevLenRef.current) {
      setUnseenCount(c => c + (rows.length - prevLenRef.current))
    }
    prevLenRef.current = rows.length
  }, [rows.length, channel, selected])

  const onVolumeChange = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)))
    setVol(clamped)
    setMasterVolume(clamped / 100)
    if (clamped > 0 && prefs.muted) setPrefs({ ...prefs, muted: false })
    if (clamped === 0 && !prefs.muted) setPrefs({ ...prefs, muted: true })
  }

  return (
    <section className="v3-radio-pane" aria-label="Radio / Communications">
      <div className="v3-radio-head">
        <Icon name="radio" size={13} />
        <strong>Radio</strong>
        <ButtonGroup className="v3-seg" aria-label="Radio filter">
          {(['TWR', 'ALL', 'RAMP'] as const).map(ch => (
            <Button
              key={ch}
              type="button"
              togglable
              selected={channel === ch}
              onClick={() => {
                stickyRef.current = true
                setUnseenCount(0)
                setChannel(ch)
              }}
            >
              {ch}
            </Button>
          ))}
        </ButtonGroup>
        <div className="v3-toolbar-grow" />
        <span className="v3-count v3-num">
          {channel === 'RAMP'
            ? flight?.callsign ?? 'Select'
            : s.vhfBusyUntil > s.time
              ? `TX${waitingCount ? ' · ' + waitingCount : ''}`
              : '118.505'}
        </span>
        {onCollapse && (
          <button
            type="button"
            className="v3-toolbar-icon-btn"
            style={{ width: 24, height: 24 }}
            aria-label="Hide radio panel"
            title="Collapse radio panel"
            onClick={onCollapse}
          >
            <Icon name="close" size={12} />
          </button>
        )}
      </div>

      <div
        ref={logRef}
        role="log"
        aria-label="Radio transcript"
        className="v3-radio-log"
        onScroll={e => {
          const el = e.currentTarget
          const atBottom = el.scrollHeight - el.clientHeight - el.scrollTop < 24
          stickyRef.current = atBottom
          if (atBottom && unseenCount > 0) setUnseenCount(0)
        }}
      >
        {rows.length === 0 ? (
          <p className="v3-radio-msg">
            {channel === 'RAMP' && !flight
              ? 'Select an aircraft for its headset channel.'
              : `${getAirport(s.airport).meta.towerCallsign} · Standby`}
          </p>
        ) : (
          rows.map((m, i) => {
            const liveSpeaker = s.aircraft.find(
              a => a.id === m.aircraftId && a.state !== 'HANDED_OFF' && a.callsign === m.from,
            )
            const msgCls =
              'v3-radio-msg' +
              (m.level === 'alert' ? ' alert' : m.level === 'warning' ? ' warning' : '') +
              (m.aircraftId && m.aircraftId === selected ? ' selected' : '')
            return (
              <p key={m.time + ':' + i} className={msgCls}>
                <time>{time((s.zulu - s.time + m.time + 86400) % 86400, true)}Z</time>
                {m.channel === 'INTPH' && <span>[INTPH]</span>}
                {liveSpeaker ? (
                  <button
                    type="button"
                    className="v3-radio-speaker"
                    title={'Select ' + liveSpeaker.callsign}
                    onClick={() => {
                      if (s.aircraft.some(a => a.id === liveSpeaker.id && a.state !== 'HANDED_OFF')) {
                        onSelectFlight(liveSpeaker.id)
                      } else {
                        onNotify('Flight no longer on frequency.')
                      }
                    }}
                  >
                    {m.from}
                  </button>
                ) : (
                  <strong>{m.from}</strong>
                )}
                <span>
                  {m.text.replace(
                    /\b([Ii]nformation) ([A-Z])(?=\.|,|$)/g,
                    (_, label: string, code: string) => `${label} ${atisWord(code)}`,
                  )}
                </span>
              </p>
            )
          })
        )}
      </div>

      {unseenCount > 0 && (
        <button
          type="button"
          className="v3-btn primary"
          style={{ margin: '0 8px 4px', alignSelf: 'flex-end', height: 24, fontSize: 11 }}
          onClick={() => {
            stickyRef.current = true
            setUnseenCount(0)
            if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
          }}
        >
          {unseenCount} new ↓
        </button>
      )}

      <footer className="v3-radio-foot">
        <span className="v3-num">{time(s.zulu % 86400, true)}Z</span>
        <button
          type="button"
          className="v3-toolbar-icon-btn"
          style={{ width: 26, height: 26 }}
          aria-label={prefs.muted ? 'Unmute radio' : 'Mute radio'}
          title={prefs.muted ? 'Unmute audio' : 'Mute audio'}
          onClick={() => setPrefs({ ...prefs, muted: !prefs.muted })}
        >
          <Icon name={prefs.muted ? 'muted' : 'sound'} size={13} />
        </button>
        <div className="v3-vol-wrap">
          <Slider
            min={0}
            max={100}
            step={5}
            value={prefs.muted ? 0 : vol}
            onChange={e => onVolumeChange(Number(e.value))}
            ariaLabel="Radio volume"
          />
        </div>
        <span className="v3-count" style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {transmitting?.radioStage
            ? `${transmitting.callsign} · ${getPhase(transmitting)}`
            : towerRecent
              ? `${towerRecent.from}`
              : 'Idle'}
        </span>
        <div className="v3-toolbar-grow" />
        <button
          type="button"
          className="v3-toolbar-icon-btn"
          style={{ width: 26, height: 26 }}
          aria-label="Open command CLI"
          title="Radio command bar (/)"
          onClick={onOpenCli}
        >
          <Icon name="keyboard" size={13} />
        </button>
      </footer>
    </section>
  )
}
