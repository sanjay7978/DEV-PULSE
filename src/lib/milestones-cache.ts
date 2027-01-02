import { Prisma } from "@prisma/client";
import { z } from "zod";
import { logger } from "@/lib/logger";
import { CODE_KEY, MILESTONES_VERSION, type Milestones, type RepoMilestones, repoMilestonesSchema } from "@/lib/milestones";
import { prisma } from "@/lib/prisma";

/**
 * Cache of milestone dates: per repo, the day and commit of each event. A
 * commit's date never changes, so answers last a month; ones GitHub's history
 * couldn't settle are tried again after a day, failed reads after minutes.
 */

const MINUTE = 60_000;
export const MILESTONES_TTL_MS = 30 * 24 * 60 * MINUTE;
export const MILESTONES_UNKNOWN_TTL_MS = 24 * 60 * MINUTE;
export const MILESTONES_FAILED_TTL_MS = 10 * MINUTE;

/** `failed`: keys whose read failed or is under way; not asked for again until the row expires. */
const payloadSchema = z.object({ events: repoMilestonesSchema, failed: z.array(z.string()) });
export type MilestonePayload = z.infer<typeof payloadSchema>;

/** Null when the table doesn't exist yet (deployed before `npm run db:deploy`): the story then shows fallbacks. */
export async function getCachedMilestones(username: string, now = new Date()): Promise<Map<string, MilestonePayload> | null> {
  try {
    const rows = await prisma.milestoneSet.findMany({ where: { username: username.toLowerCase(), version: MILESTONES_VERSION, expiresAt: { gt: now } } });
    return new Map(rows.flatMap((row) => {
      const payload = payloadSchema.safeParse(row.payload);
      return payload.success ? [[row.repo, payload.data] as const] : [];
    }));
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2021") {
      logger.error("milestone_table_missing", { hint: "Run npm run db:deploy" });
      return null;
    }
    throw error;
  }
}

export const cachedEvents = (cached: Map<string, MilestonePayload> | null): Milestones => Object.fromEntries([...(cached ?? [])].map(([repo, payload]) => [repo, payload.events]));

export function milestoneTtl(events: RepoMilestones, failed: string[]): number {
  if (failed.length > 0) return MILESTONES_FAILED_TTL_MS;
  // No good snippet is an answer, not an unknown date.
  return Object.entries(events).some(([key, event]) => event === null && key !== CODE_KEY) ? MILESTONES_UNKNOWN_TTL_MS : MILESTONES_TTL_MS;
}

export async function storeMilestones(username: string, repo: string, payload: MilestonePayload, now = new Date()): Promise<void> {
  const key = { username: username.toLowerCase(), repo, version: MILESTONES_VERSION };
  const data = { payload: payload as unknown as Prisma.InputJsonValue, createdAt: now, expiresAt: new Date(now.getTime() + milestoneTtl(payload.events, payload.failed)) };
  await prisma.milestoneSet.upsert({ where: { username_repo_version: key }, update: data, create: { ...key, ...data } });
}

export async function deleteExpiredMilestones(now = new Date()): Promise<void> {
  await prisma.milestoneSet.deleteMany({ where: { expiresAt: { lt: now } } });
}
