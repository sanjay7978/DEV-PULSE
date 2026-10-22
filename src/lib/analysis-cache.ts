import type { Prisma } from "@prisma/client";
import { SCORING_VERSION } from "@/engine";
import { getCacheEnv } from "@/lib/env";
import { prisma } from "@/lib/prisma";
import { type AnalysisResult, analysisResultSchema } from "@/lib/schemas";

/**
 * Postgres cache for finished analyses. Repeat lookups skip GitHub and the
 * LLM entirely. Rule-based results (an LLM failure or the daily cap) are
 * kept only briefly, so a transient outage doesn't pin a worse report.
 */

const RULES_TTL_MS = 60 * 60 * 1_000;

export async function getCachedAnalysis(username: string, now = new Date()): Promise<AnalysisResult | null> {
  const row = await prisma.analysis.findUnique({
    where: { username_scoringVersion: { username: username.toLowerCase(), scoringVersion: SCORING_VERSION } },
  });
  if (!row || row.expiresAt <= now) return null;

  // Shapes can change between deploys without a version bump; never serve an invalid entry.
  const parsed = analysisResultSchema.safeParse(row.result);
  if (!parsed.success) return null;
  return { ...parsed.data, meta: { ...parsed.data.meta, cached: true } };
}

/**
 * Latest stored report for a username, even if past its cache TTL. Used by
 * public share links, which should keep working after the cache expires
 * (the page shows when the analysis was run).
 */
export async function getStoredReport(username: string): Promise<AnalysisResult | null> {
  const row = await prisma.analysis.findUnique({
    where: { username_scoringVersion: { username: username.toLowerCase(), scoringVersion: SCORING_VERSION } },
  });
  if (!row) return null;
  const parsed = analysisResultSchema.safeParse(row.result);
  return parsed.success ? { ...parsed.data, meta: { ...parsed.data.meta, cached: true } } : null;
}

export async function storeAnalysis(result: AnalysisResult, now = new Date()): Promise<void> {
  const ttlMs = result.insightsSource === "rules" ? RULES_TTL_MS : getCacheEnv().ANALYSIS_CACHE_TTL_HOURS * 60 * 60 * 1_000;
  const key = { username: result.profile.username.toLowerCase(), scoringVersion: result.meta.scoringVersion };
  const data = { result: result as unknown as Prisma.InputJsonValue, createdAt: now, expiresAt: new Date(now.getTime() + ttlMs) };

  await prisma.analysis.upsert({
    where: { username_scoringVersion: key },
    update: data,
    create: { ...key, ...data },
  });
}


/** Stored reports for many usernames at once (pipeline boards), keyed by lowercase username. Invalid rows are skipped. */
export async function getStoredReports(usernames: string[]): Promise<Map<string, AnalysisResult>> {
  const keys = [...new Set(usernames.map((username) => username.toLowerCase()))];
  if (keys.length === 0) return new Map();
  const rows = await prisma.analysis.findMany({ where: { username: { in: keys }, scoringVersion: SCORING_VERSION }, select: { username: true, result: true } });
  const reports = new Map<string, AnalysisResult>();
  for (const row of rows) {
    const parsed = analysisResultSchema.safeParse(row.result);
    if (parsed.success) reports.set(row.username, { ...parsed.data, meta: { ...parsed.data.meta, cached: true } });
  }
  return reports;
}
