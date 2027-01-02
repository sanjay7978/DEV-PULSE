import type { Prisma } from "@prisma/client";
import { SCORING_VERSION } from "@/engine";
import { getCacheEnv } from "@/lib/env";
import { isOptedOut } from "@/lib/opt-out";
import { prisma } from "@/lib/prisma";
import { type AnalysisResult, analysisResultSchema } from "@/lib/schemas";

/**
 * Postgres cache for finished analyses. Repeat lookups skip GitHub and the
 * LLM entirely. Rule-based results (an LLM failure or the daily cap) are
 * kept only briefly, so a transient outage doesn't pin a worse report, and so
 * are partial reads of GitHub, which also never replace a complete report
 * that is still current.
 */

export const RULES_TTL_MS = 60 * 60 * 1_000;
export const PARTIAL_TTL_MS = 10 * 60 * 1_000;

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
 * (the page shows when the analysis was run). Null once the owner had it
 * removed, even if an analysis was still running at that moment.
 */
export async function getStoredReport(username: string): Promise<AnalysisResult | null> {
  const name = username.toLowerCase();
  // A report is tens of kilobytes and there is one per scoring version, so the older ones are read only when needed.
  const [optedOut, current] = await Promise.all([
    isOptedOut(username),
    prisma.analysis.findUnique({
      where: { username_scoringVersion: { username: name, scoringVersion: SCORING_VERSION } },
      select: { result: true },
    }),
  ]);
  if (optedOut) return null;

  let row = current;
  for (let older = 0; ; older++) {
    const parsed = row ? analysisResultSchema.safeParse(row.result) : null;
    if (parsed?.success) return { ...parsed.data, meta: { ...parsed.data.meta, cached: true } };
    row = await prisma.analysis.findFirst({
      where: { username: name, scoringVersion: { not: SCORING_VERSION } },
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      skip: older,
      select: { result: true },
    });
    if (!row) return null;
  }
}

export async function storeAnalysis(result: AnalysisResult, now = new Date()): Promise<void> {
  if (result.partial) {
    const current = await getCachedAnalysis(result.profile.username, now);
    if (current && !current.partial) return;
  }
  const ttlMs = result.partial ? PARTIAL_TTL_MS : result.insightsSource === "rules" ? RULES_TTL_MS : getCacheEnv().ANALYSIS_CACHE_TTL_HOURS * 60 * 60 * 1_000;
  const key = { username: result.profile.username.toLowerCase(), scoringVersion: result.meta.scoringVersion };
  const data = { result: result as unknown as Prisma.InputJsonValue, createdAt: now, expiresAt: new Date(now.getTime() + ttlMs) };

  await prisma.analysis.upsert({
    where: { username_scoringVersion: key },
    update: data,
    create: { ...key, ...data },
  });
}

