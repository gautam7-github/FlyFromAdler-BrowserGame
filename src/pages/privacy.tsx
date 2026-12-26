import React, { useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  FICTIONAL_DISCLAIMER,
  LEGAL_NOTICE_DISCLAIMER,
  LOCAL_STORAGE_INVENTORY,
  SITE_INVENTORY,
  SITE_METADATA,
  URL_PARAM_GROUPS,
  clearAllBrowserData,
} from '../controller/siteInfo'
import '../view/styles/info-pages.css'

export function PrivacyPage() {
  const [confirming, setConfirming] = useState(false)
  const [status, setStatus] = useState('')
  const liveryCount = SITE_INVENTORY.fictionalLiveries
  const alderCarrierCount = SITE_INVENTORY.alderCarriers

  async function handleClear() {
    const res = await clearAllBrowserData()
    setConfirming(false)
    setStatus(
      res.ok && res.idbCleared
        ? `Removed ${res.removed} local storage item${res.removed === 1 ? '' : 's'} and wiped the encrypted save database.`
        : res.ok
          ? `Removed ${res.removed} local storage item${res.removed === 1 ? '' : 's'}. Close other game tabs to finish wiping IndexedDB.`
          : 'Could not clear browser storage in this browser context.',
    )
  }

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
            <a href="./architecture.html">Architecture and internals</a>
            <a href="./privacy.html" aria-current="page">
              Privacy policy
            </a>
          </nav>
        </div>
      </header>

      <main id="info-main" className="info-doc-main">
        <h1 className="info-doc-title">Privacy policy</h1>
        <p className="info-doc-lead">
          {SITE_METADATA.appName} runs entirely in your browser with zero user accounts, zero cookies,
          zero analytics trackers, and zero backend servers operated by the developer. Effective date{' '}
          {SITE_METADATA.effectiveDate}.
        </p>

        <section className="info-doc-section" aria-labelledby="pp-operator">
          <h2 id="pp-operator">Developer and contact</h2>
          <dl className="info-doc-kv">
            <dt>Developer</dt>
            <dd>{SITE_METADATA.developerName}</dd>
            <dt>Contact</dt>
            <dd>
              {SITE_METADATA.contactName}{' '}
              <a href={`mailto:${SITE_METADATA.contactEmail}`}>{SITE_METADATA.contactEmail}</a>
            </dd>
            <dt>Jurisdiction</dt>
            <dd>{SITE_METADATA.jurisdiction}</dd>
            <dt>Source code</dt>
            <dd>
              <a href={SITE_METADATA.repositoryUrl} target="_blank" rel="noopener noreferrer">
                {SITE_METADATA.repositoryUrl}
              </a>
            </dd>
            <dt>License</dt>
            <dd>{SITE_METADATA.licenseSpdx} License (open source)</dd>
            <dt>Hosting</dt>
            <dd>
              {SITE_METADATA.hostingProvider} (
              <a href={SITE_METADATA.hostingPrivacyUrl} target="_blank" rel="noopener noreferrer">
                Vercel privacy policy
              </a>
              )
            </dd>
          </dl>
        </section>

        <section className="info-doc-section" aria-labelledby="pp-airlines">
          <h2 id="pp-airlines">Fictional airlines and aviation disclaimer</h2>
          <p>{FICTIONAL_DISCLAIMER.summary}</p>
          <p>
            The registry defines {liveryCount} fictional carrier liveries ({alderCarrierCount} active
            in the {SITE_METADATA.airportName} mix).
          </p>
          <p>{FICTIONAL_DISCLAIMER.airportNote}</p>
          <p>{FICTIONAL_DISCLAIMER.aircraftNote}</p>
          <p>{FICTIONAL_DISCLAIMER.legacyNote}</p>
        </section>

        <section className="info-doc-section" aria-labelledby="pp-storage">
          <h2 id="pp-storage">Browser storage on your device</h2>
          <p>
            Preferences live in browser <code className="info-doc-code">localStorage</code> under the{' '}
            <code className="info-doc-code">tower.1.</code> prefix. Active shift saves are stored in{' '}
            <code className="info-doc-code">IndexedDB</code> encrypted with{' '}
            <code className="info-doc-code">AES-256-GCM</code> using a non-extractable per-origin
            Web Crypto key. Optional portable save exports use{' '}
            <code className="info-doc-code">PBKDF2-SHA256</code> (600,000 iterations) plus{' '}
            <code className="info-doc-code">AES-256-GCM</code> with a passphrase you choose (never
            stored). The app uses zero cookies and zero{' '}
            <code className="info-doc-code">sessionStorage</code>. Nothing is uploaded to the
            developer.
          </p>
          <div className="info-doc-table-wrap">
            <table className="info-doc-table">
              <thead>
                <tr>
                  <th>Key</th>
                  <th>Purpose</th>
                  <th>Retention</th>
                  <th>Category</th>
                </tr>
              </thead>
              <tbody>
                {LOCAL_STORAGE_INVENTORY.map(entry => (
                  <tr key={entry.key}>
                    <td>
                      <code className="info-doc-code">{entry.key}</code>
                    </td>
                    <td>{entry.purpose}</td>
                    <td>{entry.retention}</td>
                    <td>{entry.category}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="info-doc-actions">
            {!confirming ? (
              <button
                type="button"
                className="info-doc-btn"
                onClick={() => {
                  setStatus('')
                  setConfirming(true)
                }}
              >
                Clear local data
              </button>
            ) : (
              <>
                <button type="button" className="info-doc-btn danger" onClick={handleClear}>
                  Confirm clear local data &amp; encrypted saves
                </button>
                <button type="button" className="info-doc-btn" onClick={() => setConfirming(false)}>
                  Cancel
                </button>
              </>
            )}
          </div>
          <p className="info-doc-note">
            Clearing removes <code className="info-doc-code">tower.1.</code> keys and deletes the{' '}
            <code className="info-doc-code">fly-from-adler-secure-saves</code> IndexedDB database
            (including the non-extractable encryption key), leaving other sites on the same origin
            untouched. In a browser-only app, no client-side key can block the device owner using
            DevTools, so strict HTTP Content Security Policy headers protect against script
            injection. Other open game tabs keep in-memory state until closed and may autosave
            again.
          </p>
          {status && (
            <p className="info-doc-status" role="status">
              {status}
            </p>
          )}
        </section>

        <section className="info-doc-section" aria-labelledby="pp-url">
          <h2 id="pp-url">URL query parameters</h2>
          <p>
            To support shareable views and page reloads, the game syncs selected settings into the
            address bar using <code className="info-doc-code">history.replaceState</code>.
          </p>
          <div className="info-doc-table-wrap">
            <table className="info-doc-table">
              <thead>
                <tr>
                  <th>Parameters</th>
                  <th>Purpose</th>
                </tr>
              </thead>
              <tbody>
                {URL_PARAM_GROUPS.map(group => (
                  <tr key={group.keys}>
                    <td>
                      <code className="info-doc-code">{group.keys}</code>
                    </td>
                    <td>
                      {group.purpose}
                      {group.note ? ` ${group.note}` : ''}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="info-doc-section" aria-labelledby="pp-apis">
          <h2 id="pp-apis">Offline cache, optional voice, and local files</h2>
          <ul className="info-doc-list">
            <li>
              <strong>Offline service worker:</strong> Production builds register{' '}
              <code className="info-doc-code">./sw.js</code> to cache the shipped HTML, scripts,
              styles, icons, and manifest locally for offline play. It stores no personal data.
            </li>
            <li>
              <strong>Optional voice synthesis:</strong> Audio starts muted and voice synthesis
              starts disabled. If you turn voice synthesis on, the browser calls{' '}
              <code className="info-doc-code">window.speechSynthesis</code>. Some browsers and
              operating systems send spoken text to vendor cloud voice services when a remote voice
              is selected.
            </li>
            <li>
              <strong>Downloads and imports:</strong> Debrief JSON/CSV exports and custom layout JSON
              exports are generated locally with <code className="info-doc-code">Blob</code> URLs.
              Imported custom layout files (max 1 MiB) stay strictly in browser memory.
            </li>
            <li>
              <strong>Zero third-party trackers or fonts:</strong> The app loads no analytics scripts,
              advertising SDKs, external CDNs, or remote web fonts.
            </li>
          </ul>
        </section>

        <section className="info-doc-section" aria-labelledby="pp-hosting">
          <h2 id="pp-hosting">Static hosting access logs</h2>
          <p>
            When you visit the hosted deployment on {SITE_METADATA.hostingProvider}, the host
            processes standard HTTP request metadata (such as IP address, timestamp, user agent, and
            requested URL) to deliver the static files and protect against abuse. See the{' '}
            <a href={SITE_METADATA.hostingPrivacyUrl} target="_blank" rel="noopener noreferrer">
              {SITE_METADATA.hostingProvider} privacy policy
            </a>{' '}
            for details and retention periods.
          </p>
        </section>

        <section className="info-doc-section" aria-labelledby="pp-uk">
          <h2 id="pp-uk">Your UK rights</h2>
          <p>
            Because the developer runs no backend database or user accounts, the developer does not
            hold personal data about players beyond any email you voluntarily send to{' '}
            <a href={`mailto:${SITE_METADATA.contactEmail}`}>{SITE_METADATA.contactEmail}</a>.
          </p>
          <p>
            Under the UK GDPR, the Data Protection Act 2018, and PECR (including the Data (Use and
            Access) Act 2025 provisions for functional browser storage), you may request access,
            correction, or deletion of any email correspondence you sent, remove local browser data
            at any time with the button above, or raise a concern with the UK Information
            Commissioner&apos;s Office at{' '}
            <a href="https://ico.org.uk/" target="_blank" rel="noopener noreferrer">
              ico.org.uk
            </a>
            .
          </p>
          <p className="info-doc-note">{LEGAL_NOTICE_DISCLAIMER}</p>
        </section>
      </main>

      <footer className="info-doc-footer">
        <div className="info-doc-footer-inner">
          <span>
            {SITE_METADATA.appName} by {SITE_METADATA.developerName}
          </span>
          <a href="./architecture.html">Architecture and internals</a>
        </div>
      </footer>
    </div>
  )
}

if (typeof document !== 'undefined') {
  const el = document.getElementById('root')
  if (el) createRoot(el).render(<PrivacyPage />)
}
