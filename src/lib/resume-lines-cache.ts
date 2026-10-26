import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import type { LineCandidate } from "@/lib/resume-lines";
import { type InsightsSource, insightsSourceSchema, type ResumeLine, resumeLineSchema } from "@/lib/schemas";

/**
 * Cache of suggested resume lines. The key covers everything the lines are
 * written from (the projects, their facts, the report version), so a new
 * analysis or a changed resume gets new lines. Only checked lines are stored.
 */

export const RESUME_LINES_TTL_MS = 7 * 24 * 60 * 60 * 1_000;

export function resumeLinesKey(username: string, analyzedAt: string, candidates: LineCandidate[]): string {
  const material = {
    username: username.toLowerCase(),
    analyzedAt,
    candidates: candidates.map((candidate) => [candidate.kind, candidate.project, candidate.original, candidate.repo.name, candidate.facts.map((fact) => fact.text)]),
  };
  return createHash("sha256").update(JSON.stringify(material)).digest("hex");
}

export interface CachedLines {
  lines: ResumeLine[];
  source: InsightsSource;
  replaced: number;
}

export async function getCachedLines(keyHash: string, version: string, now = new Date()): Promise<CachedLines | null> {
  const row = await prisma.resumeLineSet.findUnique({ where: { keyHash_version: { keyHash, version } } });
  if (!row || row.expiresAt <= now) return null;
  const lines = z.array(resumeLineSchema).safeParse(row.lines);
  const source = insightsSourceSchema.safeParse(row.source);
  if (!lines.success || !source.success) return null;
  return { lines: lines.data, source: source.data, replaced: row.replaced };
}

export async function storeLines(keyHash: string, version: string, value: CachedLines, now = new Date()): Promise<void> {
  const key = { keyHash, version };
  const data = {
    lines: value.lines as unknown as Prisma.InputJsonValue,
    source: value.source,
    replaced: value.replaced,
    createdAt: now,
    expiresAt: new Date(now.getTime() + RESUME_LINES_TTL_MS),
  };
  await prisma.resumeLineSet.upsert({ where: { keyHash_version: key }, update: data, create: { ...key, ...data } });
  await prisma.resumeLineSet.deleteMany({ where: { expiresAt: { lt: now } } });
}
