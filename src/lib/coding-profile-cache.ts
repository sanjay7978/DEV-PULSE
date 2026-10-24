import type { Prisma } from "@prisma/client";
import type { CodingPlatform } from "@/lib/coding-handles";
import { type CodingFacts, codingFactsSchema } from "@/lib/coding-schemas";
import { prisma } from "@/lib/prisma";

/**
 * Postgres cache of LeetCode / Codeforces facts, shared across workspaces
 * (the data is public). Rows older than FRESH_MS are refetched on request,
 * but still shown until then: a stale fact with its date beats nothing.
 */

/** Bump when the facts shape changes; older rows are ignored. */
export const CODING_FACTS_VERSION = 1;
export const CODING_FRESH_MS = 12 * 60 * 60 * 1_000;

export const codingKey = (platform: CodingPlatform, handle: string) => `${platform}:${handle.toLowerCase()}`;

function parse(row: { facts: Prisma.JsonValue; version: number } | null): CodingFacts | null {
  if (!row || row.version !== CODING_FACTS_VERSION) return null;
  const parsed = codingFactsSchema.safeParse(row.facts);
  return parsed.success ? parsed.data : null;
}

export async function getCodingProfile(platform: CodingPlatform, handle: string): Promise<CodingFacts | null> {
  const row = await prisma.codingProfile.findUnique({ where: { platform_handle: { platform, handle: handle.toLowerCase() } }, select: { facts: true, version: true } });
  return parse(row);
}

/** Many profiles at once (pipeline boards), keyed by codingKey(). */
export async function getCodingProfiles(keys: Array<{ platform: CodingPlatform; handle: string }>): Promise<Map<string, CodingFacts>> {
  const unique = [...new Map(keys.map((key) => [codingKey(key.platform, key.handle), { platform: key.platform, handle: key.handle.toLowerCase() }])).values()];
  if (unique.length === 0) return new Map();
  const rows = await prisma.codingProfile.findMany({ where: { OR: unique }, select: { platform: true, handle: true, facts: true, version: true } });
  const profiles = new Map<string, CodingFacts>();
  for (const row of rows) {
    const facts = parse(row);
    if (facts) profiles.set(codingKey(row.platform as CodingPlatform, row.handle), facts);
  }
  return profiles;
}

export async function storeCodingProfile(facts: CodingFacts): Promise<void> {
  const key = { platform: facts.platform, handle: facts.handle.toLowerCase() };
  const data = { facts: facts as unknown as Prisma.InputJsonValue, version: CODING_FACTS_VERSION, fetchedAt: new Date(facts.fetchedAt) };
  await prisma.codingProfile.upsert({ where: { platform_handle: key }, update: data, create: { ...key, ...data } });
}

export function isFresh(facts: CodingFacts, now = new Date()): boolean {
  return now.getTime() - new Date(facts.fetchedAt).getTime() < CODING_FRESH_MS;
}
