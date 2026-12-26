import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { SITE_METADATA } from '../controller/siteInfo'
import {
  ArrivalFlowDiagram,
  DepartureFlowDiagram,
  RunwayWindDiagram,
  WorkspaceDiagram,
} from './guide-diagrams'
import '../view/styles/info-pages.css'

const GUIDE_SECTIONS = [
  { id: 'htp-start', label: 'Start here' },
  { id: 'htp-screen', label: 'Reading your screen' },
  { id: 'htp-arrival', label: 'First arrival' },
  { id: 'htp-departure', label: 'First departure' },
  { id: 'htp-situations', label: 'Common situations' },
  { id: 'htp-keys', label: 'Keyboard shortcuts' },
  { id: 'htp-cli', label: 'Command line' },
  { id: 'htp-scoring', label: 'Modes and scoring' },
] as const

type SectionId = (typeof GUIDE_SECTIONS)[number]['id']

const WORKSPACE_AREAS: readonly [string, string][] = [
  ['Top bar', 'Switches Role (Combined, TWR, GND), changes Display view (Field, Radar, Wx), opens the weather and runway summary, shows the Zulu clock, plays or pauses, changes sim speed (1x to 10x), and opens Menu.'],
  ['Queue & panels (top left)', 'Lists queued arrivals per runway (#1, #2, spacing, CLR, HOLD, TA, RA). Click + Add to pin extra helper panels or a scratchpad note.'],
  ['Radar (bottom left)', 'Displays the 15 NM airspace view with recorded flight paths from first contact. Shares the exact same height as the bottom dock and resizes with it.'],
  ['Field (center)', 'Interactive airport map. Drag to pan, scroll or click - / + to zoom, and click any aircraft to select it. Hovering a runway option previews its approach or taxi path.'],
  ['Flight control, Timetable & Radio (bottom)', 'Grouped together in one dock. Clicking any flight opens Flight control right beside Timetable (upcoming movements) and Radio (ATIS and transcript).'],
  ['Strips (right)', 'Lists active flights sorted by urgency and filtered to Needs action by default so the next decision stays at the top.'],
]

const ARRIVAL_STEPS: readonly { title: string; body: string; tip?: string }[] = [
  {
    title: 'Spot the inbound flight',
    body: 'Watch the top of Strips (or press Tab) to pick the next aircraft waiting for a clearance. Arrivals appear in blue on the Radar panel as they enter the 15 NM ring.',
  },
  {
    title: 'Assign a runway',
    body: 'With the arrival selected, open Flight control and assign an active runway. Hovering a runway previews the approach line on the Field before you click.',
    tip: 'By default in westerly winds, arrivals and departures use 26R and 26L. When winds shift easterly, traffic flips to 08L and 08R. Helicopters route to R01.',
  },
  {
    title: 'Wait for radio readback',
    body: 'Every clearance travels through the radio queue: Queued, Transmitting, then Readback. Pilots take a moment to reply and only one transmission runs at a time.',
    tip: 'If a pilot reads back the wrong runway or instruction, a Verify readback alert pops up with a countdown. Select the flight and click Correct readback or Say again.',
  },
  {
    title: 'Keep safe spacing',
    body: 'Use Altitude, Speed, Heading, Min speed (M), or Extend (D) in Flight control to separate aircraft lining up for final. Check the Arrival queue on the top left to see #1, #2, and NM spacing.',
  },
  {
    title: 'Clear to land (C)',
    body: 'Once the preceding arrival or departure is clear of the runway hold-short line, click Clear to land or press C. If spacing collapses on short final, click Go around (G) immediately.',
  },
  {
    title: 'Taxi to stand (T)',
    body: 'After touchdown the aircraft slows down, takes a rapid-exit taxiway, and waits past the hold-short line. Select it and issue Taxi (T) to send it to its stand (Concourse A, B, C, remote, cargo, or R01).',
  },
  {
    title: 'Automatic turnaround',
    body: 'Once parked with chocks on and the red anti-collision beacon off, ground crews service the flight automatically: bridge or stairs, deboarding, baggage, fuel, catering, cleaning, and boarding.',
  },
]

const DEPARTURE_STEPS: readonly { title: string; body: string; tip?: string }[] = [
  {
    title: 'Approve pushback (P)',
    body: 'When turnaround finishes and the strip reads Ready for pushback, select the aircraft and click Approve Pushback (or press P). Wait for the tug to push it back onto the taxilane, start engines, and disconnect.',
  },
  {
    title: 'Clear to taxi (T)',
    body: 'Once the tug pulls clear, issue Taxi (T). The yellow path preview shows the exact route from stand to departure runway.',
  },
  {
    title: 'Cross active runways safely (X)',
    body: 'If a taxiing aircraft stops at a runway crossing hold bar, verify no aircraft is landing, rolling, or lined up on that runway before clicking Cross Runway (X).',
  },
  {
    title: 'Line up and wait (L)',
    body: 'When the aircraft reaches the departure hold-short line and the runway is free, click Line up & wait (L) to stage it on the centerline.',
  },
  {
    title: 'Clear for takeoff (K)',
    body: 'Check wind, final approach, and any WAKE countdown after a Heavy or Super departure. Click Takeoff (K) when clear. If a conflict appears before liftoff, click Abort takeoff (A).',
    tip: 'If you need a tight gap before an arrival, Immediate (I) skips pausing on the runway when available.',
  },
  {
    title: 'Hand off to Departure Radar (H)',
    body: 'Once the departure climbs past 1,000 ft, select it and click Handoff (H) to transfer it to Departure Radar and complete the movement.',
  },
]

const WORKSPACE_KEYS: readonly [string, string][] = [
  ['Space', 'Play or pause the simulation (locked in Hardcore mode).'],
  ['Tab', 'Select the next urgent flight waiting for a clearance.'],
  ['Esc', 'Close the floating command composer, or deselect the current flight.'],
  ['/', 'Open and focus the radio command line.'],
  ['Cmd+K / Ctrl+K', 'Open the Find palette to jump to any flight, area, or runway.'],
  ['R', 'Toggle the Radar panel on or off.'],
  ['V', 'Cycle projected aircraft track length (Off, 30 s, 60 s).'],
  ['1 / 2 / 3', 'Jump between camera presets (1 switches to Radar view).'],
]

const CLEARANCE_KEYS: readonly [string, string][] = [
  ['P', 'Approve Pushback'],
  ['T', 'Taxi'],
  ['H or Q', 'Hold position (H also issues Handoff when airborne above 1,000 ft)'],
  ['C', 'Clear to land'],
  ['L', 'Line up & wait'],
  ['K', 'Takeoff'],
  ['I', 'Immediate takeoff'],
  ['X', 'Cross Runway'],
  ['G', 'Go around'],
  ['A', 'Abort takeoff'],
  ['E', 'Expedite vacate'],
  ['F', 'Land after'],
  ['S', 'Speed'],
  ['Y', 'Heading'],
  ['M', 'Min speed'],
  ['D', 'Extend approach'],
  ['J', 'Intersection departure'],
]

const CLI_EXAMPLES: readonly [string, string][] = [
  ['RWY 26R', 'Assign runway 26R to an inbound arrival.'],
  ['PUSH', 'Approve pushback from the stand (or PUSH FACE NORTH).'],
  ['TAXI A04', 'Taxi to stand A04 (or TAXI VIA A B HOLD SHORT C).'],
  ['CROSS 26L', 'Clear a waiting aircraft to cross runway 26L.'],
  ['CTL / C2L / L26R', 'Clear the selected arrival to land.'],
  ['LUAW', 'Line up and wait on the assigned departure runway.'],
  ['CTO', 'Clear the lined-up aircraft for takeoff.'],
  ['HOLD', 'Hold position right where the aircraft is.'],
  ['GA / RTO', 'Send an arrival around (GA) or abort a takeoff roll (RTO).'],
  ['SPD 180', 'Set assigned speed between 50 and 260 kt.'],
  ['ALT 2000 / FL030', 'Assign altitude between 500 and 12,000 ft.'],
  ['HDG 260', 'Assign magnetic heading between 001 and 360.'],
  ['MIN / EXT', 'Reduce to minimum approach speed or extend approach (also ORBIT LEFT / RIGHT).'],
  ['EXP', 'Expedite vacating the runway after touchdown.'],
  ['REV 60', 'Dispatch a tug and escort to reverse a taxiing aircraft (10 to 200 m).'],
  ['HANDOFF', 'Transfer an airborne departure above 1,000 ft to Departure Radar.'],
]

const PENALTIES: readonly [string, string, string, string][] = [
  ['Wake violation', '-150', '-4', 'No'],
  ['Loss of separation', '-250', '-10', 'Yes'],
  ['Runway incursion', '-400', '-20', 'Yes'],
  ['Collision', '-1000', '-100', 'Yes'],
]

export function HowToPlayPage() {
  const [activeId, setActiveId] = useState<SectionId>('htp-start')
  const mobileTocRef = useRef<HTMLDetailsElement>(null)

  useEffect(() => {
    if (typeof window === 'undefined' || typeof IntersectionObserver === 'undefined') return
    const nodes = GUIDE_SECTIONS.map(sec => document.getElementById(sec.id)).filter(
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
          const next = GUIDE_SECTIONS.find(sec => visible.has(sec.id))
          if (next) setActiveId(next.id)
        }
      },
      { rootMargin: '-76px 0px -55% 0px', threshold: [0, 0.25, 0.5] },
    )
    for (const node of nodes) observer.observe(node)

    const onHashChange = () => {
      const hash = window.location.hash.replace(/^#/, '')
      const match = GUIDE_SECTIONS.find(sec => sec.id === hash)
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
            <a href="./how-to-play.html" aria-current="page">
              How to play
            </a>
            <a href="./architecture.html">Architecture and internals</a>
            <a href="./privacy.html">Privacy policy</a>
          </nav>
        </div>
      </header>

      <div className="pp-shell">
        <aside className="pp-sidebar">
          <p className="pp-sidebar-title">Contents</p>
          <nav className="pp-toc" aria-label="How to play sections">
            <ol className="pp-toc-list">
              {GUIDE_SECTIONS.map(sec => (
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
              <dt>Airport</dt>
              <dd className="info-doc-num">ALDER</dd>
            </div>
            <div>
              <dt>Runways</dt>
              <dd className="info-doc-num">08L/26R, 08R/26L</dd>
            </div>
            <div>
              <dt>Helipad</dt>
              <dd className="info-doc-num">R01</dd>
            </div>
          </dl>

          <a className="pp-sidebar-action" href="./">
            Open the tower
          </a>
        </aside>

        <main id="info-main" className="pp-content">
          <header className="pp-hero">
            <h1 className="info-doc-title">How to play</h1>
            <p className="info-doc-lead">
              You run the control tower at {SITE_METADATA.airportName}. Your job is straightforward:
              bring inbound flights down safely, park them at stands, push departures back, cross
              runways without conflicts, and hand every departure off to radar.
            </p>
          </header>

          <details ref={mobileTocRef} className="pp-mobile-toc">
            <summary>Jump to section</summary>
            <nav aria-label="How to play mobile sections">
              <ol className="pp-toc-list">
                {GUIDE_SECTIONS.map(sec => (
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

          <section id="htp-start" className="pp-section pp-section-first" aria-labelledby="htp-start-h">
            <h2 id="htp-start-h" className="pp-sr-heading">
              Start here
            </h2>
            <dl className="pp-glance">
              <div>
                <dt>Recommended start</dt>
                <dd>Shift, Practice, Light</dd>
              </div>
              <div>
                <dt>Play / Pause</dt>
                <dd>Spacebar</dd>
              </div>
              <div>
                <dt>Next flight</dt>
                <dd>Tab key</dd>
              </div>
              <div>
                <dt>Golden rule</dt>
                <dd>Keep runways clear</dd>
              </div>
            </dl>
            <p className="pp-summary-note">
              Practice shifts start paused so you can look around before starting the clock. Press{' '}
              <code className="info-doc-code">Space</code> (or click <strong>Play</strong>) when
              you are ready for traffic to move.
            </p>
          </section>

          <section id="htp-screen" className="pp-section" aria-labelledby="htp-screen-h">
            <h2 id="htp-screen-h">Reading your screen</h2>
            <p>
              Everything is organized so you never have to hunt for what needs attention next. The
              dashed red line marks where <strong>Radar</strong> and the bottom dock lock to the
              exact same height.
            </p>
            <figure className="info-doc-figure htp-figure">
              <WorkspaceDiagram />
              <figcaption>
                Workspace layout map: 1 Top bar, 2 Queue &amp; panels, 3 Radar (dock height), 4
                Field, 5 Flight control / Timetable / Radio dock, and 6 Strips.
              </figcaption>
            </figure>
            <figure className="info-doc-figure htp-figure">
              <img
                src="./guide/workspace-overview.webp"
                alt="Live screenshot of Fly From ADLER showing Queue and panels, dock-height Radar, Field, Timetable dock, and Strips"
              />
              <figcaption>
                Real opening shift view before traffic starts moving. Click Play (or press Space)
                when you are ready.
              </figcaption>
            </figure>
            <div className="info-doc-table-wrap">
              <table className="info-doc-table">
                <thead>
                  <tr>
                    <th>Panel</th>
                    <th>What it shows and controls</th>
                  </tr>
                </thead>
                <tbody>
                  {WORKSPACE_AREAS.map(([panel, desc]) => (
                    <tr key={panel}>
                      <td>
                        <strong>{panel}</strong>
                      </td>
                      <td>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="info-doc-note">
              You can drag the dividers between panes to resize them, or click{' '}
              <strong>Menu</strong> then <strong>Reset layout</strong> if you want the default view
              back. On small phone screens, switch panels with the bottom tabs.
            </p>
          </section>

          <section id="htp-arrival" className="pp-section" aria-labelledby="htp-arrival-h">
            <h2 id="htp-arrival-h">First arrival: step by step</h2>
            <p>
              Follow these seven steps for every arriving aircraft from first radio call to parked
              at its gate.
            </p>
            <figure className="info-doc-figure htp-figure">
              <ArrivalFlowDiagram />
              <figcaption>
                Arrival descent profile from 15 NM first contact to automatic turnaround at the
                stand. Press G early if spacing breaks on final.
              </figcaption>
            </figure>
            <figure className="info-doc-figure htp-figure">
              <img
                src="./guide/flight-control-row.webp"
                alt="Live screenshot of Radar with NLD228 selected next to Flight control showing runway assignment, speed, altitude, and heading controls"
              />
              <figcaption>
                Live bottom row with NLD228 selected: Radar highlights the inbound track on the left
                while Flight control opens inside the bottom dock beside Timetable and Radio.
              </figcaption>
            </figure>
            <ol className="htp-steps">
              {ARRIVAL_STEPS.map((step, i) => (
                <li key={step.title} className="htp-step">
                  <span className="htp-step-num info-doc-num">{i + 1}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.body}</p>
                    {step.tip && <p className="htp-step-tip">{step.tip}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section id="htp-departure" className="pp-section" aria-labelledby="htp-departure-h">
            <h2 id="htp-departure-h">First departure: step by step</h2>
            <p>
              Once a flight finishes turnaround, reverse the flow to send it back into the sky.
            </p>
            <figure className="info-doc-figure htp-figure">
              <DepartureFlowDiagram />
              <figcaption>
                Every clearance moves the flight one gate forward: Pushback (P), Taxi (T), Cross
                runway (X), Line up (L), Takeoff (K), and Handoff (H).
              </figcaption>
            </figure>
            <ol className="htp-steps">
              {DEPARTURE_STEPS.map((step, i) => (
                <li key={step.title} className="htp-step">
                  <span className="htp-step-num info-doc-num">{i + 1}</span>
                  <div>
                    <strong>{step.title}</strong>
                    <p>{step.body}</p>
                    {step.tip && <p className="htp-step-tip">{step.tip}</p>}
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section id="htp-situations" className="pp-section" aria-labelledby="htp-situations-h">
            <h2 id="htp-situations-h">Common situations</h2>
            <p>Open any card below when you run into it during a shift.</p>
            <figure className="info-doc-figure htp-figure">
              <RunwayWindDiagram />
              <figcaption>
                Planes always land and take off into the wind. When winds shift between west and
                east, both parallel runways flip together.
              </figcaption>
            </figure>
            <div className="info-doc-disclosures">
              <details className="info-doc-details" open>
                <summary>Pilot read back the wrong instruction (Verify readback)</summary>
                <div className="info-doc-details-body">
                  <p>
                    When a pilot mishears a clearance, a chip appears showing the callsign and a
                    countdown timer. Click it immediately, check the expected call against what they
                    repeated, and send <strong>Correct readback</strong> or <strong>Say again</strong>.
                  </p>
                </div>
              </details>
              <details className="info-doc-details">
                <summary>Two arrivals are closing in too fast</summary>
                <div className="info-doc-details-body">
                  <p>
                    Slow the trailing aircraft with <strong>Min speed</strong> (
                    <code className="info-doc-code">M</code>) or add extra track miles with{' '}
                    <strong>Extend</strong> (<code className="info-doc-code">D</code>). If an
                    aircraft is already on short final behind an occupied runway, click{' '}
                    <strong>Go around</strong> (<code className="info-doc-code">G</code>). Never
                    force a tight landing.
                  </p>
                </div>
              </details>
              <details className="info-doc-details">
                <summary>Taxiing aircraft blocked or needs to back up</summary>
                <div className="info-doc-details-body">
                  <p>
                    Issue <strong>Hold position</strong> (<code className="info-doc-code">H</code>{' '}
                    or <code className="info-doc-code">Q</code>) to freeze traffic cleanly before
                    they meet. If you need a plane to back out of a tight spot, open the{' '}
                    <strong>Console</strong> tab in Flight control (or press{' '}
                    <code className="info-doc-code">/</code>) and run{' '}
                    <code className="info-doc-code">REV 60</code> to call in a tug and escort
                    vehicle.
                  </p>
                </div>
              </details>
              <details className="info-doc-details">
                <summary>Helicopters and charter flights (R01)</summary>
                <div className="info-doc-details-body">
                  <p>
                    Helicopters use the R01 helipad at the west charter annex rather than the main
                    jet runways. They do not occupy the fixed-wing arrival queue, so you can handle
                    them alongside normal runway waves.
                  </p>
                </div>
              </details>
              <details className="info-doc-details">
                <summary>TCAS warnings (TA and RA badges)</summary>
                <div className="info-doc-details-body">
                  <p>
                    An amber <strong>TA</strong> badge means nearby traffic triggered a traffic
                    advisory. A red <strong>RA</strong> badge means the flight crew is following an
                    automated climb or descend resolution advisory. Keep conflicting traffic clear
                    until the alert resets.
                  </p>
                </div>
              </details>
              <details className="info-doc-details">
                <summary>Weather shifts, fog (LVP), and lighting</summary>
                <div className="info-doc-details-body">
                  <p>
                    Click the weather button in the top bar (or switch to <strong>Wx</strong> view)
                    to check wind direction, gusts, visibility, and ceiling. During Low Visibility
                    Procedures (<strong>LVP</strong>), required spacing grows automatically. Use the
                    Weather panel to adjust Approach, Runway, PAPI, and Taxiway light intensity.
                  </p>
                </div>
              </details>
              <details className="info-doc-details">
                <summary>Full Radar view screenshot (15 NM airspace)</summary>
                <div className="info-doc-details-body">
                  <figure className="info-doc-figure">
                    <img
                      src="./guide/radar-view.webp"
                      alt="Full-screen Radar view showing 3 to 15 NM range rings and arrival fixes NORMO, TIDEW, REEFS, and SHORE"
                    />
                    <figcaption>
                      Switch to Radar in the top bar for a wide 15 NM airspace picture with entry
                      fixes (NORMO, TIDEW, REEFS, SHORE) and recorded paths.
                    </figcaption>
                  </figure>
                </div>
              </details>
              <details className="info-doc-details">
                <summary>Full landing-to-takeoff lifecycle diagram</summary>
                <div className="info-doc-details-body">
                  <figure className="info-doc-figure">
                    <img
                      src="./diagrams/09_land_to_takeoff_ops.webp"
                      alt="Complete landing to turnaround to takeoff operational lifecycle diagram for ALDER"
                    />
                    <figcaption>
                      Detailed operations map connecting touchdown, taxi-in, automatic stand
                      servicing, pushback, and departure climb-out.
                    </figcaption>
                  </figure>
                </div>
              </details>
            </div>
          </section>

          <section id="htp-keys" className="pp-section" aria-labelledby="htp-keys-h">
            <h2 id="htp-keys-h">Keyboard shortcuts</h2>
            <p>
              Clearance keys act on whichever flight is currently selected. Press{' '}
              <code className="info-doc-code">Space</code> anywhere outside a text box to pause or
              resume.
            </p>
            <h3 className="info-doc-subhead">Workspace</h3>
            <div className="info-doc-table-wrap">
              <table className="info-doc-table">
                <thead>
                  <tr>
                    <th>Key</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {WORKSPACE_KEYS.map(([key, action]) => (
                    <tr key={key}>
                      <td>
                        <code className="info-doc-code">{key}</code>
                      </td>
                      <td>{action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <h3 className="info-doc-subhead htp-table-gap">Clearances</h3>
            <div className="info-doc-table-wrap">
              <table className="info-doc-table">
                <thead>
                  <tr>
                    <th>Key</th>
                    <th>Clearance</th>
                  </tr>
                </thead>
                <tbody>
                  {CLEARANCE_KEYS.map(([key, action]) => (
                    <tr key={key}>
                      <td>
                        <code className="info-doc-code">{key}</code>
                      </td>
                      <td>{action}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="htp-cli" className="pp-section" aria-labelledby="htp-cli-h">
            <h2 id="htp-cli-h">Command line reference</h2>
            <p>
              Press <code className="info-doc-code">/</code> anywhere (or open the{' '}
              <strong>Console</strong> tab inside Flight control) to type clearances directly.
              Include a callsign first when targeting another aircraft (for example{' '}
              <code className="info-doc-code">NLD2906 GA</code>), or omit it for the selected
              flight. Press <code className="info-doc-code">Tab</code> to autocomplete.
            </p>
            <div className="info-doc-table-wrap">
              <table className="info-doc-table">
                <thead>
                  <tr>
                    <th>Command</th>
                    <th>What it does</th>
                  </tr>
                </thead>
                <tbody>
                  {CLI_EXAMPLES.map(([cmd, desc]) => (
                    <tr key={cmd}>
                      <td>
                        <code className="info-doc-code">{cmd}</code>
                      </td>
                      <td>{desc}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section id="htp-scoring" className="pp-section" aria-labelledby="htp-scoring-h">
            <h2 id="htp-scoring-h">Modes, safety and scoring</h2>
            <p>
              Before starting, pick a mode, duration, difficulty, traffic level, and weather preset
              on the launch screen.
            </p>
            <ul className="info-doc-list">
              <li>
                <strong>Modes:</strong> <strong>Shift</strong> (15, 30, or 60 minutes),{' '}
                <strong>Endless</strong> (keep running as long as you want), or{' '}
                <strong>Sandbox</strong> (allows rewind and custom layouts).
              </li>
              <li>
                <strong>Difficulty:</strong> <strong>Practice</strong> starts paused and lets you
                pause or rewind; <strong>Ranked</strong> starts live and allows pause;{' '}
                <strong>Hardcore</strong> locks pause and keeps time running even while panels are
                open.
              </li>
              <li>
                <strong>Traffic &amp; Turnaround:</strong> Pick <strong>Light</strong>,{' '}
                <strong>Medium</strong>, <strong>Heavy</strong>, or <strong>Ultra</strong> traffic
                density, plus <strong>1x</strong> or <strong>2x</strong> turnaround speed.
              </li>
              <li>
                <strong>Saves:</strong> Active shifts autosave encrypted inside your browser every 5
                minutes. You can also export or import a passphrase-protected save file in{' '}
                <strong>Settings</strong>.
              </li>
            </ul>
            <h3 className="info-doc-subhead htp-table-gap">Safety penalties</h3>
            <div className="info-doc-table-wrap">
              <table className="info-doc-table">
                <thead>
                  <tr>
                    <th>Event</th>
                    <th>Score</th>
                    <th>Safety</th>
                    <th>Caps grade</th>
                  </tr>
                </thead>
                <tbody>
                  {PENALTIES.map(([event, score, safety, cap]) => (
                    <tr key={event}>
                      <td>{event}</td>
                      <td className="info-doc-num">{score}</td>
                      <td className="info-doc-num">{safety}</td>
                      <td>{cap}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="info-doc-note">
              Your shift grade combines completed movements and remaining safety score. Avoid
              incursions and separation losses first — steady, safe throughput always beats rushing
              a tight runway gap.
            </p>
          </section>
        </main>
      </div>

      <footer className="info-doc-footer">
        <div className="info-doc-footer-inner pp-container">
          <span>
            {SITE_METADATA.appName} by {SITE_METADATA.developerName}
          </span>
          <a href="./">Play game</a>
        </div>
      </footer>
    </div>
  )
}

if (typeof document !== 'undefined') {
  const el = document.getElementById('root')
  if (el) createRoot(el).render(<HowToPlayPage />)
}
