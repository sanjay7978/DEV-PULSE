import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { avatarDataUrl } from "@/lib/dev-card-image";
import { originStory } from "@/lib/origin-story";
import { decodeParam } from "@/lib/route-param";
import { githubUsernameSchema } from "@/lib/schemas";
import { shareFonts } from "@/lib/share-fonts";
import { pluralize, wrappedStats } from "@/lib/wrapped";
import { RingArt } from "@/lib/wrapped-card";

export const runtime = "nodejs";
export const alt = "DevPulse Year in code: a developer's archetype, score and year of contributions, from public GitHub code";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#010409";
const FG = "#e6edf3";
const MUTED = "#9198a1";
const GOLD = "#f0c060";
const GREEN = "#3fb950";

const clip = (text: string, length: number) => ([...text].length > length ? `${[...text].slice(0, length - 1).join("").trimEnd()}…` : text);

/** Few, large words: chat apps show this a few hundred pixels wide. */
export default async function OpenGraphImage({ params }: { params: Promise<{ username: string }> }) {
  const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
  const [report, fonts] = await Promise.all([parsed.success ? getStoredReport(parsed.data) : null, shareFonts()]);
  const options = { ...size, fonts };
  if (!report) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: BG, color: FG, fontSize: 72, fontFamily: "Geist", fontWeight: 600 }}>DevPulse Year in code</div>
      ),
      options,
    );
  }
  const stats = wrappedStats(report);
  const avatar = await avatarDataUrl(report.profile.avatarUrl);
  // Without a calendar there is no archetype to claim; the projects speak instead.
  const headline = report.activity ? stats.archetype.title : pluralize(originStory(report).today.projects, "original project");
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "space-between", background: BG, color: FG, fontFamily: "Geist", padding: "0 48px 0 64px" }}>
        <div style={{ display: "flex", flexDirection: "column", width: 620 }}>
          <div style={{ display: "flex", fontSize: 34, fontWeight: 600, color: GREEN }}>DevPulse Year in code</div>
          <div style={{ display: "flex", marginTop: 40, fontSize: 54, fontWeight: 600, letterSpacing: -1 }}>{clip(stats.name, 21)}</div>
          <div style={{ display: "flex", marginTop: 6, fontFamily: "Instrument Serif", fontSize: 108, lineHeight: 1, color: GOLD }}>{headline}</div>
          <div style={{ display: "flex", alignItems: "flex-end", marginTop: 44 }}>
            <div style={{ display: "flex", fontSize: 120, fontWeight: 600, lineHeight: 0.9, letterSpacing: -4 }}>{String(stats.score)}</div>
            <div style={{ display: "flex", marginLeft: 16, fontSize: 40, color: MUTED }}>/ 100</div>
          </div>
        </div>
        <RingArt stats={stats} avatar={avatar} size={456} />
      </div>
    ),
    options,
  );
}
