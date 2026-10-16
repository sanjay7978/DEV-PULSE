import { prisma } from "@/lib/prisma";
import type { AnalysisResult, HistoryEntry } from "@/lib/schemas";

const HISTORY_LIMIT = 12;

/** Upserts the analyzed profile into the user's history and moves it to the top. */
export async function recordHistory(userId: string, result: AnalysisResult, now = new Date()): Promise<void> {
  const username = result.profile.username.toLowerCase();
  const data = {
    displayName: result.profile.name ?? result.profile.username,
    avatarUrl: result.profile.avatarUrl,
    score: result.score,
    lastAnalyzedAt: now,
  };
  await prisma.analysisHistory.upsert({
    where: { userId_username: { userId, username } },
    update: data,
    create: { userId, username, ...data },
  });
}

export async function listHistory(userId: string, limit = HISTORY_LIMIT): Promise<HistoryEntry[]> {
  const rows = await prisma.analysisHistory.findMany({
    where: { userId },
    orderBy: { lastAnalyzedAt: "desc" },
    take: limit,
  });
  return rows.map((row) => ({
    username: row.username,
    displayName: row.displayName,
    avatarUrl: row.avatarUrl,
    score: row.score,
    lastAnalyzedAt: row.lastAnalyzedAt.toISOString(),
  }));
}

export async function removeHistory(userId: string, username: string): Promise<void> {
  await prisma.analysisHistory.deleteMany({ where: { userId, username: username.toLowerCase() } });
}
