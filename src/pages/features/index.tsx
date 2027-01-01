import { useMemo, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SITE_METADATA } from '../../controller/siteInfo'
import { AIRCRAFT_SHOWCASE, AIRLINE_SHOWCASE, codeClass } from '../../view/assets/fleetShowcase'
import { formatAircraftCode, formatAircraftFullName } from '../../model/data/aircraft-names'
import { InfoDocLayout } from '../shared/InfoDocLayout'

const FEATURES_SECTIONS = [
  { id: 'feat-overview', label: 'Overview' },
  { id: 'feat-atc', label: 'Tower, Ground & Approach' },
  { id: 'feat-safety', label: 'Safety & TCAS II' },
  { id: 'feat-airfield', label: 'Alder Island Airfield' },
  { id: 'feat-apron', label: 'Apron, GSE & Turnarounds' },
  { id: 'feat-aircraft', label: 'All 30 aircraft SVGs' },
  { id: 'feat-liveries', label: 'All 65 airline liveries' },
  { id: 'feat-modes', label: 'Modes, Weather & UI' },
  { id: 'feat-tech', label: 'Offline, Privacy & Engine' },
] as const

const FEATURES_META = [
  { label: 'Airport', value: 'ADLER', mono: true },
  { label: 'Stands', value: '94 primary', mono: true },
  { label: 'Aircraft SVGs', value: AIRCRAFT_SHOWCASE.length, mono: true },
  { label: 'Liveries', value: AIRLINE_SHOWCASE.length, mono: true },
] as const

const AIRFIELD_ROWS: readonly [string, string, string][] = [
  ['Parallel runways', '08L/26R, 08R/26L', 'Symmetric 3,800 × 60 m strips with 30° rapid-exit taxiways (A1–A8, D1–D8) and 110 m Code 4F hold-short setbacks.'],
  ['Surface graph', '613 nodes, 1,192 edges', 'One-way collector pairs (TWY A/B/C/D) plus dual midfield alleys (L1–L6) for crossing-free flows.'],
  ['Pier A (Code C)', '32 contact gates', 'A01–A32 along both sides of Pier A for turboprops, regional jets, and narrowbodies.'],
  ['Pier B (C + E MARS)', '24 primary + 20 MARS', 'B01–B14 Code C west; B15–B24 Code E MARS parents east, each converting to two Code C child bays.'],
  ['Pier C (E + F)', '20 widebody gates', 'C01–C10 Code E west; C11–C20 east with Code F tips (C11, C20) for AV88 and BR48 aircraft.'],
  ['East Remote', '8 stands (R02–R09)', 'Off-spine Code C remote bays with apron-bus and mobile-stairs handling.'],
  ['East Cargo', '4 stands (F01–F04)', 'Two Code F and two Code E freighter pads with zero passenger jetbridges.'],
  ['Charter & Heli', '6 helipads (HLI00–HLI05)', '110 m pitch pads served by a dedicated north VFR rotorcraft corridor clear of jet ILS paths.'],
  ['Airfield support', '9 depots, 4 facilities', 'GSE staging pockets, central catering garage, remote depot, Beacon Tower, North/South RFFS (4 bays each), and Fuel Farm.'],
]

const MODES_ROWS: readonly [string, string][] = [
  ['Guided tutorial', '60–90 second first flight covering landing, taxi-in, full accelerated turnaround, pushback, takeoff, and Departure handoff.'],
  ['Shift, Endless & Sandbox', 'Structured timed shifts, continuous open play, or free experimentation with weather and traffic controls.'],
  ['Traffic density', 'Light, Medium, Heavy, and Ultra settings scaled deterministically across the live timetable bank.'],
  ['Weather & LVP', 'Calm, rain, crosswind shifts, low-visibility procedures (LVP), and wind-driven runway configuration flips.'],
  ['Airfield lighting', 'Independent controls for approach lights, runway lights, PAPI, and taxiway lights across Auto, Obsidian, Dusk, and Night themes.'],
  ['Time & desk controls', 'Persistent 1x–10x sim speed, global Space play/pause, Field/Radar/Wx views, and keyboard-first shortcuts.'],
]

export function FeaturesPage() {
  const [query, setQuery] = useState('')
  const filteredAirlines = useMemo(() => {
    const q = query.trim().toLowerCase()
    if (!q) return AIRLINE_SHOWCASE
    return AIRLINE_SHOWCASE.filter(
      a => a.icao.toLowerCase().includes(q) || a.name.toLowerCase().includes(q),
    )
  }, [query])

  return (
    <InfoDocLayout
      currentPage="features"
      title="Features"
      lead={
        <>
          {SITE_METADATA.appName} delivers full tower, ground, approach, and apron operations inside
          one browser tab — zero servers, zero trackers, zero installs. Run dual 3,800 m runways,
          94 primary stands, 6 helipads, 30 hand-crafted CAD aircraft SVGs, and 65 original airline
          liveries at a deterministic 60 Hz tick rate.
        </>
      }
      tocLabel="Features sections"
      mobileTocLabel="Features mobile sections"
      sections={FEATURES_SECTIONS}
      sidebarMeta={FEATURES_META}
      sidebarAction={{ label: 'Open the tower', href: './' }}
      footerRight={{ label: 'How to play', href: './how-to-play.html' }}
      wide
    >
      <section id="feat-overview" className="pp-section pp-section-first" aria-labelledby="feat-overview-h">
        <h2 id="feat-overview-h" className="pp-sr-heading">
          Overview
        </h2>
        <dl className="pp-glance">
          <div>
            <dt>Primary stands</dt>
            <dd>94 (114 nodes)</dd>
          </div>
          <div>
            <dt>Aircraft SVGs</dt>
            <dd>{AIRCRAFT_SHOWCASE.length} CAD (+4 proc.)</dd>
          </div>
          <div>
            <dt>Airline liveries</dt>
            <dd>{AIRLINE_SHOWCASE.length} fictional</dd>
          </div>
          <div>
            <dt>Simulation</dt>
            <dd>60 Hz offline</dd>
          </div>
        </dl>
        <p>
          Nothing teleports and nothing fakes state. Every airframe lands, vacates on 30° rapid-exit
          taxiways, taxis without crossing active runways, gets serviced by physical ground vehicles,
          pushes back on a tug, departs, and hands off — with live fuel, baggage, stand, and
          timetable records conserved from first contact to radar climb.
        </p>
        <figure className="info-doc-figure">
          <img
            src="./guide/workspace-overview.webp"
            alt="Fly From ADLER desktop workspace showing arrival queue, radar, interactive airfield, flight control dock, timetable, and strips"
            loading="lazy"
          />
          <figcaption>
            Full desktop tower desk: fixed-column arrival queue, 15 NM radar, vector airfield,
            unified control dock, live timetable, and urgency-sorted strips.
          </figcaption>
        </figure>
      </section>

      <section id="feat-atc" className="pp-section" aria-labelledby="feat-atc-h">
        <h2 id="feat-atc-h">Tower, Ground &amp; Approach ATC</h2>
        <p>
          Most browser ATC games dump planes straight onto one preset glideslope. Here arrivals
          enter on regional fixes awaiting your runway assignment, sequence through a hybrid
          FIFO/distance queue, and transmit across one real half-duplex radio channel.
        </p>
        <ul>
          <li>
            <strong>Smart hybrid arrival queue:</strong> Pre-final flights keep FIFO clearance
            order; established final traffic locks distance order. Trailers leave holding orbits
            early behind inbound leaders when projected track gap (at least 6 NM or wake/LVP
            minimum) and ETA spacing stay safe against overtaking.
          </li>
          <li>
            <strong>Full approach vectoring:</strong> Hover-preview runway paths before clicking;
            tune altitude, speed, heading, min speed, extend downwind, parallel sidesteps, and
            instant go-arounds.
          </li>
          <li>
            <strong>Real NATS-inspired separation:</strong> UK RECAT-EU style wake turbulence, BR52
            Heavy treatment, 6 NM LVP separation, Line Up and Wait (LUAW), conditional clearances,
            crosswind limits, and wind-driven runway flips.
          </li>
          <li>
            <strong>Deadlock-aware ground &amp; reverse tow:</strong> Crossing-free one-way
            collectors and dual midfield alleys, dynamic wingspan pushback locks, and tug-plus-escort
            reverse towing (<code className="info-doc-code">REV 60</code>).
          </li>
          <li>
            <strong>Authentic VHF radio &amp; voice:</strong> Queued, Transmitting, and Readback
            stages, occasional pilot readback errors you must verify, CLI commands, and natural
            OS/browser neural voice prioritization with CAP 413 phraseology.
          </li>
        </ul>
        <figure className="info-doc-figure">
          <img
            src="./diagrams/09_land_to_takeoff_ops.webp"
            alt="Full land-to-takeoff operational sequence across Tower, Ground, ramp turnaround, and Departure"
            loading="lazy"
          />
          <figcaption>
            End-to-end operational lifecycle linking Approach, Tower, Ground, Ramp, and Departure.
          </figcaption>
        </figure>
      </section>

      <section id="feat-safety" className="pp-section" aria-labelledby="feat-safety-h">
        <h2 id="feat-safety-h">Safety &amp; TCAS II</h2>
        <p>
          Airborne traffic actively protects itself with deterministic TCAS II v7.1 logic while the
          airfield monitor watches every runway hold bar, wake gap, and conflict pair.
        </p>
        <details className="info-doc-details" open>
          <summary>TCAS II v7.1 &amp; rotorcraft see-and-avoid</summary>
          <div className="info-doc-details-body">
            <ul>
              <li>
                Pairwise Mode S coordination prevents dual climbs or dual descents during vertical
                Resolution Advisories (RA), with multi-intruder complementarity checks.
              </li>
              <li>
                RAs inhibit below 1,000 ft AGL per ICAO Annex 10; fixed-wing flights display live
                TA/RA badges and smoothly recapture the glideslope once clear of conflict.
              </li>
              <li>
                Civil helicopters run TA-only alerts paired with VFR see-and-avoid: yielding traffic
                slows or hovers, climbs +350 ft, breaks right, and resets to approach if needed.
              </li>
            </ul>
          </div>
        </details>
        <details className="info-doc-details">
          <summary>Incursion alerts, timetable sync &amp; incident replay</summary>
          <div className="info-doc-details-body">
            <p>
              STCA proximity alerts, runway incursion callouts, wake violations, and replayable
              incident logs expose every mistake. Physical collisions mark both aircraft as{' '}
              <code className="info-doc-code">COLLISION</code> on the timetable and cancel linked
              un-departed onward legs instead of leaving phantom Airborne entries.
            </p>
          </div>
        </details>
      </section>

      <section id="feat-airfield" className="pp-section" aria-labelledby="feat-airfield-h">
        <h2 id="feat-airfield-h">Alder Island Airfield (ADLER)</h2>
        <p>
          Built as a reclaimed-island midfield hub on an 8,400 × 5,600 m grid, every node, fillet,
          stop bar, stand envelope, and service road passes automated airport validation before
          every build.
        </p>
        <table className="pp-table">
          <thead>
            <tr>
              <th>Zone</th>
              <th>Capacity</th>
              <th>Operational role</th>
            </tr>
          </thead>
          <tbody>
            {AIRFIELD_ROWS.map(([zone, cap, desc]) => (
              <tr key={zone}>
                <td>{zone}</td>
                <td>
                  <code className="info-doc-code">{cap}</code>
                </td>
                <td>{desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section id="feat-apron" className="pp-section" aria-labelledby="feat-apron-h">
        <h2 id="feat-apron-h">Apron, GSE &amp; Turnarounds</h2>
        <p>
          Zoom into any pier to watch a full IGOM turnaround unfold with real service-road traffic,
          fueling tankers, baggage trains, glass-roofed jetbridges, and animated ramp crews.
        </p>
        <ul>
          <li>
            <strong>Complete turnaround state machine:</strong> Shutdown and beacon gate, bridge or
            airstairs docking, deboarding, parallel servicing, service clear, boarding, retract, and
            pushback release.
          </li>
          <li>
            <strong>Exact-once service dispatch:</strong> Baggage and fuel jobs execute once per
            turnaround with zero duplicate re-dispatches when vehicles return or refill at the Fuel
            Farm gantry.
          </li>
          <li>
            <strong>60 Hz physics &amp; ARFF:</strong> Ackermann steering and articulated dollies
            synced to a Rapier2D WASM collision layer, plus 4-bay North/South RFFS fire stations.
          </li>
          <li>
            <strong>Zoom-LOD people &amp; 14 crew roles:</strong> Passengers stream through frosted
            jetbridges while marshallers, wing-walkers, headset agents, loaders, fuelers, cleaners,
            and ARFF staff appear smoothly as you zoom in.
          </li>
        </ul>
      </section>

      <section id="feat-aircraft" className="pp-section" aria-labelledby="feat-aircraft-h">
        <h2 id="feat-aircraft-h">All {AIRCRAFT_SHOWCASE.length} Aircraft SVGs</h2>
        <p>
          Every silhouette below is a top-down CAD SVG catalog illustration scaled by real wingspan
          and fuselage length so Code F superheavies dwarf regional jets side by side. The live
          airfield canvas renders procedural aircraft silhouettes for all 34 types (including{' '}
          <code className="info-doc-code">CS71</code>, <code className="info-doc-code">AV3H</code>,{' '}
          <code className="info-doc-code">AG39</code>, and{' '}
          <code className="info-doc-code">SK94</code> with spinning rotors and props).
        </p>
        <div className="feat-svg-grid">
          {AIRCRAFT_SHOWCASE.map(ac => {
            const displayCode = formatAircraftCode(ac.code)
            const fullName = formatAircraftFullName(ac.code)
            return (
              <article key={ac.code} className="feat-ac-card" title={fullName}>
                <div className="feat-ac-art">
                  <img src={ac.src} alt={`${displayCode} top-down CAD SVG silhouette`} loading="lazy" />
                </div>
                <div className="feat-ac-meta">
                  <strong className="feat-code">{displayCode}</strong>
                  <span>{codeClass(ac.spanM)}</span>
                </div>
                <div className="feat-ac-dims">
                  {ac.spanM.toFixed(1)} × {ac.lengthM.toFixed(1)} m
                </div>
              </article>
            )
          })}
        </div>
      </section>

      <section id="feat-liveries" className="pp-section" aria-labelledby="feat-liveries-h">
        <h2 id="feat-liveries-h">All {AIRLINE_SHOWCASE.length} Airline Liveries</h2>
        <p>
          Every carrier below is 100% fictional — zero real-world trademarks or licensing risk —
          with its own matching badge logo, tailfin SVG, and full side-fuselage livery SVG shipped
          offline inside the shared asset bundle. Of these {AIRLINE_SHOWCASE.length} SVG livery sets,
          53 are wired into the simulation registry today and 12 ship as showcase art sets.
        </p>
        <div className="feat-filter-row">
          <label htmlFor="feat-livery-filter">Filter liveries</label>
          <input
            id="feat-livery-filter"
            type="search"
            className="feat-filter"
            value={query}
            onChange={e => setQuery(e.target.value)}
            placeholder="Search ICAO or name (e.g. ALB, Cargo, Heli)"
          />
          <span className="feat-filter-count">
            {filteredAirlines.length} of {AIRLINE_SHOWCASE.length}
          </span>
        </div>
        <div className="feat-livery-grid">
          {filteredAirlines.map(al => (
            <article key={al.icao} className="feat-livery-card">
              <div className="feat-livery-head">
                <img
                  className="feat-livery-badge"
                  src={al.badgeSrc}
                  alt={`${al.name} badge logo`}
                  loading="lazy"
                />
                <div className="feat-livery-id">
                  <strong className="feat-code">{al.icao}</strong>
                  <span>{al.name}</span>
                </div>
                <img
                  className="feat-livery-tail"
                  src={al.tailSrc}
                  alt={`${al.name} tailfin`}
                  loading="lazy"
                />
              </div>
              <div className="feat-livery-art">
                <img
                  src={al.liverySrc}
                  alt={`${al.name} side fuselage livery`}
                  loading="lazy"
                />
              </div>
            </article>
          ))}
        </div>
      </section>

      <section id="feat-modes" className="pp-section" aria-labelledby="feat-modes-h">
        <h2 id="feat-modes-h">Modes, Weather &amp; UI</h2>
        <table className="pp-table">
          <thead>
            <tr>
              <th>Feature</th>
              <th>What it does</th>
            </tr>
          </thead>
          <tbody>
            {MODES_ROWS.map(([name, desc]) => (
              <tr key={name}>
                <td>{name}</td>
                <td>{desc}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="info-doc-diagrams">
          <figure className="info-doc-figure">
            <img
              src="./guide/radar-view.webp"
              alt="15 NM radar view displaying inbound fixes, approach trails, and separation rings"
              loading="lazy"
            />
            <figcaption>15 NM radar scope with live flight trails and separation rings.</figcaption>
          </figure>
          <figure className="info-doc-figure">
            <img
              src="./guide/flight-control-row.webp"
              alt="Flight control panel showing target clearances, runway selector, stand assignment, and exit preferences"
              loading="lazy"
            />
            <figcaption>
              Flight control dock with live telemetry, stand reassignment, and exit preference.
            </figcaption>
          </figure>
        </div>
      </section>

      <section id="feat-tech" className="pp-section" aria-labelledby="feat-tech-h">
        <h2 id="feat-tech-h">Offline, Privacy &amp; Engine</h2>
        <ul>
          <li>
            <strong>Deterministic MVC simulation:</strong> 100% DOM-free engine core using seeded
            PRNG for reproducible rewind, replay, and headless trace debugging.
          </li>
          <li>
            <strong>Read-only vector canvas:</strong> High-DPI airfield renderer powered by reusable
            local SVGs with zero external CDN requests.
          </li>
          <li>
            <strong>Encrypted local saves &amp; reload guard:</strong> Shift saves reside inside
            encrypted IndexedDB storage with <code className="info-doc-code">⌘S</code> quick save
            and unsaved-progress reload protection.
          </li>
          <li>
            <strong>Zero-bloat offline PWA:</strong> Service worker precaches the app shell and
            shared asset bundle while lazy-caching diagrams and guide screenshots on first view.
          </li>
          <li>
            <strong>Privacy-first &amp; MIT open source:</strong> Zero cookies, zero accounts, zero
            analytics — inspect <a href="./architecture.html">Architecture and internals</a> or the{' '}
            <a href="./privacy.html">Privacy policy</a>.
          </li>
        </ul>
      </section>
    </InfoDocLayout>
  )
}

if (typeof document !== 'undefined') {
  const root = document.getElementById('root')
  if (root) createRoot(root).render(<FeaturesPage />)
}
