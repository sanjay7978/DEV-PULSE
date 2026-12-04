import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { insightsSourceSchema, type InsightsSource, type VivaQuestion, vivaQuestionSchema } from "@/lib/schemas";
import { VIVA_VERSION } from "@/lib/viva";

/**
 * Cache of AI Viva question sets: the snippets read from GitHub at a commit
 * and the question for each. One row per user and version; it is only valid
 * for the report it was made from (`analyzedAt`), which is how the feedback
 * route re-derives questions by index. Answers are never stored. Sets expire
 * after a day; a set with no questions (no readable code) after 15 minutes,
 * so a fix or a new push is picked up soon.
 */

export const VIVA_TTL_MS = 24 * 60 * 60 * 1_000;
export const VIVA_EMPTY_TTL_MS = 15 * 60 * 1_000;

export interface CachedViva {
  questions: VivaQuestion[];
  source: InsightsSource;
  analyzedAt: string;
  generatedAt: string;
  commitByRepo: Record<string, string>;
}

const key = (username: string) => ({ username: username.toLowerCase(), version: VIVA_VERSION });

/** The stored set for this report, or null when missing, expired, invalid, or made from another analysis. */
export async function getVivaSet(username: string, analyzedAt: string, now = new Date()): Promise<CachedViva | null> {
  const row = await prisma.vivaSet.findUnique({ where: { username_version: key(username) } });
  if (!row || row.expiresAt <= now || row.analyzedAt.toISOString() !== new Date(analyzedAt).toISOString()) return null;
  const questions = z.array(vivaQuestionSchema).safeParse(row.questions);
  const commits = z.record(z.string(), z.string()).safeParse(row.commitByRepo);
  if (!questions.success || !commits.success) return null;
  const source = insightsSourceSchema.safeParse(row.source);
  return {
    questions: questions.data,
    source: source.success ? source.data : "rules",
    analyzedAt: row.analyzedAt.toISOString(),
    generatedAt: row.createdAt.toISOString(),
    commitByRepo: commits.data,
  };
}

export async function storeVivaSet(username: string, set: Omit<CachedViva, "generatedAt">, now = new Date()): Promise<void> {
  const data = {
    analyzedAt: new Date(set.analyzedAt),
    commitByRepo: set.commitByRepo as Prisma.InputJsonValue,
    questions: set.questions as unknown as Prisma.InputJsonValue,
    source: set.source,
    createdAt: now,
    expiresAt: new Date(now.getTime() + (set.questions.length > 0 ? VIVA_TTL_MS : VIVA_EMPTY_TTL_MS)),
  };
  await prisma.vivaSet.upsert({ where: { username_version: key(username) }, update: data, create: { ...key(username), ...data } });
  await prisma.vivaSet.deleteMany({ where: { expiresAt: { lt: now } } });
}
