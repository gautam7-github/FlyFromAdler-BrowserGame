import { useState } from 'react'
import { AirlineLogo, Dialog } from './primitives'
import type { Aircraft, SimState } from '../../model/types'
import { formatAuthority, formatRadioStage, ft, getPhase, kt, runwayName, time } from '../../controller/core'
import { formatAircraftCode, formatAircraftFullName } from '../../model/data/aircraft-names'
import { formatTcasBadge } from '../../model/brain/tcas'
import { getArrivalQueueEntry } from '../../model/ops/arrival-queue'
import { runwayStatusLabel, stripDisplayName } from '../../controller/runwayGuards'
import { V3_COLORS } from './tokens'

const LOG_PAGE_SIZE = 10

function humanizeEnum(raw: string): string {
  return raw
    .toLowerCase()
    .replaceAll('_', ' ')
    .replace(/^./, ch => ch.toUpperCase())
}

export function LegendDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Map symbols" onClose={onClose} width={540}>
      <div className="v3-legend-grid">
        <div className="v3-legend-row">
          <span className="v3-swatch-line" style={{ borderTop: `3px dashed ${V3_COLORS.preview}` }} />
          <span>Proposed route</span>
        </div>
        <div className="v3-legend-row">
          <span className="v3-swatch-line" style={{ borderTop: `3px solid ${V3_COLORS.routeActive}` }} />
          <span>Cleared route</span>
        </div>
        <div className="v3-legend-row">
          <span className="v3-swatch-line" style={{ borderTop: `4px solid ${V3_COLORS.restriction}` }} />
          <span>Hold-short stop bar</span>
        </div>
        <div className="v3-legend-row">
          <strong style={{ color: V3_COLORS.restriction }}>⊗</strong>
          <span>Closure or works</span>
        </div>
        <div className="v3-legend-row">
          <strong style={{ color: V3_COLORS.attention }}>▲</strong>
          <span>Emergency or urgent alert</span>
        </div>
        <div className="v3-legend-row">
          <strong>○ / ● / ◌</strong>
          <span>Stand open, occupied or turning</span>
        </div>
        <div className="v3-legend-row">
          <strong style={{ color: V3_COLORS.ink }}>GSE</strong>
          <span>Ground service vehicles on zoom</span>
        </div>
        <div className="v3-legend-row">
          <strong>◆</strong>
          <span>Aircraft needing action</span>
        </div>
      </div>
    </Dialog>
  )
}

export function RunwayInspectorDialog({
  s,
  onClose,
  onOpenRunways,
}: {
  s: SimState
  onClose: () => void
  onOpenRunways: () => void
}) {
  return (
    <Dialog title="Runway status" onClose={onClose} width={580}>
      <p className="v3-rwy-inspector-meta">
        Active configuration: <strong>{s.config}</strong>
      </p>
      <div className="v3-rwy-inspector-list">
        {s.runways.map((r, i) => {
          const badge = runwayStatusLabel(r)
          return (
            <div
              key={r.id}
              className={'v3-rwy-inspector-row' + (r.active === 'CLOSED' ? ' is-closed' : '')}
            >
              <strong className="v3-num">{stripDisplayName(r, i)}</strong>
              <span>{humanizeEnum(r.active)}</span>
              <span className={`v3-rwy-pill tone-${badge.tone}`}>{badge.text}</span>
              <span className="v3-num v3-rwy-inspector-metrics">
                {r.headwind >= 0 ? `HW ${Math.round(r.headwind)}` : `TW ${Math.round(-r.headwind)}`} kt · XW {Math.round(Math.abs(r.crosswind))} kt · TORA {Math.round(r.tora)} m
              </span>
            </div>
          )
        })}
      </div>
      <div className="cta-row">
        <button type="button" className="secondary" onClick={onOpenRunways}>
          Edit runways &amp; lights
        </button>
        <button type="button" className="primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  )
}

export function EntityInspectorDialog({
  s,
  flight,
  onClose,
  onLocate,
}: {
  s: SimState
  flight: Aircraft
  onClose: () => void
  onLocate: () => void
}) {
  const [cmdLimit, setCmdLimit] = useState(LOG_PAGE_SIZE)
  const [radioLimit, setRadioLimit] = useState(LOG_PAGE_SIZE)

  const linked = flight.movementId ? s.timetable?.find(m => m.movementId === flight.movementId) : undefined
  const gate = flight.stand ? s.gates?.gates[flight.stand] : undefined

  const flightLogs = s.radio.filter(m => m.aircraftId === flight.id || m.from === flight.callsign)
  const queueEntry = getArrivalQueueEntry(s, flight.id)
  const tcasBadge = formatTcasBadge(flight.tcas)
  const commandsPassed = flightLogs.filter(m => m.from === 'TOWER' || m.from === 'SYSTEM' || m.channel === 'INTPH')
  const movements = s.stats.history.filter(h => h.callsign === flight.callsign)
  const incidents = s.stats.incidents.filter(inc => inc.callsign === flight.callsign)
  const fmtZ = (simTime: number) => time((s.zulu - s.time + simTime + 86400) % 86400, true) + 'Z'

  const shownCmds = commandsPassed.slice(0, cmdLimit)
  const hiddenCmds = commandsPassed.length - shownCmds.length
  const shownLogs = flightLogs.slice(0, radioLimit)
  const hiddenLogs = flightLogs.length - shownLogs.length

  return (
    <Dialog title={`${flight.callsign} details`} onClose={onClose} width={660}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 16, maxHeight: '72vh', overflowY: 'auto', paddingRight: 4 }}>
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: 'auto 1fr',
            gap: 12,
            alignItems: 'center',
            padding: '10px 12px',
            background: V3_COLORS.chrome,
            borderRadius: 4,
          }}
        >
          <AirlineLogo callsign={flight.callsign} size={28} />
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: '6px 16px', fontSize: 12 }}>
            <div className="v3-strip-kv">
              <span>Type</span>
              <strong title={formatAircraftFullName(flight.type)}>
                {formatAircraftCode(flight.type)}/{flight.wake} ({formatAircraftFullName(flight.type)})
              </strong>
            </div>
            <div className="v3-strip-kv"><span>Registration</span><strong className="v3-num">{flight.registration}</strong></div>
            <div className="v3-strip-kv"><span>Phase</span><strong>{getPhase(flight)}</strong></div>
            <div className="v3-strip-kv"><span>Runway</span><strong className="v3-num">{runwayName(flight) || '—'}</strong></div>
            <div className="v3-strip-kv"><span>Stand</span><strong className="v3-num">{flight.stand || '—'}</strong></div>
            {gate && (
              <div className="v3-strip-kv">
                <span>Gate</span>
                <strong>{humanizeEnum(gate.status)} ({gate.installedBridges} {gate.installedBridges === 1 ? 'bridge' : 'bridges'})</strong>
              </div>
            )}
            <div className="v3-strip-kv"><span>Speed</span><strong className="v3-num">{kt(flight.gs)} kt</strong></div>
            <div className="v3-strip-kv"><span>Altitude</span><strong className="v3-num">{ft(flight.z)} ft</strong></div>
            <div className="v3-strip-kv"><span>Clearance</span><strong>{flight.authority ? formatAuthority(flight.authority) : 'None'}</strong></div>
            {flight.clearanceLimitNodeId && (
              <div className="v3-strip-kv"><span>Limit</span><strong className="v3-num">{flight.clearanceLimitNodeId}</strong></div>
            )}
            <div className="v3-strip-kv">
              <span>TCAS</span>
              <strong className="v3-num">
                {flight.flightDeck?.tcasMode ?? 'STBY'}
                {flight.tcas ? ` SL${flight.tcas.sl}` : ''}
                {tcasBadge ? ` ${tcasBadge}` : ''}
              </strong>
            </div>
            <div className="v3-strip-kv">
              <span>Arrival queue</span>
              <strong className="v3-num">
                {queueEntry
                  ? `#${queueEntry.rank} ${queueEntry.runway}${queueEntry.spacingNm > 0 ? ` (${queueEntry.spacingNm.toFixed(1)} NM)` : ''}`
                  : '—'}
              </strong>
            </div>
            {linked && (
              <div className="v3-strip-kv"><span>Rotation</span><strong className="v3-num">{linked.rotationId}</strong></div>
            )}
            {gate?.vdgsStage && (
              <div className="v3-strip-kv"><span>VDGS</span><strong className="v3-num">{gate.vdgsStage}{gate.vdgsMarshallerFallback ? ' (Marshaller)' : ''}</strong></div>
            )}
            {flight.igom && (flight.igom.zfwKg !== undefined || flight.igom.towKg !== undefined || flight.igom.macPct !== undefined) && (
              <div className="v3-strip-kv">
                <span>Loadsheet</span>
                <strong className="v3-num">
                  ZFW {flight.igom.zfwKg !== undefined ? `${Math.round(flight.igom.zfwKg / 1000)}t` : '—'} · TOW {flight.igom.towKg !== undefined ? `${Math.round(flight.igom.towKg / 1000)}t` : '—'} · MAC {flight.igom.macPct !== undefined ? `${flight.igom.macPct.toFixed(1)}%` : '—'}
                </strong>
              </div>
            )}
            {flight.acdm && (
              <div className="v3-strip-kv">
                <span>A-CDM</span>
                <strong className="v3-num">
                  MTTT {Math.round(flight.acdm.mtttS / 60)}m · TOBT {fmtZ(flight.acdm.tobt)} · TSAT {fmtZ(flight.acdm.tsat)} · ASRT {flight.acdm.asrt !== undefined ? fmtZ(flight.acdm.asrt) : '—'} · ASAT {flight.acdm.asat !== undefined ? fmtZ(flight.acdm.asat) : '—'} · AOBT {flight.acdm.aobt !== undefined ? fmtZ(flight.acdm.aobt) : '—'}
                </strong>
              </div>
            )}
            {(flight.hotMinutes !== undefined || flight.igom?.hotExpiresAt !== undefined) && (
              <div className="v3-strip-kv">
                <span>De-ice HOT</span>
                <strong className="v3-num">
                  {flight.hotMinutes !== undefined
                    ? `${Math.max(0, Math.round(flight.hotMinutes))}m`
                    : `${Math.max(0, Math.round(((flight.igom?.hotExpiresAt ?? s.time) - s.time) / 60))}m`}
                </strong>
              </div>
            )}
          </div>
        </div>

        {(flight.turnaroundJobs?.length || s.gse?.vehicles.some(v => v.flightId === flight.id)) && (
          <section aria-label="Turnaround jobs and ground vehicles">
            <h4 style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, color: V3_COLORS.inkSecondary }}>
              Ground servicing
            </h4>
            <div style={{ fontSize: 12 }}>
              {(flight.turnaroundJobs ?? []).map(job => (
                <div
                  key={job.id}
                  style={{ display: 'flex', gap: 10, padding: '5px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, flexWrap: 'wrap' }}
                >
                  <strong>{job.label}</strong>
                  <span>{job.side}</span>
                  <span className="v3-num">{job.state}{job.state === 'ACTIVE' ? ` ${Math.round(job.progress * 100)}%` : ''}</span>
                  {job.vehicleId && <span className="v3-num">{job.vehicleId}</span>}
                  {job.blocker && <span style={{ color: V3_COLORS.restriction }}>{job.blocker}</span>}
                </div>
              ))}
              {(s.gse?.vehicles ?? [])
                .filter(v => v.flightId === flight.id && v.state !== 'PARKED_IN_HANGAR')
                .map(v => (
                  <div
                    key={v.id}
                    style={{ display: 'flex', gap: 10, padding: '5px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, flexWrap: 'wrap', color: V3_COLORS.inkSecondary }}
                  >
                    <strong className="v3-num">{v.id}</strong>
                    <span>{v.role ?? v.kind}</span>
                    {v.towMode && <span>{v.towMode}</span>}
                    {v.fuelPct !== undefined && <span className="v3-num">Fuel {Math.round(v.fuelPct * 100)}%</span>}
                    {v.gantryQueued && <span>Gantry queued</span>}
                    {v.deiceFluidType && <span>{v.deiceFluidType}</span>}
                  </div>
                ))}
            </div>
          </section>
        )}

        <section aria-label="Commands and actions">
          <h4 style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, color: V3_COLORS.inkSecondary }}>
            Commands and actions
          </h4>
          <div style={{ fontSize: 12 }}>
            {flight.pending && (
              <div style={{ display: 'flex', gap: 10, padding: '6px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, background: V3_COLORS.selection }}>
                <span style={{ fontWeight: 600, color: V3_COLORS.ink }}>Pending</span>
                <span>{humanizeEnum(flight.pending)} ({flight.radioStage ? formatRadioStage(flight.radioStage) : 'Queued'})</span>
              </div>
            )}
            {incidents.map((inc, i) => (
              <div key={'inc' + i} style={{ display: 'flex', gap: 10, padding: '6px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, background: V3_COLORS.restrictionBg, color: V3_COLORS.restriction }}>
                <span className="v3-num">{fmtZ(inc.time)}</span>
                <span><strong>Incident:</strong> {inc.text} (−{inc.penalty})</span>
              </div>
            ))}
            {movements.map((mv, i) => (
              <div key={'mv' + i} style={{ display: 'flex', gap: 10, padding: '6px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, background: V3_COLORS.verifiedBg, color: V3_COLORS.verified }}>
                <span className="v3-num">{fmtZ(mv.time)}</span>
                <span><strong>{humanizeEnum(mv.kind)}</strong> runway {mv.runway} (ROT {mv.rot.toFixed(0)} s)</span>
              </div>
            ))}
            {shownCmds.length === 0 && movements.length === 0 && incidents.length === 0 && !flight.pending ? (
              <div style={{ padding: '8px 0', color: V3_COLORS.inkSecondary }}>No commands issued yet.</div>
            ) : (
              shownCmds.map((m, i) => (
                <div key={'cmd' + i} style={{ display: 'flex', gap: 10, padding: '6px 8px', borderBottom: i === shownCmds.length - 1 ? 0 : `1px solid ${V3_COLORS.hairline}` }}>
                  <span className="v3-num" style={{ color: V3_COLORS.inkMuted, flexShrink: 0 }}>{fmtZ(m.time)}</span>
                  <strong style={{ color: m.channel === 'INTPH' ? V3_COLORS.verified : V3_COLORS.ink, flexShrink: 0 }}>
                    {m.channel === 'INTPH' ? 'INTPH' : m.from}
                  </strong>
                  <span>{m.text}</span>
                </div>
              ))
            )}
          </div>
          {hiddenCmds > 0 && (
            <button type="button" className="v3-show-more" onClick={() => setCmdLimit(n => n + LOG_PAGE_SIZE)}>
              Show more ({hiddenCmds})
            </button>
          )}
        </section>

        <section aria-label="Radio log">
          <h4 style={{ margin: '0 0 8px', fontSize: 12, fontWeight: 600, color: V3_COLORS.inkSecondary }}>
            Radio log
          </h4>
          <div style={{ maxHeight: 220, overflowY: 'auto', fontSize: 12 }}>
            {shownLogs.length === 0 ? (
              <div style={{ padding: '8px 0', color: V3_COLORS.inkSecondary }}>No radio transmissions yet.</div>
            ) : (
              shownLogs.map((m, i) => (
                <div
                  key={'rad' + i}
                  style={{
                    display: 'flex',
                    gap: 10,
                    padding: '6px 8px',
                    borderBottom: i === shownLogs.length - 1 ? 0 : `1px solid ${V3_COLORS.hairline}`,
                    background:
                      m.level === 'alert'
                        ? V3_COLORS.restrictionBg
                        : m.level === 'warning'
                          ? V3_COLORS.attentionBg
                          : m.level === 'success'
                            ? V3_COLORS.verifiedBg
                            : 'transparent',
                  }}
                >
                  <span className="v3-num" style={{ color: V3_COLORS.inkMuted, flexShrink: 0 }}>{fmtZ(m.time)}</span>
                  <span style={{ fontSize: 11, color: V3_COLORS.inkSecondary, flexShrink: 0 }}>{m.channel}</span>
                  <strong style={{ flexShrink: 0, color: V3_COLORS.ink }}>{m.from}</strong>
                  <span>{m.text}</span>
                </div>
              ))
            )}
          </div>
          {hiddenLogs > 0 && (
            <button type="button" className="v3-show-more" onClick={() => setRadioLimit(n => n + LOG_PAGE_SIZE)}>
              Show more ({hiddenLogs})
            </button>
          )}
        </section>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
        <button type="button" className="v3-btn" onClick={onLocate}>Locate on field</button>
        <button type="button" className="v3-btn primary" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  )
}
