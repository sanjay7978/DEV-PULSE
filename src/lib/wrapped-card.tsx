import { formatRange, pluralize, weekdayIndex, type WrappedStats } from "@/lib/wrapped";

/**
 * The Year in code share card for `next/og` (Satori): a 1080×1920 story
 * image. Satori needs `display: flex`
 * on every div and can't read CSS variables, so the --night / --star tokens
 * are repeated here as hex.
 */

const INK = "#0e1013";
const PAPER = "#ebeae6";
const MUTED = "#8b9098";
const BORDER = "#272c33";
const STARS = ["#79dca6", "#7fb4ff", "#f0c060", "#ff9b85", "#c9a2ff"];

export const STORY_SIZE = { width: 1080, height: 1920 };

function HeatmapSvg({ stats, width }: { stats: WrappedStats; width: number }) {
  if (!stats.from) return null;
  const offset = weekdayIndex(stats.from);
  const columns = Math.ceil((stats.days.length + offset) / 7);
  const pitch = width / columns;
  const cell = pitch * 0.8;
  const max = Math.max(1, ...stats.days);
  const height = pitch * 7;
  return (
    <svg width={width} height={height} viewBox={`0 0 ${width} ${height}`}>
      {stats.days.map((count, index) => {
        const slot = index + offset;
        const opacity = count > 0 ? 0.3 + 0.7 * Math.sqrt(count / max) : 1;
        return (
          <rect
            key={index}
            x={Math.floor(slot / 7) * pitch}
            y={(slot % 7) * pitch}
            width={cell}
            height={cell}
            rx={cell * 0.22}
            fill={count > 0 ? STARS[0] : BORDER}
            fillOpacity={opacity}
          />
        );
      })}
    </svg>
  );
}

function facts(stats: WrappedStats): Array<[string, string]> {
  return [
    ["Contributions", stats.total.toLocaleString("en-US")],
    ["Longest streak", stats.longestStreak ? pluralize(stats.longestStreak.length, "day") : "—"],
    ["Top language", stats.languages[0]?.name ?? "—"],
    ["DevPulse score", `${stats.score}/100`],
  ];
}

function Glow({ color, left, top, size }: { color: string; left: number; top: number; size: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        width: size,
        height: size,
        display: "flex",
        borderRadius: size,
        backgroundImage: `radial-gradient(circle, ${color}55, ${color}00 65%)`,
      }}
    />
  );
}

export function WrappedStoryCard({ stats }: { stats: WrappedStats }) {
  const range = stats.from && stats.to ? formatRange(stats.from, stats.to) : `@${stats.username}`;
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: INK, color: PAPER, padding: 96, fontFamily: "sans-serif", position: "relative" }}>
      <Glow color={STARS[1]} left={-300} top={-300} size={1100} />
      <Glow color={STARS[2]} left={400} top={1200} size={1000} />
      <div style={{ display: "flex", fontSize: 28, letterSpacing: 8, color: MUTED }}>DEVPULSE · YEAR IN CODE</div>
      <div style={{ display: "flex", marginTop: 16, fontSize: 32, color: MUTED }}>{range}</div>

      <div style={{ display: "flex", marginTop: 120, fontSize: 112, fontWeight: 700, lineHeight: 1, letterSpacing: -3 }}>{stats.name}</div>
      <div style={{ display: "flex", marginTop: 24, fontSize: 40, color: MUTED }}>@{stats.username}&apos;s year in code</div>

      <div style={{ display: "flex", marginTop: 110, fontSize: 30, letterSpacing: 6, color: MUTED }}>ARCHETYPE</div>
      <div style={{ display: "flex", marginTop: 16, fontSize: 96, fontWeight: 700, color: STARS[2], lineHeight: 1 }}>{stats.archetype.title}</div>
      <div style={{ display: "flex", marginTop: 24, fontSize: 36, color: PAPER, opacity: 0.85 }}>{stats.archetype.evidence}</div>

      <div style={{ display: "flex", marginTop: 90 }}>
        <HeatmapSvg stats={stats} width={888} />
      </div>

      <div style={{ display: "flex", flexWrap: "wrap", marginTop: 80 }}>
        {facts(stats).map(([label, value]) => (
          <div key={label} style={{ display: "flex", flexDirection: "column", width: "50%", marginBottom: 56 }}>
            <div style={{ display: "flex", fontSize: 26, letterSpacing: 4, color: MUTED }}>{label.toUpperCase()}</div>
            <div style={{ display: "flex", marginTop: 12, fontSize: 64, fontWeight: 700 }}>{value}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", marginTop: "auto", justifyContent: "space-between", fontSize: 28, color: MUTED }}>
        <div style={{ display: "flex" }}>DevPulse AI</div>
        <div style={{ display: "flex" }}>#DevPulse</div>
      </div>
    </div>
  );
}
