import { SITE_URL } from "@/lib/site-url";
import { formatRange, pluralize, type WrappedStats } from "@/lib/wrapped";
import { RING_HOLE, RING_SIZE, yearRing } from "@/lib/year-ring";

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

/** Contribution greens for levels 0–4 (--contrib-* in the dark theme). */
const RING_HEX = [BORDER, "#196c2e", "#2ea043", "#3fb950", "#56d364"];

/** The year as a ring of days, with the avatar or an initial in the middle. Also in the link preview. */
export function RingArt({ stats, avatar, size }: { stats: WrappedStats; avatar: string | null; size: number }) {
  const hole = (size * RING_HOLE * 2 * 0.9) / RING_SIZE;
  const middle = { position: "absolute" as const, left: (size - hole) / 2, top: (size - hole) / 2, width: hole, height: hole, borderRadius: hole };
  return (
    <div style={{ display: "flex", position: "relative", width: size, height: size }}>
      <svg width={size} height={size} viewBox={`0 0 ${RING_SIZE} ${RING_SIZE}`}>
        {yearRing(stats.days).map((path, level) => (path ? <path key={level} d={path} fill="none" stroke={RING_HEX[level]} strokeWidth={level === 0 ? 0.9 : 1.15} strokeLinecap="round" /> : null))}
      </svg>
      {avatar ? (
        // eslint-disable-next-line @next/next/no-img-element -- Satori draws plain <img> elements.
        <img src={avatar} alt="" width={hole} height={hole} style={middle} />
      ) : (
        <div style={{ ...middle, display: "flex", alignItems: "center", justifyContent: "center", background: BORDER, color: PAPER, fontSize: hole * 0.45, fontWeight: 600 }}>{[...stats.name][0]?.toUpperCase()}</div>
      )}
    </div>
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

/** Smaller type for longer names, so one never runs off the image. */
const fit = (text: string, size: number, room: number) => Math.min(size, Math.floor(room / (0.56 * Math.max(1, [...text].length))));

export function WrappedStoryCard({ stats, avatar }: { stats: WrappedStats; avatar: string | null }) {
  const range = stats.from && stats.to ? formatRange(stats.from, stats.to) : "";
  const numbers = facts(stats);
  const numberSize = Math.min(...numbers.map(([, value]) => fit(value, 50, 250)));
  return (
    <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", alignItems: "center", background: INK, color: PAPER, padding: "88px 84px", fontFamily: "Geist", position: "relative" }}>
      <Glow color={STARS[1]} left={-300} top={-300} size={1100} />
      <Glow color={STARS[2]} left={400} top={1200} size={1000} />
      <div style={{ display: "flex", width: "100%", justifyContent: "space-between", fontSize: 32, color: MUTED }}>
        <div style={{ display: "flex", color: PAPER, fontWeight: 600 }}>DevPulse Year in code</div>
        <div style={{ display: "flex" }}>{range}</div>
      </div>

      <div style={{ display: "flex", marginTop: 84, fontSize: fit(stats.name, 68, 900), fontWeight: 600, letterSpacing: -1.5 }}>{stats.name}</div>
      <div style={{ display: "flex", marginTop: 8, fontSize: 34, color: MUTED }}>@{stats.username}</div>

      <div style={{ display: "flex", marginTop: 36 }}>
        <RingArt stats={stats} avatar={avatar} size={830} />
      </div>

      <div style={{ display: "flex", marginTop: 32, fontFamily: "Instrument Serif", fontSize: fit(stats.archetype.title, 148, 980), color: STARS[2], lineHeight: 1 }}>{stats.archetype.title}</div>
      <div style={{ display: "flex", marginTop: 20, fontSize: 36, textAlign: "center", justifyContent: "center", lineHeight: 1.35 }}>{stats.archetype.evidence}</div>

      <div style={{ display: "flex", width: "100%", marginTop: "auto", paddingTop: 36, borderTop: `2px solid ${BORDER}`, justifyContent: "space-between" }}>
        {numbers.map(([label, value]) => (
          <div key={label} style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontSize: numberSize, fontWeight: 600 }}>{value}</div>
            <div style={{ display: "flex", marginTop: 6, fontSize: 26, color: MUTED }}>{label}</div>
          </div>
        ))}
      </div>

      <div style={{ display: "flex", marginTop: 52, fontSize: 34, fontWeight: 600, color: STARS[0] }}>{new URL(SITE_URL).host}</div>
    </div>
  );
}
