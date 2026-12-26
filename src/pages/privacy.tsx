import React, { useEffect, useRef, useState } from 'react'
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

const PRIVACY_SECTIONS = [
  { id: 'pp-summary', label: 'Summary' },
  { id: 'pp-operator', label: 'Developer and contact' },
  { id: 'pp-airlines', label: 'Fictional airlines' },
  { id: 'pp-storage', label: 'Browser storage' },
  { id: 'pp-url', label: 'URL parameters' },
  { id: 'pp-apis', label: 'Offline cache and voice' },
  { id: 'pp-hosting', label: 'Hosting logs' },
  { id: 'pp-uk', label: 'Your UK rights' },
] as const

type SectionId = (typeof PRIVACY_SECTIONS)[number]['id']

export function PrivacyPage() {
  const [confirming, setConfirming] = useState(false)
  const [status, setStatus] = useState('')
  const [activeId, setActiveId] = useState<SectionId>('pp-summary')
  const mobileTocRef = useRef<HTMLDetailsElement>(null)
  const liveryCount = SITE_INVENTORY.fictionalLiveries
  const alderCarrierCount = SITE_INVENTORY.alderCarriers

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return
    const nodes = PRIVACY_SECTIONS.map(sec => document.getElementById(sec.id)).filter(
      (el): el is HTMLElement => el !== null,
    )
    if (nodes.length === 0) return

    const visible = new Map<string, number>()
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.set(entry.target.id, entry.intersectionRatio)
          else visible.delete(entry.target.id)
        }
        if (visible.size > 0) {
          const next = PRIVACY_SECTIONS.find(sec => visible.has(sec.id))
          if (next) setActiveId(next.id)
        }
      },
      { rootMargin: '-76px 0px -55% 0px', threshold: [0, 0.25, 0.5] },
    )
    for (const node of nodes) observer.observe(node)

    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#/, '')
      const match = PRIVACY_SECTIONS.find(sec => sec.id === hash)
      if (match) setActiveId(match.id)
    }
    onHashChange()
    window.addEventListener('hashchange', onHashChange)
    return () => {
      observer.disconnect()
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [])

  function selectSection(id: SectionId) {
    setActiveId(id)
    if (mobileTocRef.current) mobileTocRef.current.open = false
  }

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
    <div className="info-doc-page pp-page">
      <a className="info-doc-skip" href="#info-main">
        Skip to content
      </a>

      <header className="info-doc-header">
        <div className="info-doc-header-inner pp-container">
          <a className="info-doc-brand" href="./">
            <img src="./alder-logo.svg" alt={SITE_METADATA.appName} />
          </a>
          <nav className="info-doc-nav" aria-label="Site documentation">
            <a href="./">Play game</a>
            <a href="./how-to-play.html">How to play</a>
            <a href="./architecture.html">Architecture and internals</a>
            <a href="./privacy.html" aria-current="page">
              Privacy policy
            </a>
          </nav>
        </div>
      </header>

      <div className="pp-shell">
        <aside className="pp-sidebar">
          <p className="pp-sidebar-title">Contents</p>
          <nav className="pp-toc" aria-label="Privacy policy sections">
            <ol className="pp-toc-list">
              {PRIVACY_SECTIONS.map(sec => (
                <li key={sec.id}>
                  <a
                    href={`#${sec.id}`}
                    className={`pp-toc-link${activeId === sec.id ? ' is-active' : ''}`}
                    aria-current={activeId === sec.id ? 'location' : undefined}
                    onClick={() => selectSection(sec.id)}
                  >
                    {sec.label}
                  </a>
                </li>
              ))}
            </ol>
          </nav>

          <dl className="pp-sidebar-meta">
            <div>
              <dt>Effective</dt>
              <dd className="info-doc-num">{SITE_METADATA.effectiveDate}</dd>
            </div>
            <div>
              <dt>License</dt>
              <dd>{SITE_METADATA.licenseSpdx}</dd>
            </div>
            <div>
              <dt>Region</dt>
              <dd>{SITE_METADATA.jurisdiction}</dd>
            </div>
          </dl>

          <a className="pp-sidebar-action" href="#pp-clear-data">
            Clear local data
          </a>
        </aside>

        <main id="info-main" className="pp-content">
          <header className="pp-hero">
            <h1 className="info-doc-title">Privacy policy</h1>
            <p className="info-doc-lead">
              {SITE_METADATA.appName} runs entirely in your browser with zero user accounts, zero
              cookies, zero analytics trackers, and zero backend servers operated by the developer.
            </p>
          </header>

          <details ref={mobileTocRef} className="pp-mobile-toc">
            <summary>Jump to section</summary>
            <nav aria-label="Privacy policy mobile sections">
              <ol className="pp-toc-list">
                {PRIVACY_SECTIONS.map(sec => (
                  <li key={sec.id}>
                    <a
                      href={`#${sec.id}`}
                      className={`pp-toc-link${activeId === sec.id ? ' is-active' : ''}`}
                      aria-current={activeId === sec.id ? 'location' : undefined}
                      onClick={() => selectSection(sec.id)}
                    >
                      {sec.label}
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          </details>

          <section id="pp-summary" className="pp-section pp-section-first" aria-labelledby="pp-summary-h">
            <h2 id="pp-summary-h" className="pp-sr-heading">
              Summary
            </h2>
            <dl className="pp-glance">
              <div>
                <dt>Cookies</dt>
                <dd>None</dd>
              </div>
              <div>
                <dt>Trackers</dt>
                <dd>None</dd>
              </div>
              <div>
                <dt>Developer servers</dt>
                <dd>None</dd>
              </div>
              <div>
                <dt>Saved shifts</dt>
                <dd>AES-256-GCM local</dd>
              </div>
            </dl>
            <p className="pp-summary-note">
              This policy follows the UK ICO layered notice format: scan the key facts above, or
              use the index menu to jump straight to developer details, browser storage, hosting
              logs, or your UK rights.
            </p>
          </section>

          <section id="pp-operator" className="pp-section" aria-labelledby="pp-operator-h">
            <h2 id="pp-operator-h">Developer and contact</h2>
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

          <section id="pp-airlines" className="pp-section" aria-labelledby="pp-airlines-h">
            <h2 id="pp-airlines-h">Fictional airlines and aviation disclaimer</h2>
            <div className="pp-callout">
              <p>{FICTIONAL_DISCLAIMER.summary}</p>
              <p>
                The registry defines {liveryCount} fictional carrier liveries ({alderCarrierCount}{' '}
                active in the {SITE_METADATA.airportName} mix).
              </p>
            </div>
            <p>{FICTIONAL_DISCLAIMER.airportNote}</p>
            <p>{FICTIONAL_DISCLAIMER.aircraftNote}</p>
            <p>{FICTIONAL_DISCLAIMER.legacyNote}</p>
          </section>

          <section id="pp-storage" className="pp-section" aria-labelledby="pp-storage-h">
            <h2 id="pp-storage-h">Browser storage on your device</h2>
            <p>
              Preferences live in browser <code className="info-doc-code">localStorage</code> under
              the <code className="info-doc-code">tower.1.</code> prefix. Active shift saves are
              stored in <code className="info-doc-code">IndexedDB</code> encrypted with{' '}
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
            <div id="pp-clear-data" className="pp-clear-box">
              <div className="pp-clear-head">
                <strong>Remove local data from this browser</strong>
                <p>
                  Deletes <code className="info-doc-code">tower.1.</code> keys and wipes the{' '}
                  <code className="info-doc-code">fly-from-adler-secure-saves</code> IndexedDB
                  database (including its non-extractable key). Other sites on the same origin stay
                  untouched.
                </p>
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
                    <button
                      type="button"
                      className="info-doc-btn"
                      onClick={() => setConfirming(false)}
                    >
                      Cancel
                    </button>
                  </>
                )}
              </div>
              {status && (
                <p className="info-doc-status" role="status">
                  {status}
                </p>
              )}
            </div>
            <p className="info-doc-note">
              In a browser-only app, no client-side key can block the device owner using DevTools,
              so strict HTTP Content Security Policy headers protect against script injection. Other
              open game tabs keep in-memory state until closed and may autosave again.
            </p>
          </section>

          <section id="pp-url" className="pp-section" aria-labelledby="pp-url-h">
            <h2 id="pp-url-h">URL query parameters</h2>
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

          <section id="pp-apis" className="pp-section" aria-labelledby="pp-apis-h">
            <h2 id="pp-apis-h">Offline cache, optional voice, and local files</h2>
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
                operating systems send spoken text to vendor cloud voice services when a remote
                voice is selected.
              </li>
              <li>
                <strong>Downloads and imports:</strong> Debrief JSON/CSV exports and custom layout
                JSON exports are generated locally with{' '}
                <code className="info-doc-code">Blob</code> URLs. Imported custom layout files
                (max 1 MiB) stay strictly in browser memory.
              </li>
              <li>
                <strong>Zero third-party trackers or fonts:</strong> The app loads no analytics
                scripts, advertising SDKs, external CDNs, or remote web fonts.
              </li>
            </ul>
          </section>

          <section id="pp-hosting" className="pp-section" aria-labelledby="pp-hosting-h">
            <h2 id="pp-hosting-h">Static hosting access logs</h2>
            <p>
              When you visit the hosted deployment on {SITE_METADATA.hostingProvider}, the host
              processes standard HTTP request metadata (such as IP address, timestamp, user agent,
              and requested URL) to deliver the static files and protect against abuse. See the{' '}
              <a href={SITE_METADATA.hostingPrivacyUrl} target="_blank" rel="noopener noreferrer">
                {SITE_METADATA.hostingProvider} privacy policy
              </a>{' '}
              for details and retention periods.
            </p>
          </section>

          <section id="pp-uk" className="pp-section" aria-labelledby="pp-uk-h">
            <h2 id="pp-uk-h">Your UK rights</h2>
            <p>
              Because the developer runs no backend database or user accounts, the developer does
              not hold personal data about players beyond any email you voluntarily send to{' '}
              <a href={`mailto:${SITE_METADATA.contactEmail}`}>{SITE_METADATA.contactEmail}</a>.
            </p>
            <p>
              Under the UK GDPR, the Data Protection Act 2018, and PECR (including the Data (Use and
              Access) Act 2025 provisions for functional browser storage), you may request access,
              correction, or deletion of any email correspondence you sent, remove local browser
              data at any time with the button above, or raise a concern with the UK Information
              Commissioner&apos;s Office at{' '}
              <a href="https://ico.org.uk/" target="_blank" rel="noopener noreferrer">
                ico.org.uk
              </a>
              .
            </p>
            <p className="info-doc-note">{LEGAL_NOTICE_DISCLAIMER}</p>
          </section>
        </main>
      </div>

      <footer className="info-doc-footer">
        <div className="info-doc-footer-inner pp-container">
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
