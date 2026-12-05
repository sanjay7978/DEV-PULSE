import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { getLinkByToken } from "@/lib/recruiter-link-store";

export const runtime = "nodejs";
export const alt = "DevPulse candidate brief";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Hex colours: Satori can't read CSS variables.
const INK = "#0e1013";
const PAPER = "#ebeae6";
const MUTED = "#8b9098";
const ACCENT = "#79dca6";

/** The brief's preview card: name, score and the top code-backed technologies. Nothing for a revoked or expired link. */
export default async function OpenGraphImage({ params }: { params: Promise<{ token: string }> }) {
  const link = await getLinkByToken((await params).token);
  const report = link ? await getStoredReport(link.username) : null;
  if (!report) return new Response("Not found", { status: 404 });

  const name = report.profile.name ?? report.profile.username;
  const technologies = report.technologies
    .filter((technology) => technology.strength === "strong" && technology.category !== "language")
    .slice(0, 6)
    .map((technology) => technology.name);

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: INK, color: PAPER, padding: 72, fontFamily: "sans-serif" }}>
        <div style={{ display: "flex", fontSize: 28, color: MUTED }}>Candidate brief · DevPulse</div>
        <div style={{ display: "flex", alignItems: "flex-end", justifyContent: "space-between" }}>
          <div style={{ display: "flex", flexDirection: "column", maxWidth: 760 }}>
            <div style={{ display: "flex", fontSize: 72, fontWeight: 700, lineHeight: 1.05 }}>{name}</div>
            <div style={{ display: "flex", fontSize: 30, color: MUTED, marginTop: 16 }}>github.com/{report.profile.username}</div>
          </div>
          <div style={{ display: "flex", alignItems: "baseline", color: ACCENT }}>
            <div style={{ display: "flex", fontSize: 160, fontWeight: 700 }}>{report.score}</div>
            <div style={{ display: "flex", fontSize: 40, color: MUTED }}>/100</div>
          </div>
        </div>
        <div style={{ display: "flex", fontSize: 28, color: MUTED }}>{technologies.length > 0 ? `Backed by code: ${technologies.join(" · ")}` : "Every number comes from public GitHub code."}</div>
      </div>
    ),
    size,
  );
}
