import React from 'react'
import { createRoot } from 'react-dom/client'
import { SITE_METADATA } from '../controller/siteInfo'
import { InfoDocLayout } from './InfoDocLayout'

const FEATURES_SECTIONS = [
  { id: 'feat-overview', label: 'Overview' },
  { id: 'feat-atc', label: 'Tower, Ground & Approach' },
  { id: 'feat-safety', label: 'Safety & TCAS II' },
  { id: 'feat-airfield', label: 'Alder Island Airfield' },
  { id: 'feat-apron', label: 'Apron, GSE & Turnarounds' },
  { id: 'feat-fleet', label: 'Fleet & Airlines' },
  { id: 'feat-modes', label: 'Modes, Weather & UI' },
  { id: 'feat-tech', label: 'Offline, Privacy & Engine' },
] as const

const FEATURES_META = [
  { label: 'Airport', value: 'ALDER', mono: true },
  { label: 'Runways', value: '3,800 × 60 m', mono: true },
  { label: 'Stands', value: '94 primary', mono: true },
  { label: 'Aircraft', value: '34 types', mono: true },
] as const

const AIRFIELD_ROWS: readonly [string, string, string][] = [
  ['Parallel runways', '08L/26R, 08R/26L', 'Symmetric 3,800 × 60 m strips with 30° rapid-exit taxiways (A1–A8, D1–D8) and 110 m Code 4F hold-short setbacks.'],
  ['Surface graph', '613 nodes, 1,192 edges', 'One-way collector pairs (TWY A/B/C/D) plus dual midfield alleys (L1–L6) for crossing-free flows.'],
  ['Pier A (Code C)', '32 contact gates', 'A01–A32 along both sides of Pier A for turboprops, regional jets, and narrowbodies.'],
  ['Pier B (C + E MARS)', '24 primary + 20 MARS', 'B01–B14 Code C west; B15–B24 Code E MARS parents east, each converting to two Code C child bays.'],
  ['Pier C (E + F)', '20 widebody gates', 'C01–C10 Code E west; C11–C20 east with Code F tips (C11, C20) for A380 and B747-8 aircraft.'],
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
  return (
    <InfoDocLayout
      currentPage="features"
      title="Features"
      lead={
        <>
          {SITE_METADATA.appName} combines tower, ground, and approach air traffic control with live
          apron operations at Alder Island International Airport (ALDER). Everything runs in your
          browser at 60 Hz with zero servers, zero trackers, and full offline support.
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
            <dt>Runways</dt>
            <dd>2 × 3,800 m</dd>
          </div>
          <div>
            <dt>Aircraft types</dt>
            <dd>34 models</dd>
          </div>
          <div>
            <dt>Simulation</dt>
            <dd>60 Hz offline</dd>
          </div>
        </dl>
        <p>
          Every aircraft lands, vacates, taxis, turns around with physical ground support vehicles,
          pushes back, departs, and hands off without teleporting. Airframe, stand, fuel, baggage,
          and timetable records stay linked from first contact through departure climb.
        </p>
        <figure className="info-doc-figure">
          <img
            src="./guide/workspace-overview.webp"
            alt="Fly From ADLER desktop workspace showing arrival queue, radar, interactive airfield, flight control dock, timetable, and strips"
            loading="lazy"
          />
          <figcaption>
            Live desktop workspace with decoupled arrival queue, radar, airfield canvas, bottom
            control dock, and urgency-sorted flight strips.
          </figcaption>
        </figure>
      </section>

      <section id="feat-atc" className="pp-section" aria-labelledby="feat-atc-h">
        <h2 id="feat-atc-h">Tower, Ground &amp; Approach ATC</h2>
        <p>
          Arrivals enter on regional fixes awaiting runway assignment rather than spawning straight
          onto one fixed ILS. You choose the active runway, pace spacing from the arrival queue,
          and manage every radio clearance through realistic transmit and readback queues.
        </p>
        <ul>
          <li>
            <strong>Hybrid arrival queue:</strong> Pre-final arrivals follow FIFO clearance order;
            established final traffic locks physical distance order. Trailers leave holding orbits
            early once track gap (at least 6 NM or wake/LVP minimum) and ETA spacing stay safe
            behind an inbound leader.
          </li>
          <li>
            <strong>Approach &amp; vectoring:</strong> Hover-preview runway paths, adjust altitude,
            speed, heading, minimum speed, extend downwind, sidestep between parallel runways, or
            issue go-arounds when spacing breaks down.
          </li>
          <li>
            <strong>Wake &amp; runway procedures:</strong> UK RECAT-EU style wake turbulence spacing,
            B752 Heavy treatment, 6 NM LVP separation, Line Up and Wait (LUAW), conditional
            clearances, crosswind-limit protection, and wind-driven configuration flips.
          </li>
          <li>
            <strong>Ground movement &amp; reverse tow:</strong> Crossing-free taxi routes across
            one-way collectors and dual midfield alleys, dynamic pushback locks scaled by wingspan,
            and tug-plus-escort reverse towing (<code className="info-doc-code">REV 60</code>).
          </li>
          <li>
            <strong>Radio contention &amp; readbacks:</strong> Single-channel queueing
            (Queued, Transmitting, Readback), occasional pilot readback errors with verification
            prompts, and both mouse buttons and CLI commands.
          </li>
        </ul>
        <figure className="info-doc-figure">
          <img
            src="./diagrams/09_land_to_takeoff_ops.webp"
            alt="Full land-to-takeoff operational sequence across Tower, Ground, ramp turnaround, and Departure"
            loading="lazy"
          />
          <figcaption>
            End-to-end operational flow from approach assignment through turnaround, pushback, and
            radar handoff.
          </figcaption>
        </figure>
      </section>

      <section id="feat-safety" className="pp-section" aria-labelledby="feat-safety-h">
        <h2 id="feat-safety-h">Safety &amp; TCAS II</h2>
        <p>
          An active safety monitor evaluates airborne separation, runway occupancy, and ground
          incursions continuously while aircraft run their own onboard traffic-alerting logic.
        </p>
        <details className="info-doc-details" open>
          <summary>TCAS II v7.1 and rotorcraft see-and-avoid</summary>
          <div className="info-doc-details-body">
            <ul>
              <li>
                Mode S pairwise coordination prevents dual climbs or dual descents during vertical
                Resolution Advisories (RA), including multi-intruder complementarity checks.
              </li>
              <li>
                RAs inhibit below 1,000 ft AGL per ICAO Annex 10; fixed-wing flights display TA/RA
                badges and recover smoothly to the glideslope once clear of conflict.
              </li>
              <li>
                Civil helicopters run TA-only advisories paired with active VFR see-and-avoid:
                yielding rotorcraft slow or hover, climb +350 ft, break right, and return to
                approach if separation tightens.
              </li>
            </ul>
          </div>
        </details>
        <details className="info-doc-details">
          <summary>Incursion detection, timetable sync &amp; incident replay</summary>
          <div className="info-doc-details-body">
            <p>
              STCA proximity alerts, runway incursion callouts, wake violation penalties, and
              recorded incident replays help review what went wrong. Physical collisions mark both
              involved flights as <code className="info-doc-code">COLLISION</code> on the timetable
              and cancel un-departed onward legs instead of leaving stale Airborne rows.
            </p>
          </div>
        </details>
      </section>

      <section id="feat-airfield" className="pp-section" aria-labelledby="feat-airfield-h">
        <h2 id="feat-airfield-h">Alder Island Airfield (ALDER)</h2>
        <p>
          Alder Island is a reclaimed-island midfield hub built on an 8,400 × 5,600 m grid with a
          declarative, validator-checked surface graph. Every stand enforces ICAO wingspan codes and
          pushback clearances.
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
          Every parked arrival runs a real-world IGOM-modeled turnaround sequence with physical
          ground vehicles navigating service roads independently from active taxiways.
        </p>
        <ul>
          <li>
            <strong>Turnaround state machine:</strong> Shutdown and anti-collision beacon gate,
            jetbridge or airstairs docking, deboarding, parallel servicing (baggage, fuel, catering,
            cleaning), service clear, boarding, bridge retract, and tug pushback.
          </li>
          <li>
            <strong>Deduplicated job dispatch:</strong> Baggage and fuel services complete exactly
            once per turnaround without redundant re-dispatches when trucks return or bowsers refill
            at the Fuel Farm gantry.
          </li>
          <li>
            <strong>60 Hz vehicle physics:</strong> Ackermann steering and articulated baggage
            dollies backed by a Rapier2D WASM collision layer, ARFF crash-tender response from North
            and South fire stations, and depot bay circulation.
          </li>
          <li>
            <strong>People, jetbridges &amp; VDGS:</strong> Zoom-LOD passengers and 14 ramp crew
            roles (marshallers, wing-walkers, headset agents, loaders, fuelers, cleaners, ARFF)
            appear cleanly as you zoom in, paired with glass-roofed jetbridges and stand docking
            states.
          </li>
        </ul>
      </section>

      <section id="feat-fleet" className="pp-section" aria-labelledby="feat-fleet-h">
        <h2 id="feat-fleet-h">Fleet &amp; Fictional Airlines</h2>
        <p>
          Traffic spans 34 modeled aircraft types — from C172 trainers and H135/AW139/S92 helicopters
          to regional turboprops, A320neo/B737 MAX narrowbodies, widebody twins, B747-8 freighters,
          and A380 superheavies — operated by 12 fictional Alder Island airlines with original SVG
          logos and zero real-world airline licensing claims.
        </p>
        <p>
          See full airline profiles, callsigns, terminal assignments, and per-aircraft performance
          tables on the <a href="./architecture.html">Architecture and internals</a> page.
        </p>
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
            <figcaption>15 NM radar scope with live trails and approach spacing context.</figcaption>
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
        <p>
          Live timetable grids track scheduled, estimated, and actual times across rotations with
          delay propagation and filters, while contextual hover tooltips explain every warning,
          queue badge, wake category, and aviation abbreviation right where you need it.
        </p>
      </section>

      <section id="feat-tech" className="pp-section" aria-labelledby="feat-tech-h">
        <h2 id="feat-tech-h">Offline, Privacy &amp; Engine</h2>
        <ul>
          <li>
            <strong>Deterministic MVC architecture:</strong> DOM-free simulation core using seeded
            PRNG for reproducible rewind, replay, and automated trace debugging.
          </li>
          <li>
            <strong>Read-only vector canvas:</strong> High-DPI airfield renderer powered by local
            reusable SVG assets and zero remote CDN dependencies.
          </li>
          <li>
            <strong>Encrypted local saves &amp; reload guard:</strong> Shift saves stay inside
            encrypted browser IndexedDB storage with <code className="info-doc-code">⌘S</code> quick
            save and reload-warning protection against losing unsaved progress.
          </li>
          <li>
            <strong>Installable offline PWA:</strong> Service worker precaches the core app shell
            while lazy-caching documentation diagrams and guide screenshots on first view.
          </li>
          <li>
            <strong>Privacy-first &amp; MIT open source:</strong> Zero cookies, zero accounts, zero
            analytics, and full source available under the MIT License. Read the{' '}
            <a href="./privacy.html">Privacy policy</a> for UK storage details.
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
