import React, { useId, useState } from 'react'
import type { Aircraft, Action, Runway, SimState } from '../../model/types'
import { FT, NM, glide } from '../../model/flight/physics'
import { parseCommand } from '../../controller/core'

export function GlideSlopeIndicator({
  flight,
  runway,
}: {
  flight: Aircraft
  runway?: Runway
}) {
  const maxAltFt = 6000
  const maxDistNm = 20
  const curAltFt = Math.max(0, Math.round(flight.z / FT))
  const curDistNm = flight.z > 0 && flight.distance > 0 ? Math.min(maxDistNm, flight.distance / NM) : 0
  const gsRad = runway ? glide(runway) : Math.tan((3 * Math.PI) / 180)
  const targetAltFt = Math.round(((curDistNm * NM) * gsRad + 50 * FT) / FT)
  const devFt = curAltFt - targetAltFt
  const onSlope = Math.abs(devFt) <= 250

  // Plot frame: X = 20 NM (left) -> 0 NM / TDZ (right), Y = 6K (top) -> 0 (bottom)
  const x0 = 26
  const x1 = 160
  const y0 = 14
  const y1 = 96
  const pxX = (distNm: number) => x1 - (Math.max(0, Math.min(maxDistNm, distNm)) / maxDistNm) * (x1 - x0)
  const pxY = (altFt: number) => y1 - (Math.max(0, Math.min(maxAltFt, altFt)) / maxAltFt) * (y1 - y0)

  const gsStartAlt = Math.min(maxAltFt, Math.round((maxDistNm * NM * gsRad + 50 * FT) / FT))
  const gsX0 = pxX(maxDistNm)
  const gsY0 = pxY(gsStartAlt)
  const tdX = pxX(0)
  const tdY = pxY(50)
  const acX = pxX(curDistNm)
  const acY = pxY(curAltFt)
  const pillX = Math.max(x0, Math.min(x1 - 44, acX - 22))
  const pillY = Math.max(4, acY - 19)
  const altTicks = [0, 1500, 3000, 4500, 6000]
  const distTicks = [20, 10, 0]
  const showPoint = flight.z > 0 || flight.distance > 0

  return (
    <svg
      className="v3-fc-profile"
      viewBox="0 0 170 116"
      role="img"
      aria-label={`Glideslope profile ${curAltFt} ft at ${curDistNm.toFixed(1)} NM`}
    >
      {altTicks.map(t => {
        const y = pxY(t)
        return (
          <g key={t}>
            <line x1={x0} x2={x1} y1={y} y2={y} stroke="var(--border-hairline)" strokeWidth="0.7" />
            <text x={x0 - 4} y={y + 2.5} textAnchor="end" fontSize="7.5" fill="var(--ink-secondary)" fontFamily="var(--font-sans)">
              {t === 0 ? '0' : `${t / 1000}K`}
            </text>
          </g>
        )
      })}
      {distTicks.map(d => {
        const x = pxX(d)
        return (
          <g key={d}>
            <line x1={x} x2={x} y1={y0} y2={y1} stroke="var(--border-hairline)" strokeWidth="0.7" strokeDasharray={d === 0 ? undefined : '2 2'} />
            <text x={x} y={y1 + 11} textAnchor={d === 0 ? 'end' : d === 20 ? 'start' : 'middle'} fontSize="7.5" fill="var(--ink-secondary)" fontFamily="var(--font-sans)">
              {d === 0 ? 'TDZ' : `${d} NM`}
            </text>
          </g>
        )
      })}
      {/* 3.0° approach slope */}
      <polygon points={`${gsX0},${gsY0} ${tdX},${tdY} ${tdX},${y1} ${gsX0},${y1}`} fill="var(--accent-emerald-tint)" opacity="0.45" />
      <line x1={gsX0} y1={gsY0} x2={tdX} y2={tdY} stroke="var(--accent-emerald)" strokeWidth="1.6" />
      <text x={(gsX0 + tdX) / 2 + 8} y={(gsY0 + tdY) / 2 - 4} fontSize="7.5" fontWeight="600" fill="var(--accent-emerald)" fontFamily="var(--font-sans)">
        3.0°
      </text>
      {/* Square runway threshold bar */}
      <rect x={tdX - 10} y={y1 - 2} width="11" height="4" rx="0" fill="var(--ink-primary)" />
      {/* Square live aircraft marker (always shown for isolated points) */}
      {showPoint && (
        <>
          <line x1={acX} y1={acY} x2={acX} y2={y1} stroke={onSlope ? 'var(--accent-emerald)' : 'var(--ink-tertiary)'} strokeWidth="0.9" strokeDasharray="2 2" />
          <rect
            x={acX - 3.5}
            y={acY - 3.5}
            width="7"
            height="7"
            rx="0"
            fill={onSlope ? 'var(--accent-emerald)' : 'var(--accent-amber)'}
            stroke="var(--ink-primary)"
            strokeWidth="1"
          />
          <rect x={pillX} y={pillY} width="44" height="13" rx="0" fill="var(--ink-primary)" />
          <text x={pillX + 22} y={pillY + 9} textAnchor="middle" fontSize="7.5" fontWeight="600" fill="var(--bg-surface)" fontFamily="var(--font-sans)">
            {curAltFt.toLocaleString()} ft
          </text>
        </>
      )}
    </svg>
  )
}

export function InlineCommandInput({
  s,
  flight,
  onIssue,
  onOpenCli,
}: {
  s: SimState
  flight: Aircraft
  onIssue: (a: Action, arg?: string | number) => void
  onOpenCli: () => void
}) {
  const inputId = useId()
  const [cmd, setCmd] = useState('')
  const [err, setErr] = useState('')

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
    <form className="v3-fc-cli" onSubmit={submit} aria-label="Command terminal">
      <label htmlFor={inputId} className="v3-fc-cli-lbl">Command</label>
      <input
        id={inputId}
        type="text"
        value={cmd}
        onChange={e => {
          setCmd(e.target.value)
          if (err) setErr('')
        }}
        placeholder="Command"
      />
      <button type="submit" className="v3-btn" aria-label="Send command">
        Send
      </button>
      {err && <span className="v3-fc-cli-err" role="alert">{err}</span>}
    </form>
  )
}
