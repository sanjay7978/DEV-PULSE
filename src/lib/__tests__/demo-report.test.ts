import { describe, expect, it } from "vitest";
import { analyzeProfile, SCORING_VERSION } from "@/engine";
import demoReport, { demoProfile } from "@/demo/demo-report";
import { analysisResultSchema } from "@/lib/schemas";
import { scoreLevel } from "@/lib/score-level";

describe("landing sample", () => {
  it("is scored by the current engine, never a stored number", () => {
    const live = analyzeProfile(demoProfile, new Date(demoReport.meta.analyzedAt));
    expect(demoReport.scoring.version).toBe(SCORING_VERSION);
    expect(demoReport.meta.scoringVersion).toBe(SCORING_VERSION);
    expect(demoReport.score).toBe(live.score);
    expect(demoReport.scoring.categories).toEqual(live.categories);
  });

  it("is a valid report whose level comes from the score", () => {
    expect(() => analysisResultSchema.parse(demoReport)).not.toThrow();
    expect(scoreLevel(demoReport.score).label).toBeTruthy();
  });
});
