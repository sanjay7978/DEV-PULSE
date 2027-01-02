import { ImageResponse } from "next/og";
import { getStoredReport } from "@/lib/analysis-cache";
import { chapterSize, originStory, storyWords } from "@/lib/origin-story";
import { githubUsernameSchema } from "@/lib/schemas";
import { decodeParam } from "@/lib/route-param";
import { storedMilestones } from "@/services/milestones";

export const runtime = "nodejs";
export const alt = "DevPulse Year in code: a developer's journey as a timeline, from public GitHub code";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const BG = "#010409";
const FG = "#e6edf3";
const MUTED = "#9198a1";
const GREEN = "#3fb950";
const KIND_HEX: Record<string, string> = {
  origin: "#56d364",
  "first-tech": "#58a6ff",
  "first-tests": "#bc8cff",
  "first-ci": "#ff7b72",
  biggest: "#e3b341",
  quiet: "#9198a1",
  comeback: "#e3b341",
  streak: "#ff7b72",
  "peak-month": "#56d364",
  today: "#58a6ff",
  empty: "#9198a1",
};

export default async function OpenGraphImage({ params }: { params: Promise<{ username: string }> }) {
  const parsed = githubUsernameSchema.safeParse(decodeParam((await params).username));
  const report = parsed.success ? await getStoredReport(parsed.data) : null;
  if (!report) {
    return new ImageResponse(
      (
        <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: BG, color: FG, fontSize: 60, fontFamily: "sans-serif" }}>
          DevPulse Year in code
        </div>
      ),
      size,
    );
  }
  const story = originStory(report, await storedMilestones(report.profile.username));
  // Up to 7 chapters along the line: the origin, today, and the milestones between.
  const main = story.chapters.length <= 7 ? story.chapters : story.chapters.filter((chapter) => chapterSize(chapter.kind) !== "line");
  const picked = main.length <= 7 ? main : [main[0], ...main.slice(1, -1).filter((_, index, all) => index % Math.ceil(all.length / 5) === 0).slice(0, 5), main.at(-1)!];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: BG, color: FG, fontFamily: "sans-serif", padding: "48px 56px" }}>
        <div style={{ display: "flex", fontSize: 24, color: GREEN, fontWeight: 700 }}>DevPulse Year in code</div>
        <div style={{ display: "flex", marginTop: 12, fontSize: 60, fontWeight: 700 }}>{storyWords({ ...story, name: story.name.slice(0, 26) }).title}</div>
        <div style={{ display: "flex", marginTop: 10, fontSize: 26, color: MUTED }}>
          {story.span ? `${story.span.label} · ${story.today.projects} projects · ${story.today.technologies} skills in code` : "Every story starts with a first project"}
        </div>
        <div style={{ display: "flex", position: "relative", height: 330, marginTop: 30 }}>
          <div style={{ display: "flex", position: "absolute", left: 0, right: 0, top: 163, height: 4, borderRadius: 2, background: "linear-gradient(90deg, #196c2e, #56d364, #58a6ff)" }} />
          <div style={{ display: "flex", width: "100%", justifyContent: "space-between" }}>
            {picked.map((chapter, index) => {
              const label = (
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
                  <div style={{ display: "flex", fontSize: 16, color: MUTED }}>{`${chapter.dateKind === "undated" ? "since " : ""}${chapter.date.slice(0, 7)}`}</div>
                  <div style={{ display: "flex", fontSize: 19, color: FG, textAlign: "center", justifyContent: "center", marginTop: 4 }}>{chapter.title.length > 40 ? `${chapter.title.slice(0, 39)}…` : chapter.title}</div>
                </div>
              );
              return (
                <div key={chapter.id} style={{ display: "flex", flexDirection: "column", alignItems: "center", width: 150 }}>
                  <div style={{ display: "flex", height: 150, alignItems: "flex-end", paddingBottom: 10 }}>{index % 2 === 0 ? label : null}</div>
                  <div style={{ display: "flex", width: 30, height: 30, borderRadius: 15, border: `6px solid ${KIND_HEX[chapter.kind]}`, background: BG }} />
                  <div style={{ display: "flex", height: 150, alignItems: "flex-start", paddingTop: 10 }}>{index % 2 === 1 ? label : null}</div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    ),
    size,
  );
}
