import { getRateLimitEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { type CachedClaims, getCachedClaims, hashResumeText, storeClaims } from "@/lib/resume-claims-cache";
import { extractResumeClaims, RESUME_EXTRACTOR_VERSION } from "./resume-claims";

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const EXTRACTIONS_PER_USER_PER_HOUR = 10;

/**
 * Claims for a (redacted) resume: from the cache or extracted now. Extraction
 * is rate-limited per user and counts against the global daily AI budget.
 * Throws AppError("RATE_LIMITED") when the user's limit is reached.
 */
export async function resolveResumeClaims(resumeText: string, { userId, log }: { userId: string; log: Logger }): Promise<CachedClaims & { cached: boolean }> {
  const hash = hashResumeText(resumeText);
  const cached = await getCachedClaims(hash, RESUME_EXTRACTOR_VERSION);
  if (cached) return { ...cached, cached: true };

  const limit = await consumeRateLimits([{ key: `resume-check:user:${userId}`, limit: EXTRACTIONS_PER_USER_PER_HOUR, windowMs: HOUR_MS }]);
  if (!limit.allowed) {
    throw new AppError("You've reached the limit for resume checks. Please try again later.", 429, "RATE_LIMITED", Number(rateLimitHeaders(limit)["Retry-After"]));
  }
  const aiBudget = await consumeRateLimits([{ key: "ai:global:day", limit: getRateLimitEnv().AI_DAILY_CALL_LIMIT, windowMs: DAY_MS }]);
  const outcome = await extractResumeClaims(resumeText, { aiAllowed: aiBudget.allowed });
  const extracted: CachedClaims = { claims: outcome.claims, source: outcome.source, dropped: outcome.dropped.length };

  // Counts and provider only: never the resume or the claims themselves.
  log.info("resume_claims_extracted", {
    source: outcome.source,
    provider: outcome.attempts.find((attempt) => attempt.ok)?.provider ?? null,
    skills: outcome.claims.skills.length,
    projects: outcome.claims.projects.length,
    experience: outcome.claims.experience.length,
    dropped: outcome.dropped.length,
    attempts: outcome.attempts,
  });
  // Only LLM extractions are cached: rules are free, and caching them would pin a weaker result.
  if (outcome.source !== "rules") {
    await storeClaims(hash, RESUME_EXTRACTOR_VERSION, extracted).catch((error) => log.error("resume_claims_store_failed", { error }));
  }
  return { ...extracted, cached: false };
}
