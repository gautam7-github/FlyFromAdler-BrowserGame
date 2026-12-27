import React, { useEffect, useRef, useState } from 'react'
import { SITE_METADATA } from '../../controller/siteInfo'
import '../../view/styles/info-pages.css'

export interface DocSection {
  readonly id: string
  readonly label: string
}

export interface DocMetaItem {
  readonly label: string
  readonly value: string | number
  readonly mono?: boolean
}

export interface DocLink {
  readonly label: string
  readonly href: string
  readonly external?: boolean
}

export type DocPageId = 'features' | 'how-to-play' | 'architecture' | 'privacy'

const DOC_NAV_LINKS: ReadonlyArray<{
  readonly id: DocPageId | 'play'
  readonly label: string
  readonly href: string
}> = [
  { id: 'play', label: 'Play game', href: './' },
  { id: 'features', label: 'Features', href: './features.html' },
  { id: 'how-to-play', label: 'How to play', href: './how-to-play.html' },
  { id: 'architecture', label: 'Architecture and internals', href: './architecture.html' },
  { id: 'privacy', label: 'Privacy policy', href: './privacy.html' },
]

export interface InfoDocLayoutProps {
  currentPage: DocPageId
  title: string
  lead: React.ReactNode
  sublead?: React.ReactNode
  tocLabel: string
  mobileTocLabel: string
  sections: ReadonlyArray<DocSection>
  sidebarMeta: ReadonlyArray<DocMetaItem>
  sidebarAction: DocLink
  footerRight: DocLink
  wide?: boolean
  children: React.ReactNode
}

export function InfoDocLayout({
  currentPage,
  title,
  lead,
  sublead,
  tocLabel,
  mobileTocLabel,
  sections,
  sidebarMeta,
  sidebarAction,
  footerRight,
  wide = false,
  children,
}: InfoDocLayoutProps) {
  const [activeId, setActiveId] = useState<string>(sections[0]?.id ?? '')
  const mobileTocRef = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return
    const nodes = sections
      .map(sec => document.getElementById(sec.id))
      .filter((el): el is HTMLElement => el !== null)
    if (nodes.length === 0) return

    const visible = new Map<string, number>()
    const observer = new IntersectionObserver(
      entries => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.set(entry.target.id, entry.intersectionRatio)
          else visible.delete(entry.target.id)
        }
        if (visible.size > 0) {
          const next = sections.find(sec => visible.has(sec.id))
          if (next) setActiveId(next.id)
        }
      },
      { rootMargin: '-76px 0px -55% 0px', threshold: [0, 0.25, 0.5] },
    )
    for (const node of nodes) observer.observe(node)

    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#/, '')
      const match = sections.find(sec => sec.id === hash)
      if (match) setActiveId(match.id)
    }
    onHashChange()
    window.addEventListener('hashchange', onHashChange)
    return () => {
      observer.disconnect()
      window.removeEventListener('hashchange', onHashChange)
    }
  }, [sections])

  function selectSection(id: string) {
    setActiveId(id)
    if (mobileTocRef.current) mobileTocRef.current.open = false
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
            {DOC_NAV_LINKS.map(link => (
              <a
                key={link.href}
                href={link.href}
                aria-current={link.id === currentPage ? 'page' : undefined}
              >
                {link.label}
              </a>
            ))}
          </nav>
        </div>
      </header>

      <div className="pp-shell">
        <aside className="pp-sidebar">
          <p className="pp-sidebar-title">Contents</p>
          <nav className="pp-toc" aria-label={tocLabel}>
            <ol className="pp-toc-list">
              {sections.map(sec => (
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
            {sidebarMeta.map(item => (
              <div key={item.label}>
                <dt>{item.label}</dt>
                <dd className={item.mono ? 'info-doc-num' : undefined}>{item.value}</dd>
              </div>
            ))}
          </dl>

          <a
            className="pp-sidebar-action"
            href={sidebarAction.href}
            target={sidebarAction.external ? '_blank' : undefined}
            rel={sidebarAction.external ? 'noopener noreferrer' : undefined}
          >
            {sidebarAction.label}
          </a>
        </aside>

        <main id="info-main" className={wide ? 'pp-content pp-content-wide' : 'pp-content'}>
          <header className="pp-hero">
            <h1 className="info-doc-title">{title}</h1>
            <p className="info-doc-lead">{lead}</p>
            {sublead && <p className="info-doc-sublead">{sublead}</p>}
          </header>

          <details ref={mobileTocRef} className="pp-mobile-toc">
            <summary>Jump to section</summary>
            <nav aria-label={mobileTocLabel}>
              <ol className="pp-toc-list">
                {sections.map(sec => (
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

          {children}
        </main>
      </div>

      <footer className="info-doc-footer">
        <div className="info-doc-footer-inner pp-container">
          <span>
            {SITE_METADATA.appName} by {SITE_METADATA.developerName}
          </span>
          <a
            href={footerRight.href}
            target={footerRight.external ? '_blank' : undefined}
            rel={footerRight.external ? 'noopener noreferrer' : undefined}
          >
            {footerRight.label}
          </a>
        </div>
      </footer>
    </div>
  )
}
