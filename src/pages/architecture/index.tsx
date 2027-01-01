import { createRoot } from 'react-dom/client'
import {
  AIRCRAFT_DIRECTORY,
  AIRLINE_DIRECTORY,
  ADLER_EXTRA_CARRIERS,
  LIVE_ENGINES,
  QUALITY_GATES,
  RUNTIME_FLOW_STEPS,
  SITE_INVENTORY,
  SITE_METADATA,
} from '../../controller/siteInfo'
import { formatAircraftCode, formatAircraftFullName } from '../../model/data/aircraft-names'
import { InfoDocLayout } from '../shared/InfoDocLayout'

const ARCHITECTURE_SECTIONS = [
  { id: 'ai-metrics', label: 'At a glance' },
  { id: 'ai-big-picture', label: 'The big picture' },
  { id: 'ai-heartbeat', label: 'The heartbeat' },
  { id: 'ai-journey', label: 'One plane, start to finish' },
  { id: 'ai-deeper', label: 'Go deeper' },
  { id: 'ai-source', label: 'Read the code yourself' },
] as const

const ARCHITECTURE_META = [
  { label: 'Domains', value: SITE_INVENTORY.meceDomains, mono: true },
  { label: 'Assets', value: SITE_INVENTORY.svgAssets, mono: true },
  { label: 'Aircraft', value: SITE_INVENTORY.aircraftTypes, mono: true },
] as const

export function ArchitecturePage() {
  const meceStats = {
    domainCount: SITE_INVENTORY.meceDomains,
    subEngineCount: SITE_INVENTORY.meceSubEngines,
    byRate: SITE_INVENTORY.meceByRate,
  }
  const orchestratorCount = SITE_INVENTORY.orchestrators
  const svgCount = SITE_INVENTORY.svgAssets
  const liveryCount = SITE_INVENTORY.fictionalLiveries
  const adlerActive = AIRLINE_DIRECTORY.filter(entry => entry[5] !== null)

  return (
    <InfoDocLayout
      currentPage="architecture"
      title="How Fly From ADLER works under the hood"
      lead={
        <>
          When you clear a plane to land in {SITE_METADATA.appName}, there is no server answering on
          the other end. Everything happens right inside your browser tab — an island airport, its
          weather, radio delays, ground crews, and collision checks running like a small clockwork
          city sixty times a second.
        </>
      }
      sublead="Read the short overview below for the big ideas, then open any deep-dive section when you want the exact physics, rosters, or code paths."
      tocLabel="Architecture sections"
      mobileTocLabel="Architecture mobile sections"
      sections={ARCHITECTURE_SECTIONS}
      sidebarMeta={ARCHITECTURE_META}
      sidebarAction={{
        label: 'View source code',
        href: SITE_METADATA.repositoryUrl,
        external: true,
      }}
      footerRight={{ label: 'Privacy policy', href: './privacy.html' }}
      wide
    >
        <section id="ai-metrics" className="pp-section pp-section-first" aria-labelledby="ai-metrics-h">
          <h2 id="ai-metrics-h" className="pp-sr-heading">
            At a glance
          </h2>
          <div className="info-doc-metrics">
            <div className="info-doc-metric">
              <strong>{svgCount}</strong>
              <span>Bundled local SVG assets</span>
            </div>
            <div className="info-doc-metric">
              <strong>{liveryCount}</strong>
              <span>Fictional airline liveries</span>
            </div>
            <div className="info-doc-metric">
              <strong>{SITE_INVENTORY.aircraftTypes}</strong>
              <span>Simulated aircraft types</span>
            </div>
            <div className="info-doc-metric">
              <strong>{meceStats.domainCount}</strong>
              <span>MECE domain descriptors</span>
            </div>
          </div>
          <p>
            Every count here is checked directly against the live registries, fleet data, and asset
            manifests during testing so the documentation stays accurate as the game changes.
          </p>
        </section>

        <section id="ai-big-picture" className="pp-section" aria-labelledby="ai-big-picture-h">
          <h2 id="ai-big-picture-h">The big picture: keep the simulation away from the screen</h2>
          <p>
            Browser games turn messy quickly when physics, React components, and canvas drawing all
            start editing the same state. {SITE_METADATA.appName} avoids that by drawing one strict
            line down the middle of the codebase.
          </p>
          <p>
            On one side sits the simulation model. It has no idea what a browser window, button, or
            pixel is. It never touches <code className="info-doc-code">Math.random()</code> or the
            system clock — it uses its own seeded generator and deterministic hashes instead. That
            means giving it the same seed and the same clearances produces the same airport shift
            every time, which makes bugs easy to reproduce and 30-second rewinds dependable.
          </p>
          <p>
            On the other side sit the React interface and the 2D canvas. They read snapshots of the
            world and send back typed player commands through a thin controller layer. They never
            reach into an aircraft object and nudge it forward on their own.
          </p>
          <figure className="info-doc-figure info-doc-figure-spaced">
            <a href="./diagrams/01_game_architecture.webp" target="_blank" rel="noopener noreferrer">
              <img
                src="./diagrams/01_game_architecture.webp"
                alt="System architecture separating UI, controller, deterministic simulation, and read-only canvas"
              />
            </a>
            <figcaption>
              High-level separation between UI, controller, deterministic model, and read-only
              canvas. The current build runs 106 test suites.
            </figcaption>
          </figure>
        </section>

        <section id="ai-heartbeat" className="pp-section" aria-labelledby="ai-heartbeat-h">
          <h2 id="ai-heartbeat-h">The heartbeat: why not run everything every frame?</h2>
          <p>
            An airport does not need to recalculate every rule at the same speed. Ground vehicles
            steering around tight stand corners and aircraft tracking curved taxiway fillets need
            smooth sixty-times-a-second updates. Pilot collision-avoidance logic (TCAS) and wake
            checks stay responsive at four times a second. Fuel burn, weather drift, and timetable
            forecasts only need to tick once per second.
          </p>
          <p>
            Splitting work by cadence keeps frame times calm on laptops and phones while saving the
            fastest loop for motion your eyes actually catch. When you send a clearance, the plane
            does not teleport onto a new heading either — it waits in the radio queue for
            transmission and readback time before flying the change.
          </p>
          <figure className="info-doc-figure info-doc-figure-spaced">
            <a href="./diagrams/02_runtime_tick_loop.webp" target="_blank" rel="noopener noreferrer">
              <img
                src="./diagrams/02_runtime_tick_loop.webp"
                alt="Deterministic 60 Hz runtime tick loop with 4 Hz, 1 Hz, 0.5 Hz, and 0.2 Hz cadences"
                loading="lazy"
              />
            </a>
            <figcaption>
              How a player command flows through readback delays into the stratified 60 Hz tick
              loop and out to the read-only renderer.
            </figcaption>
          </figure>
        </section>

        <section id="ai-journey" className="pp-section" aria-labelledby="ai-journey-h">
          <h2 id="ai-journey-h">One plane, start to finish (no vanishing acts)</h2>
          <p>
            It is tempting in an ATC game to delete a plane once it parks and spawn a fresh one at
            the runway when traffic feels light. Here, each arriving airframe stays on the board. It
            lands, vacates onto a taxiway, rolls to a compatible stand, opens doors via jetbridge or
            airstairs, turns around with baggage and fuel trucks, flips into a departure, pushes
            back with a tug, taxis out, and climbs away.
          </p>
          <p>
            If a stand is blocked or a fuel hose is still hooked up, pushback simply waits instead
            of letting the aircraft clip straight through a service truck.
          </p>
          <figure className="info-doc-figure info-doc-figure-spaced">
            <a href="./diagrams/09_land_to_takeoff_ops.webp" target="_blank" rel="noopener noreferrer">
              <img
                src="./diagrams/09_land_to_takeoff_ops.webp"
                alt="Conserved land-to-takeoff airframe lifecycle from approach through turnaround and climb-out"
                loading="lazy"
              />
            </a>
            <figcaption>
              The conserved airframe lifecycle from approach through ground turnaround and
              departure climb-out.
            </figcaption>
          </figure>
        </section>

        <section id="ai-deeper" className="pp-section" aria-labelledby="ai-deeper-h">
          <h2 id="ai-deeper-h">Go deeper</h2>
          <p>
            Just like a good game manual, everything else folds away until you need it. Open any
            section below to read the details.
          </p>

          <div className="info-doc-disclosures">
            <details className="info-doc-details">
              <summary>Physics and rendering</summary>
              <div className="info-doc-details-body">
                <p>
                  The goal is simple: aircraft and ground trucks should feel heavy, predictable, and
                  grounded in the real geometry of the island — while still staying crisp on a phone
                  screen.
                </p>
                <h3 className="info-doc-subhead">In the air</h3>
                <p>
                  Airspeed reacts to altitude and temperature through a density ratio before the
                  wind triangle turns true airspeed into real groundspeed. Turns curve naturally
                  from bank angle rather than snapping to a new compass heading. Arrivals fly a
                  3.0° glideslope into the runway threshold, get sequenced onto a per-runway FIFO
                  and final-distance arrival queue (auto-holding trailing traffic so established
                  aircraft keep clean separation), and carry a 4 Hz TCAS II v7.1 pilot brain that
                  reacts to danger-close traffic after realistic crew delays. Helicopters run
                  traffic-advisory-only logic so they never execute fixed-wing climbs into a pad.
                </p>
                <h3 className="info-doc-subhead">On the ground</h3>
                <p>
                  Taxiing aircraft follow smooth circular corner fillets between taxiway edges so
                  nosewheels round turns instead of pivoting on the spot. Pushback locks reserve
                  the lane behind the tail based on wingspan separation. Support trucks (tugs, fuel
                  bowsers, catering loaders, baggage trains, buses, and fire tenders) run Pure
                  Pursuit and Ackermann steering with articulated trailer hitches, backed by a 60 Hz
                  Rapier2D WASM rigid-body collision layer that falls back cleanly if WASM cannot
                  start. Passengers and ramp crews stream through a typed-array pool capped at 2,000
                  people so the simulation avoids garbage-collection pauses during busy waves.
                </p>
                <h3 className="info-doc-subhead">How the canvas draws it</h3>
                <p>
                  Every frame, the HiDPI 2D canvas reads the latest snapshot and paints strictly
                  from bottom to top: surrounding water and seawall, graded turf and safety overruns,
                  dark asphalt runways and light concrete aprons, painted stop bars and red stand
                  envelopes, terminal roofs and glass jetbridges, vehicles and aircraft with shadow
                  offsets, and finally dynamic day/dusk/night lighting plus labels. Zoomed radar
                  views add recorded flight paths stored inside a read-only 240-sample ring buffer
                  per aircraft.
                </p>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>All airlines ({liveryCount} fictional liveries)</summary>
              <div className="info-doc-details-body">
                <p>
                  Every airline in the game is invented from scratch — no real-world carrier logos,
                  trademarks, or endorsements. Colour chips show each carrier&apos;s tail and accent
                  tones from <code className="info-doc-code">src/model/data/airlines.ts</code>.
                </p>
                <h3 className="info-doc-subhead">
                  Active at Alder Island ({adlerActive.length + ADLER_EXTRA_CARRIERS.length}{' '}
                  operators)
                </h3>
                <div className="info-doc-swatch-grid">
                  {adlerActive.map(([icao, name, radio, tail, accent, terminal]) => (
                    <div key={icao} className="info-doc-airline-chip">
                      <span
                        className="info-doc-swatch"
                        style={{ background: tail }}
                        aria-hidden="true"
                      />
                      <span
                        className="info-doc-swatch"
                        style={{ background: accent }}
                        aria-hidden="true"
                      />
                      <div className="info-doc-airline-meta">
                        <strong>{name}</strong>
                        <span>
                          {icao} / {radio} / Pier {terminal}
                        </span>
                      </div>
                    </div>
                  ))}
                  {ADLER_EXTRA_CARRIERS.map(([icao, name, terminal]) => (
                    <div key={icao} className="info-doc-airline-chip">
                      <span
                        className="info-doc-swatch"
                        style={{ background: '#3b82f6' }}
                        aria-hidden="true"
                      />
                      <div className="info-doc-airline-meta">
                        <strong>{name}</strong>
                        <span>
                          {icao} / Fallback livery / Pier {terminal}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
                <p>
                  FreightLine and SilverWing Jets fly at Alder today using the neutral fallback
                  charter livery until dedicated liveries are added.
                </p>
                <h3 className="info-doc-subhead">Full livery registry ({liveryCount} entries)</h3>
                <div className="info-doc-table-wrap">
                  <table className="info-doc-table">
                    <thead>
                      <tr>
                        <th>Code</th>
                        <th>Airline</th>
                        <th>Radio callsign</th>
                        <th>Colors</th>
                      </tr>
                    </thead>
                    <tbody>
                      {AIRLINE_DIRECTORY.map(([icao, name, radio, tail, accent]) => (
                        <tr key={icao}>
                          <td className="info-doc-num">{icao}</td>
                          <td>
                            <strong>{name}</strong>
                          </td>
                          <td>{radio}</td>
                          <td>
                            <span
                              className="info-doc-swatch"
                              style={{ background: tail, display: 'inline-block', marginRight: 6 }}
                              title={`Tail ${tail}`}
                            />
                            <span
                              className="info-doc-swatch"
                              style={{ background: accent, display: 'inline-block' }}
                              title={`Accent ${accent}`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>All airplanes ({SITE_INVENTORY.aircraftTypes} simulated types)</summary>
              <div className="info-doc-details-body">
                <p>
                  Type data lives in <code className="info-doc-code">src/model/data/aircraft.json</code>
                  . Every row directly shapes gameplay: wingspan controls stand compatibility and
                  pushback locks, wake class (L, M, H, J) drives separation timers, runway length
                  decides where jets rotate or stop, and crosswind limits determine safe landings
                  when a weather front rolls across the island.
                </p>
                <p>
                  Player-facing aircraft names and 4-character codes are fictional — internal keys
                  remain purely descriptive physics references and never imply endorsement by any
                  aircraft manufacturer.
                </p>
                <div className="info-doc-table-wrap">
                  <table className="info-doc-table">
                    <thead>
                      <tr>
                        <th>Type</th>
                        <th>Model</th>
                        <th>Class</th>
                        <th>Wake</th>
                        <th>Span</th>
                        <th>Length</th>
                        <th>Vapp</th>
                        <th>Vr</th>
                        <th>Climb</th>
                        <th>Runway</th>
                        <th>X-wind</th>
                      </tr>
                    </thead>
                    <tbody>
                      {AIRCRAFT_DIRECTORY.map(
                        ([type, wake, span, length, vapp, vr, climb, req, xwind, kind]) => (
                          <tr key={type}>
                            <td className="info-doc-num">
                              <strong>{formatAircraftCode(type)}</strong>
                            </td>
                            <td>{formatAircraftFullName(type)}</td>
                            <td>{kind}</td>
                            <td className="info-doc-num">{wake}</td>
                            <td className="info-doc-num">{span} m</td>
                            <td className="info-doc-num">{length} m</td>
                            <td className="info-doc-num">{vapp} kt</td>
                            <td className="info-doc-num">{vr} kt</td>
                            <td className="info-doc-num">{climb} fpm</td>
                            <td className="info-doc-num">{req} m</td>
                            <td className="info-doc-num">{xwind} kt</td>
                          </tr>
                        ),
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>Layer stack and engine sizing diagrams</summary>
              <div className="info-doc-details-body">
                <p>
                  These two plates zoom inside the simulation box: first as a stack of layers from
                  React chrome down to airport data, then as a visual proportion of how much code
                  sits in each engine around <code className="info-doc-code">AirportBrain</code>.
                </p>
                <div className="info-doc-flow" role="list" aria-label="Runtime flow layers">
                  {RUNTIME_FLOW_STEPS.map(step => (
                    <div key={step.name} className="info-doc-flow-card" role="listitem">
                      <strong>{step.name}</strong>
                      <p>{step.role}</p>
                      <div className="info-doc-flow-src">{step.source}</div>
                    </div>
                  ))}
                </div>
                <div className="info-doc-diagrams">
                  <figure className="info-doc-figure">
                    <a
                      href="./diagrams/03_architecture_exploded.webp"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <img
                        src="./diagrams/03_architecture_exploded.webp"
                        alt="Exploded isometric control-tower stack showing UI, controller, simulation kernel, surface graph, and guardrails"
                        loading="lazy"
                      />
                    </a>
                    <figcaption>
                      Exploded isometric stack from UI chrome down to validated airport data.
                    </figcaption>
                  </figure>
                  <figure className="info-doc-figure">
                    <a
                      href="./diagrams/04_engines_horology.webp"
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      <img
                        src="./diagrams/04_engines_horology.webp"
                        alt="Modular engine suite sized by lines of code around the 60 Hz AirportBrain kernel"
                        loading="lazy"
                      />
                    </a>
                    <figcaption>
                      Relative size of the core engine modules around the 60 Hz kernel.
                    </figcaption>
                  </figure>
                </div>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>Every engine actually running today</summary>
              <div className="info-doc-details-body">
                <p>
                  These modules execute during every real shift — from approach control and Rapier2D
                  ground-vehicle collisions to the typed-array pedestrian pool and radar trail ring
                  buffer.
                </p>
                <div className="info-doc-table-wrap">
                  <table className="info-doc-table">
                    <thead>
                      <tr>
                        <th>Subsystem</th>
                        <th>What it does</th>
                        <th>Where it lives</th>
                      </tr>
                    </thead>
                    <tbody>
                      {LIVE_ENGINES.map(item => (
                        <tr key={item.name}>
                          <td>
                            <strong>{item.name}</strong>
                          </td>
                          <td>{item.role}</td>
                          <td>
                            <code className="info-doc-code">{item.source}</code>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>What is live code versus planned scaffolding</summary>
              <div className="info-doc-details-body">
                <p>
                  If you browse the repository, you will see folders numbered{' '}
                  <code className="info-doc-code">01-airspace</code> through{' '}
                  <code className="info-doc-code">13-apoc-governance</code>. It would be misleading
                  to pretend all thirteen domains are already full simulations, so here is the
                  honest split.
                </p>
                <p>
                  <code className="info-doc-code">createDefaultMeceEngineRegistry()</code> defines{' '}
                  {meceStats.domainCount} domain descriptors and {meceStats.subEngineCount}{' '}
                  tick-rate slots ({meceStats.byRate['60']} at 60 Hz, {meceStats.byRate['4']} at 4
                  Hz, {meceStats.byRate['1']} at 1 Hz, {meceStats.byRate.EVENT} event-driven). Those
                  numbered descriptor files declare ownership and cadence rules without attaching{' '}
                  <code className="info-doc-code">tick</code> callbacks yet.
                </p>
                <p>
                  Actual gameplay runs in the live engines above plus four directly wired IGOM
                  helpers. The {orchestratorCount} saga orchestrators sit ready as zero-mutation
                  intent producers flushed through the event bus each tick.
                </p>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>Packaging, offline support, and automated guardrails</summary>
              <div className="info-doc-details-body">
                <p>
                  The build ships as six standalone pages:{' '}
                  <code className="info-doc-code">index.html</code> for the simulator,{' '}
                  <code className="info-doc-code">features.html</code> for the feature showcase,{' '}
                  <code className="info-doc-code">how-to-play.html</code> for the player guide,{' '}
                  <code className="info-doc-code">architecture.html</code> for this guide,{' '}
                  <code className="info-doc-code">build-airport.html</code> for the custom airport
                  pack guide, and <code className="info-doc-code">privacy.html</code> for data
                  disclosures. Isolating <code className="info-doc-code">siteInfo.ts</code> and{' '}
                  <code className="info-doc-code">airportGuide.ts</code> in their own small chunks
                  keeps all five documentation pages light — reading them never downloads Rapier2D
                  WASM or the game canvas.
                </p>
                <ul className="info-doc-list">
                  <li>
                    <strong>Offline service worker:</strong>{' '}
                    <code className="info-doc-code">./sw.js</code> precaches every shipped file
                    except itself and returns the matching cached page if you go offline.
                  </li>
                  <li>
                    <strong>Strict size budget:</strong>{' '}
                    <code className="info-doc-code">npm run verify:build</code> fails if the whole
                    compressed build reaches 2,500,000 bytes gzip or if heavy game chunks leak into
                    the documentation pages.
                  </li>
                </ul>
                <p>
                  Before changes land, six static checks keep the architectural boundaries clean:
                </p>
                <div className="info-doc-table-wrap">
                  <table className="info-doc-table">
                    <thead>
                      <tr>
                        <th>Check</th>
                        <th>Rule it protects</th>
                      </tr>
                    </thead>
                    <tbody>
                      {QUALITY_GATES.map(g => (
                        <tr key={g.gate}>
                          <td>
                            <code className="info-doc-code">{g.gate}</code>
                          </td>
                          <td>{g.enforces}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </details>
          </div>
        </section>

        <section id="ai-source" className="pp-section" aria-labelledby="ai-source-h">
          <h2 id="ai-source-h">Read the code yourself</h2>
          <p>
            The whole project is open source under the {SITE_METADATA.licenseSpdx} License. If you
            spot a bug, want to trace how an approach queue breaks a deadlock, or just want to poke
            at the airport graph, everything is on GitHub.
          </p>
          <dl className="info-doc-kv">
            <dt>Developer</dt>
            <dd>{SITE_METADATA.developerName}</dd>
            <dt>Source code</dt>
            <dd>
              <a href={SITE_METADATA.repositoryUrl} target="_blank" rel="noopener noreferrer">
                {SITE_METADATA.repositoryUrl}
              </a>
            </dd>
            <dt>License</dt>
            <dd>{SITE_METADATA.licenseSpdx} License</dd>
          </dl>
        </section>
    </InfoDocLayout>
  )
}

if (typeof document !== 'undefined') {
  const el = document.getElementById('root')
  if (el) createRoot(el).render(<ArchitecturePage />)
}
