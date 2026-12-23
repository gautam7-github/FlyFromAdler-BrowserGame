import React, { useState } from 'react'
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
  const curAltFt = Math.max(0, Math.round(flight.z / FT))
  const gsRad = runway ? glide(runway) : Math.tan((3 * Math.PI) / 180)
  const targetAltFt =
    flight.z > 0 && flight.distance > 0
      ? Math.round((flight.distance * gsRad + 50 * FT) / FT)
      : curAltFt
  const devFt = Math.max(-1200, Math.min(1200, curAltFt - targetAltFt))
  const pct = (alt: number) => 100 - Math.max(0, Math.min(100, (alt / maxAltFt) * 100))
  const curY = 12 + (pct(curAltFt) / 100) * 96
  const tgtY = 12 + (pct(Math.min(maxAltFt, targetAltFt)) / 100) * 96
  const onSlope = Math.abs(devFt) <= 250
  const ticks = [6000, 4500, 3000, 1500, 0]

  return (
    <svg
      className="v3-fc-glide"
      viewBox="0 0 112 120"
      role="img"
      aria-label={`Glideslope altitude ${curAltFt} ft vs target ${targetAltFt} ft`}
    >
      <defs>
        <linearGradient id="fc-gs-grad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="var(--accent-vermilion)" />
          <stop offset="50%" stopColor="var(--accent-amber)" />
          <stop offset="100%" stopColor="var(--accent-emerald)" />
        </linearGradient>
      </defs>
      {ticks.map(t => {
        const y = 12 + (pct(t) / 100) * 96
        return (
          <g key={t}>
            <text x="24" y={y + 3} textAnchor="end" fontSize="8" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
              {t === 0 ? '0' : `${t / 1000}K`}
            </text>
            <line x1="27" x2="31" y1={y} y2={y} stroke="var(--border-hairline)" strokeWidth="1" />
          </g>
        )
      })}
      {/* Deviation spectrum bar */}
      <rect x="33" y="12" width="6" height="96" rx="2" fill="url(#fc-gs-grad)" />
      {/* Target glide cone */}
      <line x1="42" y1={tgtY} x2="106" y2={Math.max(12, tgtY - 18)} stroke="var(--ink-tertiary)" strokeWidth="1" strokeDasharray="3 2" />
      <line x1="42" y1={tgtY} x2="106" y2={Math.min(108, tgtY + 18)} stroke="var(--ink-tertiary)" strokeWidth="1" strokeDasharray="3 2" />
      <line x1="42" y1={tgtY} x2="106" y2={tgtY} stroke="var(--accent-emerald)" strokeWidth="1.3" strokeDasharray="4 2" />
      {/* Active runway chip positioned clear of altitude ticks */}
      <rect x="78" y={Math.min(101, Math.max(8, tgtY - 19))} width="28" height="13" rx="2" fill="var(--ink-primary)" />
      <text x="92" y={Math.min(110, Math.max(17, tgtY - 10))} textAnchor="middle" fontSize="7.5" fontWeight="800" fill="var(--bg-surface)" fontFamily="var(--font-mono)">
        {runway?.id || 'RWY'}
      </text>
      {/* Live aircraft diamond marker */}
      <polygon
        points={`43,${curY - 4.5} 47.5,${curY} 43,${curY + 4.5} 38.5,${curY}`}
        fill={onSlope ? 'var(--accent-emerald)' : 'var(--accent-amber)'}
        stroke="var(--ink-primary)"
        strokeWidth="0.9"
      />
      {/* Deviation readout pill so dashed glide line never strikes through text */}
      <rect x="49" y={Math.min(102, Math.max(6, curY - 15))} width="31" height="11" rx="2" fill="var(--bg-surface)" stroke="var(--border-hairline)" strokeWidth="0.7" />
      <text x="64.5" y={Math.min(110, Math.max(14, curY - 7))} textAnchor="middle" fontSize="7" fontWeight="700" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
        {devFt >= 0 ? `+${devFt}` : devFt} ft
      </text>
    </svg>
  )
}

export function SectorRadarInset({
  s,
  flight,
  runway,
}: {
  s: SimState
  flight: Aircraft
  runway?: Runway
}) {
  const cx = 74
  const cy = 60
  const distNm = flight.z > 0 && flight.distance > 0 ? flight.distance / NM : 0
  const maxNm = distNm > 20 ? 30 : distNm > 11 ? 20 : 12
  const rPx = 50
  const pxPerM = rPx / (maxNm * NM)
  const origin = runway?.threshold ?? { x: 0, y: 0 }
  const hdg = runway?.heading ?? 0

  const mapPt = (x: number, y: number) => {
    const dx = x - origin.x
    const dy = y - origin.y
    const along = dx * Math.sin(hdg) + dy * Math.cos(hdg)
    const cross = dx * Math.cos(hdg) - dy * Math.sin(hdg)
    // Flip cross so North/right-of-26R stays UP, matching the main airfield map
    const sx = cx - Math.max(-rPx, Math.min(rPx, along * pxPerM))
    const sy = cy - Math.max(-rPx, Math.min(rPx, cross * pxPerM))
    return { x: sx, y: sy }
  }

  const selPt = mapPt(flight.x, flight.y)
  const others = s.aircraft.filter(b => b.id !== flight.id && b.state !== 'HANDED_OFF' && b.z > 0)

  return (
    <svg
      className="v3-fc-radar"
      viewBox="0 0 148 120"
      role="img"
      aria-label={`Approach sector radar for ${flight.callsign}`}
    >
      {/* Concentric range rings */}
      {[1, 0.66, 0.33].map(f => (
        <circle key={f} cx={cx} cy={cy} r={rPx * f} fill="none" stroke="var(--border-hairline)" strokeWidth="1" />
      ))}
      <line x1={cx - rPx} x2={cx + rPx} y1={cy} y2={cy} stroke="var(--border-hairline)" strokeWidth="0.9" />
      <line x1={cx} x2={cx} y1={cy - rPx} y2={cy + rPx} stroke="var(--border-hairline)" strokeWidth="0.9" />
      {/* Final approach centerline */}
      <line x1={cx - 12} x2={cx + rPx} y1={cy} y2={cy} stroke="var(--accent-emerald)" strokeWidth="1.2" strokeDasharray="3 2" />
      {/* Runway stub */}
      <rect x={cx - 38} y={cy - 4} width="26" height="8" rx="1" fill="var(--bg-surface-sunken)" stroke="var(--ink-secondary)" strokeWidth="0.9" />
      <text x={cx - 25} y={cy + 2.5} textAnchor="middle" fontSize="6.5" fontWeight="800" fill="var(--ink-primary)" fontFamily="var(--font-mono)">
        {runway?.id || 'RWY'}
      </text>
      <text x={cx - rPx + 2} y={cy + 20} fontSize="7" fill="var(--ink-tertiary)" fontFamily="var(--font-mono)">
        {maxNm} NM
      </text>
      {/* Other airborne contacts */}
      {others.map(b => {
        const pt = mapPt(b.x, b.y)
        return <circle key={b.id} cx={pt.x} cy={pt.y} r="2.2" fill="var(--ink-tertiary)" />
      })}
      {/* Selected aircraft contact */}
      <circle cx={selPt.x} cy={selPt.y} r="5.5" fill="var(--accent-amber-tint)" stroke="var(--accent-amber)" strokeWidth="1.2" />
      <polygon
        points={`${selPt.x - 4},${selPt.y} ${selPt.x + 3.5},${selPt.y - 3} ${selPt.x + 2},${selPt.y} ${selPt.x + 3.5},${selPt.y + 3}`}
        fill="var(--ink-primary)"
      />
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
    <form className="v3-fc-cli" onSubmit={submit} aria-label="Inline flight command terminal">
      <input
        type="text"
        value={cmd}
        onChange={e => {
          setCmd(e.target.value)
          if (err) setErr('')
        }}
        placeholder="Enter Command… (e.g. SPD 180, LAND, GA)"
        aria-label="Enter command"
      />
      <button type="submit" title="Transmit command" aria-label="Transmit command">
        ↗
      </button>
      {err && <span className="v3-fc-cli-err" role="alert">{err}</span>}
    </form>
  )
}
