import React from 'react'
import type { SchematicGeometry } from '../../model/airports/profile'

/**
 * Read-only straight-line SVG airfield schematic derived purely from AirportProfile.
 * Rule C5 compliant: zero circles, ellipses, curved blobs, or gradients.
 */
export function AirportSchematicMap({
  geometry,
  airportId,
  variationDeg,
}: {
  geometry: SchematicGeometry
  airportId: string
  variationDeg: number
}) {
  const { bounds, strips, edges, footprints, tower, scaleBarM } = geometry
  const rawW = Math.max(1, bounds.maxX - bounds.minX)
  const rawH = Math.max(1, bounds.maxY - bounds.minY)
  const viewW = 520
  const viewH = Math.max(200, Math.min(340, Math.round((rawH / rawW) * viewW)))
  const scale = Math.min((viewW - 44) / rawW, (viewH - 44) / rawH)
  const offX = (viewW - rawW * scale) / 2
  const offY = (viewH - rawH * scale) / 2

  const px = (wx: number) => offX + (wx - bounds.minX) * scale
  // World +Y is north; SVG +Y is down.
  const py = (wy: number) => viewH - (offY + (wy - bounds.minY) * scale)

  const scaleLenPx = Math.max(24, Math.min(viewW * 0.35, scaleBarM * scale))
  const labelOffsetPx = 22
  const varSign = variationDeg >= 0 ? '+' : '−'
  const varLabel = `${varSign}${Math.abs(variationDeg).toFixed(0)}°`

  return (
    <svg
      className="v3-airport-schematic"
      viewBox={`0 0 ${viewW} ${viewH}`}
      role="img"
      aria-label={`${airportId} runway and taxiway schematic`}
      preserveAspectRatio="xMidYMid meet"
    >
      <rect x="0" y="0" width={viewW} height={viewH} fill="#F4F3EF" />

      {/* Subtle straight coordinate grid */}
      <g stroke="#E6E3DC" strokeWidth="1" shapeRendering="crispEdges">
        <line x1={Math.round(viewW * 0.25)} y1="0" x2={Math.round(viewW * 0.25)} y2={viewH} />
        <line x1={Math.round(viewW * 0.5)} y1="0" x2={Math.round(viewW * 0.5)} y2={viewH} />
        <line x1={Math.round(viewW * 0.75)} y1="0" x2={Math.round(viewW * 0.75)} y2={viewH} />
        <line x1="0" y1={Math.round(viewH * 0.5)} x2={viewW} y2={Math.round(viewH * 0.5)} />
      </g>

      {/* Building & pier apron footprints */}
      <g>
        {footprints.map(fp => {
          const w = Math.max(3, fp.width * scale)
          const h = Math.max(3, fp.height * scale)
          const x = px(fp.x) - w / 2
          const y = py(fp.y) - h / 2
          const fill = fp.kind === 'TERMINAL' ? '#D6D4CC' : fp.kind === 'PIER' ? '#E6E3DC' : '#ECEAE4'
          const stroke = fp.kind === 'TERMINAL' ? '#8A8881' : '#C9C6BC'
          return <rect key={fp.id} x={x} y={y} width={w} height={h} fill={fill} stroke={stroke} strokeWidth="0.75" />
        })}
      </g>

      {/* Straight polyline taxiway / exit / taxilane edges */}
      <g fill="none" strokeLinecap="square" strokeLinejoin="miter">
        {edges.map(edge => {
          const pts = edge.points.map(p => `${px(p.x).toFixed(1)},${py(p.y).toFixed(1)}`).join(' ')
          const stroke = edge.kind === 'TAXILANE' ? '#B9B6AC' : '#8A8881'
          const width = edge.kind === 'TAXILANE' ? 1 : 1.75
          return <polyline key={edge.id} points={pts} stroke={stroke} strokeWidth={width} />
        })}
      </g>

      {/* Runways + single end labels + closed dual-coding */}
      <g>
        {strips.map(s => {
          const x1 = px(s.x1)
          const y1 = py(s.y1)
          const x2 = px(s.x2)
          const y2 = py(s.y2)
          const dx = x2 - x1
          const dy = y2 - y1
          const len = Math.max(1, Math.hypot(dx, dy))
          const ux = dx / len
          const uy = dy / len
          const rwyStroke = Math.max(4, Math.min(8, s.widthM * scale * 1.4))
          const lx1 = x1 - ux * labelOffsetPx
          const ly1 = y1 - uy * labelOffsetPx
          const lx2 = x2 + ux * labelOffsetPx
          const ly2 = y2 + uy * labelOffsetPx
          const mx = (x1 + x2) / 2
          const my = (y1 + y2) / 2

          return (
            <g key={s.key}>
              <line
                x1={x1}
                y1={y1}
                x2={x2}
                y2={y2}
                stroke={s.closed ? '#F04E45' : '#141413'}
                strokeWidth={rwyStroke}
                strokeDasharray={s.closed ? '8 5' : undefined}
                strokeLinecap="butt"
              />
              {s.closed && (
                <g stroke="#F04E45" strokeWidth="1.75">
                  <rect x={mx - 7} y={my - 7} width="14" height="14" fill="#FDECEB" />
                  <line x1={mx - 4} y1={my - 4} x2={mx + 4} y2={my + 4} />
                  <line x1={mx + 4} y1={my - 4} x2={mx - 4} y2={my + 4} />
                </g>
              )}
              <text
                x={lx1}
                y={ly1}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily="ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"
                fontSize="10.5"
                fontWeight="600"
                fill={s.closed ? '#F04E45' : '#141413'}
              >
                {s.endA}
              </text>
              <text
                x={lx2}
                y={ly2}
                textAnchor="middle"
                dominantBaseline="central"
                fontFamily="ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"
                fontSize="10.5"
                fontWeight="600"
                fill={s.closed ? '#F04E45' : '#141413'}
              >
                {s.endB}
              </text>
            </g>
          )
        })}
      </g>

      {/* Tower square mark */}
      {tower && (
        <g>
          <rect
            x={px(tower.x) - 4}
            y={py(tower.y) - 4}
            width="8"
            height="8"
            fill="#F04E45"
            stroke="#FAF9F6"
            strokeWidth="1.25"
          />
        </g>
      )}

      {/* North arrow (straight lines only) */}
      <g transform={`translate(${viewW - 26}, 26)`}>
        <polygon points="0,-12 5,4 0,0 -5,4" fill="#141413" />
        <text
          x="0"
          y="16"
          textAnchor="middle"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="10"
          fontWeight="600"
          fill="#141413"
        >
          N
        </text>
        <text
          x="0"
          y="27"
          textAnchor="middle"
          fontFamily="ui-monospace, 'SFMono-Regular', Menlo, Consolas, monospace"
          fontSize="8.5"
          fill="#5C5B57"
        >
          {varLabel}
        </text>
      </g>

      {/* 1 km scale bar (straight line + square end ticks) */}
      <g transform={`translate(16, ${viewH - 16})`}>
        <line x1="0" y1="0" x2={scaleLenPx} y2="0" stroke="#141413" strokeWidth="1.5" />
        <line x1="0" y1="-4" x2="0" y2="4" stroke="#141413" strokeWidth="1.5" />
        <line x1={scaleLenPx} y1="-4" x2={scaleLenPx} y2="4" stroke="#141413" strokeWidth="1.5" />
        <text
          x={scaleLenPx / 2}
          y="-6"
          textAnchor="middle"
          fontFamily="system-ui, -apple-system, sans-serif"
          fontSize="9.5"
          fontWeight="500"
          fill="#5C5B57"
        >
          1 km
        </text>
      </g>
    </svg>
  )
}
