import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { githubUsernameSchema } from "@/lib/schemas";
import { compose } from "@/lib/symphony";
import { decodeParam } from "@/lib/route-param";

export const runtime = "nodejs";
export const alt = "A DevPulse Code symphony: a year of GitHub contributions as sheet music";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#010409";
const FG = "#e6edf3";
const MUTED = "#9198a1";
const CONTRIB = ["#161b22", "#033a16", "#196c2e", "#2ea043", "#56d364"];

export default async function OpenGraphImage({ params }: { params: Promise<{ username: string }> }) {
  const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
  const report = parsed.success ? await getStoredReport(parsed.data) : null;
  const score = report ? compose(report) : null;
  const name = report ? (report.profile.name ?? report.profile.username) : "DevPulse";

  const cell = 16;
  const gap = 4;
  const columns: number[][] = [];
  if (score) {
    score.levels.forEach((level, index) => {
      const column = Math.floor((index + score.offset) / 7);
      const row = (index + score.offset) % 7;
      columns[column] ??= Array<number>(7).fill(-1);
      columns[column][row] = level;
    });
  }

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BG, color: FG, fontFamily: "sans-serif", padding: "48px 56px" }}>
        <div style={{ display: "flex", fontSize: 24, color: "#3fb950", fontWeight: 700 }}>DevPulse Code symphony</div>
        <div style={{ display: "flex", marginTop: 14, fontSize: 60, fontWeight: 700 }}>{`${name.slice(0, 28)}'s year, as music`}</div>
        {score && (
          <div style={{ display: "flex", marginTop: 12, gap: 14, fontSize: 26, color: MUTED }}>
            <div style={{ display: "flex" }}>{`${score.key.name} ${score.mode}`}</div>
            <div style={{ display: "flex" }}>·</div>
            <div style={{ display: "flex" }}>{`${score.bpm} bpm`}</div>
            <div style={{ display: "flex" }}>·</div>
            <div style={{ display: "flex" }}>{`${score.stats.activeDays} notes`}</div>
          </div>
        )}
        <div style={{ display: "flex", flex: 1, alignItems: "flex-end", gap }}>
          {columns.map((column, index) => (
            <div key={index} style={{ display: "flex", flexDirection: "column", gap }}>
              {column.map((level, row) => (
                <div key={row} style={{ display: "flex", width: cell, height: cell, borderRadius: 3, background: level < 0 ? "transparent" : CONTRIB[level] }} />
              ))}
            </div>
          ))}
        </div>
      </div>
    ),
    size,
  );
}
