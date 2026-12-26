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
            <img src="./aeroheathrow-logo.svg" alt={SITE_METADATA.appName} />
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
        <h1 className="info-doc-title">Architecture and internals</h1>
        <p className="info-doc-lead">
          {SITE_METADATA.appName} is a client-side air traffic control and airside operations
          simulator built with React 19, TypeScript, Vite, Rapier2D WASM, and a read-only HiDPI 2D
          canvas.
        </p>

        <section className="info-doc-section" aria-labelledby="ai-metrics">
          <h2 id="ai-metrics">Live codebase inventory</h2>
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
            Counts above are computed directly from runtime registries and asset manifests so this
            page stays synchronized with the build.
          </p>
        </section>

        <section className="info-doc-section" aria-labelledby="ai-flow">
          <h2 id="ai-flow">Runtime data flow</h2>
          <p>
            Simulation state lives exclusively inside a DOM-free deterministic model. React views and
            canvas renderers observe snapshots and send typed controller commands.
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
        </section>

        <section className="info-doc-section" aria-labelledby="ai-live">
          <h2 id="ai-live">Live executing engines</h2>
          <p>
            These modules execute during every simulation shift to drive aircraft, surface routing,
            weather, safety, ground support equipment, and radar trails.
          </p>
          <div className="info-doc-table-wrap">
            <table className="info-doc-table">
              <thead>
                <tr>
                  <th>Subsystem</th>
                  <th>Responsibility</th>
                  <th>Primary source</th>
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
        </section>

        <section className="info-doc-section" aria-labelledby="ai-scaffolding">
          <h2 id="ai-scaffolding">Planned MECE scaffolding versus active execution</h2>
          <p>
            To keep future airport subsystems isolated,{' '}
            <code className="info-doc-code">createDefaultMeceEngineRegistry()</code> registers{' '}
            {meceStats.domainCount} domain descriptors and {meceStats.subEngineCount} tick-rate slots
            ({meceStats.byRate['60']} at 60 Hz, {meceStats.byRate['4']} at 4 Hz,{' '}
            {meceStats.byRate['1']} at 1 Hz, {meceStats.byRate.EVENT} event-driven).
          </p>
          <p>
            Currently, the domain descriptor files{' '}
            <code className="info-doc-code">01-airspace</code> through{' '}
            <code className="info-doc-code">13-apoc-governance</code> declare ownership and rate
            metadata without attaching <code className="info-doc-code">tick</code> callbacks. Active
            runtime logic lives in the live engines listed above plus the four directly wired IGOM
            sub-modules. The {orchestratorCount} saga orchestrators are registered as zero-mutation
            intent producers flushed via the event bus each tick.
          </p>
        </section>

        <section className="info-doc-section" aria-labelledby="ai-build">
          <h2 id="ai-build">Packaging, assets, and offline budget</h2>
          <ul className="info-doc-list">
            <li>
              <strong>Multi-page Vite build:</strong> Builds{' '}
              <code className="info-doc-code">index.html</code>,{' '}
              <code className="info-doc-code">privacy.html</code>, and{' '}
              <code className="info-doc-code">architecture.html</code> with relative{' '}
              <code className="info-doc-code">./</code> asset paths.
            </li>
            <li>
              <strong>Manual chunking:</strong> Separates Rapier2D WASM, React vendor, airport data,
              SVG assets, model engine, and canvas renderer chunks.
            </li>
            <li>
              <strong>Offline service worker:</strong> <code className="info-doc-code">./sw.js</code>{' '}
              precaches every shipped file except itself and serves offline navigation fallbacks per
              page.
            </li>
            <li>
              <strong>Size gate:</strong> Automated build verification enforces a strict total
              compressed budget below 2,500,000 bytes gzip.
            </li>
          </ul>
        </section>

        <section className="info-doc-section" aria-labelledby="ai-gates">
          <h2 id="ai-gates">Automated architecture guardrails</h2>
          <div className="info-doc-table-wrap">
            <table className="info-doc-table">
              <thead>
                <tr>
                  <th>Gate</th>
                  <th>What it enforces</th>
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
        </section>

        <section className="info-doc-section" aria-labelledby="ai-source">
          <h2 id="ai-source">Open-source repository</h2>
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
