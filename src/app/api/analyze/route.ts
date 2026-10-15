import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/request";
import { type AnalysisResult, analysisResultSchema, analyzeRequestSchema } from "@/lib/schemas";
import { getSkillCoverageData } from "@/lib/skill-coverage";
import { generateInsights } from "@/services/ai";
import { getGitHubProfile } from "@/services/github.service";
import { calculateDeveloperScore } from "@/services/scoring.service";
import { extractTechnologies } from "@/services/technology.service";

export const runtime = "nodejs";
// GitHub fan-out plus a 25 s AI budget. Vercel Hobby allows up to 60 s.
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;

export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);

    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in to analyze profiles", 401);

    // Before parsing or any external call, so rejected traffic costs nothing.
    const limits = getRateLimitEnv();
    const limit = await consumeRateLimits([
      { key: `analyze:user:${user.userId}`, limit: limits.RATE_LIMIT_USER_PER_HOUR, windowMs: HOUR_MS },
      { key: `analyze:ip:${getClientIp(request)}`, limit: limits.RATE_LIMIT_IP_PER_HOUR, windowMs: HOUR_MS },
    ]);
    if (!limit.allowed) {
      const headers = rateLimitHeaders(limit);
      return jsonError("RATE_LIMITED", "You've reached the analysis limit. Please try again later.", 429, {
        headers,
        retryAfterSeconds: Number(headers["Retry-After"]),
      });
    }

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
    }
    const { username } = analyzeRequestSchema.parse(body);

    const github = await getGitHubProfile(username);
    const technologyProfile = extractTechnologies(github);
    const developerScore = calculateDeveloperScore(github, technologyProfile);
    const skillCoverage = getSkillCoverageData(technologyProfile.categories);

    // A global daily cap keeps LLM usage inside free-tier quotas. Over the cap,
    // the analysis still completes with rule-based insights instead of failing.
    const aiBudget = await consumeRateLimits([
      { key: "ai:global:day", limit: limits.AI_DAILY_CALL_LIMIT, windowMs: DAY_MS },
    ]);
    const outcome = await generateInsights(
      { github, technologyProfile, developerScore, skillCoverage },
      { aiAllowed: aiBudget.allowed },
    );
    console.info(
      JSON.stringify({ event: "insights", username, source: outcome.source, attempts: outcome.attempts }),
    );

    const result: AnalysisResult = analysisResultSchema.parse({
      profile: {
        name: github.user.name,
        username: github.user.login,
        avatarUrl: github.user.avatar_url,
        bio: github.user.bio,
        followers: github.user.followers,
        following: github.user.following,
        publicRepos: github.user.public_repos,
      },
      repositories: github.repositories.slice(0, 5).map((repository) => ({
        name: repository.name,
        description: repository.description,
        language: repository.language,
        stars: repository.stargazers_count,
        forks: repository.forks_count,
        url: repository.html_url,
      })),
      technologies: technologyProfile.technologies.map((technology) => technology.name),
      categories: technologyProfile.categories,
      summary: outcome.summary,
      experienceLevel: outcome.experienceLevel,
      insightsSource: outcome.source,
      aiInsightsAvailable: outcome.source !== "rules",
      score: developerScore.score,
      breakdown: developerScore.breakdown,
      insights: outcome.insights,
    } satisfies AnalysisResult);

    return Response.json(result, { headers: rateLimitHeaders(limit) });
  } catch (error) {
    return errorResponse(error);
  }
}
