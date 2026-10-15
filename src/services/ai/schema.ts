import { z } from "zod";
import { experienceLevelSchema } from "@/lib/schemas";

const text = (max: number) => z.string().trim().min(1).transform((value) => value.slice(0, max));

/** Lenient on list lengths (extra items are dropped), strict on types. */
const list = (maxItems: number, maxLength: number) =>
  z
    .array(z.string())
    .transform((items) => items.map((item) => item.trim()).filter(Boolean).map((item) => item.slice(0, maxLength)).slice(0, maxItems));

/** Raw LLM output, before grounding checks. */
export const aiInsightsSchema = z.object({
  summary: text(1_200),
  experienceLevel: experienceLevelSchema,
  strengths: z
    .array(z.object({ claim: text(220), repos: z.array(z.string()).default([]) }))
    .transform((items) => items.slice(0, 5)),
  limitedEvidence: list(4, 200),
  projectInsights: text(1_500),
  recommendedRoles: list(4, 80),
  profileAssessment: text(400),
});

export type AiInsights = z.infer<typeof aiInsightsSchema>;

/** Gemini responseSchema (OpenAPI subset) mirroring aiInsightsSchema. */
export const geminiResponseSchema = {
  type: "OBJECT",
  properties: {
    summary: { type: "STRING" },
    experienceLevel: { type: "STRING", enum: experienceLevelSchema.options },
    strengths: {
      type: "ARRAY",
      minItems: 1,
      maxItems: 5,
      items: {
        type: "OBJECT",
        properties: { claim: { type: "STRING" }, repos: { type: "ARRAY", minItems: 1, maxItems: 3, items: { type: "STRING" } } },
        required: ["claim", "repos"],
        propertyOrdering: ["claim", "repos"],
      },
    },
    limitedEvidence: { type: "ARRAY", maxItems: 4, items: { type: "STRING" } },
    projectInsights: { type: "STRING" },
    recommendedRoles: { type: "ARRAY", maxItems: 4, items: { type: "STRING" } },
    profileAssessment: { type: "STRING" },
  },
  required: ["summary", "experienceLevel", "strengths", "limitedEvidence", "projectInsights", "recommendedRoles", "profileAssessment"],
  propertyOrdering: ["summary", "experienceLevel", "strengths", "limitedEvidence", "projectInsights", "recommendedRoles", "profileAssessment"],
};

/** Parses model text into validated insights. Tolerates ```json fences and leading prose. */
export function parseInsights(raw: string): AiInsights {
  const unfenced = raw.replace(/^\s*```(?:json)?\s*/i, "").replace(/\s*```\s*$/, "");
  const start = unfenced.indexOf("{");
  const end = unfenced.lastIndexOf("}");
  if (start === -1 || end <= start) throw new Error("Model output contained no JSON object");
  return aiInsightsSchema.parse(JSON.parse(unfenced.slice(start, end + 1)));
}
