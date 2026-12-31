import type { EngineResult, PartialRead, ProfileInput } from "@/engine";
import type { FixPlan } from "@/engine/fix-plan";
import type { AnalysisResult } from "@/lib/schemas";

const TOP_REPOSITORIES = 6;

/** The AI-written part of a report; everything else comes from the engine. */
export type ReportInsights = Pick<AnalysisResult, "summary" | "experienceLevel" | "insights"> & { source: AnalysisResult["insightsSource"] };

/**
 * Builds the report from a profile snapshot, the engine's result and the
 * insights. Pure, so the landing sample can re-score its stored snapshot
 * with the current engine instead of shipping stale numbers.
 */
export function assembleResult({
  profile,
  engine,
  plan,
  insights,
  partial = null,
  now,
}: {
  profile: ProfileInput;
  engine: EngineResult;
  plan: FixPlan;
  insights: ReportInsights;
  partial?: PartialRead | null;
  now: Date;
}): AnalysisResult {
  const repoByName = new Map(profile.repos.map((repo) => [repo.name, repo]));
  const assessmentByName = new Map(engine.repos.map((repo) => [repo.name, repo]));
  const strongTech = engine.technologies.filter((technology) => technology.strength === "strong");

  return {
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
    evidenceCoverage: engine.evidenceCoverage,
    ...(partial ? { partial } : {}),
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
    summary: insights.summary,
    experienceLevel: insights.experienceLevel,
    insightsSource: insights.source,
    aiInsightsAvailable: insights.source !== "rules",
    insights: insights.insights,
    meta: { analyzedAt: now.toISOString(), cached: false, scoringVersion: engine.version },
  };
}
