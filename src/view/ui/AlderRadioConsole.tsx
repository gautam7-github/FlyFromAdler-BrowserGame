import { useEffect, useRef, useState } from 'react'
import { Slider } from './primitives'
import type { Aircraft, SimState } from '../../model/types'
import { Icon, atisWord } from '../components/Chrome'
import { time, type Preferences } from '../../controller/core'
import { getMasterVolume, setMasterVolume } from '../../controller/audio/audio'
import { getAirport } from '../../model/airports/registry'
import { AlderSelect, type AlderSelectOption } from './AlderSelect'

type RadioChannel = 'TWR' | 'ALL' | 'RAMP'
const RADIO_CHANNEL_OPTIONS: readonly AlderSelectOption<RadioChannel>[] = [
  { value: 'TWR', label: 'TWR' },
  { value: 'ALL', label: 'ALL' },
  { value: 'RAMP', label: 'RAMP' },
]

const RADIO_PAGE_SIZE = 25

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
  docked?: boolean
}

export function AlderRadioConsole(props: AlderRadioConsoleProps) {
  const {
    s,
    selected,
    flight,
    channel,
    setChannel,
    waitingCount,
    prefs,
    setPrefs,
    onSelectFlight,
    onNotify,
    onOpenCli,
    docked = false,
  } = props

  const logRef = useRef<HTMLDivElement>(null)
  const stickyRef = useRef(true)
  const [unseenCount, setUnseenCount] = useState(0)
  const [visibleLimit, setVisibleLimit] = useState(RADIO_PAGE_SIZE)
  const prevLenRef = useRef(0)
  const [vol, setVol] = useState(() => Math.round(getMasterVolume() * 100))
  const [atisExpanded, setAtisExpanded] = useState(false)

  const matchingRows = s.radio.filter(
    m =>
      (m.channel === 'INTPH' ? channel !== 'TWR' && !!selected && m.aircraftId === selected : channel !== 'RAMP') &&
      m.from !== 'ATIS',
  )
  const hiddenEarlier = Math.max(0, matchingRows.length - visibleLimit)
  const rows = hiddenEarlier > 0 ? matchingRows.slice(hiddenEarlier) : matchingRows

  const rbCheckCount = s.aircraft.filter(a => a.state !== 'HANDED_OFF' && a.radioStage === 'READBACK_CHECK').length
  const activeRunways = s.runways.filter(r => r.active !== 'CLOSED').map(r => r.id).join('/') || 'Closed'
  const atisSummary = `ATIS ${s.weather.atis} ${activeRunways} ${Math.round(s.weather.windDir)}/${Math.round(s.weather.windSpeed)}`
  const latestAtis = s.radio.findLast(m => m.from === 'ATIS' && m.channel === 'TWR')
  const atisDetail = latestAtis?.text ?? `Information ${atisWord(s.weather.atis)} ${s.weather.metar}`

  useEffect(() => {
    const el = logRef.current
    if (!el) return
    if (stickyRef.current) {
      el.scrollTop = el.scrollHeight
      setUnseenCount(0)
    } else if (matchingRows.length > prevLenRef.current) {
      setUnseenCount(c => c + (matchingRows.length - prevLenRef.current))
    }
    prevLenRef.current = matchingRows.length
  }, [matchingRows.length, channel, selected])

  const onVolumeChange = (nextVal: number) => {
    const clamped = Math.max(0, Math.min(100, Math.round(nextVal)))
    setVol(clamped)
    setMasterVolume(clamped / 100)
    if (clamped > 0 && prefs.muted) setPrefs({ ...prefs, muted: false })
    if (clamped === 0 && !prefs.muted) setPrefs({ ...prefs, muted: true })
  }

  return (
    <section className={'v3-radio-pane' + (docked ? ' v3-radio-docked' : '')} aria-label="Radio">
      <div className="v3-radio-head">
        <strong className="v3-hide-narrow">Radio</strong>
        <AlderSelect<RadioChannel>
          className="v3-radio-channel"
          size="sm"
          ariaLabel="Radio filter"
          value={channel}
          options={RADIO_CHANNEL_OPTIONS}
          onChange={next => {
            stickyRef.current = true
            setUnseenCount(0)
            setVisibleLimit(RADIO_PAGE_SIZE)
            setChannel(next)
          }}
        />
        <span className="v3-count v3-num v3-radio-status">
          <Icon name="mic" size={12} />{' '}
          {channel === 'RAMP'
            ? flight?.callsign ?? 'No aircraft'
            : s.vhfBusyUntil > s.time
              ? waitingCount ? `TX ${waitingCount} Q` : 'TX'
              : ((getAirport(s.airport).meta as { towerFreq?: string }).towerFreq ?? '—')}
        </span>
        {rbCheckCount > 0 && (
          <span className="v3-pane-pill is-warn v3-num" title="Pending readback checks">
            <Icon name="alertTri" size={11} /> RB {rbCheckCount}
          </span>
        )}
        <div className="v3-toolbar-grow" />
        <button
          type="button"
          className="v3-toolbar-icon-btn"
          aria-label={prefs.muted ? 'Unmute radio' : 'Mute radio'}
          title={prefs.muted ? 'Unmute radio' : 'Mute radio'}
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
        <button
          type="button"
          className="v3-toolbar-icon-btn"
          aria-label="Open command bar"
          title="Open command bar (/)"
          onClick={onOpenCli}
        >
          <Icon name="keyboard" size={13} />
        </button>
      </div>

      <div className="v3-atis-bar">
        <button
          type="button"
          className="v3-atis-chip"
          aria-expanded={atisExpanded}
          title="Toggle ATIS broadcast text"
          onClick={() => setAtisExpanded(v => !v)}
        >
          <span className="v3-num">{atisSummary}</span>
          <span aria-hidden="true">{atisExpanded ? '▾' : '▸'}</span>
        </button>
        {atisExpanded && <p className="v3-atis-detail">{atisDetail}</p>}
      </div>

      {rows.length > 0 && (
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
          {hiddenEarlier > 0 && (
            <button
              type="button"
              className="v3-show-more"
              onClick={() => setVisibleLimit(n => n + RADIO_PAGE_SIZE)}
            >
              Show earlier ({hiddenEarlier})
            </button>
          )}
          {rows.map((m, i) => {
            const liveSpeaker = s.aircraft.find(
              a => a.id === m.aircraftId && a.state !== 'HANDED_OFF' && a.callsign === m.from,
            )
            const msgCls =
              'v3-radio-msg' +
              (m.level === 'alert' ? ' alert' : m.level === 'warning' ? ' warning' : '') +
              (m.aircraftId && m.aircraftId === selected ? ' selected' : '')
            return (
              <p key={m.time + ':' + (hiddenEarlier + i)} className={msgCls}>
                <time>{time((s.zulu - s.time + m.time + 86400) % 86400, true)}Z</time>
                {m.channel === 'INTPH' && <span>INTPH</span>}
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
          })}
        </div>
      )}

      {unseenCount > 0 && (
        <button
          type="button"
          className="v3-btn v3-show-more"
          onClick={() => {
            stickyRef.current = true
            setUnseenCount(0)
            if (logRef.current) logRef.current.scrollTop = logRef.current.scrollHeight
          }}
        >
          Jump to latest ({unseenCount} new)
        </button>
      )}
    </section>
  )
}
