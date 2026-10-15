import { getCachedAnalysis, storeAnalysis } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { getClientIp, isSameOrigin } from "@/lib/request";
import { analysisResultSchema, analyzeRequestSchema } from "@/lib/schemas";
import { runAnalysis } from "@/services/analysis";

export const runtime = "nodejs";
// GitHub (~2–15 s) plus a 25 s AI budget. Vercel Hobby allows up to 60 s.
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;

export async function POST(request: Request): Promise<Response> {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);

    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in to analyze profiles", 401);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
    }
    const { username } = analyzeRequestSchema.parse(body);

    // Cache hits cost no GitHub or LLM quota, so they don't count against the limit.
    const cached = await getCachedAnalysis(username);
    if (cached) {
      console.info(JSON.stringify({ event: "analysis", username, cached: true }));
      return Response.json(cached);
    }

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

    // A global daily cap keeps LLM usage inside free-tier quotas. Over the cap,
    // the analysis still completes with rule-based insights instead of failing.
    const aiBudget = await consumeRateLimits([
      { key: "ai:global:day", limit: limits.AI_DAILY_CALL_LIMIT, windowMs: DAY_MS },
    ]);

    const run = await runAnalysis(username, { aiAllowed: aiBudget.allowed });
    const result = analysisResultSchema.parse(run.result);

    console.info(
      JSON.stringify({
        event: "analysis",
        username,
        cached: false,
        score: result.score,
        timings: run.timings,
        github: run.github,
        insights: { source: run.outcome.source, attempts: run.outcome.attempts, grounding: run.outcome.grounding },
      }),
    );

    await storeAnalysis(result).catch((error) => console.error("Failed to cache analysis", error));
    return Response.json(result, { headers: rateLimitHeaders(limit) });
  } catch (error) {
    return errorResponse(error);
  }
}
