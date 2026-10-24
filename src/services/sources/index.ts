import { type CodingPlatform, handleSchema, normalizeHandle, PLATFORM_LABELS } from "@/lib/coding-handles";
import { getCodingProfile, isFresh, storeCodingProfile } from "@/lib/coding-profile-cache";
import type { CodingFacts } from "@/lib/coding-schemas";
import { getSourcesEnv } from "@/lib/env";
import { AppError } from "@/lib/errors";
import type { Logger } from "@/lib/logger";
import { consumeRateLimits, rateLimitHeaders } from "@/lib/rate-limit";
import { fetchCodeforces } from "@/services/sources/codeforces";
import { fetchLeetCode } from "@/services/sources/leetcode";

const HOUR_MS = 60 * 60 * 1_000;
const DAY_MS = 24 * HOUR_MS;
const FETCHES_PER_USER_PER_HOUR = 60;
/** Be a polite client: a ceiling on calls to each platform per day, across all users. */
const FETCHES_PER_PLATFORM_PER_DAY = 1_000;

/**
 * Facts for a LeetCode or Codeforces profile: from the cache when fresh,
 * otherwise fetched (rate-limited per user and per platform) and stored.
 */
export async function resolveCodingProfile(
  platform: CodingPlatform,
  rawHandle: string,
  { userId, log }: { userId: string; log: Logger },
): Promise<{ facts: CodingFacts; cached: boolean }> {
  const handle = handleSchema(platform).parse(normalizeHandle(platform, rawHandle));
  const cached = await getCodingProfile(platform, handle);
  if (cached && isFresh(cached)) return { facts: cached, cached: true };
  if (getSourcesEnv().CODING_SOURCES_ENABLED === "false") {
    throw new AppError("Fetching coding profiles is turned off right now. Profiles already collected still show.", 503, "CODING_PROFILE_UNAVAILABLE");
  }

  const limit = await consumeRateLimits([
    { key: `coding:user:${userId}`, limit: FETCHES_PER_USER_PER_HOUR, windowMs: HOUR_MS },
    { key: `coding:${platform}:day`, limit: FETCHES_PER_PLATFORM_PER_DAY, windowMs: DAY_MS },
  ]);
  if (!limit.allowed) {
    throw new AppError(`You've reached the limit for refreshing ${PLATFORM_LABELS[platform]} profiles. Please try again later.`, 429, "RATE_LIMITED", Number(rateLimitHeaders(limit)["Retry-After"]));
  }

  const started = performance.now();
  const facts = platform === "leetcode" ? await fetchLeetCode(handle) : await fetchCodeforces(handle);
  await storeCodingProfile(facts);
  log.info("coding_profile_fetched", { platform, handle: facts.handle, durationMs: Math.round(performance.now() - started) });
  return { facts, cached: false };
}
