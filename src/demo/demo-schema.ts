import { z } from "zod";
import { profileInputSchema } from "@/lib/profile-input-schema";
import { experienceLevelSchema, insightsSourceSchema, recruiterInsightsSchema } from "@/lib/schemas";

/** The public GitHub snapshot behind the landing sample, and when it was taken. */
export const demoSnapshotSchema = z.object({ analyzedAt: z.string(), profile: profileInputSchema });

/** The sample's AI-written text; the numbers are never stored, they are re-scored on build. */
export const demoInsightsSchema = z.object({
  summary: z.string(),
  experienceLevel: z.union([experienceLevelSchema, z.literal("Unavailable")]),
  source: insightsSourceSchema,
  insights: recruiterInsightsSchema,
});
