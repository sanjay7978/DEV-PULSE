import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { prisma } from "@/lib/prisma";
import { type InsightsSource, insightsSourceSchema, type ResumeClaims, resumeClaimsSchema } from "@/lib/schemas";

/**
 * Cache of claims extracted from resumes, keyed by a hash of the redacted
 * text. Only the hash and the claims are stored, never the resume, and rows
 * expire after a week: checking the same resume again costs no AI.
 */

export const RESUME_CLAIMS_TTL_MS = 7 * 24 * 60 * 60 * 1_000;

export function hashResumeText(text: string): string {
  return createHash("sha256").update(text.replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");
}

export interface CachedClaims {
  claims: ResumeClaims;
  source: InsightsSource;
  dropped: number;
}

export async function getCachedClaims(hash: string, version: string, now = new Date()): Promise<CachedClaims | null> {
  const row = await prisma.resumeClaimSet.findUnique({ where: { textHash_extractorVersion: { textHash: hash, extractorVersion: version } } });
  if (!row || row.expiresAt <= now) return null;
  const claims = resumeClaimsSchema.safeParse(row.claims);
  const source = insightsSourceSchema.safeParse(row.source);
  if (!claims.success || !source.success) return null;
  return { claims: claims.data, source: source.data, dropped: row.droppedCount };
}

export async function storeClaims(hash: string, version: string, value: CachedClaims, now = new Date()): Promise<void> {
  const key = { textHash: hash, extractorVersion: version };
  const data = {
    claims: value.claims as unknown as Prisma.InputJsonValue,
    source: value.source,
    droppedCount: value.dropped,
    createdAt: now,
    expiresAt: new Date(now.getTime() + RESUME_CLAIMS_TTL_MS),
  };
  await prisma.resumeClaimSet.upsert({ where: { textHash_extractorVersion: key }, update: data, create: { ...key, ...data } });
  // Housekeeping: expired claims are personal data we no longer need.
  await prisma.resumeClaimSet.deleteMany({ where: { expiresAt: { lt: now } } });
}
