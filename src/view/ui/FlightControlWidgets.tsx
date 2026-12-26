import React, { useId, useState } from 'react'
import type { Aircraft, Action, Runway, SimState } from '../../model/types'
import { FT, NM, glide } from '../../model/flight/physics'
import { completeCommand, parseCommand } from '../../controller/core'

export interface CommandChip {
  label: string
  cmd: string
  active?: boolean
}

export function GlideSlopeIndicator({
  flight,
  runway,
  traffic = [],
  isHeli = false,
  queueRanks,
}: {
  flight: Aircraft
  runway?: Runway
  traffic?: readonly Aircraft[]
  isHeli?: boolean
  queueRanks?: ReadonlyMap<string, number>
}) {
  const maxAltFt = 6000
  const maxDistNm = 20
  const curAltFt = Math.max(0, Math.round(flight.z / FT))
  const rawDistNm = flight.z > 0 && flight.distance > 0 ? flight.distance / NM : 0
  const curDistNm = Math.min(maxDistNm, rawDistNm)
  const gsRad = runway ? glide(runway) : Math.tan((3 * Math.PI) / 180)
  const targetAltFt = Math.round((rawDistNm * NM * gsRad + 50 * FT) / FT)
  const devFt = curAltFt - targetAltFt
  const onSlope = Math.abs(devFt) <= 250
  const devText = isHeli
    ? 'VFR helipad'
    : !flight.runway
      ? 'Awaiting runway'
      : onSlope
        ? 'On GS'
        : `${devFt > 0 ? '+' : '−'}${Math.abs(devFt).toLocaleString()} ft ${devFt > 0 ? 'high' : 'low'}`

  // Full-width responsive plot frame: X = 20 NM (left) -> 0 NM / TDZ (right), Y = 6,000 ft (top) -> 0 (bottom)
  const x0 = 46
  const x1 = 406
  const y0 = 16
  const y1 = 100
  const pxX = (distNm: number) => x1 - (Math.max(0, Math.min(maxDistNm, distNm)) / maxDistNm) * (x1 - x0)
  const pxY = (altFt: number) => y1 - (Math.max(0, Math.min(maxAltFt, altFt)) / maxAltFt) * (y1 - y0)

  const gsStartAlt = Math.min(maxAltFt, Math.round((maxDistNm * NM * gsRad + 50 * FT) / FT))
  const gsX0 = pxX(maxDistNm)
  const gsY0 = pxY(gsStartAlt)
  const tdX = pxX(0)
  const tdY = pxY(50)
  const acX = pxX(curDistNm)
  const acY = pxY(curAltFt)
  const altTicks = [0, 1500, 3000, 4500, 6000]
  const distTicks = [20, 15, 10, 5, 0]
  const showPoint = flight.z > 0 || flight.distance > 0

  // Same-runway inbound traffic plotted as hollow square Rule C5 ghost markers with NM spacing.
  const peers = isHeli || !flight.runway
    ? []
    : traffic
        .filter(
          a =>
            a.id !== flight.id &&
            a.kind === 'arrival' &&
            a.z > 0 &&
            a.distance > 0 &&
            a.distance <= maxDistNm * NM &&
            (a.state === 'APPROACH' || a.state === 'FINAL') &&
            a.runway === flight.runway,
        )
        .sort((a, b) => a.distance - b.distance)

  return (
    <div className="v3-gs-wrap">
      <div className="v3-gs-head">
        <span className="v3-gs-title">
          {isHeli ? 'VFR helipad approach' : !flight.runway ? 'Awaiting runway' : '3.0° GS profile'}
        </span>
        {showPoint && (
          <span className={'v3-gs-dev ' + (isHeli || (!!flight.runway && onSlope) ? 'ok' : 'warn')}>
            {devText}
          </span>
        )}
      </div>
      <svg
        className="v3-fc-profile v3-fc-profile-wide"
        viewBox="0 0 420 120"
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label={
          isHeli
            ? `Helipad descent ${curAltFt} ft at ${curDistNm.toFixed(1)} NM`
            : `Glideslope profile ${curAltFt} ft at ${curDistNm.toFixed(1)} NM (${devText})`
        }
      >
        {altTicks.map(t => {
          const y = pxY(t)
          return (
            <g key={t}>
              <line x1={x0} x2={x1} y1={y} y2={y} stroke="var(--border-hairline)" strokeWidth="0.7" />
              <text
                x={x0 - 6}
                y={y + 3}
                textAnchor="end"
                fontSize="8.5"
                fill="var(--ink-secondary)"
                fontFamily="var(--font-sans)"
              >
                {t === 0 ? '0 ft' : `${t.toLocaleString()} ft`}
              </text>
            </g>
          )
        })}
        {distTicks.map(d => {
          const x = pxX(d)
          return (
            <g key={d}>
              <line
                x1={x}
                x2={x}
                y1={y0}
                y2={y1}
                stroke="var(--border-hairline)"
                strokeWidth="0.7"
                strokeDasharray={d === 0 ? undefined : '2 3'}
              />
              <text
                x={x}
                y={y1 + 13}
                textAnchor={d === 0 ? 'end' : d === 20 ? 'start' : 'middle'}
                fontSize="8.5"
                fill="var(--ink-secondary)"
                fontFamily="var(--font-sans)"
              >
                {d === 0 ? (isHeli ? 'Pad' : 'TDZ') : `${d} NM`}
              </text>
            </g>
          )
        })}
        {!isHeli && !!flight.runway && (
          <>
            <polygon
              points={`${gsX0},${gsY0} ${tdX},${tdY} ${tdX},${y1} ${gsX0},${y1}`}
              fill="var(--accent-emerald-tint)"
              opacity="0.4"
            />
            <line x1={gsX0} y1={gsY0} x2={tdX} y2={tdY} stroke="var(--accent-emerald)" strokeWidth="1.6" />
          </>
        )}
        <rect x={tdX - 12} y={y1 - 2} width="12" height="4" rx="0" fill="var(--ink-primary)" />

        {/* Preceding & following same-runway inbound traffic markers (Rule C5 square marks) */}
        {peers.map(p => {
          const pDist = p.distance / NM
          const pAlt = Math.max(0, p.z / FT)
          const px = pxX(pDist)
          const py = pxY(pAlt)
          const gapNm = (p.distance - flight.distance) / NM
          const gapText = `${gapNm >= 0 ? '+' : '−'}${Math.abs(gapNm).toFixed(1)} NM`
          return (
            <g key={p.id}>
              <rect
                x={px - 3}
                y={py - 3}
                width="6"
                height="6"
                rx="0"
                fill="var(--bg-surface)"
                stroke="var(--ink-secondary)"
                strokeWidth="1.2"
              />
              <text
                x={Math.max(x0 + 28, Math.min(x1 - 28, px))}
                y={Math.max(10, py - 6)}
                textAnchor="middle"
                fontSize="7.5"
                fill="var(--ink-secondary)"
                fontFamily="var(--font-mono)"
              >
                {queueRanks?.get(p.id) ? `#${queueRanks.get(p.id)} ` : ''}{p.callsign} {gapText}
              </text>
            </g>
          )
        })}

        {showPoint && (
          <>
            <line
              x1={acX}
              y1={acY}
              x2={acX}
              y2={y1}
              stroke={isHeli || onSlope ? 'var(--accent-emerald)' : 'var(--accent-amber)'}
              strokeWidth="0.9"
              strokeDasharray="2 2"
            />
            <rect
              x={acX - 4}
              y={acY - 4}
              width="8"
              height="8"
              rx="0"
              fill={isHeli || onSlope ? 'var(--accent-emerald)' : 'var(--accent-amber)'}
              stroke="var(--ink-primary)"
              strokeWidth="1"
            />
          </>
        )}
      </svg>
    </div>
  )
}

export function InlineCommandInput({
  s,
  flight,
  actions = [],
  choices = [],
  stands = [],
  chips = [],
  onIssue,
  onOpenCli,
}: {
  s: SimState
  flight: Aircraft
  actions?: Action[]
  choices?: string[]
  stands?: string[]
  chips?: readonly CommandChip[]
  onIssue: (a: Action, arg?: string | number) => void
  onOpenCli: () => void
}) {
  const inputId = useId()
  const [cmd, setCmd] = useState('')
  const [err, setErr] = useState('')

  const suggestion = cmd.trim()
    ? completeCommand(cmd, s.aircraft, flight, () => actions, () => choices, [], stands)
    : ''

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    const raw = cmd.trim()
    if (!raw) {
      onOpenCli()
      return
    }
    const parsed = parseCommand(raw, s.aircraft, flight)
    if ('error' in parsed) {
      setErr(parsed.error)
      return
    }
    setErr('')
    onIssue(parsed.action, parsed.arg)
    setCmd('')
  }

  return (
    <div className="v3-fc-cli-wrap">
      {chips.length > 0 && (
        <div className="v3-fc-cli-chips" aria-label="Command presets">
          {chips.map(ch => (
            <button
              key={ch.label}
              type="button"
              className={'v3-fc-cli-chip' + (ch.active ? ' active' : '')}
              aria-pressed={ch.active ? true : undefined}
              onClick={() => {
                const parsed = parseCommand(ch.cmd, s.aircraft, flight)
                if ('error' in parsed) {
                  setErr(parsed.error)
                  return
                }
                setErr('')
                onIssue(parsed.action, parsed.arg)
              }}
            >
              {ch.label}
            </button>
          ))}
        </div>
      )}
      <form className="v3-fc-cli" onSubmit={submit} aria-label="Command console">
        <label htmlFor={inputId} className="v3-fc-cli-lbl">Command</label>
        <input
          id={inputId}
          type="text"
          value={cmd}
          onChange={e => {
            setCmd(e.target.value)
            if (err) setErr('')
          }}
          onKeyDown={e => {
            if (e.key === 'Tab' && suggestion && suggestion !== cmd) {
              e.preventDefault()
              setCmd(suggestion)
            }
          }}
          placeholder='Type command: "spd 180", "alt 2000", "c2l", "ga"…'
        />
        <button type="submit" className="v3-btn v3-fc-send-btn" aria-label="Send command">
          Send ↵
        </button>
      </form>
      {suggestion && suggestion !== cmd && (
        <div className="v3-fc-cli-hint">Tab completes: <code>{suggestion}</code></div>
      )}
      {err && <span className="v3-fc-cli-err" role="alert">{err}</span>}
    </div>
  )
}
