import type { ReactNode } from "react";

/* Tiny live previews: CSS and SVG only, so they show (still) without JS. */

export function SkyPreview() {
  const stars = [
    [30, 40, 3],
    [80, 22, 2],
    [130, 60, 4],
    [190, 30, 2.5],
    [240, 70, 3.5],
    [60, 95, 2],
    [160, 105, 3],
    [215, 120, 2],
    [110, 130, 2.5],
    [270, 30, 2],
  ];
  const links = [
    [0, 2],
    [2, 4],
    [2, 6],
    [6, 8],
    [4, 7],
    [1, 3],
  ];
  const tints = ["var(--star-1)", "var(--star-2)", "var(--star-5)", "var(--star-3)"];
  return (
    <svg viewBox="0 0 300 150" className="h-full w-full">
      {links.map(([a, b], index) => (
        <line
          key={index}
          x1={stars[a][0]}
          y1={stars[a][1]}
          x2={stars[b][0]}
          y2={stars[b][1]}
          stroke="var(--star-2)"
          strokeOpacity="0.35"
          strokeWidth="1"
          className="dash-flow"
          strokeDasharray="4 4"
        />
      ))}
      {stars.map(([x, y, r], index) => (
        <g key={index}>
          <circle cx={x} cy={y} r={r * 3} fill={tints[index % 4]} opacity="0.12" />
          <circle cx={x} cy={y} r={r} fill={tints[index % 4]} className="twinkle-soft" style={{ animationDelay: `${index * 320}ms` }} />
        </g>
      ))}
    </svg>
  );
}

export function CodePreview() {
  const lines = ['"dependencies": {', '  "next": "15.5.0",', '  "react": "19.0.0",', '  "vitest": "3.2.0",', "},", '"scripts": { "test": "vitest run" }'];
  return (
    <pre className="relative h-full overflow-hidden rounded-lg border border-[var(--night-border)] bg-[var(--night)] p-3 font-mono text-[11px] leading-5 text-[var(--night-muted)]">
      <span aria-hidden="true" className="scan-line absolute inset-x-0 h-5 bg-[color-mix(in_oklab,var(--star-1)_14%,transparent)] shadow-[inset_2px_0_0_var(--star-1)]" />
      {lines.map((line, index) => (
        <span key={index} className="relative block">
          <span className="mr-3 select-none text-[var(--night-border)]">{index + 12}</span>
          <span className={index === 2 ? "text-[var(--star-1)]" : undefined}>{line}</span>
        </span>
      ))}
    </pre>
  );
}

export function VivaPreview() {
  const lines = ["async function consume(key) {", "  const row = await db.$transaction(", "    (tx) => bump(tx, key),", "  );", "  return row.count <= LIMIT;", "}"];
  return (
    <div className="flex h-full flex-col gap-2">
      <pre className="overflow-hidden rounded-lg border border-[var(--night-border)] bg-[var(--night)] p-2.5 font-mono text-[10.5px] leading-[1.15rem] text-[var(--night-muted)]">
        {lines.map((line, index) => (
          <span key={index} className={index === 1 ? "block bg-[color-mix(in_oklab,var(--star-1)_16%,transparent)] text-[var(--star-1)]" : "block"}>
            {line}
          </span>
        ))}
      </pre>
      <p className="self-start rounded-lg rounded-tl-none border border-[var(--night-border)] bg-[var(--night)] px-2.5 py-1.5 text-[11px] text-[var(--night-muted)]">Why a transaction here, and not in memory?</p>
    </div>
  );
}

export function VennPreview() {
  return (
    <svg viewBox="0 0 160 120" className="h-full w-full">
      <g className="spin-slow" style={{ transformOrigin: "80px 64px" }}>
        <circle cx="80" cy="46" r="34" fill="var(--star-3)" fillOpacity="0.1" stroke="var(--star-3)" strokeOpacity="0.7" />
        <circle cx="62" cy="76" r="34" fill="var(--star-5)" fillOpacity="0.1" stroke="var(--star-5)" strokeOpacity="0.7" />
        <circle cx="98" cy="76" r="34" fill="var(--star-2)" fillOpacity="0.1" stroke="var(--star-2)" strokeOpacity="0.7" />
      </g>
      <circle cx="80" cy="66" r="4" fill="var(--star-1)" className="twinkle-soft" />
    </svg>
  );
}

export function OrbPreview() {
  return (
    <div className="relative grid h-full place-items-center">
      {[0, 1, 2].map((ring) => (
        <span key={ring} className="ring-pulse absolute size-16 rounded-full border border-[var(--star-4)]" style={{ animationDelay: `${ring * 700}ms` }} />
      ))}
      <span className="size-12 rounded-full bg-[radial-gradient(circle_at_35%_30%,var(--star-3),var(--star-4)_55%,var(--star-5))] shadow-[0_0_30px_var(--star-4)]" />
    </div>
  );
}

export function XrayPreview() {
  const boxes = [
    { x: 10, y: 10, label: "client" },
    { x: 110, y: 10, label: "server" },
    { x: 10, y: 70, label: "ai" },
    { x: 110, y: 70, label: "data" },
  ];
  return (
    <svg viewBox="0 0 200 110" className="h-full w-full font-mono">
      {[
        [0, 1],
        [1, 3],
        [1, 2],
      ].map(([a, b], index) => (
        <line
          key={index}
          x1={boxes[a].x + 40}
          y1={boxes[a].y + 15}
          x2={boxes[b].x + 40}
          y2={boxes[b].y + 15}
          stroke="var(--star-5)"
          strokeOpacity="0.6"
          strokeDasharray="3 3"
          className="dash-flow"
        />
      ))}
      {boxes.map((box) => (
        <g key={box.label}>
          <rect x={box.x} y={box.y} width="80" height="30" rx="6" fill="var(--night)" stroke="var(--night-border)" />
          <text x={box.x + 40} y={box.y + 19} textAnchor="middle" fontSize="10" fill="var(--night-foreground)">
            {box.label}/
          </text>
        </g>
      ))}
    </svg>
  );
}

/* Schematic previews for the remaining tools: drawn from tokens, no real data, no hooks. */

const NIGHT = { fill: "var(--night)", stroke: "var(--night-border)" } as const;

function Svg({ viewBox, children }: { viewBox: string; children: ReactNode }) {
  return (
    <svg viewBox={viewBox} className="h-full w-full font-mono" role="presentation">
      {children}
    </svg>
  );
}

function Bars({ x, values, tint }: { x: number; values: number[]; tint: string }) {
  return (
    <>
      {values.map((value, index) => (
        <rect key={index} x={x} y={20 + index * 22} width={value} height="9" rx="4.5" fill={tint} fillOpacity={0.85 - index * 0.12} />
      ))}
    </>
  );
}

function DashboardPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <rect x="10" y="10" width="200" height="22" rx="6" {...NIGHT} />
      <text x="22" y="25" fontSize="10" fill="var(--night-muted)">
        github.com/
      </text>
      <rect x="150" y="14" width="54" height="14" rx="5" fill="var(--primary)" />
      <circle cx="50" cy="76" r="24" fill="none" stroke="var(--night-border)" strokeWidth="7" />
      <circle cx="50" cy="76" r="24" fill="none" stroke="var(--primary)" strokeWidth="7" strokeDasharray="110 151" strokeLinecap="round" transform="rotate(-90 50 76)" />
      <text x="50" y="80" textAnchor="middle" fontSize="12" fill="var(--night-foreground)">
        74
      </text>
      {[0, 1, 2, 3].map((row) => (
        <g key={row}>
          <rect x="95" y={52 + row * 16} width="110" height="6" rx="3" fill="var(--night-border)" />
          <rect x="95" y={52 + row * 16} width={90 - row * 18} height="6" rx="3" fill={`var(--star-${row + 1})`} />
        </g>
      ))}
    </Svg>
  );
}

function ComparePreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <Bars x={12} values={[80, 56, 70, 40]} tint="var(--star-1)" />
      <Bars x={122} values={[60, 76, 48, 66]} tint="var(--star-5)" />
      <rect x="90" y="4" width="40" height="14" rx="7" {...NIGHT} />
      <text x="110" y="14" textAnchor="middle" fontSize="8" fill="var(--night-foreground)">
        VS
      </text>
    </Svg>
  );
}

function ShortlistPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      {[88, 74, 61, 45].map((score, index) => (
        <g key={index}>
          <rect x="12" y={10 + index * 26} width="196" height="20" rx="6" {...NIGHT} />
          <text x="24" y={24 + index * 26} fontSize="10" fill="var(--night-muted)">
            {index + 1}
          </text>
          <circle cx="46" cy={20 + index * 26} r="6" fill={`var(--star-${index + 1})`} />
          <rect x="60" y={17 + index * 26} width={70 - index * 8} height="6" rx="3" fill="var(--night-border)" />
          <text x="196" y={24 + index * 26} textAnchor="end" fontSize="10" fill="var(--night-foreground)">
            {score}
          </text>
        </g>
      ))}
    </Svg>
  );
}

function ResumePreview() {
  const rows = [true, true, false, true, false];
  return (
    <Svg viewBox="0 0 220 120">
      {rows.map((ok, index) => (
        <g key={index}>
          <rect x="14" y={12 + index * 21} width={150 - (index % 3) * 22} height="7" rx="3.5" fill="var(--night-border)" />
          <circle cx="190" cy={15.5 + index * 21} r="8" fill={ok ? "var(--primary)" : "var(--danger)"} fillOpacity="0.2" stroke={ok ? "var(--primary)" : "var(--danger)"} />
          <path d={ok ? `M186 ${15.5 + index * 21} l3 3 l5 -6` : `M187 ${12.5 + index * 21} l6 6 M193 ${12.5 + index * 21} l-6 6`} stroke={ok ? "var(--primary)" : "var(--danger)"} strokeWidth="1.6" fill="none" strokeLinecap="round" />
        </g>
      ))}
    </Svg>
  );
}

function RoadmapPreview() {
  const dots = [
    [20, 90],
    [70, 60],
    [125, 70],
    [170, 34],
    [204, 22],
  ];
  return (
    <Svg viewBox="0 0 220 120">
      <polyline points={dots.map((dot) => dot.join(",")).join(" ")} fill="none" stroke="var(--night-border)" strokeWidth="3" strokeLinejoin="round" />
      <polyline points={dots.slice(0, 3).map((dot) => dot.join(",")).join(" ")} fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinejoin="round" />
      {dots.map(([x, y], index) => (
        <circle key={index} cx={x} cy={y} r={index === 3 ? 7 : 5} fill={index < 3 ? "var(--primary)" : "var(--night)"} stroke={index < 3 ? "var(--primary)" : "var(--star-3)"} strokeWidth="2" />
      ))}
    </Svg>
  );
}

function JobFitPreview() {
  const rows: Array<[string, string, string]> = [
    ["TypeScript", "proven", "var(--primary)"],
    ["Docker", "mentioned", "var(--star-3)"],
    ["Kubernetes", "no evidence", "var(--danger)"],
    ["Testing", "proven", "var(--primary)"],
  ];
  return (
    <Svg viewBox="0 0 220 120">
      {rows.map(([name, status, tint], index) => (
        <g key={name}>
          <rect x="12" y={10 + index * 26} width="196" height="20" rx="6" {...NIGHT} />
          <text x="24" y={24 + index * 26} fontSize="10" fill="var(--night-foreground)">
            {name}
          </text>
          <rect x="130" y={14 + index * 26} width="68" height="12" rx="6" fill={tint} fillOpacity="0.2" stroke={tint} />
          <text x="164" y={23 + index * 26} textAnchor="middle" fontSize="7.5" fill={tint}>
            {status}
          </text>
        </g>
      ))}
    </Svg>
  );
}

function ChatPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <rect x="60" y="8" width="148" height="28" rx="10" fill="var(--primary)" fillOpacity="0.25" stroke="var(--primary)" />
      <rect x="72" y="18" width="100" height="6" rx="3" fill="var(--night-foreground)" fillOpacity="0.7" />
      <rect x="12" y="46" width="180" height="62" rx="10" {...NIGHT} />
      {[0, 1, 2].map((line) => (
        <rect key={line} x="24" y={58 + line * 12} width={150 - line * 30} height="6" rx="3" fill="var(--night-border)" />
      ))}
      {["S1", "S2"].map((chip, index) => (
        <g key={chip}>
          <rect x={24 + index * 34} y="92" width="28" height="12" rx="6" fill="var(--star-5)" fillOpacity="0.2" stroke="var(--star-5)" />
          <text x={38 + index * 34} y="101" textAnchor="middle" fontSize="7.5" fill="var(--star-5)">
            [{chip}]
          </text>
        </g>
      ))}
    </Svg>
  );
}

function SymphonyPreview() {
  const notes = [
    [10, 80, 30],
    [44, 60, 22],
    [70, 40, 36],
    [112, 70, 20],
    [138, 30, 28],
    [170, 52, 34],
    [24, 100, 60],
    [100, 100, 80],
  ];
  return (
    <Svg viewBox="0 0 220 120">
      {[20, 40, 60, 80, 100].map((y) => (
        <line key={y} x1="6" x2="214" y1={y} y2={y} stroke="var(--night-border)" />
      ))}
      {notes.map(([x, y, w], index) => (
        <rect key={index} x={x} y={y - 6} width={w} height="10" rx="3" fill={`var(--star-${(index % 5) + 1})`} fillOpacity="0.85" />
      ))}
      <line x1="108" x2="108" y1="6" y2="114" stroke="var(--night-foreground)" strokeOpacity="0.6" />
    </Svg>
  );
}

function CardPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <g transform="rotate(-6 110 60)">
        <rect x="68" y="8" width="84" height="104" rx="8" fill="var(--night)" stroke="var(--star-3)" strokeWidth="2" />
        <rect x="76" y="16" width="68" height="44" rx="5" fill="var(--star-5)" fillOpacity="0.18" />
        <path d="M110 24 l8 10 l-8 10 l-8 -10 z" fill="var(--star-3)" />
        <rect x="76" y="68" width="50" height="6" rx="3" fill="var(--night-foreground)" fillOpacity="0.7" />
        {[0, 1, 2].map((row) => (
          <rect key={row} x="76" y={80 + row * 8} width={56 - row * 12} height="4" rx="2" fill="var(--night-border)" />
        ))}
      </g>
    </Svg>
  );
}

function RoastPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <path d="M14 10 h192 a8 8 0 0 1 8 8 v52 a8 8 0 0 1 -8 8 h-150 l-18 16 v-16 h-24 a8 8 0 0 1 -8 -8 v-52 a8 8 0 0 1 8 -8 z" {...NIGHT} />
      <rect x="28" y="26" width="164" height="7" rx="3.5" fill="var(--night-foreground)" fillOpacity="0.8" />
      <rect x="28" y="42" width="120" height="7" rx="3.5" fill="var(--night-foreground)" fillOpacity="0.8" />
      <rect x="86" y="96" width="120" height="14" rx="4" fill="var(--star-3)" fillOpacity="0.15" stroke="var(--star-3)" strokeDasharray="3 3" />
      <text x="146" y="106" textAnchor="middle" fontSize="8" fill="var(--star-3)">
        receipt: 3 repos, 0 tests
      </text>
    </Svg>
  );
}

function Hexagon({ cx, cy, tint }: { cx: number; cy: number; tint: string }) {
  const points = Array.from({ length: 6 }, (_, index) => {
    const angle = (Math.PI / 3) * index - Math.PI / 6;
    return `${(cx + 26 * Math.cos(angle)).toFixed(1)},${(cy + 26 * Math.sin(angle)).toFixed(1)}`;
  }).join(" ");
  return (
    <g>
      <polygon points={points} fill={tint} fillOpacity="0.2" stroke={tint} strokeWidth="2" />
      <circle cx={cx} cy={cy} r="7" fill={tint} />
    </g>
  );
}

function AchievementsPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <Hexagon cx={42} cy={64} tint="var(--star-3)" />
      <Hexagon cx={110} cy={52} tint="var(--star-5)" />
      <Hexagon cx={178} cy={64} tint="var(--star-1)" />
    </Svg>
  );
}

function FixPlanPreview() {
  const steps = [
    { label: "Add CI", gain: "+4", width: 92 },
    { label: "Add a first test", gain: "+3", width: 118 },
    { label: "Add a license", gain: "+1", width: 84 },
  ];
  return (
    <Svg viewBox="0 0 220 120">
      <rect x="6" y="10" width="208" height="100" rx="8" {...NIGHT} />
      {steps.map((step, index) => (
        <g key={step.label}>
          <circle cx="24" cy={34 + index * 28} r="7" fill="none" stroke="var(--night-muted)" />
          <text x="21.5" y={37 + index * 28} fontSize="8" fill="var(--night-muted)">
            {index + 1}
          </text>
          <rect x="40" y={29 + index * 28} width={step.width} height="9" rx="4.5" fill="var(--night-muted)" opacity="0.35" />
          <text x="186" y={37 + index * 28} fontSize="10" fontFamily="monospace" fill="var(--primary)">
            {step.gain}
          </text>
        </g>
      ))}
    </Svg>
  );
}

function TimelinePreview() {
  const scores = [58, 61, 61, 67, 74];
  const x = (index: number) => 24 + index * 43;
  const y = (score: number) => 96 - (score - 50) * 2.4;
  return (
    <Svg viewBox="0 0 220 120">
      <rect x="6" y="10" width="208" height="100" rx="8" {...NIGHT} />
      <polyline points={scores.map((score, index) => `${x(index)},${y(score)}`).join(" ")} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" />
      {scores.map((score, index) => (
        <circle key={index} cx={x(index)} cy={y(score)} r={index === scores.length - 1 ? 4 : 2.5} fill={index === scores.length - 1 ? "var(--primary)" : "var(--night)"} stroke="var(--primary)" />
      ))}
      <text x="128" y="30" fontSize="9" fill="var(--primary)" fontFamily="monospace">
        +7 tests
      </text>
    </Svg>
  );
}

function RecruiterPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <rect x="40" y="8" width="140" height="106" rx="6" {...NIGHT} />
      <circle cx="58" cy="26" r="8" fill="var(--star-1)" />
      <rect x="72" y="20" width="54" height="5" rx="2.5" fill="var(--night-muted)" />
      <rect x="72" y="29" width="34" height="4" rx="2" fill="var(--star-5)" />
      <text x="146" y="32" fontSize="14" fontWeight="600" fill="var(--primary)">
        82
      </text>
      {[0, 1, 2].map((index) => (
        <g key={index}>
          <rect x="52" y={44 + index * 18} width="116" height="13" rx="3" fill="none" stroke="var(--night-muted)" strokeOpacity="0.5" />
          <rect x="58" y={49 + index * 18} width={50 - index * 8} height="3" rx="1.5" fill="var(--night-muted)" />
          <rect x="138" y={48 + index * 18} width="24" height="5" rx="2.5" fill="var(--accent)" />
        </g>
      ))}
      <path d="M188 92 l8 8 l14 -16" fill="none" stroke="var(--primary)" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
    </Svg>
  );
}

function ReadmePreview() {
  return (
    <Svg viewBox="0 0 220 120">
      <rect x="6" y="10" width="208" height="100" rx="8" {...NIGHT} />
      <text x="20" y="30" fontSize="10" fill="var(--star-5)">
        DevPulse stats
      </text>
      {["Score", "Repos", "Streak"].map((label, index) => (
        <g key={label}>
          <text x="20" y={52 + index * 18} fontSize="8" fill="var(--night-muted)">
            {label}
          </text>
          <rect x="70" y={46 + index * 18} width={110 - index * 25} height="7" rx="3.5" fill={`var(--star-${index + 1})`} />
        </g>
      ))}
      <circle cx="190" cy="40" r="12" fill="none" stroke="var(--primary)" strokeWidth="4" />
    </Svg>
  );
}

function YearPreview() {
  return (
    <Svg viewBox="0 0 220 120">
      {Array.from({ length: 7 * 20 }, (_, index) => {
        const level = (index * 7919) % 11 < 4 ? 0 : ((index * 31) % 4) + 1;
        return <rect key={index} x={8 + Math.floor(index / 7) * 10} y={8 + (index % 7) * 8} width="8" height="6" rx="1.5" fill={`var(--contrib-${level})`} />;
      })}
      <line x1="14" x2="206" y1="94" y2="94" stroke="var(--night-border)" />
      {[14, 58, 104, 150, 206].map((x, index) => (
        <circle key={x} cx={x} cy="94" r="4" fill={`var(--star-${index + 1})`} />
      ))}
      <rect x="14" y="104" width="40" height="5" rx="2.5" fill="var(--night-border)" />
      <rect x="104" y="104" width="52" height="5" rx="2.5" fill="var(--night-border)" />
    </Svg>
  );
}

/** One schematic per feature id. Server extras on the landing page still override these. */
export const FEATURE_PREVIEWS: Record<string, () => ReactNode> = {
  dashboard: DashboardPreview,
  compare: ComparePreview,
  shortlist: ShortlistPreview,
  "resume-check": ResumePreview,
  roadmaps: RoadmapPreview,
  "job-fit": JobFitPreview,
  "three-way": VennPreview,
  "recruiter-link": RecruiterPreview,
  constellation: SkyPreview,
  proofs: CodePreview,
  xray: XrayPreview,
  viva: VivaPreview,
  "fix-plan": FixPlanPreview,
  "score-timeline": TimelinePreview,
  "mock-interview": OrbPreview,
  chat: ChatPreview,
  year: YearPreview,
  symphony: SymphonyPreview,
  card: CardPreview,
  roast: RoastPreview,
  achievements: AchievementsPreview,
  readme: ReadmePreview,
};

export const hasPreview = (id: string): boolean => id in FEATURE_PREVIEWS;
