import { ImageResponse } from "next/og";
import { scoreBand } from "@/components/report/score-gauge";
import { getStoredReport } from "@/lib/analysis-cache";
import { githubUsernameSchema } from "@/lib/schemas";

export const runtime = "nodejs";
export const alt = "DevPulse AI developer report";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#0e1013";
const PAPER = "#ebeae6";
const MUTED = "#8b9098";
const ACCENT = "#79dca6";
const TRACK = "#272c33";

export default async function OpenGraphImage({ params }: { params: Promise<{ username: string }> }) {
  const raw = decodeURIComponent((await params).username);
  const parsed = githubUsernameSchema.safeParse(raw);
  const report = parsed.success ? await getStoredReport(parsed.data) : null;

  const name = report ? (report.profile.name ?? report.profile.username) : parsed.success ? `@${parsed.data}` : "DevPulse AI";

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: INK, color: PAPER, padding: 64, fontFamily: "sans-serif" }}>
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
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 280, height: 280, borderRadius: 140, border: `14px solid ${ACCENT}` }}>
                <div style={{ display: "flex", fontSize: 120, fontWeight: 700 }}>{report.score}</div>
              </div>
              <div style={{ display: "flex", fontSize: 24, color: MUTED, marginTop: 20 }}>{scoreBand(report.score)}</div>
            </div>
          )}
        </div>
      </div>
    ),
    size,
  );
}
