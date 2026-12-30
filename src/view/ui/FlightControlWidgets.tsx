import React, { useId, useRef, useState } from 'react'
import type { Aircraft, Action, Runway, SimState } from '../../model/types'
import { FT, KT, NM, glide } from '../../model/flight/physics'
import { ESTABLISHED_FINAL_NM, MAX_ILS_JOIN_NM, requiredSpacingNm } from '../../model/ops/arrival-queue'
import { runwayVeto } from '../../model/ops/planning'
import { completeCommand, parseCommand } from '../../controller/core'

export interface CommandChip {
  label: string
  cmd: string
  active?: boolean
}

export type ApproachDeckTab = 'slot' | 'sightline' | 'loc' | 'ladder'

const DECK_TABS: readonly { id: ApproachDeckTab; label: string }[] = [
  { id: 'slot', label: 'Slot' },
  { id: 'sightline', label: 'Sightline' },
  { id: 'loc', label: 'LOC' },
  { id: 'ladder', label: 'Ladder' },
]

const ILS_LOC_FULL_SCALE_DEG = 2.5
const ILS_LOC_RANGE_NM = 18

export interface LocaliserState {
  available: boolean
  established: boolean
  offScale: boolean
  xtrackM: number
  alongNm: number
  deg: number
  dots: number // -2..+2 (positive = aircraft right of CL, needle shifts left)
  label: string
  tone: 'ok' | 'warn' | 'danger' | 'muted'
}

/**
 * Pure ICAO Annex 10 ILS localiser cross-track geometry against runway threshold + true heading.
 * +y north, +x east, heading true radians clockwise from north.
 */
export function computeLocaliser(
  flight: Pick<Aircraft, 'x' | 'y' | 'runway'>,
  runway?: Pick<Runway, 'threshold' | 'heading' | 'id'>,
  isHeli = false,
): LocaliserState {
  if (isHeli || !flight.runway || !runway) {
    return {
      available: false,
      established: false,
      offScale: false,
      xtrackM: 0,
      alongNm: 0,
      deg: 0,
      dots: 0,
      label: isHeli ? 'No ILS (VFR helipad)' : 'Awaiting runway',
      tone: 'muted',
    }
  }
  const sinH = Math.sin(runway.heading)
  const cosH = Math.cos(runway.heading)
  const dx = flight.x - runway.threshold.x
  const dy = flight.y - runway.threshold.y
  // Right-of-course unit vector (90 deg clockwise from runway heading) = (cosH, -sinH).
  const xtrackM = dx * cosH - dy * sinH
  // Positive along-track distance behind threshold (inbound side).
  const alongM = -(dx * sinH + dy * cosH)
  const alongNm = Math.max(0, alongM / NM)
  if (alongNm > ILS_LOC_RANGE_NM || alongM <= 50) {
    return {
      available: true,
      established: false,
      offScale: true,
      xtrackM,
      alongNm,
      deg: 0,
      dots: 0,
      label: alongNm > ILS_LOC_RANGE_NM ? `Out of range · ${alongNm.toFixed(1)} NM` : 'Past threshold',
      tone: 'muted',
    }
  }
  const deg = (Math.atan2(xtrackM, alongM) * 180) / Math.PI
  const absDeg = Math.abs(deg)
  const dots = Math.max(-2, Math.min(2, (deg / ILS_LOC_FULL_SCALE_DEG) * 2))
  const offScale = absDeg > 10
  const established = absDeg <= 0.6
  const side = xtrackM >= 0 ? 'R' : 'L'
  const flyCue = xtrackM >= 0 ? 'Fly left' : 'Fly right'
  return {
    available: true,
    established,
    offScale,
    xtrackM,
    alongNm,
    deg,
    dots,
    label: offScale
      ? `Off LOC · ${absDeg.toFixed(1)}° ${side}`
      : established
        ? `Established · ${absDeg.toFixed(1)}°`
        : `${flyCue} · ${absDeg.toFixed(1)}° (${Math.abs(Math.round(xtrackM))} m ${side})`,
    tone: offScale ? 'muted' : established ? 'ok' : absDeg <= ILS_LOC_FULL_SCALE_DEG ? 'warn' : 'danger',
  }
}

function etaSeconds(a: Pick<Aircraft, 'distance' | 'gs'>): number {
  const speedMps = Math.max(a.gs || 0, 60 * KT)
  return Math.max(0, a.distance / speedMps)
}

function formatTMinus(sec: number): string {
  const s = Math.max(0, Math.round(sec))
  return `T−${s}s`
}

function papiState(devDeg: number): { white: number; label: string; tone: 'ok' | 'warn' | 'danger' } {
  if (devDeg > 0.5) return { white: 4, label: '4W · High', tone: 'danger' }
  if (devDeg > 0.17) return { white: 3, label: '3W 1R · Slightly high', tone: 'warn' }
  if (devDeg >= -0.17) return { white: 2, label: '2W 2R · On path', tone: 'ok' }
  if (devDeg >= -0.5) return { white: 1, label: '1W 3R · Slightly low', tone: 'warn' }
  return { white: 0, label: '4R · Low', tone: 'danger' }
}

/**
 * Three-tab arrival approach deck replacing the misleading 20 NM 3° triangle chart:
 * - Slot: single-axis seconds-to-TDZ compression ruler (no fake altitude dev outside intercept).
 * - Sightline: 4-lamp PAPI aperture (lit only inside capture) + 3 pass/fail runway gates.
 * - Ladder: wake-spaced vertical sequence anchored above the threshold baseline.
 */
export function ApproachSlotDeck({
  flight,
  runway,
  traffic = [],
  state,
  isHeli = false,
  queueRanks,
  defaultTab = 'slot',
}: {
  flight: Aircraft
  runway?: Runway
  traffic?: readonly Aircraft[]
  state?: Pick<SimState, 'weather' | 'stats'>
  isHeli?: boolean
  queueRanks?: ReadonlyMap<string, number>
  defaultTab?: ApproachDeckTab
}) {
  const [tab, setTab] = useState<ApproachDeckTab>(defaultTab)
  const tabRefs = useRef<(HTMLButtonElement | null)[]>([])
  const panelId = useId()

  const curAltFt = Math.max(0, Math.round(flight.z / FT))
  const rawDistNm = flight.z > 0 && flight.distance > 0 ? flight.distance / NM : 0
  const gsRad = runway ? glide(runway) : Math.tan((3 * Math.PI) / 180)
  const targetAltFt = Math.round((rawDistNm * NM * gsRad + 50 * FT) / FT)
  const devFt = curAltFt - targetAltFt
  const inCapture = !isHeli && !!flight.runway && rawDistNm > 0 && rawDistNm <= MAX_ILS_JOIN_NM
  const onGsRange = !isHeli && !!flight.runway && rawDistNm > 0 && rawDistNm <= ESTABLISHED_FINAL_NM
  const onSlope = Math.abs(devFt) <= 250

  const statusInfo: { text: string; tone: 'ok' | 'warn' | 'muted' } = isHeli
    ? { text: 'VFR helipad', tone: 'ok' }
    : !flight.runway
      ? { text: 'Awaiting runway', tone: 'warn' }
      : rawDistNm > MAX_ILS_JOIN_NM
        ? { text: `Pre-intercept · ${rawDistNm.toFixed(1)} NM`, tone: 'muted' }
        : !onGsRange
          ? { text: `Capture · ${rawDistNm.toFixed(1)} NM`, tone: 'muted' }
          : onSlope
            ? { text: '3° GS · On slope', tone: 'ok' }
            : {
                text: `3° GS · ${devFt > 0 ? '+' : '−'}${Math.abs(devFt).toLocaleString()} ft ${devFt > 0 ? 'high' : 'low'}`,
                tone: 'warn',
              }

  const sameRunwaySeq = isHeli || !flight.runway
    ? [flight]
    : traffic
        .filter(
          a =>
            a.kind === 'arrival' &&
            a.z > 0 &&
            a.distance > 0 &&
            (a.state === 'APPROACH' || a.state === 'FINAL' || a.state === 'FLARE') &&
            a.runway === flight.runway,
        )
        .sort((a, b) => a.distance - b.distance)

  const selfIdx = sameRunwaySeq.findIndex(a => a.id === flight.id)
  const lead = selfIdx > 0 ? sameRunwaySeq[selfIdx - 1] : undefined
  const spacingState: Pick<SimState, 'weather' | 'stats'> = state ?? {
    weather: {
      windDir: 260, windSpeed: 0, gust: 0, visibility: 9999, ceiling: 9999, temperature: 15,
      pressure: 1013, surface: 'DRY', lvp: false, vmc: true, atis: 'A', metar: '', rvr: [], shear: 0,
    },
    stats: {
      score: 0, safety: 100, movements: 0, rate: 0, avgRot: 0, goArounds: 0, avgDelay: 0, grade: 'A',
      arrivals: 0, departures: 0, crossings: 0, history: [], incidents: [], separations: [],
    },
  }

  const reqLeadNm = lead ? requiredSpacingNm(lead, flight, spacingState) : 0
  const gapLeadNm = lead ? (flight.distance - lead.distance) / NM : 0
  const closingLeadKt = lead ? Math.round(((flight.gs || 0) - (lead.gs || 0)) / KT) : 0
  const sepOk = !lead || gapLeadNm >= reqLeadNm

  const handleTabKeyDown = (e: React.KeyboardEvent, idx: number) => {
    let nextIdx = -1
    if (e.key === 'ArrowRight') nextIdx = (idx + 1) % DECK_TABS.length
    if (e.key === 'ArrowLeft') nextIdx = (idx - 1 + DECK_TABS.length) % DECK_TABS.length
    if (e.key === 'Home') nextIdx = 0
    if (e.key === 'End') nextIdx = DECK_TABS.length - 1
    if (nextIdx >= 0) {
      e.preventDefault()
      setTab(DECK_TABS[nextIdx].id)
      tabRefs.current[nextIdx]?.focus()
    }
  }

  // --- Tab 1: Compression Strip (seconds-to-TDZ ruler) ---
  const selfEta = etaSeconds(flight)
  const peerEtas = sameRunwaySeq.map(a => ({ a, eta: etaSeconds(a) }))
  const maxEta = Math.max(selfEta, ...peerEtas.map(p => p.eta), runway?.wake ?? 0)
  const horizonS = Math.max(180, Math.min(600, Math.ceil((maxEta * 1.15) / 60) * 60))
  const rX0 = 16
  const rX1 = 382
  const trackY = 38
  const secToX = (sec: number) => rX1 - (Math.max(0, Math.min(horizonS, sec)) / horizonS) * (rX1 - rX0)
  const tickStep = horizonS > 360 ? 120 : 60
  const ticks: number[] = []
  for (let t = 0; t <= horizonS; t += tickStep) ticks.push(t)

  const wakeSec = runway?.wake ?? 0
  const rwyStatus = runway?.status ?? 'FREE'
  const rwyGateTone =
    !runway || rwyStatus === 'CLOSED'
      ? 'danger'
      : rwyStatus === 'OCCUPIED'
        ? 'danger'
        : rwyStatus === 'LUAW' || rwyStatus === 'WAKE' || wakeSec > 0
          ? 'warn'
          : 'ok'
  const rwyGateLabel = !runway
    ? 'Unassigned'
    : rwyStatus === 'CLOSED'
      ? 'Closed'
      : rwyStatus === 'OCCUPIED'
        ? 'Occupied'
        : rwyStatus === 'LUAW'
          ? 'Line-up'
          : wakeSec > 0
            ? `Wake ${Math.ceil(wakeSec)}s`
            : 'Free'

  // --- Tab 2/3: Sightline (PAPI 4-lamp array + 3 gates) & ILS Localiser CDI ---
  const actualAngleDeg = rawDistNm > 0.05 ? (Math.atan2(flight.z - 50 * FT, rawDistNm * NM) * 180) / Math.PI : 0
  const targetAngleDeg = (Math.atan(gsRad) * 180) / Math.PI
  const papi = papiState(actualAngleDeg - targetAngleDeg)
  const loc = computeLocaliser(flight, runway, isHeli)
  const veto = runway ? runwayVeto(flight, runway, runway, spacingState.weather) : ''
  const xwKt = runway ? Math.round(Math.abs(runway.crosswind)) : 0
  // CDI deflection needle moves opposite the aircraft's side error (aircraft right -> needle left).
  const cdiPct = Math.max(8, Math.min(92, 50 - (loc.dots / 2) * 38))

  return (
    <div className="v3-asd">
      <div className="v3-asd-head">
        <span className={`v3-asd-status tone-${statusInfo.tone} v3-num`}>{statusInfo.text}</span>
        <div className="v3-asd-tabs" role="tablist" aria-label="Approach view">
          {DECK_TABS.map((t, idx) => (
            <button
              key={t.id}
              ref={el => {
                tabRefs.current[idx] = el
              }}
              type="button"
              role="tab"
              id={`${panelId}-tab-${t.id}`}
              aria-selected={tab === t.id}
              aria-controls={`${panelId}-panel`}
              tabIndex={tab === t.id ? 0 : -1}
              className={'v3-asd-tab' + (tab === t.id ? ' active' : '')}
              onClick={() => setTab(t.id)}
              onKeyDown={e => handleTabKeyDown(e, idx)}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      <div
        id={`${panelId}-panel`}
        role="tabpanel"
        aria-labelledby={`${panelId}-tab-${tab}`}
        className="v3-asd-body"
      >
        {tab === 'slot' && (
          <div className="v3-asd-slot">
            <svg
              className="v3-asd-ruler"
              viewBox="0 0 420 74"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={`Time-to-threshold ruler: ${flight.callsign} ${formatTMinus(selfEta)}${lead ? `, behind ${lead.callsign} by ${gapLeadNm.toFixed(1)} NM` : ', lead arrival'}`}
            >
              {/* Main single-axis timeline */}
              <line x1={rX0} x2={rX1} y1={trackY} y2={trackY} stroke="var(--border-hairline)" strokeWidth="1.5" />
              {ticks.map(t => {
                const tx = secToX(t)
                return (
                  <g key={t}>
                    <line x1={tx} x2={tx} y1={trackY - 4} y2={trackY + 4} stroke="var(--ink-tertiary)" strokeWidth="0.9" />
                    <text
                      x={tx}
                      y={62}
                      textAnchor={t === 0 ? 'end' : t === horizonS ? 'start' : 'middle'}
                      fontSize="8.5"
                      fill="var(--ink-secondary)"
                      fontFamily="var(--font-mono)"
                    >
                      {t === 0 ? 'TDZ 0s' : `−${t}s`}
                    </text>
                  </g>
                )
              })}

              {/* Threshold / wake decay block at T-0s */}
              {wakeSec > 0 && (
                <rect
                  x={secToX(wakeSec)}
                  y={trackY - 12}
                  width={Math.max(4, secToX(0) - secToX(wakeSec))}
                  height="24"
                  fill="var(--accent-amber-tint)"
                  stroke="var(--accent-amber)"
                  strokeWidth="0.9"
                />
              )}
              <rect
                x={rX1 - 3}
                y={trackY - 14}
                width="6"
                height="28"
                fill={rwyGateTone === 'danger' ? 'var(--accent-vermilion)' : rwyGateTone === 'warn' ? 'var(--accent-amber)' : 'var(--ink-primary)'}
              />
              <text x={rX1 + 6} y={trackY + 3} fontSize="7.5" fontWeight="700" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
                {runway?.id || 'RWY'}
              </text>

              {/* Same-runway peers + protected wake buffers */}
              {peerEtas.map(({ a, eta }) => {
                if (a.id === flight.id) return null
                const px = secToX(eta)
                const trailReqNm = requiredSpacingNm(a, flight, spacingState)
                const bufferSec = (trailReqNm * NM) / Math.max(flight.gs || 0, 60 * KT)
                const bx = secToX(eta + bufferSec)
                return (
                  <g key={a.id}>
                    <rect
                      x={bx}
                      y={trackY - 7}
                      width={Math.max(2, px - bx)}
                      height="14"
                      fill="var(--bg-surface-hover)"
                      stroke="var(--border-hairline)"
                      strokeWidth="0.7"
                    />
                    <rect
                      x={px - 3}
                      y={trackY - 10}
                      width="6"
                      height="20"
                      fill="var(--bg-surface)"
                      stroke="var(--ink-secondary)"
                      strokeWidth="1.2"
                    />
                    <text
                      x={Math.max(rX0 + 22, Math.min(rX1 - 22, px))}
                      y={16}
                      textAnchor="middle"
                      fontSize="7.5"
                      fill="var(--ink-secondary)"
                      fontFamily="var(--font-mono)"
                    >
                      {queueRanks?.get(a.id) ? `#${queueRanks.get(a.id)} ` : ''}{a.callsign}
                    </text>
                  </g>
                )
              })}

              {/* Selected aircraft pin + compression arrow when closing fast */}
              {(() => {
                const sx = secToX(selfEta)
                const pinFill = !lead || sepOk ? 'var(--accent-emerald)' : 'var(--accent-amber)'
                const showClosing = !!lead && closingLeadKt > 5
                return (
                  <g>
                    {showClosing && (
                      <>
                        <line x1={sx + 6} x2={Math.min(rX1 - 8, sx + 28)} y1={trackY} y2={trackY} stroke="var(--accent-amber)" strokeWidth="2" />
                        <polygon
                          points={`${Math.min(rX1 - 6, sx + 30)},${trackY} ${Math.min(rX1 - 12, sx + 24)},${trackY - 3.5} ${Math.min(rX1 - 12, sx + 24)},${trackY + 3.5}`}
                          fill="var(--accent-amber)"
                        />
                      </>
                    )}
                    <rect x={sx - 5} y={trackY - 12} width="10" height="24" fill={pinFill} stroke="var(--ink-primary)" strokeWidth="1" />
                    <text
                      x={Math.max(rX0 + 26, Math.min(rX1 - 26, sx))}
                      y={16}
                      textAnchor="middle"
                      fontSize="8"
                      fontWeight="700"
                      fill="var(--ink-primary)"
                      fontFamily="var(--font-mono)"
                    >
                      {formatTMinus(selfEta)}{showClosing ? ` +${closingLeadKt}kt` : ''}
                    </text>
                  </g>
                )
              })()}
            </svg>
            <div className="v3-asd-meta v3-num">
              <span>{lead ? `Behind ${lead.callsign} · ${gapLeadNm.toFixed(1)} / ${reqLeadNm.toFixed(1)} NM` : 'Lead on approach'}</span>
              <span>{closingLeadKt > 5 ? `Closing +${closingLeadKt} kt` : closingLeadKt < -5 ? `Opening ${closingLeadKt} kt` : 'Speed matched'}</span>
            </div>
          </div>
        )}

        {tab === 'sightline' && (
          <div className="v3-asd-sightline-wrap">
            <div className="v3-asd-sightline">
              <div className="v3-asd-papi" aria-label={inCapture ? `PAPI ${papi.label}` : 'PAPI unlit outside capture'}>
                <span className="v3-asd-papi-lbl">PAPI</span>
                <div className="v3-asd-lamps" aria-hidden="true">
                  {[0, 1, 2, 3].map(i => {
                    const isWhite = inCapture && i < papi.white
                    const isRed = inCapture && i >= papi.white
                    return (
                      <span
                        key={i}
                        className={'v3-asd-lamp' + (isWhite ? ' is-white' : isRed ? ' is-red' : ' is-off')}
                      />
                    )
                  })}
                </div>
                <span className={`v3-asd-papi-read v3-num tone-${inCapture ? papi.tone : 'muted'}`}>
                  {inCapture ? papi.label : `Unlit · ${rawDistNm.toFixed(1)} NM`}
                </span>
              </div>
              <div className="v3-asd-gates" role="list" aria-label="Landing gates">
                <div className={`v3-asd-gate tone-${rwyGateTone}`} role="listitem">
                  <span>RWY</span>
                  <strong className="v3-num">{rwyGateLabel}</strong>
                </div>
                <div className={`v3-asd-gate tone-${sepOk ? 'ok' : 'warn'}`} role="listitem">
                  <span>SEP</span>
                  <strong className="v3-num">
                    {lead ? `${gapLeadNm.toFixed(1)}/${reqLeadNm.toFixed(1)} NM` : '#1 Lead'}
                  </strong>
                </div>
                <div className={`v3-asd-gate tone-${veto ? 'danger' : 'ok'}`} role="listitem">
                  <span>LIM</span>
                  <strong className="v3-num">{veto ? 'Limit' : `XW ${xwKt} kt`}</strong>
                </div>
              </div>
            </div>
            <div className="v3-asd-loc-mini" aria-label={`ILS localiser: ${loc.label}`}>
              <span className="v3-asd-papi-lbl">LOC</span>
              <div className="v3-asd-cdi" aria-hidden="true">
                <span className="v3-asd-cdi-dot" />
                <span className="v3-asd-cdi-dot" />
                <span className="v3-asd-cdi-center" />
                <span className="v3-asd-cdi-dot" />
                <span className="v3-asd-cdi-dot" />
                {loc.available && !loc.offScale && (
                  <span
                    className={`v3-asd-cdi-needle tone-${loc.tone}`}
                    style={{ left: `${cdiPct}%` }}
                  />
                )}
              </div>
              <span className={`v3-asd-papi-read v3-num tone-${loc.tone}`}>{loc.label}</span>
            </div>
          </div>
        )}

        {tab === 'loc' && (
          <div className="v3-asd-loc-panel">
            <svg
              className="v3-asd-ruler"
              viewBox="0 0 420 82"
              preserveAspectRatio="xMidYMid meet"
              role="img"
              aria-label={`ILS localiser plan view for ${flight.callsign}: ${loc.label}`}
            >
              {/* ±2.5° localiser cone converging at threshold right (x=384, y=41) */}
              <polygon
                points="20,11 384,41 20,71"
                fill="var(--accent-emerald-tint)"
                opacity="0.45"
              />
              <line x1="20" y1="11" x2="384" y2="41" stroke="var(--accent-emerald)" strokeWidth="0.9" strokeDasharray="3 3" />
              <line x1="20" y1="71" x2="384" y2="41" stroke="var(--accent-emerald)" strokeWidth="0.9" strokeDasharray="3 3" />
              {/* Extended centerline */}
              <line x1="20" y1="41" x2="384" y2="41" stroke="var(--ink-primary)" strokeWidth="1.1" strokeDasharray="5 4" />
              {/* Runway strip at right */}
              <rect x="384" y="34" width="28" height="14" fill="var(--ink-primary)" />
              <text x="398" y="44" textAnchor="middle" fontSize="7.5" fontWeight="700" fill="var(--bg-surface)" fontFamily="var(--font-mono)">
                {runway?.id || 'RWY'}
              </text>
              {/* Distance markers */}
              {[15, 10, 5].map(nmMark => {
                const mx = 384 - (nmMark / ILS_LOC_RANGE_NM) * 364
                return (
                  <g key={nmMark}>
                    <line x1={mx} x2={mx} y1="37" y2="45" stroke="var(--ink-tertiary)" strokeWidth="0.8" />
                    <text x={mx} y="79" textAnchor="middle" fontSize="7.5" fill="var(--ink-secondary)" fontFamily="var(--font-mono)">
                      {nmMark} NM
                    </text>
                  </g>
                )
              })}
              {/* Aircraft offset marker clamped cleanly inside viewBox */}
              {loc.available && (() => {
                const ax = 384 - (Math.max(0, Math.min(ILS_LOC_RANGE_NM, loc.alongNm)) / ILS_LOC_RANGE_NM) * 364
                const ay = Math.max(8, Math.min(72, 41 + (loc.dots / 2) * 30))
                const fill =
                  loc.tone === 'ok'
                    ? 'var(--accent-emerald)'
                    : loc.tone === 'danger'
                      ? 'var(--accent-vermilion)'
                      : loc.tone === 'warn'
                        ? 'var(--accent-amber)'
                        : 'var(--ink-tertiary)'
                return (
                  <g>
                    <line x1={ax} y1={ay} x2={ax} y2="41" stroke={fill} strokeWidth="1.1" strokeDasharray="2 2" />
                    <rect x={ax - 4} y={ay - 4} width="8" height="8" fill={fill} stroke="var(--ink-primary)" strokeWidth="1" />
                  </g>
                )
              })()}
            </svg>
            <div className="v3-asd-meta v3-num">
              <span className={`tone-${loc.tone}`}>{loc.label}</span>
              <span>Full scale ±2.5° · {loc.available ? `${loc.alongNm.toFixed(1)} NM` : '—'}</span>
            </div>
          </div>
        )}

        {tab === 'ladder' && (
          <div className="v3-asd-ladder" role="list" aria-label="Runway inbound sequence">
            {sameRunwaySeq.slice().reverse().map((a, idx, arr) => {
              const rank = arr.length - idx
              const isSelf = a.id === flight.id
              const ahead = idx < arr.length - 1 ? arr[idx + 1] : undefined
              const gapNm = ahead ? (a.distance - ahead.distance) / NM : 0
              const reqNm = ahead ? requiredSpacingNm(ahead, a, spacingState) : 0
              const dKt = ahead ? Math.round(((a.gs || 0) - (ahead.gs || 0)) / KT) : 0
              const gapTone = !ahead || gapNm >= reqNm ? 'ok' : 'warn'
              return (
                <React.Fragment key={a.id}>
                  <div className={'v3-asd-rung' + (isSelf ? ' is-self' : '')} role="listitem">
                    <span className="v3-asd-rank v3-num">#{queueRanks?.get(a.id) ?? rank}</span>
                    <strong className="v3-asd-cs">{a.callsign}</strong>
                    <span className="v3-asd-type">{a.type}/{a.wake}</span>
                    <span className="v3-asd-dist v3-num">{(a.distance / NM).toFixed(1)} NM</span>
                    <span className="v3-asd-spd v3-num">{Math.round((a.gs || 0) / KT)} kt</span>
                  </div>
                  {ahead && (
                    <div className={`v3-asd-gap tone-${gapTone} v3-num`}>
                      <span>{gapNm.toFixed(1)} / {reqNm.toFixed(1)} NM min</span>
                      <span>{dKt > 5 ? `closing +${dKt} kt` : dKt < -5 ? `opening ${dKt} kt` : 'steady'}</span>
                    </div>
                  )}
                </React.Fragment>
              )
            })}
            <div className="v3-asd-tdz v3-num">
              <span>{isHeli ? 'Helipad' : `TDZ · RWY ${runway?.id || 'TBD'}`}</span>
              <span>{rwyGateLabel}</span>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

/** Backwards-compatible export alias used by existing UI tests. */
export function GlideSlopeIndicator(props: Parameters<typeof ApproachSlotDeck>[0]) {
  return <ApproachSlotDeck {...props} />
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
