import { ImageResponse } from "next/og";
import { scoreBand } from "@/components/report/score-gauge";
import { partialCaption } from "@/lib/partial-score";
import { getStoredReport } from "@/lib/analysis-cache";
import { buildConstellation } from "@/lib/constellation";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";
export const alt = "DevPulse AI developer report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#0e1013";
const PAPER = "#ebeae6";
const MUTED = "#8b9098";
const ACCENT = "#79dca6";
const TRACK = "#272c33";
/** The --star-1…5 / --star-other tokens: Satori can't read CSS variables. */
const STARS = ["#79dca6", "#7fb4ff", "#f0c060", "#ff9b85", "#c9a2ff"];
const STAR_OTHER = "#aab0b8";
/** The constellation fills the right-hand side, behind the score ring, clear of the text. */
const SKY_WIDTH = 480;

export default async function OpenGraphImage({ params }: { params: Promise<{ username: string }> }) {
  const raw = decodeParam((await params).username);
  const parsed = githubUsernameSchema.safeParse(raw);
  const report = parsed.success ? await getStoredReport(parsed.data) : null;

  const name = report ? (report.profile.name ?? report.profile.username) : parsed.success ? `@${parsed.data}` : "DevPulse AI";
  // The developer's own constellation, faint behind the card: every shared link looks different.
  const sky = report ? buildConstellation(report, { width: SKY_WIDTH, height: size.height }) : null;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: INK, color: PAPER, padding: 64, fontFamily: "sans-serif", position: "relative" }}>
        {sky && (
          <div style={{ position: "absolute", top: 0, right: 0, width: SKY_WIDTH, height: size.height, display: "flex", opacity: 0.8 }}>
            <svg width={SKY_WIDTH} height={size.height} viewBox={`0 0 ${SKY_WIDTH} ${size.height}`}>
              <defs>
                {[...STARS, STAR_OTHER].map((color, index) => (
                  <radialGradient key={color} id={`g${index}`}>
                    <stop offset="0%" stopColor={color} stopOpacity={0.6} />
                    <stop offset="100%" stopColor={color} stopOpacity={0} />
                  </radialGradient>
                ))}
                <linearGradient id="fade" x1="0" y1="0" x2="1" y2="0">
                  <stop offset="0%" stopColor={INK} stopOpacity={1} />
                  <stop offset="100%" stopColor={INK} stopOpacity={0} />
                </linearGradient>
              </defs>
              {/* Nebulas: a soft cloud behind each language. */}
              {sky.nebulae.map((nebula) => (
                <ellipse key={nebula.language} cx={nebula.x} cy={nebula.y} rx={nebula.rx * 1.3} ry={nebula.ry * 1.3} fill={`url(#g${nebula.color ?? STARS.length})`} opacity={0.45} />
              ))}
              {sky.background.map((dot, index) => (
                <circle key={`b${index}`} cx={dot.x} cy={dot.y} r={dot.r} fill={PAPER} opacity={0.45} />
              ))}
              {sky.links.map((link) => {
                const from = sky.stars.find((star) => star.name === link.from)!;
                const to = sky.stars.find((star) => star.name === link.to)!;
                return <line key={`${link.from}-${link.to}`} x1={from.x} y1={from.y} x2={to.x} y2={to.y} stroke={PAPER} strokeOpacity={0.3} strokeWidth={1.2} />;
              })}
              {sky.stars.map((star) => {
                const color = star.color === null ? STAR_OTHER : STARS[star.color];
                const glow = `url(#g${star.color ?? STARS.length})`;
                return star.counted ? (
                  <g key={star.name}>
                    <circle cx={star.x} cy={star.y} r={star.r * 3} fill={glow} opacity={star.glow} />
                    {star.flare && <line x1={star.x - star.r * 4} y1={star.y} x2={star.x + star.r * 4} y2={star.y} stroke={PAPER} strokeOpacity={0.6} strokeWidth={1.2} />}
                    {star.flare && <line x1={star.x} y1={star.y - star.r * 4} x2={star.x} y2={star.y + star.r * 4} stroke={PAPER} strokeOpacity={0.6} strokeWidth={1.2} />}
                    <circle cx={star.x} cy={star.y} r={star.r * 0.75} fill={color} fillOpacity={0.5 + 0.5 * star.glow} />
                    <circle cx={star.x} cy={star.y} r={star.r * 0.3} fill={PAPER} />
                  </g>
                ) : (
                  <circle key={star.name} cx={star.x} cy={star.y} r={star.r - 1} fill="none" stroke={color} strokeWidth={2} strokeDasharray="4 4" />
                );
              })}
              {/* Fade the sky's left edge into the card. */}
              <rect x={0} y={0} width={160} height={size.height} fill="url(#fade)" />
            </svg>
          </div>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 26, color: MUTED }}>
          <svg width="36" height="36" viewBox="0 0 32 32">
            <rect width="32" height="32" rx="7" fill={PAPER} />
            <path d="M5 17h5l2.5-7 4 13 3-9 1.5 3H27" fill="none" stroke="#1d6b47" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
          DevPulse AI · Developer report
        </div>

        <div style={{ display: "flex", flex: 1, alignItems: "center", justifyContent: "space-between", gap: 48 }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 680 }}>
            <div style={{ display: "flex", fontSize: 68, fontWeight: 700, lineHeight: 1.05, letterSpacing: -1 }}>{name}</div>
            {report && <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 12 }}>{`@${report.profile.username}`}</div>}
            {report && (
              <div style={{ display: "flex", flexDirection: "column", gap: 14, marginTop: 40 }}>
                {report.scoring.categories.map((category) => (
                  <div key={category.id} style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 22 }}>
                    <div style={{ display: "flex", width: 280, color: MUTED }}>{category.label}</div>
                    <div style={{ display: "flex", width: 260, height: 10, borderRadius: 5, background: TRACK }}>
                      <div style={{ display: "flex", width: `${(category.score / category.max) * 100}%`, height: 10, borderRadius: 5, background: ACCENT }} />
                    </div>
                    <div style={{ display: "flex", color: PAPER }}>{`${category.score}/${category.max}`}</div>
                  </div>
                ))}
              </div>
            )}
            {!report && <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 20 }}>Evidence-based GitHub developer reports</div>}
          </div>

          {report && (
            <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 280, height: 280, borderRadius: 140, border: `14px solid ${ACCENT}`, background: INK }}>
                <div style={{ display: "flex", fontSize: 120, fontWeight: 700 }}>{report.score}</div>
              </div>
              <div style={{ display: "flex", fontSize: 24, color: MUTED, marginTop: 20, background: INK, padding: "4px 14px", borderRadius: 999 }}>{partialCaption(report.partial) ?? scoreBand(report.score)}</div>
            </div>
          )}
        </div>
      </div>
    ),
    size,
  );
}
