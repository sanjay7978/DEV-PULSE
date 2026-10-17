import { getStoredReport } from "@/lib/analysis-cache";
import { errorResponse, jsonError } from "@/lib/api";
import { getSessionUser } from "@/lib/auth";
import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { matchJob } from "@/lib/job-match";
import { type CachedRequirements, getCachedRequirements, hashJobDescription, storeRequirements } from "@/lib/job-requirements-cache";
import { withRequestLogging } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { isSameOrigin } from "@/lib/request";
import { type JobMatchResult, jobMatchRequestSchema, jobMatchResultSchema } from "@/lib/schemas";
import { EXTRACTOR_VERSION, extractJobRequirements } from "@/services/ai/job-requirements";

export const runtime = "nodejs";
export const maxDuration = 60;

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const MATCHES_PER_USER_PER_HOUR = 20;

/**
 * Matches an already-analyzed profile against a job description. The LLM only
 * extracts requirements from the JD (cached by hash, so one JD costs one call
 * however many candidates it's matched against); the match is deterministic.
 */
export const POST = withRequestLogging("job-match", async (request, log) => {
  try {
    if (!isSameOrigin(request)) return jsonError("FORBIDDEN", "Cross-origin request rejected", 403);
    const user = await getSessionUser();
    if (!user) return jsonError("UNAUTHORIZED", "Please sign in", 401);

    let body: unknown;
    try {
      body = await request.json();
    } catch {
      throw new AppError("Request body must be valid JSON", 400, "INVALID_JSON");
    }
    const { username, jobDescription } = jobMatchRequestSchema.parse(body);

    const report = await getStoredReport(username);
    if (!report) throw new AppError("Analyze this profile first, then match it against a job.", 404, "REPORT_NOT_FOUND");

    const hash = hashJobDescription(jobDescription);
    let extracted: CachedRequirements | null = await getCachedRequirements(hash, EXTRACTOR_VERSION);
    const cached = extracted !== null;

    if (!extracted) {
      const limit = await consumeRateLimits([
        { key: `job-match:user:${user.userId}`, limit: MATCHES_PER_USER_PER_HOUR, windowMs: HOUR_MS },
      ]);
      if (!limit.allowed) {
        const headers = rateLimitHeaders(limit);
        return jsonError("RATE_LIMITED", "You've reached the limit for job matching. Please try again later.", 429, {
          headers,
          retryAfterSeconds: Number(headers["Retry-After"]),
        });
      }
      const aiBudget = await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]);
      const outcome = await extractJobRequirements(jobDescription, { aiAllowed: aiBudget.allowed });
      extracted = { requirements: outcome.requirements, source: outcome.source, dropped: outcome.dropped.length };

      log.info("job_requirements_extracted", {
        source: outcome.source,
        provider: outcome.attempts.find((attempt) => attempt.ok)?.provider ?? null,
        requirements: outcome.requirements.length,
        dropped: outcome.dropped,
        attempts: outcome.attempts,
      });
      // Cache LLM extractions. Keyword-only results are cached only when no LLM is configured at all;
      // after a provider failure or an exhausted daily budget, a later request may do better.
      if (outcome.source !== "rules" || (aiBudget.allowed && outcome.attempts.length === 0)) {
        await storeRequirements(hash, EXTRACTOR_VERSION, extracted).catch((error) => log.error("job_requirements_store_failed", { error }));
      }
    }

    const match = matchJob(extracted.requirements, report);
    const result: JobMatchResult = jobMatchResultSchema.parse({
      username: report.profile.username,
      ...match,
      source: extracted.source,
      droppedRequirements: extracted.dropped,
      analyzedAt: report.meta.analyzedAt,
    });

    log.info("job_match", {
      username,
      userId: user.userId,
      cached,
      source: result.source,
      requirements: result.requirements.length,
      fitScore: result.fitScore,
      required: result.required,
    });
    return Response.json(result);
  } catch (error) {
    return errorResponse(error, log);
  }
});
