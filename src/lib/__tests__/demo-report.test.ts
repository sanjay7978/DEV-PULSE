import { describe, expect, it } from "vitest";
import insightsJson from "@/demo/demo-insights.json";
import snapshotJson from "@/demo/demo-profile.json";
import demoReport from "@/demo/demo-report";
import reportJson from "@/demo/demo-report.json";
import { scoreDemo } from "@/demo/score-demo";
import { SCORING_VERSION } from "@/engine";
import { scoreLevel } from "@/lib/score-level";

describe("landing sample", () => {
  // Scoring runs the engine many times over: seconds on a busy machine.
  it("is exactly what the current engine gives (if not, run `npm run demo:score`)", { timeout: 30_000 }, () => {
    const live = scoreDemo(snapshotJson, insightsJson);
    expect(demoReport).toEqual(live);
    // Key order too: languages and categories are shown in it.
    expect(JSON.stringify(reportJson)).toBe(JSON.stringify(live));
    expect(demoReport.scoring.version).toBe(SCORING_VERSION);
    expect(demoReport.meta.scoringVersion).toBe(SCORING_VERSION);
  });

  it("has a level that comes from the score", () => {
    expect(scoreLevel(demoReport.score).label).toBeTruthy();
  });
});
