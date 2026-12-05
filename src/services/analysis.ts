import { analyzeProfile } from "@/engine";
import { fixPlan } from "@/engine/fix-plan";
import type { AnalysisResult, AnalysisStage } from "@/lib/schemas";
import { generateInsights, type InsightsOutcome } from "@/services/ai";
import { fetchGitHubProfile } from "@/services/github/profile";

const TOP_REPOSITORIES = 6;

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

  const repoByName = new Map(profile.repos.map((repo) => [repo.name, repo]));
  const assessmentByName = new Map(engine.repos.map((repo) => [repo.name, repo]));
  const strongTech = engine.technologies.filter((technology) => technology.strength === "strong");

  const result: AnalysisResult = {
    profile: {
      name: profile.name,
      username: profile.login,
      avatarUrl: profile.avatarUrl,
      url: profile.url,
      bio: profile.bio,
      followers: profile.followers,
      following: profile.following,
      publicRepos: profile.publicRepoCount,
    },
    score: engine.score,
    scoring: { version: engine.version, categories: engine.categories },
    technologies: engine.technologies.map((technology) => ({
      name: technology.name,
      category: technology.category,
      strength: technology.strength,
      repos: [...new Set(technology.evidence.map((item) => item.repo))],
    })),
    techByCategory: engine.techByCategory,
    languageShare: engine.languageShare,
    skillCoverage: engine.skillCoverage,
    repoStats: engine.repoStats,
    repositories: engine.topRepos.slice(0, TOP_REPOSITORIES).flatMap((name) => {
      const repo = repoByName.get(name);
      const assessment = assessmentByName.get(name);
      if (!repo || !assessment) return [];
      return [
        {
          name: repo.name,
          url: repo.url,
          description: repo.description,
          language: repo.primaryLanguage,
          stars: repo.stars,
          forks: repo.forks,
          classification: assessment.classification,
          weight: assessment.weight,
          reasons: assessment.reasons,
          technologies: strongTech
            .filter((technology) => technology.category !== "language" && technology.evidence.some((item) => item.repo === name))
            .map((technology) => technology.name),
        },
      ];
    }),
    projects: engine.projects,
    activity: engine.activity,
    fixPlan: plan,
    summary: outcome.summary,
    experienceLevel: outcome.experienceLevel,
    insightsSource: outcome.source,
    aiInsightsAvailable: outcome.source !== "rules",
    insights: outcome.insights,
    meta: { analyzedAt: now.toISOString(), cached: false, scoringVersion: engine.version },
  };

  return { result, outcome, timings: { githubMs, engineMs, aiMs }, github: stats };
}
