import React, { useState } from 'react'
import type { Aircraft, SimState } from '../../model/types'
import { Icon, atisWord, type IconName } from './Chrome'
import { kt, nm, time, wind } from '../../controller/core'

export type WorkspaceStripKind = 'runways' | 'atis' | 'approach' | 'note' | 'cli'

export type WorkspaceStripItem = {
  id: string
  kind: WorkspaceStripKind
  note?: string
}

export const STRIP_CATALOG: {
  kind: WorkspaceStripKind
  title: string
  desc: string
  icon: IconName
}[] = [
  { kind: 'runways', title: 'Runways & Wind', desc: 'Live active runway status, headwind, crosswind, and wake timers', icon: 'airport' },
  { kind: 'atis', title: 'ATIS & Weather', desc: 'Current ATIS letter, QNH, visibility, and live METAR', icon: 'weather' },
  { kind: 'approach', title: 'Approach Watch', desc: 'Arrivals on final with distance, speed, and quick select', icon: 'radar' },
  { kind: 'note', title: 'Scratchpad', desc: 'Jot down reminders like hold restrictions or runway swaps', icon: 'strips' },
  { kind: 'cli', title: 'Quick Radio Bar', desc: 'Type fast clearances right here (e.g. KLM142 L08L)', icon: 'keyboard' },
]

export function AddStripPicker({
  onAdd,
  onClose,
}: {
  onAdd: (kind: WorkspaceStripKind) => void
  onClose: () => void
}) {
  return (
    <div className="ws-strip-picker" role="region" aria-label="Add workspace strip">
      <div className="ws-picker-head">
        <span>Add to Controller Workspace</span>
        <button type="button" className="ws-mini-icon" aria-label="Close strip picker" onClick={onClose}>
          <Icon name="close" size={12} />
        </button>
      </div>
      <div className="ws-picker-list">
        {STRIP_CATALOG.map(item => (
          <button
            key={item.kind}
            type="button"
            className="ws-picker-item"
            onClick={() => {
              onAdd(item.kind)
              onClose()
            }}
          >
            <Icon name={item.icon} size={14} />
            <div>
              <strong>{item.title}</strong>
              <small>{item.desc}</small>
            </div>
          </button>
        ))}
      </div>
    </div>
  )
}

export function WorkspaceStripStack({
  items,
  s,
  flight,
  choose,
  onRemove,
  onMove,
  onUpdateNote,
  onCommand,
}: {
  items: WorkspaceStripItem[]
  s: SimState
  flight?: Aircraft
  choose: (id: string) => void
  onRemove: (id: string) => void
  onMove: (id: string, dir: -1 | 1) => void
  onUpdateNote: (id: string, note: string) => void
  onCommand: (raw: string) => boolean
}) {
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({})
  const [cliText, setCliText] = useState<Record<string, string>>({})

  if (!items.length) return null

  const activeRunways = s.runways.filter(r => r.active !== 'CLOSED')
  const inbounds = s.aircraft
    .filter(a => a.kind === 'arrival' && a.z > 0 && a.state !== 'HANDED_OFF')
    .sort((a, b) => a.distance - b.distance)
    .slice(0, 4)

  return (
    <div className="ws-custom-stack" aria-label="Controller workspace strips">
      {items.map((item, idx) => {
        const meta = STRIP_CATALOG.find(c => c.kind === item.kind)!
        const isClosed = !!collapsed[item.id]
        return (
          <section key={item.id} className="panel ws-card ws-custom-strip" aria-label={meta.title}>
            <header className="ws-custom-head">
              <button
                type="button"
                className="ws-custom-toggle"
                aria-expanded={!isClosed}
                onClick={() => setCollapsed(prev => ({ ...prev, [item.id]: !prev[item.id] }))}
              >
                <Icon name={meta.icon} size={13} />
                <span>{meta.title}</span>
              </button>
              <div className="ws-custom-controls">
                {idx > 0 && (
                  <button type="button" className="ws-mini-icon" title="Move strip up" aria-label="Move strip up" onClick={() => onMove(item.id, -1)}>
                    ↑
                  </button>
                )}
                {idx < items.length - 1 && (
                  <button type="button" className="ws-mini-icon" title="Move strip down" aria-label="Move strip down" onClick={() => onMove(item.id, 1)}>
                    ↓
                  </button>
                )}
                <button type="button" className="ws-mini-icon" title="Remove strip" aria-label={'Remove ' + meta.title} onClick={() => onRemove(item.id)}>
                  <Icon name="close" size={12} />
                </button>
              </div>
            </header>

            {!isClosed && (
              <div className="ws-custom-body">
                {item.kind === 'runways' && (
                  <div className="ws-rwy-strip-list">
                    {activeRunways.map(r => {
                      const busy = r.status !== 'FREE' || r.wake > 0
                      return (
                        <div key={r.id} className={'ws-rwy-strip-row' + (busy ? ' busy' : '')}>
                          <div className="ws-rwy-strip-id">
                            <b>{r.id}</b>
                            <span>{r.active}</span>
                          </div>
                          <div className="ws-rwy-strip-wind">
                            <span>{r.headwind >= 0 ? 'HW' : 'TW'} {Math.abs(Math.round(r.headwind))}kt</span>
                            <span>XW {Math.abs(Math.round(r.crosswind))}kt</span>
                          </div>
                          <em className={'ws-rwy-pill ' + (busy ? 'amber' : 'emerald')}>
                            {r.wake > 0 ? 'WAKE ' + Math.ceil(r.wake) + 's' : r.status}
                          </em>
                        </div>
                      )
                    })}
                  </div>
                )}

                {item.kind === 'atis' && (
                  <div className="ws-atis-strip">
                    <div className="ws-atis-top">
                      <b>INFO {atisWord(s.weather.atis)}</b>
                      <span>QNH {Math.round(s.weather.pressure)} hPa</span>
                      <em className={'ws-rwy-pill ' + (s.weather.lvp ? 'amber' : 'emerald')}>
                        {s.weather.lvp ? 'LVP' : s.weather.vmc ? 'VMC' : 'IMC'}
                      </em>
                    </div>
                    <div className="ws-atis-meta">
                      <span>{wind(s.weather)}</span>
                      <span>VIS {Math.round(s.weather.visibility)}m · CEIL {Math.round(s.weather.ceiling)}ft</span>
                    </div>
                    <code className="ws-atis-metar">{s.weather.metar}</code>
                  </div>
                )}

                {item.kind === 'approach' && (
                  <div className="ws-approach-strip">
                    {inbounds.length === 0 ? (
                      <p className="ws-empty-strip">
                        {s.arrivalFeed?.nextAt != null
                          ? 'Next inbound in ' + Math.max(0, Math.ceil(s.arrivalFeed.nextAt - s.time)) + 's'
                          : 'No active arrivals on final.'}
                      </p>
                    ) : (
                      inbounds.map(a => (
                        <button
                          key={a.id}
                          type="button"
                          className={'ws-app-row' + (flight?.id === a.id ? ' active' : '')}
                          onClick={() => choose(a.id)}
                        >
                          <b>{a.callsign}</b>
                          <span>{a.runway}</span>
                          <span>{nm(a.distance)} NM</span>
                          <span>{kt(a.gs)} KT</span>
                        </button>
                      ))
                    )}
                  </div>
                )}

                {item.kind === 'note' && (
                  <textarea
                    className="ws-note-area"
                    rows={3}
                    aria-label="Controller operational note"
                    placeholder="Operational note (e.g. Hold Pier B arrivals at N2, 08L wet — expect X3 vacate)…"
                    value={item.note ?? ''}
                    onChange={e => onUpdateNote(item.id, e.target.value)}
                  />
                )}

                {item.kind === 'cli' && (
                  <form
                    className="ws-inline-cli"
                    onSubmit={e => {
                      e.preventDefault()
                      const raw = (cliText[item.id] ?? '').trim()
                      if (!raw) return
                      if (onCommand(raw)) setCliText(prev => ({ ...prev, [item.id]: '' }))
                    }}
                  >
                    <input
                      type="text"
                      aria-label="Workspace radio command"
                      placeholder={flight ? flight.callsign + ' L' + (flight.runway || '08L') + ' / HOLD / TAXI…' : 'KLM142 L08L / PUSH / LUAW'}
                      value={cliText[item.id] ?? ''}
                      onChange={e => setCliText(prev => ({ ...prev, [item.id]: e.target.value.toUpperCase() }))}
                    />
                    <button type="submit">TX</button>
                  </form>
                )}
              </div>
            )}
          </section>
        )
      })}
    </div>
  )
}
