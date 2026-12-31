import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { snapshotSignals } from "@/lib/score-explain";
import { type AnalysisResult, type ScoreSnapshot, snapshotSignalsSchema } from "@/lib/schemas";

/** Score snapshots: one per fresh analysis, read back for the history chart. */

const HISTORY_LIMIT = 50;

export function snapshotFromResult(result: AnalysisResult): ScoreSnapshot {
  return {
    analyzedAt: new Date(result.meta.analyzedAt).toISOString(),
    scoringVersion: result.meta.scoringVersion,
    score: Math.round(result.score),
    categories: Object.fromEntries(result.scoring.categories.map((category) => [category.id, category.score])),
    technologies: result.technologies
      .filter((technology) => technology.strength === "strong" && technology.category !== "language")
      .map((technology) => technology.name)
      .sort(),
    originalRepos: result.repoStats.original,
    signals: snapshotSignals(result),
  };
}

export async function recordSnapshot(result: AnalysisResult): Promise<void> {
  const snapshot = snapshotFromResult(result);
  const key = { username: result.profile.username.toLowerCase(), analyzedAt: new Date(snapshot.analyzedAt) };
  const data = {
    scoringVersion: snapshot.scoringVersion,
    score: snapshot.score,
    categories: snapshot.categories,
    technologies: snapshot.technologies,
    originalRepos: snapshot.originalRepos,
    signals: (snapshot.signals ?? undefined) as Prisma.InputJsonValue | undefined,
  };
  await prisma.scoreSnapshot.upsert({ where: { username_analyzedAt: key }, update: data, create: { ...key, ...data } });
}

const categoriesSchema = z.record(z.string(), z.number());

export async function getScoreHistory(username: string, limit = HISTORY_LIMIT): Promise<ScoreSnapshot[]> {
  const rows = await prisma.scoreSnapshot.findMany({
    where: { username: username.toLowerCase() },
    orderBy: { analyzedAt: "desc" },
    take: limit,
  });
  return rows.reverse().flatMap((row) => {
    const categories = categoriesSchema.safeParse(row.categories);
    if (!categories.success) return [];
    // Older rows have no signals; a malformed one is treated the same way.
    const signals = row.signals === null ? null : snapshotSignalsSchema.safeParse(row.signals);
    return [
      {
        analyzedAt: row.analyzedAt.toISOString(),
        scoringVersion: row.scoringVersion,
        score: row.score,
        categories: categories.data,
        technologies: row.technologies,
        originalRepos: row.originalRepos,
        signals: signals?.success ? signals.data : null,
      },
    ];
  });
}
