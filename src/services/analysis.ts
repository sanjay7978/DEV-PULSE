import { analyzeProfile } from "@/engine";
import { fixPlan } from "@/engine/fix-plan";
import { assembleResult } from "@/lib/analysis-result";
import type { AnalysisResult, AnalysisStage } from "@/lib/schemas";
import { generateInsights, type InsightsOutcome } from "@/services/ai";
import { fetchGitHubProfile } from "@/services/github/profile";

export interface AnalysisRun {
  result: AnalysisResult;
  outcome: InsightsOutcome;
  timings: { githubMs: number; engineMs: number; aiMs: number };
  github: { requests: number; detailedRepos: number };
}

/**
 * The full pipeline, free of HTTP and database concerns so it can be reused
 * by the API route and the eval script: GitHub → engine → AI insights.
 */
export async function runAnalysis(
  username: string,
  options: { aiAllowed: boolean; now?: Date; onStage?: (stage: AnalysisStage) => void },
): Promise<AnalysisRun> {
  const now = options.now ?? new Date();
  const onStage = options.onStage ?? (() => {});

  onStage("fetching");
  const githubStart = Date.now();
  const { profile, stats } = await fetchGitHubProfile(username);
  const githubMs = Date.now() - githubStart;

  onStage("detecting");
  const engineStart = Date.now();
  const engine = analyzeProfile(profile, now);
  const plan = fixPlan(profile, now, engine);
  const engineMs = Date.now() - engineStart;
  onStage("scoring");

  onStage("insights");
  const aiStart = Date.now();
  const outcome = await generateInsights({ profile, engine }, { aiAllowed: options.aiAllowed });
  const aiMs = Date.now() - aiStart;

  const result = assembleResult({ profile, engine, plan, insights: outcome, now });

  return { result, outcome, timings: { githubMs, engineMs, aiMs }, github: stats };
}
