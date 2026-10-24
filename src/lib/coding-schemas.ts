import { z } from "zod";
import { CODING_PLATFORMS } from "@/lib/coding-handles";

/** Stored coding-profile facts (see src/engine/competitive.ts) and the API contract. Validated on every read. */

const isoDate = z.string().datetime();
const count = z.number().int().min(0);

export const leetCodeFactsSchema = z.object({
  platform: z.literal("leetcode"),
  handle: z.string(),
  solved: z.object({ easy: count, medium: count, hard: count }),
  topics: z.array(z.object({ name: z.string(), solved: count })),
  languages: z.array(z.object({ name: z.string(), solved: count })),
  contest: z.object({ rating: z.number(), attended: count, topPercentage: z.number().nullable() }).nullable(),
  activity: z.object({ activeDays: count, submissions: count, busiestWeekShare: z.number().min(0).max(1), lastActiveAt: isoDate.nullable() }),
  fetchedAt: isoDate,
});

export const codeforcesFactsSchema = z.object({
  platform: z.literal("codeforces"),
  handle: z.string(),
  rating: z.number().int().nullable(),
  maxRating: z.number().int().nullable(),
  rank: z.string().nullable(),
  maxRank: z.string().nullable(),
  registeredAt: isoDate,
  contests: count,
  lastContestAt: isoDate.nullable(),
  solved: count,
  solvedByRating: z.array(z.object({ rating: count, count })),
  topTags: z.array(z.object({ name: z.string(), count })),
  activity: z.object({ solvedLastYear: count, activeDays: count, lastAcceptedAt: isoDate.nullable() }),
  fetchedAt: isoDate,
});

export const codingFactsSchema = z.discriminatedUnion("platform", [leetCodeFactsSchema, codeforcesFactsSchema]);

export const codingProfileRequestSchema = z
  .object({ platform: z.enum(CODING_PLATFORMS), handle: z.string().trim().min(1).max(100) })
  .strict();
export const codingProfileResponseSchema = z.object({ facts: codingFactsSchema, cached: z.boolean() });

export type CodingFacts = z.infer<typeof codingFactsSchema>;
export type CodingProfileResponse = z.infer<typeof codingProfileResponseSchema>;
