import { analyzeProfile } from "@/engine";
import { fixPlan } from "@/engine/fix-plan";
import { assembleResult } from "@/lib/analysis-result";
import { type AnalysisResult, analysisResultSchema } from "@/lib/schemas";
import { demoInsightsSchema, demoSnapshotSchema } from "./demo-schema";

/**
 * Scores the saved GitHub snapshot with the current engine. Dated at the
 * snapshot time, so the activity window matches the data. Too slow to run
 * when a page loads: `npm run demo:score` stores the result for
 * demo-report.ts, and a unit test fails when it is out of date.
 */
export function scoreDemo(snapshotJson: unknown, insightsJson: unknown): AnalysisResult {
  const { analyzedAt, profile } = demoSnapshotSchema.parse(snapshotJson);
  const now = new Date(analyzedAt);
  const engine = analyzeProfile(profile, now);
  return analysisResultSchema.parse(
    assembleResult({ profile, engine, plan: fixPlan(profile, now, engine), insights: demoInsightsSchema.parse(insightsJson), now }),
  );
}
