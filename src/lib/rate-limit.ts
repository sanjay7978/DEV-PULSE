import { prisma } from "@/lib/prisma";
import { logger } from "@/lib/logger";

/**
 * Fixed-window rate limiter backed by Postgres.
 *
 * In-memory limiters don't work on serverless: every function instance has
 * its own counter and cold starts reset it. Here each (key, window) pair is
 * one row, incremented atomically with INSERT ... ON CONFLICT, so every
 * instance sees the same count. One round trip per rule, no extra services.
 */

export interface RateLimitRule {
  /** Namespaced key, e.g. "analyze:user:<id>". */
  key: string;
  limit: number;
  windowMs: number;
}

export interface RateLimitResult {
  allowed: boolean;
  rule: RateLimitRule;
  count: number;
  remaining: number;
  resetAt: Date;
}

const CLEANUP_PROBABILITY = 0.02;

export function windowStartFor(now: number, windowMs: number): Date {
  return new Date(Math.floor(now / windowMs) * windowMs);
}

async function increment(rule: RateLimitRule, now: number): Promise<RateLimitResult> {
  const windowStart = windowStartFor(now, rule.windowMs);
  const resetAt = new Date(windowStart.getTime() + rule.windowMs);

  const rows = await prisma.$queryRaw<Array<{ count: number }>>`
    INSERT INTO "RateLimitBucket" ("key", "windowStart", "count", "expiresAt")
    VALUES (${rule.key}, ${windowStart}, 1, ${resetAt})
    ON CONFLICT ("key", "windowStart")
    DO UPDATE SET "count" = "RateLimitBucket"."count" + 1
    RETURNING "count"
  `;
  const count = Number(rows[0]?.count ?? 0);

  return {
    allowed: count <= rule.limit,
    rule,
    count,
    remaining: Math.max(0, rule.limit - count),
    resetAt,
  };
}

async function cleanupExpiredBuckets(): Promise<void> {
  await prisma.rateLimitBucket.deleteMany({ where: { expiresAt: { lt: new Date() } } });
}

/**
 * Counts one hit against every rule and returns the most restrictive result:
 * the first rule that is over its limit, otherwise the one with the fewest
 * remaining hits.
 */
export async function consumeRateLimits(rules: RateLimitRule[], now = Date.now()): Promise<RateLimitResult> {
  if (rules.length === 0) throw new Error("consumeRateLimits needs at least one rule");

  const results = await Promise.all(rules.map((rule) => increment(rule, now)));

  if (Math.random() < CLEANUP_PROBABILITY) {
    cleanupExpiredBuckets().catch((error) => logger.error("rate_limit_cleanup_failed", { error }));
  }

  return (
    results.find((result) => !result.allowed) ??
    results.reduce((tightest, result) => (result.remaining < tightest.remaining ? result : tightest))
  );
}

export function rateLimitHeaders(result: RateLimitResult): Record<string, string> {
  const resetSeconds = Math.max(0, Math.ceil((result.resetAt.getTime() - Date.now()) / 1_000));
  return {
    "RateLimit-Limit": String(result.rule.limit),
    "RateLimit-Remaining": String(result.remaining),
    "RateLimit-Reset": String(resetSeconds),
    ...(result.allowed ? {} : { "Retry-After": String(resetSeconds) }),
  };
}
