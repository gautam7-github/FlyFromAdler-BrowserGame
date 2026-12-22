import React from 'react'
import { Dialog } from '@progress/kendo-react-dialogs'
import { getAirport } from '../../model/airports'
import type { Aircraft, SimState } from '../../model/types'
import { getAirlineLivery } from '../../model/data/airlines'
import { ft, getPhase, kt, runwayName, time } from '../../controller/core'
import { V3_COLORS } from './tokens'

export function LegendDialog({ onClose }: { onClose: () => void }) {
  return (
    <Dialog title="Map symbols & route key" onClose={onClose} width={540}>
      <div className="v3-legend-grid">
        <div className="v3-legend-row">
          <span className="v3-swatch-line" style={{ borderTop: `3px dashed ${V3_COLORS.preview}` }} />
          <span>Preview / proposed route</span>
        </div>
        <div className="v3-legend-row">
          <span className="v3-swatch-line" style={{ borderTop: `3px solid ${V3_COLORS.routeActive}` }} />
          <span>Active cleared route</span>
        </div>
        <div className="v3-legend-row">
          <span className="v3-swatch-line" style={{ borderTop: `4px solid ${V3_COLORS.restriction}` }} />
          <span>Hold-short / stop bar</span>
        </div>
        <div className="v3-legend-row">
          <strong style={{ color: V3_COLORS.restriction }}>⊗</strong>
          <span>Closure / works restriction</span>
        </div>
        <div className="v3-legend-row">
          <strong style={{ color: V3_COLORS.attention }}>▲</strong>
          <span>Emergency / urgent alert</span>
        </div>
        <div className="v3-legend-row">
          <strong>○ / ● / ◌</strong>
          <span>Stand: Open / Occupied / Turn</span>
        </div>
        <div className="v3-legend-row">
          <strong style={{ color: V3_COLORS.action }}>TUG / FUEL</strong>
          <span>Distinct GSE silhouettes on zoom</span>
        </div>
        <div className="v3-legend-row">
          <strong>◆</strong>
          <span>Unselected aircraft needing action</span>
        </div>
      </div>
    </Dialog>
  )
}

export function RunwayInspectorDialog({
  s,
  onClose,
  onOpenWeather,
}: {
  s: SimState
  onClose: () => void
  onOpenWeather: () => void
}) {
  return (
    <Dialog title="Runway status & operations" onClose={onClose} width={560}>
      <p style={{ margin: '0 0 10px', fontSize: 12, color: V3_COLORS.inkSecondary }}>
        Active configuration: <strong>{s.config}</strong>. “Physically clear” does not imply takeoff or crossing permission.
      </p>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {s.runways.map(r => (
          <div
            key={r.id}
            style={{
              display: 'grid',
              gridTemplateColumns: '76px 76px 104px 1fr',
              gap: 8,
              alignItems: 'center',
              padding: '8px 10px',
              border: `1px solid ${V3_COLORS.hairline}`,
              borderRadius: 4,
              background: r.active === 'CLOSED' ? V3_COLORS.restrictionBg : V3_COLORS.panel,
              fontSize: 13,
            }}
          >
            <strong className="v3-num">{r.id}</strong>
            <span>{r.active}</span>
            <span
              style={{
                fontWeight: 600,
                color:
                  r.status === 'CLOSED'
                    ? V3_COLORS.restriction
                    : r.status === 'FREE'
                      ? V3_COLORS.verified
                      : V3_COLORS.attention,
              }}
            >
              {r.status === 'FREE' ? 'Physically clear' : r.status}
            </span>
            <span className="v3-num" style={{ fontSize: 12, color: V3_COLORS.inkSecondary }}>
              HW {Math.round(r.headwind)} kt · XW {Math.round(Math.abs(r.crosswind))} kt · TORA {Math.round(r.tora)} m
            </span>
          </div>
        ))}
      </div>
      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
        <button type="button" className="v3-btn" onClick={onOpenWeather}>
          Configure weather &amp; runways
        </button>
        <button type="button" className="v3-btn primary" onClick={onClose}>
          Close
        </button>
      </div>
    </Dialog>
  )
}

export function AirportSummaryDialog({ s, onClose }: { s: SimState; onClose: () => void }) {
  const meta = getAirport(s.airport).meta
  const st = s.stats
  return (
    <Dialog title={`${meta.name} (${s.airport})`} onClose={onClose} width={480}>
      <p style={{ margin: '0 0 10px', fontSize: 13, color: V3_COLORS.inkSecondary }}>
        Prebuilt Tower &amp; Ground shift · Seed <strong className="v3-num">{s.seed}</strong> · Clock{' '}
        <strong className="v3-num">{time(s.zulu % 86400, true)}Z</strong>
      </p>
      <div className="v3-legend-grid">
        <div className="v3-legend-row">
          <span>Movements</span>
          <strong className="v3-num" style={{ marginLeft: 'auto' }}>{st.movements}</strong>
        </div>
        <div className="v3-legend-row">
          <span>Safety rating</span>
          <strong className="v3-num" style={{ marginLeft: 'auto' }}>{st.safety.toFixed(0)}%</strong>
        </div>
        <div className="v3-legend-row">
          <span>Go-arounds</span>
          <strong className="v3-num" style={{ marginLeft: 'auto' }}>{st.goArounds}</strong>
        </div>
        <div className="v3-legend-row">
          <span>Avg ROT</span>
          <strong className="v3-num" style={{ marginLeft: 'auto' }}>{st.avgRot.toFixed(0)} s</strong>
        </div>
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
  const livery = getAirlineLivery(flight.callsign)
  const linked = flight.movementId ? s.timetable?.find(m => m.movementId === flight.movementId) : undefined
  const gate = flight.stand ? s.gates?.gates[flight.stand] : undefined

  const flightLogs = s.radio.filter(m => m.aircraftId === flight.id || m.from === flight.callsign)
  const commandsPassed = flightLogs.filter(m => m.from === 'TOWER' || m.from === 'SYSTEM' || m.channel === 'INTPH')
  const movements = s.stats.history.filter(h => h.callsign === flight.callsign)
  const incidents = s.stats.incidents.filter(inc => inc.callsign === flight.callsign)
  const fmtZ = (simTime: number) => time((s.zulu - s.time + simTime + 86400) % 86400, true) + 'Z'

  return (
    <Dialog title={`${flight.callsign} · Flight details & history`} onClose={onClose} width={660}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, maxHeight: '72vh', overflowY: 'auto', paddingRight: 4 }}>
        {/* Summary */}
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: '4px 16px', fontSize: 12, padding: '8px 10px', border: `1px solid ${V3_COLORS.hairline}`, borderRadius: 4, background: V3_COLORS.chrome }}>
          <div className="v3-strip-kv"><span>Operator / Type</span><strong>{livery.name} · {flight.type}/{flight.wake}</strong></div>
          <div className="v3-strip-kv"><span>Registration</span><strong className="v3-num">{flight.registration}</strong></div>
          <div className="v3-strip-kv"><span>Phase</span><strong>{getPhase(flight)}</strong></div>
          <div className="v3-strip-kv"><span>Runway</span><strong className="v3-num">{runwayName(flight) || '—'}</strong></div>
          <div className="v3-strip-kv"><span>Stand</span><strong className="v3-num">{flight.stand || '—'}</strong></div>
          {gate && (
            <div className="v3-strip-kv">
              <span>Gate</span>
              <strong>{gate.status} · {gate.installedBridges} bridge{gate.installedBridges === 1 ? '' : 's'}</strong>
            </div>
          )}
          <div className="v3-strip-kv"><span>Speed / Altitude</span><strong className="v3-num">{kt(flight.gs)} kt · {ft(flight.z)} ft</strong></div>
          <div className="v3-strip-kv"><span>Authority</span><strong>{flight.authority ?? 'None'}</strong></div>
          {flight.clearanceLimitNodeId && (
            <div className="v3-strip-kv"><span>Clearance limit</span><strong className="v3-num">{flight.clearanceLimitNodeId}</strong></div>
          )}
          {linked && (
            <div className="v3-strip-kv"><span>Rotation ID</span><strong className="v3-num">{linked.rotationId}</strong></div>
          )}
        </div>

        {/* Commands & Actions Taken */}
        <section aria-label="Commands and actions taken">
          <h4 style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: V3_COLORS.inkSecondary }}>
            Commands &amp; actions ({commandsPassed.length + movements.length + incidents.length + (flight.pending ? 1 : 0)})
          </h4>
          <div style={{ border: `1px solid ${V3_COLORS.hairline}`, borderRadius: 4, background: V3_COLORS.panel, fontSize: 12 }}>
            {flight.pending && (
              <div style={{ display: 'flex', gap: 8, padding: '5px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, background: V3_COLORS.selection }}>
                <span className="v3-num" style={{ color: V3_COLORS.action, fontWeight: 700 }}>PENDING</span>
                <span><strong>{flight.pending.toUpperCase()}</strong> · stage {flight.radioStage ?? 'QUEUED'}</span>
              </div>
            )}
            {incidents.map((inc, i) => (
              <div key={'inc' + i} style={{ display: 'flex', gap: 8, padding: '5px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, background: V3_COLORS.restrictionBg, color: V3_COLORS.restriction }}>
                <span className="v3-num">{fmtZ(inc.time)}</span>
                <span><strong>Incident:</strong> {inc.text} (−{inc.penalty})</span>
              </div>
            ))}
            {movements.map((mv, i) => (
              <div key={'mv' + i} style={{ display: 'flex', gap: 8, padding: '5px 8px', borderBottom: `1px solid ${V3_COLORS.hairline}`, background: V3_COLORS.verifiedBg, color: V3_COLORS.verified }}>
                <span className="v3-num">{fmtZ(mv.time)}</span>
                <span><strong>{mv.kind.toUpperCase()}</strong> runway {mv.runway} · ROT {mv.rot.toFixed(0)} s</span>
              </div>
            ))}
            {commandsPassed.length === 0 && movements.length === 0 && incidents.length === 0 && !flight.pending ? (
              <div style={{ padding: '8px 10px', color: V3_COLORS.inkSecondary }}>No commands issued to this flight yet.</div>
            ) : (
              commandsPassed.map((m, i) => (
                <div key={'cmd' + i} style={{ display: 'flex', gap: 8, padding: '5px 8px', borderBottom: i === commandsPassed.length - 1 ? 0 : `1px solid ${V3_COLORS.hairline}` }}>
                  <span className="v3-num" style={{ color: V3_COLORS.inkMuted, flexShrink: 0 }}>{fmtZ(m.time)}</span>
                  <strong style={{ color: m.channel === 'INTPH' ? V3_COLORS.verified : V3_COLORS.action, flexShrink: 0 }}>
                    {m.channel === 'INTPH' ? 'INTPH' : m.from}
                  </strong>
                  <span>{m.text}</span>
                </div>
              ))
            )}
          </div>
        </section>

        {/* Full Radio Log */}
        <section aria-label="Radio logs for flight">
          <h4 style={{ margin: '0 0 6px', fontSize: 11, fontWeight: 700, letterSpacing: '0.05em', textTransform: 'uppercase', color: V3_COLORS.inkSecondary }}>
            Radio log ({flightLogs.length})
          </h4>
          <div style={{ border: `1px solid ${V3_COLORS.hairline}`, borderRadius: 4, background: V3_COLORS.panel, maxHeight: 220, overflowY: 'auto', fontSize: 12 }}>
            {flightLogs.length === 0 ? (
              <div style={{ padding: '8px 10px', color: V3_COLORS.inkSecondary }}>No radio transmissions logged for this flight.</div>
            ) : (
              flightLogs.map((m, i) => (
                <div
                  key={'rad' + i}
                  style={{
                    display: 'flex',
                    gap: 8,
                    padding: '5px 8px',
                    borderBottom: i === flightLogs.length - 1 ? 0 : `1px solid ${V3_COLORS.hairline}`,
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
                  <span style={{ fontSize: 10, fontWeight: 700, color: V3_COLORS.inkSecondary, flexShrink: 0 }}>{m.channel}</span>
                  <strong style={{ flexShrink: 0, color: m.from === 'TOWER' ? V3_COLORS.action : V3_COLORS.ink }}>{m.from}</strong>
                  <span>{m.text}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 12 }}>
        <button type="button" className="v3-btn" onClick={onLocate}>Locate on field</button>
        <button type="button" className="v3-btn primary" onClick={onClose}>Close</button>
      </div>
    </Dialog>
  )
}
