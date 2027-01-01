import React from 'react'

const FONT_SANS = 'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Arial, sans-serif'
const FONT_MONO = 'ui-monospace, "SFMono-Regular", Menlo, Consolas, monospace'

const P = {
  bg: '#ECEEE9',
  vellum: '#F7F8F5',
  datum: '#E5E8E1',
  rule: '#C8CEC4',
  ruleSoft: '#D6DBD1',
  tick: '#8B948C',
  ink: '#15191C',
  ink2: '#464E48',
  ink3: '#5A635C',
  frame: '#252C2F',
  asphalt: '#161B1F',
  accent: '#B83B28',
  accentWash: '#F3E7E4',
}

function PlateFrame({ w, h }: { w: number; h: number }) {
  const m = 8
  const leg = 12
  const rx = w - m
  const ry = h - m
  return (
    <g>
      <rect x="0" y="0" width={w} height={h} fill={P.bg} />
      <rect x={m} y={m} width={w - m * 2} height={h - m * 2} fill="none" stroke={P.rule} strokeWidth="0.9" />
      <g stroke={P.tick} strokeWidth="0.85" fill="none">
        <line x1={w / 2} y1={m} x2={w / 2} y2={m + 5} />
        <line x1={m} y1={h / 2} x2={m + 5} y2={h / 2} />
        <line x1={rx - 5} y1={h / 2} x2={rx} y2={h / 2} />
      </g>
      <g stroke={P.frame} strokeWidth="1.25" fill="none">
        <path d={`M ${m} ${m + leg} L ${m} ${m} L ${m + leg} ${m}`} />
        <path d={`M ${rx - leg} ${m} L ${rx} ${m} L ${rx} ${m + leg}`} />
        <path d={`M ${m} ${ry - leg} L ${m} ${ry} L ${m + leg} ${ry}`} />
        <path d={`M ${rx - leg} ${ry} L ${rx} ${ry} L ${rx} ${ry - leg}`} />
      </g>
    </g>
  )
}

function AsphaltStrip({ x, y, w, h = 12 }: { x: number; y: number; w: number; h?: number }) {
  const cy = y + h / 2
  const offsets = [-h * 0.28, 0, h * 0.28]
  return (
    <g>
      <rect x={x} y={y} width={w} height={h} fill={P.asphalt} stroke="#2E363B" strokeWidth="0.6" />
      <line x1={x + 16} y1={cy} x2={x + w - 16} y2={cy} stroke={P.vellum} strokeWidth="0.9" strokeDasharray="8 6" opacity="0.88" />
      {offsets.map(dy => (
        <React.Fragment key={dy}>
          <line x1={x + 4} y1={cy + dy} x2={x + 10} y2={cy + dy} stroke={P.vellum} strokeWidth="1" />
          <line x1={x + w - 10} y1={cy + dy} x2={x + w - 4} y2={cy + dy} stroke={P.vellum} strokeWidth="1" />
        </React.Fragment>
      ))}
    </g>
  )
}

function CalloutBadge({ x, y, n, accent = false }: { x: number; y: number; n: number; accent?: boolean }) {
  return (
    <g>
      <rect x={x - 10} y={y - 10} width="20" height="20" fill={accent ? P.accent : P.ink} />
      <text
        x={x}
        y={y + 4}
        textAnchor="middle"
        fontFamily={FONT_MONO}
        fontSize="10.5"
        fontWeight="700"
        fill={P.vellum}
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
      <PlateFrame w={760} h={400} />

      {/* Outer workspace shell */}
      <rect x="20" y="20" width="720" height="360" fill={P.vellum} stroke={P.frame} strokeWidth="1.2" />

      {/* 1: Top bar */}
      <rect x="20" y="20" width="720" height="42" fill={P.datum} stroke={P.rule} strokeWidth="0.9" />
      <text x="64" y="45" fontFamily={FONT_SANS} fontSize="11.5" fontWeight="700" fill={P.ink}>
        Role: Combined
      </text>
      <rect x="172" y="30" width="124" height="22" fill={P.vellum} stroke={P.rule} />
      <text x="234" y="45" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="600" fill={P.ink}>
        Field  Radar  Wx
      </text>
      <rect x="308" y="30" width="144" height="22" fill={P.vellum} stroke={P.rule} />
      <text x="380" y="45" textAnchor="middle" fontFamily={FONT_MONO} fontSize="10" fill={P.ink2}>
        26R 26L 260/11 KT
      </text>
      <text x="548" y="45" textAnchor="end" fontFamily={FONT_MONO} fontSize="10.5" fontWeight="700" fill={P.ink}>
        06:00Z
      </text>
      <rect x="560" y="30" width="88" height="22" fill={P.vellum} stroke={P.rule} />
      <text x="604" y="45" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="600" fill={P.ink}>
        Play / Pause
      </text>
      <rect x="656" y="30" width="72" height="22" fill={P.vellum} stroke={P.rule} />
      <text x="692" y="45" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="600" fill={P.ink}>
        1×  Menu
      </text>

      {/* Left icon rail */}
      <rect x="20" y="62" width="30" height="318" fill={P.datum} stroke={P.rule} strokeWidth="0.9" />
      {[76, 102, 128, 322, 348].map(y => (
        <rect key={y} x="26" y={y} width="18" height="18" fill={P.vellum} stroke={P.rule} />
      ))}

      {/* 2: Queue & panels */}
      <rect x="50" y="62" width="152" height="180" fill={P.vellum} stroke={P.rule} strokeWidth="0.9" />
      <rect x="50" y="62" width="152" height="26" fill={P.datum} />
      <line x1="50" y1="88" x2="202" y2="88" stroke={P.rule} />
      <text x="60" y="79" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill={P.ink}>
        Queue &amp; panels
      </text>
      <text x="192" y="79" textAnchor="end" fontFamily={FONT_SANS} fontSize="9.5" fill={P.ink2}>
        + Add
      </text>
      <rect x="60" y="98" width="132" height="34" fill={P.bg} stroke={P.rule} />
      <text x="68" y="113" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill={P.ink}>
        #1 NLD2906
      </text>
      <rect x="152" y="103" width="32" height="14" fill={P.ink} />
      <text x="168" y="113" textAnchor="middle" fontFamily={FONT_MONO} fontSize="8.5" fontWeight="700" fill={P.vellum}>
        CLR
      </text>
      <text x="68" y="125" fontFamily={FONT_MONO} fontSize="9" fill={P.ink2}>
        RWY 26R (8.1 NM)
      </text>
      <rect x="60" y="140" width="132" height="34" fill={P.accentWash} stroke={P.accent} strokeWidth="0.8" />
      <text x="68" y="155" fontFamily={FONT_MONO} fontSize="9.5" fontWeight="700" fill={P.ink}>
        #2 CLV228
      </text>
      <rect x="148" y="145" width="36" height="14" fill={P.accent} />
      <text x="166" y="155" textAnchor="middle" fontFamily={FONT_MONO} fontSize="8.5" fontWeight="700" fill={P.vellum}>
        HOLD
      </text>
      <text x="68" y="167" fontFamily={FONT_MONO} fontSize="9" fill={P.ink2}>
        RWY 26R (12.2 NM)
      </text>

      {/* 3: Radar */}
      <rect x="50" y="242" width="152" height="138" fill={P.asphalt} stroke={P.rule} strokeWidth="0.9" />
      <rect x="50" y="242" width="152" height="24" fill={P.datum} />
      <line x1="50" y1="266" x2="202" y2="266" stroke={P.rule} />
      <text x="60" y="258" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill={P.ink}>
        Radar (15 NM)
      </text>
      <circle cx="126" cy="316" r="40" fill="none" stroke="#3A444A" strokeWidth="0.9" />
      <circle cx="126" cy="316" r="22" fill="none" stroke="#3A444A" strokeWidth="0.8" strokeDasharray="3 3" />
      <rect x="116" y="313" width="20" height="2" fill={P.rule} />
      <rect x="116" y="318" width="20" height="2" fill={P.rule} />
      <polyline points="160,300 146,310 135,314" fill="none" stroke={P.vellum} strokeWidth="1.5" />
      <circle cx="160" cy="300" r="3" fill={P.vellum} />
      <circle cx="99" cy="329" r="3" fill={P.accent} />
      <rect x="50" y="360" width="152" height="20" fill={P.datum} />
      <text x="60" y="374" fontFamily={FONT_SANS} fontSize="9" fill={P.ink2}>
        Arrival  Departure  Path
      </text>

      {/* 4: Field */}
      <rect x="202" y="62" width="376" height="180" fill="#DDE2D8" stroke={P.rule} strokeWidth="0.9" />
      <rect x="278" y="116" width="224" height="72" fill={P.datum} stroke={P.rule} strokeWidth="0.9" />
      <rect x="308" y="124" width="14" height="56" fill={P.vellum} stroke={P.ink3} strokeWidth="0.8" />
      <rect x="383" y="124" width="14" height="56" fill={P.vellum} stroke={P.ink3} strokeWidth="0.8" />
      <rect x="458" y="124" width="14" height="56" fill={P.vellum} stroke={P.ink3} strokeWidth="0.8" />
      <AsphaltStrip x={238} y={90} w={304} h={12} />
      <text x="242" y="85" fontFamily={FONT_MONO} fontSize="9" fontWeight="700" fill={P.ink}>08L</text>
      <text x="538" y="85" textAnchor="end" fontFamily={FONT_MONO} fontSize="9" fontWeight="700" fill={P.ink}>26R</text>
      <AsphaltStrip x={238} y={202} w={304} h={12} />
      <text x="242" y="226" fontFamily={FONT_MONO} fontSize="9" fontWeight="700" fill={P.ink}>08R</text>
      <text x="538" y="226" textAnchor="end" fontFamily={FONT_MONO} fontSize="9" fontWeight="700" fill={P.ink}>26L</text>
      <line x1="278" y1="109" x2="502" y2="109" stroke={P.ink3} strokeWidth="1" strokeDasharray="3 2" />
      <line x1="278" y1="195" x2="502" y2="195" stroke={P.ink3} strokeWidth="1" strokeDasharray="3 2" />
      <rect x="220" y="143" width="44" height="18" fill={P.ink} />
      <text x="242" y="155" textAnchor="middle" fontFamily={FONT_MONO} fontSize="8.8" fontWeight="700" fill={P.vellum}>HLI00</text>
      <rect x="524" y="216" width="44" height="18" fill={P.vellum} stroke={P.rule} />
      <text x="546" y="229" textAnchor="middle" fontFamily={FONT_MONO} fontSize="10.5" fontWeight="700" fill={P.ink}>−  +</text>

      {/* 5: Bottom dock */}
      <rect x="202" y="242" width="376" height="138" fill={P.vellum} stroke={P.rule} strokeWidth="0.9" />
      <rect x="202" y="242" width="376" height="24" fill={P.datum} />
      <line x1="202" y1="266" x2="578" y2="266" stroke={P.rule} />
      <rect x="210" y="245" width="88" height="18" fill={P.vellum} stroke={P.rule} />
      <text x="254" y="258" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="700" fill={P.ink}>
        Flight control
      </text>
      <text x="330" y="258" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="500" fill={P.ink2}>
        Timetable
      </text>
      <text x="392" y="258" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="500" fill={P.ink2}>
        Radio
      </text>
      <text x="216" y="288" fontFamily={FONT_MONO} fontSize="11" fontWeight="700" fill={P.ink}>
        NLD2906  AV20/M
      </text>
      <text x="216" y="304" fontFamily={FONT_SANS} fontSize="10" fill={P.ink2}>
        Stand A04, 8.1 NM to 26R
      </text>
      <rect x="216" y="318" width="104" height="26" fill={P.ink} />
      <text x="268" y="335" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="700" fill={P.vellum}>
        Clear to land [C]
      </text>
      <rect x="328" y="318" width="90" height="26" fill={P.accentWash} stroke={P.accent} />
      <text x="373" y="335" textAnchor="middle" fontFamily={FONT_SANS} fontSize="10" fontWeight="700" fill={P.accent}>
        Go around [G]
      </text>
      <rect x="432" y="280" width="132" height="64" fill={P.bg} stroke={P.rule} />
      <text x="442" y="299" fontFamily={FONT_MONO} fontSize="9.6" fill={P.ink}>ALT  2,400 ft</text>
      <text x="442" y="317" fontFamily={FONT_MONO} fontSize="9.6" fill={P.ink}>SPD  170 kt</text>
      <text x="442" y="335" fontFamily={FONT_MONO} fontSize="9.6" fill={P.ink}>HDG  260°</text>
      <text x="216" y="366" fontFamily={FONT_SANS} fontSize="9.4" fill={P.ink2}>
        Tabs switch cleanly between Flight control, Timetable, and Radio.
      </text>

      {/* 6: Strips */}
      <rect x="578" y="62" width="162" height="318" fill={P.vellum} stroke={P.rule} strokeWidth="0.9" />
      <rect x="578" y="62" width="162" height="26" fill={P.datum} />
      <line x1="578" y1="88" x2="740" y2="88" stroke={P.rule} />
      <text x="588" y="79" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill={P.ink}>Strips</text>
      <text x="730" y="79" textAnchor="end" fontFamily={FONT_SANS} fontSize="9.4" fill={P.ink2}>Needs action</text>
      <rect x="588" y="98" width="142" height="44" fill={P.accentWash} stroke={P.accent} />
      <text x="596" y="116" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill={P.ink}>NLD2906  RWY 26R</text>
      <text x="596" y="131" fontFamily={FONT_SANS} fontSize="9.5" fill={P.accent}>Approach 8.1 NM</text>
      <rect x="588" y="150" width="142" height="44" fill={P.datum} stroke={P.rule} />
      <text x="596" y="168" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill={P.ink}>ALB412  A08</text>
      <text x="596" y="183" fontFamily={FONT_SANS} fontSize="9.5" fill={P.ink2}>Ready for pushback</text>
      <rect x="588" y="202" width="142" height="44" fill={P.bg} stroke={P.rule} />
      <text x="596" y="220" fontFamily={FONT_MONO} fontSize="10" fontWeight="700" fill={P.ink}>RHD88  26L</text>
      <text x="596" y="235" fontFamily={FONT_SANS} fontSize="9.5" fill={P.ink2}>Hold short 26L</text>

      {/* Shared height datum line */}
      <line x1="50" y1="242" x2="578" y2="242" stroke={P.accent} strokeWidth="1.2" strokeDasharray="4 3" />

      <CalloutBadge x={35} y={41} n={1} />
      <CalloutBadge x={126} y={196} n={2} />
      <CalloutBadge x={126} y={290} n={3} />
      <CalloutBadge x={390} y={152} n={4} accent />
      <CalloutBadge x={556} y={254} n={5} />
      <CalloutBadge x={659} y={280} n={6} />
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
      <PlateFrame w={760} h={258} />

      <line x1="68" y1="62" x2="728" y2="62" stroke={P.ruleSoft} strokeDasharray="3 3" />
      <line x1="68" y1="126" x2="728" y2="126" stroke={P.ruleSoft} strokeDasharray="3 3" />
      <line x1="68" y1="186" x2="728" y2="186" stroke={P.frame} strokeWidth="1.2" />
      <AsphaltStrip x={410} y={180} w={156} h={12} />

      <text x="60" y="66" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.5" fill={P.ink3}>3-4k ft</text>
      <text x="60" y="130" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.5" fill={P.ink3}>1,000 ft</text>
      <text x="60" y="190" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.5" fill={P.ink2}>0 ft</text>

      <polyline points="92,62 218,88 334,126 428,180" fill="none" stroke={P.ink} strokeWidth="2.2" strokeLinejoin="round" />
      <line x1="428" y1="180" x2="692" y2="180" stroke={P.ink} strokeWidth="2.2" />

      <path d="M 334 126 Q 430 56 592 48" fill="none" stroke={P.accent} strokeWidth="1.7" strokeDasharray="5 3.5" />
      <polygon points="598,48 588,43 588,53" fill={P.accent} />
      <text x="606" y="47" fontFamily={FONT_SANS} fontSize="10.5" fontWeight="700" fill={P.accent}>Go around [G]</text>
      <text x="606" y="60" fontFamily={FONT_SANS} fontSize="9.2" fill={P.ink2}>Climbs out &amp; rejoins approach</text>

      {[
        { x: 92, y: 62, c: P.ink, label: '15 NM', sub: 'Assign RWY', dy: -22 },
        { x: 218, y: 88, c: P.ink, label: 'Approach', sub: 'ALT, SPD, M / D', dy: -24 },
        { x: 334, y: 126, c: P.accent, label: 'Final', sub: 'Clear to land [C]', dy: 25 },
        { x: 428, y: 180, c: P.ink, label: 'Touchdown', sub: 'Flare & rollout', dy: 24 },
        { x: 538, y: 180, c: P.accent, label: 'Vacate', sub: 'Past hold-short', dy: 24 },
        { x: 636, y: 180, c: P.ink, label: 'Taxi [T]', sub: 'To stand', dy: 24 },
      ].map(pt => (
        <g key={pt.label}>
          <circle cx={pt.x} cy={pt.y} r="4.6" fill={pt.c === P.accent ? P.accent : P.vellum} stroke={pt.c} strokeWidth="2" />
          <text x={pt.x} y={pt.y + pt.dy} textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.2" fontWeight="700" fill={P.ink}>
            {pt.label}
          </text>
          <text x={pt.x} y={pt.y + pt.dy + 12} textAnchor="middle" fontFamily={FONT_SANS} fontSize="9" fill={P.ink2}>
            {pt.sub}
          </text>
        </g>
      ))}

      <rect x="682" y="150" width="54" height="30" fill={P.datum} stroke={P.frame} strokeWidth="0.9" />
      <text x="709" y="164" textAnchor="middle" fontFamily={FONT_SANS} fontSize="9.5" fontWeight="700" fill={P.ink}>Stand</text>
      <text x="709" y="175" textAnchor="middle" fontFamily={FONT_SANS} fontSize="8.2" fill={P.ink2}>Auto turn</text>

      <rect x="8" y="218" width="744" height="32" fill={P.datum} />
      <line x1="8" y1="218" x2="752" y2="218" stroke={P.rule} strokeWidth="0.9" />
      <line x1="24" y1="234" x2="44" y2="234" stroke={P.ink} strokeWidth="2" />
      <text x="50" y="237.5" fontFamily={FONT_SANS} fontSize="9.2" fill={P.ink2}>Approach / rollout path</text>
      <line x1="184" y1="234" x2="204" y2="234" stroke={P.accent} strokeWidth="1.7" strokeDasharray="5 3" />
      <text x="210" y="237.5" fontFamily={FONT_SANS} fontSize="9.2" fill={P.ink2}>Go-around escape</text>
      <text x="736" y="237.5" textAnchor="end" fontFamily={FONT_SANS} fontSize="9.2" fill={P.ink3}>
        Helicopters skip jet queue and fly to HLI00–HLI05
      </text>
    </svg>
  )
}

export function DepartureFlowDiagram() {
  const nodes = [
    { x: 64, label: 'Stand', sub: 'Turn complete', badge: 'P', acc: false },
    { x: 168, label: 'Pushback', sub: 'Tug clears', badge: 'T', acc: false },
    { x: 274, label: 'Taxi out', sub: 'Follow route', badge: '', acc: false },
    { x: 380, label: 'Cross RWY', sub: 'Verify clear', badge: 'X', acc: false },
    { x: 488, label: 'Line up', sub: 'Stage on center', badge: 'L', acc: true },
    { x: 594, label: 'Takeoff', sub: 'Check WAKE', badge: 'K', acc: true },
    { x: 698, label: 'Handoff', sub: 'Above 1,000 ft', badge: 'H', acc: false },
  ]
  return (
    <svg
      viewBox="0 0 760 226"
      role="img"
      aria-label="Departure flow diagram from stand pushback through taxi, runway crossing, line up, takeoff, abort branch, and handoff"
      className="htp-svg"
    >
      <title>Departure clearance flow from stand to radar handoff</title>
      <PlateFrame w={760} h={226} />

      <AsphaltStrip x={470} y={102} w={152} h={12} />
      <line x1="64" y1="100" x2="470" y2="100" stroke={P.ink} strokeWidth="2.1" />
      <line x1="470" y1="100" x2="594" y2="100" stroke={P.accent} strokeWidth="2.3" />
      <line x1="594" y1="100" x2="698" y2="48" stroke={P.ink} strokeWidth="2.2" />
      <polygon points="705,44 693,45 698,54" fill={P.ink} />

      <path d="M 588 114 Q 588 158 524 158" fill="none" stroke={P.accent} strokeWidth="1.7" strokeDasharray="5 3.5" />
      <polygon points="518,158 528,153 528,163" fill={P.accent} />
      <text x="512" y="156" textAnchor="end" fontFamily={FONT_SANS} fontSize="10" fontWeight="700" fill={P.accent}>Abort takeoff [A]</text>
      <text x="512" y="168" textAnchor="end" fontFamily={FONT_SANS} fontSize="8.8" fill={P.ink2}>If conflict develops before rotation</text>

      {nodes.map((n, i) => {
        const y = i === nodes.length - 1 ? 48 : 100
        const labelY = i === nodes.length - 1 ? 76 : 134
        return (
          <g key={n.label}>
            {n.badge && (
              <g>
                <rect x={n.x - 12} y={y - 34} width="24" height="18" fill={P.datum} stroke={P.frame} strokeWidth="0.9" />
                <text x={n.x} y={y - 21} textAnchor="middle" fontFamily={FONT_MONO} fontSize="10.2" fontWeight="700" fill={P.ink}>
                  {n.badge}
                </text>
              </g>
            )}
            <circle cx={n.x} cy={y} r="4.8" fill={n.acc ? P.accent : P.vellum} stroke={n.acc ? P.accent : P.ink} strokeWidth="2" />
            <text x={n.x} y={labelY} textAnchor="middle" fontFamily={FONT_SANS} fontSize="10.2" fontWeight="700" fill={n.acc ? P.accent : P.ink}>
              {n.label}
            </text>
            <text x={n.x} y={labelY + 12} textAnchor="middle" fontFamily={FONT_SANS} fontSize="8.8" fill={P.ink2}>
              {n.sub}
            </text>
          </g>
        )
      })}

      <rect x="8" y="186" width="744" height="32" fill={P.datum} />
      <line x1="8" y1="186" x2="752" y2="186" stroke={P.rule} strokeWidth="0.9" />
      <text x="24" y="205.5" fontFamily={FONT_SANS} fontSize="9.2" fill={P.ink2}>
        Press I (Immediate) when available to line up and roll without pausing.
      </text>
      <text x="736" y="205.5" textAnchor="end" fontFamily={FONT_SANS} fontSize="9.2" fill={P.ink3}>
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
      aria-label="Comparison of ADLER parallel runway directions in westerly wind (26R and 26L) versus easterly wind (08L and 08R)"
      className="htp-svg"
    >
      <title>ADLER runway direction flips into the wind</title>
      <PlateFrame w={760} h={198} />
      <line x1="380" y1="18" x2="380" y2="180" stroke={P.rule} strokeWidth="1" />

      {/* Left: Westerly 260° */}
      <text x="28" y="38" fontFamily={FONT_SANS} fontSize="11.5" fontWeight="700" fill={P.ink}>Westerly wind (260°)</text>
      <text x="356" y="38" textAnchor="end" fontFamily={FONT_MONO} fontSize="10.2" fontWeight="700" fill={P.accent}>Use 26R / 26L</text>
      <line x1="60" y1="56" x2="112" y2="56" stroke={P.ink2} strokeWidth="1.8" />
      <polygon points="118,56 108,51 108,61" fill={P.ink2} />
      <text x="126" y="60" fontFamily={FONT_SANS} fontSize="9.4" fill={P.ink2}>Wind blows east</text>

      <AsphaltStrip x={60} y={84} w={260} h={14} />
      <text x="64" y="79" fontFamily={FONT_MONO} fontSize="9.4" fill={P.ink3}>08L</text>
      <text x="316" y="79" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.4" fontWeight="700" fill={P.accent}>26R active</text>
      <line x1="340" y1="91" x2="294" y2="91" stroke={P.accent} strokeWidth="2.2" />
      <polygon points="286,91 296,86 296,96" fill={P.accent} />

      <rect x="116" y="106" width="148" height="26" fill={P.datum} stroke={P.rule} />
      <text x="190" y="123" textAnchor="middle" fontFamily={FONT_SANS} fontSize="9.4" fill={P.ink2}>Piers A, B, C</text>
      <rect x="60" y="110" width="46" height="18" fill={P.ink} />
      <text x="83" y="122" textAnchor="middle" fontFamily={FONT_MONO} fontSize="8.8" fontWeight="700" fill={P.vellum}>HLI00</text>

      <AsphaltStrip x={60} y={140} w={260} h={14} />
      <text x="64" y="168" fontFamily={FONT_MONO} fontSize="9.4" fill={P.ink3}>08R</text>
      <text x="316" y="168" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.4" fontWeight="700" fill={P.accent}>26L active</text>
      <line x1="340" y1="147" x2="294" y2="147" stroke={P.accent} strokeWidth="2.2" />
      <polygon points="286,147 296,142 296,152" fill={P.accent} />
      <text x="28" y="182" fontFamily={FONT_SANS} fontSize="9" fill={P.ink3}>Traffic takes off and lands heading west into wind.</text>

      {/* Right: Easterly 080° */}
      <text x="404" y="38" fontFamily={FONT_SANS} fontSize="11.5" fontWeight="700" fill={P.ink}>Easterly wind (080°)</text>
      <text x="732" y="38" textAnchor="end" fontFamily={FONT_MONO} fontSize="10.2" fontWeight="700" fill={P.accent}>Use 08L / 08R</text>
      <line x1="498" y1="56" x2="446" y2="56" stroke={P.ink2} strokeWidth="1.8" />
      <polygon points="440,56 450,51 450,61" fill={P.ink2} />
      <text x="506" y="60" fontFamily={FONT_SANS} fontSize="9.4" fill={P.ink2}>Wind blows west</text>

      <AsphaltStrip x={440} y={84} w={260} h={14} />
      <text x="444" y="79" fontFamily={FONT_MONO} fontSize="9.4" fontWeight="700" fill={P.accent}>08L active</text>
      <text x="696" y="79" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.4" fill={P.ink3}>26R</text>
      <line x1="420" y1="91" x2="466" y2="91" stroke={P.accent} strokeWidth="2.2" />
      <polygon points="474,91 464,86 464,96" fill={P.accent} />

      <rect x="496" y="106" width="148" height="26" fill={P.datum} stroke={P.rule} />
      <text x="570" y="123" textAnchor="middle" fontFamily={FONT_SANS} fontSize="9.4" fill={P.ink2}>Piers A, B, C</text>
      <rect x="440" y="110" width="46" height="18" fill={P.ink} />
      <text x="463" y="122" textAnchor="middle" fontFamily={FONT_MONO} fontSize="8.8" fontWeight="700" fill={P.vellum}>HLI00</text>

      <AsphaltStrip x={440} y={140} w={260} h={14} />
      <text x="444" y="168" fontFamily={FONT_MONO} fontSize="9.4" fontWeight="700" fill={P.accent}>08R active</text>
      <text x="696" y="168" textAnchor="end" fontFamily={FONT_MONO} fontSize="9.4" fill={P.ink3}>26L</text>
      <line x1="420" y1="147" x2="466" y2="147" stroke={P.accent} strokeWidth="2.2" />
      <polygon points="474,147 464,142 464,152" fill={P.accent} />
      <text x="404" y="182" fontFamily={FONT_SANS} fontSize="9" fill={P.ink3}>Runway direction flips together when wind shifts.</text>
    </svg>
  )
}
