import React from 'react'
import type { LiveWeatherSnapshot, WeatherPresetRow } from '../../model/airports/profile'

/**
 * Rule-C5 compliant horizontal share bar: straight lines, square marker,
 * isolated point visible, right-aligned tabular percentage.
 */
export function HorizontalShareBar({
  share,
  valueLabel,
  tone = 'ink',
}: {
  share: number
  valueLabel: string
  tone?: 'ink' | 'emerald' | 'arrival' | 'vermilion'
}) {
  const pct = Math.max(0, Math.min(100, share * 100))
  const fill =
    tone === 'emerald'
      ? '#16794B'
      : tone === 'arrival'
        ? '#1D5B8A'
        : tone === 'vermilion'
          ? '#F04E45'
          : '#141413'

  return (
    <div className="v3-ap-bar-wrap">
      <div className="v3-ap-bar-track" aria-hidden="true">
        <div className="v3-ap-bar-fill" style={{ width: `${pct.toFixed(1)}%`, background: fill }} />
        <span className="v3-ap-bar-mark" style={{ left: `${pct.toFixed(1)}%`, background: fill }} />
      </div>
      <span className="v3-ap-bar-val">{valueLabel}</span>
    </div>
  )
}

function polygonPoints(cx: number, cy: number, radius: number, sides = 16): string {
  const pts: string[] = []
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 - Math.PI / 2
    pts.push(`${(cx + Math.cos(a) * radius).toFixed(1)},${(cy + Math.sin(a) * radius).toFixed(1)}`)
  }
  return pts.join(' ')
}

function polarPoint(cx: number, cy: number, degFromNorth: number, r: number) {
  const rad = ((degFromNorth - 90) * Math.PI) / 180
  return { x: cx + Math.cos(rad) * r, y: cy + Math.sin(rad) * r }
}

/**
 * Rule-C5 compliant straight-line 16-gon polar wind chart showing simulator
 * weather preset vectors (and optional live wind) with square vertex marks.
 * Zero circles, ellipses, or radial gradients.
 */
export function PolygonWindRose({
  presets,
  live,
}: {
  presets: WeatherPresetRow[]
  live: LiveWeatherSnapshot | null
}) {
  const size = 216
  const cx = size / 2
  const cy = size / 2
  const maxR = 76
  const maxKt = 30
  const rings = [10, 20, 30]

  const spokePts = presets.map(p => {
    const r = Math.min(1, p.windSpeedKt / maxKt) * maxR
    const pt = polarPoint(cx, cy, p.windDir, r)
    const color =
      p.id === 'crosswind'
        ? '#B45309'
        : p.id === 'front-shift'
          ? '#1D5B8A'
          : p.id === 'fog'
            ? '#5C5B57'
            : '#16794B'
    return { ...p, ...pt, color }
  })

  const livePt = live
    ? {
        ...polarPoint(cx, cy, live.windDir, Math.min(1, live.windSpeedKt / maxKt) * maxR),
        speed: live.windSpeedKt,
        dir: live.windDir,
      }
    : null

  return (
    <div className="v3-ap-rose-wrap">
      <svg
        className="v3-ap-rose"
        viewBox={`0 0 ${size} ${size}`}
        role="img"
        aria-label="Wind direction and speed by preset"
      >
        <g fill="none" stroke="#D6D4CC" strokeWidth="1">
          {rings.map(kt => (
            <polygon key={kt} points={polygonPoints(cx, cy, (kt / maxKt) * maxR, 16)} />
          ))}
        </g>
        <g stroke="#E6E3DC" strokeWidth="1">
          <line x1={cx} y1={cy - maxR} x2={cx} y2={cy + maxR} />
          <line x1={cx - maxR} y1={cy} x2={cx + maxR} y2={cy} />
        </g>

        {/* Cardinal labels */}
        <g fontFamily="system-ui, -apple-system, sans-serif" fontSize="10" fontWeight="600" fill="#5C5B57">
          <text x={cx} y={cy - maxR - 8} textAnchor="middle">N</text>
          <text x={cx + maxR + 10} y={cy + 3} textAnchor="start">E</text>
          <text x={cx} y={cy + maxR + 14} textAnchor="middle">S</text>
          <text x={cx - maxR - 10} y={cy + 3} textAnchor="end">W</text>
        </g>

        {/* Ring scale labels along N-E diagonal */}
        <g fontFamily="ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace" fontSize="8.5" fill="#8A8881">
          {rings.map(kt => (
            <text key={kt} x={cx + 3} y={cy - (kt / maxKt) * maxR + 9}>
              {kt}
            </text>
          ))}
        </g>

        {/* Preset straight spoke vectors + square vertices */}
        {spokePts.map(p => (
          <g key={p.id}>
            <line
              x1={cx}
              y1={cy}
              x2={p.x}
              y2={p.y}
              stroke={p.color}
              strokeWidth="1.5"
              strokeDasharray={p.id === 'front-shift' ? '4 3' : undefined}
            />
            <rect
              x={p.x - 3.5}
              y={p.y - 3.5}
              width="7"
              height="7"
              fill={p.color}
              stroke="#FAF9F6"
              strokeWidth="1"
            >
              <title>{`${p.label}: ${p.windDir}° at ${p.windSpeedKt} kt`}</title>
            </rect>
          </g>
        ))}

        {/* Optional live wind vertex (distinct outlined vermilion square) */}
        {livePt && (
          <g>
            <line x1={cx} y1={cy} x2={livePt.x} y2={livePt.y} stroke="#F04E45" strokeWidth="2" />
            <rect
              x={livePt.x - 4.5}
              y={livePt.y - 4.5}
              width="9"
              height="9"
              fill="#F04E45"
              stroke="#141413"
              strokeWidth="1"
            >
              <title>{`Live: ${livePt.dir}° at ${livePt.speed} kt`}</title>
            </rect>
          </g>
        )}

        {/* Origin square */}
        <rect x={cx - 2} y={cy - 2} width="4" height="4" fill="#141413" />
      </svg>

      <ul className="v3-ap-rose-legend">
        <li><i className="v3-ap-swatch" style={{ background: '#16794B' }} />Clear</li>
        <li><i className="v3-ap-swatch" style={{ background: '#B45309' }} />Windy</li>
        <li><i className="v3-ap-swatch v3-ap-swatch-dashed" style={{ background: '#1D5B8A' }} />Front shift</li>
        <li><i className="v3-ap-swatch" style={{ background: '#5C5B57' }} />Fog</li>
        {livePt && <li><i className="v3-ap-swatch" style={{ background: '#F04E45' }} />Live wind</li>}
      </ul>
    </div>
  )
}
