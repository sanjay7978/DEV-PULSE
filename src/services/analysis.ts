import { analyzeProfile } from "@/engine";
import { fixPlan } from "@/engine/fix-plan";
import { partialRead } from "@/engine/partial";
import { assembleResult } from "@/lib/analysis-result";
import type { AnalysisResult, AnalysisStage } from "@/lib/schemas";
import { generateInsights, type InsightsOutcome } from "@/services/ai";
import { fetchGitHubProfile } from "@/services/github/profile";

const GITHUB_BUDGET_MS = 43_000;
const ANALYSIS_BUDGET_MS = 52_000;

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
  const signal = AbortSignal.timeout(GITHUB_BUDGET_MS);
  const { profile, stats } = await fetchGitHubProfile(username, { signal });
  const githubMs = Date.now() - githubStart;

  onStage("detecting");
  const engineStart = Date.now();
  const engine = analyzeProfile(profile, now);
  const plan = fixPlan(profile, now, engine);
  const partial = partialRead(profile, now, engine);
  const engineMs = Date.now() - engineStart;
  onStage("scoring");

  onStage("insights");
  const aiStart = Date.now();
  const remainingMs = ANALYSIS_BUDGET_MS - (aiStart - githubStart);
  const outcome = await generateInsights({ profile, engine }, {
    aiAllowed: options.aiAllowed && remainingMs > 0,
    budgetMs: Math.min(25_000, remainingMs),
  });
  const aiMs = Date.now() - aiStart;

  const result = assembleResult({ profile, engine, plan, insights: outcome, partial, now });

  return { result, outcome, timings: { githubMs, engineMs, aiMs }, github: stats };
}
