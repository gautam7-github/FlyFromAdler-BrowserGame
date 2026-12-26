import React from 'react'

const FONT_SANS = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif'
const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'

function CalloutBadge({ x, y, n }: { x: number; y: number; n: number }) {
  return (
    <g>
      <circle cx={x} cy={y} r="11" fill="#141413" />
      <text
        x={x}
        y={y + 4}
        textAnchor="middle"
        fontFamily={FONT_MONO}
        fontSize="11"
        fontWeight="700"
        fill="#FAF9F6"
      >
        {n}
      </text>
    </g>
  )
}

export function WorkspaceDiagram() {
  return (
    <svg
      viewBox="0 0 760 400"
      role="img"
      aria-label="Annotated map of the Fly From ADLER desktop workspace showing 6 panels"
      className="htp-svg"
    >
      <title>Fly From ADLER desktop workspace layout</title>
      <rect x="0" y="0" width="760" height="400" fill="#F4F3EF" />

      {/* Outer frame */}
      <rect x="12" y="12" width="736" height="376" rx="8" fill="#FAF9F6" stroke="#D6D4CC" strokeWidth="1.5" />

      {/* 1: Top bar */}
      <rect x="12" y="12" width="736" height="44" rx="8" fill="#EEECE6" stroke="#D6D4CC" strokeWidth="1" />
      <rect x="12" y="48" width="736" height="8" fill="#EEECE6" />
      <line x1="12" y1="56" x2="748" y2="56" stroke="#D6D4CC" strokeWidth="1" />
      <text x="58" y="39" fontFamily={FONT_SANS} fontSize="12" fontWeight="700" fill="#141413">
        Role: Combined
      </text>
      <rect x="166" y="23" width="128" height="22" rx="4" fill="#FAF9F6" stroke="#D6D4CC" />
      <text x="230" y="38" textAnchor="middle" fontFamily={FONT_SANS} fontSize="11" fontWeight="600" fill="#141413">
        Field  Radar  Wx
      </text>
      <rect x="308" y="23" width="144" height="22" rx="4" fill="#FAF9F6" stroke="#D6D4CC" />
      <text x="380" y="38" textAnchor="middle" fontFamily={FONT_MONO} fontSize="10.5" fill="#5C5B57">
        26R 26L 260/11 KT
      </text>
      <text x="556" y="38" textAnchor="end" fontFamily={FONT_MONO} fontSize="11" fontWeight="700" fill="#141413">
        06:00Z
      </text>
      <rect x="568" y="23" width="90" height="22" rx="4" fill="#FAF9F6" stroke="#D6D4CC" />
      <text x="613" y="38" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="600" fill="#141413">
        Play / Pause
      </text>
      <rect x="666" y="23" width="70" height="22" rx="4" fill="#FAF9F6" stroke="#D6D4CC" />
      <text x="701" y="38" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="600" fill="#141413">
        1×  Menu
      </text>

      {/* Left slim icon rail */}
      <rect x="12" y="56" width="32" height="332" fill="#EEECE6" stroke="#D6D4CC" strokeWidth="1" />
      <rect x="19" y="72" width="18" height="18" rx="3" fill="#FAF9F6" stroke="#D6D4CC" />
      <rect x="19" y="98" width="18" height="18" rx="3" fill="#FAF9F6" stroke="#D6D4CC" />
      <rect x="19" y="124" width="18" height="18" rx="3" fill="#FAF9F6" stroke="#D6D4CC" />
      <rect x="19" y="328" width="18" height="18" rx="3" fill="#FAF9F6" stroke="#D6D4CC" />
      <rect x="19" y="354" width="18" height="18" rx="3" fill="#FAF9F6" stroke="#D6D4CC" />

      {/* 2: Queue & panels (top-left) */}
      <rect x="44" y="56" width="154" height="188" fill="#FAF9F6" stroke="#D6D4CC" strokeWidth="1" />
      <rect x="44" y="56" width="154" height="28" fill="#EEECE6" />
      <line x1="44" y1="84" x2="198" y2="84" stroke="#D6D4CC" />
      <text x="54" y="74" fontFamily={FONT_SANS} fontSize="11" fontWeight="700" fill="#141413">
        Queue &amp; panels
      </text>
      <text x="188" y="74" textAnchor="end" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        + Add
      </text>
      <rect x="54" y="96" width="134" height="34" rx="4" fill="#F4F3EF" stroke="#D6D4CC" />
      <text x="62" y="111" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill="#141413">
        #1 NLD2906
      </text>
      <rect x="148" y="101" width="32" height="14" rx="3" fill="#E8F5EE" />
      <text x="164" y="111" textAnchor="middle" fontFamily={FONT_MONO} fontSize="9" fontWeight="700" fill="#16794B">
        CLR
      </text>
      <text x="62" y="123" fontFamily={FONT_MONO} fontSize="9.5" fill="#5C5B57">
        RWY 26R · 8.1 NM
      </text>
      <rect x="54" y="138" width="134" height="34" rx="4" fill="#F4F3EF" stroke="#D6D4CC" />
      <text x="62" y="153" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill="#141413">
        #2 CLV228
      </text>
      <rect x="144" y="143" width="36" height="14" rx="3" fill="#FEF3C7" />
      <text x="162" y="153" textAnchor="middle" fontFamily={FONT_MONO} fontSize="9" fontWeight="700" fill="#B45309">
        HOLD
      </text>
      <text x="62" y="165" fontFamily={FONT_MONO} fontSize="9.5" fill="#5C5B57">
        RWY 26R · 12.2 NM
      </text>

      {/* 3: Radar (bottom-left — exact same height as bottom dock: y=244..388, h=144) */}
      <rect x="44" y="244" width="154" height="144" fill="#0D2233" stroke="#D6D4CC" strokeWidth="1" />
      <rect x="44" y="244" width="154" height="26" fill="#EEECE6" />
      <line x1="44" y1="270" x2="198" y2="270" stroke="#D6D4CC" />
      <text x="54" y="261" fontFamily={FONT_SANS} fontSize="11" fontWeight="700" fill="#141413">
        Radar (15 NM)
      </text>
      <circle cx="121" cy="322" r="44" fill="none" stroke="#2B4E6B" strokeWidth="1" />
      <circle cx="121" cy="322" r="24" fill="none" stroke="#2B4E6B" strokeWidth="0.9" strokeDasharray="3 3" />
      <rect x="112" y="319" width="18" height="2" fill="#94A3B8" />
      <rect x="112" y="324" width="18" height="2" fill="#94A3B8" />
      <polyline points="159,306 144,316 132,320" fill="none" stroke="#38BDF8" strokeWidth="1.8" />
      <circle cx="159" cy="306" r="3" fill="#38BDF8" />
      <circle cx="94" cy="336" r="3" fill="#F5C451" />
      <rect x="44" y="368" width="154" height="20" fill="#EEECE6" />
      <text x="54" y="382" fontFamily={FONT_SANS} fontSize="9.5" fill="#5C5B57">
        Arrival  Departure  Path
      </text>

      {/* 4: Field (center) */}
      <rect x="198" y="56" width="386" height="188" fill="#46573E" stroke="#D6D4CC" strokeWidth="1" />
      {/* Apron & piers */}
      <rect x="276" y="114" width="230" height="72" rx="3" fill="#4B5056" />
      <rect x="306" y="122" width="16" height="56" rx="2" fill="#CBD5E1" />
      <rect x="382" y="122" width="16" height="56" rx="2" fill="#CBD5E1" />
      <rect x="458" y="122" width="16" height="56" rx="2" fill="#CBD5E1" />
      {/* Parallel runways */}
      <rect x="236" y="88" width="310" height="11" fill="#1E293B" />
      <line x1="246" y1="93.5" x2="536" y2="93.5" stroke="#FAF9F6" strokeWidth="1" strokeDasharray="8 6" />
      <text x="240" y="83" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill="#FAF9F6">
        08L
      </text>
      <text x="542" y="83" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill="#FAF9F6">
        26R
      </text>
      <rect x="236" y="201" width="310" height="11" fill="#1E293B" />
      <line x1="246" y1="206.5" x2="536" y2="206.5" stroke="#FAF9F6" strokeWidth="1" strokeDasharray="8 6" />
      <text x="240" y="225" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill="#FAF9F6">
        08R
      </text>
      <text x="542" y="225" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill="#FAF9F6">
        26L
      </text>
      {/* Taxiways */}
      <line x1="276" y1="106" x2="506" y2="106" stroke="#EAB308" strokeWidth="1.2" />
      <line x1="276" y1="194" x2="506" y2="194" stroke="#EAB308" strokeWidth="1.2" />
      {/* Helipad badge */}
      <rect x="219" y="142" width="44" height="18" rx="3" fill="#141413" opacity="0.82" />
      <text x="241" y="154" textAnchor="middle" fontFamily={FONT_MONO} fontSize="9" fontWeight="700" fill="#F5C451">
        HLI00
      </text>
      {/* Zoom controls */}
      <rect x="530" y="214" width="44" height="20" rx="4" fill="#FAF9F6" />
      <text x="552" y="228" textAnchor="middle" fontFamily={FONT_MONO} fontSize="11" fontWeight="700" fill="#141413">
        −  +
      </text>

      {/* 5: Bottom dock (same y=244..388 height as Radar!) */}
      <rect x="198" y="244" width="386" height="144" fill="#FAF9F6" stroke="#D6D4CC" strokeWidth="1" />
      <rect x="198" y="244" width="386" height="26" fill="#EEECE6" />
      <line x1="198" y1="270" x2="584" y2="270" stroke="#D6D4CC" />
      <rect x="206" y="248" width="90" height="18" rx="4" fill="#FAF9F6" stroke="#D6D4CC" />
      <text x="251" y="261" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill="#141413">
        Flight control
      </text>
      <text x="330" y="261" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="500" fill="#5C5B57">
        Timetable
      </text>
      <text x="394" y="261" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="500" fill="#5C5B57">
        Radio
      </text>
      {/* Sample flight control body */}
      <text x="212" y="294" fontFamily={FONT_MONO} fontSize="11.5" fontWeight="700" fill="#141413">
        NLD2906  A320/M
      </text>
      <text x="212" y="310" fontFamily={FONT_SANS} fontSize="10.5" fill="#5C5B57">
        Stand A04 · 8.1 NM to 26R
      </text>
      <rect x="212" y="324" width="106" height="26" rx="4" fill="#16794B" />
      <text x="265" y="341" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill="#FFFFFF">
        Clear to land [C]
      </text>
      <rect x="326" y="324" width="92" height="26" rx="4" fill="#FDECEB" stroke="#F04E45" />
      <text x="372" y="341" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill="#B91C1C">
        Go around [G]
      </text>
      <rect x="434" y="286" width="136" height="64" rx="4" fill="#F4F3EF" stroke="#D6D4CC" />
      <text x="444" y="305" fontFamily={FONT_MONO} fontSize="10" fill="#141413">
        ALT  2,400 ft
      </text>
      <text x="444" y="323" fontFamily={FONT_MONO} fontSize="10" fill="#141413">
        SPD  170 kt
      </text>
      <text x="444" y="341" fontFamily={FONT_MONO} fontSize="10" fill="#141413">
        HDG  260°
      </text>
      <text x="212" y="373" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Tabs switch cleanly between Flight control, Timetable, and Radio.
      </text>

      {/* 6: Strips (right, full height) */}
      <rect x="584" y="56" width="164" height="332" fill="#FAF9F6" stroke="#D6D4CC" strokeWidth="1" />
      <rect x="584" y="56" width="164" height="28" fill="#EEECE6" />
      <line x1="584" y1="84" x2="748" y2="84" stroke="#D6D4CC" />
      <text x="594" y="74" fontFamily={FONT_SANS} fontSize="11" fontWeight="700" fill="#141413">
        Strips
      </text>
      <text x="738" y="74" textAnchor="end" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Needs action
      </text>
      <rect x="594" y="96" width="144" height="44" rx="4" fill="#EAF2F8" stroke="#0654AE" />
      <text x="602" y="114" fontFamily={FONT_MONO} fontSize="10.5" fontWeight="700" fill="#141413">
        NLD2906  RWY 26R
      </text>
      <text x="602" y="129" fontFamily={FONT_SANS} fontSize="10" fill="#0654AE">
        Approach 8.1 NM
      </text>
      <rect x="594" y="148" width="144" height="44" rx="4" fill="#FEF3C7" stroke="#D6D4CC" />
      <text x="602" y="166" fontFamily={FONT_MONO} fontSize="10.5" fontWeight="700" fill="#141413">
        ALB412  A08
      </text>
      <text x="602" y="181" fontFamily={FONT_SANS} fontSize="10" fill="#B45309">
        Ready for pushback
      </text>
      <rect x="594" y="200" width="144" height="44" rx="4" fill="#F4F3EF" stroke="#D6D4CC" />
      <text x="602" y="218" fontFamily={FONT_MONO} fontSize="10.5" fontWeight="700" fill="#141413">
        RHD88  26L
      </text>
      <text x="602" y="233" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Hold short 26L
      </text>

      {/* Shared height alignment bracket hint */}
      <line x1="44" y1="244" x2="584" y2="244" stroke="#F04E45" strokeWidth="1.5" strokeDasharray="4 3" />

      {/* Numbered callout badges */}
      <CalloutBadge x={28} y={34} n={1} />
      <CalloutBadge x={121} y={196} n={2} />
      <CalloutBadge x={121} y={294} n={3} />
      <CalloutBadge x={391} y={150} n={4} />
      <CalloutBadge x={560} y={257} n={5} />
      <CalloutBadge x={666} y={282} n={6} />
    </svg>
  )
}

export function ArrivalFlowDiagram() {
  return (
    <svg
      viewBox="0 0 760 258"
      role="img"
      aria-label="Side-view diagram of an arrival from 15 NM first contact through landing, vacate, taxi, and stand turnaround"
      className="htp-svg"
    >
      <title>Arrival flight path from first contact to stand turnaround</title>
      <rect x="0" y="0" width="760" height="258" rx="6" fill="#FAF9F6" stroke="#D6D4CC" strokeWidth="1" />

      {/* Altitude reference lines */}
      <line x1="56" y1="62" x2="730" y2="62" stroke="#E6E3DC" strokeDasharray="4 4" />
      <line x1="56" y1="126" x2="730" y2="126" stroke="#E6E3DC" strokeDasharray="4 4" />
      <line x1="56" y1="194" x2="730" y2="194" stroke="#141413" strokeWidth="2" />
      <text x="48" y="66" textAnchor="end" fontFamily={FONT_MONO} fontSize="10" fill="#5C5B57">
        3-4k ft
      </text>
      <text x="48" y="130" textAnchor="end" fontFamily={FONT_MONO} fontSize="10" fill="#5C5B57">
        1,000 ft
      </text>
      <text x="48" y="198" textAnchor="end" fontFamily={FONT_MONO} fontSize="10" fill="#5C5B57">
        0 ft
      </text>

      {/* Main glideslope descent path */}
      <polyline
        points="82,62 214,88 336,126 436,194"
        fill="none"
        stroke="#0654AE"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {/* Rollout, vacate, taxi to stand */}
      <line x1="436" y1="194" x2="704" y2="194" stroke="#16794B" strokeWidth="3.5" strokeLinecap="round" />

      {/* Go-around dashed arc */}
      <path
        d="M 336 126 Q 430 56 598 48"
        fill="none"
        stroke="#F04E45"
        strokeWidth="2.2"
        strokeDasharray="6 4"
      />
      <polygon points="604,48 594,43 594,53" fill="#F04E45" />
      <text x="612" y="46" fontFamily={FONT_SANS} fontSize="11" fontWeight="700" fill="#B91C1C">
        Go around [G]
      </text>
      <text x="612" y="60" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Climbs out &amp; rejoins approach
      </text>

      {/* Waypoint nodes */}
      {[
        { x: 82, y: 62, c: '#0654AE', label: '15 NM', sub: 'Assign RWY', dy: -22 },
        { x: 214, y: 88, c: '#0654AE', label: 'Approach', sub: 'ALT · SPD · M / D', dy: -24 },
        { x: 336, y: 126, c: '#16794B', label: 'Final', sub: 'Clear to land [C]', dy: 26 },
        { x: 436, y: 194, c: '#141413', label: 'Touchdown', sub: 'Flare & rollout', dy: 24 },
        { x: 544, y: 194, c: '#B45309', label: 'Vacate', sub: 'Past hold-short', dy: 24 },
        { x: 642, y: 194, c: '#16794B', label: 'Taxi [T]', sub: 'To assigned stand', dy: 24 },
      ].map(pt => (
        <g key={pt.label}>
          <circle cx={pt.x} cy={pt.y} r="6" fill="#FAF9F6" stroke={pt.c} strokeWidth="2.5" />
          <text
            x={pt.x}
            y={pt.y + pt.dy}
            textAnchor="middle"
            fontFamily={FONT_SANS}
            fontSize="11"
            fontWeight="700"
            fill="#141413"
          >
            {pt.label}
          </text>
          <text
            x={pt.x}
            y={pt.y + pt.dy + 13}
            textAnchor="middle"
            fontFamily={FONT_SANS}
            fontSize="9.5"
            fill="#5C5B57"
          >
            {pt.sub}
          </text>
        </g>
      ))}

      {/* Stand turnaround box */}
      <rect x="684" y="160" width="54" height="32" rx="4" fill="#EEECE6" stroke="#D6D4CC" />
      <text x="711" y="175" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="700" fill="#141413">
        Stand
      </text>
      <text x="711" y="186" textAnchor="middle" fontFamily={FONT_SANS} fontSize="8.5" fill="#5C5B57">
        Auto turn
      </text>

      {/* Bottom key */}
      <line x1="20" y1="240" x2="40" y2="240" stroke="#0654AE" strokeWidth="2.5" />
      <text x="46" y="244" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Airborne approach
      </text>
      <line x1="164" y1="240" x2="184" y2="240" stroke="#16794B" strokeWidth="2.5" />
      <text x="190" y="244" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Ground movement
      </text>
      <line x1="308" y1="240" x2="328" y2="240" stroke="#F04E45" strokeWidth="2" strokeDasharray="5 3" />
      <text x="334" y="244" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Go-around escape
      </text>
      <text x="740" y="244" textAnchor="end" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Helicopters skip jet queue and fly to HLI00–HLI05
      </text>
    </svg>
  )
}

export function DepartureFlowDiagram() {
  const nodes = [
    { x: 56, label: 'Stand', sub: 'Turn complete', badge: 'P', c: '#141413' },
    { x: 164, label: 'Pushback', sub: 'Tug clears', badge: 'T', c: '#B45309' },
    { x: 274, label: 'Taxi out', sub: 'Follow route', badge: '', c: '#B45309' },
    { x: 382, label: 'Cross RWY', sub: 'Verify clear', badge: 'X', c: '#B45309' },
    { x: 492, label: 'Line up', sub: 'Stage on center', badge: 'L', c: '#0654AE' },
    { x: 600, label: 'Takeoff', sub: 'Check WAKE', badge: 'K', c: '#16794B' },
    { x: 704, label: 'Handoff', sub: 'Above 1,000 ft', badge: 'H', c: '#16794B' },
  ]
  return (
    <svg
      viewBox="0 0 760 220"
      role="img"
      aria-label="Departure flow diagram from stand pushback through taxi, runway crossing, line up, takeoff, abort branch, and handoff"
      className="htp-svg"
    >
      <title>Departure clearance flow from stand to radar handoff</title>
      <rect x="0" y="0" width="760" height="220" rx="6" fill="#FAF9F6" stroke="#D6D4CC" strokeWidth="1" />

      {/* Ground track */}
      <line x1="56" y1="112" x2="600" y2="112" stroke="#141413" strokeWidth="2.5" />
      {/* Climb track */}
      <line x1="600" y1="112" x2="704" y2="54" stroke="#16794B" strokeWidth="3" strokeLinecap="round" />
      <polygon points="711,50 699,51 704,60" fill="#16794B" />

      {/* Abort takeoff branch */}
      <path d="M 594 120 Q 594 166 530 166" fill="none" stroke="#F04E45" strokeWidth="2" strokeDasharray="5 4" />
      <polygon points="524,166 534,161 534,171" fill="#F04E45" />
      <text x="518" y="164" textAnchor="end" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill="#B91C1C">
        Abort takeoff [A]
      </text>
      <text x="518" y="177" textAnchor="end" fontFamily={FONT_SANS} fontSize="9.5" fill="#5C5B57">
        If runway conflict develops before rotation
      </text>

      {nodes.map((n, i) => {
        const y = i === nodes.length - 1 ? 54 : 112
        const labelY = i === nodes.length - 1 ? 82 : 140
        return (
          <g key={n.label}>
            {n.badge && (
              <g>
                <rect x={n.x - 13} y={y - 36} width="26" height="20" rx="4" fill="#EEECE6" stroke="#D6D4CC" />
                <text
                  x={n.x}
                  y={y - 22}
                  textAnchor="middle"
                  fontFamily={FONT_MONO}
                  fontSize="11"
                  fontWeight="700"
                  fill="#141413"
                >
                  {n.badge}
                </text>
              </g>
            )}
            <circle cx={n.x} cy={y} r="6.5" fill="#FAF9F6" stroke={n.c} strokeWidth="2.5" />
            <text
              x={n.x}
              y={labelY}
              textAnchor="middle"
              fontFamily={FONT_SANS}
              fontSize="11"
              fontWeight="700"
              fill="#141413"
            >
              {n.label}
            </text>
            <text
              x={n.x}
              y={labelY + 13}
              textAnchor="middle"
              fontFamily={FONT_SANS}
              fontSize="9.5"
              fill="#5C5B57"
            >
              {n.sub}
            </text>
          </g>
        )
      })}

      {/* Immediate hint */}
      <text x="20" y="202" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Tip: Press I (Immediate) when available to roll onto the runway and take off without pausing.
      </text>
      <text x="740" y="202" textAnchor="end" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        WAIT for tug disconnect before Taxi [T]
      </text>
    </svg>
  )
}

export function RunwayWindDiagram() {
  return (
    <svg
      viewBox="0 0 760 198"
      role="img"
      aria-label="Comparison of ALDER parallel runway directions in westerly wind (26R and 26L) versus easterly wind (08L and 08R)"
      className="htp-svg"
    >
      <title>ALDER runway direction flips into the wind</title>
      <rect x="0" y="0" width="760" height="198" rx="6" fill="#FAF9F6" stroke="#D6D4CC" strokeWidth="1" />
      <line x1="380" y1="16" x2="380" y2="182" stroke="#D6D4CC" strokeWidth="1" />

      {/* Left: Westerly 260° */}
      <text x="24" y="34" fontFamily={FONT_SANS} fontSize="12.5" fontWeight="700" fill="#141413">
        Westerly wind (260°)
      </text>
      <text x="356" y="34" textAnchor="end" fontFamily={FONT_MONO} fontSize="11" fontWeight="700" fill="#16794B">
        Use 26R / 26L
      </text>
      <line x1="60" y1="54" x2="112" y2="54" stroke="#0654AE" strokeWidth="2" />
      <polygon points="118,54 108,49 108,59" fill="#0654AE" />
      <text x="126" y="58" fontFamily={FONT_SANS} fontSize="10" fill="#0654AE">
        Wind blows east
      </text>

      <rect x="60" y="84" width="260" height="14" rx="2" fill="#1E293B" />
      <text x="64" y="79" fontFamily={FONT_MONO} fontSize="10" fill="#5C5B57">
        08L
      </text>
      <text x="316" y="79" textAnchor="end" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill="#16794B">
        26R active
      </text>
      <line x1="336" y1="91" x2="294" y2="91" stroke="#16794B" strokeWidth="2.5" />
      <polygon points="286,91 296,86 296,96" fill="#16794B" />

      <rect x="116" y="106" width="148" height="26" rx="3" fill="#EEECE6" stroke="#D6D4CC" />
      <text x="190" y="123" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Piers A · B · C
      </text>
      <rect x="58" y="110" width="48" height="18" rx="3" fill="#141413" />
      <text x="82" y="123" textAnchor="middle" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill="#F5C451">
        HLI00
      </text>

      <rect x="60" y="140" width="260" height="14" rx="2" fill="#1E293B" />
      <text x="64" y="168" fontFamily={FONT_MONO} fontSize="10" fill="#5C5B57">
        08R
      </text>
      <text x="316" y="168" textAnchor="end" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill="#16794B">
        26L active
      </text>
      <line x1="336" y1="147" x2="294" y2="147" stroke="#16794B" strokeWidth="2.5" />
      <polygon points="286,147 296,142 296,152" fill="#16794B" />
      <text x="24" y="185" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Traffic takes off and lands heading west into the wind.
      </text>

      {/* Right: Easterly 080° */}
      <text x="404" y="34" fontFamily={FONT_SANS} fontSize="12.5" fontWeight="700" fill="#141413">
        Easterly wind (080°)
      </text>
      <text x="736" y="34" textAnchor="end" fontFamily={FONT_MONO} fontSize="11" fontWeight="700" fill="#16794B">
        Use 08L / 08R
      </text>
      <line x1="498" y1="54" x2="446" y2="54" stroke="#0654AE" strokeWidth="2" />
      <polygon points="440,54 450,49 450,59" fill="#0654AE" />
      <text x="506" y="58" fontFamily={FONT_SANS} fontSize="10" fill="#0654AE">
        Wind blows west
      </text>

      <rect x="440" y="84" width="260" height="14" rx="2" fill="#1E293B" />
      <text x="444" y="79" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill="#16794B">
        08L active
      </text>
      <text x="696" y="79" textAnchor="end" fontFamily={FONT_MONO} fontSize="10" fill="#5C5B57">
        26R
      </text>
      <line x1="424" y1="91" x2="466" y2="91" stroke="#16794B" strokeWidth="2.5" />
      <polygon points="474,91 464,86 464,96" fill="#16794B" />

      <rect x="496" y="106" width="148" height="26" rx="3" fill="#EEECE6" stroke="#D6D4CC" />
      <text x="570" y="123" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Piers A · B · C
      </text>
      <rect x="438" y="110" width="48" height="18" rx="3" fill="#141413" />
      <text x="462" y="123" textAnchor="middle" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill="#F5C451">
        HLI00
      </text>

      <rect x="440" y="140" width="260" height="14" rx="2" fill="#1E293B" />
      <text x="444" y="168" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill="#16794B">
        08R active
      </text>
      <text x="696" y="168" textAnchor="end" fontFamily={FONT_MONO} fontSize="10" fill="#5C5B57">
        26L
      </text>
      <line x1="424" y1="147" x2="466" y2="147" stroke="#16794B" strokeWidth="2.5" />
      <polygon points="474,147 464,142 464,152" fill="#16794B" />
      <text x="404" y="185" fontFamily={FONT_SANS} fontSize="10" fill="#5C5B57">
        Runway direction flips together when the wind shifts.
      </text>
    </svg>
  )
}
