import type { Prisma, VivaSet } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { insightsSourceSchema, type InsightsSource, type VivaQuestion, type VivaCodeMode, vivaQuestionSchema } from "@/lib/schemas";
import { VIVA_VERSION } from "@/lib/viva";

/**
 * Cache of AI Viva question sets: the snippets read from GitHub at a commit
 * and the question for each. Each published set stays immutable until it
 * expires, even if a concurrent request publishes a different set. Answers
 * are never stored.
 */

export const VIVA_TTL_MS = 24 * 60 * 60 * 1_000;
export const VIVA_EMPTY_TTL_MS = 15 * 60 * 1_000;

export interface CachedViva {
  id: string;
  questions: VivaQuestion[];
  source: InsightsSource;
  analyzedAt: string;
  generatedAt: string;
  commitByRepo: Record<string, string>;
  partial: boolean;
}

const key = (username: string, codeMode: VivaCodeMode) => ({
  username: username.toLowerCase(),
  version: codeMode === "public" ? VIVA_VERSION : `${VIVA_VERSION}:commit`,
});

function decodeVivaSet(row: VivaSet | null): CachedViva | null {
  if (!row) return null;
  const questions = z.array(vivaQuestionSchema).safeParse(row.questions);
  const commits = z.record(z.string(), z.string()).safeParse(row.commitByRepo);
  if (!questions.success || !commits.success) return null;
  const source = insightsSourceSchema.safeParse(row.source);
  return {
    id: row.id,
    questions: questions.data,
    source: source.success ? source.data : "rules",
    analyzedAt: row.analyzedAt.toISOString(),
    generatedAt: row.createdAt.toISOString(),
    commitByRepo: commits.data,
    partial: row.partial,
  };
}

export async function getVivaSet(username: string, analyzedAt: string, codeMode: VivaCodeMode, now = new Date()): Promise<CachedViva | null> {
  const row = await prisma.vivaSet.findFirst({
    where: { ...key(username, codeMode), analyzedAt: new Date(analyzedAt), expiresAt: { gt: now }, partial: false },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
  });
  return decodeVivaSet(row);
}

export async function getPublishedVivaSet(id: string, username: string, now = new Date()): Promise<CachedViva | null> {
  return decodeVivaSet(await prisma.vivaSet.findUnique({
    where: { id, username: username.toLowerCase(), expiresAt: { gt: now } },
  }));
}

export async function storeVivaSet(username: string, set: Omit<CachedViva, "id" | "generatedAt">, codeMode: VivaCodeMode, now = new Date()) {
  const data = {
    analyzedAt: new Date(set.analyzedAt),
    commitByRepo: set.commitByRepo as Prisma.InputJsonValue,
    questions: set.questions as unknown as Prisma.InputJsonValue,
    source: set.source,
    partial: set.partial,
    createdAt: now,
    expiresAt: new Date(now.getTime() + (set.questions.some((question) => question.snippet) ? VIVA_TTL_MS : VIVA_EMPTY_TTL_MS)),
  };
  const persisted = await prisma.vivaSet.create({ data: { ...key(username, codeMode), ...data }, select: { id: true, createdAt: true } });
  return { id: persisted.id, generatedAt: persisted.createdAt.toISOString() };
}

export async function cleanupExpiredVivaSets(now = new Date()) {
  await prisma.vivaSet.deleteMany({ where: { expiresAt: { lt: now } } });
}
