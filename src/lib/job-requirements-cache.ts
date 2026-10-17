import { createHash } from "node:crypto";
import type { Prisma } from "@prisma/client";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { type InsightsSource, insightsSourceSchema, type JobRequirement, jobRequirementSchema } from "@/lib/schemas";

/**
 * Cache of extracted job requirements, keyed by a hash of the normalized job
 * description. Only the hash and the requirements are stored, never the text.
 */

export function hashJobDescription(jobDescription: string): string {
  return createHash("sha256").update(jobDescription.replace(/\s+/g, " ").trim().toLowerCase()).digest("hex");
}

export interface CachedRequirements {
  requirements: JobRequirement[];
  source: InsightsSource;
  dropped: number;
}

export async function getCachedRequirements(hash: string, version: string): Promise<CachedRequirements | null> {
  const row = await prisma.jobRequirementSet.findUnique({ where: { descriptionHash_extractorVersion: { descriptionHash: hash, extractorVersion: version } } });
  if (!row) return null;
  const requirements = z.array(jobRequirementSchema).safeParse(row.requirements);
  const source = insightsSourceSchema.safeParse(row.source);
  if (!requirements.success || !source.success) return null;
  return { requirements: requirements.data, source: source.data, dropped: row.droppedCount };
}

export async function storeRequirements(hash: string, version: string, value: CachedRequirements): Promise<void> {
  const key = { descriptionHash: hash, extractorVersion: version };
  const data = { requirements: value.requirements as unknown as Prisma.InputJsonValue, source: value.source, droppedCount: value.dropped, createdAt: new Date() };
  await prisma.jobRequirementSet.upsert({ where: { descriptionHash_extractorVersion: key }, update: data, create: { ...key, ...data } });
}
