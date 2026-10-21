import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import { type CachedRequirements, getCachedRequirements, hashJobDescription, storeRequirements } from "@/lib/job-requirements-cache";
import type { Logger } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { EXTRACTOR_VERSION, extractJobRequirements } from "./job-requirements";

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const EXTRACTIONS_PER_USER_PER_HOUR = 20;

/**
 * Requirements for a job description: from the cache (keyed by a hash of the
 * normalized JD) or extracted now. Extraction is rate-limited per user and
 * counts against the global daily AI budget. Shared by /api/job-match (one
 * candidate) and /api/job-requirements (shortlists, which match in the browser).
 * Throws AppError("RATE_LIMITED") when the user's extraction limit is reached.
 */
export async function resolveJobRequirements(
  jobDescription: string,
  { userId, log }: { userId: string; log: Logger },
): Promise<CachedRequirements & { cached: boolean }> {
  const hash = hashJobDescription(jobDescription);
  const cached = await getCachedRequirements(hash, EXTRACTOR_VERSION);
  if (cached) return { ...cached, cached: true };

  const limit = await consumeRateLimits([{ key: `job-match:user:${userId}`, limit: EXTRACTIONS_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
  if (!limit.allowed) {
    throw new AppError("You've reached the limit for job matching. Please try again later.", 429, "RATE_LIMITED", Number(rateLimitHeaders(limit)["Retry-After"]));
  }
  const aiBudget = await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]);
  const outcome = await extractJobRequirements(jobDescription, { aiAllowed: aiBudget.allowed });
  const extracted: CachedRequirements = { requirements: outcome.requirements, source: outcome.source, dropped: outcome.dropped.length };

  log.info("job_requirements_extracted", {
    source: outcome.source,
    provider: outcome.attempts.find((attempt) => attempt.ok)?.provider ?? null,
    requirements: outcome.requirements.length,
    dropped: outcome.dropped,
    attempts: outcome.attempts,
  });
  // Only LLM extractions are cached. Keyword extraction is free and deterministic, and caching it
  // would pin a weaker result after a provider failure, an exhausted budget, or before a key is added.
  if (outcome.source !== "rules") {
    await storeRequirements(hash, EXTRACTOR_VERSION, extracted).catch((error) => log.error("job_requirements_store_failed", { error }));
  }
  return { ...extracted, cached: false };
}
