import React from 'react'
import { createRoot } from 'react-dom/client'
import {
  LIVE_ENGINES,
  QUALITY_GATES,
  RUNTIME_FLOW_STEPS,
  SITE_INVENTORY,
  SITE_METADATA,
} from '../controller/siteInfo'
import '../view/styles/info-pages.css'

export function ArchitecturePage() {
  const meceStats = {
    domainCount: SITE_INVENTORY.meceDomains,
    subEngineCount: SITE_INVENTORY.meceSubEngines,
    byRate: SITE_INVENTORY.meceByRate,
  }
  const orchestratorCount = SITE_INVENTORY.orchestrators
  const svgCount = SITE_INVENTORY.svgAssets
  const liveryCount = SITE_INVENTORY.fictionalLiveries

  return (
    <div className="info-doc-page">
      <a className="info-doc-skip" href="#info-main">
        Skip to content
      </a>

      <header className="info-doc-header">
        <div className="info-doc-header-inner">
          <a className="info-doc-brand" href="./">
            <img src="./alder-logo.svg" alt={SITE_METADATA.appName} />
            <span>{SITE_METADATA.appName}</span>
          </a>
          <nav className="info-doc-nav" aria-label="Site documentation">
            <a href="./">Play game</a>
            <a href="./architecture.html" aria-current="page">
              Architecture and internals
            </a>
            <a href="./privacy.html">Privacy policy</a>
          </nav>
        </div>
      </header>

      <main id="info-main" className="info-doc-main">
        <h1 className="info-doc-title">How Fly from ALDER works under the hood</h1>
        <p className="info-doc-lead">
          When you clear a plane to land in {SITE_METADATA.appName}, there is no server answering on
          the other end. Everything happens right inside your browser tab — an island airport, its
          weather, radio delays, ground crews, and collision checks running like a small clockwork
          city sixty times a second.
        </p>
        <p className="info-doc-sublead">
          Start with the short story below, then open any deep-dive section when you want the code
          paths and exact trade-offs.
        </p>

        <section className="info-doc-section" aria-labelledby="ai-metrics">
          <h2 id="ai-metrics">At a glance</h2>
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
              <strong>{meceStats.domainCount}</strong>
              <span>MECE domain descriptors</span>
            </div>
            <div className="info-doc-metric">
              <strong>{orchestratorCount}</strong>
              <span>Saga orchestrator descriptors</span>
            </div>
          </div>
          <p>
            Every number above is checked against the live registries and asset manifests during
            testing, so what you read here stays honest as the project grows.
          </p>
        </section>

        <section className="info-doc-section" aria-labelledby="ai-big-picture">
          <h2 id="ai-big-picture">The big picture: keep the simulation away from the screen</h2>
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
            every time, which makes bug reproduction and 30-second rewinds genuinely dependable.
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
              canvas. (Earlier plate labeled TWR CTRL; the current build runs 70 test suites and
              470 tests.)
            </figcaption>
          </figure>
        </section>

        <section className="info-doc-section" aria-labelledby="ai-heartbeat">
          <h2 id="ai-heartbeat">The heartbeat: why not run everything every frame?</h2>
          <p>
            An airport does not need to recalculate every single rule at the same speed. Ground
            vehicles steering around tight stand corners and aircraft tracking curved taxiway fillets
            need smooth, sixty-times-a-second updates. Pilot collision-avoidance logic (TCAS) and
            wake checks are comfortably responsive at four times a second. Fuel burn, weather drift,
            and timetable forecasts only need to tick once per second.
          </p>
          <p>
            Splitting work by cadence keeps the frame budget calm on laptops and phones while
            reserving the fastest loop for motion that your eyes actually notice. And when a
            controller types a command, it does not teleport the aircraft onto a new heading — it
            drops into the radio queue, waits for transmission and readback time, and only then
            changes the flight&apos;s plan.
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

        <section className="info-doc-section" aria-labelledby="ai-journey">
          <h2 id="ai-journey">One plane, start to finish (no vanishing acts)</h2>
          <p>
            It is tempting in an ATC game to delete a plane once it parks and spawn a fresh one at
            the runway when traffic feels light. Here, each arriving airframe stays on the board. It
            lands, vacates onto a taxiway, rolls to an available compatible stand, opens doors via
            jetbridge or airstairs, turns around with baggage and fuel trucks, flips into a
            departure, pushes back with a tug, taxis out, and climbs away.
          </p>
          <p>
            If a stand is blocked or a fuel hose is still connected, the state machine holds the
            pushback instead of letting the aircraft clip straight through a service truck.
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

        <section className="info-doc-section" aria-labelledby="ai-deeper">
          <h2 id="ai-deeper">Go deeper</h2>
          <p>
            Open only the parts you care about — each section unpacks the implementation details
            behind the overview above.
          </p>

          <div className="info-doc-disclosures">
            <details className="info-doc-details">
              <summary>Layer stack and engine sizing diagrams</summary>
              <div className="info-doc-details-body">
                <p>
                  These two plates zoom inside the simulation box: first as a stack of layers from
                  React chrome down to airport JSON, then as a rough visual proportion of how much
                  code sits in each engine around <code className="info-doc-code">AirportBrain</code>.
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
                      (Earlier snapshot plate.)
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
                      Relative size of the core engine modules around the 60 Hz kernel. (Earlier
                      snapshot plate.)
                    </figcaption>
                  </figure>
                </div>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>Every engine actually running today</summary>
              <div className="info-doc-details-body">
                <p>
                  These are the modules executing during a real shift — from approach control and
                  Rapier2D ground-vehicle collisions to the typed-array pedestrian pool and radar
                  path ring buffer.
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
                  If you browse the repository, you will notice folders numbered{' '}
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
                  Real gameplay runs in the live engines listed in the section above plus four
                  directly wired IGOM helpers. The {orchestratorCount} saga orchestrators sit ready
                  as zero-mutation intent producers flushed through the event bus each tick.
                </p>
              </div>
            </details>

            <details className="info-doc-details">
              <summary>Packaging, offline support, and automated guardrails</summary>
              <div className="info-doc-details-body">
                <p>
                  The build ships as three standalone pages:{' '}
                  <code className="info-doc-code">index.html</code> for the simulator,{' '}
                  <code className="info-doc-code">architecture.html</code> for this walkthrough, and{' '}
                  <code className="info-doc-code">privacy.html</code> for data disclosures. Splitting{' '}
                  <code className="info-doc-code">siteInfo.ts</code> into its own tiny chunk keeps
                  the documentation pages light — opening this page or the privacy notice never
                  downloads the Rapier2D physics WASM bundle or the game canvas.
                </p>
                <ul className="info-doc-list">
                  <li>
                    <strong>Offline service worker:</strong>{' '}
                    <code className="info-doc-code">./sw.js</code> precaches every shipped file
                    except itself and returns the matching cached page if you lose connectivity.
                  </li>
                  <li>
                    <strong>Strict size budget:</strong>{' '}
                    <code className="info-doc-code">npm run verify:build</code> fails if the whole
                    compressed build reaches 2,500,000 bytes gzip or if any heavy game chunk leaks
                    into the documentation pages.
                  </li>
                </ul>
                <p>
                  Before changes land, six static checks keep the architectural lines from blurring:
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

        <section className="info-doc-section" aria-labelledby="ai-source">
          <h2 id="ai-source">Read the code yourself</h2>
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
      </main>

      <footer className="info-doc-footer">
        <div className="info-doc-footer-inner">
          <span>
            {SITE_METADATA.appName} by {SITE_METADATA.developerName}
          </span>
          <a href="./privacy.html">Privacy policy</a>
        </div>
      </footer>
    </div>
  )
}

if (typeof document !== 'undefined') {
  const el = document.getElementById('root')
  if (el) createRoot(el).render(<ArchitecturePage />)
}
