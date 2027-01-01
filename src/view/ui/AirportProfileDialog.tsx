import { useEffect, useMemo, useState, type ReactNode } from 'react'
import { buildAirportProfile, getAirport, type AirportProfileSimInput } from '../../model/airports'
import { formatAircraftCode, formatAircraftFullName } from '../../model/data/aircraft-names'
import { time } from '../../controller/core'
import { AirlineLogo, Dialog, TabGroup } from './primitives'
import { AirportSchematicMap } from './AirportSchematicMap'
import { HorizontalShareBar, PolygonWindRose } from './AirportCharts'

const INITIAL_ROWS = 5

function fmtPct(share: number): string {
  const pct = share * 100
  if (pct > 0 && pct < 1) return '<1%'
  return `${Math.round(pct)}%`
}

function fmtCoord(val: number, pos: string, neg: string): string {
  return `${Math.abs(val).toFixed(2)}° ${val >= 0 ? pos : neg}`
}

function fmtSurface(surface: string): string {
  if (surface === 'CONTAMINATED') return 'Standing water'
  return surface.charAt(0) + surface.slice(1).toLowerCase()
}

export type AirportDialogTab = 'airport' | 'byoa' | 'shift'

export function AirportProfileDialog({
  airportId,
  s,
  initialTab,
  byoaPanel,
  onClose,
}: {
  airportId: string
  s?: AirportProfileSimInput
  initialTab?: AirportDialogTab
  byoaPanel?: ReactNode
  onClose: () => void
}) {
  const resolveTab = (requested?: AirportDialogTab): AirportDialogTab => {
    if (requested === 'byoa' && !s && byoaPanel) return 'byoa'
    if (requested === 'shift' && s?.stats) return 'shift'
    return 'airport'
  }
  const [tab, setTab] = useState<AirportDialogTab>(() => resolveTab(initialTab))
  useEffect(() => {
    setTab(resolveTab(initialTab))
  }, [initialTab, !!s, !!byoaPanel])
  const [trafficOpen, setTrafficOpen] = useState(false)
  const [weatherOpen, setWeatherOpen] = useState(false)
  const [carrierLimit, setCarrierLimit] = useState(INITIAL_ROWS)
  const [typeLimit, setTypeLimit] = useState(INITIAL_ROWS)

  const mod = useMemo(() => getAirport(airportId), [airportId])
  // Compute directly on render so in-place SimState mutations (windObservations, METAR, runways) stay live.
  const profile = buildAirportProfile(mod, s)

  const visibleCarriers = profile.traffic.carriers.slice(0, carrierLimit)
  const remCarriers = Math.max(0, profile.traffic.carriers.length - visibleCarriers.length)
  const visibleTypes = profile.traffic.types.slice(0, typeLimit)
  const remTypes = Math.max(0, profile.traffic.types.length - visibleTypes.length)

  const hasLiveWind = !!profile.weather.live && profile.weather.live.avgSpeedKt !== null
  const avgRotText = s?.stats && s.stats.movements > 0 && Number.isFinite(s.stats.avgRot)
    ? `${Math.round(s.stats.avgRot)} s`
    : '—'
  const clockText = s
    ? `${String(Math.floor(s.zulu / 3600) % 24).padStart(2, '0')}:${String(Math.floor((s.zulu / 60) % 60)).padStart(2, '0')}Z`
    : '—'
  const remoteText = profile.parking.remoteStands ? `, ${profile.parking.remoteStands} remote` : ''
  const marsText = profile.parking.marsStands ? `, ${profile.parking.marsStands} MARS` : ''
  const heliText = profile.parking.charterHeliBays > 0
    ? `, ${profile.parking.charterHeliBays} ${profile.parking.charterHeliBays === 1 ? 'heli bay' : 'heli bays'}`
    : ''
  const marsChildCount = Math.max(0, profile.counts.totalStandSlots - profile.counts.activeStands)
  const slotNote =
    marsChildCount > 0
      ? ` (${profile.counts.totalStandSlots} total slots incl. ${marsChildCount} MARS child bays / ${profile.counts.marsParents} pairs)`
      : ''
  const parkingSub = `${profile.parking.contactGates} gates, ${profile.parking.cargoStands} cargo${remoteText}${marsText}${heliText}${slotNote}`

  return (
    <Dialog
      title={`${profile.name} (${profile.id})`}
      onClose={onClose}
      width={760}
      className="v3-airport-dialog"
    >
      <div className="v3-ap-root">
        {s?.stats && (
          <div className="v3-ap-tabs-row">
            <TabGroup
              label="Airport profile views"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'airport', label: 'Airport' },
                { id: 'shift', label: 'Shift' },
              ]}
            />
          </div>
        )}

        {!s && byoaPanel && (
          <div className="v3-ap-tabs-row">
            <TabGroup
              label="Airport and BYOA views"
              value={tab}
              onChange={setTab}
              tabs={[
                { id: 'airport', label: 'Airport' },
                { id: 'byoa', label: 'BYOA' },
              ]}
            />
          </div>
        )}

        {!s && byoaPanel && tab === 'byoa' && byoaPanel}

        {((!s && (!byoaPanel || tab === 'airport')) || (s && tab === 'airport')) && (
          <>
            <div className="v3-ap-overview">
              <div className="v3-ap-map-frame">
                <AirportSchematicMap
                  geometry={profile.schematic}
                  airportId={profile.id}
                  variationDeg={profile.variationDeg}
                />
              </div>

              <dl className="v3-ap-facts">
                <div className="v3-ap-fact">
                  <dt>Runways</dt>
                  <dd>{profile.counts.runwayStrips}</dd>
                  <small>{profile.counts.runwayEnds} ends</small>
                </div>
                <div className="v3-ap-fact">
                  <dt>Taxiways</dt>
                  <dd>{profile.counts.taxiways}</dd>
                  <small>{profile.counts.exits} runway exits</small>
                </div>
                <div className="v3-ap-fact">
                  <dt>Active stands</dt>
                  <dd>{profile.counts.activeStands}</dd>
                  <small>{parkingSub}</small>
                </div>
                <div className="v3-ap-fact">
                  <dt>Elevation</dt>
                  <dd>{profile.elevationFt} ft</dd>
                  <small>
                    Variation {profile.variationDeg >= 0 ? '+' : '−'}
                    {Math.abs(profile.variationDeg)}°
                  </small>
                </div>
                <div className="v3-ap-fact" style={{ gridColumn: '1 / -1' }}>
                  <dt>Coordinates</dt>
                  <dd className="v3-ap-code">
                    {fmtCoord(profile.arp.lat, 'N', 'S')} {fmtCoord(profile.arp.lon, 'E', 'W')}
                  </dd>
                </div>
              </dl>
            </div>

            {profile.runways.length > 0 && (
              <div className="v3-ap-table-wrap">
                <table className="v3-ap-table">
                  <thead>
                    <tr>
                      <th>Runway</th>
                      <th className="num">Length</th>
                      <th className="num">Width</th>
                      <th className="num">TORA</th>
                      <th>ILS</th>
                      {s && <th className="num">Flow wind</th>}
                      {s && <th className="num">Crosswind</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {profile.runways.map(r => (
                      <tr key={r.key}>
                        <td>
                          <span className="v3-ap-code">
                            {r.endA} and {r.endB}
                          </span>
                          {r.activeEnd && !r.closed && (
                            <span className="v3-ap-basis" style={{ marginLeft: 8 }}>
                              Active {r.activeEnd}
                            </span>
                          )}
                          {r.closed && <span className="v3-ap-exception">Closed</span>}
                        </td>
                        <td className="num">{r.lengthM.toLocaleString('en-US')} m</td>
                        <td className="num">{r.widthM} m</td>
                        <td className="num">{r.toraM.toLocaleString('en-US')} m</td>
                        <td>
                          <span className="v3-ap-code">{r.ilsCategory}</span>
                          {r.glideDeg !== null ? ` ${r.glideDeg.toFixed(1)}°` : ''}
                        </td>
                        {s && (
                          <td className="num">
                            {r.headwindKt === undefined
                              ? '—'
                              : r.headwindKt >= 0
                                ? `Headwind ${r.headwindKt} kt`
                                : `Tailwind ${Math.abs(r.headwindKt)} kt`}
                          </td>
                        )}
                        {s && (
                          <td className="num">
                            {r.crosswindKt === undefined ? '—' : `${r.crosswindKt} kt`}
                          </td>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}

            <section className="v3-ap-section">
              <button
                type="button"
                className="v3-ap-disclosure"
                aria-expanded={trafficOpen}
                aria-controls="ap-traffic-panel"
                onClick={() => setTrafficOpen(v => !v)}
              >
                <span>Traffic</span>
                <span className="v3-ap-disclosure-meta">
                  <span>
                    {profile.traffic.carriers.length} airlines, {profile.traffic.types.length} types
                  </span>
                  <span className={'v3-ap-disclosure-cue' + (trafficOpen ? ' open' : '')} aria-hidden="true">
                    ›
                  </span>
                </span>
              </button>

              {trafficOpen && (
                <div id="ap-traffic-panel" className="v3-ap-disclosure-body">
                  <p className="v3-ap-basis">{profile.traffic.basisLabel}</p>
                  {profile.traffic.carriers.length === 0 ? (
                    <p className="v3-ap-basis">No airline mix configured.</p>
                  ) : (
                    <div className="v3-ap-traffic-grid">
                      <div className="v3-ap-subcol">
                        <h3>Airlines</h3>
                        <ul className="v3-ap-share-list">
                          {visibleCarriers.map(c => (
                            <li key={c.icao} className="v3-ap-share-row">
                              <div className="v3-ap-share-label">
                                <AirlineLogo callsign={c.icao} name={c.name} size={20} />
                                <span>{c.name}</span>
                              </div>
                              <HorizontalShareBar
                                share={c.share}
                                valueLabel={fmtPct(c.share)}
                                tone="ink"
                              />
                            </li>
                          ))}
                        </ul>
                        {remCarriers > 0 && (
                          <button
                            type="button"
                            className="v3-ap-show-more"
                            onClick={() => setCarrierLimit(n => Math.min(profile.traffic.carriers.length, n + 5))}
                          >
                            Show more ({remCarriers} remaining)
                          </button>
                        )}
                      </div>

                      <div className="v3-ap-subcol">
                        <h3>Aircraft types</h3>
                        <ul className="v3-ap-share-list">
                          {visibleTypes.map(t => (
                            <li key={t.type} className="v3-ap-share-row">
                              <div className="v3-ap-share-label">
                                <span className="v3-ap-code" title={formatAircraftFullName(t.type)}>
                                  {formatAircraftCode(t.type)}
                                </span>
                                <span className="v3-ap-wake">{t.wake}</span>
                                {t.isHeli && <span>Heli</span>}
                              </div>
                              <HorizontalShareBar
                                share={t.share}
                                valueLabel={fmtPct(t.share)}
                                tone={t.isHeli ? 'arrival' : 'emerald'}
                              />
                            </li>
                          ))}
                        </ul>
                        {remTypes > 0 && (
                          <button
                            type="button"
                            className="v3-ap-show-more"
                            onClick={() => setTypeLimit(n => Math.min(profile.traffic.types.length, n + 5))}
                          >
                            Show more ({remTypes} remaining)
                          </button>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              )}
            </section>

            <section className="v3-ap-section">
              <button
                type="button"
                className="v3-ap-disclosure"
                aria-expanded={weatherOpen}
                aria-controls="ap-weather-panel"
                onClick={() => setWeatherOpen(v => !v)}
              >
                <span>Weather</span>
                <span className="v3-ap-disclosure-meta">
                  <span>{profile.weather.presets.length} preset states</span>
                  <span className={'v3-ap-disclosure-cue' + (weatherOpen ? ' open' : '')} aria-hidden="true">
                    ›
                  </span>
                </span>
              </button>

              {weatherOpen && (
                <div id="ap-weather-panel" className="v3-ap-disclosure-body">
                  <div className="v3-ap-weather-top">
                    <PolygonWindRose presets={profile.weather.presets} live={profile.weather.live} />

                    <div className="v3-ap-wx-right">
                      <div>
                        <h3>Preset wind bands</h3>
                        <div className="v3-ap-band-list" style={{ marginTop: 8 }}>
                          {profile.weather.windBands.map(b => (
                            <div key={b.label} className="v3-ap-band-row">
                              <span>{b.label}</span>
                              <HorizontalShareBar share={b.share} valueLabel={fmtPct(b.share)} tone="arrival" />
                            </div>
                          ))}
                        </div>
                      </div>

                      <dl className="v3-ap-drift-grid">
                        <div>
                          <dt>Wind drift range</dt>
                          <dd>
                            {profile.weather.driftBounds.windMinKt}–{profile.weather.driftBounds.windMaxKt} kt
                          </dd>
                        </div>
                        <div>
                          <dt>QNH drift range</dt>
                          <dd>
                            {profile.weather.driftBounds.qnhMinHpa}–{profile.weather.driftBounds.qnhMaxHpa} hPa
                          </dd>
                        </div>
                        <div>
                          <dt>Ceiling drift range</dt>
                          <dd>
                            {profile.weather.driftBounds.ceilingMinFt}–{profile.weather.driftBounds.ceilingMaxFt} ft
                          </dd>
                        </div>
                        <div>
                          <dt>Visibility drift range</dt>
                          <dd>
                            {profile.weather.driftBounds.visMinM}–{profile.weather.driftBounds.visMaxM} m
                          </dd>
                        </div>
                      </dl>
                    </div>
                  </div>

                  <div className="v3-ap-table-wrap">
                    <table className="v3-ap-table">
                      <thead>
                        <tr>
                          <th>Preset</th>
                          <th className="num">Wind</th>
                          <th className="num">Visibility</th>
                          <th className="num">Ceiling</th>
                          <th>Surface</th>
                          <th className="num">Temp</th>
                        </tr>
                      </thead>
                      <tbody>
                        {profile.weather.presets.map(p => (
                          <tr key={p.id}>
                            <td>
                              {p.label}
                              {p.lvp && <span className="v3-ap-exception">LVP</span>}
                            </td>
                            <td className="num">
                              {p.windDir}° {p.windSpeedKt} kt
                              {p.gustKt > p.windSpeedKt ? ` gust ${p.gustKt}` : ''}
                            </td>
                            <td className="num">{p.visibilityM} m</td>
                            <td className="num">{p.ceilingFt} ft</td>
                            <td>{fmtSurface(p.surface)}</td>
                            <td className="num">{p.temperatureC}°C</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                  {profile.weather.live && (
                    <div>
                      <p className="v3-ap-basis" style={{ marginBottom: 6 }}>
                        Live 2-minute wind average:{' '}
                        {hasLiveWind
                          ? `${profile.weather.live.avgDirectionDeg === null ? 'Variable' : `${profile.weather.live.avgDirectionDeg}°`} at ${profile.weather.live.avgSpeedKt} kt`
                          : 'Awaiting samples'}
                      </p>
                      {profile.weather.live.metar && (
                        <p className="v3-ap-metar">{profile.weather.live.metar}</p>
                      )}
                    </div>
                  )}

                  <p className="v3-ap-basis">{profile.weather.note}</p>
                </div>
              )}
            </section>
          </>
        )}

        {s && tab === 'shift' && s.stats && (
          <dl className="v3-ap-shift-grid">
            <div>
              <dt>Seed</dt>
              <dd className="v3-ap-code">{s.seed}</dd>
            </div>
            <div>
              <dt>Clock</dt>
              <dd>{clockText}</dd>
            </div>
            <div>
              <dt>Elapsed</dt>
              <dd>{time(s.time, false)}</dd>
            </div>
            <div>
              <dt>Movements</dt>
              <dd>{s.stats.movements}</dd>
            </div>
            <div>
              <dt>Safety rating</dt>
              <dd>{s.stats.safety.toFixed(0)}%</dd>
            </div>
            <div>
              <dt>Go-arounds</dt>
              <dd>{s.stats.goArounds}</dd>
            </div>
            <div>
              <dt>Avg ROT</dt>
              <dd>{avgRotText}</dd>
            </div>
          </dl>
        )}
      </div>
    </Dialog>
  )
}
