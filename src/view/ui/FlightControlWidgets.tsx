import React, { useState } from 'react'
import type { Aircraft, Action, Runway, SimState } from '../../model/types'
import type { FlightTrace } from '../../model/engines/flight-trace-engine'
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

  return (
    <svg
      className="v3-fc-profile"
      viewBox="0 0 170 116"
      role="img"
      aria-label={`Glideslope profile ${curAltFt} ft at ${curDistNm.toFixed(1)} NM`}
    >
      {/* Subtle horizontal & vertical grid */}
      {altTicks.map(t => {
        const y = pxY(t)
        return (
          <g key={t}>
            <line x1={x0} x2={x1} y1={y} y2={y} stroke="var(--border-hairline)" strokeWidth="0.7" />
            <text x={x0 - 4} y={y + 2.5} textAnchor="end" fontSize="7.5" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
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
            <text x={x} y={y1 + 11} textAnchor={d === 0 ? 'end' : d === 20 ? 'start' : 'middle'} fontSize="7.5" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
              {d === 0 ? 'TDZ' : `${d} NM`}
            </text>
          </g>
        )
      })}
      {/* 3.0° shaded approach wedge & centerline */}
      <polygon points={`${gsX0},${gsY0} ${tdX},${tdY} ${tdX},${y1} ${gsX0},${y1}`} fill="var(--accent-emerald-tint)" opacity="0.55" />
      <line x1={gsX0} y1={gsY0} x2={tdX} y2={tdY} stroke="var(--accent-emerald)" strokeWidth="1.6" />
      <text x={(gsX0 + tdX) / 2 + 8} y={(gsY0 + tdY) / 2 - 4} fontSize="7.5" fontWeight="700" fill="var(--accent-emerald)" fontFamily="var(--font-mono)">
        3.0°
      </text>
      {/* Runway threshold bar */}
      <rect x={tdX - 10} y={y1 - 2} width="11" height="4" rx="1" fill="var(--ink-primary)" />
      {/* Live aircraft marker & vertical drop */}
      {flight.z > 0 && (
        <>
          <line x1={acX} y1={acY} x2={acX} y2={y1} stroke={onSlope ? 'var(--accent-emerald)' : 'var(--ink-tertiary)'} strokeWidth="0.9" strokeDasharray="2 2" />
          <circle cx={acX} cy={acY} r="3.8" fill={onSlope ? 'var(--accent-emerald)' : 'var(--accent-amber)'} stroke="var(--ink-primary)" strokeWidth="1" />
          <rect x={pillX} y={pillY} width="44" height="13" rx="2" fill="var(--ink-primary)" />
          <text x={pillX + 22} y={pillY + 9} textAnchor="middle" fontSize="7.5" fontWeight="700" fill="var(--bg-surface)" fontFamily="var(--font-mono)">
            {curAltFt.toLocaleString()} ft
          </text>
        </>
      )}
    </svg>
  )
}

export function SectorRadarInset({
  s,
  flight,
  trace,
  runway,
  phaseLabel,
  elapsedText,
  freqText,
  hdgDeg,
  altFt,
  spdKt,
  gsKt,
  activeRwy,
}: {
  s: SimState
  flight: Aircraft
  trace?: FlightTrace
  runway?: Runway
  phaseLabel: string
  elapsedText: string
  freqText: string
  hdgDeg: number
  altFt: number
  spdKt: number
  gsKt: number
  activeRwy: string
}) {
  const [manualRangeNm, setManualRangeNm] = useState<number | null>(null)
  const w = 440
  const h = 152
  const cx = 192
  const cy = 84
  const rPx = 68
  const defaultOrigin = runway?.threshold ?? { x: 0, y: 0 }
  const hdg = runway?.heading ?? 0
  const RANGE_STOPS = [1, 2, 4, 8, 12, 20, 30, 45]

  // Prefer full persistent trace from FIRST CONTACT; fall back to short engine history if unavailable.
  const samples = trace?.samples
  const rawTrail = samples && samples.length > 0 ? samples : flight.history ?? []
  let maxDistM = flight.z > 0 && flight.distance > 0 ? flight.distance : 0
  for (let i = 0; i < rawTrail.length; i++) {
    const d = Math.hypot(rawTrail[i].x - defaultOrigin.x, rawTrail[i].y - defaultOrigin.y)
    if (d > maxDistM) maxDistM = d
  }
  const autoNm = maxDistM / NM > 30 ? 45 : maxDistM / NM > 22 ? 30 : maxDistM / NM > 12 ? 20 : maxDistM / NM > 4 ? 12 : 4
  const maxNm = manualRangeNm ?? autoNm
  const origin = manualRangeNm !== null && manualRangeNm <= 4 ? { x: flight.x, y: flight.y } : defaultOrigin
  const pxPerM = rPx / (maxNm * NM)

  const stepZoom = (delta: number) => {
    const cur = manualRangeNm ?? autoNm
    let idx = RANGE_STOPS.findIndex(v => v >= cur)
    if (idx < 0) idx = RANGE_STOPS.length - 1
    const nextIdx = Math.max(0, Math.min(RANGE_STOPS.length - 1, idx + delta))
    setManualRangeNm(RANGE_STOPS[nextIdx])
  }

  const mapPt = (x: number, y: number) => {
    const dx = x - origin.x
    const dy = y - origin.y
    const along = dx * Math.sin(hdg) + dy * Math.cos(hdg)
    const cross = dx * Math.cos(hdg) - dy * Math.sin(hdg)
    return {
      x: cx - along * pxPerM,
      y: cy - cross * pxPerM,
    }
  }

  const selPt = mapPt(flight.x, flight.y)
  const clamp = (p: { x: number; y: number }) => ({
    x: Math.max(18, Math.min(w - 18, p.x)),
    y: Math.max(18, Math.min(h - 14, p.y)),
  })
  const ac = clamp(selPt)
  const trailPts = rawTrail
    .map(pt => clamp(mapPt(pt.x, pt.y)))
    .concat([ac])
  const trailStr = trailPts.map(p => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ')
  const firstPt = rawTrail.length > 0 ? trailPts[0] : null
  const firstDistNm = rawTrail.length > 0 ? Math.hypot(rawTrail[0].x - origin.x, rawTrail[0].y - origin.y) / NM : 0
  const showFirstLabel = !!firstPt && Math.hypot(firstPt.x - ac.x, firstPt.y - ac.y) > 22
  const phasePts =
    samples && samples.length > 2
      ? samples
          .slice(1, -1)
          .filter(pt => pt.isPhaseChange)
          .map(pt => clamp(mapPt(pt.x, pt.y)))
      : []
  const others = s.aircraft.filter(b => b.id !== flight.id && b.state !== 'HANDED_OFF' && b.z > 0)

  // Heading leader vector matching map screen orientation
  const leaderAngle = Math.atan2(
    Math.sin(flight.heading) * Math.sin(hdg) + Math.cos(flight.heading) * Math.cos(hdg),
    Math.sin(flight.heading) * Math.cos(hdg) - Math.cos(flight.heading) * Math.sin(hdg),
  )
  const lx = ac.x - Math.sin(leaderAngle) * 18
  const ly = ac.y - Math.cos(leaderAngle) * 18
  const distNmText = flight.z > 0 && flight.distance > 0 ? `${(flight.distance / NM).toFixed(1)} NM` : flight.stand || 'GND'

  return (
    <div className="v3-radar-shell">
      <div
        className="v3-radar-canvas-wrap"
        onWheel={e => {
          e.preventDefault()
          stepZoom(e.deltaY > 0 ? 1 : -1)
        }}
      >
        <div className="v3-radar-overlay-head">
          <strong>RADAR VIEW — {flight.callsign} TRACE</strong>
          <span className="v3-num">
            {phaseLabel} · {distNmText}
          </span>
        </div>
        <div className="v3-radar-zoom" role="group" aria-label="Radar trace zoom">
          <button type="button" title="Zoom in (wheel up)" aria-label="Zoom in radar" onClick={() => stepZoom(-1)}>+</button>
          <button
            type="button"
            className={manualRangeNm === null ? 'active' : ''}
            title="Auto-fit full flight trace"
            onClick={() => setManualRangeNm(null)}
          >
            {maxNm}NM
          </button>
          <button type="button" title="Zoom out (wheel down)" aria-label="Zoom out radar" onClick={() => stepZoom(1)}>−</button>
        </div>
        <svg
          className="v3-radar-svg"
          viewBox={`0 0 ${w} ${h}`}
          preserveAspectRatio="xMidYMid meet"
          role="img"
          aria-label={`Live radar trace for ${flight.callsign}`}
        >
          {/* Range rings */}
          {[1, 0.66, 0.33].map(f => (
            <circle key={f} cx={cx} cy={cy} r={rPx * f} fill="none" stroke="rgba(116,184,178,0.22)" strokeWidth="0.9" />
          ))}
          <line x1={cx - rPx - 24} x2={cx + rPx + 42} y1={cy} y2={cy} stroke="rgba(116,184,178,0.16)" strokeWidth="0.8" />
          <line x1={cx} x2={cx} y1={10} y2={h - 6} stroke="rgba(116,184,178,0.16)" strokeWidth="0.8" />
          {/* Final approach centerline */}
          <line x1={cx - 8} x2={cx + rPx + 42} y1={cy} y2={cy} stroke="#4CE0A3" strokeWidth="1" strokeDasharray="3 3" opacity="0.7" />
          {/* Runway stub */}
          <rect x={cx - 26} y={cy - 2.5} width="26" height="5" rx="1" fill="#D5ECE8" />
          <text x={cx - 13} y={cy - 5} textAnchor="middle" fontSize="6.5" fontWeight="700" fill="#B8D8D4" fontFamily="var(--font-mono)">
            {runway?.id || 'RWY'}
          </text>
          <text x={cx + rPx + 4} y={cy - 4} fontSize="7" fill="#7EA6A8" fontFamily="var(--font-mono)">
            {maxNm} NM
          </text>
          <text x={cx + rPx * 0.66 + 2} y={cy + 9} fontSize="6.5" fill="#648A8E" fontFamily="var(--font-mono)">
            {Math.round(maxNm * 0.66)} NM
          </text>
          {/* Other airborne contacts */}
          {others.map(b => {
            const pt = clamp(mapPt(b.x, b.y))
            return <circle key={b.id} cx={pt.x} cy={pt.y} r="2.2" fill="#7EA6A8" opacity="0.75" />
          })}
          {/* Live historical trail */}
          {trailPts.length > 1 && (
            <polyline
              points={trailStr}
              fill="none"
              stroke="#4CE0A3"
              strokeWidth="1.6"
              strokeLinecap="round"
              strokeLinejoin="round"
              opacity="0.85"
            />
          )}
          {firstPt && (
            <g>
              <circle cx={firstPt.x} cy={firstPt.y} r="3.2" fill="#4CE0A3" stroke="#0C1F2B" strokeWidth="0.9" />
              {showFirstLabel && (
                <text
                  x={Math.min(w - 68, firstPt.x + 6)}
                  y={Math.max(22, firstPt.y - 6)}
                  fontSize="6.5"
                  fontWeight="700"
                  fill="#B8F0D8"
                  fontFamily="var(--font-mono)"
                >
                  FIRST ({firstDistNm.toFixed(1)} NM)
                </text>
              )}
            </g>
          )}
          {phasePts.map((pp, i) => (
            <circle key={i} cx={pp.x} cy={pp.y} r="2.2" fill="#0E222E" stroke="#4CE0A3" strokeWidth="1.1" />
          ))}
          {/* Heading leader */}
          {flight.z > 0 && (
            <line x1={ac.x} y1={ac.y} x2={lx} y2={ly} stroke="#F6FAFB" strokeWidth="1.1" opacity="0.8" />
          )}
          {/* Current aircraft marker + tag */}
          <circle cx={ac.x} cy={ac.y} r="7" fill="rgba(76,224,163,0.16)" stroke="#4CE0A3" strokeWidth="1" />
          <circle cx={ac.x} cy={ac.y} r="3" fill="#FFFFFF" stroke="#0C1F2B" strokeWidth="1" />
          <rect x={Math.max(4, Math.min(w - 54, ac.x - 50))} y={Math.max(20, ac.y - 8)} width="42" height="12" rx="2" fill="#133A3A" stroke="#4CE0A3" strokeWidth="0.8" />
          <text x={Math.max(25, Math.min(w - 33, ac.x - 29))} y={Math.max(28, ac.y + 0.5)} textAnchor="middle" fontSize="6.8" fontWeight="700" fill="#E6FFF4" fontFamily="var(--font-mono)">
            {flight.callsign}
          </text>
          <text x={Math.max(4, Math.min(w - 78, ac.x - 74))} y={Math.min(h - 4, ac.y + 13)} fontSize="6.2" fill="#A9CDD0" fontFamily="var(--font-mono)">
            {altFt.toLocaleString()} ft · {spdKt} kt
          </text>
        </svg>
      </div>
      <aside className="v3-radar-side v3-num" aria-label="Live trace telemetry">
        <div><span>ALT</span><strong>{flight.z > 0 ? `${altFt.toLocaleString()} ft` : '0 ft'}</strong></div>
        <div><span>{flight.z > 0 ? 'IAS / GS' : 'GS'}</span><strong>{flight.z > 0 ? `${spdKt} / ${gsKt}` : `${gsKt}`} kt</strong></div>
        <div><span>HDG</span><strong>{String(hdgDeg).padStart(3, '0')}°</strong></div>
        <div><span>RWY</span><strong>{activeRwy || '—'}</strong></div>
        <div><span>ELAPSED</span><strong>{elapsedText}</strong></div>
        <div><span>FREQ</span><strong>{freqText}</strong></div>
      </aside>
    </div>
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
